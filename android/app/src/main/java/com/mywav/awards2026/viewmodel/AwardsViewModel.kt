package com.mywav.awards2026.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.mywav.awards2026.data.model.Category
import com.mywav.awards2026.data.model.DailyBallot
import com.mywav.awards2026.data.model.EventPhase
import com.mywav.awards2026.data.model.HydratedNomination
import com.mywav.awards2026.data.model.OfficialNominee
import com.mywav.awards2026.data.model.ServerMember
import com.mywav.awards2026.data.model.SessionState
import com.mywav.awards2026.data.model.SiteSettings
import com.mywav.awards2026.data.repository.AwardsRepository
import com.mywav.awards2026.util.MytTime
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.concurrent.atomic.AtomicLong

data class AwardsUiState(
    val isLoading: Boolean = true,
    val isRefreshing: Boolean = false,
    val settings: SiteSettings = SiteSettings(),
    val effectivePhase: EventPhase = EventPhase.PHASE_1_NOMINATION,
    val categories: List<Category> = emptyList(),
    val session: SessionState = SessionState(),
    val myNominations: Map<Int, List<HydratedNomination>> = emptyMap(),
    val approvedNominees: Map<Int, List<OfficialNominee>> = emptyMap(),
    val livePercentages: Map<String, Double> = emptyMap(),
    val todayMyt: String = MytTime.todayMytDateString(),
    val todayBallot: DailyBallot? = null,
    val draftPicks: Map<Int, String> = emptyMap(),
    val searchResults: List<ServerMember> = emptyList(),
    val isSearchingMembers: Boolean = false,
    val searchCompleted: Boolean = false,
    val isMutating: Boolean = false,
    val statusMessage: String? = null,
    val errorMessage: String? = null,
)

class AwardsViewModel(
    private val repository: AwardsRepository = AwardsRepository(),
) : ViewModel() {

    private val _uiState = MutableStateFlow(AwardsUiState())
    val uiState: StateFlow<AwardsUiState> = _uiState.asStateFlow()

    private var searchJob: Job? = null
    private val searchRequestSeq = AtomicLong(0L)

    init {
        refreshAll(initial = true)
    }

    fun clearBanner() {
        _uiState.update { it.copy(statusMessage = null, errorMessage = null) }
    }

    fun refreshAll(initial: Boolean = false) {
        viewModelScope.launch {
            _uiState.update {
                if (initial) it.copy(isLoading = true) else it.copy(isRefreshing = true)
            }

            runCatching {
                val settings = repository.fetchSiteSettings()
                val effectivePhase = MytTime.getEffectivePhase(settings)
                val categories = repository.fetchCategories()
                val session = repository.resolveSession()
                val todayMyt = MytTime.todayMytDateString()

                val nominationsGrouped = if (session.isVerifiedMember && !session.discordId.isNullOrBlank()) {
                    repository.fetchMyNominations(session.discordId).groupBy { it.row.categoryId }
                } else {
                    emptyMap()
                }

                val canViewFinalists = effectivePhase == EventPhase.PHASE_3_VOTING ||
                    effectivePhase == EventPhase.PHASE_4_BLIND ||
                    effectivePhase == EventPhase.PHASE_5_CEREMONY ||
                    session.isAdmin

                val approvedNominees = if (canViewFinalists) {
                    repository.fetchApprovedNominees().groupBy { it.categoryId }
                } else {
                    emptyMap()
                }

                val todayBallot = if (session.isVerifiedMember && !session.discordId.isNullOrBlank()) {
                    repository.fetchTodayBallot(session.discordId, todayMyt)
                } else {
                    null
                }

                val todayVotes = if (session.isVerifiedMember && !session.discordId.isNullOrBlank()) {
                    repository.fetchTodayVotes(session.discordId, todayMyt)
                } else {
                    emptyMap()
                }

                val liveShares = repository.fetchLiveVotePercentagesIfAllowed(
                    effectivePhase = effectivePhase,
                    showLivePercentages = settings.showLivePercentages,
                )

                _uiState.update { prev ->
                    prev.copy(
                        isLoading = false,
                        isRefreshing = false,
                        settings = settings,
                        effectivePhase = effectivePhase,
                        categories = categories,
                        session = session,
                        myNominations = nominationsGrouped,
                        approvedNominees = approvedNominees,
                        livePercentages = liveShares,
                        todayMyt = todayMyt,
                        todayBallot = todayBallot,
                        draftPicks = if (todayVotes.isNotEmpty()) todayVotes else prev.draftPicks,
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        isRefreshing = false,
                        errorMessage = err.message ?: "Failed to sync with Supabase.",
                    )
                }
            }
        }
    }

    fun signInWithDiscord() {
        viewModelScope.launch {
            runCatching { repository.signInWithDiscord() }
                .onFailure { err ->
                    _uiState.update { it.copy(errorMessage = err.message ?: "Discord sign-in failed.") }
                }
        }
    }

    fun signOut() {
        viewModelScope.launch {
            repository.signOut()
            _uiState.update {
                it.copy(
                    session = SessionState(),
                    myNominations = emptyMap(),
                    todayBallot = null,
                    draftPicks = emptyMap(),
                    statusMessage = "Signed out.",
                )
            }
        }
    }

    /**
     * Debounced member search (220ms) with coroutine cancellation and monotonic request ID
     * so stale results never flicker or overwrite newer queries.
     */
    fun searchMembersDebounced(query: String) {
        searchJob?.cancel()
        val reqId = searchRequestSeq.incrementAndGet()
        _uiState.update { it.copy(isSearchingMembers = true) }

        searchJob = viewModelScope.launch {
            try {
                delay(220)
                val rows = repository.searchMembers(query, limit = 25)
                if (reqId == searchRequestSeq.get()) {
                    _uiState.update {
                        it.copy(
                            searchResults = rows,
                            isSearchingMembers = false,
                            searchCompleted = true,
                        )
                    }
                }
            } catch (ce: CancellationException) {
                throw ce
            } catch (_: Throwable) {
                if (reqId == searchRequestSeq.get()) {
                    _uiState.update {
                        it.copy(
                            isSearchingMembers = false,
                            searchCompleted = true,
                        )
                    }
                }
            }
        }
    }

    fun addNomination(
        category: Category,
        targetMember: ServerMember? = null,
        duoMember1: ServerMember? = null,
        duoMember2: ServerMember? = null,
        customValue: String = "",
        reason: String? = null,
        onSuccess: () -> Unit = {},
    ) {
        val state = _uiState.value
        val discordId = state.session.discordId
        if (!state.session.isVerifiedMember || discordId.isNullOrBlank()) {
            _uiState.update { it.copy(errorMessage = "Sign in with Discord first.") }
            return
        }
        if (state.effectivePhase != EventPhase.PHASE_1_NOMINATION) {
            _uiState.update { it.copy(errorMessage = "Phase 1 nominations are currently locked.") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isMutating = true, errorMessage = null, statusMessage = null) }
            runCatching {
                repository.addNomination(
                    category = category,
                    nominatorDiscordId = discordId,
                    targetMember = targetMember,
                    duoMember1 = duoMember1,
                    duoMember2 = duoMember2,
                    customValue = customValue,
                    reason = reason,
                )
            }.onSuccess { created ->
                _uiState.update { prev ->
                    val currentList = prev.myNominations[category.id].orEmpty()
                    val updatedMap = prev.myNominations.toMutableMap().apply {
                        put(category.id, currentList + created)
                    }
                    prev.copy(
                        isMutating = false,
                        myNominations = updatedMap,
                        statusMessage = "Nomination added to ${category.name}!",
                    )
                }
                onSuccess()
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isMutating = false,
                        errorMessage = err.message ?: "Could not add nomination.",
                    )
                }
            }
        }
    }

    fun updateNominationReason(nominationId: String, categoryId: Int, reason: String) {
        val discordId = _uiState.value.session.discordId ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isMutating = true, errorMessage = null) }
            runCatching {
                repository.updateNominationReason(nominationId, discordId, reason)
            }.onSuccess { updated ->
                _uiState.update { prev ->
                    val updatedList = prev.myNominations[categoryId].orEmpty().map {
                        if (it.row.id == nominationId) updated else it
                    }
                    prev.copy(
                        isMutating = false,
                        myNominations = prev.myNominations + (categoryId to updatedList),
                        statusMessage = "Context note saved!",
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(isMutating = false, errorMessage = err.message ?: "Update failed.")
                }
            }
        }
    }

    fun deleteNomination(nominationId: String, categoryId: Int) {
        val discordId = _uiState.value.session.discordId ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isMutating = true, errorMessage = null) }
            runCatching {
                repository.deleteNomination(nominationId, discordId)
            }.onSuccess {
                _uiState.update { prev ->
                    val remaining = prev.myNominations[categoryId].orEmpty()
                        .filterNot { it.row.id == nominationId }
                    val updatedMap = prev.myNominations.toMutableMap().apply {
                        if (remaining.isEmpty()) remove(categoryId) else put(categoryId, remaining)
                    }
                    prev.copy(
                        isMutating = false,
                        myNominations = updatedMap,
                        statusMessage = "Nomination removed.",
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(isMutating = false, errorMessage = err.message ?: "Delete failed.")
                }
            }
        }
    }

    fun toggleBallotPick(categoryId: Int, nomineeId: String) {
        val state = _uiState.value
        if (state.todayBallot != null) return
        if (state.effectivePhase != EventPhase.PHASE_3_VOTING &&
            state.effectivePhase != EventPhase.PHASE_4_BLIND
        ) {
            return
        }

        _uiState.update { prev ->
            val next = prev.draftPicks.toMutableMap()
            if (next[categoryId] == nomineeId) {
                next.remove(categoryId)
            } else {
                next[categoryId] = nomineeId
            }
            prev.copy(draftPicks = next)
        }
    }

    fun submitDailyBallot(onSuccess: () -> Unit = {}) {
        val state = _uiState.value
        val discordId = state.session.discordId
        if (!state.session.isVerifiedMember || discordId.isNullOrBlank()) {
            _uiState.update { it.copy(errorMessage = "Sign in with Discord first.") }
            return
        }
        if (state.draftPicks.isEmpty()) {
            _uiState.update { it.copy(errorMessage = "Select at least 1 finalist before casting.") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isMutating = true, errorMessage = null) }
            runCatching {
                repository.submitDailyBallot(discordId, state.draftPicks, state.todayMyt)
            }.onSuccess { ballot ->
                _uiState.update {
                    it.copy(
                        isMutating = false,
                        todayBallot = ballot,
                        statusMessage = "Official ballot cast! Receipt ${ballot.receiptCode} generated.",
                    )
                }
                onSuccess()
                refreshAll()
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isMutating = false,
                        errorMessage = err.message ?: "Failed to submit ballot.",
                    )
                }
            }
        }
    }
}

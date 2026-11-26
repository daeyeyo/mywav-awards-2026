package com.mywav.awards2026.data.repository

import com.mywav.awards2026.BuildConfig
import com.mywav.awards2026.data.model.Category
import com.mywav.awards2026.data.model.CategoryType
import com.mywav.awards2026.data.model.DailyBallot
import com.mywav.awards2026.data.model.DailyBallotInsertPayload
import com.mywav.awards2026.data.model.EventPhase
import com.mywav.awards2026.data.model.HydratedNomination
import com.mywav.awards2026.data.model.NominationInsertPayload
import com.mywav.awards2026.data.model.NominationRow
import com.mywav.awards2026.data.model.OfficialNominee
import com.mywav.awards2026.data.model.ServerMember
import com.mywav.awards2026.data.model.SessionState
import com.mywav.awards2026.data.model.SiteSettings
import com.mywav.awards2026.data.model.VoteInsertPayload
import com.mywav.awards2026.data.model.VoteRow
import com.mywav.awards2026.data.remote.SupabaseClientProvider
import com.mywav.awards2026.util.MytTime
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.Discord
import io.github.jan.supabase.auth.user.UserInfo
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.Order
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request
import java.time.Instant

@Serializable
private data class MemberSelfInsertPayload(
    @SerialName("discord_id") val discordId: String,
    val username: String,
    @SerialName("display_name") val displayName: String,
    @SerialName("avatar_url") val avatarUrl: String,
    @SerialName("is_bot") val isBot: Boolean = false,
    @SerialName("synced_at") val syncedAt: String,
)

@Serializable
private data class WebBallotNomineeShare(
    val id: String,
    @SerialName("vote_percentage") val votePercentage: Double? = null,
)

@Serializable
private data class WebBallotResponse(
    @SerialName("show_percentages") val showPercentages: Boolean = false,
    val nominees: List<WebBallotNomineeShare> = emptyList(),
)

class AwardsRepository {
    private val supabase get() = SupabaseClientProvider.client
    private val httpClient = OkHttpClient()
    private val json = Json { ignoreUnknownKeys = true }

    private val adminIds: Set<String> = BuildConfig.ADMIN_DISCORD_IDS
        .split(",")
        .map { it.trim() }
        .filter { it.isNotEmpty() }
        .toSet()

    suspend fun signInWithDiscord() {
        if (!SupabaseClientProvider.isConfigured) {
            throw IllegalStateException("Supabase URL/Anon Key not configured.")
        }
        supabase.auth.signInWith(Discord, redirectUrl = "mywavawards://auth/callback")
    }

    suspend fun signOut() {
        if (!SupabaseClientProvider.isConfigured) return
        runCatching { supabase.auth.signOut() }
    }

    suspend fun resolveSession(): SessionState = withContext(Dispatchers.IO) {
        if (!SupabaseClientProvider.isConfigured) return@withContext SessionState()

        val user = runCatching {
            supabase.auth.currentUserOrNull() ?: supabase.auth.retrieveUserForCurrentSession(updateSession = true)
        }.getOrNull() ?: return@withContext SessionState()

        val discordId = extractDiscordId(user)
        val (username, displayName, avatarUrl) = extractDiscordProfile(user, discordId)

        var member: ServerMember? = null
        if (!discordId.isNullOrBlank()) {
            member = runCatching {
                supabase.from("server_members")
                    .select {
                        filter {
                            eq("discord_id", discordId)
                            eq("is_bot", false)
                        }
                    }
                    .decodeSingleOrNull<ServerMember>()
            }.getOrNull()

            // Auto-register on login via RLS `server_members_self_insert` while preserving bot-synced records
            if (member == null) {
                runCatching {
                    supabase.from("server_members").insert(
                        MemberSelfInsertPayload(
                            discordId = discordId,
                            username = username,
                            displayName = displayName,
                            avatarUrl = avatarUrl,
                            isBot = false,
                            syncedAt = Instant.now().toString(),
                        )
                    )
                    member = supabase.from("server_members")
                        .select {
                            filter {
                                eq("discord_id", discordId)
                                eq("is_bot", false)
                            }
                        }
                        .decodeSingleOrNull<ServerMember>()
                }
            }
        }

        SessionState(
            isAuthenticated = true,
            discordId = discordId,
            isVerifiedMember = member != null,
            isAdmin = discordId != null && adminIds.contains(discordId),
            member = member,
            displayName = member?.displayName ?: displayName,
            username = member?.username ?: username,
            avatarUrl = MytTime.upgradeDiscordAvatarUrl(member?.avatarUrl ?: avatarUrl, discordId),
        )
    }

    private fun extractDiscordId(user: UserInfo): String? {
        val meta = user.userMetadata
        val fromMeta = meta?.get("provider_id")?.jsonPrimitive?.contentOrNull
            ?: meta?.get("sub")?.jsonPrimitive?.contentOrNull
        if (!fromMeta.isNullOrBlank()) return fromMeta.trim()

        val fromIdentity = user.identities?.firstOrNull { it.provider == "discord" }?.id
        return fromIdentity?.trim()?.takeIf { it.isNotEmpty() }
    }

    private fun extractDiscordProfile(
        user: UserInfo,
        discordId: String?,
    ): Triple<String, String, String> {
        val meta = user.userMetadata
        val claims: JsonObject? = runCatching {
            meta?.get("custom_claims")?.jsonObject
        }.getOrNull()

        val username = (
            meta?.get("name")?.jsonPrimitive?.contentOrNull
                ?: meta?.get("preferred_username")?.jsonPrimitive?.contentOrNull
                ?: claims?.get("username")?.jsonPrimitive?.contentOrNull
                ?: meta?.get("full_name")?.jsonPrimitive?.contentOrNull
                ?: "wav"
            ).trim().ifEmpty { "wav" }

        val displayName = (
            claims?.get("global_name")?.jsonPrimitive?.contentOrNull
                ?: meta?.get("full_name")?.jsonPrimitive?.contentOrNull
                ?: meta?.get("name")?.jsonPrimitive?.contentOrNull
                ?: username
            ).trim().ifEmpty { username }

        val rawAvatar = meta?.get("avatar_url")?.jsonPrimitive?.contentOrNull
            ?: meta?.get("picture")?.jsonPrimitive?.contentOrNull
        val avatarUrl = MytTime.upgradeDiscordAvatarUrl(rawAvatar, discordId)
        return Triple(username, displayName, avatarUrl)
    }

    suspend fun fetchSiteSettings(): SiteSettings = withContext(Dispatchers.IO) {
        if (!SupabaseClientProvider.isConfigured) return@withContext SiteSettings()
        supabase.from("site_settings")
            .select { filter { eq("id", 1) } }
            .decodeSingleOrNull<SiteSettings>() ?: SiteSettings()
    }

    suspend fun fetchCategories(): List<Category> = withContext(Dispatchers.IO) {
        if (!SupabaseClientProvider.isConfigured) return@withContext emptyList()
        supabase.from("categories")
            .select {
                order("sort_order", Order.ASCENDING)
            }
            .decodeList<Category>()
    }

    suspend fun searchMembers(query: String, limit: Int = 20): List<ServerMember> =
        withContext(Dispatchers.IO) {
            if (!SupabaseClientProvider.isConfigured) return@withContext emptyList()
            val cleaned = query.trim().trimStart('@').replace(Regex("[%_,()]"), "")
            supabase.from("server_members")
                .select {
                    filter {
                        eq("is_bot", false)
                        if (cleaned.isNotEmpty()) {
                            or {
                                ilike("display_name", "%$cleaned%")
                                ilike("username", "%$cleaned%")
                                ilike("discord_id", "%$cleaned%")
                            }
                        }
                    }
                    order("display_name", Order.ASCENDING)
                    limit(limit.toLong())
                }
                .decodeList<ServerMember>()
        }

    suspend fun fetchMyNominations(discordId: String): List<HydratedNomination> =
        withContext(Dispatchers.IO) {
            if (!SupabaseClientProvider.isConfigured) return@withContext emptyList()
            val rows = supabase.from("nominations")
                .select {
                    filter { eq("nominator_discord_id", discordId) }
                    order("category_id", Order.ASCENDING)
                    order("created_at", Order.ASCENDING)
                }
                .decodeList<NominationRow>()

            hydrateNominations(rows)
        }

    private suspend fun hydrateNominations(rows: List<NominationRow>): List<HydratedNomination> {
        val ids = buildSet {
            rows.forEach { n ->
                n.targetDiscordId?.let(::add)
                n.duoMember1Id?.let(::add)
                n.duoMember2Id?.let(::add)
            }
        }
        val memberMap = if (ids.isNotEmpty()) {
            supabase.from("server_members")
                .select {
                    filter { isIn("discord_id", ids.toList()) }
                }
                .decodeList<ServerMember>()
                .associateBy { it.discordId }
        } else {
            emptyMap()
        }

        return rows.map { row ->
            HydratedNomination(
                row = row,
                targetMember = row.targetDiscordId?.let { memberMap[it] },
                duoMember1 = row.duoMember1Id?.let { memberMap[it] },
                duoMember2 = row.duoMember2Id?.let { memberMap[it] },
            )
        }
    }

    suspend fun addNomination(
        category: Category,
        nominatorDiscordId: String,
        targetMember: ServerMember?,
        duoMember1: ServerMember?,
        duoMember2: ServerMember?,
        customValue: String,
        reason: String?,
    ): HydratedNomination = withContext(Dispatchers.IO) {
        val existing = supabase.from("nominations")
            .select {
                filter {
                    eq("category_id", category.id)
                    eq("nominator_discord_id", nominatorDiscordId)
                }
            }
            .decodeList<NominationRow>()

        val maxSlots = MytTime.maxNominationsFor(category.categoryType)
        require(existing.size < maxSlots) {
            "Maximum $maxSlots nominations reached for this category. Remove one first to swap."
        }

        val cleanReason = reason?.trim()?.take(240)?.takeIf { it.isNotEmpty() }

        val payload = when (category.categoryType) {
            CategoryType.MEMBER -> {
                val target = requireNotNull(targetMember) { "Please select a Discord member." }
                require(existing.none { it.targetDiscordId == target.discordId }) {
                    "You already nominated ${target.displayName} in this category."
                }
                NominationInsertPayload(
                    categoryId = category.id,
                    nominatorDiscordId = nominatorDiscordId,
                    targetDiscordId = target.discordId,
                    reason = cleanReason,
                )
            }

            CategoryType.DUO -> {
                val m1 = requireNotNull(duoMember1) { "Please select Member 1." }
                val m2 = requireNotNull(duoMember2) { "Please select Member 2." }
                require(m1.discordId != m2.discordId) { "Duo members must be two different people." }
                val (id1, id2, pairKey) = MytTime.normalizeDuoPair(m1.discordId, m2.discordId)
                require(existing.none { it.duoPairKey == pairKey }) {
                    "You already nominated this duo pair in this category."
                }
                NominationInsertPayload(
                    categoryId = category.id,
                    nominatorDiscordId = nominatorDiscordId,
                    duoMember1Id = id1,
                    duoMember2Id = id2,
                    duoPairKey = pairKey,
                    reason = cleanReason,
                )
            }

            CategoryType.CUSTOM -> {
                val trimmed = customValue.trim()
                require(trimmed.isNotEmpty() && trimmed.length <= 100) {
                    "Nomination must be between 1 and 100 characters."
                }
                val normalized = MytTime.normalizeCustomValue(trimmed)
                require(existing.none { it.customNormalized == normalized }) {
                    "Duplicate entry (case-insensitive) in this category."
                }
                NominationInsertPayload(
                    categoryId = category.id,
                    nominatorDiscordId = nominatorDiscordId,
                    customValue = trimmed,
                    customNormalized = normalized,
                    reason = cleanReason,
                )
            }
        }

        val inserted = supabase.from("nominations")
            .insert(payload) { select() }
            .decodeSingle<NominationRow>()

        hydrateNominations(listOf(inserted)).first()
    }

    suspend fun updateNominationReason(
        nominationId: String,
        nominatorDiscordId: String,
        reason: String,
    ): HydratedNomination = withContext(Dispatchers.IO) {
        val clean = reason.trim().take(240)
        val updated = supabase.from("nominations")
            .update({
                set("reason", clean.ifEmpty { null })
            }) {
                filter {
                    eq("id", nominationId)
                    eq("nominator_discord_id", nominatorDiscordId)
                }
                select()
            }
            .decodeSingle<NominationRow>()

        hydrateNominations(listOf(updated)).first()
    }

    suspend fun deleteNomination(nominationId: String, nominatorDiscordId: String) =
        withContext(Dispatchers.IO) {
            supabase.from("nominations").delete {
                filter {
                    eq("id", nominationId)
                    eq("nominator_discord_id", nominatorDiscordId)
                }
            }
        }

    suspend fun fetchApprovedNominees(): List<OfficialNominee> = withContext(Dispatchers.IO) {
        if (!SupabaseClientProvider.isConfigured) return@withContext emptyList()
        supabase.from("official_nominees")
            .select {
                filter { eq("is_approved", true) }
                order("sort_order", Order.ASCENDING)
                order("nomination_count", Order.DESCENDING)
            }
            .decodeList<OfficialNominee>()
    }

    suspend fun fetchTodayBallot(discordId: String, todayMyt: String): DailyBallot? =
        withContext(Dispatchers.IO) {
            if (!SupabaseClientProvider.isConfigured) return@withContext null
            supabase.from("daily_ballots")
                .select {
                    filter {
                        eq("voter_discord_id", discordId)
                        eq("vote_date", todayMyt)
                    }
                }
                .decodeSingleOrNull<DailyBallot>()
        }

    suspend fun fetchTodayVotes(discordId: String, todayMyt: String): Map<Int, String> =
        withContext(Dispatchers.IO) {
            if (!SupabaseClientProvider.isConfigured) return@withContext emptyMap()
            supabase.from("votes")
                .select {
                    filter {
                        eq("voter_discord_id", discordId)
                        eq("vote_date", todayMyt)
                    }
                }
                .decodeList<VoteRow>()
                .associate { it.categoryId to it.nomineeId }
        }

    suspend fun submitDailyBallot(
        discordId: String,
        picks: Map<Int, String>,
        todayMyt: String,
    ): DailyBallot = withContext(Dispatchers.IO) {
        require(picks.isNotEmpty()) { "Select at least 1 finalist before casting your ballot." }

        val existing = fetchTodayBallot(discordId, todayMyt)
        require(existing == null) {
            "You already cast today's ballot ($todayMyt MYT). Come back after 00:00 MYT!"
        }

        val votePayloads = picks.map { (catId, nomineeId) ->
            VoteInsertPayload(
                categoryId = catId,
                nomineeId = nomineeId,
                voterDiscordId = discordId,
                voteDate = todayMyt,
            )
        }
        supabase.from("votes").insert(votePayloads)

        val receiptCode = MytTime.generateReceiptCode(discordId, todayMyt)
        supabase.from("daily_ballots")
            .insert(
                DailyBallotInsertPayload(
                    voterDiscordId = discordId,
                    voteDate = todayMyt,
                    categoriesVoted = picks.size,
                    receiptCode = receiptCode,
                )
            ) { select() }
            .decodeSingle<DailyBallot>()
    }

    /**
     * Fetches live percentage shares from the web endpoint ONLY during PHASE_3_VOTING
     * when showLivePercentages is true. Never reveals percentages during PHASE_4_BLIND.
     */
    suspend fun fetchLiveVotePercentagesIfAllowed(
        effectivePhase: EventPhase,
        showLivePercentages: Boolean,
    ): Map<String, Double> = withContext(Dispatchers.IO) {
        if (effectivePhase != EventPhase.PHASE_3_VOTING || !showLivePercentages) {
            return@withContext emptyMap()
        }
        val baseUrl = BuildConfig.SITE_URL.trimEnd('/')
        if (!baseUrl.startsWith("https://")) return@withContext emptyMap()

        runCatching {
            val req = Request.Builder().url("$baseUrl/api/vote/ballot").get().build()
            httpClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return@use emptyMap()
                val raw = res.body?.string() ?: return@use emptyMap()
                val parsed = json.decodeFromString<WebBallotResponse>(raw)
                if (!parsed.showPercentages) return@use emptyMap()
                parsed.nominees
                    .mapNotNull { n -> n.votePercentage?.let { n.id to it } }
                    .toMap()
            }
        }.getOrDefault(emptyMap())
    }
}

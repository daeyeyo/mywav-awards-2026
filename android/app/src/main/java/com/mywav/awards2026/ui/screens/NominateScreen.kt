package com.mywav.awards2026.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mywav.awards2026.R
import com.mywav.awards2026.data.model.Category
import com.mywav.awards2026.data.model.CategoryTier
import com.mywav.awards2026.data.model.CategoryType
import com.mywav.awards2026.data.model.EventPhase
import com.mywav.awards2026.data.model.HydratedNomination
import com.mywav.awards2026.data.model.ServerMember
import com.mywav.awards2026.ui.components.DiscordSignInCard
import com.mywav.awards2026.ui.components.LuxuryCard
import com.mywav.awards2026.ui.components.MemberAvatar
import com.mywav.awards2026.ui.theme.AmberPending
import com.mywav.awards2026.ui.theme.EmeraldSuccess
import com.mywav.awards2026.ui.theme.GoldLight
import com.mywav.awards2026.ui.theme.GoldPrimary
import com.mywav.awards2026.ui.theme.MutedText
import com.mywav.awards2026.ui.theme.ObsidianBg
import com.mywav.awards2026.ui.theme.SurfaceDark
import com.mywav.awards2026.ui.theme.SurfaceElevated
import com.mywav.awards2026.util.MytTime
import com.mywav.awards2026.viewmodel.AwardsUiState

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NominateScreen(
    state: AwardsUiState,
    onSignIn: () -> Unit,
    onSearchMembers: (String) -> Unit,
    onAddNomination: (
        category: Category,
        targetMember: ServerMember?,
        duo1: ServerMember?,
        duo2: ServerMember?,
        customValue: String,
        reason: String?,
        onSuccess: () -> Unit,
    ) -> Unit,
    onUpdateReason: (nominationId: String, categoryId: Int, reason: String) -> Unit,
    onDeleteNomination: (nominationId: String, categoryId: Int) -> Unit,
) {
    if (!state.session.isAuthenticated || !state.session.isVerifiedMember) {
        BoxContainer {
            DiscordSignInCard(
                session = state.session,
                title = "Sign In to Nominate",
                subtitle = "Verify your Discord account in Malaysian WAV Community to submit equal-weight nominations.",
                onSignInClick = onSignIn,
            )
        }
        return
    }

    var selectedTier by remember { mutableStateOf<CategoryTier?>(null) }
    var activePickerCategory by remember { mutableStateOf<Category?>(null) }
    var activePickerSlot by remember { mutableStateOf(1) } // 1 = Member/Duo1, 2 = Duo2

    // Draft picks keyed by categoryId
    var draftMemberMap by remember { mutableStateOf<Map<Int, ServerMember?>>(emptyMap()) }
    var draftDuo1Map by remember { mutableStateOf<Map<Int, ServerMember?>>(emptyMap()) }
    var draftDuo2Map by remember { mutableStateOf<Map<Int, ServerMember?>>(emptyMap()) }
    var draftCustomMap by remember { mutableStateOf<Map<Int, String>>(emptyMap()) }
    var draftReasonMap by remember { mutableStateOf<Map<Int, String>>(emptyMap()) }

    val isPhase1 = state.effectivePhase == EventPhase.PHASE_1_NOMINATION
    val categoriesStarted = state.myNominations.count { it.value.isNotEmpty() }
    val totalPicks = state.myNominations.values.sumOf { it.size }

    val visibleCategories = remember(state.categories, selectedTier) {
        if (selectedTier == null) state.categories
        else state.categories.filter { it.tier == selectedTier }
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "nom_header") {
            LuxuryCard(goldAccent = true) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.padding(18.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Image(
                            painter = painterResource(id = R.drawable.mywav_horizontal),
                            contentDescription = "WAV Malaysia",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.height(28.dp),
                        )
                        Text(
                            text = "PHASE 1 · NOMINATES",
                            color = GoldPrimary,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 1.2.sp,
                        )
                    }

                    Text(
                        text = "Nominate Your MYWAV 2026 Icons",
                        style = MaterialTheme.typography.headlineMedium,
                        color = Color.White,
                    )

                    Text(
                        text = "Up to 3 equal-weight picks per category (2 normalized pairs for Duo). Editable anytime until Phase 1 ends — no daily reset.",
                        color = MutedText,
                        fontSize = 12.sp,
                    )

                    Text(
                        text = "$categoriesStarted / ${state.categories.size} categories · $totalPicks picks submitted",
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                        color = GoldLight,
                        fontSize = 13.sp,
                    )
                }
            }
        }

        if (!isPhase1) {
            item(key = "locked_notice") {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = AmberPending.copy(alpha = 0.12f),
                    border = BorderStroke(1.dp, AmberPending.copy(alpha = 0.45f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.padding(12.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Lock,
                            contentDescription = null,
                            tint = AmberPending,
                        )
                        Text(
                            text = "Phase 1 nominations are locked. You can view your submitted picks below.",
                            color = AmberPending,
                            fontSize = 12.sp,
                        )
                    }
                }
            }
        }

        item(key = "tier_filters") {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                item(key = "tier_all") {
                    FilterChip(
                        selected = selectedTier == null,
                        onClick = { selectedTier = null },
                        label = { Text("All (${state.categories.size})") },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = GoldPrimary.copy(alpha = 0.2f),
                            selectedLabelColor = GoldLight,
                        ),
                    )
                }
                items(
                    items = CategoryTier.entries,
                    key = { "tier_${it.name}" },
                ) { tier ->
                    FilterChip(
                        selected = selectedTier == tier,
                        onClick = { selectedTier = tier },
                        label = { Text(MytTime.tierShortName(tier)) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = GoldPrimary.copy(alpha = 0.2f),
                            selectedLabelColor = GoldLight,
                        ),
                    )
                }
            }
        }

        items(
            items = visibleCategories,
            key = { "nom_cat_${it.id}" },
        ) { cat ->
            val savedList = state.myNominations[cat.id].orEmpty()
            val maxSlots = MytTime.maxNominationsFor(cat.categoryType)
            val slotsFull = savedList.size >= maxSlots

            LuxuryCard(goldAccent = false) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.padding(16.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "#${cat.sortOrder.toString().padStart(2, '0')} · ${MytTime.tierShortName(cat.tier).uppercase()}",
                                color = GoldPrimary,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                text = cat.name,
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                                fontSize = 16.sp,
                            )
                            if (cat.description.isNotBlank()) {
                                Text(text = cat.description, color = MutedText, fontSize = 12.sp)
                            }
                        }

                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = if (savedList.isNotEmpty()) EmeraldSuccess.copy(alpha = 0.14f) else Color(0x14FFFFFF),
                            border = BorderStroke(
                                1.dp,
                                if (savedList.isNotEmpty()) EmeraldSuccess.copy(alpha = 0.4f) else Color(0x22FFFFFF),
                            ),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            ) {
                                if (savedList.isNotEmpty()) {
                                    Icon(
                                        imageVector = Icons.Rounded.CheckCircle,
                                        contentDescription = null,
                                        tint = EmeraldSuccess,
                                        modifier = Modifier.size(12.dp),
                                    )
                                }
                                Text(
                                    text = "${savedList.size} / $maxSlots",
                                    fontFamily = FontFamily.Monospace,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (savedList.isNotEmpty()) EmeraldSuccess else MutedText,
                                )
                            }
                        }
                    }

                    // Existing saved picks
                    savedList.forEachIndexed { idx, hydrated ->
                        SavedNominationItem(
                            index = idx + 1,
                            category = cat,
                            nomination = hydrated,
                            editable = isPhase1 && !state.isMutating,
                            onSaveReason = { reason ->
                                onUpdateReason(hydrated.row.id, cat.id, reason)
                            },
                            onDelete = {
                                onDeleteNomination(hydrated.row.id, cat.id)
                            },
                        )
                    }

                    // Add new pick section
                    if (isPhase1 && !slotsFull) {
                        Column(
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Color(0x33000000), RoundedCornerShape(14.dp))
                                .padding(12.dp),
                        ) {
                            Text(
                                text = "ADD PICK #${savedList.size + 1} OF $maxSlots (1 COUNT)",
                                color = MutedText,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                letterSpacing = 1.sp,
                            )

                            when (cat.categoryType) {
                                CategoryType.MEMBER -> {
                                    val picked = draftMemberMap[cat.id]
                                    MemberPickerTrigger(
                                        member = picked,
                                        placeholder = "Tap to search MYWAV member...",
                                        onOpen = {
                                            activePickerCategory = cat
                                            activePickerSlot = 1
                                            onSearchMembers("")
                                        },
                                        onClear = {
                                            draftMemberMap = draftMemberMap - cat.id
                                        },
                                    )
                                }

                                CategoryType.DUO -> {
                                    val m1 = draftDuo1Map[cat.id]
                                    val m2 = draftDuo2Map[cat.id]
                                    MemberPickerTrigger(
                                        member = m1,
                                        placeholder = "Select Duo Member 1...",
                                        onOpen = {
                                            activePickerCategory = cat
                                            activePickerSlot = 1
                                            onSearchMembers("")
                                        },
                                        onClear = { draftDuo1Map = draftDuo1Map - cat.id },
                                    )
                                    MemberPickerTrigger(
                                        member = m2,
                                        placeholder = "Select Duo Member 2...",
                                        onOpen = {
                                            activePickerCategory = cat
                                            activePickerSlot = 2
                                            onSearchMembers("")
                                        },
                                        onClear = { draftDuo2Map = draftDuo2Map - cat.id },
                                    )
                                }

                                CategoryType.CUSTOM -> {
                                    OutlinedTextField(
                                        value = draftCustomMap[cat.id].orEmpty(),
                                        onValueChange = { txt ->
                                            draftCustomMap = draftCustomMap + (cat.id to txt.take(100))
                                        },
                                        placeholder = { Text("Enter bot, game, VC, or Haus...", fontSize = 13.sp) },
                                        singleLine = true,
                                        colors = OutlinedTextFieldDefaults.colors(
                                            focusedBorderColor = GoldPrimary,
                                            unfocusedBorderColor = Color(0x28FFFFFF),
                                            focusedTextColor = Color.White,
                                            unfocusedTextColor = Color.White,
                                        ),
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                }
                            }

                            OutlinedTextField(
                                value = draftReasonMap[cat.id].orEmpty(),
                                onValueChange = { txt ->
                                    draftReasonMap = draftReasonMap + (cat.id to txt.take(240))
                                },
                                placeholder = { Text("Optional reason / iconic moment...", fontSize = 12.sp) },
                                singleLine = true,
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = GoldPrimary.copy(alpha = 0.6f),
                                    unfocusedBorderColor = Color(0x1EFFFFFF),
                                    focusedTextColor = Color.White,
                                    unfocusedTextColor = Color.White,
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            )

                            Button(
                                enabled = !state.isMutating,
                                onClick = {
                                    onAddNomination(
                                        cat,
                                        draftMemberMap[cat.id],
                                        draftDuo1Map[cat.id],
                                        draftDuo2Map[cat.id],
                                        draftCustomMap[cat.id].orEmpty(),
                                        draftReasonMap[cat.id],
                                    ) {
                                        draftMemberMap = draftMemberMap - cat.id
                                        draftDuo1Map = draftDuo1Map - cat.id
                                        draftDuo2Map = draftDuo2Map - cat.id
                                        draftCustomMap = draftCustomMap - cat.id
                                        draftReasonMap = draftReasonMap - cat.id
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = GoldPrimary,
                                    contentColor = ObsidianBg,
                                ),
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.align(Alignment.End),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Add,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp),
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Add Nomination", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                            }
                        }
                    } else if (isPhase1 && slotsFull) {
                        Text(
                            text = "All $maxSlots/$maxSlots equal-weight slots filled — remove one above to swap.",
                            color = EmeraldSuccess.copy(alpha = 0.9f),
                            fontSize = 11.sp,
                        )
                    }
                }
            }
        }
    }

    // Searchable Member Picker Bottom Sheet (debounced + stale-request safe)
    val pickerCat = activePickerCategory
    if (pickerCat != null) {
        var searchQuery by remember(pickerCat.id, activePickerSlot) { mutableStateOf("") }
        val existingIdsForCat = remember(state.myNominations, pickerCat.id, activePickerSlot, draftDuo1Map, draftDuo2Map) {
            val base = state.myNominations[pickerCat.id].orEmpty()
                .mapNotNull { it.row.targetDiscordId }
                .toMutableSet()
            if (pickerCat.categoryType == CategoryType.DUO) {
                if (activePickerSlot == 1) draftDuo2Map[pickerCat.id]?.discordId?.let(base::add)
                if (activePickerSlot == 2) draftDuo1Map[pickerCat.id]?.discordId?.let(base::add)
            }
            base
        }

        val filteredResults = remember(state.searchResults, existingIdsForCat) {
            state.searchResults.filterNot { existingIdsForCat.contains(it.discordId) }
        }

        LaunchedEffect(searchQuery) {
            onSearchMembers(searchQuery)
        }

        ModalBottomSheet(
            onDismissRequest = { activePickerCategory = null },
            containerColor = SurfaceDark,
        ) {
            Column(
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
            ) {
                Text(
                    text = "Select Member · ${pickerCat.name}",
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp,
                )

                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text("Search display name, @username, or Discord ID...") },
                    leadingIcon = {
                        Icon(imageVector = Icons.Rounded.Search, contentDescription = null, tint = MutedText)
                    },
                    trailingIcon = {
                        if (state.isSearchingMembers) {
                            CircularProgressIndicator(
                                color = GoldLight,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = GoldPrimary,
                        unfocusedBorderColor = Color(0x28FFFFFF),
                        focusedTextColor = Color.White,
                        unfocusedTextColor = Color.White,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.height(340.dp),
                ) {
                    if (filteredResults.isEmpty() && state.searchCompleted && !state.isSearchingMembers) {
                        item(key = "no_member_match") {
                            Text(
                                text = "No matching MYWAV members found.",
                                color = MutedText,
                                fontSize = 13.sp,
                                modifier = Modifier.padding(16.dp),
                            )
                        }
                    } else {
                        items(
                            items = filteredResults,
                            key = { "pick_member_${it.discordId}" },
                        ) { member ->
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(SurfaceElevated, RoundedCornerShape(12.dp))
                                    .clickable {
                                        if (pickerCat.categoryType == CategoryType.DUO) {
                                            if (activePickerSlot == 1) {
                                                draftDuo1Map = draftDuo1Map + (pickerCat.id to member)
                                            } else {
                                                draftDuo2Map = draftDuo2Map + (pickerCat.id to member)
                                            }
                                        } else {
                                            draftMemberMap = draftMemberMap + (pickerCat.id to member)
                                        }
                                        activePickerCategory = null
                                    }
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                            ) {
                                MemberAvatar(
                                    url = member.avatarUrl,
                                    discordId = member.discordId,
                                    displayName = member.displayName,
                                    size = 38.dp,
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = member.displayName,
                                        color = Color.White,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        text = "@${member.username}",
                                        color = MutedText,
                                        fontSize = 12.sp,
                                    )
                                }
                                if (pickerCat.slug == "best-rookie-new-wav" && member.joinedYear == 2026) {
                                    Surface(
                                        shape = RoundedCornerShape(6.dp),
                                        color = EmeraldSuccess.copy(alpha = 0.2f),
                                    ) {
                                        Text(
                                            text = "2026",
                                            color = EmeraldSuccess,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
                Spacer(modifier = Modifier.height(12.dp))
            }
        }
    }
}

@Composable
private fun SavedNominationItem(
    index: Int,
    category: Category,
    nomination: HydratedNomination,
    editable: Boolean,
    onSaveReason: (String) -> Unit,
    onDelete: () -> Unit,
) {
    var reasonDraft by remember(nomination.row.id, nomination.row.reason) {
        mutableStateOf(nomination.row.reason.orEmpty())
    }
    val dirty = reasonDraft.trim() != nomination.row.reason.orEmpty().trim()

    Surface(
        shape = RoundedCornerShape(14.dp),
        color = Color(0x44000000),
        border = BorderStroke(1.dp, EmeraldSuccess.copy(alpha = 0.3f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            verticalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.padding(12.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Text(
                        text = "#$index",
                        fontFamily = FontFamily.Monospace,
                        color = GoldLight,
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                    )

                    when (category.categoryType) {
                        CategoryType.MEMBER -> {
                            val m = nomination.targetMember
                            MemberAvatar(
                                url = m?.avatarUrl,
                                discordId = nomination.row.targetDiscordId,
                                displayName = m?.displayName ?: "Member",
                                size = 36.dp,
                            )
                            Column {
                                Text(
                                    text = m?.displayName ?: nomination.row.targetDiscordId.orEmpty(),
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = "@${m?.username ?: "wav"}",
                                    color = MutedText,
                                    fontSize = 11.sp,
                                )
                            }
                        }

                        CategoryType.DUO -> {
                            val m1 = nomination.duoMember1
                            val m2 = nomination.duoMember2
                            Column {
                                Text(
                                    text = "${m1?.displayName ?: nomination.row.duoMember1Id} × ${m2?.displayName ?: nomination.row.duoMember2Id}",
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                )
                                Text(
                                    text = "@${m1?.username ?: ""} & @${m2?.username ?: ""}",
                                    color = MutedText,
                                    fontSize = 11.sp,
                                )
                            }
                        }

                        CategoryType.CUSTOM -> {
                            Column {
                                Text(
                                    text = nomination.row.customValue.orEmpty(),
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                )
                                Text(text = "Equal weight (1 count)", color = MutedText, fontSize = 10.sp)
                            }
                        }
                    }
                }

                if (editable) {
                    IconButton(onClick = onDelete, modifier = Modifier.size(32.dp)) {
                        Icon(
                            imageVector = Icons.Rounded.Delete,
                            contentDescription = "Remove nomination",
                            tint = MutedText,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = reasonDraft,
                    onValueChange = { reasonDraft = it.take(240) },
                    enabled = editable,
                    placeholder = { Text("Optional context note...", fontSize = 11.sp) },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = GoldPrimary.copy(alpha = 0.5f),
                        unfocusedBorderColor = Color(0x18FFFFFF),
                        focusedTextColor = Color.White,
                        unfocusedTextColor = Color.White,
                    ),
                    modifier = Modifier.weight(1f),
                )
                if (editable && dirty) {
                    IconButton(onClick = { onSaveReason(reasonDraft) }) {
                        Icon(
                            imageVector = Icons.Rounded.Save,
                            contentDescription = "Save note",
                            tint = GoldLight,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun MemberPickerTrigger(
    member: ServerMember?,
    placeholder: String,
    onOpen: () -> Unit,
    onClear: () -> Unit,
) {
    if (member != null) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = GoldPrimary.copy(alpha = 0.14f),
            border = BorderStroke(1.dp, GoldPrimary.copy(alpha = 0.45f)),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    MemberAvatar(
                        url = member.avatarUrl,
                        discordId = member.discordId,
                        displayName = member.displayName,
                        size = 34.dp,
                    )
                    Column {
                        Text(text = member.displayName, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                        Text(text = "@${member.username}", color = MutedText, fontSize = 11.sp)
                    }
                }
                IconButton(onClick = onClear, modifier = Modifier.size(28.dp)) {
                    Icon(imageVector = Icons.Rounded.Close, contentDescription = "Clear", tint = MutedText, modifier = Modifier.size(16.dp))
                }
            }
        }
    } else {
        OutlinedButton(
            onClick = onOpen,
            border = BorderStroke(1.dp, Color(0x28FFFFFF)),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Icon(imageVector = Icons.Rounded.Search, contentDescription = null, tint = MutedText, modifier = Modifier.size(16.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text(text = placeholder, color = MutedText, fontSize = 13.sp)
        }
    }
}

@Composable
private fun BoxContainer(content: @Composable () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg)
            .padding(16.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        content()
    }
}

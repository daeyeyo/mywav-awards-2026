package com.mywav.awards2026.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ConfirmationNumber
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mywav.awards2026.R
import com.mywav.awards2026.data.model.CategoryTier
import com.mywav.awards2026.data.model.CategoryType
import com.mywav.awards2026.data.model.EventPhase
import com.mywav.awards2026.data.model.OfficialNominee
import com.mywav.awards2026.ui.components.DiscordSignInCard
import com.mywav.awards2026.ui.components.LuxuryCard
import com.mywav.awards2026.ui.components.MemberAvatar
import com.mywav.awards2026.ui.components.MytCountdownPill
import com.mywav.awards2026.ui.components.ReceiptShareHelper
import com.mywav.awards2026.ui.theme.EmeraldSuccess
import com.mywav.awards2026.ui.theme.FuchsiaBlind
import com.mywav.awards2026.ui.theme.GoldLight
import com.mywav.awards2026.ui.theme.GoldPrimary
import com.mywav.awards2026.ui.theme.MutedText
import com.mywav.awards2026.ui.theme.ObsidianBg
import com.mywav.awards2026.ui.theme.SurfaceDark
import com.mywav.awards2026.ui.theme.SurfaceElevated
import com.mywav.awards2026.util.MytTime
import com.mywav.awards2026.viewmodel.AwardsUiState
import java.util.Locale

@Composable
fun VoteScreen(
    state: AwardsUiState,
    onSignIn: () -> Unit,
    onTogglePick: (categoryId: Int, nomineeId: String) -> Unit,
    onCastBallot: (onSuccess: () -> Unit) -> Unit,
) {
    if (!state.session.isAuthenticated || !state.session.isVerifiedMember) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg)
                .padding(16.dp),
            verticalArrangement = Arrangement.Center,
        ) {
            DiscordSignInCard(
                session = state.session,
                title = "Sign In to Vote",
                subtitle = "Verify your Discord account in Malaysian WAV Community to cast your daily ballot.",
                onSignInClick = onSignIn,
            )
        }
        return
    }

    val isVotingOpen = state.effectivePhase == EventPhase.PHASE_3_VOTING ||
        state.effectivePhase == EventPhase.PHASE_4_BLIND

    if (!isVotingOpen) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg)
                .padding(16.dp),
            verticalArrangement = Arrangement.Center,
        ) {
            LuxuryCard(goldAccent = true) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.padding(24.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Lock,
                        contentDescription = null,
                        tint = GoldLight,
                        modifier = Modifier.size(36.dp),
                    )
                    Text(
                        text = if (state.effectivePhase == EventPhase.PHASE_5_CEREMONY) {
                            "Voting Closed — The Ceremony Awaits!"
                        } else {
                            "Phase 2 Voting Not Open Yet"
                        },
                        style = MaterialTheme.typography.headlineMedium,
                        color = Color.White,
                    )
                    Text(
                        text = "Admin-approved finalists per category will open here once Phase 2 · Voting begins.",
                        color = MutedText,
                        fontSize = 13.sp,
                    )
                }
            }
        }
        return
    }

    val context = LocalContext.current
    var showReceiptDialog by remember { mutableStateOf(false) }

    val isBlind = state.effectivePhase == EventPhase.PHASE_4_BLIND
    val showPercentages = state.effectivePhase == EventPhase.PHASE_3_VOTING &&
        state.settings.showLivePercentages &&
        state.livePercentages.isNotEmpty()
    val alreadyVoted = state.todayBallot != null

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(
                start = 16.dp,
                end = 16.dp,
                top = 14.dp,
                bottom = if (alreadyVoted) 24.dp else 96.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item(key = "vote_header") {
                LuxuryCard(goldAccent = true) {
                    Column(
                        verticalArrangement = Arrangement.spacedBy(10.dp),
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
                                text = if (isBlind) "PHASE 2 · BLIND FINALE" else "PHASE 2 · VOTING",
                                color = if (isBlind) FuchsiaBlind else GoldPrimary,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                letterSpacing = 1.2.sp,
                            )
                        }

                        Text(
                            text = "Cast Your Daily Ballot",
                            style = MaterialTheme.typography.headlineMedium,
                            color = Color.White,
                        )

                        Text(
                            text = if (isBlind) {
                                "Live percentages are hidden during the Blind Finale. Daily reset at 00:00 MYT."
                            } else {
                                "Vote once per day on admin-approved finalists (resets at 00:00 MYT). Skipping categories is allowed."
                            },
                            color = MutedText,
                            fontSize = 12.sp,
                        )

                        MytCountdownPill(
                            targetIso = null,
                            label = "Daily Reset (00:00 MYT):",
                            useNextMidnightFallback = true,
                        )

                        if (isBlind) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.VisibilityOff,
                                    contentDescription = null,
                                    tint = FuchsiaBlind,
                                    modifier = Modifier.size(14.dp),
                                )
                                Text(
                                    text = "Blind Mode Active — % Shares Hidden",
                                    color = FuchsiaBlind,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                }
            }

            if (alreadyVoted && state.todayBallot != null) {
                item(key = "voted_banner") {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = EmeraldSuccess.copy(alpha = 0.14f),
                        border = BorderStroke(1.dp, EmeraldSuccess.copy(alpha = 0.45f)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.padding(14.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                modifier = Modifier.weight(1f),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.CheckCircle,
                                    contentDescription = null,
                                    tint = EmeraldSuccess,
                                )
                                Text(
                                    text = "Ballot cast for ${state.todayMyt}! Come back after 00:00 MYT.",
                                    color = EmeraldSuccess,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            TextButton(onClick = { showReceiptDialog = true }) {
                                Icon(
                                    imageVector = Icons.Rounded.ConfirmationNumber,
                                    contentDescription = null,
                                    tint = GoldLight,
                                    modifier = Modifier.size(16.dp),
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("Receipt", color = GoldLight, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            items(
                items = state.categories,
                key = { "vote_cat_${it.id}" },
            ) { cat ->
                val finalists = state.approvedNominees[cat.id].orEmpty()
                val pickedId = state.draftPicks[cat.id]

                LuxuryCard {
                    Column(
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.padding(16.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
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
                            }
                            if (pickedId != null) {
                                Text(
                                    text = "Selected",
                                    color = GoldLight,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }

                        if (finalists.isEmpty()) {
                            Text(
                                text = "No approved finalists for this category yet.",
                                color = MutedText,
                                fontSize = 12.sp,
                            )
                        } else {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                finalists.forEachIndexed { idx, nominee ->
                                    val selected = pickedId == nominee.id
                                    val pct = if (showPercentages) state.livePercentages[nominee.id] else null
                                    FinalistVoteRow(
                                        index = idx + 1,
                                        nominee = nominee,
                                        selected = selected,
                                        enabled = !alreadyVoted,
                                        percentage = pct,
                                        onClick = { onTogglePick(cat.id, nominee.id) },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Sticky Bottom Cast Ballot Bar
        if (!alreadyVoted) {
            Surface(
                color = Color(0xF012121D),
                border = BorderStroke(1.dp, GoldPrimary.copy(alpha = 0.45f)),
                shape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp),
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth(),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                ) {
                    Column {
                        Text(
                            text = "${state.draftPicks.size}/${state.categories.size} Selected",
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp,
                        )
                        Text(
                            text = "MYT Ballot Date: ${state.todayMyt}",
                            color = MutedText,
                            fontSize = 11.sp,
                        )
                    }

                    Button(
                        enabled = !state.isMutating && state.draftPicks.isNotEmpty(),
                        onClick = {
                            onCastBallot {
                                showReceiptDialog = true
                            }
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = GoldPrimary,
                            contentColor = ObsidianBg,
                        ),
                        shape = RoundedCornerShape(14.dp),
                    ) {
                        Text("Cast Official Ballot", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }

    if (showReceiptDialog && state.todayBallot != null) {
        val ballot = state.todayBallot
        val daesangCats = remember(state.categories) {
            state.categories.filter { it.tier == CategoryTier.TIER_3 }
        }
        val nomineesById = remember(state.approvedNominees) {
            state.approvedNominees.values.flatten().associateBy { it.id }
        }

        AlertDialog(
            onDismissRequest = { showReceiptDialog = false },
            containerColor = SurfaceDark,
            title = {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.mywav_icon),
                        contentDescription = "MYWAV Crest",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.size(28.dp),
                    )
                    Column {
                        Text("VIP Official Ballot Pass", color = GoldLight, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        Text("${ballot.voteDate} · ${ballot.receiptCode}", color = MutedText, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
                    }
                }
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = "${state.session.displayName} (@${state.session.username}) · ${ballot.categoriesVoted}/24 voted",
                        color = Color.White,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text("TIER 3 · 7 DAESANG PICKS", color = GoldPrimary, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    daesangCats.forEach { cat ->
                        val pickedName = state.draftPicks[cat.id]?.let { nomineesById[it]?.displayName } ?: "— Skipped —"
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = cat.name.replace("MYWAV: ", "").replace("MYWAV ", ""),
                                color = MutedText,
                                fontSize = 11.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                text = pickedName,
                                color = GoldLight,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        ReceiptShareHelper.shareReceiptPng(
                            context = context,
                            ballot = ballot,
                            session = state.session,
                            categories = state.categories,
                            approvedNominees = state.approvedNominees,
                            picks = state.draftPicks,
                        )
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = ObsidianBg),
                ) {
                    Icon(imageVector = Icons.Rounded.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Share PNG to Discord", fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showReceiptDialog = false }) {
                    Text("Close", color = MutedText)
                }
            },
        )
    }
}

@Composable
private fun FinalistVoteRow(
    index: Int,
    nominee: OfficialNominee,
    selected: Boolean,
    enabled: Boolean,
    percentage: Double?,
    onClick: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = if (selected) GoldPrimary.copy(alpha = 0.16f) else SurfaceElevated,
        border = BorderStroke(
            width = if (selected) 1.5.dp else 1.dp,
            color = if (selected) GoldLight else Color(0x18FFFFFF),
        ),
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .clickable(enabled = enabled, onClick = onClick),
    ) {
        Column(
            verticalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.padding(12.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                MemberAvatar(
                    url = nominee.avatarUrl,
                    discordId = nominee.targetDiscordId ?: nominee.duoMember1Id,
                    displayName = nominee.displayName,
                    size = 44.dp,
                    cornerRadius = 12.dp,
                )

                if (nominee.nomineeType == CategoryType.DUO &&
                    (!nominee.secondaryAvatarUrl.isNullOrBlank() || !nominee.duoMember2Id.isNullOrBlank())
                ) {
                    MemberAvatar(
                        url = nominee.secondaryAvatarUrl,
                        discordId = nominee.duoMember2Id,
                        displayName = nominee.displayName,
                        size = 44.dp,
                        cornerRadius = 12.dp,
                    )
                }

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "FINALIST #${index.toString().padStart(2, '0')}",
                        fontFamily = FontFamily.Monospace,
                        color = if (selected) GoldLight else MutedText,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = nominee.displayName,
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (!nominee.subtitle.isNullOrBlank()) {
                        Text(
                            text = nominee.subtitle,
                            color = MutedText,
                            fontSize = 11.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (!nominee.campaignQuote.isNullOrBlank()) {
                        Text(
                            text = "\"${nominee.campaignQuote}\"",
                            color = GoldLight.copy(alpha = 0.85f),
                            fontSize = 11.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                if (selected) {
                    Icon(
                        imageVector = Icons.Rounded.Check,
                        contentDescription = "Picked",
                        tint = GoldLight,
                    )
                }
            }

            if (percentage != null) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("Live Share", color = MutedText, fontSize = 11.sp)
                        Text(
                            text = String.format(Locale.US, "%.1f%%", percentage),
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold,
                            color = GoldLight,
                            fontSize = 11.sp,
                        )
                    }
                    LinearProgressIndicator(
                        progress = { (percentage / 100.0).toFloat().coerceIn(0f, 1f) },
                        color = GoldPrimary,
                        trackColor = Color(0x22FFFFFF),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(5.dp)
                            .clip(RoundedCornerShape(999.dp)),
                    )
                }
            }
        }
    }
}

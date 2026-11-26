package com.mywav.awards2026.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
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
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.HowToVote
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.WorkspacePremium
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import com.mywav.awards2026.data.model.CategoryTier
import com.mywav.awards2026.data.model.EventPhase
import com.mywav.awards2026.ui.components.LuxuryCard
import com.mywav.awards2026.ui.components.MemberAvatar
import com.mywav.awards2026.ui.components.MytCountdownPill
import com.mywav.awards2026.ui.theme.EmeraldSuccess
import com.mywav.awards2026.ui.theme.GoldLight
import com.mywav.awards2026.ui.theme.GoldPrimary
import com.mywav.awards2026.ui.theme.MutedText
import com.mywav.awards2026.ui.theme.ObsidianBg
import com.mywav.awards2026.ui.theme.SilverText
import com.mywav.awards2026.ui.theme.SkyCeremony
import com.mywav.awards2026.util.MytTime
import com.mywav.awards2026.viewmodel.AwardsUiState

@Composable
fun HomeScreen(
    state: AwardsUiState,
    onSignIn: () -> Unit,
    onSignOut: () -> Unit,
    onRefresh: () -> Unit,
    onNavigateToPhaseAction: (Int) -> Unit,
) {
    val simpleStep = MytTime.getSimplePhaseStep(state.effectivePhase)

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        // Hero Brand Card (uses mywav_horizontal with aspect-ratio-safe ContentScale.Fit)
        item(key = "hero") {
            LuxuryCard(goldAccent = true) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.padding(20.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Image(
                            painter = painterResource(id = R.drawable.mywav_horizontal),
                            contentDescription = "MYWAV Horizontal Logo",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.height(40.dp),
                        )
                        IconButton(onClick = onRefresh) {
                            Icon(
                                imageVector = Icons.Rounded.Refresh,
                                contentDescription = "Refresh",
                                tint = GoldLight,
                            )
                        }
                    }

                    Text(
                        text = "MALAYSIAN WAV COMMUNITY HONORS",
                        color = GoldPrimary,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.5.sp,
                    )

                    Text(
                        text = "MYWAV AWARDS 2026",
                        style = MaterialTheme.typography.headlineLarge,
                        color = Color.White,
                    )

                    Text(
                        text = "Nominate, vote daily in Malaysia Time (UTC+8), and celebrate across 24 Special, Bonsang, and Daesang categories.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = SilverText.copy(alpha = 0.85f),
                    )

                    MytCountdownPill(
                        targetIso = state.settings.phaseEndAt,
                        label = "${MytTime.phaseLabel(state.effectivePhase)} · Ends:",
                    )

                    if (!state.settings.announcementBanner.isNullOrBlank()) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = Color(0x26FFFFFF),
                        ) {
                            Text(
                                text = state.settings.announcementBanner,
                                fontSize = 12.sp,
                                color = GoldLight,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            )
                        }
                    }

                    val ctaLabel = when (state.effectivePhase) {
                        EventPhase.PHASE_1_NOMINATION -> "Enter Phase 1 · Nominates"
                        EventPhase.PHASE_2_SHORTLISTING -> "View Nomination Status"
                        EventPhase.PHASE_3_VOTING, EventPhase.PHASE_4_BLIND -> "Cast Your Daily Ballot"
                        EventPhase.PHASE_5_CEREMONY -> "Enter Phase 3 · The Ceremony"
                    }

                    Button(
                        onClick = { onNavigateToPhaseAction(simpleStep) },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = GoldPrimary,
                            contentColor = ObsidianBg,
                        ),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(text = ctaLabel, fontWeight = FontWeight.Bold)
                        Spacer(modifier = Modifier.width(8.dp))
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
        }

        // Discord Account Status Banner
        item(key = "auth_card") {
            LuxuryCard {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.padding(16.dp),
                ) {
                    if (state.session.isAuthenticated) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier.weight(1f),
                        ) {
                            MemberAvatar(
                                url = state.session.avatarUrl,
                                discordId = state.session.discordId,
                                displayName = state.session.displayName,
                                size = 44.dp,
                            )
                            Column {
                                Text(
                                    text = state.session.displayName,
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = buildString {
                                        append("@${state.session.username}")
                                        append(
                                            when {
                                                state.session.isAdmin -> " · Admin"
                                                state.session.isVerifiedMember -> " · Verified MYWAV"
                                                else -> " · Syncing..."
                                            }
                                        )
                                    },
                                    color = if (state.session.isVerifiedMember) EmeraldSuccess else MutedText,
                                    fontSize = 12.sp,
                                )
                            }
                        }

                        IconButton(onClick = onSignOut) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.Logout,
                                contentDescription = "Sign Out",
                                tint = MutedText,
                            )
                        }
                    } else {
                        Column(
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = "Sign in with Discord to nominate & vote",
                                color = Color.White,
                                fontWeight = FontWeight.SemiBold,
                            )
                            OutlinedButton(
                                onClick = onSignIn,
                                border = BorderStroke(1.dp, GoldPrimary),
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text("Sign in with Discord", color = GoldLight, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }

        // 3-Phase Roadmap Header
        item(key = "roadmap_header") {
            Text(
                text = "3-PHASE EVENT FLOW",
                color = GoldPrimary,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.4.sp,
                modifier = Modifier.padding(top = 6.dp),
            )
        }

        // 3 Phase Cards
        item(key = "roadmap_cards") {
            val roadmap = listOf(
                Triple(1, "Phase 1 · Nominates", "Up to 3 equal-weight picks per category (2 for Duo), editable anytime."),
                Triple(2, "Phase 2 · Voting", "Daily ballot reset at 00:00 MYT on admin-approved finalists."),
                Triple(3, "Phase 3 · The Ceremony", "Live award reveal & celebration for Malaysian WAV Community."),
            )
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                roadmap.forEach { (step, title, desc) ->
                    val isCurrent = step == simpleStep
                    val isDone = step < simpleStep
                    LuxuryCard(goldAccent = isCurrent) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier.padding(14.dp),
                        ) {
                            val icon = when (step) {
                                1 -> Icons.Rounded.WorkspacePremium
                                2 -> Icons.Rounded.HowToVote
                                else -> Icons.Rounded.EmojiEvents
                            }
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .size(38.dp)
                                    .background(
                                        color = if (isCurrent) GoldPrimary.copy(alpha = 0.2f) else Color(0x14FFFFFF),
                                        shape = RoundedCornerShape(10.dp),
                                    ),
                            ) {
                                Icon(
                                    imageVector = icon,
                                    contentDescription = null,
                                    tint = if (isCurrent) GoldLight else if (isDone) EmeraldSuccess else MutedText,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(text = title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    if (isCurrent) {
                                        Text(
                                            text = "LIVE",
                                            color = GoldLight,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.ExtraBold,
                                        )
                                    } else if (isDone) {
                                        Icon(
                                            imageVector = Icons.Rounded.CheckCircle,
                                            contentDescription = null,
                                            tint = EmeraldSuccess,
                                            modifier = Modifier.size(14.dp),
                                        )
                                    }
                                }
                                Text(text = desc, color = MutedText, fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }

        // Categories Showcase
        item(key = "cats_header") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 8.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "ALL 24 AWARD CATEGORIES",
                    color = GoldPrimary,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.4.sp,
                )
                Text(
                    text = "${state.categories.size} total",
                    color = MutedText,
                    fontSize = 11.sp,
                )
            }
        }

        items(
            items = state.categories,
            key = { "home_cat_${it.id}" },
        ) { cat ->
            LuxuryCard {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.padding(14.dp),
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = "#${cat.sortOrder.toString().padStart(2, '0')}",
                                fontFamily = FontFamily.Monospace,
                                color = GoldLight,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                text = MytTime.tierShortName(cat.tier).uppercase(),
                                color = when (cat.tier) {
                                    CategoryTier.TIER_3 -> GoldPrimary
                                    CategoryTier.TIER_2 -> SkyCeremony
                                    CategoryTier.TIER_1 -> SilverText
                                },
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = cat.name,
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                        )
                        if (cat.description.isNotBlank()) {
                            Text(
                                text = cat.description,
                                color = MutedText,
                                fontSize = 12.sp,
                            )
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = Color(0x18FFFFFF),
                    ) {
                        Text(
                            text = cat.categoryType.name,
                            color = SilverText,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                        )
                    }
                }
            }
        }
    }
}

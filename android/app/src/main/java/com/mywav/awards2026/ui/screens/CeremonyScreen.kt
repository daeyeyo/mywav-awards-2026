package com.mywav.awards2026.ui.screens

import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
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
import androidx.compose.material.icons.rounded.AdminPanelSettings
import androidx.compose.material.icons.rounded.LiveTv
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mywav.awards2026.BuildConfig
import com.mywav.awards2026.R
import com.mywav.awards2026.data.model.CategoryTier
import com.mywav.awards2026.data.model.EventPhase
import com.mywav.awards2026.ui.components.LuxuryCard
import com.mywav.awards2026.ui.components.MemberAvatar
import com.mywav.awards2026.ui.components.MytCountdownPill
import com.mywav.awards2026.ui.theme.GoldLight
import com.mywav.awards2026.ui.theme.GoldPrimary
import com.mywav.awards2026.ui.theme.MutedText
import com.mywav.awards2026.ui.theme.ObsidianBg
import com.mywav.awards2026.ui.theme.SurfaceElevated
import com.mywav.awards2026.util.MytTime
import com.mywav.awards2026.viewmodel.AwardsUiState

@Composable
fun CeremonyScreen(
    state: AwardsUiState,
    onRefresh: () -> Unit,
) {
    val context = LocalContext.current
    var selectedTier by remember { mutableStateOf<CategoryTier?>(null) }

    val isCeremony = state.effectivePhase == EventPhase.PHASE_5_CEREMONY
    val visibleCategories = remember(state.categories, selectedTier) {
        if (selectedTier == null) state.categories
        else state.categories.filter { it.tier == selectedTier }
    }

    fun openWebRoute(path: String) {
        val base = BuildConfig.SITE_URL.trimEnd('/')
        val intent = CustomTabsIntent.Builder().build()
        intent.launchUrl(context, Uri.parse("$base$path"))
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "ceremony_hero") {
            LuxuryCard(goldAccent = true) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.padding(18.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Image(
                            painter = painterResource(id = R.drawable.mywav_horizontal_alt),
                            contentDescription = "MYWAV Ceremony Lockup",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.height(26.dp),
                        )
                        IconButton(onClick = onRefresh) {
                            Icon(imageVector = Icons.Rounded.Refresh, contentDescription = "Refresh", tint = GoldLight)
                        }
                    }

                    Text(
                        text = "PHASE 3 · THE CEREMONY",
                        color = GoldPrimary,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.4.sp,
                    )

                    Text(
                        text = if (isCeremony) "MYWAV Awards 2026 Live Ceremony" else "Ceremony Finalists Preview",
                        style = MaterialTheme.typography.headlineMedium,
                        color = Color.White,
                    )

                    Text(
                        text = if (isCeremony) {
                            "Voting is closed! Tune in to the Malaysian WAV Community Discord VC / Stage Channel as winners are revealed live."
                        } else {
                            "Currently in ${MytTime.phaseLabel(state.effectivePhase)}. Approved finalists will compete on Ceremony Night."
                        },
                        color = MutedText,
                        fontSize = 12.sp,
                    )

                    MytCountdownPill(
                        targetIso = state.settings.phaseEndAt,
                        label = "Schedule (MYT):",
                    )

                    if (state.session.isAdmin) {
                        Spacer(modifier = Modifier.height(4.dp))
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Button(
                                onClick = { openWebRoute("/live") },
                                colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = ObsidianBg),
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.weight(1f),
                            ) {
                                Icon(imageVector = Icons.Rounded.LiveTv, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Open /live", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                            }
                            OutlinedButton(
                                onClick = { openWebRoute("/admin") },
                                border = BorderStroke(1.dp, GoldPrimary.copy(alpha = 0.6f)),
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.weight(1f),
                            ) {
                                Icon(imageVector = Icons.Rounded.AdminPanelSettings, contentDescription = null, tint = GoldLight, modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Admin Panel", color = GoldLight, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }

        item(key = "ceremony_tiers") {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                item(key = "ct_all") {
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
                    key = { "ct_${it.name}" },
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
            key = { "ceremony_cat_${it.id}" },
        ) { cat ->
            val finalists = state.approvedNominees[cat.id].orEmpty()

            LuxuryCard {
                Column(
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.padding(16.dp),
                ) {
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

                    if (finalists.isEmpty()) {
                        Text(
                            text = "Approved finalists will appear once Phase 2 Voting opens.",
                            color = MutedText,
                            fontSize = 12.sp,
                        )
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            finalists.forEach { nom ->
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(SurfaceElevated, RoundedCornerShape(12.dp))
                                        .padding(10.dp),
                                ) {
                                    MemberAvatar(
                                        url = nom.avatarUrl,
                                        discordId = nom.targetDiscordId ?: nom.duoMember1Id,
                                        displayName = nom.displayName,
                                        size = 42.dp,
                                        cornerRadius = 12.dp,
                                    )
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = nom.displayName,
                                            color = Color.White,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 13.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        if (!nom.subtitle.isNullOrBlank()) {
                                            Text(
                                                text = nom.subtitle,
                                                color = MutedText,
                                                fontSize = 11.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

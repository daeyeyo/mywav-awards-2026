package com.mywav.awards2026.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.SubcomposeAsyncImage
import coil.request.ImageRequest
import com.mywav.awards2026.data.model.SessionState
import com.mywav.awards2026.ui.theme.BorderSubtle
import com.mywav.awards2026.ui.theme.GoldDark
import com.mywav.awards2026.ui.theme.GoldLight
import com.mywav.awards2026.ui.theme.GoldPrimary
import com.mywav.awards2026.ui.theme.MutedText
import com.mywav.awards2026.ui.theme.ObsidianBg
import com.mywav.awards2026.ui.theme.SurfaceDark
import com.mywav.awards2026.ui.theme.SurfaceElevated
import com.mywav.awards2026.util.MytTime
import kotlinx.coroutines.delay
import java.time.Instant

@Composable
fun MemberAvatar(
    url: String?,
    discordId: String?,
    displayName: String,
    size: Dp = 44.dp,
    cornerRadius: Dp = 22.dp,
    borderColor: Color = GoldPrimary.copy(alpha = 0.45f),
) {
    val context = LocalContext.current
    val resolvedUrl = remember(url, discordId) {
        MytTime.upgradeDiscordAvatarUrl(url, discordId, size = 512)
    }
    val initials = remember(displayName) {
        displayName.trim().take(2).uppercase().ifEmpty { "MW" }
    }

    SubcomposeAsyncImage(
        model = ImageRequest.Builder(context)
            .data(resolvedUrl)
            .crossfade(true)
            .build(),
        contentDescription = displayName,
        contentScale = ContentScale.Crop,
        modifier = Modifier
            .size(size)
            .clip(RoundedCornerShape(cornerRadius))
            .background(SurfaceElevated)
            .border(1.5.dp, borderColor, RoundedCornerShape(cornerRadius)),
        loading = {
            AvatarInitialsBadge(initials = initials, size = size, cornerRadius = cornerRadius)
        },
        error = {
            AvatarInitialsBadge(initials = initials, size = size, cornerRadius = cornerRadius)
        },
    )
}

@Composable
private fun AvatarInitialsBadge(
    initials: String,
    size: Dp,
    cornerRadius: Dp,
) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(size)
            .clip(RoundedCornerShape(cornerRadius))
            .background(Color(0xFF1A1A2B)),
    ) {
        Text(
            text = initials,
            color = GoldLight,
            fontWeight = FontWeight.Bold,
            fontSize = 13.sp,
        )
    }
}

@Composable
fun LuxuryCard(
    modifier: Modifier = Modifier,
    goldAccent: Boolean = false,
    content: @Composable () -> Unit,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        color = if (goldAccent) Color(0xFF19150E) else SurfaceDark,
        border = BorderStroke(
            width = 1.dp,
            color = if (goldAccent) GoldPrimary.copy(alpha = 0.42f) else BorderSubtle,
        ),
    ) {
        content()
    }
}

@Composable
fun MytCountdownPill(
    targetIso: String?,
    label: String,
    useNextMidnightFallback: Boolean = false,
) {
    var now by remember { mutableStateOf(Instant.now()) }

    LaunchedEffect(targetIso, useNextMidnightFallback) {
        while (true) {
            now = Instant.now()
            delay(1000L)
        }
    }

    val text = remember(targetIso, useNextMidnightFallback, now) {
        if (useNextMidnightFallback) {
            MytTime.formatCountdown(MytTime.nextMytMidnightInstant(now), now)
        } else {
            MytTime.formatCountdownIso(targetIso, now)
        }
    }

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = Color(0x66000000),
        border = BorderStroke(1.dp, GoldPrimary.copy(alpha = 0.35f)),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = MutedText,
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = text,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
                fontSize = 13.sp,
                color = GoldLight,
            )
        }
    }
}

@Composable
fun DiscordSignInCard(
    session: SessionState,
    title: String,
    subtitle: String,
    onSignInClick: () -> Unit,
) {
    LuxuryCard(goldAccent = true, modifier = Modifier.padding(vertical = 16.dp)) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.padding(24.dp),
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(52.dp)
                    .clip(CircleShape)
                    .background(GoldPrimary.copy(alpha = 0.16f))
                    .border(1.dp, GoldPrimary.copy(alpha = 0.45f), CircleShape),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Lock,
                    contentDescription = null,
                    tint = GoldLight,
                )
            }

            Text(
                text = title,
                style = MaterialTheme.typography.headlineMedium,
                color = Color.White,
                textAlign = TextAlign.Center,
            )

            Text(
                text = if (!session.isAuthenticated) {
                    subtitle
                } else {
                    "Signed in as ${session.displayName}. Refreshing membership status in Malaysian WAV Community..."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MutedText,
                textAlign = TextAlign.Center,
            )

            if (!session.isAuthenticated) {
                Spacer(modifier = Modifier.height(4.dp))
                Button(
                    onClick = onSignInClick,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = GoldPrimary,
                        contentColor = ObsidianBg,
                    ),
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Text(
                        text = "Sign in with Discord",
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            } else if (!session.discordId.isNullOrBlank()) {
                Text(
                    text = "Discord ID: ${session.discordId}",
                    fontFamily = FontFamily.Monospace,
                    fontSize = 12.sp,
                    color = GoldDark,
                )
            }
        }
    }
}

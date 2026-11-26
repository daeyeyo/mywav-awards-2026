package com.mywav.awards2026.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val MywavDarkColors = darkColorScheme(
    primary = GoldPrimary,
    onPrimary = ObsidianBg,
    primaryContainer = Color(0xFF2B230E),
    onPrimaryContainer = GoldLight,
    secondary = SilverText,
    onSecondary = ObsidianBg,
    background = ObsidianBg,
    onBackground = Color(0xFFF8FAFC),
    surface = SurfaceDark,
    onSurface = Color(0xFFF8FAFC),
    surfaceVariant = SurfaceElevated,
    onSurfaceVariant = MutedText,
    outline = BorderSubtle,
    error = RoseError,
)

@Composable
fun MywavAwardsTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = MywavDarkColors,
        typography = MywavTypography,
        content = content,
    )
}

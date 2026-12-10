package com.sheikhai.os.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

private val SheikhDarkColorScheme = darkColorScheme(
    primary = ElectricCyan,
    onPrimary = TitaniumVoid,
    secondary = ElectricAzure,
    onSecondary = TitaniumVoid,
    tertiary = CobaltAccent,
    background = TitaniumVoid,
    onBackground = PlatinumText,
    surface = TitaniumSurface,
    onSurface = PlatinumText,
    surfaceVariant = TitaniumPanel,
    onSurfaceVariant = SilverMuted,
    outline = TitaniumBorder,
    error = CrimsonAlert
)

@Composable
fun SheikhAITheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = SheikhDarkColorScheme,
        typography = SheikhTypography,
        content = content
    )
}

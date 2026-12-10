package com.sheikhai.os.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object SheikhColors {
    val BlackTitanium = Color(0xFF06080D)
    val DeepSlate = Color(0xFF0A0F1A)
    val TitaniumPanel = Color(0xFF101726)
    val TitaniumBorder = Color(0xFF1E293B)
    val ElectricBlue = Color(0xFF00E5FF)
    val ElectricBlueDim = Color(0xFF0891B2)
    val PlatinumSilver = Color(0xFFE2E8F0)
    val MutedSilver = Color(0xFF94A3B8)
    val EmeraldActive = Color(0xFF10B981)
    val AmberWarn = Color(0xFFF59E0B)
    val CrimsonAlert = Color(0xFFEF4444)
}

private val SheikhDarkColorScheme = darkColorScheme(
    primary = SheikhColors.ElectricBlue,
    onPrimary = SheikhColors.BlackTitanium,
    secondary = SheikhColors.PlatinumSilver,
    onSecondary = SheikhColors.BlackTitanium,
    background = SheikhColors.BlackTitanium,
    onBackground = SheikhColors.PlatinumSilver,
    surface = SheikhColors.DeepSlate,
    onSurface = SheikhColors.PlatinumSilver,
    surfaceVariant = SheikhColors.TitaniumPanel,
    onSurfaceVariant = SheikhColors.MutedSilver,
    outline = SheikhColors.TitaniumBorder,
    error = SheikhColors.CrimsonAlert
)

private val SheikhTypography = Typography(
    headlineSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 20.sp,
        letterSpacing = (-0.3).sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontSize = 14.sp,
        lineHeight = 20.sp
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontSize = 11.sp,
        letterSpacing = 0.6.sp
    )
)

@Composable
fun SheikhAITheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = SheikhDarkColorScheme,
        typography = SheikhTypography,
        content = content
    )
}

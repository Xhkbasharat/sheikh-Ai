package com.sheikhai.os.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sheikhai.os.data.OrbState
import com.sheikhai.os.ui.theme.SheikhColors
import kotlin.math.cos
import kotlin.math.sin

@Composable
fun SheikhLogoMark(modifier: Modifier = Modifier, size: Dp = 32.dp, showWordmark: Boolean = true) {
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Canvas(modifier = Modifier.size(size)) {
            val cx = this.size.width / 2f
            val cy = this.size.height / 2f
            val rOuter = this.size.minDimension * 0.44f
            val rInner = this.size.minDimension * 0.28f

            val outerHex = Path()
            val innerHex = Path()
            for (i in 0 until 6) {
                val angle = Math.toRadians((60 * i - 30).toDouble())
                val ox = cx + (rOuter * cos(angle)).toFloat()
                val oy = cy + (rOuter * sin(angle)).toFloat()
                val ix = cx + (rInner * cos(angle)).toFloat()
                val iy = cy + (rInner * sin(angle)).toFloat()
                if (i == 0) {
                    outerHex.moveTo(ox, oy)
                    innerHex.moveTo(ix, iy)
                } else {
                    outerHex.lineTo(ox, oy)
                    innerHex.lineTo(ix, iy)
                }
            }
            outerHex.close()
            innerHex.close()

            drawPath(
                path = outerHex,
                color = SheikhColors.ElectricBlue,
                style = Stroke(width = this.size.minDimension * 0.08f, cap = StrokeCap.Round)
            )
            drawPath(
                path = innerHex,
                color = SheikhColors.PlatinumSilver.copy(alpha = 0.7f),
                style = Stroke(width = this.size.minDimension * 0.045f)
            )
            drawCircle(
                color = SheikhColors.ElectricBlue,
                radius = this.size.minDimension * 0.11f,
                center = Offset(cx, cy)
            )
        }

        if (showWordmark) {
            Column {
                Text(
                    text = "SHEIKH AI",
                    color = SheikhColors.PlatinumSilver,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 15.sp,
                    letterSpacing = 1.8.sp
                )
                Text(
                    text = "PERSONAL AI OS",
                    color = SheikhColors.ElectricBlue,
                    fontFamily = FontFamily.Monospace,
                    fontSize = 9.sp,
                    letterSpacing = 1.4.sp
                )
            }
        }
    }
}

@Composable
fun SheikhAiOrb(
    state: OrbState,
    audioLevel: Float = 0f,
    size: Dp = 176.dp,
    modifier: Modifier = Modifier
) {
    val transition = rememberInfiniteTransition(label = "sheikh_orb")
    val rotation by transition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = when (state) {
                    OrbState.THINKING, OrbState.EXECUTING -> 3200
                    OrbState.SPEAKING, OrbState.LISTENING -> 5500
                    else -> 12000
                },
                easing = LinearEasing
            )
        ),
        label = "orb_rotation"
    )
    val pulse by transition.animateFloat(
        initialValue = 0.92f,
        targetValue = 1.08f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1500, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "orb_pulse"
    )

    val primaryGlow = when (state) {
        OrbState.LISTENING -> Color(0xFF00E5FF)
        OrbState.THINKING -> Color(0xFFA855F7)
        OrbState.SPEAKING -> Color(0xFF38BDF8)
        OrbState.EXECUTING -> Color(0xFF10B981)
        OrbState.DISCONNECTED -> Color(0xFFEF4444)
        OrbState.IDLE -> Color(0xFF00B8D4)
    }

    Box(modifier = modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.size(size)) {
            val center = Offset(this.size.width / 2f, this.size.height / 2f)
            val baseRadius = this.size.minDimension * 0.32f
            val reactiveScale = pulse + (audioLevel.coerceIn(0f, 1f) * 0.18f)

            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        primaryGlow.copy(alpha = 0.34f),
                        primaryGlow.copy(alpha = 0.08f),
                        Color.Transparent
                    ),
                    center = center,
                    radius = this.size.minDimension * 0.5f * reactiveScale
                )
            )

            rotate(degrees = rotation, pivot = center) {
                drawArc(
                    color = primaryGlow.copy(alpha = 0.78f),
                    startAngle = 0f,
                    sweepAngle = 220f,
                    useCenter = false,
                    style = Stroke(width = 4.dp.toPx(), cap = StrokeCap.Round)
                )
            }

            rotate(degrees = -rotation * 1.3f, pivot = center) {
                drawCircle(
                    color = SheikhColors.PlatinumSilver.copy(alpha = 0.4f),
                    radius = baseRadius * 1.18f,
                    style = Stroke(width = 1.5.dp.toPx())
                )
            }

            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        Color.White.copy(alpha = 0.9f),
                        primaryGlow,
                        SheikhColors.BlackTitanium
                    ),
                    center = center,
                    radius = baseRadius * reactiveScale
                ),
                radius = baseRadius * reactiveScale * 0.76f,
                center = center
            )
        }
    }
}

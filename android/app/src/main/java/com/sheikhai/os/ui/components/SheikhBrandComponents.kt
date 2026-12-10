package com.sheikhai.os.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sheikhai.os.theme.CobaltAccent
import com.sheikhai.os.theme.ElectricAzure
import com.sheikhai.os.theme.ElectricCyan
import com.sheikhai.os.theme.PlatinumText
import com.sheikhai.os.theme.SilverMuted
import com.sheikhai.os.theme.TitaniumBorder
import com.sheikhai.os.theme.TitaniumPanel
import com.sheikhai.os.theme.TitaniumSurface
import kotlin.math.cos
import kotlin.math.sin

enum class OrbMode { IDLE, LISTENING, THINKING, SPEAKING, EXECUTING }

@Composable
fun SheikhHexLogo(size: Dp = 36.dp) {
    Canvas(modifier = Modifier.size(size)) {
        val cx = this.size.width / 2f
        val cy = this.size.height / 2f
        val r = this.size.minDimension * 0.44f
        val hexPath = Path().apply {
            for (i in 0..5) {
                val angle = Math.toRadians((60 * i - 30).toDouble())
                val x = cx + (r * cos(angle)).toFloat()
                val y = cy + (r * sin(angle)).toFloat()
                if (i == 0) moveTo(x, y) else lineTo(x, y)
            }
            close()
        }
        drawPath(
            path = hexPath,
            color = TitaniumPanel
        )
        drawPath(
            path = hexPath,
            brush = Brush.linearGradient(listOf(ElectricCyan, CobaltAccent)),
            style = Stroke(width = 3.5f)
        )
        drawCircle(
            color = ElectricAzure,
            radius = r * 0.56f,
            center = Offset(cx, cy),
            style = Stroke(width = 2.5f)
        )
        drawCircle(
            color = ElectricCyan,
            radius = r * 0.22f,
            center = Offset(cx, cy)
        )
    }
}

@Composable
fun AnimatedAIOrb(
    mode: OrbMode,
    audioLevel: Float = 0.2f,
    size: Dp = 156.dp,
    modifier: Modifier = Modifier
) {
    val transition = rememberInfiniteTransition(label = "orb")
    val spin by transition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = when (mode) {
                    OrbMode.THINKING, OrbMode.EXECUTING -> 2600
                    OrbMode.SPEAKING, OrbMode.LISTENING -> 4200
                    OrbMode.IDLE -> 9500
                },
                easing = LinearEasing
            )
        ),
        label = "spin"
    )
    val pulse by transition.animateFloat(
        initialValue = 0.92f,
        targetValue = 1.08f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1200),
            repeatMode = RepeatMode.Reverse
        ),
        label = "pulse"
    )

    val primaryColor = when (mode) {
        OrbMode.IDLE -> ElectricCyan
        OrbMode.LISTENING -> Color(0xFF22D3EE)
        OrbMode.THINKING -> Color(0xFF60A5FA)
        OrbMode.SPEAKING -> Color(0xFF34D399)
        OrbMode.EXECUTING -> Color(0xFF38BDF8)
    }

    Box(modifier = modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val cx = this.size.width / 2f
            val cy = this.size.height / 2f
            val baseRadius = this.size.minDimension * 0.36f * (pulse + audioLevel * 0.14f)

            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(primaryColor.copy(alpha = 0.26f), Color.Transparent),
                    center = Offset(cx, cy),
                    radius = this.size.minDimension * 0.49f
                ),
                radius = this.size.minDimension * 0.49f,
                center = Offset(cx, cy)
            )

            rotate(spin, pivot = Offset(cx, cy)) {
                drawCircle(
                    color = primaryColor.copy(alpha = 0.85f),
                    radius = baseRadius * 1.18f,
                    center = Offset(cx, cy),
                    style = Stroke(width = 3f)
                )
            }

            rotate(-spin * 0.7f, pivot = Offset(cx, cy)) {
                drawCircle(
                    color = PlatinumText.copy(alpha = 0.45f),
                    radius = baseRadius * 0.92f,
                    center = Offset(cx, cy),
                    style = Stroke(width = 2f)
                )
            }

            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(ElectricCyan, CobaltAccent.copy(alpha = 0.75f), TitaniumSurface),
                    center = Offset(cx, cy),
                    radius = baseRadius * 0.64f
                ),
                radius = baseRadius * 0.64f,
                center = Offset(cx, cy)
            )
        }
    }
}

@Composable
fun TitaniumCard(
    title: String,
    subtitle: String? = null,
    modifier: Modifier = Modifier,
    badge: String? = null,
    content: @Composable () -> Unit
) {
    Surface(
        modifier = modifier,
        color = TitaniumSurface,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, TitaniumBorder)
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = title,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = PlatinumText
                    )
                    if (!subtitle.isNullOrBlank()) {
                        Text(
                            text = subtitle,
                            fontSize = 11.sp,
                            color = SilverMuted
                        )
                    }
                }
                if (!badge.isNullOrBlank()) {
                    Surface(
                        color = TitaniumPanel,
                        shape = RoundedCornerShape(6.dp),
                        border = BorderStroke(1.dp, ElectricCyan.copy(alpha = 0.35f))
                    ) {
                        Text(
                            text = badge,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace,
                            color = ElectricCyan
                        )
                    }
                }
            }
            content()
        }
    }
}

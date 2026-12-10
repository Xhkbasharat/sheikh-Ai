package com.sheikhai.companion

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.media.ToneGenerator
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Build
import android.os.IBinder
import android.os.VibrationEffect
import android.os.Vibrator
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import kotlin.math.min

class CompanionSyncService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    @Volatile
    private var activeWebSocket: WebSocket? = null
    @Volatile
    private var wsConnected: Boolean = false
    private var reconnectAttempt = 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        ensureNotificationChannel()
        val notif = Notification.Builder(this, CHANNEL_ID)
            .setContentTitle("SHEIKH AI Companion Connected")
            .setContentText("Authenticated WSS + HTTPS telemetry bridge active")
            .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .setOngoing(true)
            .build()
        startForeground(101, notif)

        connectWebSocketLoop()

        scope.launch {
            while (isActive) {
                syncOnce()
                delay(15_000L)
            }
        }
        return START_STICKY
    }

    private fun connectWebSocketLoop() {
        scope.launch {
            while (isActive) {
                val token = CompanionPrefs.getDeviceToken(this@CompanionSyncService)
                val serverUrl = CompanionPrefs.getServerUrl(this@CompanionSyncService)
                if (token.isNullOrBlank() || serverUrl.isBlank()) {
                    delay(5_000L)
                    continue
                }
                if (activeWebSocket != null && wsConnected) {
                    delay(5_000L)
                    continue
                }

                runCatching {
                    activeWebSocket?.cancel()
                    activeWebSocket = CompanionApiClient.openDeviceWebSocket(
                        serverUrl = serverUrl,
                        token = token,
                        listener = object : WebSocketListener() {
                            override fun onOpen(webSocket: WebSocket, response: Response) {
                                wsConnected = true
                                reconnectAttempt = 0
                                pushTelemetryViaWs(webSocket)
                            }

                            override fun onMessage(webSocket: WebSocket, text: String) {
                                runCatching {
                                    val json = JSONObject(text)
                                    val type = json.optString("type")
                                    if (type == "action:queued") {
                                        val actObj = json.optJSONObject("action") ?: return
                                        val act = PendingSafeAction(
                                            id = actObj.getString("id"),
                                            actionType = actObj.getString("actionType"),
                                            targetId = actObj.optString("targetId", ""),
                                            label = actObj.optString("label", "")
                                        )
                                        val perms = CompanionPrefs.getPermissions(this@CompanionSyncService)
                                        if (perms.safeActions) {
                                            val result = handleSafeAction(act, perms)
                                            webSocket.send(
                                                CompanionApiClient.buildWsActionAckFrame(act.id, "completed", result)
                                            )
                                        }
                                    }
                                }
                            }

                            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                                wsConnected = false
                                activeWebSocket = null
                            }

                            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                                wsConnected = false
                                activeWebSocket = null
                            }
                        }
                    )
                }

                reconnectAttempt = min(reconnectAttempt + 1, 5)
                val backoffMs = (2_000L shl (reconnectAttempt - 1)).coerceAtMost(30_000L)
                delay(backoffMs)
            }
        }
    }

    private fun pushTelemetryViaWs(ws: WebSocket) {
        val perms = CompanionPrefs.getPermissions(this)
        val (pct, charging, chargeType) = readBattery()
        val netType = readNetworkType()
        val frame = CompanionApiClient.buildWsTelemetryFrame(
            batteryPercent = if (perms.battery) pct else null,
            isCharging = if (perms.battery) charging else false,
            chargingType = if (perms.battery) chargeType else "unknown",
            networkType = if (perms.connectivity) netType else "unknown",
            permissions = perms
        )
        ws.send(frame)
    }

    private fun syncOnce() {
        val token = CompanionPrefs.getDeviceToken(this) ?: return
        val serverUrl = CompanionPrefs.getServerUrl(this)
        if (serverUrl.isBlank()) return
        val perms = CompanionPrefs.getPermissions(this)

        val ws = activeWebSocket
        if (ws != null && wsConnected) {
            runCatching {
                pushTelemetryViaWs(ws)
                return
            }
        }

        // HTTPS fallback if WebSocket is reconnecting
        runCatching {
            val (pct, charging, chargeType) = readBattery()
            val netType = readNetworkType()
            CompanionApiClient.pushTelemetry(
                serverUrl = serverUrl,
                token = token,
                batteryPercent = if (perms.battery) pct else null,
                isCharging = if (perms.battery) charging else false,
                chargingType = if (perms.battery) chargeType else "unknown",
                networkType = if (perms.connectivity) netType else "unknown",
                permissions = perms
            )

            if (perms.safeActions) {
                val pending = CompanionApiClient.pollPendingActions(serverUrl, token)
                for (act in pending) {
                    val result = handleSafeAction(act, perms)
                    CompanionApiClient.ackAction(serverUrl, token, act.id, "completed", result)
                }
            }
        }
    }

    private fun handleSafeAction(act: PendingSafeAction, perms: CompanionPermissions): String {
        return when (act.actionType) {
            "find_phone" -> {
                triggerFindMyPhoneAlert()
                "Find My Phone alert triggered on Android device."
            }
            "open_app" -> {
                val launch = packageManager.getLaunchIntentForPackage(act.targetId)
                if (launch != null) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    startActivity(launch)
                    "Opened ${act.targetId}"
                } else {
                    "App ${act.targetId} not installed"
                }
            }
            "sync_reminder" -> {
                postReminderNotification(act.targetId)
                "Synced reminder: ${act.targetId}"
            }
            "clipboard_sync" -> {
                if (!perms.clipboard) {
                    "Rejected clipboard sync: clipboard permission disabled by user."
                } else {
                    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                    cm?.setPrimaryClip(ClipData.newPlainText("SHEIKH AI Clipboard", act.targetId))
                    "Clipboard updated safely."
                }
            }
            else -> "Acknowledged ${act.actionType}"
        }
    }

    private fun triggerFindMyPhoneAlert() {
        runCatching {
            val vib = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vib?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 400, 150, 400), -1))
            }
        }
        runCatching {
            val tg = ToneGenerator(AudioManager.STREAM_ALARM, 90)
            tg.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 1800)
        }
    }

    private fun postReminderNotification(text: String) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val n = Notification.Builder(this, CHANNEL_ID)
            .setContentTitle("SHEIKH AI Reminder")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .build()
        nm.notify((System.currentTimeMillis() % 10000).toInt(), n)
    }

    private fun readBattery(): Triple<Int?, Boolean, String> {
        val status = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            ?: return Triple(null, false, "unknown")
        val level = status.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = status.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
        val pct = if (level >= 0 && scale > 0) (level * 100) / scale else null
        val plugged = status.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
        val charging = plugged != 0
        val type = when (plugged) {
            BatteryManager.BATTERY_PLUGGED_AC -> "ac"
            BatteryManager.BATTERY_PLUGGED_USB -> "usb"
            BatteryManager.BATTERY_PLUGGED_WIRELESS -> "wireless"
            else -> "none"
        }
        return Triple(pct, charging, type)
    }

    private fun readNetworkType(): String {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return "unknown"
        val net = cm.activeNetwork ?: return "offline"
        val caps = cm.getNetworkCapabilities(net) ?: return "offline"
        return when {
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "5g"
            else -> "unknown"
        }
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(
                CHANNEL_ID,
                "SHEIKH AI Companion Sync",
                NotificationManager.IMPORTANCE_LOW
            )
            nm.createNotificationChannel(ch)
        }
    }

    override fun onDestroy() {
        runCatching { activeWebSocket?.close(1000, "Service stopped") }
        activeWebSocket = null
        wsConnected = false
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL_ID = "sheikh_companion_sync"
    }
}

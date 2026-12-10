package com.sheikhai.companion

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Build
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Reads genuine Android BatteryManager and ConnectivityManager state
 * (only when the user has granted those companion toggles) and syncs
 * over HTTPS to the paired SHEIKH AI backend.
 */
object DeviceTelemetrySync {

    fun pushCurrentTelemetry(context: Context): Boolean {
        val prefs = context.getSharedPreferences("sheikh_companion_secure", Context.MODE_PRIVATE)
        val serverBase = prefs.getString("server_base_url", null)?.trimEnd('/') ?: return false
        val deviceToken = prefs.getString("device_bearer_token", null) ?: return false

        val allowBattery = prefs.getBoolean("perm_battery", false)
        val allowConnectivity = prefs.getBoolean("perm_connectivity", false)

        val payload = JSONObject().apply {
            put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}".trim())
            put("androidVersion", "Android ${Build.VERSION.RELEASE}")
            put("appVersion", "1.0.0")
            put("isOnline", true)
        }

        if (allowBattery) {
            val batteryIntent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            if (batteryIntent != null) {
                val level = batteryIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
                val scale = batteryIntent.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
                val pct = if (level >= 0 && scale > 0) ((level * 100f) / scale).toInt() else -1
                val status = batteryIntent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
                val isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
                    status == BatteryManager.BATTERY_STATUS_FULL
                val plugged = batteryIntent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
                val chargingType = when (plugged) {
                    BatteryManager.BATTERY_PLUGGED_AC -> "ac"
                    BatteryManager.BATTERY_PLUGGED_USB -> "usb"
                    BatteryManager.BATTERY_PLUGGED_WIRELESS -> "wireless"
                    else -> "none"
                }
                if (pct in 0..100) payload.put("batteryPercent", pct)
                payload.put("isCharging", isCharging)
                payload.put("chargingType", chargingType)
            }
        }

        if (allowConnectivity) {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val caps = cm?.getNetworkCapabilities(cm.activeNetwork)
            val netType = when {
                caps == null -> "offline"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "5g"
                else -> "unknown"
            }
            payload.put("networkType", netType)
        }

        return try {
            val conn = (URL("$serverBase/api/companion/telemetry").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 8000
                readTimeout = 8000
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Authorization", "Bearer $deviceToken")
            }
            conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val ok = conn.responseCode in 200..299
            conn.disconnect()
            ok
        } catch (_: Exception) {
            false
        }
    }
}

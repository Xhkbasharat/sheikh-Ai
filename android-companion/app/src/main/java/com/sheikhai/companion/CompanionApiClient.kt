package com.sheikhai.companion

import android.content.Context
import android.os.Build
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID
import java.util.concurrent.TimeUnit

data class CompanionPermissions(
    val battery: Boolean = true,
    val connectivity: Boolean = true,
    val notifications: Boolean = true,
    val calls: Boolean = true,
    val messages: Boolean = true,
    val safeActions: Boolean = true,
    val camera: Boolean = false,
    val microphone: Boolean = false,
    val clipboard: Boolean = false,
    val files: Boolean = true
)

data class PendingSafeAction(
    val id: String,
    val actionType: String,
    val targetId: String,
    val label: String
)

object CompanionPrefs {
    private const val PREFS = "sheikh_ai_companion_prefs"

    fun saveServerUrl(ctx: Context, url: String) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString("server_url", url.trimEnd('/')).apply()
    }

    fun getServerUrl(ctx: Context): String =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString("server_url", "") ?: ""

    fun saveDeviceToken(ctx: Context, token: String?) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString("device_token", token).apply()
    }

    fun getDeviceToken(ctx: Context): String? =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString("device_token", null)

    fun saveDeviceName(ctx: Context, name: String) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString("device_name", name).apply()
    }

    fun getDeviceName(ctx: Context): String =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString("device_name", "${Build.MANUFACTURER} ${Build.MODEL}") ?: "Android Phone"

    fun savePermissions(ctx: Context, p: CompanionPermissions) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putBoolean("perm_battery", p.battery)
            .putBoolean("perm_connectivity", p.connectivity)
            .putBoolean("perm_notifications", p.notifications)
            .putBoolean("perm_calls", p.calls)
            .putBoolean("perm_messages", p.messages)
            .putBoolean("perm_safe_actions", p.safeActions)
            .putBoolean("perm_camera", p.camera)
            .putBoolean("perm_microphone", p.microphone)
            .putBoolean("perm_clipboard", p.clipboard)
            .putBoolean("perm_files", p.files)
            .apply()
    }

    fun getPermissions(ctx: Context): CompanionPermissions {
        val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return CompanionPermissions(
            battery = sp.getBoolean("perm_battery", true),
            connectivity = sp.getBoolean("perm_connectivity", true),
            notifications = sp.getBoolean("perm_notifications", true),
            calls = sp.getBoolean("perm_calls", true),
            messages = sp.getBoolean("perm_messages", true),
            safeActions = sp.getBoolean("perm_safe_actions", true),
            camera = sp.getBoolean("perm_camera", false),
            microphone = sp.getBoolean("perm_microphone", false),
            clipboard = sp.getBoolean("perm_clipboard", false),
            files = sp.getBoolean("perm_files", true)
        )
    }
}

object CompanionApiClient {
    private val okHttpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .pingInterval(20, TimeUnit.SECONDS)
            .connectTimeout(12, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .build()
    }

    fun openDeviceWebSocket(
        serverUrl: String,
        token: String,
        listener: WebSocketListener
    ): WebSocket {
        val cleanBase = serverUrl.trimEnd('/')
        val wsBase = when {
            cleanBase.startsWith("https://") -> "wss://${cleanBase.removePrefix("https://")}"
            cleanBase.startsWith("http://") -> "ws://${cleanBase.removePrefix("http://")}"
            else -> "wss://$cleanBase"
        }
        val encodedToken = URLEncoder.encode(token, "UTF-8")
        val req = Request.Builder()
            .url("$wsBase/api/device-ws?role=android&token=$encodedToken")
            .addHeader("Authorization", "Bearer $token")
            .build()
        return okHttpClient.newWebSocket(req, listener)
    }

    fun buildWsTelemetryFrame(
        batteryPercent: Int?,
        isCharging: Boolean,
        chargingType: String,
        networkType: String,
        permissions: CompanionPermissions
    ): String {
        val payload = JSONObject().apply {
            if (batteryPercent != null) put("batteryPercent", batteryPercent)
            put("isCharging", isCharging)
            put("chargingType", chargingType)
            put("networkType", networkType)
            put("isOnline", networkType != "offline")
            put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}")
            put("androidVersion", "Android ${Build.VERSION.RELEASE}")
            put("appVersion", "1.1.0")
            put("permissions", JSONObject().apply {
                put("battery", permissions.battery)
                put("connectivity", permissions.connectivity)
                put("notifications", permissions.notifications)
                put("calls", permissions.calls)
                put("messages", permissions.messages)
                put("safeActions", permissions.safeActions)
                put("camera", permissions.camera)
                put("microphone", permissions.microphone)
                put("clipboard", permissions.clipboard)
                put("files", permissions.files)
            })
        }
        return JSONObject().apply {
            put("type", "telemetry")
            put("eventId", UUID.randomUUID().toString())
            put("payload", payload)
        }.toString()
    }

    fun buildWsActionAckFrame(actionId: String, status: String, message: String): String {
        return JSONObject().apply {
            put("type", "action:ack")
            put("eventId", UUID.randomUUID().toString())
            put("actionId", actionId)
            put("status", status)
            put("resultMessage", message)
        }.toString()
    }

    private fun request(
        baseUrl: String,
        path: String,
        method: String,
        bearerToken: String? = null,
        body: JSONObject? = null
    ): JSONObject {
        val cleanBase = baseUrl.trimEnd('/')
        val conn = (URL("$cleanBase$path").openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 12000
            readTimeout = 15000
            setRequestProperty("Accept", "application/json")
            if (bearerToken != null) {
                setRequestProperty("Authorization", "Bearer $bearerToken")
            }
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            }
        }
        if (body != null) {
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(body.toString()) }
        }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.let { BufferedReader(InputStreamReader(it)).use { br -> br.readText() } } ?: "{}"
        conn.disconnect()
        val json = try { JSONObject(text) } catch (_: Exception) { JSONObject() }
        if (code !in 200..299) {
            throw RuntimeException(json.optString("error", "HTTP $code"))
        }
        return json
    }

    fun completePairing(
        serverUrl: String,
        code: String,
        deviceName: String,
        permissions: CompanionPermissions
    ): String {
        val body = JSONObject().apply {
            put("code", code)
            put("deviceName", deviceName)
            put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}")
            put("androidVersion", "Android ${Build.VERSION.RELEASE}")
            put("platform", "android_native")
            put("permissions", JSONObject().apply {
                put("battery", permissions.battery)
                put("connectivity", permissions.connectivity)
                put("notifications", permissions.notifications)
                put("calls", permissions.calls)
                put("messages", permissions.messages)
                put("safeActions", permissions.safeActions)
                put("camera", permissions.camera)
                put("microphone", permissions.microphone)
                put("clipboard", permissions.clipboard)
                put("files", permissions.files)
            })
        }
        val res = request(serverUrl, "/api/companion/pair/complete", "POST", null, body)
        return res.getString("deviceToken")
    }

    fun pushTelemetry(
        serverUrl: String,
        token: String,
        batteryPercent: Int?,
        isCharging: Boolean,
        chargingType: String,
        networkType: String,
        permissions: CompanionPermissions
    ) {
        val body = JSONObject().apply {
            if (batteryPercent != null) put("batteryPercent", batteryPercent)
            put("isCharging", isCharging)
            put("chargingType", chargingType)
            put("networkType", networkType)
            put("isOnline", networkType != "offline")
            put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}")
            put("androidVersion", "Android ${Build.VERSION.RELEASE}")
            put("appVersion", "1.1.0")
            put("permissions", JSONObject().apply {
                put("battery", permissions.battery)
                put("connectivity", permissions.connectivity)
                put("notifications", permissions.notifications)
                put("calls", permissions.calls)
                put("messages", permissions.messages)
                put("safeActions", permissions.safeActions)
                put("camera", permissions.camera)
                put("microphone", permissions.microphone)
                put("clipboard", permissions.clipboard)
                put("files", permissions.files)
            })
        }
        request(serverUrl, "/api/companion/telemetry", "POST", token, body)
    }

    fun pushNotification(
        serverUrl: String,
        token: String,
        id: String,
        kind: String,
        appName: String,
        packageName: String,
        sender: String,
        bodyText: String
    ) {
        val body = JSONObject().apply {
            put("id", id)
            put("kind", kind)
            put("appName", appName)
            put("packageName", packageName)
            put("sender", sender)
            put("title", sender)
            put("body", bodyText)
            put("canDismiss", true)
        }
        request(serverUrl, "/api/companion/notifications", "POST", token, body)
    }

    fun pollPendingActions(serverUrl: String, token: String): List<PendingSafeAction> {
        val res = request(serverUrl, "/api/companion/actions/pending", "GET", token, null)
        val arr = res.optJSONArray("actions") ?: return emptyList()
        val list = mutableListOf<PendingSafeAction>()
        for (i in 0 until arr.length()) {
            val obj = arr.getJSONObject(i)
            list.add(
                PendingSafeAction(
                    id = obj.getString("id"),
                    actionType = obj.getString("actionType"),
                    targetId = obj.optString("targetId", ""),
                    label = obj.optString("label", "")
                )
            )
        }
        return list
    }

    fun ackAction(serverUrl: String, token: String, actionId: String, status: String, message: String) {
        val body = JSONObject().apply {
            put("status", status)
            put("resultMessage", message)
        }
        request(serverUrl, "/api/companion/actions/$actionId/ack", "POST", token, body)
    }
}

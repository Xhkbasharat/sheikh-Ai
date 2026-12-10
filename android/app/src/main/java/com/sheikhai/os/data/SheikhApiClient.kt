package com.sheikhai.os.data

import com.sheikhai.os.auth.SessionManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class AndroidChatMessage(
    val id: String,
    val role: String,
    val text: String,
    val timestamp: String
)

data class AndroidTask(
    val id: String,
    val title: String,
    val status: String,
    val priority: String
)

data class AndroidMemory(
    val id: Int,
    val title: String,
    val category: String,
    val content: String
)

data class AndroidNotification(
    val id: Int,
    val title: String,
    val message: String,
    val severity: String,
    val isRead: Boolean
)

data class AndroidSubsystemStatus(
    val name: String,
    val status: String,
    val detail: String
)

class SheikhApiClient(
    private val sessionManager: SessionManager,
    private val defaultBaseUrl: String
) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    private fun baseUrl(): String = sessionManager.getBackendUrl(defaultBaseUrl)

    fun getOkHttpClient(): OkHttpClient = client

    fun streamChat(
        messages: List<AndroidChatMessage>,
        model: String = "gemini-3.1-flash-lite",
        persona: String = "jarvis"
    ): Flow<String> = callbackFlow {
        val token = sessionManager.getActiveBearerToken()
        val msgArray = JSONArray().apply {
            messages.forEach { m ->
                put(JSONObject().apply {
                    put("role", m.role)
                    put("text", m.text)
                })
            }
        }
        val bodyJson = JSONObject().apply {
            put("messages", msgArray)
            put("model", model)
            put("persona", persona)
            put("injectMemories", true)
        }

        val reqBuilder = Request.Builder()
            .url("${baseUrl()}/api/chat/stream")
            .post(bodyJson.toString().toRequestBody(jsonMedia))
            .header("Accept", "text/event-stream")
        if (!token.isNullOrBlank()) {
            reqBuilder.header("Authorization", "Bearer $token")
        }

        val factory = EventSources.createFactory(client)
        val listener = object : EventSourceListener() {
            override fun onEvent(eventSource: EventSource, id: String?, type: String?, data: String) {
                try {
                    val json = JSONObject(data)
                    if (type == "chunk" && json.has("text")) {
                        trySend(json.getString("text"))
                    } else if (type == "error" && json.has("error")) {
                        close(IllegalStateException(json.getString("error")))
                    } else if (type == "done") {
                        close()
                    }
                } catch (_: Exception) {
                }
            }

            override fun onClosed(eventSource: EventSource) {
                close()
            }

            override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                close(t ?: IllegalStateException("SSE HTTP ${response?.code}"))
            }
        }

        val source = factory.newEventSource(reqBuilder.build(), listener)
        awaitClose { source.cancel() }
    }

    suspend fun fetchSystemStatus(): List<AndroidSubsystemStatus> = withContext(Dispatchers.IO) {
        val token = sessionManager.getActiveBearerToken()
        val req = Request.Builder()
            .url("${baseUrl()}/api/system/status")
            .apply { if (!token.isNullOrBlank()) header("Authorization", "Bearer $token") }
            .build()
        client.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return@withContext emptyList()
            val obj = JSONObject(res.body?.string() ?: "{}")
            val arr = obj.optJSONArray("subsystems") ?: JSONArray()
            List(arr.length()) { i ->
                val item = arr.getJSONObject(i)
                AndroidSubsystemStatus(
                    name = item.optString("name"),
                    status = item.optString("status"),
                    detail = item.optString("detail")
                )
            }
        }
    }

    suspend fun registerDevice(fcmToken: String? = null): Boolean = withContext(Dispatchers.IO) {
        val token = sessionManager.getActiveBearerToken() ?: return@withContext false
        val json = JSONObject().apply {
            put("deviceId", sessionManager.getOrCreateDeviceId())
            put("platform", "android")
            put("deviceName", sessionManager.getDeviceLabel())
            put("appVersion", "4.8.0")
            if (!fcmToken.isNullOrBlank()) put("fcmToken", fcmToken)
        }
        val req = Request.Builder()
            .url("${baseUrl()}/api/sync/device")
            .post(json.toString().toRequestBody(jsonMedia))
            .header("Authorization", "Bearer $token")
            .build()
        client.newCall(req).execute().use { it.isSuccessful }
    }

    suspend fun registerPushToken(fcmToken: String): Boolean = withContext(Dispatchers.IO) {
        val token = sessionManager.getActiveBearerToken() ?: return@withContext false
        val json = JSONObject().apply {
            put("token", fcmToken)
            put("platform", "android")
            put("deviceLabel", sessionManager.getDeviceLabel())
        }
        val req = Request.Builder()
            .url("${baseUrl()}/api/proactive/push/register")
            .post(json.toString().toRequestBody(jsonMedia))
            .header("Authorization", "Bearer $token")
            .build()
        client.newCall(req).execute().use { it.isSuccessful }
    }

    suspend fun pullSyncTasks(): List<AndroidTask> = withContext(Dispatchers.IO) {
        val token = sessionManager.getActiveBearerToken() ?: return@withContext emptyList()
        val req = Request.Builder()
            .url("${baseUrl()}/api/sync/snapshot")
            .header("Authorization", "Bearer $token")
            .build()
        client.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return@withContext emptyList()
            val obj = JSONObject(res.body?.string() ?: "{}")
            val arr = obj.optJSONArray("tasks") ?: JSONArray()
            List(arr.length()) { i ->
                val t = arr.getJSONObject(i)
                AndroidTask(
                    id = t.optString("id"),
                    title = t.optString("title"),
                    status = t.optString("status", "backlog"),
                    priority = t.optString("priority", "medium")
                )
            }
        }
    }

    suspend fun pushTasksDelta(tasks: List<AndroidTask>): Boolean = withContext(Dispatchers.IO) {
        val token = sessionManager.getActiveBearerToken() ?: return@withContext false
        val arr = JSONArray().apply {
            tasks.forEach { t ->
                put(JSONObject().apply {
                    put("id", t.id)
                    put("title", t.title)
                    put("status", t.status)
                    put("priority", t.priority)
                })
            }
        }
        val json = JSONObject().apply {
            put("deviceId", sessionManager.getOrCreateDeviceId())
            put("platform", "android")
            put("tasks", arr)
        }
        val req = Request.Builder()
            .url("${baseUrl()}/api/sync/push")
            .post(json.toString().toRequestBody(jsonMedia))
            .header("Authorization", "Bearer $token")
            .build()
        client.newCall(req).execute().use { it.isSuccessful }
    }

    suspend fun fetchMemories(): List<AndroidMemory> = withContext(Dispatchers.IO) {
        val token = sessionManager.getActiveBearerToken() ?: return@withContext emptyList()
        val req = Request.Builder()
            .url("${baseUrl()}/api/memory")
            .header("Authorization", "Bearer $token")
            .build()
        client.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return@withContext emptyList()
            val obj = JSONObject(res.body?.string() ?: "{}")
            val arr = obj.optJSONArray("memories") ?: JSONArray()
            List(arr.length()) { i ->
                val m = arr.getJSONObject(i)
                AndroidMemory(
                    id = m.optInt("id"),
                    title = m.optString("title"),
                    category = m.optString("category"),
                    content = m.optString("content")
                )
            }
        }
    }

    suspend fun fetchNotifications(): List<AndroidNotification> = withContext(Dispatchers.IO) {
        val token = sessionManager.getActiveBearerToken() ?: return@withContext emptyList()
        val req = Request.Builder()
            .url("${baseUrl()}/api/proactive/notifications")
            .header("Authorization", "Bearer $token")
            .build()
        client.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return@withContext emptyList()
            val obj = JSONObject(res.body?.string() ?: "{}")
            val arr = obj.optJSONArray("notifications") ?: JSONArray()
            List(arr.length()) { i ->
                val n = arr.getJSONObject(i)
                AndroidNotification(
                    id = n.optInt("id"),
                    title = n.optString("title"),
                    message = n.optString("message"),
                    severity = n.optString("severity", "info"),
                    isRead = n.optBoolean("isRead", false)
                )
            }
        }
    }

    suspend fun createAgentObjective(objective: String): String = withContext(Dispatchers.IO) {
        val token = sessionManager.getActiveBearerToken()
            ?: return@withContext "Sign in required to dispatch orchestrator objectives."
        val json = JSONObject().apply {
            put("objective", objective)
            put("executionMode", "approval")
        }
        val req = Request.Builder()
            .url("${baseUrl()}/api/orchestrator/tasks")
            .post(json.toString().toRequestBody(jsonMedia))
            .header("Authorization", "Bearer $token")
            .build()
        client.newCall(req).execute().use { res ->
            if (res.isSuccessful) {
                val obj = JSONObject(res.body?.string() ?: "{}")
                val task = obj.optJSONObject("task")
                "Objective planned: ${task?.optString("title") ?: objective}"
            } else {
                "Failed (${res.code}): ${res.body?.string()?.take(140) ?: "Unknown error"}"
            }
        }
    }

    suspend fun createNaturalReminder(text: String): String = withContext(Dispatchers.IO) {
        val token = sessionManager.getActiveBearerToken()
            ?: return@withContext "Sign in required to schedule cloud reminders."
        val json = JSONObject().apply {
            put("text", text)
            put("timezone", java.util.TimeZone.getDefault().id)
        }
        val req = Request.Builder()
            .url("${baseUrl()}/api/proactive/reminders")
            .post(json.toString().toRequestBody(jsonMedia))
            .header("Authorization", "Bearer $token")
            .build()
        client.newCall(req).execute().use { res ->
            if (res.isSuccessful) "Scheduled reminder: $text" else "Failed (${res.code})"
        }
    }

    suspend fun deleteAccount(): Boolean = withContext(Dispatchers.IO) {
        val token = sessionManager.getActiveBearerToken() ?: return@withContext false
        val json = JSONObject().apply {
            put("confirm", "DELETE ACCOUNT")
            put("revokeFirebase", true)
        }
        val req = Request.Builder()
            .url("${baseUrl()}/api/account")
            .delete(json.toString().toRequestBody(jsonMedia))
            .header("Authorization", "Bearer $token")
            .build()
        client.newCall(req).execute().use { it.isSuccessful }
    }
}

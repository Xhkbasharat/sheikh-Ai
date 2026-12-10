package com.sheikhai.os.network

import android.os.Build
import com.sheikhai.os.BuildConfig
import com.sheikhai.os.data.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.concurrent.TimeUnit

class SheikhApiClient(private val store: SecureTokenStore) {

    val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .writeTimeout(45, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    private fun baseUrl(): String = store.backendUrl.trimEnd('/')

    private fun authHeaders(builder: Request.Builder, token: String?): Request.Builder {
        if (!token.isNullOrBlank()) {
            builder.header("Authorization", "Bearer $token")
        }
        builder.header("Origin", baseUrl())
        return builder
    }

    suspend fun registerDevice(token: String) = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("deviceId", store.getOrCreateDeviceId())
            put("platform", "android")
            put("deviceName", "${Build.MANUFACTURER} ${Build.MODEL}")
            put("appVersion", BuildConfig.VERSION_NAME)
            put("pushEnabled", !store.fcmToken.isNullOrBlank())
        }
        val req = authHeaders(
            Request.Builder()
                .url("${baseUrl()}/api/sync/device")
                .post(body.toString().toRequestBody(jsonMedia)),
            token
        ).build()
        httpClient.newCall(req).execute().use { it.isSuccessful }
    }

    suspend fun registerFcmToken(token: String, fcmToken: String) = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("token", fcmToken)
            put("platform", "android")
            put("deviceName", "${Build.MANUFACTURER} ${Build.MODEL}")
        }
        val req = authHeaders(
            Request.Builder()
                .url("${baseUrl()}/api/notifications/devices")
                .post(body.toString().toRequestBody(jsonMedia)),
            token
        ).build()
        httpClient.newCall(req).execute().use { it.isSuccessful }
    }

    suspend fun pullSyncSnapshot(token: String): JSONObject? = withContext(Dispatchers.IO) {
        val req = authHeaders(
            Request.Builder().url("${baseUrl()}/api/sync/snapshot").get(),
            token
        ).build()
        httpClient.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) return@use null
            val raw = resp.body?.string() ?: return@use null
            JSONObject(raw)
        }
    }

    suspend fun pushSyncTasks(token: String, tasks: List<TaskRecord>): Boolean = withContext(Dispatchers.IO) {
        val tasksArr = JSONArray()
        tasks.forEach { t ->
            tasksArr.put(JSONObject().apply {
                put("id", t.id)
                put("title", t.title)
                put("priority", t.priority)
                put("status", t.status)
                put("updatedAt", t.updatedAt)
            })
        }
        val body = JSONObject().apply {
            put("deviceId", store.getOrCreateDeviceId())
            put("platform", "android")
            put("deviceName", "${Build.MANUFACTURER} ${Build.MODEL}")
            put("appVersion", BuildConfig.VERSION_NAME)
            put("tasks", tasksArr)
        }
        val req = authHeaders(
            Request.Builder()
                .url("${baseUrl()}/api/sync/push")
                .post(body.toString().toRequestBody(jsonMedia)),
            token
        ).build()
        httpClient.newCall(req).execute().use { it.isSuccessful }
    }

    suspend fun streamChat(
        token: String?,
        messages: List<ChatMessageItem>,
        model: String,
        tone: String,
        onChunk: (String) -> Unit,
        onError: (String) -> Unit
    ) = withContext(Dispatchers.IO) {
        val msgArray = JSONArray()
        messages.takeLast(14).forEach { m ->
            msgArray.put(JSONObject().apply {
                put("role", m.role)
                put("text", m.text)
            })
        }
        val body = JSONObject().apply {
            put("messages", msgArray)
            put("model", model)
            put("persona", tone)
            put("injectMemories", !token.isNullOrBlank())
        }
        val req = authHeaders(
            Request.Builder()
                .url("${baseUrl()}/api/chat/stream")
                .post(body.toString().toRequestBody(jsonMedia)),
            token
        ).build()

        try {
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    onError("HTTP ${resp.code}: ${resp.body?.string() ?: "Chat error"}")
                    return@use
                }
                val stream = resp.body?.byteStream() ?: return@use
                val reader = BufferedReader(InputStreamReader(stream))
                var currentEvent = "message"
                var line: String?
                while (reader.readLine().also { line = it } != null) {
                    val textLine = line ?: continue
                    when {
                        textLine.startsWith("event:") -> currentEvent = textLine.removePrefix("event:").trim()
                        textLine.startsWith("data:") -> {
                            val dataStr = textLine.removePrefix("data:").trim()
                            if (dataStr.isNotEmpty()) {
                                val obj = JSONObject(dataStr)
                                if (currentEvent == "chunk") {
                                    val delta = obj.optString("text", "")
                                    if (delta.isNotEmpty()) onChunk(delta)
                                } else if (currentEvent == "error") {
                                    onError(obj.optString("error", "Streaming error"))
                                }
                            }
                        }
                    }
                }
            }
        } catch (ex: Exception) {
            onError(ex.message ?: "Network error")
        }
    }

    suspend fun analyzeSharedAttachment(
        token: String?,
        prompt: String,
        attachment: SharedAttachment
    ): String = withContext(Dispatchers.IO) {
        val multipart = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart("prompt", prompt)
            .addFormDataPart(
                "files",
                attachment.name,
                attachment.bytes.toRequestBody(attachment.mimeType.toMediaType())
            )
            .build()

        val req = authHeaders(
            Request.Builder()
                .url("${baseUrl()}/api/multimodal/analyze")
                .post(multipart),
            token
        ).build()

        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string() ?: "{}"
            val json = JSONObject(raw)
            if (!resp.isSuccessful) {
                throw IllegalStateException(json.optString("error", "Attachment analysis failed"))
            }
            json.optString("responseMarkdown", json.optString("summary", raw))
        }
    }

    suspend fun createLiveSessionToken(token: String?, voiceName: String): String = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("voiceName", voiceName)
            put("language", "en")
            put("tone", store.selectedTone)
        }
        val req = authHeaders(
            Request.Builder()
                .url("${baseUrl()}/api/live/session")
                .post(body.toString().toRequestBody(jsonMedia)),
            token
        ).build()
        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string() ?: "{}"
            val json = JSONObject(raw)
            if (!resp.isSuccessful) {
                throw IllegalStateException(json.optString("error", "Unable to start voice session"))
            }
            json.getString("sessionToken")
        }
    }

    suspend fun fetchAgentWorkspace(token: String?): Pair<List<SpecialistAgentRecord>, List<OrchestratorTaskRecord>> =
        withContext(Dispatchers.IO) {
            val agentsReq = authHeaders(Request.Builder().url("${baseUrl()}/api/agents/catalog").get(), token).build()
            val agents = mutableListOf<SpecialistAgentRecord>()
            httpClient.newCall(agentsReq).execute().use { resp ->
                if (resp.isSuccessful) {
                    val arr = JSONObject(resp.body?.string() ?: "{}").optJSONArray("agents") ?: JSONArray()
                    for (i in 0 until arr.length()) {
                        val a = arr.getJSONObject(i)
                        agents.add(
                            SpecialistAgentRecord(
                                slug = a.optString("slug"),
                                name = a.optString("name"),
                                domain = a.optString("domain"),
                                description = a.optString("description")
                            )
                        )
                    }
                }
            }

            val tasks = mutableListOf<OrchestratorTaskRecord>()
            if (!token.isNullOrBlank()) {
                val wsReq = authHeaders(Request.Builder().url("${baseUrl()}/api/orchestrator/workspace").get(), token).build()
                httpClient.newCall(wsReq).execute().use { resp ->
                    if (resp.isSuccessful) {
                        val arr = JSONObject(resp.body?.string() ?: "{}").optJSONArray("tasks") ?: JSONArray()
                        for (i in 0 until arr.length()) {
                            val t = arr.getJSONObject(i)
                            tasks.add(
                                OrchestratorTaskRecord(
                                    id = t.optInt("id"),
                                    title = t.optString("title"),
                                    objective = t.optString("objective"),
                                    status = t.optString("status"),
                                    progressPercent = t.optInt("progressPercent", 0)
                                )
                            )
                        }
                    }
                }
            }
            agents to tasks
        }

    suspend fun planAndRunObjective(token: String, objective: String): Boolean = withContext(Dispatchers.IO) {
        val planBody = JSONObject().apply { put("objective", objective) }
        val planReq = authHeaders(
            Request.Builder().url("${baseUrl()}/api/orchestrator/plan").post(planBody.toString().toRequestBody(jsonMedia)),
            token
        ).build()
        val taskId = httpClient.newCall(planReq).execute().use { resp ->
            if (!resp.isSuccessful) return@withContext false
            JSONObject(resp.body?.string() ?: "{}").optJSONObject("task")?.optInt("id", -1) ?: -1
        }
        if (taskId <= 0) return@withContext false
        val execReq = authHeaders(
            Request.Builder().url("${baseUrl()}/api/orchestrator/tasks/$taskId/execute").post("{}".toRequestBody(jsonMedia)),
            token
        ).build()
        httpClient.newCall(execReq).execute().use { it.isSuccessful }
    }

    suspend fun fetchVaultMemories(token: String): List<VaultMemoryRecord> = withContext(Dispatchers.IO) {
        val req = authHeaders(Request.Builder().url("${baseUrl()}/api/memory/vault").get(), token).build()
        httpClient.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) return@use emptyList()
            val arr = JSONObject(resp.body?.string() ?: "{}").optJSONArray("memories") ?: JSONArray()
            buildList {
                for (i in 0 until arr.length()) {
                    val m = arr.getJSONObject(i)
                    add(
                        VaultMemoryRecord(
                            id = m.optInt("id"),
                            title = m.optString("title"),
                            content = m.optString("content"),
                            category = m.optString("category"),
                            consentStatus = m.optString("consentStatus"),
                            isSensitive = m.optBoolean("isSensitive", false)
                        )
                    )
                }
            }
        }
    }

    suspend fun updateMemoryConsent(token: String, memoryId: Int, approve: Boolean): Boolean = withContext(Dispatchers.IO) {
        val req = if (approve) {
            val body = JSONObject().apply { put("consentStatus", "approved") }
            authHeaders(Request.Builder().url("${baseUrl()}/api/memory/$memoryId").patch(body.toString().toRequestBody(jsonMedia)), token).build()
        } else {
            authHeaders(Request.Builder().url("${baseUrl()}/api/memory/$memoryId").delete(), token).build()
        }
        httpClient.newCall(req).execute().use { it.isSuccessful }
    }

    suspend fun fetchAutomations(token: String): Pair<List<AutomationJobRecord>, List<NotificationRecord>> =
        withContext(Dispatchers.IO) {
            val req = authHeaders(Request.Builder().url("${baseUrl()}/api/proactive/dashboard").get(), token).build()
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use emptyList<AutomationJobRecord>() to emptyList()
                val json = JSONObject(resp.body?.string() ?: "{}")
                val jobsArr = json.optJSONArray("jobs") ?: JSONArray()
                val jobs = buildList {
                    for (i in 0 until jobsArr.length()) {
                        val j = jobsArr.getJSONObject(i)
                        add(
                            AutomationJobRecord(
                                id = j.optInt("id"),
                                name = j.optString("name"),
                                status = j.optString("status"),
                                scheduleText = j.optString("scheduleExpression", j.optString("jobType"))
                            )
                        )
                    }
                }
                val notifArr = json.optJSONArray("notifications") ?: JSONArray()
                val notifs = buildList {
                    for (i in 0 until notifArr.length()) {
                        val n = notifArr.getJSONObject(i)
                        add(
                            NotificationRecord(
                                id = n.optInt("id"),
                                title = n.optString("title"),
                                message = n.optString("message"),
                                severity = n.optString("severity", "info"),
                                isRead = n.optBoolean("isRead", false),
                                requiresApproval = n.optBoolean("requiresApproval", false),
                                createdAt = n.optString("createdAt", "")
                            )
                        )
                    }
                }
                jobs to notifs
            }
        }

    suspend fun fetchSecurityAudit(token: String?): Pair<List<SecurityControlRecord>, List<SyncedDeviceRecord>> =
        withContext(Dispatchers.IO) {
            val req = authHeaders(Request.Builder().url("${baseUrl()}/api/security/audit").get(), token).build()
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use emptyList<SecurityControlRecord>() to emptyList()
                val json = JSONObject(resp.body?.string() ?: "{}")
                val ctrlArr = json.optJSONArray("controls") ?: JSONArray()
                val controls = buildList {
                    for (i in 0 until ctrlArr.length()) {
                        val c = ctrlArr.getJSONObject(i)
                        add(SecurityControlRecord(c.optString("id"), c.optString("name"), c.optString("status"), c.optString("detail")))
                    }
                }
                val devArr = json.optJSONArray("activeDevices") ?: JSONArray()
                val devices = buildList {
                    for (i in 0 until devArr.length()) {
                        val d = devArr.getJSONObject(i)
                        add(
                            SyncedDeviceRecord(
                                deviceId = d.optString("deviceId"),
                                platform = d.optString("platform"),
                                deviceName = d.optString("deviceName"),
                                appVersion = d.optString("appVersion"),
                                revoked = d.optBoolean("revoked", false),
                                lastActiveAt = d.optString("lastActiveAt")
                            )
                        )
                    }
                }
                controls to devices
            }
        }

    suspend fun revokeDevice(token: String, deviceId: String): Boolean = withContext(Dispatchers.IO) {
        val req = authHeaders(
            Request.Builder().url("${baseUrl()}/api/sync/devices/$deviceId").delete(),
            token
        ).build()
        httpClient.newCall(req).execute().use { it.isSuccessful }
    }

    suspend fun fetchSystemHealthSummary(token: String?): String = withContext(Dispatchers.IO) {
        val req = authHeaders(Request.Builder().url("${baseUrl()}/api/system/status").get(), token).build()
        httpClient.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) return@use "Status probe returned HTTP ${resp.code}"
            val json = JSONObject(resp.body?.string() ?: "{}")
            val subs = json.optJSONArray("subsystems") ?: JSONArray()
            var online = 0
            for (i in 0 until subs.length()) {
                if (subs.getJSONObject(i).optString("status") == "online") online++
            }
            "Overall: ${json.optString("overallStatus", "unknown").uppercase()} · $online/${subs.length()} subsystems online"
        }
    }
}

package com.sheikhai.os.network

import com.sheikhai.os.data.SecureTokenStore
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject

class SyncWebSocketManager(
    private val apiClient: SheikhApiClient,
    private val store: SecureTokenStore
) {
    private var liveSocket: WebSocket? = null

    fun connectLiveVoice(
        sessionToken: String,
        onReady: () -> Unit,
        onAudioBase64: (String) -> Unit,
        onInputTranscript: (String) -> Unit,
        onOutputTranscript: (String) -> Unit,
        onTurnComplete: () -> Unit,
        onError: (String) -> Unit,
        onClosed: () -> Unit
    ) {
        disconnectLiveVoice()
        val wsBase = store.backendUrl
            .replaceFirst("https://", "wss://")
            .replaceFirst("http://", "ws://")
            .trimEnd('/')

        val request = Request.Builder()
            .url("$wsBase/api/live?token=$sessionToken")
            .build()

        liveSocket = apiClient.httpClient.newWebSocket(request, object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) {
                try {
                    val json = JSONObject(text)
                    when (json.optString("type")) {
                        "session_ready" -> onReady()
                        "audio" -> {
                            val b64 = json.optString("data", "")
                            if (b64.isNotEmpty()) onAudioBase64(b64)
                        }
                        "input_transcript" -> onInputTranscript(json.optString("text", ""))
                        "output_transcript" -> onOutputTranscript(json.optString("text", ""))
                        "turn_complete" -> onTurnComplete()
                        "error" -> onError(json.optString("error", "Live voice error"))
                        "closed" -> onClosed()
                    }
                } catch (_: Exception) {
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                onError(t.message ?: "Live WebSocket connection failed")
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                onClosed()
            }
        })
    }

    fun sendPcmAudioBase64(base64Pcm: String) {
        val payload = JSONObject().apply {
            put("type", "audio")
            put("data", base64Pcm)
        }
        liveSocket?.send(payload.toString())
    }

    fun sendTextTurn(text: String) {
        val payload = JSONObject().apply {
            put("type", "text")
            put("text", text)
        }
        liveSocket?.send(payload.toString())
    }

    fun disconnectLiveVoice() {
        liveSocket?.close(1000, "User ended session")
        liveSocket = null
    }
}

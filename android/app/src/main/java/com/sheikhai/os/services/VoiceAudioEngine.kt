package com.sheikhai.os.services

import android.annotation.SuppressLint
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.util.Base64
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject

data class VoiceEngineState(
    val connected: Boolean = false,
    val listening: Boolean = false,
    val speaking: Boolean = false,
    val statusText: String = "Standby",
    val transcriptLog: List<String> = emptyList()
)

class VoiceAudioEngine(private val httpClient: OkHttpClient) {
    private val _state = MutableStateFlow(VoiceEngineState())
    val state: StateFlow<VoiceEngineState> = _state

    private var webSocket: WebSocket? = null
    private var captureJob: Job? = null
    private var audioRecord: AudioRecord? = null
    private var audioTrack: AudioTrack? = null

    @SuppressLint("MissingPermission")
    fun startLiveSession(backendUrl: String, bearerToken: String?, voiceName: String = "Charon") {
        stopLiveSession()
        val wsUrl = backendUrl
            .replace("https://", "wss://")
            .replace("http://", "ws://") + "/api/live"

        _state.value = _state.value.copy(statusText = "Connecting Gemini Live...")

        val request = Request.Builder().url(wsUrl).build()
        webSocket = httpClient.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                val initPayload = JSONObject().apply {
                    put("type", "init")
                    put("voiceName", voiceName)
                    put("language", "en")
                    if (!bearerToken.isNullOrBlank()) put("authToken", bearerToken)
                }
                webSocket.send(initPayload.toString())
                initPlaybackTrack()
                startMicCapture(webSocket)
                _state.value = _state.value.copy(
                    connected = true,
                    listening = true,
                    statusText = "Live Duplex Active"
                )
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                try {
                    val json = JSONObject(text)
                    when (json.optString("type")) {
                        "audio" -> {
                            val b64 = json.optString("data")
                            if (b64.isNotBlank()) {
                                val pcm = Base64.decode(b64, Base64.DEFAULT)
                                audioTrack?.write(pcm, 0, pcm.size)
                                _state.value = _state.value.copy(speaking = true, statusText = "SHEIKH Speaking")
                            }
                        }
                        "transcript" -> {
                            val role = json.optString("role", "assistant")
                            val content = json.optString("text", "")
                            if (content.isNotBlank()) {
                                val nextLog = (_state.value.transcriptLog + "[$role] $content").takeLast(20)
                                _state.value = _state.value.copy(transcriptLog = nextLog)
                            }
                        }
                        "turn_complete" -> {
                            _state.value = _state.value.copy(speaking = false, statusText = "Listening")
                        }
                        "error" -> {
                            _state.value = _state.value.copy(
                                statusText = json.optString("error", "Live audio error")
                            )
                        }
                    }
                } catch (_: Exception) {
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                stopMicAndPlayback()
                _state.value = _state.value.copy(
                    connected = false,
                    listening = false,
                    speaking = false,
                    statusText = "Session Closed"
                )
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                stopMicAndPlayback()
                _state.value = _state.value.copy(
                    connected = false,
                    listening = false,
                    speaking = false,
                    statusText = t.message ?: "Live WebSocket Failure"
                )
            }
        })
    }

    private fun initPlaybackTrack() {
        val sampleRate = 24000
        val minBuf = AudioTrack.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_OUT_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(4096)

        audioTrack = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setSampleRate(sampleRate)
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setBufferSizeInBytes(minBuf)
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
        audioTrack?.play()
    }

    @SuppressLint("MissingPermission")
    private fun startMicCapture(ws: WebSocket) {
        val sampleRate = 16000
        val minBuf = AudioRecord.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(2048)

        audioRecord = AudioRecord(
            MediaRecorder.AudioSource.VOICE_COMMUNICATION,
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            minBuf
        )
        audioRecord?.startRecording()

        captureJob = CoroutineScope(Dispatchers.IO).launch {
            val buffer = ByteArray(2048)
            while (isActive && audioRecord?.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                val read = audioRecord?.read(buffer, 0, buffer.size) ?: -1
                if (read > 0) {
                    val encoded = Base64.encodeToString(buffer.copyOf(read), Base64.NO_WRAP)
                    val packet = JSONObject().apply {
                        put("type", "audio")
                        put("data", encoded)
                    }
                    ws.send(packet.toString())
                }
            }
        }
    }

    private fun stopMicAndPlayback() {
        captureJob?.cancel()
        captureJob = null
        try {
            audioRecord?.stop()
            audioRecord?.release()
        } catch (_: Exception) {
        }
        audioRecord = null
        try {
            audioTrack?.stop()
            audioTrack?.release()
        } catch (_: Exception) {
        }
        audioTrack = null
    }

    fun stopLiveSession() {
        webSocket?.close(1000, "User ended session")
        webSocket = null
        stopMicAndPlayback()
        _state.value = _state.value.copy(
            connected = false,
            listening = false,
            speaking = false,
            statusText = "Standby"
        )
    }
}

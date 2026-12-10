package com.sheikhai.os.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.sheikhai.os.BuildConfig
import java.util.UUID

class SecureTokenStore(context: Context) {

    private val prefs: SharedPreferences = try {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            "sheikh_ai_secure_vault",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    } catch (_: Exception) {
        context.getSharedPreferences("sheikh_ai_fallback_prefs", Context.MODE_PRIVATE)
    }

    fun getOrCreateDeviceId(): String {
        val existing = prefs.getString("device_id", null)
        if (!existing.isNullOrBlank()) return existing
        val generated = "dev_android_${UUID.randomUUID().toString().take(12)}"
        prefs.edit().putString("device_id", generated).apply()
        return generated
    }

    var backendUrl: String
        get() = prefs.getString("backend_url", BuildConfig.SHEIKH_BACKEND_URL)
            ?.trimEnd('/') ?: BuildConfig.SHEIKH_BACKEND_URL
        set(value) = prefs.edit().putString("backend_url", value.trim().trimEnd('/')).apply()

    var selectedModel: String
        get() = prefs.getString("selected_model", "gemini-3.1-flash-lite") ?: "gemini-3.1-flash-lite"
        set(value) = prefs.edit().putString("selected_model", value).apply()

    var selectedTone: String
        get() = prefs.getString("selected_tone", "jarvis") ?: "jarvis"
        set(value) = prefs.edit().putString("selected_tone", value).apply()

    var liveVoiceName: String
        get() = prefs.getString("live_voice_name", "Charon") ?: "Charon"
        set(value) = prefs.edit().putString("live_voice_name", value).apply()

    var biometricLockEnabled: Boolean
        get() = prefs.getBoolean("biometric_lock", false)
        set(value) = prefs.edit().putBoolean("biometric_lock", value).apply()

    var fcmToken: String?
        get() = prefs.getString("fcm_token", null)
        set(value) = prefs.edit().putString("fcm_token", value).apply()

    var cachedSyncQueueJson: String
        get() = prefs.getString("offline_sync_queue", "[]") ?: "[]"
        set(value) = prefs.edit().putString("offline_sync_queue", value).apply()

    var manualBearerToken: String?
        get() = prefs.getString("manual_bearer_token", null)
        set(value) = prefs.edit().putString("manual_bearer_token", value).apply()

    fun clearAll() {
        val devId = getOrCreateDeviceId()
        prefs.edit().clear().putString("device_id", devId).apply()
    }
}

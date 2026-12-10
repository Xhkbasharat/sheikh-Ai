package com.sheikhai.os.auth

import android.content.Context
import android.os.Build
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.tasks.await
import java.util.UUID

class SessionManager(private val context: Context) {

    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    private val prefs = EncryptedSharedPreferences.create(
        context,
        "sheikh_ai_secure_session",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    fun getOrCreateDeviceId(): String {
        val existing = prefs.getString("device_id", null)
        if (!existing.isNullOrBlank()) return existing
        val generated = "dev_android_${UUID.randomUUID().toString().take(12)}"
        prefs.edit().putString("device_id", generated).apply()
        return generated
    }

    fun getDeviceLabel(): String {
        val manufacturer = Build.MANUFACTURER.replaceFirstChar { it.uppercase() }
        return "$manufacturer ${Build.MODEL} (Android ${Build.VERSION.RELEASE})"
    }

    fun getBackendUrl(defaultUrl: String): String {
        return prefs.getString("backend_url", defaultUrl) ?: defaultUrl
    }

    fun setBackendUrl(url: String) {
        prefs.edit().putString("backend_url", url.trim().trimEnd('/')).apply()
    }

    fun getCachedManualToken(): String? {
        return prefs.getString("manual_bearer_token", null)
    }

    fun setCachedManualToken(token: String?) {
        if (token.isNullOrBlank()) {
            prefs.edit().remove("manual_bearer_token").apply()
        } else {
            prefs.edit().putString("manual_bearer_token", token.trim()).apply()
        }
    }

    suspend fun getActiveBearerToken(): String? {
        return try {
            val user = FirebaseAuth.getInstance().currentUser
            if (user != null) {
                user.getIdToken(false).await().token
            } else {
                getCachedManualToken()
            }
        } catch (_: Exception) {
            getCachedManualToken()
        }
    }

    fun clearSession() {
        try {
            FirebaseAuth.getInstance().signOut()
        } catch (_: Exception) {
        }
        prefs.edit().remove("manual_bearer_token").apply()
    }

    fun isBiometricAvailable(): Boolean {
        val manager = BiometricManager.from(context)
        return manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) ==
            BiometricManager.BIOMETRIC_SUCCESS
    }

    fun authenticateBiometric(
        activity: FragmentActivity,
        title: String = "SHEIKH AI Vault Verification",
        subtitle: String = "Confirm your identity to access sensitive directives",
        onSuccess: () -> Unit,
        onError: (String) -> Unit
    ) {
        val executor = ContextCompat.getMainExecutor(context)
        val prompt = BiometricPrompt(
            activity,
            executor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    onSuccess()
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    onError(errString.toString())
                }
            }
        )
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setNegativeButtonText("Cancel")
            .build()
        prompt.authenticate(info)
    }
}

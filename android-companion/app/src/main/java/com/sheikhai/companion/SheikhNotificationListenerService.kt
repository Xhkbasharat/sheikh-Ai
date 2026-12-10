package com.sheikhai.companion

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class SheikhNotificationListenerService : NotificationListenerService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val notification = sbn?.notification ?: return
        val pkg = sbn.packageName ?: return
        if (pkg == packageName) return

        val token = CompanionPrefs.getDeviceToken(this) ?: return
        val serverUrl = CompanionPrefs.getServerUrl(this)
        if (serverUrl.isBlank()) return

        val perms = CompanionPrefs.getPermissions(this)
        if (!perms.notifications) return

        val extras = notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
        if (title.isBlank() && text.isBlank()) return

        val category = notification.category ?: ""
        val kind = when {
            category == Notification.CATEGORY_CALL || pkg.contains("dialer") || pkg.contains("telecom") -> "call"
            category == Notification.CATEGORY_MESSAGE ||
                pkg.contains("messaging") ||
                pkg.contains("whatsapp") ||
                pkg.contains("telegram") -> "message"
            else -> "system"
        }

        if (kind == "call" && !perms.calls) return
        if (kind == "message" && !perms.messages) return

        val appLabel = try {
            val ai = packageManager.getApplicationInfo(pkg, 0)
            packageManager.getApplicationLabel(ai).toString()
        } catch (_: Exception) {
            pkg.substringAfterLast('.')
        }

        scope.launch {
            runCatching {
                CompanionApiClient.pushNotification(
                    serverUrl = serverUrl,
                    token = token,
                    id = "${sbn.key}_${sbn.postTime}",
                    kind = kind,
                    appName = appLabel,
                    packageName = pkg,
                    sender = title.ifBlank { appLabel },
                    bodyText = text
                )
            }
        }
    }
}

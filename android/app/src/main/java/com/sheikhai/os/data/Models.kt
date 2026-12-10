package com.sheikhai.os.data

enum class OrbState {
    IDLE,
    LISTENING,
    THINKING,
    SPEAKING,
    EXECUTING,
    DISCONNECTED
}

enum class SheikhDestination(val route: String, val label: String) {
    DASHBOARD("dashboard", "Command"),
    CHAT("chat", "AI Chat"),
    VOICE("voice", "Voice Studio"),
    AGENTS("agents", "Agents"),
    TASKS("tasks", "Tasks"),
    MEMORY("memory", "Memory"),
    AUTOMATION("automation", "Automation"),
    NOTIFICATIONS("notifications", "Alerts"),
    SECURITY("security", "Security"),
    SETTINGS("settings", "Settings")
}

data class ChatMessageItem(
    val id: String,
    val conversationId: String,
    val role: String,
    val text: String,
    val timestamp: String,
    val model: String = "gemini-3.1-flash-lite"
)

data class TaskRecord(
    val id: String,
    val title: String,
    val priority: String = "medium",
    val status: String = "todo",
    val updatedAt: String
)

data class VaultMemoryRecord(
    val id: Int,
    val title: String,
    val content: String,
    val category: String,
    val consentStatus: String,
    val isSensitive: Boolean
)

data class SpecialistAgentRecord(
    val slug: String,
    val name: String,
    val domain: String,
    val description: String
)

data class OrchestratorTaskRecord(
    val id: Int,
    val title: String,
    val objective: String,
    val status: String,
    val progressPercent: Int
)

data class AutomationJobRecord(
    val id: Int,
    val name: String,
    val status: String,
    val scheduleText: String
)

data class NotificationRecord(
    val id: Int,
    val title: String,
    val message: String,
    val severity: String,
    val isRead: Boolean,
    val requiresApproval: Boolean = false,
    val createdAt: String = ""
)

data class SyncedDeviceRecord(
    val deviceId: String,
    val platform: String,
    val deviceName: String,
    val appVersion: String,
    val revoked: Boolean,
    val lastActiveAt: String
)

data class SecurityControlRecord(
    val id: String,
    val name: String,
    val status: String,
    val detail: String
)

data class LocalCalendarEvent(
    val id: Long,
    val title: String,
    val startMillis: Long,
    val location: String
)

data class SharedAttachment(
    val name: String,
    val mimeType: String,
    val bytes: ByteArray
)

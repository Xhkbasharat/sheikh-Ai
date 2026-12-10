package com.sheikhai.os

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import androidx.fragment.app.FragmentActivity
import com.sheikhai.os.auth.SessionManager
import com.sheikhai.os.data.AndroidChatMessage
import com.sheikhai.os.data.AndroidMemory
import com.sheikhai.os.data.AndroidNotification
import com.sheikhai.os.data.AndroidSubsystemStatus
import com.sheikhai.os.data.AndroidTask
import com.sheikhai.os.data.SheikhApiClient
import com.sheikhai.os.services.DeviceCalendarBridge
import com.sheikhai.os.services.LocalCalendarEvent
import com.sheikhai.os.services.SyncWorker
import com.sheikhai.os.services.VoiceAudioEngine
import com.sheikhai.os.theme.ElectricCyan
import com.sheikhai.os.theme.PlatinumText
import com.sheikhai.os.theme.SheikhAITheme
import com.sheikhai.os.theme.TitaniumSurface
import com.sheikhai.os.theme.TitaniumVoid
import com.sheikhai.os.ui.components.SheikhHexLogo
import com.sheikhai.os.ui.screens.AgentWorkspaceScreen
import com.sheikhai.os.ui.screens.AutomationCenterScreen
import com.sheikhai.os.ui.screens.ChatScreen
import com.sheikhai.os.ui.screens.DashboardScreen
import com.sheikhai.os.ui.screens.MemoryVaultScreen
import com.sheikhai.os.ui.screens.NotificationsScreen
import com.sheikhai.os.ui.screens.SecurityCenterScreen
import com.sheikhai.os.ui.screens.SettingsScreen
import com.sheikhai.os.ui.screens.SheikhDestination
import com.sheikhai.os.ui.screens.TaskManagerScreen
import com.sheikhai.os.ui.screens.VoiceStudioScreen
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.launch
import java.io.File

class MainActivity : FragmentActivity() {

    private var pendingDeepLinkDest by mutableStateOf<SheikhDestination?>(null)
    private var incomingSharedText by mutableStateOf<String?>(null)

    @OptIn(ExperimentalMaterial3Api::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        handleIncomingIntent(intent)
        SyncWorker.schedulePeriodicSync(applicationContext)

        val sessionManager = SessionManager(applicationContext)
        val apiClient = SheikhApiClient(sessionManager, BuildConfig.SHEIKH_BACKEND_URL)
        val voiceEngine = VoiceAudioEngine(apiClient.getOkHttpClient())
        val calendarBridge = DeviceCalendarBridge(applicationContext)

        setContent {
            SheikhAITheme {
                val scope = rememberCoroutineScope()
                var destination by remember { mutableStateOf(pendingDeepLinkDest ?: SheikhDestination.DASHBOARD) }
                var subsystems by remember { mutableStateOf<List<AndroidSubsystemStatus>>(emptyList()) }
                var tasks by remember { mutableStateOf<List<AndroidTask>>(emptyList()) }
                var memories by remember { mutableStateOf<List<AndroidMemory>>(emptyList()) }
                var notifications by remember { mutableStateOf<List<AndroidNotification>>(emptyList()) }
                var calendarEvents by remember { mutableStateOf<List<LocalCalendarEvent>>(emptyList()) }
                var hasCalendarPerm by remember { mutableStateOf(calendarBridge.hasCalendarPermission()) }

                var messages by remember {
                    mutableStateOf(
                        listOf(
                            AndroidChatMessage(
                                id = "welcome",
                                role = "assistant",
                                text = "Good evening. SHEIKH AI Android Companion is online.",
                                timestamp = "now"
                            )
                        )
                    )
                }
                var isStreaming by remember { mutableStateOf(false) }
                var agentOutcome by remember { mutableStateOf("") }
                var automationMsg by remember { mutableStateOf("") }
                var biometricMsg by remember { mutableStateOf("") }
                var captureUri by remember { mutableStateOf<Uri?>(null) }
                val voiceState by voiceEngine.state.collectAsState()

                val micPermissionLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.RequestPermission()
                ) { granted ->
                    if (granted) {
                        scope.launch {
                            val token = sessionManager.getActiveBearerToken()
                            voiceEngine.startLiveSession(
                                sessionManager.getBackendUrl(BuildConfig.SHEIKH_BACKEND_URL),
                                token
                            )
                        }
                    }
                }

                val notifPermissionLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.RequestPermission()
                ) {}

                val calendarPermissionLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.RequestMultiplePermissions()
                ) { perms ->
                    hasCalendarPerm = perms[Manifest.permission.READ_CALENDAR] == true
                    if (hasCalendarPerm) {
                        calendarEvents = calendarBridge.readUpcomingEvents()
                    }
                }

                val cameraLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.TakePicture()
                ) { success ->
                    if (success && captureUri != null) {
                        destination = SheikhDestination.CHAT
                        messages = messages + AndroidChatMessage(
                            id = "img_${System.currentTimeMillis()}",
                            role = "user",
                            text = "[Captured photo attached: ${captureUri?.lastPathSegment}] Please analyze.",
                            timestamp = "now"
                        )
                    }
                }

                val filePickerLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.OpenDocument()
                ) { uri ->
                    if (uri != null) {
                        destination = SheikhDestination.CHAT
                        messages = messages + AndroidChatMessage(
                            id = "file_${System.currentTimeMillis()}",
                            role = "user",
                            text = "[Attached file: ${uri.lastPathSegment}] Ready for document analysis.",
                            timestamp = "now"
                        )
                    }
                }

                fun refreshAll() {
                    scope.launch {
                        apiClient.registerDevice()
                        subsystems = apiClient.fetchSystemStatus()
                        tasks = apiClient.pullSyncTasks()
                        memories = apiClient.fetchMemories()
                        notifications = apiClient.fetchNotifications()
                        if (calendarBridge.hasCalendarPermission()) {
                            calendarEvents = calendarBridge.readUpcomingEvents()
                        }
                    }
                }

                LaunchedEffect(Unit) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    }
                    refreshAll()
                }

                LaunchedEffect(pendingDeepLinkDest) {
                    pendingDeepLinkDest?.let {
                        destination = it
                        pendingDeepLinkDest = null
                    }
                }

                LaunchedEffect(incomingSharedText) {
                    incomingSharedText?.let { shared ->
                        destination = SheikhDestination.CHAT
                        messages = messages + AndroidChatMessage(
                            id = "share_${System.currentTimeMillis()}",
                            role = "user",
                            text = shared,
                            timestamp = "now"
                        )
                        incomingSharedText = null
                    }
                }

                Scaffold(
                    containerColor = TitaniumVoid,
                    topBar = {
                        TopAppBar(
                            colors = TopAppBarDefaults.topAppBarColors(containerColor = TitaniumSurface),
                            title = {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    SheikhHexLogo(size = 28.dp)
                                    Text(
                                        text = "SHEIKH AI · ${destination.label}",
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = PlatinumText
                                    )
                                }
                            }
                        )
                    },
                    bottomBar = {
                        NavigationBar(containerColor = TitaniumSurface) {
                            listOf(
                                SheikhDestination.DASHBOARD,
                                SheikhDestination.CHAT,
                                SheikhDestination.VOICE,
                                SheikhDestination.TASKS,
                                SheikhDestination.SECURITY
                            ).forEach { navItem ->
                                NavigationBarItem(
                                    selected = destination == navItem,
                                    onClick = { destination = navItem },
                                    icon = { Text(navItem.label.take(2).uppercase(), color = ElectricCyan, fontSize = 12.sp) },
                                    label = { Text(navItem.label, fontSize = 10.sp) }
                                )
                            }
                        }
                    }
                ) { paddingValues ->
                    androidx.compose.foundation.layout.Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(paddingValues)
                    ) {
                        when (destination) {
                            SheikhDestination.DASHBOARD -> DashboardScreen(
                                subsystems = subsystems,
                                tasks = tasks,
                                calendarEvents = calendarEvents,
                                hasCalendarPermission = hasCalendarPerm,
                                onRequestCalendarPermission = {
                                    calendarPermissionLauncher.launch(
                                        arrayOf(
                                            Manifest.permission.READ_CALENDAR,
                                            Manifest.permission.WRITE_CALENDAR
                                        )
                                    )
                                },
                                onCaptureImage = {
                                    val dir = File(cacheDir, "captures").apply { mkdirs() }
                                    val file = File(dir, "sheikh_capture_${System.currentTimeMillis()}.jpg")
                                    val uri = FileProvider.getUriForFile(
                                        this@MainActivity,
                                        "${packageName}.fileprovider",
                                        file
                                    )
                                    captureUri = uri
                                    cameraLauncher.launch(uri)
                                },
                                onPickFile = {
                                    filePickerLauncher.launch(arrayOf("*/*"))
                                },
                                onNavigate = { destination = it },
                                onRefresh = { refreshAll() }
                            )

                            SheikhDestination.CHAT -> ChatScreen(
                                messages = messages,
                                isStreaming = isStreaming,
                                onSendMessage = { text ->
                                    val userMsg = AndroidChatMessage(
                                        id = "u_${System.currentTimeMillis()}",
                                        role = "user",
                                        text = text,
                                        timestamp = "now"
                                    )
                                    val history = messages + userMsg
                                    val assistantId = "a_${System.currentTimeMillis() + 1}"
                                    messages = history + AndroidChatMessage(assistantId, "assistant", "", "now")
                                    isStreaming = true
                                    scope.launch {
                                        var acc = ""
                                        apiClient.streamChat(history)
                                            .catch { err ->
                                                acc = "Error: ${err.message}"
                                                messages = messages.map {
                                                    if (it.id == assistantId) it.copy(text = acc) else it
                                                }
                                                isStreaming = false
                                            }
                                            .collect { chunk ->
                                                acc += chunk
                                                messages = messages.map {
                                                    if (it.id == assistantId) it.copy(text = acc) else it
                                                }
                                            }
                                        isStreaming = false
                                    }
                                }
                            )

                            SheikhDestination.VOICE -> VoiceStudioScreen(
                                voiceState = voiceState,
                                onStartVoice = {
                                    micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                                },
                                onStopVoice = { voiceEngine.stopLiveSession() }
                            )

                            SheikhDestination.AGENTS -> AgentWorkspaceScreen(
                                lastOutcome = agentOutcome,
                                onDispatchObjective = { obj ->
                                    scope.launch {
                                        agentOutcome = apiClient.createAgentObjective(obj)
                                    }
                                }
                            )

                            SheikhDestination.TASKS -> TaskManagerScreen(
                                tasks = tasks,
                                onAddTask = { title ->
                                    val next = tasks + AndroidTask(
                                        id = "task_${System.currentTimeMillis()}",
                                        title = title,
                                        status = "backlog",
                                        priority = "medium"
                                    )
                                    tasks = next
                                    scope.launch { apiClient.pushTasksDelta(next) }
                                },
                                onSyncPull = {
                                    scope.launch { tasks = apiClient.pullSyncTasks() }
                                }
                            )

                            SheikhDestination.MEMORY -> MemoryVaultScreen(
                                memories = memories,
                                onRefresh = {
                                    scope.launch { memories = apiClient.fetchMemories() }
                                }
                            )

                            SheikhDestination.AUTOMATION -> AutomationCenterScreen(
                                statusMessage = automationMsg,
                                onCreateReminder = { nlText ->
                                    scope.launch {
                                        automationMsg = apiClient.createNaturalReminder(nlText)
                                    }
                                }
                            )

                            SheikhDestination.NOTIFICATIONS -> NotificationsScreen(
                                notifications = notifications,
                                onRefresh = {
                                    scope.launch { notifications = apiClient.fetchNotifications() }
                                }
                            )

                            SheikhDestination.SECURITY -> SecurityCenterScreen(
                                deviceId = sessionManager.getOrCreateDeviceId(),
                                biometricAvailable = sessionManager.isBiometricAvailable(),
                                biometricResult = biometricMsg,
                                onVerifyBiometric = {
                                    sessionManager.authenticateBiometric(
                                        activity = this@MainActivity,
                                        onSuccess = { biometricMsg = "Biometric verification succeeded." },
                                        onError = { err -> biometricMsg = "Verification error: $err" }
                                    )
                                },
                                onDeleteAccount = {
                                    scope.launch {
                                        if (apiClient.deleteAccount()) {
                                            sessionManager.clearSession()
                                            biometricMsg = "Cloud account deleted and tokens revoked."
                                        }
                                    }
                                }
                            )

                            SheikhDestination.SETTINGS -> SettingsScreen(
                                currentBackendUrl = sessionManager.getBackendUrl(BuildConfig.SHEIKH_BACKEND_URL),
                                hasToken = !sessionManager.getCachedManualToken().isNullOrBlank(),
                                onSaveSettings = { url, manualTok ->
                                    sessionManager.setBackendUrl(url)
                                    if (manualTok.isNotBlank()) sessionManager.setCachedManualToken(manualTok)
                                    refreshAll()
                                },
                                onSignOut = {
                                    sessionManager.clearSession()
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return
        val tabExtra = intent.getStringExtra("deep_link_tab")
        val dataUri = intent.data
        val routeKey = tabExtra ?: dataUri?.host ?: dataUri?.getQueryParameter("tab")

        pendingDeepLinkDest = when (routeKey?.lowercase()) {
            "chat" -> SheikhDestination.CHAT
            "voice" -> SheikhDestination.VOICE
            "agents" -> SheikhDestination.AGENTS
            "tasks" -> SheikhDestination.TASKS
            "memory" -> SheikhDestination.MEMORY
            "automation" -> SheikhDestination.AUTOMATION
            "notifications" -> SheikhDestination.NOTIFICATIONS
            "security" -> SheikhDestination.SECURITY
            "settings" -> SheikhDestination.SETTINGS
            else -> null
        }

        if (intent.action == Intent.ACTION_SEND) {
            val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)
            val streamUri = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
            incomingSharedText = when {
                !sharedText.isNullOrBlank() -> sharedText
                streamUri != null -> "[Shared from Android: ${streamUri.lastPathSegment}] Please analyze."
                else -> null
            }
        }
    }
}

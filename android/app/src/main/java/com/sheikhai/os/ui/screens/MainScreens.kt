package com.sheikhai.os.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sheikhai.os.data.AndroidChatMessage
import com.sheikhai.os.data.AndroidMemory
import com.sheikhai.os.data.AndroidNotification
import com.sheikhai.os.data.AndroidSubsystemStatus
import com.sheikhai.os.data.AndroidTask
import com.sheikhai.os.services.LocalCalendarEvent
import com.sheikhai.os.services.VoiceEngineState
import com.sheikhai.os.theme.CrimsonAlert
import com.sheikhai.os.theme.ElectricCyan
import com.sheikhai.os.theme.EmeraldNominal
import com.sheikhai.os.theme.PlatinumText
import com.sheikhai.os.theme.SilverMuted
import com.sheikhai.os.theme.TitaniumBorder
import com.sheikhai.os.theme.TitaniumPanel
import com.sheikhai.os.theme.TitaniumSurface
import com.sheikhai.os.theme.TitaniumVoid
import com.sheikhai.os.ui.components.AnimatedAIOrb
import com.sheikhai.os.ui.components.OrbMode
import com.sheikhai.os.ui.components.TitaniumCard

enum class SheikhDestination(val label: String) {
    DASHBOARD("Dashboard"),
    CHAT("AI Chat"),
    VOICE("Voice Studio"),
    AGENTS("Agents"),
    TASKS("Tasks"),
    MEMORY("Memory Vault"),
    AUTOMATION("Automation"),
    NOTIFICATIONS("Alerts"),
    SECURITY("Security"),
    SETTINGS("Settings")
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DashboardScreen(
    subsystems: List<AndroidSubsystemStatus>,
    tasks: List<AndroidTask>,
    calendarEvents: List<LocalCalendarEvent>,
    hasCalendarPermission: Boolean,
    onRequestCalendarPermission: () -> Unit,
    onCaptureImage: () -> Unit,
    onPickFile: () -> Unit,
    onNavigate: (SheikhDestination) -> Unit,
    onRefresh: () -> Unit
) {
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            TitaniumCard(
                title = "SHEIKH AI Companion OS",
                subtitle = "Luxury Titanium · Google Gemini Engine",
                badge = "ANDROID v4.8"
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                    AnimatedAIOrb(mode = OrbMode.IDLE, size = 132.dp)
                    Spacer(Modifier.height(8.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Button(
                            onClick = { onNavigate(SheikhDestination.CHAT) },
                            colors = ButtonDefaults.buttonColors(containerColor = ElectricCyan, contentColor = TitaniumVoid)
                        ) { Text("Open AI Chat", fontSize = 12.sp) }

                        OutlinedButton(onClick = { onNavigate(SheikhDestination.VOICE) }) {
                            Text("Voice Core", fontSize = 12.sp, color = ElectricCyan)
                        }
                        OutlinedButton(onClick = onCaptureImage) {
                            Text("Capture Photo", fontSize = 12.sp, color = PlatinumText)
                        }
                        OutlinedButton(onClick = onPickFile) {
                            Text("Upload File", fontSize = 12.sp, color = PlatinumText)
                        }
                    }
                }
            }
        }

        item {
            TitaniumCard(
                title = "Device Calendar (Permission-Gated)",
                subtitle = if (hasCalendarPermission) "${calendarEvents.size} upcoming events" else "Calendar permission required",
                badge = if (hasCalendarPermission) "AUTHORIZED" else "RESTRICTED"
            ) {
                if (!hasCalendarPermission) {
                    Button(
                        onClick = onRequestCalendarPermission,
                        colors = ButtonDefaults.buttonColors(containerColor = TitaniumPanel, contentColor = ElectricCyan)
                    ) {
                        Text("Grant Calendar Permission", fontSize = 12.sp)
                    }
                } else if (calendarEvents.isEmpty()) {
                    Text("No upcoming local calendar events found.", fontSize = 12.sp, color = SilverMuted)
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        calendarEvents.forEach { ev ->
                            Text(
                                "${ev.startTimeFormatted} · ${ev.title}",
                                fontSize = 12.sp,
                                color = PlatinumText
                            )
                        }
                    }
                }
            }
        }

        item {
            TitaniumCard(
                title = "Module Shortcuts",
                subtitle = "${tasks.size} synced tasks",
                badge = "10 MODULES"
            ) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    SheikhDestination.entries.forEach { dest ->
                        OutlinedButton(onClick = { onNavigate(dest) }) {
                            Text(dest.label, fontSize = 11.sp, color = PlatinumText)
                        }
                    }
                }
            }
        }

        item {
            TitaniumCard(
                title = "Live Backend Subsystem Probe",
                subtitle = "Real status from /api/system/status",
                badge = "${subsystems.count { it.status == "online" }}/${subsystems.size} ONLINE"
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = onRefresh) {
                        Text("Refresh Backend Probes", fontSize = 11.sp, color = ElectricCyan)
                    }
                    subsystems.forEach { sub ->
                        Surface(
                            color = TitaniumVoid,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, TitaniumBorder)
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(sub.name, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = PlatinumText)
                                    Text(sub.detail, fontSize = 11.sp, color = SilverMuted)
                                }
                                Text(
                                    text = sub.status.uppercase(),
                                    fontSize = 10.sp,
                                    fontFamily = FontFamily.Monospace,
                                    color = if (sub.status == "online") EmeraldNominal else ElectricCyan
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ChatScreen(
    messages: List<AndroidChatMessage>,
    isStreaming: Boolean,
    onSendMessage: (String) -> Unit
) {
    var draft by remember { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        LazyColumn(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(messages, key = { it.id }) { msg ->
                val isUser = msg.role == "user"
                Surface(
                    color = if (isUser) TitaniumPanel else TitaniumSurface,
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.dp, if (isUser) ElectricCyan.copy(alpha = 0.45f) else TitaniumBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text(
                            text = if (isUser) "COMMANDER" else "SHEIKH AI",
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace,
                            color = if (isUser) ElectricCyan else EmeraldNominal
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(text = msg.text, fontSize = 13.sp, color = PlatinumText)
                    }
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedTextField(
                value = draft,
                onValueChange = { draft = it },
                placeholder = { Text("Ask SHEIKH AI...", fontSize = 13.sp) },
                modifier = Modifier.weight(1f),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = ElectricCyan,
                    unfocusedBorderColor = TitaniumBorder
                )
            )
            Button(
                enabled = !isStreaming && draft.isNotBlank(),
                onClick = {
                    val txt = draft.trim()
                    draft = ""
                    onSendMessage(txt)
                },
                colors = ButtonDefaults.buttonColors(containerColor = ElectricCyan, contentColor = TitaniumVoid)
            ) {
                Text(if (isStreaming) "..." else "Send")
            }
        }
    }
}

@Composable
fun VoiceStudioScreen(
    voiceState: VoiceEngineState,
    onStartVoice: () -> Unit,
    onStopVoice: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text("Gemini Live Voice Studio", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = PlatinumText)
        Text(voiceState.statusText, fontSize = 12.sp, fontFamily = FontFamily.Monospace, color = ElectricCyan)
        AnimatedAIOrb(
            mode = when {
                voiceState.speaking -> OrbMode.SPEAKING
                voiceState.listening -> OrbMode.LISTENING
                voiceState.connected -> OrbMode.EXECUTING
                else -> OrbMode.IDLE
            },
            size = 190.dp
        )
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Button(
                onClick = onStartVoice,
                enabled = !voiceState.connected,
                colors = ButtonDefaults.buttonColors(containerColor = ElectricCyan, contentColor = TitaniumVoid)
            ) { Text("Connect Live Audio") }
            OutlinedButton(onClick = onStopVoice, enabled = voiceState.connected) {
                Text("Disconnect", color = CrimsonAlert)
            }
        }
        TitaniumCard(title = "Live Voice Transcripts", modifier = Modifier.fillMaxWidth()) {
            if (voiceState.transcriptLog.isEmpty()) {
                Text("Speak after connecting to stream 16kHz PCM duplex voice.", fontSize = 12.sp, color = SilverMuted)
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    voiceState.transcriptLog.forEach { line ->
                        Text(line, fontSize = 12.sp, color = PlatinumText)
                    }
                }
            }
        }
    }
}

@Composable
fun AgentWorkspaceScreen(
    lastOutcome: String,
    onDispatchObjective: (String) -> Unit
) {
    var objective by remember { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        TitaniumCard(title = "11-Agent Orchestrator Dispatch", subtitle = "Approval-guarded multi-step planner") {
            OutlinedTextField(
                value = objective,
                onValueChange = { objective = it },
                label = { Text("Mission Objective") },
                modifier = Modifier.fillMaxWidth()
            )
            Button(
                onClick = {
                    if (objective.isNotBlank()) {
                        onDispatchObjective(objective.trim())
                        objective = ""
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = ElectricCyan, contentColor = TitaniumVoid)
            ) {
                Text("Plan & Dispatch Mission")
            }
            if (lastOutcome.isNotBlank()) {
                Text(lastOutcome, fontSize = 12.sp, color = ElectricCyan)
            }
        }
    }
}

@Composable
fun TaskManagerScreen(
    tasks: List<AndroidTask>,
    onAddTask: (String) -> Unit,
    onSyncPull: () -> Unit
) {
    var title by remember { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = title,
                onValueChange = { title = it },
                label = { Text("New Cross-Device Task") },
                modifier = Modifier.weight(1f)
            )
            Button(
                onClick = {
                    if (title.isNotBlank()) {
                        onAddTask(title.trim())
                        title = ""
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = ElectricCyan, contentColor = TitaniumVoid)
            ) { Text("Add") }
        }
        OutlinedButton(onClick = onSyncPull) {
            Text("Pull Latest Web/Desktop Sync", fontSize = 12.sp, color = ElectricCyan)
        }
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(tasks) { t ->
                TitaniumCard(title = t.title, badge = t.priority.uppercase()) {
                    Text("Status: ${t.status}", fontSize = 12.sp, color = SilverMuted)
                }
            }
        }
    }
}

@Composable
fun MemoryVaultScreen(memories: List<AndroidMemory>, onRefresh: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        OutlinedButton(onClick = onRefresh) {
            Text("Refresh Encrypted Memory Vault", fontSize = 12.sp, color = ElectricCyan)
        }
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(memories, key = { it.id }) { mem ->
                TitaniumCard(title = mem.title, badge = mem.category.uppercase()) {
                    Text(mem.content, fontSize = 12.sp, color = PlatinumText)
                }
            }
        }
    }
}

@Composable
fun AutomationCenterScreen(
    statusMessage: String,
    onCreateReminder: (String) -> Unit
) {
    var nlText by remember { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        TitaniumCard(title = "Natural-Language Cloud Scheduler", subtitle = "Cron + WorkManager Android Sync") {
            OutlinedTextField(
                value = nlText,
                onValueChange = { nlText = it },
                label = { Text("e.g., Every weekday at 8am remind me to review inbox") },
                modifier = Modifier.fillMaxWidth()
            )
            Button(
                onClick = {
                    if (nlText.isNotBlank()) {
                        onCreateReminder(nlText.trim())
                        nlText = ""
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = ElectricCyan, contentColor = TitaniumVoid)
            ) { Text("Schedule Reminder") }
            if (statusMessage.isNotBlank()) {
                Text(statusMessage, fontSize = 12.sp, color = EmeraldNominal)
            }
        }
    }
}

@Composable
fun NotificationsScreen(notifications: List<AndroidNotification>, onRefresh: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        OutlinedButton(onClick = onRefresh) {
            Text("Refresh Alerts & FCM Feed", fontSize = 12.sp, color = ElectricCyan)
        }
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(notifications, key = { it.id }) { item ->
                TitaniumCard(title = item.title, badge = item.severity.uppercase()) {
                    Text(item.message, fontSize = 12.sp, color = PlatinumText)
                }
            }
        }
    }
}

@Composable
fun SecurityCenterScreen(
    deviceId: String,
    biometricAvailable: Boolean,
    biometricResult: String,
    onVerifyBiometric: () -> Unit,
    onDeleteAccount: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        TitaniumCard(title = "Android Device Identity", badge = "AES-256") {
            Text("Device ID: $deviceId", fontSize = 12.sp, fontFamily = FontFamily.Monospace, color = ElectricCyan)
            Text(
                "EncryptedSharedPreferences enabled. No unrestricted OS accessibility overrides requested.",
                fontSize = 12.sp,
                color = SilverMuted
            )
        }
        TitaniumCard(title = "Biometric Vault Guard", badge = if (biometricAvailable) "READY" else "UNAVAILABLE") {
            Button(
                onClick = onVerifyBiometric,
                enabled = biometricAvailable,
                colors = ButtonDefaults.buttonColors(containerColor = ElectricCyan, contentColor = TitaniumVoid)
            ) { Text("Authenticate Biometrics") }
            if (biometricResult.isNotBlank()) {
                Text(biometricResult, fontSize = 12.sp, color = EmeraldNominal)
            }
        }
        TitaniumCard(title = "Account & Data Deletion") {
            Button(
                onClick = onDeleteAccount,
                colors = ButtonDefaults.buttonColors(containerColor = CrimsonAlert, contentColor = PlatinumText)
            ) { Text("Delete Account & Purge Cloud Data") }
        }
    }
}

@Composable
fun SettingsScreen(
    currentBackendUrl: String,
    hasToken: Boolean,
    onSaveSettings: (backendUrl: String, manualToken: String) -> Unit,
    onSignOut: () -> Unit
) {
    var urlInput by remember(currentBackendUrl) { mutableStateOf(currentBackendUrl) }
    var tokenInput by remember { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        TitaniumCard(title = "Backend & Session Calibration", badge = if (hasToken) "AUTHENTICATED" else "GUEST") {
            OutlinedTextField(
                value = urlInput,
                onValueChange = { urlInput = it },
                label = { Text("SHEIKH AI Server URL (HTTPS)") },
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = tokenInput,
                onValueChange = { tokenInput = it },
                label = { Text("Firebase Bearer Token (optional override)") },
                modifier = Modifier.fillMaxWidth()
            )
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(
                    onClick = { onSaveSettings(urlInput, tokenInput) },
                    colors = ButtonDefaults.buttonColors(containerColor = ElectricCyan, contentColor = TitaniumVoid)
                ) { Text("Save Settings") }
                OutlinedButton(onClick = onSignOut) {
                    Text("Sign Out", color = CrimsonAlert)
                }
            }
        }
    }
}

package com.sheikhai.companion

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {
    private var initialDeepLinkUrl by mutableStateOf<String?>(null)
    private var initialDeepLinkCode by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        extractPairingIntent(intent)
        setContent {
            MaterialTheme(
                colorScheme = darkColorScheme(
                    primary = Color(0xFF22D3EE),
                    background = Color(0xFF030712),
                    surface = Color(0xFF0A1224),
                    onBackground = Color(0xFFF8FAFC),
                    onSurface = Color(0xFFF8FAFC)
                )
            ) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    CompanionScreen(
                        deepLinkServerUrl = initialDeepLinkUrl,
                        deepLinkCode = initialDeepLinkCode
                    )
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        extractPairingIntent(intent)
    }

    private fun extractPairingIntent(intent: Intent?) {
        val data: Uri = intent?.data ?: return
        val codeParam = data.getQueryParameter("code")?.filter { it.isDigit() }?.take(6)
        val hostParam = data.getQueryParameter("host")
        if (!hostParam.isNullOrBlank() && hostParam.startsWith("https://")) {
            initialDeepLinkUrl = hostParam.trimEnd('/')
        } else if (!data.scheme.isNullOrBlank() && data.scheme!!.startsWith("https") && !data.host.isNullOrBlank()) {
            initialDeepLinkUrl = "${data.scheme}://${data.authority}"
        }
        if (!codeParam.isNullOrBlank()) {
            initialDeepLinkCode = codeParam
        }
    }
}

@Composable
fun CompanionScreen(
    deepLinkServerUrl: String? = null,
    deepLinkCode: String? = null
) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()

    var serverUrl by remember { mutableStateOf(deepLinkServerUrl ?: CompanionPrefs.getServerUrl(ctx)) }
    var pairingCode by remember { mutableStateOf(deepLinkCode ?: "") }
    var deviceName by remember { mutableStateOf(CompanionPrefs.getDeviceName(ctx)) }
    var deviceToken by remember { mutableStateOf(CompanionPrefs.getDeviceToken(ctx)) }
    var permissions by remember { mutableStateOf(CompanionPrefs.getPermissions(ctx)) }
    var statusMessage by remember { mutableStateOf<String?>(null) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    LaunchedEffect(deepLinkServerUrl, deepLinkCode) {
        if (!deepLinkServerUrl.isNullOrBlank()) serverUrl = deepLinkServerUrl
        if (!deepLinkCode.isNullOrBlank()) pairingCode = deepLinkCode
    }

    val micPermLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        permissions = permissions.copy(microphone = granted)
        CompanionPrefs.savePermissions(ctx, permissions)
        if (!granted) errorMessage = "Microphone runtime permission was denied by Android."
    }

    val camPermLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        permissions = permissions.copy(camera = granted)
        CompanionPrefs.savePermissions(ctx, permissions)
        if (!granted) errorMessage = "Camera runtime permission was denied by Android."
    }

    LaunchedEffect(deviceToken) {
        if (!deviceToken.isNullOrBlank()) {
            val svc = Intent(ctx, CompanionSyncService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(svc)
            } else {
                ctx.startService(svc)
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF030712))
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text(
            text = "SHEIKH AI COMPANION",
            color = Color(0xFF22D3EE),
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.Bold,
            fontSize = 18.sp
        )
        Text(
            text = "Authenticated Android WebSocket bridge for battery, network, authorized notifications, files, clipboard, and user-approved controls.",
            color = Color(0xFF94A3B8),
            fontSize = 13.sp
        )

        errorMessage?.let {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF450A0A))) {
                Text(it, color = Color(0xFFFECACA), fontSize = 12.sp, modifier = Modifier.padding(12.dp))
            }
        }
        statusMessage?.let {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF064E3B))) {
                Text(it, color = Color(0xFFA7F3D0), fontSize = 12.sp, modifier = Modifier.padding(12.dp))
            }
        }

        if (deviceToken.isNullOrBlank()) {
            OutlinedTextField(
                value = serverUrl,
                onValueChange = { input ->
                    val uri = runCatching { Uri.parse(input.trim()) }.getOrNull()
                    val codeParam = uri?.getQueryParameter("code")
                    if (uri != null && !uri.scheme.isNullOrBlank() && !uri.host.isNullOrBlank() && !codeParam.isNullOrBlank()) {
                        val hostParam = uri.getQueryParameter("host")
                        serverUrl = if (!hostParam.isNullOrBlank() && hostParam.startsWith("https://")) {
                            hostParam.trimEnd('/')
                        } else {
                            "${uri.scheme}://${uri.authority}"
                        }
                        pairingCode = codeParam.filter { ch -> ch.isDigit() }.take(6)
                    } else {
                        serverUrl = input
                    }
                },
                label = { Text("SHEIKH AI HTTPS URL (or paste QR URL)") },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true
            )

            OutlinedTextField(
                value = pairingCode,
                onValueChange = { pairingCode = it.filter { ch -> ch.isDigit() }.take(6) },
                label = { Text("6-Digit Pairing Code") },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true
            )

            OutlinedTextField(
                value = deviceName,
                onValueChange = { deviceName = it },
                label = { Text("Device Name") },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true
            )

            Button(
                onClick = {
                    busy = true
                    errorMessage = null
                    scope.launch {
                        runCatching {
                            withContext(Dispatchers.IO) {
                                CompanionPrefs.saveServerUrl(ctx, serverUrl.trim())
                                CompanionPrefs.saveDeviceName(ctx, deviceName.trim())
                                CompanionPrefs.savePermissions(ctx, permissions)
                                CompanionApiClient.completePairing(
                                    serverUrl = serverUrl.trim(),
                                    code = pairingCode.trim(),
                                    deviceName = deviceName.trim(),
                                    permissions = permissions
                                )
                            }
                        }.onSuccess { token ->
                            CompanionPrefs.saveDeviceToken(ctx, token)
                            deviceToken = token
                            statusMessage = "Paired! WSS + HTTPS live telemetry started."
                        }.onFailure { err ->
                            errorMessage = err.message ?: "Pairing failed."
                        }
                        busy = false
                    }
                },
                enabled = !busy && serverUrl.startsWith("https://") && pairingCode.length == 6,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(if (busy) "Pairing..." else "Pair Device with SHEIKH AI")
            }
        } else {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF0A192F))) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("CONNECTED TO SHEIKH AI", color = Color(0xFF34D399), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    Text("Host: $serverUrl", color = Color(0xFFCBD5E1), fontSize = 12.sp)
                    Text("Device: $deviceName", color = Color(0xFFCBD5E1), fontSize = 12.sp)
                }
            }

            Button(
                onClick = {
                    ctx.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Grant Notification Access (System Settings)")
            }

            OutlinedButton(
                onClick = {
                    ctx.stopService(Intent(ctx, CompanionSyncService::class.java))
                    CompanionPrefs.saveDeviceToken(ctx, null)
                    deviceToken = null
                    statusMessage = "Disconnected from SHEIKH AI."
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Disconnect Phone")
            }
        }

        Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF0A1224))) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("EXPLICIT PERMISSION SCOPES", color = Color(0xFF22D3EE), fontSize = 11.sp, fontFamily = FontFamily.Monospace)
                PermissionRow("Battery & Charging Status", permissions.battery) {
                    permissions = permissions.copy(battery = it)
                    CompanionPrefs.savePermissions(ctx, permissions)
                }
                PermissionRow("Network & Connectivity", permissions.connectivity) {
                    permissions = permissions.copy(connectivity = it)
                    CompanionPrefs.savePermissions(ctx, permissions)
                }
                PermissionRow("Authorized Notifications", permissions.notifications) {
                    permissions = permissions.copy(notifications = it)
                    CompanionPrefs.savePermissions(ctx, permissions)
                }
                PermissionRow("Incoming Calls", permissions.calls) {
                    permissions = permissions.copy(calls = it)
                    CompanionPrefs.savePermissions(ctx, permissions)
                }
                PermissionRow("Messages", permissions.messages) {
                    permissions = permissions.copy(messages = it)
                    CompanionPrefs.savePermissions(ctx, permissions)
                }
                PermissionRow("Microphone Access (Opt-In)", permissions.microphone) { enabled ->
                    if (enabled) {
                        micPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
                    } else {
                        permissions = permissions.copy(microphone = false)
                        CompanionPrefs.savePermissions(ctx, permissions)
                    }
                }
                PermissionRow("Camera Access (Opt-In)", permissions.camera) { enabled ->
                    if (enabled) {
                        camPermLauncher.launch(Manifest.permission.CAMERA)
                    } else {
                        permissions = permissions.copy(camera = false)
                        CompanionPrefs.savePermissions(ctx, permissions)
                    }
                }
                PermissionRow("Clipboard Sync (Opt-In)", permissions.clipboard) {
                    permissions = permissions.copy(clipboard = it)
                    CompanionPrefs.savePermissions(ctx, permissions)
                }
                PermissionRow("File Transfer Relay", permissions.files) {
                    permissions = permissions.copy(files = it)
                    CompanionPrefs.savePermissions(ctx, permissions)
                }
                PermissionRow("Find My Phone & Safe Actions", permissions.safeActions) {
                    permissions = permissions.copy(safeActions = it)
                    CompanionPrefs.savePermissions(ctx, permissions)
                }
            }
        }
    }
}

@Composable
private fun PermissionRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(label, color = Color(0xFFE2E8F0), fontSize = 13.sp)
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

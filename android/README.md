# SHEIKH AI — Native Android Companion (Kotlin + Jetpack Compose)

Dedicated Android client for **SHEIKH AI** connecting directly to the Express + Gemini + Cloud Firestore backend (`https://ais-pre-zyukiugx3jmkzd5immlghp-863475716205.asia-northeast1.run.app` or your custom HTTPS deployment).

## Implemented Capabilities & Permissions
- **Branding & UI**: Luxury Black Titanium (`#06080D`), Electric Blue (`#00E5FF`), Platinum Silver (`#F1F5F9`) Compose theme + animated `AnimatedAIOrb` + `SheikhHexLogo`.
- **10 Native Modules**: Dashboard, AI Chat (SSE streaming `/api/chat/stream`), Voice Studio (16kHz PCM `AudioRecord` / 24kHz `AudioTrack` over `/api/live` WebSocket), Agent Workspace, Task Manager, Memory Vault, Automation Center, Notifications, Security Center, and Settings.
- **Cross-Device Sync & Background Work**: `WorkManager` (`SyncWorker`) periodic sync every 15 minutes when network-connected, plus `/api/sync/device`, `/api/sync/snapshot`, and `/api/sync/push`.
- **Security & Privacy**: `EncryptedSharedPreferences` (`AES256-GCM`), `BiometricPrompt`, zero cleartext HTTP (`usesCleartextTraffic="false"`), and full cloud account deletion (`DELETE /api/account`).
- **Platform Integrations (Strictly Permission-Gated)**:
  - `RECORD_AUDIO`: Live voice interaction.
  - `CAMERA` + `FileProvider`: On-demand photo capture sent to AI Chat.
  - `POST_NOTIFICATIONS` + Firebase Cloud Messaging (`SheikhFirebaseMessagingService`).
  - `READ_CALENDAR` / `WRITE_CALENDAR`: `DeviceCalendarBridge` explicitly checks runtime permission before reading upcoming calendar events.
  - **Scope Honesty**: No unrestricted background phone control, accessibility service hijacking, or hidden device surveillance is claimed or implemented.
- **Shortcuts & Deep Links**: `shortcuts.xml` + `sheikhai://chat`, `sheikhai://voice`, `sheikhai://tasks`, Android App Links, and Android Share Sheet receiver (`ACTION_SEND`).

---

## Build & Release Preparation (Android Studio / Gradle)

### 1. Required Credentials Before Building
1. Place your Firebase Android config file at:
   `android/app/google-services.json`
   Then uncomment `id("com.google.gms.google-services")` in `android/app/build.gradle.kts`.
2. Verify `SHEIKH_BACKEND_URL` points to your deployed Cloud Run HTTPS URL (or pass `-DSHEIKH_BACKEND_URL=https://your-domain`).

### 2. Build Debug APK (Local Testing)
```bash
cd android
./gradlew assembleDebug
```
Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`

Install on a connected device via ADB:
```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

### 3. Configure Release Signing Keystore
Generate an upload keystore (keep offline/secure — never commit to Git):
```bash
keytool -genkey -v -keystore android/sheikh-ai-release.jks \
  -keyalg RSA -keysize 2048 -validity 10000 -alias sheikhai
```
Copy `android/keystore.properties.example` to `android/keystore.properties` and fill in your passwords.

### 4. Build Release APK & Signed Android App Bundle (`.aab`) for Google Play Store
```bash
cd android
# Release APK
./gradlew assembleRelease

# Signed Android App Bundle (.aab) for Play Store Internal/Production track
./gradlew bundleRelease
```
Outputs:
- Signed APK: `android/app/build/outputs/apk/release/app-release.apk`
- Signed AAB: `android/app/build/outputs/bundle/release/app-release.aab`

### 5. Play Console Submission Checklist
- Target SDK 35 (`compileSdk = 35`, `targetSdk = 35`).
- Upload `app-release.aab` to Google Play Console -> Internal Testing.
- Complete Data Safety form disclosing Firebase Auth, encrypted storage, optional microphone/camera/calendar permissions, and in-app **Delete Account & Purge Cloud Data** support.

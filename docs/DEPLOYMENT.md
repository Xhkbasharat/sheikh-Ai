# SHEIKH AI — Production Deployment & Operations Guide

This guide covers deploying **SHEIKH AI** across **Cloud Run (Web + API + WebSocket + PWA)**, **Optional Desktop (Electron)**, and **Native Android (Google Play Store)**.

---

## 1. Prerequisites & Required Credentials

Before production deployment, prepare the following:
1. **Google Gemini API Key (`GEMINI_API_KEY`)**: Required on the server for chat, streaming, embeddings (`gemini-embedding-2`), multimodal analysis, research, TTS, and Live audio.
2. **Firebase Project & Cloud Firestore (`firebase-applet-config.json`)**:
   - Enables Firebase Authentication (Google Sign-In & optional Workspace OAuth scopes), Cloud Firestore Enterprise Edition persistence (including 768-dim vector embeddings via `gemini-embedding-2`), and optional Firebase Cloud Messaging (FCM).
   - Security rules are defined in `firestore.rules` (validated with `@firebase/eslint-plugin-security-rules`).

---

## 2. Cloud Run Backend + Web + PWA Deployment

### Build & Deploy via Cloud Build
```bash
gcloud builds submit --config cloudbuild.yaml --substitutions=_REGION=asia-northeast1
```

### Required Cloud Run Runtime Configuration
- **Port**: `3000`
- **Memory**: `2Gi` (recommended for Playwright Chromium + PDF/XLSX parsing)
- **Session Affinity**: `--session-affinity` enabled (required for `/api/live` WebSockets and SSE streams)
- **Timeout**: `300s` (supports long streaming & agent runs)
- **HTTPS**: Enforced automatically by Cloud Run managed TLS (`Strict-Transport-Security` active when `NODE_ENV=production`)
- **Health Check**: `GET /api/health` and comprehensive diagnostics at `GET /api/system/status`

### Post-Deploy Verification & Firestore Operations
1. Ensure `firebase-applet-config.json` and `firestore.rules` are deployed to your Firebase project.
2. Open **System Status** tab (`/?tab=status`) in the deployed app and confirm Cloud Firestore Enterprise DB, 768-dim Vector Memory, and all active subsystems report healthy status.
3. Configure Cloud Monitoring uptime check polling `https://YOUR_SERVICE_URL/api/health` every 60 seconds.

---

## 3. Desktop Distribution (PWA + Electron)

### Zero-Install Desktop PWA
Every modern Chromium/Edge/macOS Safari browser automatically detects `/manifest.webmanifest` and `/sw.js`, allowing direct **"Install App"** installation from the top HUD bar or browser omnibox.

### Optional Packaged Electron Binary
See `desktop/README.md` for building signed `.dmg`, `.exe` (NSIS), or `.AppImage` installers.

---

## 4. Android Distribution (Debug APK, Release APK & Play Store `.aab`)

See `android/README.md` for full signing and Play Store submission instructions:
1. Add `android/app/google-services.json`.
2. Create `android/keystore.properties` from `android/keystore.properties.example`.
3. Build `.apk` or signed `.aab`:
   ```bash
   cd android
   ./gradlew assembleDebug
   ./gradlew assembleRelease
   ./gradlew bundleRelease
   ```
4. Upload `android/app/build/outputs/bundle/release/app-release.aab` to Google Play Console Internal Testing.

---

## 5. Known Scope & Platform Limitations
- **Free-Tier Gemini Models**: Paid image/video generation models are intentionally disabled unless a billing-enabled key is configured. Image analysis, VQA, OCR, document parsing, and transcription work on standard Gemini Flash models.
- **Browser & Mobile Sandbox**: SHEIKH AI does NOT claim unrestricted local OS takeover from web browsers or hidden background Android accessibility hijacking. All Playwright browser automation runs server-side behind SSRF & user-approval guards, and Android hardware/calendar integrations use explicit runtime permissions.
- **No Unconfigured Fake Connected States**: If Cloud Firestore, Google Workspace OAuth, Playwright Chromium, or FCM credentials are absent, the System Status Dashboard reports `offline`, `disconnected`, or `degraded` honestly with exact remediation steps.

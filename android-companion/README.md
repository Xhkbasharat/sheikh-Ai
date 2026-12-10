# SHEIKH AI — Android Phone Companion App

Official Android companion source package for pairing your Android phone with your SHEIKH AI Command Center over HTTPS using an authenticated 6-digit pairing code and revocable device Bearer token.

## Supported Authorized Capabilities
1. **Battery & Charging Telemetry** (`BatteryManager` — real percentage, AC/USB/wireless charging status)
2. **Connectivity Status** (`ConnectivityManager` — Wi-Fi / Cellular online status)
3. **Authorized Call & Message Notifications** (`NotificationListenerService` — requires explicit user grant in Android *Settings → Notification Access*)
4. **Safe User-Approved Actions** (dismissing an eligible notification or launching an installed app only after explicit approval in SHEIKH AI)

## Privacy & Security Guarantees
- Zero silent monitoring: the user individually enables/disables Battery, Connectivity, Calls, Messages, and Safe Actions.
- Zero SMS database or call-log scraping; uses Android's official `NotificationListenerService`.
- Pairing codes expire in 10 minutes; device tokens are SHA-256 hashed on the SHEIKH AI server and can be revoked instantly from the Phone Companion dashboard.

## Quick Pairing
1. In SHEIKH AI, say **"Pair my Android phone"** or **"Show my phone battery"** to open the Phone Companion Dashboard and generate a 6-digit pairing code.
2. Either:
   - **Instant Zero-Install Option**: Open the generated **Mobile Bridge URL** (or scan the QR code) on your Android phone in Chrome to pair and stream real phone battery & network status right away.
   - **Full Native Notification Bridge**: Open `/android-companion` in Android Studio, build onto your Android device, enter your SHEIKH AI server URL + 6-digit pairing code, and enable **Notification Access** when prompted.

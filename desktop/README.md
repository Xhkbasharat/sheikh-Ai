# SHEIKH AI — Optional Desktop Wrapper (Electron + TypeScript)

Desktop shell for **SHEIKH AI** alongside the installable **Progressive Web App (PWA)** mode in Chrome/Edge/macOS Safari.

## Features
- **Security Hardening**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and strict `shell.openExternal` filtering (`http`/`https` only). No unrestricted OS automation or kernel hooks.
- **Global Quick-Show Hotkey**: `Cmd/Ctrl + Shift + Space` toggles window visibility.
- **Desktop Platform Tagging**: Automatically identifies itself via `window.sheikhDesktop.isElectron = true` so the Cross-Device Sync registry labels this session as `desktop`.
- **Keyboard Shortcuts (Built into Web/Desktop UI)**:
  - `Cmd/Ctrl + K`: Command Palette quick switcher across all 18 workspaces.
  - `Cmd/Ctrl + Shift + V`: Engage / disengage Gemini Live Voice Core.
  - `Alt + 1..9`: Jump directly to Command Center, Chat, Voice, Multimodal, Documents, Coding, Data, Agents, and System Status.

## Local Development & Packaging
```bash
cd desktop
npm install
# Point to local server during development:
SHEIKH_APP_URL=http://localhost:3000 npm start

# Build installer packages (macOS DMG, Windows NSIS, Linux AppImage):
npm run package
```

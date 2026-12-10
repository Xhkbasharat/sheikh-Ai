// Real-Time Hardware, Voice, AI & Connected Device Diagnostics
// Strictly reports actual probe state — never pretends hardware or devices are connected when unavailable.

import { browserVoiceInput } from './browserVoiceInput';
import { audioService } from './audio';
import { visionControlService } from './visionControl';
import { phoneCompanionApi, PairedDeviceClient } from './phoneCompanionApi';

export type DeviceConnectionStatus =
  | 'Connected'
  | 'Available'
  | 'Permission required'
  | 'Disconnected'
  | 'Error';

export interface DeviceDiagnosticItem {
  id:
    | 'gemini'
    | 'backend'
    | 'microphone'
    | 'camera'
    | 'voice_recognition'
    | 'voice_output'
    | 'android_phone'
    | 'laptop_bridge';
  name: string;
  category: 'AI & Backend' | 'Audio & Voice' | 'Vision' | 'Connected Devices';
  status: DeviceConnectionStatus;
  detail: string;
  actionHint?: string;
}

export interface FullDeviceDiagnosticsReport {
  checkedAt: string;
  items: DeviceDiagnosticItem[];
  summary: {
    connectedOrAvailable: number;
    total: number;
    pairedPhone: PairedDeviceClient | null;
  };
}

export async function runLiveDeviceDiagnostics(probeGeminiLive = false): Promise<FullDeviceDiagnosticsReport> {
  const voiceSnap = browserVoiceInput.getSnapshot();
  const visionSnap = visionControlService.getSnapshot();
  const speechDiag = audioService.getDiagnostic();

  // 1. Backend Command Router + Health
  let backendStatus: DeviceConnectionStatus = 'Error';
  let backendDetail = 'Backend server unreachable.';
  let geminiStatus: DeviceConnectionStatus = 'Error';
  let geminiDetail = 'Google Gemini connectivity unknown.';

  try {
    const [healthRes, geminiRes] = await Promise.all([
      fetch('/api/command/health', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`/api/gemini/models${probeGeminiLive ? '?probe=1' : ''}`, { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    if (healthRes?.commandRouter?.connected) {
      backendStatus = 'Connected';
      backendDetail = `Command Router online (${healthRes.commandRouter.endpoint || '/api/command/route'}).`;
    } else {
      backendStatus = 'Error';
      backendDetail = 'Backend Command Router check failed.';
    }

    if (geminiRes?.configured) {
      if (geminiRes.reachable === true) {
        geminiStatus = 'Connected';
        geminiDetail = `Google Gemini verified online (${geminiRes.primaryModel}, ${geminiRes.latencyMs ?? 'live'}ms).`;
      } else if (geminiRes.reachable === false) {
        geminiStatus = 'Error';
        geminiDetail = geminiRes.error || 'Google Gemini live probe failed.';
      } else {
        geminiStatus = 'Available';
        geminiDetail = `Google Gemini configured (${geminiRes.primaryModel}).`;
      }
    } else {
      geminiStatus = 'Error';
      geminiDetail = 'GEMINI_API_KEY is missing or unconfigured.';
    }
  } catch (err: any) {
    backendStatus = 'Error';
    backendDetail = err?.message || 'Unable to contact backend server.';
  }

  // 2. Enumerate local media hardware + permission states
  let micDeviceCount = 0;
  let camDeviceCount = 0;
  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      micDeviceCount = devs.filter((d) => d.kind === 'audioinput').length;
      camDeviceCount = devs.filter((d) => d.kind === 'videoinput').length;
    } catch {
      // enumerateDevices blocked or unavailable
    }
  }

  // Microphone status
  let micStatus: DeviceConnectionStatus = 'Disconnected';
  let micDetail = 'Checking microphone permission...';
  let micActionHint: string | undefined;

  if (typeof window !== 'undefined' && !window.isSecureContext && window.location.hostname !== 'localhost') {
    micStatus = 'Error';
    micDetail = 'Microphone requires HTTPS secure context.';
  } else if (voiceSnap.status === 'listening' || voiceSnap.status === 'barge_in_watch' || voiceSnap.status === 'transcribing') {
    micStatus = 'Connected';
    micDetail = 'Microphone is actively listening.';
  } else if (voiceSnap.permissionState === 'denied' || voiceSnap.status === 'permission_denied') {
    micStatus = 'Permission required';
    micDetail = 'Microphone permission is blocked in browser site settings.';
    micActionHint = 'Allow microphone access in your browser address bar.';
  } else if (voiceSnap.permissionState === 'unsupported' || voiceSnap.status === 'unsupported') {
    micStatus = 'Error';
    micDetail = 'Browser audio recording is unavailable.';
  } else if (micDeviceCount === 0 && voiceSnap.permissionState === 'granted') {
    micStatus = 'Disconnected';
    micDetail = 'No microphone input hardware detected.';
  } else if (voiceSnap.permissionState === 'granted') {
    micStatus = 'Available';
    micDetail = `Microphone permitted (${micDeviceCount || 1} input detected). Ready to listen.`;
  } else {
    micStatus = 'Permission required';
    micDetail = 'Click Enable Voice to grant microphone access.';
    micActionHint = 'Click Enable Voice on the command bar.';
  }

  // Camera status
  let camPerm = visionSnap.cameraPermission;
  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    try {
      const res = await navigator.permissions.query({ name: 'camera' as PermissionName });
      if (res.state === 'granted' || res.state === 'denied' || res.state === 'prompt') {
        camPerm = res.state;
      }
    } catch {
      // Ignore Safari/Firefox permissions query rejection
    }
  }

  let camStatus: DeviceConnectionStatus = 'Disconnected';
  let camDetail = 'Camera ready on demand.';
  let camActionHint: string | undefined;

  if (typeof window !== 'undefined' && !window.isSecureContext && window.location.hostname !== 'localhost') {
    camStatus = 'Error';
    camDetail = 'Camera requires HTTPS secure context.';
  } else if (visionSnap.cameraActive) {
    camStatus = 'Connected';
    camDetail = 'Camera hardware is active (local MediaPipe/Vision stream).';
  } else if (visionSnap.errorMessage && /in use|busy|notreadable/i.test(visionSnap.errorMessage)) {
    camStatus = 'Error';
    camDetail = visionSnap.errorMessage;
  } else if (camPerm === 'denied') {
    camStatus = 'Permission required';
    camDetail = 'Camera permission denied in browser settings.';
    camActionHint = 'Open Camera Studio or browser site settings to grant permission.';
  } else if (camPerm === 'unsupported') {
    camStatus = 'Error';
    camDetail = 'Browser getUserMedia camera API unavailable.';
  } else if (camDeviceCount === 0 && camPerm === 'granted') {
    camStatus = 'Disconnected';
    camDetail = 'No webcam hardware detected.';
  } else if (camPerm === 'granted') {
    camStatus = 'Available';
    camDetail = `Camera permission granted (${camDeviceCount || 1} camera detected). Say "Open camera" to start.`;
  } else {
    camStatus = 'Permission required';
    camDetail = 'Camera activates only when requested ("Open camera" or Gestures).';
    camActionHint = 'Say "Open camera" to authorize preview.';
  }

  // Voice Recognition status
  const recSupported = voiceSnap.speechRecognitionSupported || (typeof MediaRecorder !== 'undefined');
  const recStatus: DeviceConnectionStatus = !recSupported
    ? 'Error'
    : voiceSnap.status === 'listening'
    ? 'Connected'
    : micStatus === 'Permission required'
    ? 'Permission required'
    : 'Available';
  const recDetail = voiceSnap.speechRecognitionSupported
    ? 'Web Speech + Gemini Audio Transcription (English, Hindi, Urdu, Kashmiri).'
    : typeof MediaRecorder !== 'undefined'
    ? 'Gemini Audio Transcription active (English, Hindi, Urdu, Kashmiri).'
    : 'Speech recognition not supported in this browser.';

  // Voice Output (TTS)
  const hasWebSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const ttsStatus: DeviceConnectionStatus = audioService.isMuted()
    ? 'Disconnected'
    : speechDiag.status === 'speaking' || audioService.getSpeaking()
    ? 'Connected'
    : speechDiag.status === 'blocked'
    ? 'Permission required'
    : geminiStatus === 'Connected' || hasWebSpeech
    ? 'Available'
    : 'Error';
  const ttsDetail = audioService.isMuted()
    ? 'Voice output is muted by user.'
    : speechDiag.status === 'blocked'
    ? 'Audio playback needs one tap/click to unlock browser autoplay.'
    : 'Gemini Neural TTS + Web Speech fallback ready.';

  // Android Phone Companion
  let pairedPhone: PairedDeviceClient | null = null;
  let phoneStatus: DeviceConnectionStatus = 'Disconnected';
  let phoneDetail = 'No Android phone paired.';
  let phoneHint: string | undefined = 'Say "Connect my phone" to display pairing QR code.';

  try {
    const snap = await phoneCompanionApi.getSnapshot();
    pairedPhone = snap.devices?.[0] || null;
    if (pairedPhone) {
      if (pairedPhone.connected) {
        phoneStatus = 'Connected';
        const bat =
          pairedPhone.telemetry?.batteryPercent !== null && pairedPhone.telemetry?.batteryPercent !== undefined
            ? ` · Battery ${pairedPhone.telemetry.batteryPercent}%${pairedPhone.telemetry.isCharging ? ' (Charging)' : ''}`
            : '';
        phoneDetail = `${pairedPhone.deviceName} (${pairedPhone.deviceModel}) synced live${bat}.`;
        phoneHint = undefined;
      } else {
        phoneStatus = 'Disconnected';
        phoneDetail = `${pairedPhone.deviceName} paired previously, currently offline (last seen ${new Date(
          pairedPhone.lastSeenAt
        ).toLocaleTimeString()}).`;
        phoneHint = 'Open SHEIKH AI Companion on your phone to resume sync.';
      }
    }
  } catch {
    phoneStatus = 'Error';
    phoneDetail = 'Could not query phone companion bridge.';
  }

  // Laptop / Desktop Bridge (Browser Engine + Electron Companion presence)
  const isElectron =
    typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().includes('electron');
  const laptopStatus: DeviceConnectionStatus =
    backendStatus === 'Connected' ? (isElectron ? 'Connected' : 'Available') : 'Error';
  const laptopDetail = isElectron
    ? 'Native Desktop Electron host connected + Computer Control workspace active.'
    : 'Authorized Web Browser Computer Control & Automation workspace available.';

  const items: DeviceDiagnosticItem[] = [
    { id: 'gemini', name: 'Google Gemini AI', category: 'AI & Backend', status: geminiStatus, detail: geminiDetail },
    { id: 'backend', name: 'Backend Command Router', category: 'AI & Backend', status: backendStatus, detail: backendDetail },
    {
      id: 'microphone',
      name: 'Microphone Hardware',
      category: 'Audio & Voice',
      status: micStatus,
      detail: micDetail,
      actionHint: micActionHint,
    },
    {
      id: 'voice_recognition',
      name: 'Multilingual Voice Recognition',
      category: 'Audio & Voice',
      status: recStatus,
      detail: recDetail,
    },
    { id: 'voice_output', name: 'Voice Output (TTS)', category: 'Audio & Voice', status: ttsStatus, detail: ttsDetail },
    {
      id: 'camera',
      name: 'Camera & Vision Hardware',
      category: 'Vision',
      status: camStatus,
      detail: camDetail,
      actionHint: camActionHint,
    },
    {
      id: 'android_phone',
      name: 'Android Phone Companion',
      category: 'Connected Devices',
      status: phoneStatus,
      detail: phoneDetail,
      actionHint: phoneHint,
    },
    {
      id: 'laptop_bridge',
      name: 'Laptop / Computer Control',
      category: 'Connected Devices',
      status: laptopStatus,
      detail: laptopDetail,
    },
  ];

  const connectedOrAvailable = items.filter(
    (i) => i.status === 'Connected' || i.status === 'Available'
  ).length;

  return {
    checkedAt: new Date().toISOString(),
    items,
    summary: {
      connectedOrAvailable,
      total: items.length,
      pairedPhone,
    },
  };
}

import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Crosshair,
  Eye,
  Hand,
  Mic,
  MicOff,
  Radio,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import type { MicPermissionState, VoiceInputMode } from '../services/browserVoiceInput';
import {
  ACTION_LABELS,
  GESTURE_LABELS,
  GestureActionId,
  HandGestureType,
  VisionSettings,
  VisionSnapshot,
  visionControlService,
} from '../services/visionControl';

interface VisionControlPanelProps {
  open: boolean;
  onClose: () => void;
  micPermission: MicPermissionState;
  micActive: boolean;
  voiceMode: VoiceInputMode;
  autoListenEnabled: boolean;
  speechRecSupported: boolean;
  wakePhrase: string;
  onChangeVoiceMode: (mode: VoiceInputMode) => void;
  onToggleAutoListen: () => void;
  onToggleMic: () => void;
  onChangeWakePhrase: (phrase: string) => void;
  visionSnapshot: VisionSnapshot;
  visionSettings: VisionSettings;
  onUpdateVisionSettings: (patch: Partial<VisionSettings>) => void;
  onToggleCamera: (enable: boolean) => Promise<void>;
}

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const GESTURE_KEYS: HandGestureType[] = [
  'open_palm',
  'closed_fist',
  'pinch',
  'thumbs_up',
  'two_fingers',
  'swipe_left',
  'swipe_right',
  'both_hands_raised',
];

const ACTION_KEYS: GestureActionId[] = [
  'pause_resume',
  'stop_interaction',
  'select_focused',
  'confirm_action',
  'cycle_panel',
  'prev_workspace',
  'next_workspace',
  'toggle_gesture_mode',
  'none',
];

export const VisionControlPanel: React.FC<VisionControlPanelProps> = ({
  open,
  onClose,
  micPermission,
  micActive,
  voiceMode,
  autoListenEnabled,
  speechRecSupported,
  wakePhrase,
  onChangeVoiceMode,
  onToggleAutoListen,
  onToggleMic,
  onChangeWakePhrase,
  visionSnapshot,
  visionSettings,
  onUpdateVisionSettings,
  onToggleCamera,
}) => {
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [calibratingStep, setCalibratingStep] = useState<'idle' | 'center' | 'done'>('idle');
  const [activeTab, setActiveTab] = useState<'privacy' | 'gestures' | 'gaze'>('privacy');

  // Attach the local live camera stream to the preview video element (strictly local, never recorded)
  useEffect(() => {
    if (!open || !visionSnapshot.cameraActive) return;
    const srcVideo = visionControlService.getVideoElement();
    const dstVideo = previewVideoRef.current;
    if (srcVideo && dstVideo && srcVideo.srcObject) {
      dstVideo.srcObject = srcVideo.srcObject;
      dstVideo.play().catch(() => {});
    }
    return () => {
      if (dstVideo) dstVideo.srcObject = null;
    };
  }, [open, visionSnapshot.cameraActive, activeTab]);

  // Draw real-time MediaPipe 21-point hand skeleton overlay onto local calibration canvas
  useEffect(() => {
    if (!open || !visionSnapshot.cameraActive) return;
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const hand of visionSnapshot.handLandmarks) {
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.9)';
      ctx.lineWidth = 2;
      for (const [a, b] of HAND_CONNECTIONS) {
        const ptA = hand[a];
        const ptB = hand[b];
        if (!ptA || !ptB) continue;
        ctx.beginPath();
        ctx.moveTo((1 - ptA.x) * canvas.width, ptA.y * canvas.height);
        ctx.lineTo((1 - ptB.x) * canvas.width, ptB.y * canvas.height);
        ctx.stroke();
      }
      for (const pt of hand) {
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.arc((1 - pt.x) * canvas.width, pt.y * canvas.height, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [open, visionSnapshot.cameraActive, visionSnapshot.handLandmarks]);

  if (!open) return null;

  const handleCalibrateCenter = () => {
    setCalibratingStep('center');
    window.setTimeout(() => {
      const sample = visionControlService.getRawGazeSample();
      visionControlService.applyCalibrationCenter(sample.x, sample.y);
      setCalibratingStep('done');
      window.setTimeout(() => setCalibratingStep('idle'), 2000);
    }, 900);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Voice, Gesture, Gaze and Privacy Controls"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-[#050b18] border border-cyan-400/25 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-sky-400/15">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-white">
              Voice, Gesture, Gaze & Privacy Controls
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Microphone: <span className="text-cyan-300 capitalize">{micPermission}</span>
              {' · '}
              Camera: <span className="text-violet-300 capitalize">{visionSnapshot.cameraPermission}</span>
              {' · '}
              Local processing only
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors"
            aria-label="Close settings"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-5 pt-3 border-b border-sky-400/10">
          {(
            [
              { id: 'privacy', label: 'Voice & Privacy', icon: ShieldCheck },
              { id: 'gestures', label: 'Hand Gestures', icon: Hand },
              { id: 'gaze', label: 'Experimental Gaze', icon: Eye },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'border-cyan-400 text-cyan-200'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Privacy Guarantee Strip */}
          <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-slate-900/70 border border-cyan-400/20 text-xs text-slate-300">
            <ShieldCheck size={16} className="text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-slate-100">On-Device Privacy Active</p>
              <p className="text-slate-400 mt-0.5">
                Camera footage is never recorded, stored, or uploaded. Hand landmarks and approximate gaze run locally in your browser via MediaPipe WebAssembly.
              </p>
            </div>
          </div>

          {visionSnapshot.errorMessage && (
            <div className="px-4 py-3 rounded-xl bg-rose-950/60 border border-rose-400/35 text-xs text-rose-200">
              {visionSnapshot.errorMessage}
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="space-y-4">
              {/* Microphone & Continuous Voice Mode */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-sky-400/15 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {micActive ? (
                      <Mic size={16} className="text-cyan-300" />
                    ) : (
                      <MicOff size={16} className="text-slate-400" />
                    )}
                    <div>
                      <p className="text-sm font-medium text-white">Microphone & Voice Listening</p>
                      <p className="text-xs text-slate-400">
                        Permission: {micPermission} · Speech engine:{' '}
                        {speechRecSupported ? 'Browser Speech + Gemini Fallback' : 'MediaRecorder + Gemini'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-lg text-xs font-medium border ${
                      micActive
                        ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    {micActive ? 'Listening' : 'Use Bottom Mic Button'}
                  </span>
                </div>

                {/* Voice Activation Mode */}
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Voice Activation Mode
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'auto_listen', label: 'Auto-Listen', desc: 'Hands-free continuous' },
                        { id: 'wake_word', label: 'Wake Word', desc: speechRecSupported ? 'Local phrase trigger' : 'Requires Web Speech' },
                        { id: 'push_to_talk', label: 'Push-to-Talk', desc: 'Hold button or Space' },
                        { id: 'manual', label: 'Manual', desc: 'Tap mic each command' },
                      ] as const
                    ).map((opt) => {
                      const disabled = opt.id === 'wake_word' && !speechRecSupported;
                      const selected = voiceMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => onChangeVoiceMode(opt.id)}
                          className={`text-left px-3 py-2 rounded-lg border transition-colors ${
                            selected
                              ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-100'
                              : disabled
                              ? 'bg-slate-950/40 border-slate-800 text-slate-600 cursor-not-allowed'
                              : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="text-xs font-medium">{opt.label}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Auto-Listen Toggle & Wake Phrase */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                  <div>
                    <p className="text-xs font-medium text-slate-200">
                      Auto-Listen After Response
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Automatically resume listening after SHEIKH AI finishes speaking
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleAutoListen}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      autoListenEnabled
                        ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    {autoListenEnabled ? 'Auto-Listen ON' : 'Auto-Listen OFF'}
                  </button>
                </div>

                {voiceMode === 'wake_word' && (
                  <div className="flex items-center gap-3 pt-2 border-t border-slate-800/80">
                    <Radio size={14} className="text-violet-300 shrink-0" />
                    <label className="text-xs text-slate-300 shrink-0">Wake Phrase</label>
                    <input
                      type="text"
                      value={wakePhrase}
                      onChange={(e) => onChangeWakePhrase(e.target.value)}
                      placeholder="Hey Sheikh"
                      className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                )}
              </div>

              {/* Camera Master Privacy Control */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-sky-400/15 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {visionSnapshot.cameraActive ? (
                      <Camera size={16} className="text-violet-300" />
                    ) : (
                      <CameraOff size={16} className="text-slate-400" />
                    )}
                    <div>
                      <p className="text-sm font-medium text-white">Local Webcam Vision</p>
                      <p className="text-xs text-slate-400">
                        {visionSnapshot.cameraActive
                          ? visionSnapshot.modelsLoading
                            ? 'Loading MediaPipe on-device models...'
                            : `Camera active · ${visionSnapshot.handCount} hand(s) detected`
                          : 'Camera is OFF — no video stream active'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleCamera(!visionSnapshot.cameraActive)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      visionSnapshot.cameraActive
                        ? 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                        : 'bg-violet-500/20 border-violet-400/45 text-violet-100 hover:bg-violet-500/30'
                    }`}
                  >
                    {visionSnapshot.cameraActive ? 'Turn Camera OFF' : 'Enable Camera'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !visionSettings.gesturesEnabled;
                      if (next && !visionSnapshot.cameraActive) {
                        visionControlService.startCamera({
                          enableGestures: true,
                          enableGaze: visionSettings.gazeEnabled,
                        });
                      } else {
                        onUpdateVisionSettings({ gesturesEnabled: next });
                      }
                    }}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs transition-colors ${
                      visionSettings.gesturesEnabled && visionSnapshot.cameraActive
                        ? 'bg-cyan-500/15 border-cyan-400/45 text-cyan-100'
                        : 'bg-slate-900/70 border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Hand size={14} />
                      Hand Gestures
                    </span>
                    <span className="font-mono text-[11px]">
                      {visionSettings.gesturesEnabled && visionSnapshot.cameraActive ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !visionSettings.gazeEnabled;
                      if (next && !visionSnapshot.cameraActive) {
                        visionControlService.startCamera({
                          enableGestures: visionSettings.gesturesEnabled,
                          enableGaze: true,
                        });
                      } else {
                        onUpdateVisionSettings({ gazeEnabled: next });
                      }
                    }}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs transition-colors ${
                      visionSettings.gazeEnabled && visionSnapshot.cameraActive
                        ? 'bg-violet-500/15 border-violet-400/45 text-violet-100'
                        : 'bg-slate-900/70 border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Eye size={14} />
                      Gaze Highlight (Beta)
                    </span>
                    <span className="font-mono text-[11px]">
                      {visionSettings.gazeEnabled && visionSnapshot.cameraActive ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'gestures' && (
            <div className="space-y-4">
              {/* Live Hand Landmark Preview */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-sky-400/15 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-white">Live Hand Tracking Preview</p>
                    <p className="text-xs text-slate-400">
                      {visionSnapshot.cameraActive
                        ? visionSnapshot.detectedGestureLabel
                          ? `Detected: ${visionSnapshot.detectedGestureLabel}`
                          : 'Hold a gesture steadily (~0.3s) to prevent accidental triggers'
                        : 'Enable camera to preview MediaPipe 21-point hand tracking'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      visionSnapshot.cameraActive
                        ? onToggleCamera(false)
                        : visionControlService.startCamera({
                            enableGestures: true,
                            enableGaze: visionSettings.gazeEnabled,
                          })
                    }
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/20 border border-cyan-400/40 text-cyan-100 hover:bg-cyan-500/30"
                  >
                    {visionSnapshot.cameraActive ? 'Stop Camera' : 'Start Hand Tracking'}
                  </button>
                </div>

                {visionSnapshot.cameraActive && (
                  <div className="relative w-full aspect-video max-h-56 rounded-xl overflow-hidden bg-black border border-cyan-400/20">
                    <video
                      ref={previewVideoRef}
                      muted
                      playsInline
                      className="w-full h-full object-cover -scale-x-100 opacity-85"
                    />
                    <canvas
                      ref={overlayCanvasRef}
                      width={640}
                      height={360}
                      className="pointer-events-none absolute inset-0 w-full h-full"
                    />
                    <div className="absolute bottom-2 left-2 px-2.5 py-1 rounded-md bg-black/75 text-[11px] font-mono text-cyan-200">
                      {visionSnapshot.modelsLoading
                        ? 'Loading MediaPipe HandLandmarker...'
                        : visionSnapshot.detectedGestureLabel
                        ? `Gesture: ${visionSnapshot.detectedGestureLabel}`
                        : `Hands tracked: ${visionSnapshot.handCount}`}
                    </div>
                  </div>
                )}
              </div>

              {/* Configurable Gesture Mappings */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-sky-400/15 space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                  <Sliders size={14} className="text-cyan-300" />
                  <span>Configurable Gesture Mappings</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Destructive or consequential actions always require explicit confirmation and cannot be triggered silently by a single gesture.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {GESTURE_KEYS.map((gKey) => (
                    <div
                      key={gKey}
                      className="flex flex-col gap-1 p-2.5 rounded-lg bg-slate-900/60 border border-slate-800"
                    >
                      <span className="text-xs font-medium text-slate-200">
                        {GESTURE_LABELS[gKey]}
                      </span>
                      <select
                        value={visionSettings.gestureMappings[gKey]}
                        onChange={(e) =>
                          onUpdateVisionSettings({
                            gestureMappings: {
                              ...visionSettings.gestureMappings,
                              [gKey]: e.target.value as GestureActionId,
                            },
                          })
                        }
                        className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-cyan-200 focus:outline-none focus:border-cyan-400"
                      >
                        {ACTION_KEYS.map((aKey) => (
                          <option key={aKey} value={aKey}>
                            {ACTION_LABELS[aKey]}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'gaze' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-950/70 border border-violet-400/20 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Approximate Webcam Gaze Estimation (Experimental)
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Estimates general screen direction using local iris & head landmarks. Mouse, keyboard, touch, and voice remain primary.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !(visionSettings.gazeEnabled && visionSnapshot.cameraActive);
                      if (next) {
                        visionControlService.startCamera({
                          enableGestures: visionSettings.gesturesEnabled,
                          enableGaze: true,
                        });
                      } else {
                        onUpdateVisionSettings({ gazeEnabled: false });
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border shrink-0 ${
                      visionSettings.gazeEnabled && visionSnapshot.cameraActive
                        ? 'bg-violet-500/20 border-violet-400/50 text-violet-100'
                        : 'bg-slate-900 border-slate-700 text-slate-300'
                    }`}
                  >
                    {visionSettings.gazeEnabled && visionSnapshot.cameraActive ? 'Disable Gaze' : 'Enable Gaze'}
                  </button>
                </div>

                {/* Calibration */}
                <div className="p-3.5 rounded-lg bg-slate-900/60 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-slate-200">Center Gaze Calibration</p>
                      <p className="text-[11px] text-slate-400">
                        {visionSettings.gazeCalibration.calibratedAt
                          ? 'Calibrated for your current seating position.'
                          : 'Look directly at the center target below and click Calibrate.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!visionSnapshot.cameraActive || !visionSnapshot.faceDetected}
                      onClick={handleCalibrateCenter}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/20 border border-cyan-400/40 text-cyan-100 disabled:opacity-40"
                    >
                      {calibratingStep === 'done' ? (
                        <>
                          <CheckCircle2 size={13} className="text-emerald-300" />
                          <span>Calibrated</span>
                        </>
                      ) : (
                        <>
                          <Crosshair size={13} />
                          <span>{calibratingStep === 'center' ? 'Hold gaze...' : 'Calibrate Center'}</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Sensitivity & Dwell controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                        <span>Tracking Sensitivity</span>
                        <span className="font-mono text-cyan-300">
                          {Math.round(visionSettings.gazeSensitivity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.25}
                        max={0.9}
                        step={0.05}
                        value={visionSettings.gazeSensitivity}
                        onChange={(e) =>
                          onUpdateVisionSettings({ gazeSensitivity: Number(e.target.value) })
                        }
                        className="w-full accent-violet-400"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                        <span>Dwell-to-Select Delay</span>
                        <span className="font-mono text-cyan-300">
                          {(visionSettings.gazeDwellMs / 1000).toFixed(1)}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={800}
                        max={2400}
                        step={100}
                        value={visionSettings.gazeDwellMs}
                        onChange={(e) =>
                          onUpdateVisionSettings({ gazeDwellMs: Number(e.target.value) })
                        }
                        className="w-full accent-cyan-400"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                    <span className="text-xs text-slate-300">
                      Allow Dwell-to-Select on Highlighted Controls
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateVisionSettings({ gazeDwellEnabled: !visionSettings.gazeDwellEnabled })
                      }
                      className={`px-3 py-1 rounded-md text-xs font-medium border ${
                        visionSettings.gazeDwellEnabled
                          ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                          : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      {visionSettings.gazeDwellEnabled ? 'Dwell ON' : 'Highlight Only'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

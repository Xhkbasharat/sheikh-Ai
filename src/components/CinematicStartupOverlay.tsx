import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Mic,
  ShieldCheck,
  ArrowRight,
  SlidersHorizontal,
} from 'lucide-react';
import type { CommandHealthReport } from '../services/universalCommandApi';
import type { MicPermissionState } from '../services/browserVoiceInput';
import type { CameraPermissionState } from '../services/visionControl';

export const DEVICE_SETUP_STORAGE_KEY = 'sheikh_ai_device_setup_v1';

interface CinematicStartupOverlayProps {
  commandHealth: CommandHealthReport | null;
  micPermission: MicPermissionState;
  cameraPermission: CameraPermissionState;
  autoListenEnabled: boolean;
  onRequestMicPermission: () => Promise<boolean>;
  onRequestCameraPermission: () => Promise<boolean>;
  onReadyComplete: (shouldAutoListen: boolean) => void;
}

type SetupStep = 'welcome' | 'microphone' | 'camera' | 'summary';

export const CinematicStartupOverlay: React.FC<CinematicStartupOverlayProps> = ({
  commandHealth,
  micPermission,
  cameraPermission,
  autoListenEnabled,
  onRequestMicPermission,
  onRequestCameraPermission,
  onReadyComplete,
}) => {
  const [step, setStep] = useState<SetupStep>('welcome');
  const [micRequesting, setMicRequesting] = useState(false);
  const [cameraRequesting, setCameraRequesting] = useState(false);
  const [micAttempted, setMicAttempted] = useState(false);
  const [cameraAttempted, setCameraAttempted] = useState(false);
  const [cameraSkipped, setCameraSkipped] = useState(false);
  const [micErrorNote, setMicErrorNote] = useState<string | null>(null);
  const [cameraErrorNote, setCameraErrorNote] = useState<string | null>(null);
  const [micGrantedLocal, setMicGrantedLocal] = useState(false);
  const [camGrantedLocal, setCamGrantedLocal] = useState(false);

  const effectiveMicPermission: MicPermissionState =
    micPermission === 'granted' || micGrantedLocal ? 'granted' : micPermission;
  const effectiveCameraPermission: CameraPermissionState =
    cameraPermission === 'granted' || camGrantedLocal ? 'granted' : cameraPermission;

  const routerReady = Boolean(commandHealth?.commandRouter?.connected);
  const geminiConfigured = Boolean(commandHealth?.gemini?.configured);

  useEffect(() => {
    if (effectiveMicPermission === 'granted' && step === 'microphone' && micAttempted && !micRequesting) {
      const id = window.setTimeout(() => setStep('camera'), 350);
      return () => window.clearTimeout(id);
    }
  }, [effectiveMicPermission, step, micAttempted, micRequesting]);

  useEffect(() => {
    if (effectiveCameraPermission === 'granted' && step === 'camera' && cameraAttempted && !cameraRequesting) {
      const id = window.setTimeout(() => setStep('summary'), 350);
      return () => window.clearTimeout(id);
    }
  }, [effectiveCameraPermission, step, cameraAttempted, cameraRequesting]);

  const markSetupCompleted = () => {
    try {
      localStorage.setItem(DEVICE_SETUP_STORAGE_KEY, 'completed');
    } catch {}
  };

  const handleAllowMic = async () => {
    setMicRequesting(true);
    setMicAttempted(true);
    setMicErrorNote(null);
    try {
      const granted = await onRequestMicPermission();
      if (granted) {
        setMicGrantedLocal(true);
      } else {
        setMicErrorNote(
          'Microphone access was blocked or unavailable. You can still use text commands or re-enable microphone access in browser site settings.'
        );
      }
    } catch (err: any) {
      setMicErrorNote(err?.message || 'Unable to request microphone permission.');
    } finally {
      setMicRequesting(false);
    }
  };

  const handleAllowCamera = async () => {
    setCameraRequesting(true);
    setCameraAttempted(true);
    setCameraErrorNote(null);
    setCameraSkipped(false);
    try {
      const granted = await onRequestCameraPermission();
      if (granted) {
        setCamGrantedLocal(true);
      } else {
        setCameraErrorNote(
          'Camera permission was denied or no camera was detected. Voice conversations and all AI workspaces remain fully active.'
        );
      }
    } catch (err: any) {
      setCameraErrorNote(err?.message || 'Unable to request camera permission.');
    } finally {
      setCameraRequesting(false);
    }
  };

  const finishSetup = (shouldAutoListen: boolean) => {
    markSetupCompleted();
    onReadyComplete(shouldAutoListen);
  };

  const stepIndex = step === 'welcome' ? 0 : step === 'microphone' ? 1 : step === 'camera' ? 2 : 3;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#01040c]/94 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="SHEIKH AI Device and Privacy Setup"
    >
      <div className="w-full max-w-lg px-6 py-6 sm:px-7 sm:py-7 rounded-2xl bg-[#040b1a] border border-cyan-400/25 shadow-[0_0_90px_rgba(6,182,212,0.18)] space-y-5">
        {/* Top Progress Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center shrink-0">
              <ShieldCheck size={16} className="text-cyan-300" />
            </div>
            <div>
              <div className="text-xs font-bold tracking-[0.18em] text-white uppercase">SHEIKH AI</div>
              <div className="text-[11px] text-cyan-300/80">Command Bridge · Device Setup</div>
            </div>
          </div>

          <div className="flex items-center gap-1.5" aria-label={`Step ${stepIndex + 1} of 4`}>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all ${
                  i <= stepIndex ? 'w-5 bg-cyan-400' : 'w-2 bg-slate-700'
                }`}
              />
            ))}
          </div>
        </div>

        {/* STEP 1: WELCOME */}
        {step === 'welcome' && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold text-white">Welcome, Sir. Let&apos;s calibrate your bridge.</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Before entering the Command Center, we will guide you through microphone and optional camera permissions.
                Your camera always remains <span className="text-cyan-200 font-medium">OFF by default</span> until you explicitly open Camera &amp; Vision.
              </p>
            </div>

            <div className="flex flex-col gap-2 text-xs px-3.5 py-3 rounded-xl bg-slate-950/80 border border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Command Router</span>
                <span className="inline-flex items-center gap-1.5 text-slate-200">
                  {!commandHealth ? (
                    <Loader2 size={12} className="animate-spin text-cyan-400" />
                  ) : routerReady ? (
                    <CheckCircle2 size={12} className="text-emerald-400" />
                  ) : (
                    <AlertTriangle size={12} className="text-rose-400" />
                  )}
                  {!commandHealth ? 'Checking' : routerReady ? 'Connected' : 'Unavailable'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Google Gemini Engine</span>
                <span className="inline-flex items-center gap-1.5 text-slate-200">
                  {!commandHealth ? (
                    <Loader2 size={12} className="animate-spin text-cyan-400" />
                  ) : geminiConfigured ? (
                    <CheckCircle2 size={12} className="text-emerald-400" />
                  ) : (
                    <AlertTriangle size={12} className="text-amber-400" />
                  )}
                  {!commandHealth ? 'Checking' : geminiConfigured ? 'Online' : 'Key Required'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => finishSetup(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
              >
                Skip for Now
              </button>
              <button
                type="button"
                onClick={() => setStep('microphone')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold transition-colors shadow-[0_0_24px_-4px_rgba(34,211,238,0.5)]"
              >
                <span>Start Setup</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: MICROPHONE */}
        {step === 'microphone' && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center shrink-0 mt-0.5">
                <Mic size={18} className="text-cyan-300" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-white">Step 1 · Microphone Access</h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  SHEIKH AI uses your microphone for voice commands, natural two-way conversations, and instant speech interruption when you tap the primary mic button.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs">
              <span className="text-slate-400">Browser Microphone Status</span>
              <span
                className={`font-medium capitalize ${
                  effectiveMicPermission === 'granted'
                    ? 'text-emerald-300'
                    : effectiveMicPermission === 'denied'
                    ? 'text-rose-300'
                    : 'text-amber-300'
                }`}
              >
                {effectiveMicPermission}
              </span>
            </div>

            {(effectiveMicPermission === 'denied' || micErrorNote) && (
              <div className="p-3 rounded-xl bg-amber-950/55 border border-amber-400/35 text-xs text-amber-100 space-y-1">
                <div className="font-medium flex items-center gap-1.5">
                  <AlertTriangle size={13} className="text-amber-300 shrink-0" />
                  <span>{micErrorNote || 'Microphone permission is currently blocked.'}</span>
                </div>
                <p className="text-[11px] text-amber-200/80">
                  To re-enable later: click the lock / site-settings icon in your browser address bar, set Microphone to Allow, and reload.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setStep('camera')}
                className="px-3.5 py-2 rounded-xl border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-300 transition-colors"
              >
                {effectiveMicPermission === 'granted' ? 'Next: Camera' : 'Continue Without Mic'}
              </button>

              {effectiveMicPermission !== 'granted' && effectiveMicPermission !== 'unsupported' && (
                <button
                  type="button"
                  disabled={micRequesting}
                  onClick={handleAllowMic}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-slate-950 text-xs font-semibold transition-colors"
                >
                  {micRequesting ? <Loader2 size={14} className="animate-spin" /> : <Mic size={14} />}
                  <span>{micRequesting ? 'Requesting Permission...' : 'Allow Microphone'}</span>
                </button>
              )}
              {effectiveMicPermission === 'granted' && (
                <button
                  type="button"
                  onClick={() => setStep('camera')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-semibold transition-colors"
                >
                  <CheckCircle2 size={14} />
                  <span>Microphone Ready · Next</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* STEP 3: CAMERA */}
        {step === 'camera' && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-400/40 flex items-center justify-center shrink-0 mt-0.5">
                <Camera size={18} className="text-violet-300" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-white">Step 2 · Camera Access (Optional)</h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Camera access enables visual intelligence, camera object inspection, and local hand-gesture controls.
                  Once verified, <span className="text-cyan-200 font-medium">your camera turns immediately OFF</span> until you explicitly start a camera session.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs">
              <span className="text-slate-400">Browser Camera Status</span>
              <span
                className={`font-medium capitalize ${
                  effectiveCameraPermission === 'granted'
                    ? 'text-emerald-300'
                    : effectiveCameraPermission === 'denied'
                    ? 'text-rose-300'
                    : 'text-amber-300'
                }`}
              >
                {effectiveCameraPermission === 'granted' ? 'Granted (Camera OFF)' : effectiveCameraPermission}
              </span>
            </div>

            {(effectiveCameraPermission === 'denied' || cameraErrorNote) && (
              <div className="p-3 rounded-xl bg-amber-950/55 border border-amber-400/35 text-xs text-amber-100 space-y-1">
                <div className="font-medium flex items-center gap-1.5">
                  <AlertTriangle size={13} className="text-amber-300 shrink-0" />
                  <span>{cameraErrorNote || 'Camera access is currently denied.'}</span>
                </div>
                <p className="text-[11px] text-amber-200/80">
                  Voice conversations and all workspaces still operate normally. To enable camera later, allow Camera in your browser&apos;s site settings.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCameraSkipped(true);
                  setStep('summary');
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-300 transition-colors"
              >
                {effectiveCameraPermission === 'granted' ? 'Next: Summary' : 'Continue Without Camera'}
              </button>

              {effectiveCameraPermission !== 'granted' && effectiveCameraPermission !== 'unsupported' && (
                <button
                  type="button"
                  disabled={cameraRequesting}
                  onClick={handleAllowCamera}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-slate-950 text-xs font-semibold transition-colors"
                >
                  {cameraRequesting ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                  <span>{cameraRequesting ? 'Checking Permission...' : 'Allow Camera'}</span>
                </button>
              )}
              {effectiveCameraPermission === 'granted' && (
                <button
                  type="button"
                  onClick={() => setStep('summary')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-semibold transition-colors"
                >
                  <CheckCircle2 size={14} />
                  <span>Camera Verified (OFF) · Next</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* STEP 4: READY SUMMARY */}
        {step === 'summary' && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-white">Systems Calibrated, Sir.</h2>
              <p className="text-xs text-slate-300">
                Use the single microphone button in the bottom command bar anytime to start, interrupt, or resume voice conversation.
              </p>
            </div>

            <div className="flex flex-col gap-2 text-xs px-3.5 py-3 rounded-xl bg-slate-950/80 border border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Microphone</span>
                <span className={effectiveMicPermission === 'granted' ? 'text-emerald-300 font-medium' : 'text-amber-300'}>
                  {effectiveMicPermission === 'granted' ? 'Ready' : `Mode: Text (${effectiveMicPermission})`}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Camera &amp; Vision</span>
                <span className={effectiveCameraPermission === 'granted' ? 'text-emerald-300 font-medium' : 'text-slate-300'}>
                  {effectiveCameraPermission === 'granted'
                    ? 'Ready · Strictly OFF until opened'
                    : effectiveCameraPermission === 'denied'
                    ? 'Blocked (Voice Active)'
                    : cameraSkipped
                    ? 'Skipped (Voice Active)'
                    : 'Optional (Voice Active)'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Gemini Engine</span>
                <span className={geminiConfigured ? 'text-emerald-300 font-medium' : 'text-amber-300'}>
                  {geminiConfigured ? 'Online' : 'Key Required'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStep('microphone')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs text-slate-400 hover:text-slate-200 transition-colors"
              >
                <SlidersHorizontal size={12} />
                <span>Review Permissions</span>
              </button>
              <button
                type="button"
                onClick={() => finishSetup(effectiveMicPermission === 'granted' && autoListenEnabled)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold transition-colors shadow-[0_0_24px_-4px_rgba(34,211,238,0.5)]"
              >
                <span>Enter Command Center</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

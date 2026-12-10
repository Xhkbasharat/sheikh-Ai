import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Eye,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  SwitchCamera,
  Volume2,
} from 'lucide-react';
import type { UniversalWorkspaceLaunch } from '../types/database';
import { audioService } from '../services/audio';
import { visionControlService } from '../services/visionControl';

interface CameraVisionViewProps {
  launchRequest?: UniversalWorkspaceLaunch | null;
  onResultReady?: (summary: string, title?: string) => void;
  onSpeakText?: (text: string) => void;
}

type CameraPermissionState = 'idle' | 'requesting' | 'active' | 'denied' | 'unavailable' | 'error';

export const CameraVisionView: React.FC<CameraVisionViewProps> = ({
  launchRequest,
  onResultReady,
  onSpeakText,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastAutoLaunchIdRef = useRef<string | null>(null);

  const [camState, setCamState] = useState<CameraPermissionState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [visionPrompt, setVisionPrompt] = useState(
    'Describe clearly what you see in front of the camera, including key objects or readable text.'
  );
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisText, setAnalysisText] = useState<string | null>(null);
  const [analysisModel, setAnalysisModel] = useState<string | null>(null);

  const refreshDevices = useCallback(async () => {
    const list = await visionControlService.listVideoDevices();
    setVideoDevices(list);
    if (list.length > 0 && !selectedDeviceId) {
      setSelectedDeviceId(list[0].deviceId);
    }
  }, [selectedDeviceId]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch {}
    }
    setCamState((prev) => (prev === 'active' || prev === 'requesting' ? 'idle' : prev));
  }, []);

  const startCamera = useCallback(
    async (requestedFacing: 'user' | 'environment' = facingMode, overrideDeviceId?: string) => {
      setErrorMessage(null);
      if (typeof window !== 'undefined' && !window.isSecureContext && window.location.hostname !== 'localhost') {
        setCamState('unavailable');
        setErrorMessage(
          'Camera access requires a secure HTTPS connection (or localhost). Open SHEIKH AI over HTTPS to enable live camera preview.'
        );
        return;
      }
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCamState('unavailable');
        setErrorMessage(
          'Camera access is unavailable in this browser or context. Use HTTPS on Chrome, Edge, or Safari with a connected camera.'
        );
        return;
      }

      stopCamera();
      // Release any active MediaPipe gesture/gaze webcam stream to eliminate hardware resource contention
      await visionControlService.releaseForExclusiveCamera();
      setCamState('requesting');

      const deviceIdToUse = overrideDeviceId ?? selectedDeviceId;

      const tryAcquireStream = async (): Promise<MediaStream> => {
        const attempts: MediaStreamConstraints[] = [];
        if (deviceIdToUse && !overrideDeviceId) {
          attempts.push({
            video: { deviceId: { exact: deviceIdToUse }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        } else if (overrideDeviceId) {
          attempts.push({
            video: { deviceId: { exact: overrideDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        }
        attempts.push({
          video: { facingMode: { ideal: requestedFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        attempts.push({
          video: { facingMode: requestedFacing },
          audio: false,
        });
        attempts.push({ video: true, audio: false });

        let lastErr: unknown = null;
        for (const constraint of attempts) {
          try {
            return await navigator.mediaDevices.getUserMedia(constraint);
          } catch (e: any) {
            lastErr = e;
            const errName = String(e?.name || '');
            // Permission or missing hardware won't be solved by weaker constraints
            if (
              errName === 'NotAllowedError' ||
              errName === 'PermissionDeniedError' ||
              errName === 'NotFoundError' ||
              errName === 'DevicesNotFoundError'
            ) {
              throw e;
            }
          }
        }
        throw lastErr;
      };

      try {
        const stream = await tryAcquireStream();
        streamRef.current = stream;

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await new Promise<void>((resolve) => {
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              resolve();
            };
            video.onloadedmetadata = finish;
            window.setTimeout(finish, 900);
          });
          await video.play().catch(() => {});
        }

        const activeTrack = stream.getVideoTracks()[0];
        const activeSettings = activeTrack?.getSettings?.();
        if (activeSettings?.deviceId) {
          setSelectedDeviceId(activeSettings.deviceId);
        }

        setCamState('active');
        setFacingMode(requestedFacing);
        audioService.playActivate();
        refreshDevices().catch(() => {});
      } catch (err: any) {
        const name = String(err?.name || '');
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCamState('denied');
          setErrorMessage(
            'Camera permission was denied. Allow camera access in your browser address bar or site settings, then click Retry.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCamState('unavailable');
          setErrorMessage('No camera device was detected on this computer or phone.');
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          setCamState('error');
          setErrorMessage(
            'Your camera is currently busy in another app or tab. Close other video apps (or stop gesture tracking) and click Retry.'
          );
        } else {
          setCamState('error');
          setErrorMessage(err?.message || 'Unable to initialize camera stream.');
        }
      }
    },
    [facingMode, selectedDeviceId, stopCamera, refreshDevices]
  );

  // Enumerate cameras on mount and probe permission status safely
  useEffect(() => {
    refreshDevices().catch(() => {});
    return () => {
      stopCamera();
    };
  }, [refreshDevices, stopCamera]);

  // Handle voice launch ("Open camera" / "Take a photo") by auto-requesting camera preview cleanly
  useEffect(() => {
    if (!launchRequest || launchRequest.workspace !== 'camera_vision') return;
    if (launchRequest.prompt) {
      const cleaned = launchRequest.prompt.replace(/^(open\s+(my\s+)?camera|camera\s+kholo)\s*/i, '').trim();
      if (cleaned.length > 6) {
        setVisionPrompt(cleaned);
      }
    }
    if (launchRequest.id && lastAutoLaunchIdRef.current !== launchRequest.id && launchRequest.autoExecute !== false) {
      lastAutoLaunchIdRef.current = launchRequest.id;
      startCamera(facingMode).catch(() => {});
    }
  }, [launchRequest, facingMode, startCamera]);

  const handleFlipCamera = () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    startCamera(next, '');
  };

  const handleSelectCameraDevice = (deviceId: string) => {
    setSelectedDeviceId(deviceId);
    if (camState === 'active') {
      startCamera(facingMode, deviceId);
    }
  };

  const captureFrame = (): string | null => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) {
      setErrorMessage('Camera stream is still warming up. Wait a moment and capture again.');
      return null;
    }
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    setCapturedDataUrl(dataUrl);
    audioService.playClick();
    return dataUrl;
  };

  const handleCaptureAndAnalyze = async (useExisting = false) => {
    setErrorMessage(null);
    const frame = useExisting && capturedDataUrl ? capturedDataUrl : captureFrame();
    if (!frame) return;

    setAnalyzing(true);
    setAnalysisText(null);
    try {
      const res = await fetch('/api/vision/analyze', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: frame,
          mimeType: 'image/jpeg',
          prompt: visionPrompt.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Vision analysis failed (HTTP ${res.status})`);
      }
      const desc = String(data.analysis || '').trim();
      setAnalysisText(desc);
      setAnalysisModel(data.modelUsed || 'gemini-4-hydrogen');
      audioService.playSuccess();
      onResultReady?.(desc.slice(0, 260), 'Camera Vision Analysis');
      if (desc) {
        onSpeakText?.(desc);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not analyze captured image.');
      audioService.playAlert();
    } finally {
      setAnalyzing(false);
    }
  };

  const hardwareStatusLabel =
    camState === 'active'
      ? 'Connected'
      : camState === 'requesting'
      ? 'Requesting...'
      : camState === 'denied'
      ? 'Permission required'
      : camState === 'error' || camState === 'unavailable'
      ? 'Error'
      : 'Disconnected';

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-12">
      {/* Header Bar */}
      <div className="titanium-panel p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-cyan-300">
            <Camera size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white">Camera & Vision Studio</h2>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                  camState === 'active'
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                    : camState === 'denied'
                    ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                    : camState === 'error' || camState === 'unavailable'
                    ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                {hardwareStatusLabel}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Live webcam stays 100% local in your browser; only frames you capture are analyzed with Gemini Vision.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {videoDevices.length > 1 && (
            <select
              value={selectedDeviceId}
              onChange={(e) => handleSelectCameraDevice(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 text-xs max-w-[180px]"
              aria-label="Select camera hardware"
            >
              {videoDevices.map((dev, idx) => (
                <option key={dev.deviceId || idx} value={dev.deviceId}>
                  {dev.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          )}

          {camState === 'active' ? (
            <>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-mono">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                CAMERA LIVE
              </span>
              <button
                type="button"
                onClick={handleFlipCamera}
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-slate-200 text-xs flex items-center gap-1.5"
                title="Switch Front / Rear Camera"
              >
                <SwitchCamera size={14} />
                <span>Switch</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  audioService.playDeactivate();
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 hover:bg-rose-500/30 text-rose-200 text-xs font-semibold flex items-center gap-1.5"
              >
                <CameraOff size={14} />
                <span>Stop Camera</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => startCamera(facingMode)}
              disabled={camState === 'requesting'}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-2 disabled:opacity-60"
            >
              {camState === 'requesting' ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
              <span>{camState === 'requesting' ? 'Requesting Permission...' : 'Enable Camera'}</span>
            </button>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="p-4 rounded-xl bg-rose-950/45 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-3">
          <AlertTriangle size={16} className="text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1">
            <div className="font-semibold text-rose-100">Camera Diagnostic Notice</div>
            <p>{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => startCamera(facingMode)}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-100 hover:bg-rose-500/30 shrink-0 flex items-center gap-1"
          >
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      )}

      {/* Main Camera & Analysis Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Live Preview / Permission Card */}
        <div className="lg:col-span-7 titanium-panel rounded-2xl overflow-hidden flex flex-col">
          <div className="relative aspect-video bg-[#030712] flex items-center justify-center overflow-hidden">
            {/* Keep video mounted cleanly (avoid display:none so loadedmetadata/play settle reliably) */}
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover transition-opacity duration-200 ${
                facingMode === 'user' ? '-scale-x-100' : ''
              } ${camState === 'active' ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-0'}`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {camState !== 'active' && (
              <div className="relative z-10 p-7 text-center max-w-md space-y-4">
                <div className="mx-auto w-14 h-14 rounded-2xl bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
                  {camState === 'requesting' ? <Loader2 size={28} className="animate-spin" /> : <ShieldCheck size={28} />}
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-semibold text-white">
                    {camState === 'requesting'
                      ? 'Waiting for Browser Camera Approval'
                      : camState === 'denied'
                      ? 'Camera Permission Blocked'
                      : 'Camera Preview Ready'}
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {camState === 'denied'
                      ? 'Allow camera access in your browser site settings, then click Retry below.'
                      : 'SHEIKH AI keeps your video stream 100% local until you click Capture & Analyze.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startCamera(facingMode)}
                  disabled={camState === 'requesting'}
                  className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-2 disabled:opacity-60"
                >
                  {camState === 'requesting' ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
                  <span>{camState === 'denied' ? 'Retry Camera Permission' : 'Allow Camera & Start Preview'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Capture Action Bar */}
          <div className="p-4 border-t border-slate-800/80 bg-[#050a16] space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={visionPrompt}
                onChange={(e) => setVisionPrompt(e.target.value)}
                placeholder="Ask SHEIKH AI about what the camera sees..."
                className="flex-1 bg-slate-950 border border-slate-800 focus:border-cyan-400/60 rounded-xl px-3.5 py-2 text-xs text-white outline-hidden"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={camState !== 'active'}
                  onClick={() => captureFrame()}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-slate-200 text-xs font-medium disabled:opacity-40 whitespace-nowrap"
                >
                  Capture Photo
                </button>
                <button
                  type="button"
                  disabled={(camState !== 'active' && !capturedDataUrl) || analyzing}
                  onClick={() => handleCaptureAndAnalyze(camState !== 'active')}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                >
                  {analyzing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  <span>{analyzing ? 'Analyzing...' : 'Capture & Analyze'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Captured Snapshot + Gemini Vision Result */}
        <div className="lg:col-span-5 titanium-panel rounded-2xl p-4 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Eye size={14} className="text-cyan-300" />
                Captured Frame & Visual Analysis
              </span>
              {analysisModel && (
                <span className="text-[10px] font-mono text-cyan-300/80">{analysisModel}</span>
              )}
            </div>

            {capturedDataUrl ? (
              <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-black aspect-video">
                <img src={capturedDataUrl} alt="Captured camera frame" className="w-full h-full object-cover" />
              </div>
            ) : (
              <div className="aspect-video rounded-xl border border-dashed border-slate-800 bg-slate-950/60 flex items-center justify-center text-xs text-slate-500 p-4 text-center">
                Enable your camera and click Capture & Analyze to inspect objects, text, or scenes.
              </div>
            )}

            {analysisText && (
              <div className="p-3.5 rounded-xl bg-cyan-950/25 border border-cyan-500/25 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono text-cyan-300 flex items-center gap-1">
                    <CheckCircle2 size={13} /> Vision Summary
                  </span>
                  {onSpeakText && (
                    <button
                      type="button"
                      onClick={() => onSpeakText(analysisText)}
                      className="text-[11px] text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
                    >
                      <Volume2 size={12} /> Speak
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">{analysisText}</p>
              </div>
            )}
          </div>

          <div className="text-[11px] text-slate-500 border-t border-slate-800/80 pt-3">
            Privacy guarantee: Video frames are never stored on the server. Closing this workspace or clicking Stop Camera immediately turns off the camera hardware indicator.
          </div>
        </div>
      </div>
    </div>
  );
};


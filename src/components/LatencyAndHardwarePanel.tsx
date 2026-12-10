import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Gauge,
  Mic,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Square,
  Volume2,
  XCircle,
} from 'lucide-react';
import { audioService } from '../services/audio';
import { browserVoiceInput } from '../services/browserVoiceInput';
import { voiceDiagnosticsStore, type VoiceDiagSnapshot } from '../services/voiceDiagnosticsStore';

export type HardwareStepStatus = 'NOT TESTED' | 'PASS' | 'FAIL';

export interface ServerReliabilityPayload {
  recent429Count: number;
  recent503Count: number;
  activeCooldowns: Array<{ model: string; until: number; remainingMs: number; reason: string }>;
  recentFailures: Array<{ id: string; ts: number; isoTime: string; model: string; status: number; message: string }>;
}

interface LatencyAndHardwarePanelProps {
  reliability?: ServerReliabilityPayload | null;
  onRefreshServerMetrics?: () => void;
  compactLatencyOnly?: boolean;
}

interface HardwareStepState {
  status: HardwareStepStatus;
  detail: string;
}

const STEP_BADGE: Record<HardwareStepStatus, string> = {
  'NOT TESTED': 'border-slate-700 bg-slate-900/80 text-slate-300',
  PASS: 'border-emerald-500/50 bg-emerald-950/40 text-emerald-300',
  FAIL: 'border-rose-500/50 bg-rose-950/40 text-rose-300',
};

const fmtMs = (v: number | null | undefined): string =>
  typeof v === 'number' && Number.isFinite(v) ? `${v} ms` : '—';

export const LatencyAndHardwarePanel: React.FC<LatencyAndHardwarePanelProps> = ({
  reliability = null,
  onRefreshServerMetrics,
  compactLatencyOnly = false,
}) => {
  const [diag, setDiag] = useState<VoiceDiagSnapshot>(() => voiceDiagnosticsStore.getSnapshot());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Hardware test states (strictly NOT TESTED until real hardware interaction)
  const [micStep, setMicStep] = useState<HardwareStepState>({
    status: 'NOT TESTED',
    detail: 'Click Test Mic to request permission and measure live microphone input signal.',
  });
  const [micTesting, setMicTesting] = useState(false);
  const [micLevelPct, setMicLevelPct] = useState(0);
  const [micTrackName, setMicTrackName] = useState<string | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);

  const [speakerStep, setSpeakerStep] = useState<HardwareStepState>({
    status: 'NOT TESTED',
    detail: 'Click Play Test Tone and confirm whether audio is audible through your laptop speakers.',
  });
  const [speakerAwaitingConfirm, setSpeakerAwaitingConfirm] = useState(false);

  const [sttStep, setSttStep] = useState<HardwareStepState>({
    status: 'NOT TESTED',
    detail: 'Click Capture Speech and speak "Hello Sheikh AI" to verify live transcript capture.',
  });
  const [sttRunning, setSttRunning] = useState(false);
  const [sttPreview, setSttPreview] = useState<string>('');
  const sttRecRef = useRef<any>(null);

  const [ttsStep, setTtsStep] = useState<HardwareStepState>({
    status: 'NOT TESTED',
    detail: 'Click Speak Test Reply and confirm whether the spoken Gemini/Web Speech answer plays aloud.',
  });
  const [ttsRunning, setTtsRunning] = useState(false);
  const [ttsAwaitingConfirm, setTtsAwaitingConfirm] = useState(false);

  const [interruptStep, setInterruptStep] = useState<HardwareStepState>({
    status: 'NOT TESTED',
    detail: 'Starts a 2-sentence reply, interrupts mid-speech, and checks microphone resumption.',
  });
  const [interruptPhase, setInterruptPhase] = useState<'idle' | 'speaking' | 'resuming'>('idle');

  useEffect(() => {
    return voiceDiagnosticsStore.subscribe(setDiag);
  }, []);

  useEffect(() => {
    const hasCooldown =
      (diag.metrics.ttsCooldownUntil && diag.metrics.ttsCooldownUntil > Date.now()) ||
      (reliability?.activeCooldowns && reliability.activeCooldowns.length > 0);
    if (!hasCooldown) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [diag.metrics.ttsCooldownUntil, reliability?.activeCooldowns]);

  const stopMicHardwareProbe = () => {
    if (micRafRef.current !== null) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (micCtxRef.current) {
      micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    setMicTesting(false);
  };

  useEffect(() => {
    return () => {
      stopMicHardwareProbe();
      try {
        sttRecRef.current?.abort?.();
      } catch {}
    };
  }, []);

  // 1. Real Microphone Permission & Live Input Level Test
  const runMicInputTest = async () => {
    stopMicHardwareProbe();
    setMicLevelPct(0);
    setMicTrackName(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicStep({ status: 'FAIL', detail: 'navigator.mediaDevices.getUserMedia is unavailable in this browser.' });
      return;
    }
    setMicTesting(true);
    setMicStep({ status: 'NOT TESTED', detail: 'Listening for 4 seconds — speak normally near your microphone...' });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      micStreamRef.current = stream;
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState !== 'live') {
        stopMicHardwareProbe();
        setMicStep({ status: 'FAIL', detail: 'Microphone stream opened but no live audio track was found.' });
        return;
      }
      const label = track.label || 'Default Microphone';
      setMicTrackName(label);

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) {
        stopMicHardwareProbe();
        setMicStep({ status: 'PASS', detail: `Permission granted (${label}); Web Audio analyser unavailable.` });
        return;
      }
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') await ctx.resume();
      micCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const timeData = new Uint8Array(analyser.fftSize);

      let peakRms = 0;
      const started = performance.now();
      const tick = () => {
        if (!micStreamRef.current) return;
        analyser.getByteTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const norm = (timeData[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        if (rms > peakRms) peakRms = rms;
        const pct = Math.min(100, Math.round(rms * 420));
        setMicLevelPct(pct);

        if (performance.now() - started >= 4000) {
          stopMicHardwareProbe();
          if (peakRms >= 0.004) {
            setMicStep({
              status: 'PASS',
              detail: `Live audio captured on "${label}" (peak RMS ${(peakRms * 100).toFixed(1)}%).`,
            });
          } else {
            setMicStep({
              status: 'FAIL',
              detail: `Mic "${label}" granted, but near-zero signal detected (peak RMS ${(peakRms * 100).toFixed(2)}%). Check Windows mute/input device.`,
            });
          }
          return;
        }
        micRafRef.current = requestAnimationFrame(tick);
      };
      micRafRef.current = requestAnimationFrame(tick);
    } catch (err: any) {
      stopMicHardwareProbe();
      setMicStep({
        status: 'FAIL',
        detail: err?.message || `Microphone permission denied or hardware missing (${err?.name || 'Error'}).`,
      });
    }
  };

  // 2. Real Speaker Playback Test
  const runSpeakerTest = async () => {
    setSpeakerAwaitingConfirm(false);
    const ok = await audioService.playHardwareTestTone();
    if (!ok) {
      setSpeakerStep({
        status: 'FAIL',
        detail: 'AudioContext failed to start or is muted. Check browser audio permissions.',
      });
      return;
    }
    setSpeakerAwaitingConfirm(true);
    setSpeakerStep({
      status: 'NOT TESTED',
      detail: 'Test chime played. Click "Heard Chime (PASS)" or "No Sound (FAIL)" below.',
    });
  };

  // 3. Real Voice Recognition Test
  const runVoiceRecognitionTest = async () => {
    const SpeechRec =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;
    if (!SpeechRec) {
      setSttStep({
        status: 'FAIL',
        detail: 'Web SpeechRecognition API is not supported in this browser. Use Microsoft Edge or Google Chrome on Windows 11.',
      });
      return;
    }
    try {
      sttRecRef.current?.abort?.();
    } catch {}
    setSttPreview('');
    setSttRunning(true);
    setSttStep({ status: 'NOT TESTED', detail: 'Listening — speak a short phrase like "Hello Sheikh AI"...' });

    const rec = new SpeechRec();
    sttRecRef.current = rec;
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let finalCount = 0;
    let finalTranscript = '';

    rec.onresult = (ev: any) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const text = String(res[0]?.transcript || '').trim();
        if (res.isFinal) {
          finalCount += 1;
          finalTranscript = finalTranscript ? `${finalTranscript} ${text}` : text;
        } else {
          interim += (interim ? ' ' : '') + text;
        }
      }
      setSttPreview(finalTranscript || interim);
    };

    rec.onerror = (ev: any) => {
      setSttRunning(false);
      setSttStep({
        status: 'FAIL',
        detail: `SpeechRecognition error: ${ev?.error || 'unknown error'}.`,
      });
    };

    rec.onend = () => {
      setSttRunning(false);
      if (finalTranscript.trim()) {
        setSttStep({
          status: 'PASS',
          detail: `Captured once (${finalCount} final segment): "${finalTranscript.trim()}"`,
        });
      } else {
        setSttStep((prev) =>
          prev.status === 'FAIL'
            ? prev
            : { status: 'FAIL', detail: 'Recognition ended with no spoken transcript detected.' }
        );
      }
    };

    try {
      rec.start();
    } catch (err: any) {
      setSttRunning(false);
      setSttStep({ status: 'FAIL', detail: err?.message || 'Could not start SpeechRecognition.' });
    }
  };

  // 4. Real Spoken Response Test
  const runSpokenResponseTest = async () => {
    setTtsRunning(true);
    setTtsAwaitingConfirm(false);
    setTtsStep({ status: 'NOT TESTED', detail: 'Generating and playing spoken test response...' });
    audioService.unlock();
    const res = await audioService.speakWithGeminiTTS({
      text: 'Voice output calibration confirmed, Sir. Ready for command.',
      language: 'en',
    });
    setTtsRunning(false);
    if (res.provider === 'none') {
      setTtsStep({
        status: 'FAIL',
        detail: res.error || audioService.getDiagnostic().message || 'Audio playback failed or was blocked by the browser.',
      });
      return;
    }
    setTtsAwaitingConfirm(true);
    setTtsStep({
      status: 'NOT TESTED',
      detail: `Played via ${res.provider === 'gemini_tts' ? 'Gemini Neural TTS' : 'Browser Web Speech fallback'}. Confirm audibility below.`,
    });
  };

  // 5. Interrupt-and-Resume Test
  const startInterruptTest = async () => {
    setInterruptPhase('speaking');
    setInterruptStep({
      status: 'NOT TESTED',
      detail: 'Speaking test phrase — click "Interrupt Speech Now" while audio is playing!',
    });
    audioService.unlock();
    // Run asynchronously so user can click Interrupt mid-playback
    audioService
      .speakWithGeminiTTS({
        text: 'Initiating real-time speech interruption verification across your active audio hardware. Click the interrupt button now to confirm immediate cancellation and microphone listening resumption.',
        language: 'en',
      })
      .then((res) => {
        setInterruptPhase((curr) => {
          if (curr === 'speaking' && res.provider === 'none') {
            setInterruptStep({
              status: 'FAIL',
              detail: res.error || 'Could not play speech phrase to test interruption.',
            });
            return 'idle';
          }
          return curr;
        });
      });
  };

  const triggerInterruptAndResume = async () => {
    const tStop = performance.now();
    audioService.stopSpeaking();
    const stopMs = Math.max(1, Math.round(performance.now() - tStop));
    setInterruptPhase('resuming');
    const ok = await browserVoiceInput.start({ lang: 'en-US', mode: 'manual', continuous: false });
    if (!ok) {
      setInterruptPhase('idle');
      setInterruptStep({
        status: 'FAIL',
        detail: `Speech halted in ${stopMs}ms, but microphone failed to resume listening (${browserVoiceInput.getSnapshot().errorMessage || 'mic error'}).`,
      });
      return;
    }
    const resumedStatus = browserVoiceInput.getSnapshot().status;
    window.setTimeout(() => {
      browserVoiceInput.stop(false);
    }, 900);
    setInterruptPhase('idle');
    setInterruptStep({
      status: 'PASS',
      detail: `Speech cancelled in ${stopMs}ms; microphone resumed cleanly (${resumedStatus}).`,
    });
  };

  const resetAllHardwareTests = () => {
    stopMicHardwareProbe();
    audioService.stopSpeaking();
    browserVoiceInput.stop(false);
    setSpeakerAwaitingConfirm(false);
    setTtsAwaitingConfirm(false);
    setInterruptPhase('idle');
    setSttPreview('');
    setMicStep({ status: 'NOT TESTED', detail: 'Click Test Mic to request permission and measure live microphone input signal.' });
    setSpeakerStep({ status: 'NOT TESTED', detail: 'Click Play Test Tone and confirm whether audio is audible through your laptop speakers.' });
    setSttStep({ status: 'NOT TESTED', detail: 'Click Capture Speech and speak "Hello Sheikh AI" to verify live transcript capture.' });
    setTtsStep({ status: 'NOT TESTED', detail: 'Click Speak Test Reply and confirm whether the spoken Gemini/Web Speech answer plays aloud.' });
    setInterruptStep({ status: 'NOT TESTED', detail: 'Starts a 2-sentence reply, interrupts mid-speech, and checks microphone resumption.' });
  };

  const m = diag.metrics;
  const ttsCooldownRemSec =
    m.ttsCooldownUntil && m.ttsCooldownUntil > nowMs
      ? Math.ceil((m.ttsCooldownUntil - nowMs) / 1000)
      : 0;
  const serverCooldowns = (reliability?.activeCooldowns || []).filter((c) => c.remainingMs > 0);
  const quotaCoolingDown = ttsCooldownRemSec > 0 || serverCooldowns.length > 0;
  const total429 = (reliability?.recent429Count ?? 0) + m.client429Count;
  const total503 = (reliability?.recent503Count ?? 0) + m.client503Count;
  const fallbackLabel =
    m.fallbackActive ||
    (ttsCooldownRemSec > 0 ? 'Web Speech TTS Fallback' : m.ttsProvider === 'web_speech' ? 'Web Speech TTS' : 'Primary Active');

  const hardwareSteps: HardwareStepStatus[] = [
    micStep.status,
    speakerStep.status,
    sttStep.status,
    ttsStep.status,
    interruptStep.status,
  ];
  const passedHw = hardwareSteps.filter((s) => s === 'PASS').length;
  const failedHw = hardwareSteps.filter((s) => s === 'FAIL').length;

  return (
    <div className="space-y-5">
      {/* A. Performance & Latency Diagnostics */}
      <div className="titanium-panel p-5 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-300">
              <Gauge size={17} />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Performance & Latency Diagnostics (Measured Runtime Telemetry)
              </h3>
              <p className="text-xs text-slate-400">
                Actual measured timings across command initialization, context prep, Gemini TTFT, TTS synthesis, and cooldown state.
              </p>
            </div>
          </div>
          {onRefreshServerMetrics && (
            <button
              type="button"
              onClick={onRefreshServerMetrics}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-xs font-mono text-slate-200 transition-colors"
            >
              <RefreshCw size={12} />
              <span>Refresh Counters</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-[10px] font-mono uppercase text-slate-400 flex items-center gap-1">
              <Cpu size={11} className="text-cyan-400" />
              <span>Gemini Model</span>
            </div>
            <div className="text-cyan-300 font-mono font-semibold mt-1 truncate" title={m.modelUsed || ''}>
              {m.modelUsed || '—'}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">{m.mode || 'Awaiting command'}</div>
          </div>

          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-[10px] font-mono uppercase text-slate-400 flex items-center gap-1">
              <Clock size={11} className="text-emerald-400" />
              <span>Time to First Token</span>
            </div>
            <div className="text-emerald-300 font-mono font-bold tabular-nums mt-1">{fmtMs(m.ttftMs)}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Init {fmtMs(m.requestInitMs)} · Render {fmtMs(m.renderMs)}</div>
          </div>

          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-[10px] font-mono uppercase text-slate-400 flex items-center gap-1">
              <Activity size={11} className="text-sky-400" />
              <span>Total Response</span>
            </div>
            <div className="text-slate-100 font-mono font-bold tabular-nums mt-1">{fmtMs(m.totalResponseMs)}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Context Prep: {fmtMs(m.contextPrepMs)}</div>
          </div>

          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-[10px] font-mono uppercase text-slate-400 flex items-center gap-1">
              <Volume2 size={11} className="text-violet-400" />
              <span>TTS Gen / First Audible</span>
            </div>
            <div className="text-violet-200 font-mono font-bold tabular-nums mt-1">
              {fmtMs(m.ttsGenMs)} / {fmtMs(m.firstAudibleMs)}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              Provider: {m.ttsProvider || '—'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-[10px] font-mono uppercase text-slate-400 flex items-center gap-1">
              <ShieldAlert size={11} className={quotaCoolingDown ? 'text-amber-400' : 'text-emerald-400'} />
              <span>Quota & Reliability</span>
            </div>
            <div
              className={`font-mono font-semibold mt-1 truncate ${
                quotaCoolingDown ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {quotaCoolingDown
                ? `Cooldown (${ttsCooldownRemSec || Math.ceil((serverCooldowns[0]?.remainingMs || 0) / 1000)}s)`
                : 'Clear'}
            </div>
            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
              429: {total429} · 503: {total503} · {fallbackLabel}
            </div>
          </div>
        </div>

        {m.commandText && (
          <div className="text-[11px] font-mono text-slate-400 px-3 py-2 rounded-lg bg-[#060b16] border border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
            <span className="truncate">Last measured command: &ldquo;{m.commandText}&rdquo;</span>
            {m.updatedAt && <span>{new Date(m.updatedAt).toLocaleTimeString()}</span>}
          </div>
        )}

        {reliability?.recentFailures && reliability.recentFailures.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-mono uppercase text-amber-300">
              Recent Gemini Transient Failures (429 / 503 Ring Buffer)
            </div>
            <div className="space-y-1 max-h-36 overflow-y-auto text-[11px] font-mono">
              {reliability.recentFailures.slice(0, 6).map((f) => (
                <div
                  key={f.id}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-950/25 border border-rose-500/25 flex items-center justify-between gap-2 text-rose-200"
                >
                  <span className="truncate">
                    HTTP {f.status} · {f.model} — {f.message}
                  </span>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {new Date(f.ts).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* B. Real Windows 11 Hardware Acceptance Test */}
      {!compactLatencyOnly && (
        <div className="titanium-panel p-5 rounded-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Windows 11 Real Hardware Acceptance Test
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Interactive physical microphone, speaker, STT, TTS, and interrupt-resume checks. Never simulated; statuses remain NOT TESTED until verified on live hardware.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-900 text-[11px] font-mono text-slate-200">
                PASS {passedHw}/5 · FAIL {failedHw}
              </span>
              <button
                type="button"
                onClick={resetAllHardwareTests}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-xs font-mono text-slate-300"
              >
                <RotateCcw size={12} />
                <span>Reset Checklist</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {/* Step 1: Microphone Permission & Live Input Level */}
            <div className="p-4 rounded-xl bg-[#060b16] border border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Mic size={15} className="text-cyan-300" />
                  <span className="text-xs font-semibold text-slate-100">
                    1. Microphone Permission &amp; Live Input Level
                  </span>
                  <span className={`px-2 py-0.5 rounded border text-[10px] font-mono ${STEP_BADGE[micStep.status]}`}>
                    {micStep.status}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={micTesting ? stopMicHardwareProbe : runMicInputTest}
                  className="px-3 py-1.5 rounded-lg bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-500/40 text-xs font-mono text-cyan-200"
                >
                  {micTesting ? 'Stop Probe' : 'Test Mic Input'}
                </button>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-75"
                  style={{ width: `${micLevelPct}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
                <span>{micStep.detail}</span>
                {micTrackName && <span className="font-mono text-cyan-300">{micTrackName}</span>}
              </div>
            </div>

            {/* Step 2: Speaker Playback Test */}
            <div className="p-4 rounded-xl bg-[#060b16] border border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Volume2 size={15} className="text-cyan-300" />
                  <span className="text-xs font-semibold text-slate-100">
                    2. Speaker Playback Test
                  </span>
                  <span className={`px-2 py-0.5 rounded border text-[10px] font-mono ${STEP_BADGE[speakerStep.status]}`}>
                    {speakerStep.status}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={runSpeakerTest}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-500/40 text-xs font-mono text-cyan-200"
                  >
                    <Play size={12} />
                    <span>Play Test Tone</span>
                  </button>
                  {speakerAwaitingConfirm && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setSpeakerAwaitingConfirm(false);
                          setSpeakerStep({ status: 'PASS', detail: 'User confirmed audible speaker chime output.' });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-xs font-mono text-emerald-300"
                      >
                        <CheckCircle2 size={12} />
                        <span>Heard Chime (PASS)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSpeakerAwaitingConfirm(false);
                          setSpeakerStep({ status: 'FAIL', detail: 'User reported no audible sound from speakers.' });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs font-mono text-rose-300"
                      >
                        <XCircle size={12} />
                        <span>No Sound (FAIL)</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="text-[11px] text-slate-400">{speakerStep.detail}</div>
            </div>

            {/* Step 3: Voice Recognition Test */}
            <div className="p-4 rounded-xl bg-[#060b16] border border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Mic size={15} className="text-emerald-300" />
                  <span className="text-xs font-semibold text-slate-100">
                    3. Voice Recognition Test (Single Transcript Capture)
                  </span>
                  <span className={`px-2 py-0.5 rounded border text-[10px] font-mono ${STEP_BADGE[sttStep.status]}`}>
                    {sttStep.status}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={runVoiceRecognitionTest}
                  disabled={sttRunning}
                  className="px-3 py-1.5 rounded-lg bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-500/40 text-xs font-mono text-cyan-200 disabled:opacity-50"
                >
                  {sttRunning ? 'Listening...' : 'Capture Speech'}
                </button>
              </div>
              {sttPreview && (
                <div className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-cyan-200">
                  Live Transcript: &ldquo;{sttPreview}&rdquo;
                </div>
              )}
              <div className="text-[11px] text-slate-400">{sttStep.detail}</div>
            </div>

            {/* Step 4: Spoken Response Test */}
            <div className="p-4 rounded-xl bg-[#060b16] border border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Volume2 size={15} className="text-violet-300" />
                  <span className="text-xs font-semibold text-slate-100">
                    4. Spoken Response Test (Gemini TTS / Fallback)
                  </span>
                  <span className={`px-2 py-0.5 rounded border text-[10px] font-mono ${STEP_BADGE[ttsStep.status]}`}>
                    {ttsStep.status}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={runSpokenResponseTest}
                    disabled={ttsRunning}
                    className="px-3 py-1.5 rounded-lg bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-500/40 text-xs font-mono text-cyan-200 disabled:opacity-50"
                  >
                    {ttsRunning ? 'Speaking...' : 'Speak Test Reply'}
                  </button>
                  {ttsAwaitingConfirm && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setTtsAwaitingConfirm(false);
                          setTtsStep({
                            status: 'PASS',
                            detail: `Confirmed audible response (${m.ttsProvider || 'tts'}, gen ${fmtMs(m.ttsGenMs)}, audible ${fmtMs(m.firstAudibleMs)}).`,
                          });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-xs font-mono text-emerald-300"
                      >
                        <CheckCircle2 size={12} />
                        <span>Heard Reply (PASS)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTtsAwaitingConfirm(false);
                          setTtsStep({ status: 'FAIL', detail: 'Spoken reply was not audible on hardware.' });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs font-mono text-rose-300"
                      >
                        <XCircle size={12} />
                        <span>Silent (FAIL)</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="text-[11px] text-slate-400">{ttsStep.detail}</div>
            </div>

            {/* Step 5: Interrupt-and-Resume Test */}
            <div className="p-4 rounded-xl bg-[#060b16] border border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle size={15} className="text-amber-300" />
                  <span className="text-xs font-semibold text-slate-100">
                    5. Interrupt-and-Resume Test
                  </span>
                  <span className={`px-2 py-0.5 rounded border text-[10px] font-mono ${STEP_BADGE[interruptStep.status]}`}>
                    {interruptStep.status}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {interruptPhase === 'speaking' ? (
                    <button
                      type="button"
                      onClick={triggerInterruptAndResume}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-xs font-mono text-amber-200 animate-pulse"
                    >
                      <Square size={11} />
                      <span>Interrupt Speech Now</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={startInterruptTest}
                      disabled={interruptPhase === 'resuming'}
                      className="px-3 py-1.5 rounded-lg bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-500/40 text-xs font-mono text-cyan-200 disabled:opacity-50"
                    >
                      {interruptPhase === 'resuming' ? 'Checking Mic...' : 'Start Interrupt Test'}
                    </button>
                  )}
                </div>
              </div>
              <div className="text-[11px] text-slate-400">{interruptStep.detail}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

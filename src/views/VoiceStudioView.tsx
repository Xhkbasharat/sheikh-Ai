import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  PhoneOff,
  Pause,
  Play,
  Volume2,
  VolumeX,
  Hand,
  RefreshCw,
  Send,
  Languages,
  Sparkles,
  AlertTriangle,
  ShieldCheck,
  Radio,
  Activity,
  MessageSquare,
  Sliders,
  Info,
  Trash2,
} from 'lucide-react';
import {
  AIExpressionMood,
  AIOrbState,
  LiveVoiceName,
  UserConfig,
  VoiceLanguageCode,
  VoiceSpeakingStyle,
} from '../types/database';
import { LiveAudioState, liveAudioService } from '../services/liveAudio';
import { WakeWordState } from '../services/wakeWord';
import { AIOrb } from '../components/AIOrb';
import { audioService } from '../services/audio';
import { getMoodMeta } from '../config/themes';
import { AudioTranscriberPanel } from '../components/AudioTranscriberPanel';

interface VoiceStudioViewProps {
  userConfig: UserConfig;
  aiMood?: AIExpressionMood;
  onUpdateConfig: (updates: Partial<UserConfig>) => void;
  liveState: LiveAudioState;
  wakeState: WakeWordState;
  orbState: AIOrbState;
  onStartLiveVoice: (overrideConfig?: Partial<UserConfig>) => Promise<void>;
  onEndLiveVoice: () => Promise<void>;
  onToggleWakeWord: (enabled: boolean, phrase?: string) => void;
  onTextFallback: (text: string) => Promise<string>;
}

const VOICE_OPTIONS: Array<{ id: LiveVoiceName; label: string; character: string }> = [
  { id: 'Charon', label: 'Charon (Default)', character: 'Calm, composed executive baritone' },
  { id: 'Fenrir', label: 'Fenrir', character: 'Deep, authoritative tactical tone' },
  { id: 'Zephyr', label: 'Zephyr', character: 'Clear, balanced natural presence' },
  { id: 'Puck', label: 'Puck', character: 'Crisp, agile conversational cadence' },
  { id: 'Kore', label: 'Kore', character: 'Warm, articulate executive clarity' },
];

const LANGUAGE_OPTIONS: Array<{
  code: VoiceLanguageCode;
  name: string;
  nativeLabel: string;
  supportLevel: string;
}> = [
  { code: 'en', name: 'English', nativeLabel: 'English', supportLevel: 'Full Native Support' },
  { code: 'hi', name: 'Hindi', nativeLabel: 'हिन्दी', supportLevel: 'Full Conversational Support' },
  { code: 'ur', name: 'Urdu', nativeLabel: 'اردو', supportLevel: 'Conversational (Script/Accent Variance)' },
  { code: 'ks', name: 'Kashmiri', nativeLabel: 'कॉशुर / کٲشُر', supportLevel: 'Experimental / Limited' },
];

export const VoiceStudioView: React.FC<VoiceStudioViewProps> = ({
  userConfig,
  aiMood = 'confident',
  onUpdateConfig,
  liveState,
  wakeState,
  orbState,
  onStartLiveVoice,
  onEndLiveVoice,
  onToggleWakeWord,
  onTextFallback,
}) => {
  const [textInput, setTextInput] = useState('');
  const [isFallbackSending, setIsFallbackSending] = useState(false);
  const [fallbackMessages, setFallbackMessages] = useState<
    Array<{ id: string; role: 'user' | 'assistant'; text: string; timestamp: string }>
  >([]);
  const [ttlDisplay, setTtlDisplay] = useState<string>('--:--');
  const [liveServerStatus, setLiveServerStatus] = useState<{ liveReady: boolean; model: string } | null>(null);

  const spectrumCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const isSessionActive =
    liveState.status !== 'disconnected' && liveState.status !== 'error';
  const isSpeaking = liveState.status === 'speaking' || liveState.outputLevel > 0.02;
  const activeAudioLevel =
    liveState.status === 'speaking' ? liveState.outputLevel : liveState.inputLevel;

  // Fetch /api/live/health on mount
  useEffect(() => {
    fetch('/api/live/health')
      .then((r) => r.json())
      .then((d) => setLiveServerStatus({ liveReady: Boolean(d.liveReady), model: d.model || 'gemini-3.8-live' }))
      .catch(() => setLiveServerStatus({ liveReady: false, model: 'gemini-3.8-live' }));
  }, []);

  // Session expiration countdown display
  useEffect(() => {
    const updateTtl = () => {
      if (!liveState.sessionExpiresAt || !isSessionActive) {
        setTtlDisplay('--:--');
        return;
      }
      const remainingSec = Math.max(0, Math.floor((liveState.sessionExpiresAt - Date.now()) / 1000));
      const mins = Math.floor(remainingSec / 60);
      const secs = remainingSec % 60;
      setTtlDisplay(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
    };
    updateTtl();
    const timer = setInterval(updateTtl, 1000);
    return () => clearInterval(timer);
  }, [liveState.sessionExpiresAt, isSessionActive]);

  // Auto-scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [
    liveState.transcript.length,
    liveState.liveInputDraft,
    liveState.liveOutputDraft,
    fallbackMessages.length,
  ]);

  // Real-time Audio Frequency Visualizer (strictly driven by real mic or 24kHz AnalyserNode data)
  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    const centerY = height / 2;
    const bins = liveState.frequencyData;
    const activeVoiceIO =
      (liveState.status === 'listening' && !liveState.isMuted) ||
      liveState.status === 'speaking';

    if (!activeVoiceIO || !bins || bins.length === 0) {
      // Flat quiet baseline when idle/muted/paused/disconnected (no fake waves)
      ctx.strokeStyle =
        liveState.status === 'disconnected' || liveState.status === 'error'
          ? 'rgba(245, 158, 11, 0.25)'
          : 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, centerY);
      ctx.lineTo(width, centerY);
      ctx.stroke();
      return;
    }

    const barCount = Math.min(48, bins.length);
    const barSlot = width / barCount;
    const barWidth = Math.max(3, barSlot * 0.56);

    for (let i = 0; i < barCount; i++) {
      const val = (bins[i] || 0) / 255;
      const barH = Math.max(4, val * (height * 0.82));
      const x = i * barSlot + (barSlot - barWidth) / 2;
      const y = centerY - barH / 2;

      ctx.fillStyle =
        liveState.status === 'speaking'
          ? `rgba(45, 212, 191, ${0.35 + val * 0.65})`
          : `rgba(0, 229, 255, ${0.35 + val * 0.65})`;
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, 3);
      ctx.fill();
    }
  }, [liveState.frequencyData, liveState.status, liveState.isMuted, liveState.inputLevel, liveState.outputLevel]);

  const handleVoiceChange = async (voiceName: LiveVoiceName) => {
    onUpdateConfig({ liveVoiceName: voiceName });
    if (isSessionActive) {
      await onStartLiveVoice({ liveVoiceName: voiceName });
    }
  };

  const handleLanguageChange = async (voiceLanguage: VoiceLanguageCode) => {
    onUpdateConfig({ voiceLanguage });
    if (isSessionActive) {
      await onStartLiveVoice({ voiceLanguage });
    }
  };

  const handleVolumeChange = (vol: number) => {
    onUpdateConfig({ voiceOutputVolume: vol });
    liveAudioService.setOutputVolume(vol);
  };

  const handleRateChange = (rate: number) => {
    onUpdateConfig({ voiceRate: rate });
    liveAudioService.setPlaybackRate(rate);
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) return;
    setTextInput('');

    // If Live WebSocket session is open, send directly into active Gemini Live session
    if (isSessionActive && !liveState.isPaused) {
      const sent = liveAudioService.sendTextInSession(trimmed);
      if (sent) {
        audioService.playClick();
        return;
      }
    }

    // Fallback to standard Gemini Streaming Text Engine when voice/mic is unavailable or disconnected
    const userEntry = {
      id: `fb_u_${Date.now()}`,
      role: 'user' as const,
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    };
    setFallbackMessages((prev) => [...prev, userEntry]);
    setIsFallbackSending(true);
    try {
      const reply = await onTextFallback(trimmed);
      setFallbackMessages((prev) => [
        ...prev,
        {
          id: `fb_a_${Date.now()}`,
          role: 'assistant',
          text: reply,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        },
      ]);
    } catch (err: any) {
      setFallbackMessages((prev) => [
        ...prev,
        {
          id: `fb_e_${Date.now()}`,
          role: 'assistant',
          text: `Unable to reach text fallback engine: ${err?.message || 'Unknown error'}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        },
      ]);
    } finally {
      setIsFallbackSending(false);
    }
  };

  const statusBadge = () => {
    switch (liveState.status) {
      case 'connecting':
        return { label: 'CONNECTING...', cls: 'border-sky-500/40 bg-sky-950/50 text-sky-300' };
      case 'reconnecting':
        return { label: `RECONNECTING (${liveState.reconnectAttempt}/3)`, cls: 'border-amber-500/40 bg-amber-950/50 text-amber-300' };
      case 'listening':
        return { label: 'LIVE · LISTENING', cls: 'border-cyan-400/50 bg-cyan-950/60 text-cyan-300' };
      case 'thinking':
        return { label: 'LIVE · THINKING', cls: 'border-sky-400/50 bg-sky-950/60 text-sky-300' };
      case 'speaking':
        return { label: 'LIVE · SPEAKING', cls: 'border-teal-400/50 bg-teal-950/60 text-teal-300' };
      case 'paused':
        return { label: 'PAUSED (MIC RELEASED)', cls: 'border-amber-500/40 bg-amber-950/40 text-amber-300' };
      case 'connected':
        return { label: 'CONNECTED (MIC MUTED)', cls: 'border-slate-600 bg-slate-900 text-slate-300' };
      case 'error':
        return { label: 'CONNECTION ERROR', cls: 'border-rose-500/50 bg-rose-950/50 text-rose-300' };
      case 'disconnected':
      default:
        return { label: 'DISCONNECTED', cls: 'border-slate-700 bg-slate-900/70 text-slate-400' };
    }
  };

  const badge = statusBadge();
  const combinedTranscript = [
    ...liveState.transcript.map((t) => ({ ...t, source: 'live' as const })),
    ...fallbackMessages.map((f) => ({ ...f, source: 'fallback' as const, interrupted: false })),
  ];

  const handleCentralMicAction = async () => {
    audioService.playClick();
    if (!isSessionActive) {
      await onStartLiveVoice();
    } else if (liveState.isPaused) {
      await liveAudioService.resumeSession();
    } else {
      liveAudioService.toggleMute();
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* 1. Top Session & Security Telemetry Bar */}
      <div className="p-5 md:p-6 rounded-2xl titanium-panel flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <span className="p-2.5 rounded-xl bg-cyan-950/70 border border-cyan-500/30 text-cyan-300 shrink-0">
            <Radio size={20} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg md:text-xl font-bold text-slate-100">Gemini Live Voice Studio</h2>
              <span className={`text-[11px] font-mono px-2.5 py-0.5 rounded-md border ${badge.cls}`}>
                {badge.label}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Real-time two-way native audio via <span className="font-mono text-cyan-300">{liveServerStatus?.model || 'gemini-3.8-live'}</span> · Ephemeral server-authenticated session
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
          <div className="px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-800 text-slate-300 flex items-center gap-2">
            <ShieldCheck size={14} className="text-emerald-400" />
            <span>TTL {ttlDisplay}</span>
          </div>
          <div className="px-3 py-2 rounded-lg bg-slate-900/80 border border-slate-800 text-slate-300">
            MIC: <span className={liveState.micPermission === 'denied' ? 'text-rose-400' : 'text-cyan-300'}>{liveState.micPermission.toUpperCase()}</span>
          </div>
          {(liveState.status === 'error' || isSessionActive) && (
            <button
              onClick={() => onStartLiveVoice()}
              className="min-h-[44px] px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw size={14} />
              <span>Reconnect</span>
            </button>
          )}
        </div>
      </div>

      {/* Error / Permission / Availability Notice */}
      {(liveState.error || liveServerStatus?.liveReady === false) && (
        <div className="p-4 rounded-xl border border-rose-500/40 bg-rose-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-rose-200">
            <AlertTriangle size={16} className="text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">
                {liveState.error || 'Gemini Live API is unavailable because GEMINI_API_KEY is not configured on the server.'}
              </div>
              <div className="text-rose-300/80 mt-0.5">
                You can continue conversing using the Text Input below (Text Fallback mode) or retry voice connection.
              </div>
            </div>
          </div>
          {liveState.errorRetryable && (
            <button
              onClick={() => onStartLiveVoice()}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-mono text-rose-100 shrink-0"
            >
              Retry Voice Link
            </button>
          )}
        </div>
      )}

      {/* 2. Hero Voice Core: Animated AI Orb + Central Mic + Live Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 titanium-panel p-5 md:p-6 rounded-2xl flex flex-col items-center justify-between space-y-5 relative overflow-hidden">
          <div className="absolute inset-0 tech-grid opacity-20 pointer-events-none" />

          {/* Live AI Orb connected to real voice states */}
          <div className="relative z-10 flex flex-col items-center pt-2">
            <AIOrb
              state={orbState}
              mood={aiMood}
              audioLevel={activeAudioLevel}
              frequencyData={liveState.frequencyData}
              size={220}
              onOrbClick={handleCentralMicAction}
              showStatusLabel
            />
          </div>

          {/* Large Central Microphone Button */}
          <div className="relative z-10 flex flex-col items-center gap-3 w-full">
            <button
              onClick={handleCentralMicAction}
              disabled={liveState.status === 'connecting' || liveState.status === 'reconnecting'}
              className={`min-h-[56px] w-full sm:w-auto min-w-[260px] px-7 py-3.5 rounded-2xl font-semibold text-sm flex items-center justify-center gap-3 transition-all cursor-pointer disabled:opacity-60 ${
                !isSessionActive
                  ? 'bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 text-slate-950 shadow-[0_0_28px_rgba(0,229,255,0.35)]'
                  : liveState.isPaused
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  : liveState.isMuted
                  ? 'bg-slate-800 hover:bg-slate-700 border border-amber-400/50 text-amber-300'
                  : 'bg-cyan-500/20 hover:bg-cyan-500/30 border-2 border-cyan-400 text-cyan-200 shadow-[0_0_24px_rgba(0,229,255,0.28)]'
              }`}
            >
              {liveState.status === 'connecting' || liveState.status === 'reconnecting' ? (
                <>
                  <RefreshCw size={20} className="animate-spin" />
                  <span>{liveState.status === 'connecting' ? 'Establishing Live Link...' : 'Reconnecting...'}</span>
                </>
              ) : !isSessionActive ? (
                <>
                  <Mic size={20} />
                  <span>Start Voice Conversation</span>
                </>
              ) : liveState.isPaused ? (
                <>
                  <Play size={20} />
                  <span>Resume Voice Conversation</span>
                </>
              ) : liveState.isMuted ? (
                <>
                  <MicOff size={20} />
                  <span>Microphone Muted · Tap to Unmute</span>
                </>
              ) : (
                <>
                  <Mic size={20} className="text-cyan-300" />
                  <span>Microphone Live · Tap to Mute</span>
                </>
              )}
            </button>

            {/* Primary Voice Session Controls Row */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 w-full pt-1">
              <button
                onClick={() => {
                  audioService.playClick();
                  liveAudioService.toggleMute();
                }}
                disabled={!isSessionActive || liveState.isPaused}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-cyan-500/40 disabled:opacity-40 text-xs font-medium text-slate-200 flex items-center gap-2 transition-colors"
              >
                {liveState.isMuted ? <Mic size={15} className="text-emerald-400" /> : <MicOff size={15} className="text-amber-400" />}
                <span>{liveState.isMuted ? 'Unmute Mic' : 'Mute Mic'}</span>
              </button>

              <button
                onClick={() => {
                  audioService.playClick();
                  liveAudioService.interruptSpeech();
                }}
                disabled={!isSpeaking}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-cyan-500/40 disabled:opacity-40 text-xs font-medium text-slate-200 flex items-center gap-2 transition-colors"
              >
                <Hand size={15} className="text-cyan-400" />
                <span>Interrupt Speech</span>
              </button>

              <button
                onClick={() => {
                  audioService.playClick();
                  if (liveState.isPaused) liveAudioService.resumeSession();
                  else liveAudioService.pauseSession();
                }}
                disabled={!isSessionActive}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-cyan-500/40 disabled:opacity-40 text-xs font-medium text-slate-200 flex items-center gap-2 transition-colors"
              >
                {liveState.isPaused ? <Play size={15} className="text-emerald-400" /> : <Pause size={15} className="text-amber-300" />}
                <span>{liveState.isPaused ? 'Resume' : 'Pause'}</span>
              </button>

              <button
                onClick={() => {
                  audioService.playDeactivate();
                  onEndLiveVoice();
                }}
                disabled={!isSessionActive}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-950/50 border border-rose-500/40 hover:bg-rose-900/60 disabled:opacity-40 text-xs font-medium text-rose-200 flex items-center gap-2 transition-colors"
              >
                <PhoneOff size={15} />
                <span>End Conversation</span>
              </button>
            </div>
          </div>

          {/* Live Acoustic Waveform Spectrum + Playback Sliders */}
          <div className="relative z-10 w-full space-y-4 pt-2 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span className="flex items-center gap-1.5">
                <Activity size={13} className="text-cyan-400" />
                LIVE AUDIO SPECTRUM ({liveState.status === 'speaking' ? '24kHz OUTPUT' : '16kHz INPUT'})
              </span>
              <span className="text-cyan-300 tabular-nums">
                LEVEL {Math.round(activeAudioLevel * 100)}%
              </span>
            </div>

            <div className="h-24 w-full bg-[#06080E] rounded-xl border border-slate-800/90 overflow-hidden flex items-center justify-center">
              <canvas
                ref={spectrumCanvasRef}
                width={720}
                height={96}
                className="w-full h-full"
              />
            </div>

            {/* Playback Volume & Speed Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 flex items-center gap-1.5">
                    {userConfig.voiceOutputVolume === 0 ? <VolumeX size={14} className="text-slate-400" /> : <Volume2 size={14} className="text-cyan-400" />}
                    Playback Volume
                  </span>
                  <span className="font-mono text-cyan-400 tabular-nums">
                    {Math.round((userConfig.voiceOutputVolume ?? 0.9) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={userConfig.voiceOutputVolume ?? 0.9}
                  onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                  className="w-full accent-cyan-400 bg-slate-800 h-2 rounded-lg cursor-pointer"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 flex items-center gap-1.5">
                    <Sliders size={14} className="text-cyan-400" />
                    Speaking Speed
                  </span>
                  <span className="font-mono text-cyan-400 tabular-nums">
                    {(userConfig.voiceRate ?? 1.0).toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min="0.75"
                  max="1.4"
                  step="0.05"
                  value={userConfig.voiceRate ?? 1.0}
                  onChange={(e) => handleRateChange(parseFloat(e.target.value))}
                  className="w-full accent-cyan-400 bg-slate-800 h-2 rounded-lg cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        {/* 3. Right Column: Live Transcript + Text/Voice Switching */}
        <div className="xl:col-span-5 titanium-panel p-5 md:p-6 rounded-2xl flex flex-col min-h-[420px] max-h-[580px] xl:h-[580px]">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <MessageSquare size={16} className="text-cyan-400" />
              <div>
                <h3 className="text-sm font-semibold text-slate-200">Live Voice Transcript</h3>
                <p className="text-[11px] text-slate-400">
                  {isSessionActive ? 'Real-time voice + text switching active' : 'Text fallback ready when offline'}
                </p>
              </div>
            </div>

            {combinedTranscript.length > 0 && (
              <button
                onClick={() => {
                  liveAudioService.clearTranscript();
                  setFallbackMessages([]);
                }}
                className="p-2 text-slate-400 hover:text-rose-300 rounded-lg hover:bg-slate-800/70 transition-colors"
                title="Clear transcript view"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>

          {/* Transcript Feed */}
          <div className="flex-1 overflow-y-auto py-4 space-y-3 pr-1">
            {combinedTranscript.length === 0 && !liveState.liveInputDraft && !liveState.liveOutputDraft ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 text-slate-400 space-y-2">
                <Sparkles size={22} className="text-cyan-400/70" />
                <div className="text-xs font-medium text-slate-300">
                  No voice transcript yet
                </div>
                <p className="text-[11px] leading-relaxed max-w-xs">
                  Click <span className="text-cyan-300 font-medium">Start Voice Conversation</span> for real-time two-way audio, or type below to communicate immediately.
                </p>
              </div>
            ) : (
              <>
                {combinedTranscript.map((item) => (
                  <div
                    key={item.id}
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      item.role === 'user'
                        ? 'bg-cyan-950/30 border-cyan-500/30 ml-6'
                        : 'bg-slate-900/80 border-slate-800 mr-6'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                      <span className={item.role === 'user' ? 'text-cyan-300' : 'text-teal-300'}>
                        {item.role === 'user' ? userConfig.name.toUpperCase() : 'SHEIKH AI'}
                        {item.source === 'fallback' ? ' · TEXT' : ' · LIVE'}
                      </span>
                      <span className="flex items-center gap-1.5">
                        {item.interrupted && (
                          <span className="text-amber-400">[INTERRUPTED]</span>
                        )}
                        <span>{item.timestamp}</span>
                      </span>
                    </div>
                    <p className="text-slate-100 leading-relaxed whitespace-pre-wrap">{item.text}</p>
                  </div>
                ))}

                {liveState.liveInputDraft && (
                  <div className="p-3 rounded-xl border border-dashed border-cyan-500/40 bg-cyan-950/20 ml-6 text-xs space-y-1">
                    <div className="text-[10px] font-mono text-cyan-400">TRANSCRIBING YOUR VOICE...</div>
                    <p className="text-slate-200 italic">{liveState.liveInputDraft}</p>
                  </div>
                )}

                {liveState.liveOutputDraft && (
                  <div className="p-3 rounded-xl border border-dashed border-teal-500/40 bg-slate-900/60 mr-6 text-xs space-y-1">
                    <div className="text-[10px] font-mono text-teal-300">SHEIKH AI SPEAKING...</div>
                    <p className="text-slate-200">{liveState.liveOutputDraft}</p>
                  </div>
                )}
              </>
            )}
            <div ref={transcriptEndRef} />
          </div>

          {/* Seamless Text & Voice Switching / Fallback Input */}
          <form onSubmit={handleTextSubmit} className="pt-3 border-t border-slate-800 space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                disabled={isFallbackSending}
                placeholder={
                  isSessionActive && !liveState.isPaused
                    ? 'Type to inject text into live voice session...'
                    : 'Type message (Text Fallback Mode)...'
                }
                className="flex-1 min-h-[44px] bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 outline-hidden"
              />
              <button
                type="submit"
                disabled={!textInput.trim() || isFallbackSending}
                className="min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors shrink-0"
              >
                <Send size={14} />
                <span className="hidden sm:inline">{isFallbackSending ? 'Sending...' : 'Send'}</span>
              </button>
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              {isSessionActive && !liveState.isPaused
                ? 'Mode: Live Multimodal Input (Voice + Text synced to Chat History)'
                : 'Mode: Text Fallback via Gemini Streaming API (mic not required)'}
            </div>
          </form>
        </div>
      </div>

      {/* 4. Voice Personality, Multilingual Support & Optional Foreground Wake Word */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Voice Persona Selection */}
        <div className="titanium-panel p-5 md:p-6 rounded-2xl space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
            <Volume2 size={16} className="text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-200">Voice Personality</h3>
          </div>

          <div className="space-y-2">
            {VOICE_OPTIONS.map((v) => {
              const selected = (userConfig.liveVoiceName || 'Charon') === v.id;
              return (
                <button
                  key={v.id}
                  onClick={() => handleVoiceChange(v.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between ${
                    selected
                      ? 'bg-cyan-950/40 border-cyan-400/50 text-cyan-200'
                      : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 text-slate-300'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold">{v.label}</div>
                    <div className="text-[11px] text-slate-400">{v.character}</div>
                  </div>
                  {selected && (
                    <span className="text-[10px] font-mono text-cyan-400">ACTIVE</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Voice Preferences: Tone & Auto-Speak */}
          <div className="pt-3 border-t border-slate-800/80 space-y-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Speaking Style (Gemini Expressive TTS)</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['professional', 'casual', 'focused'] as VoiceSpeakingStyle[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onUpdateConfig({ voiceSpeakingStyle: st })}
                    className={`py-2 rounded-lg border text-[11px] font-medium capitalize transition-colors ${
                      (userConfig.voiceSpeakingStyle || 'professional') === st
                        ? 'bg-cyan-950/50 border-cyan-400/60 text-cyan-200'
                        : 'bg-[#07090F] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Conversational Tone Preference</label>
              <select
                value={userConfig.tone}
                onChange={async (e) => {
                  const tone = e.target.value as UserConfig['tone'];
                  onUpdateConfig({ tone });
                  if (isSessionActive) {
                    await onStartLiveVoice({ tone });
                  }
                }}
                className="w-full min-h-[40px] bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-lg px-3 py-1.5 text-xs text-slate-200 outline-hidden"
              >
                <option value="jarvis">JARVIS Classic (Calm & Poised)</option>
                <option value="executive">Executive Strategist (Crisp & Strategic)</option>
                <option value="tactical">Tactical (Ultra-Concise)</option>
                <option value="creative">Visionary (Expressive)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                const moodLabel = getMoodMeta(aiMood).label;
                audioService.speakWithGeminiTTS({
                  text: `SHEIKH AI voice calibrated. Active persona ${userConfig.liveVoiceName || 'Charon'}, ${userConfig.voiceSpeakingStyle || 'professional'} speaking style, ${moodLabel} expression.`,
                  voiceName: userConfig.liveVoiceName || 'Charon',
                  speakingStyle: userConfig.voiceSpeakingStyle || 'professional',
                  mood: aiMood,
                  language: userConfig.voiceLanguage || 'en',
                  rate: userConfig.voiceRate ?? 1.0,
                  volume: userConfig.voiceOutputVolume ?? 0.9,
                });
              }}
              className="w-full py-2 rounded-lg bg-cyan-950/50 border border-cyan-500/40 hover:bg-cyan-500/20 text-xs font-mono text-cyan-300 flex items-center justify-center gap-1.5 transition-colors"
            >
              <Volume2 size={13} />
              <span>Test Expressive Gemini TTS</span>
            </button>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-slate-200">Auto-Vocalize Text Chat</div>
                <div className="text-[11px] text-slate-400">Speak AI Chat replies automatically</div>
              </div>
              <input
                type="checkbox"
                checked={userConfig.autoSpeakResponse}
                onChange={(e) => onUpdateConfig({ autoSpeakResponse: e.target.checked })}
                className="w-4 h-4 accent-cyan-400 rounded cursor-pointer shrink-0"
              />
            </label>
          </div>
        </div>

        {/* Multilingual Response Language + Honest Limitation Disclosure */}
        <div className="titanium-panel p-5 md:p-6 rounded-2xl space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
            <Languages size={16} className="text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-200">Multilingual Voice Support</h3>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {LANGUAGE_OPTIONS.map((lang) => {
              const selected = (userConfig.voiceLanguage || 'en') === lang.code;
              return (
                <button
                  key={lang.code}
                  onClick={() => handleLanguageChange(lang.code)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    selected
                      ? 'bg-cyan-950/40 border-cyan-400/50 text-cyan-200'
                      : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 text-slate-300'
                  }`}
                >
                  <div className="text-xs font-semibold">{lang.name}</div>
                  <div className="text-[11px] text-slate-400">{lang.nativeLabel}</div>
                  <div className="text-[10px] font-mono text-cyan-400/80 mt-1">{lang.supportLevel}</div>
                </button>
              );
            })}
          </div>

          <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/30 text-[11px] text-amber-200/90 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-amber-300">
              <Info size={13} />
              <span>Language Quality & Transcription Notes</span>
            </div>
            <p className="leading-relaxed text-slate-300">
              <strong className="text-slate-200">English & Hindi</strong> have strong native Gemini Live synthesis and transcription.{' '}
              <strong className="text-slate-200">Urdu</strong> is supported conversationally with occasional transliteration or accent variance.{' '}
              <strong className="text-amber-300">Kashmiri (Koshur)</strong> has limited native speech-model coverage: pronunciation, idioms, and live transcript accuracy may vary or blend with Urdu/English for technical concepts.
            </p>
          </div>
        </div>

        {/* Optional Local Foreground Wake-Word ("Hey Sheikh") */}
        <div className="titanium-panel p-5 md:p-6 rounded-2xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-cyan-400" />
              <h3 className="text-sm font-semibold text-slate-200">Wake-Word Trigger</h3>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
              FOREGROUND ONLY
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-200">
                Enable Local Phrase Listener
              </div>
              <div className="text-[11px] text-slate-400">
                Say "{wakeState.phrase}" while this tab is open to launch Live Voice
              </div>
            </div>
            <input
              type="checkbox"
              checked={wakeState.enabled}
              onChange={(e) => onToggleWakeWord(e.target.checked, userConfig.wakeWordPhrase)}
              className="w-5 h-5 accent-cyan-400 rounded cursor-pointer shrink-0"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-300 font-medium">Wake Phrase</label>
            <input
              type="text"
              value={userConfig.wakeWordPhrase || 'Hey Sheikh'}
              onChange={(e) => {
                onUpdateConfig({ wakeWordPhrase: e.target.value });
                if (wakeState.enabled) {
                  onToggleWakeWord(true, e.target.value);
                }
              }}
              className="w-full min-h-[40px] bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-lg px-3 py-1.5 text-xs text-slate-200 font-mono outline-hidden"
            />
          </div>

          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-[11px] font-mono space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">LISTENER STATUS:</span>
              <span className={wakeState.status === 'listening_foreground' ? 'text-cyan-300' : 'text-slate-300'}>
                {wakeState.status.toUpperCase()}
              </span>
            </div>
            {wakeState.error && <div className="text-rose-400">{wakeState.error}</div>}
          </div>

          <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800/80 text-[11px] text-slate-400 leading-relaxed">
            <strong className="text-slate-300">Privacy & Browser Limitation:</strong>{' '}
            {wakeState.capabilityDisclosure}
          </div>
        </div>
      </div>

      {/* 5. Audio Recording & File Transcription Studio (gemini-3.5-transcribe) */}
      <AudioTranscriberPanel />
    </div>
  );
};

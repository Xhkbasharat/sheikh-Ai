import { getAuthHeaders } from '../lib/authHeaders';
import { voiceDiagnosticsStore } from './voiceDiagnosticsStore';
import type {
  AIExpressionMood,
  LiveVoiceName,
  VoiceLanguageCode,
  VoiceSpeakingStyle,
} from '../types/database';

// Native Web Audio API, Expressive Gemini TTS (pre-unlocked HTMLAudio fallback) & Web Speech API Queue for SHEIKH AI

export type SpeechDiagnosticCode =
  | 'ok'
  | 'browser_autoplay_blocked'
  | 'speech_synthesis_unavailable'
  | 'audio_permission_issue'
  | 'missing_tts_config'
  | 'gemini_audio_unavailable'
  | 'network_error'
  | 'playback_error';

export interface SpeechDiagnostic {
  status: 'idle' | 'synthesizing' | 'speaking' | 'blocked' | 'error';
  provider: 'gemini_tts' | 'web_speech' | null;
  code: SpeechDiagnosticCode;
  message: string | null;
  canReplay: boolean;
  timestamp: number;
}

export interface SpeakResponseOptions {
  text: string;
  voiceName?: LiveVoiceName;
  speakingStyle?: VoiceSpeakingStyle;
  mood?: AIExpressionMood;
  language?: VoiceLanguageCode;
  rate?: number;
  pitch?: number;
  volume?: number;
  voiceUri?: string;
  preferBrowserVoice?: boolean;
}

type TtsChunkFetchResult =
  | { ok: true; bytes: Uint8Array; modelUsed?: string }
  | { ok: false; aborted?: boolean; diagCode: SpeechDiagnosticCode; message: string; status?: number };

// Minimal valid 44-byte silent PCM WAV (1 sample) used to unlock HTMLAudioElement inside user gesture
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const MUTE_STORAGE_KEY = 'sheikh_ai_voice_muted';

function sanitizeTextForSpeech(raw: string): string {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>|]/g, ' ')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits long responses into natural spoken chunks (~180-260 chars) on sentence boundaries
 * so the first sentence starts speaking immediately and Chrome Web Speech never hits its 15s cutoff.
 */
export function splitIntoSpeechChunks(cleanText: string, maxChunkLen = 260): string[] {
  if (!cleanText) return [];
  if (cleanText.length <= maxChunkLen) return [cleanText];

  const sentences = cleanText
    .split(/(?<=[.!?।؟])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (sentence.length > maxChunkLen) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      // Split overly long sentence on commas/semicolons or word boundaries
      const clauses = sentence.split(/(?<=[,;:])\s+/);
      let sub = '';
      for (const clause of clauses) {
        if ((sub + ' ' + clause).trim().length <= maxChunkLen) {
          sub = (sub ? `${sub} ${clause}` : clause).trim();
        } else {
          if (sub) chunks.push(sub);
          if (clause.length <= maxChunkLen) {
            sub = clause;
          } else {
            const words = clause.split(/\s+/);
            let wBuf = '';
            for (const w of words) {
              if ((wBuf + ' ' + w).trim().length <= maxChunkLen) {
                wBuf = (wBuf ? `${wBuf} ${w}` : w).trim();
              } else {
                if (wBuf) chunks.push(wBuf);
                wBuf = w;
              }
            }
            sub = wBuf;
          }
        }
      }
      if (sub) chunks.push(sub);
      continue;
    }

    if ((current + ' ' + sentence).trim().length <= maxChunkLen) {
      current = (current ? `${current} ${sentence}` : sentence).trim();
    } else {
      if (current) chunks.push(current.trim());
      current = sentence;
    }
  }
  if (current) chunks.push(current.trim());

  // Cap at 8 spoken chunks (~2,000 chars) so ultra-long markdown essays stay responsive
  return chunks.slice(0, 8);
}

class AudioManager {
  private ctx: AudioContext | null = null;
  private isSpeaking: boolean = false;
  private paused: boolean = false;
  private onSpeakingChangeCallbacks: Array<(speaking: boolean) => void> = [];
  private onPausedChangeCallbacks: Array<(paused: boolean) => void> = [];
  private onTelemetryCallbacks: Array<(level: number, freq: Uint8Array | null) => void> = [];
  private onDiagnosticCallbacks: Array<(diag: SpeechDiagnostic) => void> = [];
  private activeSource: AudioBufferSourceNode | null = null;
  private sharedHtmlAudio: HTMLAudioElement | null = null;
  private htmlAudioUnlocked: boolean = false;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private activeBlobUrl: string | null = null;
  private activeGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private telemetryRaf: number | null = null;
  private speechCadenceRaf: number | null = null;
  private speakDeferTimer: number | null = null;
  private ttsAbortController: AbortController | null = null;
  private speechGenId: number = 0;
  private outputVolume: number = 0.9;
  private playbackRate: number = 1.0;
  private muted: boolean = false;
  private gestureHookAttached: boolean = false;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private lastSpokenOptions: SpeakResponseOptions | null = null;
  private streamQueue: string[] = [];
  private streamSessionOpts: Omit<SpeakResponseOptions, 'text'> | null = null;
  private streamSessionGenId: number = -1;
  private streamSessionDraining: boolean = false;
  private streamSessionEnded: boolean = false;
  private streamSessionFullText: string = '';
  private streamPrefetch: { text: string; promise: Promise<TtsChunkFetchResult> } | null = null;
  private streamForceBrowserOnly: boolean = false;
  private ttsStartedRecordedForGen: number = -1;
  private speechRequestStartMs: number | null = null;
  private ttsCooldownUntil: number = 0;
  private ttsCooldownReason: string | null = null;
  private diagnostic: SpeechDiagnostic = {
    status: 'idle',
    provider: null,
    code: 'ok',
    message: null,
    canReplay: false,
    timestamp: Date.now(),
  };

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
      } catch {
        this.muted = false;
      }
    }
    this.attachGestureUnlock();
    this.initVoiceCache();
  }

  private emitDiagnostic(partial: Partial<SpeechDiagnostic>) {
    this.diagnostic = {
      ...this.diagnostic,
      ...partial,
      canReplay: Boolean(this.lastSpokenOptions?.text),
      timestamp: Date.now(),
    };
    const snapshot = { ...this.diagnostic };
    this.onDiagnosticCallbacks.forEach((cb) => cb(snapshot));
  }

  onDiagnosticChange(cb: (diag: SpeechDiagnostic) => void) {
    this.onDiagnosticCallbacks.push(cb);
    return () => {
      this.onDiagnosticCallbacks = this.onDiagnosticCallbacks.filter((c) => c !== cb);
    };
  }

  getDiagnostic(): SpeechDiagnostic {
    return { ...this.diagnostic };
  }

  clearDiagnostic() {
    this.emitDiagnostic({
      status: this.isSpeaking ? 'speaking' : 'idle',
      code: 'ok',
      message: null,
    });
  }

  isTtsCoolingDown(): boolean {
    if (Date.now() < this.ttsCooldownUntil) return true;
    if (this.ttsCooldownUntil > 0) {
      this.ttsCooldownUntil = 0;
      this.ttsCooldownReason = null;
      voiceDiagnosticsStore.updateMetrics({ ttsCooldownUntil: null, ttsCooldownReason: null });
    }
    return false;
  }

  async playHardwareTestTone(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    try {
      this.unlock();
      const ctx = this.getContext();
      if (!ctx) return false;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state !== 'running') return false;
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.11);
        gain.gain.setValueAtTime(Math.max(0.08, this.outputVolume * 0.22), now + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 0.19);
      });
      return true;
    } catch {
      return false;
    }
  }

  private initVoiceCache() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const load = () => {
      try {
        this.cachedVoices = window.speechSynthesis.getVoices() || [];
      } catch {
        this.cachedVoices = [];
      }
    };
    load();
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', load);
    } catch {}
  }

  private attachGestureUnlock() {
    if (typeof window === 'undefined' || this.gestureHookAttached) return;
    this.gestureHookAttached = true;
    const handleUnlock = () => {
      this.unlock();
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    window.addEventListener('touchstart', handleUnlock, { passive: true });
  }

  /**
   * Synchronously unlocks BOTH Web AudioContext (silent buffer) and a reusable HTMLAudioElement
   * inside a user interaction gesture so async Gemini TTS responses can play without autoplay blocks.
   */
  unlock() {
    if (typeof window === 'undefined') return;
    try {
      const ctx = this.getContext();
      if (ctx) {
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        try {
          const silentBuf = ctx.createBuffer(1, 1, 22050);
          const src = ctx.createBufferSource();
          src.buffer = silentBuf;
          src.connect(ctx.destination);
          src.start(0);
        } catch {}
      }
    } catch {}

    // Prime reusable HTMLAudioElement once inside a user gesture
    if (!this.htmlAudioUnlocked) {
      try {
        if (!this.sharedHtmlAudio) {
          this.sharedHtmlAudio = new Audio();
          this.sharedHtmlAudio.preload = 'auto';
        }
        const el = this.sharedHtmlAudio;
        if (!this.isSpeaking && !el.src) {
          el.muted = true;
          el.src = SILENT_WAV_DATA_URI;
          const p = el.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              el.pause();
              el.currentTime = 0;
              el.muted = this.muted;
              this.htmlAudioUnlocked = true;
            }).catch(() => {
              el.muted = this.muted;
            });
          } else {
            this.htmlAudioUnlocked = true;
          }
        }
      } catch {}
    }
  }

  setOutputVolume(volume: number) {
    this.outputVolume = Math.max(0, Math.min(1, volume));
    if (this.activeGain) {
      this.activeGain.gain.value = this.muted ? 0 : this.outputVolume;
    }
    if (this.activeHtmlAudio) {
      this.activeHtmlAudio.volume = this.muted ? 0 : this.outputVolume;
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, String(muted));
      } catch {}
    }
    if (this.activeGain) {
      this.activeGain.gain.value = this.muted ? 0 : this.outputVolume;
    }
    if (this.activeHtmlAudio) {
      this.activeHtmlAudio.muted = this.muted;
      this.activeHtmlAudio.volume = this.muted ? 0 : this.outputVolume;
    }
    if (muted && this.isSpeaking) {
      this.stopSpeaking();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  getOutputVolume(): number {
    return this.outputVolume;
  }

  setPlaybackRate(rate: number) {
    this.playbackRate = Math.max(0.65, Math.min(1.6, rate));
    if (this.activeSource) {
      try {
        this.activeSource.playbackRate.value = this.playbackRate;
      } catch {}
    }
    if (this.activeHtmlAudio) {
      try {
        this.activeHtmlAudio.playbackRate = this.playbackRate;
      } catch {}
    }
  }

  onPausedChange(cb: (paused: boolean) => void) {
    this.onPausedChangeCallbacks.push(cb);
    return () => {
      this.onPausedChangeCallbacks = this.onPausedChangeCallbacks.filter((c) => c !== cb);
    };
  }

  private setPausedState(next: boolean) {
    if (this.paused === next) return;
    this.paused = next;
    this.onPausedChangeCallbacks.forEach((cb) => cb(next));
  }

  isPaused(): boolean {
    return this.paused;
  }

  pauseSpeaking() {
    if (!this.isSpeaking || this.paused) return;
    if (this.activeSource && this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
    if (this.activeHtmlAudio && !this.activeHtmlAudio.paused) {
      try {
        this.activeHtmlAudio.pause();
      } catch {}
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
      try {
        window.speechSynthesis.pause();
      } catch {}
    }
    this.setPausedState(true);
  }

  resumeSpeaking() {
    if (!this.paused) return;
    this.unlock();
    if (this.activeSource && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.activeHtmlAudio && this.activeHtmlAudio.paused) {
      this.activeHtmlAudio.play().catch(() => {});
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.paused) {
      try {
        window.speechSynthesis.resume();
      } catch {}
    }
    this.setPausedState(false);
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  // Futuristic audio feedback cues
  playTone(freq: number, type: OscillatorType = 'sine', duration: number = 0.1, gainVal: number = 0.05) {
    if (this.muted) return;
    try {
      const ctx = this.getContext();
      if (!ctx || ctx.state !== 'running') return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(gainVal * this.outputVolume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {}
  }

  playClick() {
    this.playTone(1800, 'sine', 0.04, 0.02);
  }

  playActivate() {
    if (this.muted) return;
    try {
      const ctx = this.getContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1180, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.06 * this.outputVolume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } catch {}
  }

  playDeactivate() {
    if (this.muted) return;
    try {
      const ctx = this.getContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(320, ctx.currentTime + 0.16);
      gain.gain.setValueAtTime(0.05 * this.outputVolume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    } catch {}
  }

  playSuccess() {
    if (this.muted) return;
    try {
      const ctx = this.getContext();
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        gain.gain.setValueAtTime(0.04 * this.outputVolume, now + idx * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.15);
      });
    } catch {}
  }

  playAlert() {
    if (this.muted) return;
    try {
      const ctx = this.getContext();
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(660, now + 0.1);
      gain.gain.setValueAtTime(0.05 * this.outputVolume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    } catch {}
  }

  onSpeakingChange(cb: (speaking: boolean) => void) {
    this.onSpeakingChangeCallbacks.push(cb);
    return () => {
      this.onSpeakingChangeCallbacks = this.onSpeakingChangeCallbacks.filter((c) => c !== cb);
    };
  }

  onAudioTelemetry(cb: (level: number, freq: Uint8Array | null) => void) {
    this.onTelemetryCallbacks.push(cb);
    return () => {
      this.onTelemetryCallbacks = this.onTelemetryCallbacks.filter((c) => c !== cb);
    };
  }

  private emitTelemetry(level: number, freq: Uint8Array | null) {
    this.onTelemetryCallbacks.forEach((cb) => cb(level, freq));
  }

  private setSpeakingState(speaking: boolean) {
    if (this.isSpeaking === speaking && !speaking) {
      this.emitTelemetry(0, null);
      return;
    }
    this.isSpeaking = speaking;
    this.onSpeakingChangeCallbacks.forEach((cb) => cb(speaking));
    if (!speaking) {
      if (this.speechCadenceRaf !== null) {
        cancelAnimationFrame(this.speechCadenceRaf);
        this.speechCadenceRaf = null;
      }
      if (this.telemetryRaf !== null) {
        cancelAnimationFrame(this.telemetryRaf);
        this.telemetryRaf = null;
      }
      this.emitTelemetry(0, null);
    }
  }

  getVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const live = window.speechSynthesis.getVoices();
    if (live && live.length > 0) {
      this.cachedVoices = live;
      return live;
    }
    return this.cachedVoices;
  }

  private resolveBcp47ForLanguage(language?: VoiceLanguageCode): string {
    if (language === 'hi') return 'hi-IN';
    if (language === 'ur') return 'ur-PK';
    if (language === 'ks') return 'ks-IN';
    return 'en-US';
  }

  private pickBrowserVoice(voiceUri?: string, language?: VoiceLanguageCode): SpeechSynthesisVoice | undefined {
    const voices = this.getVoices();
    if (!voices.length) return undefined;
    if (voiceUri) {
      const custom = voices.find((v) => v.voiceURI === voiceUri);
      if (custom) return custom;
    }
    if (language && language !== 'en') {
      // Ordered fallback chain so Kashmiri/Urdu/Hindi always pick the closest regional voice available
      const fallbackPrefs: Record<string, string[]> = {
        ks: ['ks', 'ur', 'hi', 'en-in'],
        ur: ['ur', 'hi', 'en-in'],
        hi: ['hi', 'en-in'],
      };
      const prefs = fallbackPrefs[language.toLowerCase()] || [language.toLowerCase()];
      for (const prefix of prefs) {
        const match = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
        if (match) return match;
      }
    }
    return (
      voices.find(
        (v) =>
          v.name.includes('Daniel') ||
          v.name.includes('George') ||
          v.name.includes('Google UK English Male') ||
          v.name.includes('Natural') ||
          v.name.includes('Male') ||
          v.lang.startsWith('en-GB')
      ) || voices.find((v) => v.lang.startsWith('en')) || voices[0]
    );
  }

  /**
   * Speaks a single chunk via browser SpeechSynthesis API and resolves when it finishes.
   */
  private speakBrowserChunk(
    chunkText: string,
    options: { pitch?: number; rate?: number; voiceUri?: string; volume?: number; language?: VoiceLanguageCode },
    genId: number,
    isFirstChunk: boolean
  ): Promise<{ ok: boolean; errorCode?: SpeechDiagnosticCode; errorMsg?: string }> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        resolve({
          ok: false,
          errorCode: 'speech_synthesis_unavailable',
          errorMsg: 'Speech synthesis unavailable in this browser.',
        });
        return;
      }
      if (genId !== this.speechGenId || this.muted) {
        resolve({ ok: false });
        return;
      }

      const effectiveVol =
        typeof options.volume === 'number'
          ? Math.max(0, Math.min(1, options.volume))
          : this.outputVolume;

      if (effectiveVol <= 0.01) {
        resolve({ ok: true });
        return;
      }

      const startNow = () => {
        if (genId !== this.speechGenId || this.muted) {
          resolve({ ok: false });
          return;
        }
        try {
          const utterance = new SpeechSynthesisUtterance(chunkText);
          utterance.pitch = options.pitch ?? 0.96;
          utterance.rate = options.rate ?? 1.02;
          utterance.volume = effectiveVol;
          utterance.lang = this.resolveBcp47ForLanguage(options.language);
          const voice = this.pickBrowserVoice(options.voiceUri, options.language);
          if (voice) utterance.voice = voice;

          let started = false;
          let settled = false;
          let wordPulse = 0.56;

          // Safety watchdog in case browser speechSynthesis silently stalls without firing onstart
          const startWatchdog = window.setTimeout(() => {
            if (!started && !settled && genId === this.speechGenId) {
              settled = true;
              try {
                window.speechSynthesis.cancel();
              } catch {}
              resolve({
                ok: false,
                errorCode: 'browser_autoplay_blocked',
                errorMsg: 'Browser playback blocked — click Enable Audio to hear SHEIKH AI.',
              });
            }
          }, 3200);

          utterance.onboundary = () => {
            wordPulse = 0.92;
          };

          utterance.onstart = () => {
            if (genId !== this.speechGenId) return;
            started = true;
            window.clearTimeout(startWatchdog);
            this.setSpeakingState(true);
            if (this.ttsStartedRecordedForGen !== genId) {
              this.ttsStartedRecordedForGen = genId;
              const firstAudibleMs =
                this.speechRequestStartMs !== null
                  ? Math.max(1, Math.round(performance.now() - this.speechRequestStartMs))
                  : null;
              voiceDiagnosticsStore.updateMetrics({
                ttsProvider: 'web_speech',
                firstAudibleMs,
                ttsGenMs: 0,
                fallbackActive: this.isTtsCoolingDown() ? 'Web Speech TTS Fallback (Cooldown)' : 'Web Speech TTS Fallback',
              });
              voiceDiagnosticsStore.record({
                event: 'tts_started',
                stage: 'SPEAKING',
                latencyMs: firstAudibleMs,
                detail: `Web Speech playback started (${utterance.lang}${firstAudibleMs !== null ? `, ${firstAudibleMs}ms` : ''})`,
              });
            }
            this.emitDiagnostic({
              status: 'speaking',
              provider: 'web_speech',
              code: 'ok',
              message: null,
            });
            const bins = new Uint8Array(64);
            const tickSpeech = (nowMs: number) => {
              if (genId !== this.speechGenId || !this.isSpeaking || !window.speechSynthesis.speaking) {
                return;
              }
              wordPulse = Math.max(0.28, wordPulse * 0.93);
              const t = nowMs * 0.013;
              const level = Math.min(0.95, Math.max(0.22, wordPulse * (0.65 + 0.35 * Math.sin(t)) * effectiveVol));
              for (let i = 0; i < bins.length; i++) {
                const env = Math.sin(((i + 1) / (bins.length + 1)) * Math.PI);
                const wave = 0.55 + 0.45 * Math.sin(t * 1.45 + i * 0.35);
                bins[i] = Math.round(Math.min(255, level * env * wave * 240));
              }
              this.emitTelemetry(level, new Uint8Array(bins));
              this.speechCadenceRaf = requestAnimationFrame(tickSpeech);
            };
            this.speechCadenceRaf = requestAnimationFrame(tickSpeech);
          };

          utterance.onend = () => {
            window.clearTimeout(startWatchdog);
            if (settled) return;
            settled = true;
            resolve({ ok: true });
          };

          utterance.onerror = (ev) => {
            window.clearTimeout(startWatchdog);
            if (settled) return;
            settled = true;
            const errType = String((ev as any)?.error || 'unknown');
            if (errType === 'interrupted' || errType === 'canceled') {
              resolve({ ok: false });
              return;
            }
            if (errType === 'not-allowed') {
              resolve({
                ok: false,
                errorCode: 'browser_autoplay_blocked',
                errorMsg: 'Browser playback blocked — click Enable Audio to hear SHEIKH AI.',
              });
              return;
            }
            if (errType === 'audio-hardware' || errType === 'audio-busy') {
              resolve({
                ok: false,
                errorCode: 'audio_permission_issue',
                errorMsg: 'Audio output device is busy or permission was denied.',
              });
              return;
            }
            resolve({
              ok: false,
              errorCode: 'playback_error',
              errorMsg: `Browser speech synthesis error (${errType}).`,
            });
          };

          window.speechSynthesis.speak(utterance);
          try {
            window.speechSynthesis.resume();
          } catch {}
        } catch (err: any) {
          resolve({
            ok: false,
            errorCode: 'playback_error',
            errorMsg: err?.message || 'Speech synthesis threw an unexpected error.',
          });
        }
      };

      // Chrome silently drops utterances called synchronously right after cancel()
      if (isFirstChunk && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
        try {
          window.speechSynthesis.cancel();
        } catch {}
        this.speakDeferTimer = window.setTimeout(() => {
          this.speakDeferTimer = null;
          startNow();
        }, 55);
      } else {
        startNow();
      }
    });
  }

  /**
   * Direct Browser SpeechSynthesis with sentence chunking queue and honest diagnostics.
   */
  async speak(
    text: string,
    options?: { pitch?: number; rate?: number; voiceUri?: string; volume?: number; language?: VoiceLanguageCode }
  ): Promise<boolean> {
    if (this.muted) return false;
    const cleanText = sanitizeTextForSpeech(text);
    if (!cleanText) return false;

    this.lastSpokenOptions = {
      text: cleanText,
      pitch: options?.pitch,
      rate: options?.rate,
      voiceUri: options?.voiceUri,
      volume: options?.volume,
      language: options?.language,
      preferBrowserVoice: true,
    };

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.emitDiagnostic({
        status: 'error',
        provider: null,
        code: 'speech_synthesis_unavailable',
        message: 'Speech synthesis unavailable in this browser.',
      });
      return false;
    }

    this.stopSpeaking();
    const genId = ++this.speechGenId;
    const chunks = splitIntoSpeechChunks(cleanText, 240);

    for (let i = 0; i < chunks.length; i++) {
      if (genId !== this.speechGenId || this.muted) break;
      const result = await this.speakBrowserChunk(chunks[i], options || {}, genId, i === 0);
      if (!result.ok) {
        if (genId === this.speechGenId && result.errorMsg) {
          this.setSpeakingState(false);
          voiceDiagnosticsStore.record({
            event: 'error',
            stage: 'SPEAKING',
            detail: result.errorMsg,
            isError: true,
          });
          this.emitDiagnostic({
            status: result.errorCode === 'browser_autoplay_blocked' ? 'blocked' : 'error',
            provider: 'web_speech',
            code: result.errorCode || 'playback_error',
            message: result.errorMsg,
          });
        }
        return false;
      }
    }

    if (genId === this.speechGenId) {
      this.setSpeakingState(false);
      voiceDiagnosticsStore.record({
        event: 'tts_completed',
        stage: 'SPEAKING',
        detail: 'Web Speech playback completed cleanly',
      });
      this.emitDiagnostic({
        status: 'idle',
        provider: 'web_speech',
        code: 'ok',
        message: null,
      });
    }
    return true;
  }

  /**
   * Plays a WAV Uint8Array via Web Audio API (preferred: true FFT telemetry)
   * or pre-unlocked HTMLAudioElement, and resolves ONLY when the audio finishes playing.
   */
  private async playWavChunkUntilEnded(
    bytes: Uint8Array,
    options: { rate?: number; volume?: number },
    genId: number,
    signal: AbortSignal
  ): Promise<{ ok: boolean; blocked?: boolean; errorMsg?: string }> {
    if (signal.aborted || genId !== this.speechGenId) return { ok: false };

    const effectiveVol =
      typeof options.volume === 'number'
        ? Math.max(0, Math.min(1, options.volume))
        : this.outputVolume;

    // Path 1: Web Audio API (true real-time FFT spectrum for 3D Core)
    const ctx = this.getContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {}
      }
      if (ctx.state === 'running') {
        try {
          const wavArrayBuffer = bytes.slice().buffer as ArrayBuffer;
          const audioBuffer = await ctx.decodeAudioData(wavArrayBuffer);
          if (signal.aborted || genId !== this.speechGenId) return { ok: false };

          return await new Promise((resolve) => {
            const source = ctx.createBufferSource();
            source.buffer = audioBuffer;
            if (typeof options.rate === 'number') {
              source.playbackRate.value = Math.max(0.65, Math.min(1.6, options.rate));
            }

            const gainNode = ctx.createGain();
            gainNode.gain.value = this.muted ? 0 : effectiveVol;
            this.activeGain = gainNode;

            const analyser = ctx.createAnalyser();
            analyser.fftSize = 128;
            this.analyser = analyser;

            source.connect(gainNode);
            gainNode.connect(analyser);
            analyser.connect(ctx.destination);

            this.activeSource = source;
            this.setSpeakingState(true);
            if (this.ttsStartedRecordedForGen !== genId) {
              this.ttsStartedRecordedForGen = genId;
              const firstAudibleMs =
                this.speechRequestStartMs !== null
                  ? Math.max(1, Math.round(performance.now() - this.speechRequestStartMs))
                  : null;
              voiceDiagnosticsStore.updateMetrics({
                ttsProvider: 'gemini_tts',
                firstAudibleMs,
              });
              voiceDiagnosticsStore.record({
                event: 'tts_started',
                stage: 'SPEAKING',
                latencyMs: firstAudibleMs,
                detail: `Gemini TTS playback started (Web Audio${firstAudibleMs !== null ? `, ${firstAudibleMs}ms` : ''})`,
              });
            }
            this.emitDiagnostic({
              status: 'speaking',
              provider: 'gemini_tts',
              code: 'ok',
              message: null,
            });

            const freqData = new Uint8Array(analyser.frequencyBinCount);
            const tickTelemetry = () => {
              if (this.activeSource !== source || !this.analyser || genId !== this.speechGenId) return;
              this.analyser.getByteFrequencyData(freqData);
              let sum = 0;
              for (let i = 0; i < freqData.length; i++) sum += freqData[i];
              const avg = Math.min(1, (sum / freqData.length / 255) * 2.1);
              this.emitTelemetry(avg, new Uint8Array(freqData));
              this.telemetryRaf = requestAnimationFrame(tickTelemetry);
            };
            this.telemetryRaf = requestAnimationFrame(tickTelemetry);

            source.onended = () => {
              if (this.telemetryRaf !== null) {
                cancelAnimationFrame(this.telemetryRaf);
                this.telemetryRaf = null;
              }
              if (this.activeSource === source) {
                this.activeSource = null;
                this.activeGain = null;
              }
              resolve({ ok: true });
            };

            source.start(0);
          });
        } catch {
          // Fall through cleanly to pre-unlocked HTMLAudioElement
        }
      }
    }

    // Path 2: Reusable gesture-unlocked HTMLAudioElement (survives async fetch gap cleanly)
    if (signal.aborted || genId !== this.speechGenId) return { ok: false };
    const wavCopy = new Uint8Array(bytes.byteLength);
    wavCopy.set(bytes);
    const blob = new Blob([wavCopy.buffer], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);

    const el = this.sharedHtmlAudio || new Audio();
    this.sharedHtmlAudio = el;
    el.pause();
    el.src = url;
    el.preload = 'auto';
    el.muted = this.muted;
    el.volume = this.muted ? 0 : effectiveVol;
    if (typeof options.rate === 'number') {
      el.playbackRate = Math.max(0.65, Math.min(1.6, options.rate));
    }

    if (this.activeBlobUrl) {
      try {
        URL.revokeObjectURL(this.activeBlobUrl);
      } catch {}
    }
    this.activeHtmlAudio = el;
    this.activeBlobUrl = url;

    return await new Promise((resolve) => {
      let finished = false;
      const finish = (res: { ok: boolean; blocked?: boolean; errorMsg?: string }) => {
        if (finished) return;
        finished = true;
        if (this.speechCadenceRaf !== null) {
          cancelAnimationFrame(this.speechCadenceRaf);
          this.speechCadenceRaf = null;
        }
        el.onended = null;
        el.onerror = null;
        if (this.activeHtmlAudio === el) {
          this.activeHtmlAudio = null;
        }
        if (this.activeBlobUrl === url) {
          try {
            URL.revokeObjectURL(url);
          } catch {}
          this.activeBlobUrl = null;
        }
        resolve(res);
      };

      el.onended = () => finish({ ok: true });
      el.onerror = () => finish({ ok: false, errorMsg: 'Audio decoder error during WAV playback.' });

      el.play()
        .then(() => {
          if (signal.aborted || genId !== this.speechGenId) {
            el.pause();
            finish({ ok: false });
            return;
          }
          this.htmlAudioUnlocked = true;
          this.setSpeakingState(true);
          if (this.ttsStartedRecordedForGen !== genId) {
            this.ttsStartedRecordedForGen = genId;
            const firstAudibleMs =
              this.speechRequestStartMs !== null
                ? Math.max(1, Math.round(performance.now() - this.speechRequestStartMs))
                : null;
            voiceDiagnosticsStore.updateMetrics({
              ttsProvider: 'gemini_tts',
              firstAudibleMs,
            });
            voiceDiagnosticsStore.record({
              event: 'tts_started',
              stage: 'SPEAKING',
              latencyMs: firstAudibleMs,
              detail: `Gemini TTS playback started (HTMLAudio${firstAudibleMs !== null ? `, ${firstAudibleMs}ms` : ''})`,
            });
          }
          this.emitDiagnostic({
            status: 'speaking',
            provider: 'gemini_tts',
            code: 'ok',
            message: null,
          });
          const bins = new Uint8Array(64);
          const tickEl = (nowMs: number) => {
            if (this.activeHtmlAudio !== el || el.paused || el.ended || genId !== this.speechGenId) return;
            const t = nowMs * 0.015;
            const level = Math.min(
              0.92,
              Math.max(0.24, (0.55 + 0.32 * Math.sin(t) * Math.cos(t * 0.43)) * effectiveVol)
            );
            for (let i = 0; i < bins.length; i++) {
              const env = Math.sin(((i + 1) / (bins.length + 1)) * Math.PI);
              bins[i] = Math.round(Math.min(255, level * env * (0.6 + 0.4 * Math.sin(t * 1.5 + i * 0.4)) * 240));
            }
            this.emitTelemetry(level, new Uint8Array(bins));
            this.speechCadenceRaf = requestAnimationFrame(tickEl);
          };
          this.speechCadenceRaf = requestAnimationFrame(tickEl);
        })
        .catch((err: any) => {
          const isAutoplayBlocked =
            err?.name === 'NotAllowedError' || /not\s*allowed|autoplay|user\s*gesture/i.test(String(err?.message || ''));
          finish({
            ok: false,
            blocked: isAutoplayBlocked,
            errorMsg: isAutoplayBlocked
              ? 'Browser playback blocked — click Enable Audio to hear SHEIKH AI.'
              : err?.message || 'Unable to start audio playback.',
          });
        });
    });
  }

  private async fetchGeminiTtsChunk(
    chunkText: string,
    options: SpeakResponseOptions,
    signal: AbortSignal
  ): Promise<TtsChunkFetchResult> {
    if (signal.aborted) {
      return { ok: false, aborted: true, diagCode: 'gemini_audio_unavailable', message: 'TTS request aborted.' };
    }
    if (this.isTtsCoolingDown()) {
      return {
        ok: false,
        diagCode: 'gemini_audio_unavailable',
        message: this.ttsCooldownReason || 'Gemini TTS cooldown active; using browser voice.',
      };
    }

    const tFetchStart = performance.now();
    let headers: Record<string, string>;
    try {
      headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    } catch {
      headers = { 'Content-Type': 'application/json' };
    }
    if (signal.aborted) {
      return { ok: false, aborted: true, diagCode: 'gemini_audio_unavailable', message: 'TTS request aborted.' };
    }

    const reqCtrl = new AbortController();
    const onParentAbort = () => reqCtrl.abort();
    signal.addEventListener('abort', onParentAbort, { once: true });
    const timeoutId = window.setTimeout(() => reqCtrl.abort(), 7500);

    let res: Response;
    try {
      res = await fetch('/api/voice/tts', {
        method: 'POST',
        credentials: 'include',
        headers,
        signal: reqCtrl.signal,
        body: JSON.stringify({
          text: chunkText,
          voiceName: options.voiceName || 'Charon',
          speakingStyle: options.speakingStyle || 'professional',
          mood: options.mood || 'confident',
          language: options.language || 'en',
        }),
      });
    } catch (netErr: any) {
      if (signal.aborted) {
        return { ok: false, aborted: true, diagCode: 'gemini_audio_unavailable', message: 'TTS request aborted.' };
      }
      if (netErr?.name === 'AbortError') {
        this.ttsCooldownUntil = Date.now() + 12_000;
        this.ttsCooldownReason = 'Gemini TTS timed out; temporary browser fallback';
        voiceDiagnosticsStore.updateMetrics({
          ttsCooldownUntil: this.ttsCooldownUntil,
          ttsCooldownReason: this.ttsCooldownReason,
          fallbackActive: 'Web Speech TTS Fallback',
        });
        return {
          ok: false,
          diagCode: 'gemini_audio_unavailable',
          message: 'Gemini TTS request timed out; switching to browser voice.',
        };
      }
      return {
        ok: false,
        diagCode: 'network_error',
        message: 'Network error reaching speech synthesis server.',
      };
    } finally {
      window.clearTimeout(timeoutId);
      signal.removeEventListener('abort', onParentAbort);
    }

    if (!res.ok) {
      let detail = `Gemini TTS HTTP ${res.status}`;
      let cooldownMs = res.status === 429 ? 25_000 : res.status === 503 ? 12_000 : 0;
      try {
        const j = await res.json();
        if (j?.error) detail = String(j.error);
        if (typeof j?.cooldownRemainingMs === 'number' && j.cooldownRemainingMs > 0) {
          cooldownMs = j.cooldownRemainingMs;
        }
      } catch {}
      if (res.status === 429 || res.status === 503) {
        voiceDiagnosticsStore.recordClientHttpError(res.status);
      }
      if (cooldownMs > 0) {
        this.ttsCooldownUntil = Date.now() + cooldownMs;
        this.ttsCooldownReason = res.status === 429 ? 'Gemini TTS rate/quota limit (429)' : 'Gemini TTS unavailable (503)';
        voiceDiagnosticsStore.updateMetrics({
          ttsCooldownUntil: this.ttsCooldownUntil,
          ttsCooldownReason: this.ttsCooldownReason,
          fallbackActive: 'Web Speech TTS Fallback',
        });
      }
      return {
        ok: false,
        status: res.status,
        diagCode:
          res.status === 503 || /GEMINI_API_KEY/i.test(detail)
            ? 'missing_tts_config'
            : 'gemini_audio_unavailable',
        message: detail,
      };
    }

    try {
      const json = await res.json();
      if (!json?.audioBase64) {
        return {
          ok: false,
          diagCode: 'gemini_audio_unavailable',
          message: 'Gemini TTS returned an empty audio payload.',
        };
      }

      const ttsGenMs = Math.max(1, Math.round(performance.now() - tFetchStart));
      voiceDiagnosticsStore.updateMetrics({
        ttsGenMs,
        ttsCooldownUntil: null,
        ttsCooldownReason: null,
      });

      const binaryStr = atob(json.audioBase64);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      return { ok: true, bytes, modelUsed: json.modelUsed };
    } catch {
      return {
        ok: false,
        diagCode: 'gemini_audio_unavailable',
        message: 'Failed to decode Gemini TTS audio payload.',
      };
    }
  }

  /**
   * Primary speech pipeline:
   * - Splits long responses into natural chunks and pre-fetches the next chunk while the current one plays.
   * - Uses Gemini Neural TTS (/api/voice/tts) unless preferBrowserVoice is chosen.
   * - Automatically falls back to browser SpeechSynthesis on Gemini TTS errors.
   * - Reports exact truthful diagnostics if playback is blocked or unavailable (never silently fails).
   */
  async speakWithGeminiTTS(
    options: SpeakResponseOptions
  ): Promise<{ provider: 'gemini_tts' | 'web_speech' | 'none'; modelUsed?: string; error?: string }> {
    const cleanText = sanitizeTextForSpeech(options.text);
    if (!cleanText) return { provider: 'none' };

    this.lastSpokenOptions = { ...options, text: cleanText };

    if (this.muted) {
      return { provider: 'none' };
    }

    const effectiveVol =
      typeof options.volume === 'number'
        ? Math.max(0, Math.min(1, options.volume))
        : this.outputVolume;
    if (effectiveVol <= 0.01) {
      return { provider: 'none' };
    }

    // If user explicitly picked a custom browser SpeechSynthesis voice OR Gemini TTS is in cooldown, route straight to Web Speech
    if ((options.preferBrowserVoice && options.voiceUri) || this.isTtsCoolingDown()) {
      this.speechRequestStartMs = performance.now();
      const ok = await this.speak(cleanText, {
        pitch: options.pitch,
        rate: options.rate,
        voiceUri: options.voiceUri,
        volume: effectiveVol,
        language: options.language,
      });
      return { provider: ok ? 'web_speech' : 'none' };
    }

    this.unlock();
    this.stopSpeaking();
    this.speechRequestStartMs = performance.now();
    const genId = ++this.speechGenId;
    const abortCtrl = new AbortController();
    this.ttsAbortController = abortCtrl;

    const chunks = splitIntoSpeechChunks(cleanText, 190);
    this.emitDiagnostic({
      status: 'synthesizing',
      provider: 'gemini_tts',
      code: 'ok',
      message: null,
    });

    try {
      // Pre-fetch pipeline: start fetching chunk 0 now; while playing chunk i, prefetch chunk i+1 safely
      let nextFetchPromise: Promise<TtsChunkFetchResult> | null =
        this.fetchGeminiTtsChunk(chunks[0], options, abortCtrl.signal);
      let modelUsed: string | undefined;

      for (let i = 0; i < chunks.length; i++) {
        if (abortCtrl.signal.aborted || genId !== this.speechGenId || this.muted) {
          return { provider: 'gemini_tts', modelUsed };
        }

        const fetched = await nextFetchPromise!;
        if (!fetched.ok) {
          if (fetched.aborted || abortCtrl.signal.aborted || genId !== this.speechGenId) {
            return { provider: 'none' };
          }
          const fallbackErr: any = new Error(fetched.message);
          fallbackErr.diagCode = fetched.diagCode;
          throw fallbackErr;
        }
        modelUsed = fetched.modelUsed || modelUsed;

        if (abortCtrl.signal.aborted || genId !== this.speechGenId || this.muted) {
          return { provider: 'gemini_tts', modelUsed };
        }

        // Kick off non-rejecting prefetch of next chunk in parallel while this chunk plays
        if (i + 1 < chunks.length && !this.isTtsCoolingDown()) {
          nextFetchPromise = this.fetchGeminiTtsChunk(chunks[i + 1], options, abortCtrl.signal);
        } else {
          nextFetchPromise = null;
        }

        const playRes = await this.playWavChunkUntilEnded(
          fetched.bytes,
          { rate: options.rate, volume: effectiveVol },
          genId,
          abortCtrl.signal
        );

        if (abortCtrl.signal.aborted || genId !== this.speechGenId) {
          return { provider: 'gemini_tts', modelUsed };
        }

        if (!playRes.ok) {
          if (playRes.blocked) {
            this.setSpeakingState(false);
            this.emitDiagnostic({
              status: 'blocked',
              provider: 'gemini_tts',
              code: 'browser_autoplay_blocked',
              message: playRes.errorMsg || 'Browser playback blocked — click Enable Audio to hear SHEIKH AI.',
            });
            return { provider: 'none', error: playRes.errorMsg };
          }
          throw new Error(playRes.errorMsg || 'Audio playback failed');
        }

        // If Gemini TTS entered cooldown during playback, switch remaining chunks directly to browser voice
        if (i + 1 < chunks.length && this.isTtsCoolingDown() && typeof window !== 'undefined' && 'speechSynthesis' in window) {
          const remainingText = chunks.slice(i + 1).join(' ');
          const remainingOk = await this.speak(remainingText, {
            pitch: options.pitch,
            rate: options.rate,
            voiceUri: options.voiceUri,
            volume: effectiveVol,
            language: options.language,
          });
          return { provider: remainingOk ? 'web_speech' : 'gemini_tts', modelUsed };
        }
      }

      if (genId === this.speechGenId) {
        this.setSpeakingState(false);
        voiceDiagnosticsStore.record({
          event: 'tts_completed',
          stage: 'SPEAKING',
          detail: `Gemini TTS playback completed (${modelUsed || 'gemini-tts'})`,
        });
        this.emitDiagnostic({
          status: 'idle',
          provider: 'gemini_tts',
          code: 'ok',
          message: null,
        });
      }
      return { provider: 'gemini_tts', modelUsed };
    } catch (err: any) {
      if (abortCtrl.signal.aborted || genId !== this.speechGenId) {
        return { provider: 'none' };
      }

      const geminiCauseCode: SpeechDiagnosticCode = err?.diagCode || 'gemini_audio_unavailable';
      const geminiCauseMsg = err?.message || 'Gemini audio service unavailable.';

      // Attempt automatic browser SpeechSynthesis fallback so the user STILL hears the answer
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const remainingOk = await this.speak(cleanText, {
          pitch: options.pitch,
          rate: options.rate,
          voiceUri: options.voiceUri,
          volume: effectiveVol,
          language: options.language,
        });
        if (remainingOk) {
          return { provider: 'web_speech' };
        }
        return { provider: 'none', error: this.diagnostic.message || geminiCauseMsg };
      }

      // Neither Gemini TTS nor Web Speech succeeded — surface exact cause clearly
      this.setSpeakingState(false);
      voiceDiagnosticsStore.record({
        event: 'error',
        stage: 'SPEAKING',
        detail: `${geminiCauseMsg} Browser SpeechSynthesis is also unavailable.`,
        isError: true,
      });
      this.emitDiagnostic({
        status: 'error',
        provider: null,
        code: geminiCauseCode,
        message: `${geminiCauseMsg} Browser SpeechSynthesis is also unavailable.`,
      });
      return { provider: 'none', error: geminiCauseMsg };
    }
  }

  /**
   * Called synchronously from a user click ("Enable Audio & Replay") to unlock browser autoplay
   * and immediately play the last assistant response aloud.
   */
  async replayLastSpoken(): Promise<boolean> {
    this.unlock();
    if (!this.lastSpokenOptions) return false;
    if (this.muted) {
      this.setMuted(false);
    }
    this.clearDiagnostic();
    const res = await this.speakWithGeminiTTS(this.lastSpokenOptions);
    return res.provider !== 'none';
  }

  /**
   * Begins an incremental streaming TTS session so Sentence 1 begins speaking immediately
   * while Gemini is still streaming Sentences 2..N.
   */
  beginStreamSpeechSession(options: Omit<SpeakResponseOptions, 'text'>): number {
    this.stopSpeaking();
    const genId = ++this.speechGenId;
    this.streamSessionGenId = genId;
    this.streamSessionOpts = { ...options };
    this.streamQueue = [];
    this.streamPrefetch = null;
    this.streamForceBrowserOnly = Boolean(options.preferBrowserVoice) || this.isTtsCoolingDown();
    this.streamSessionDraining = false;
    this.streamSessionEnded = false;
    this.streamSessionFullText = '';
    this.speechRequestStartMs = null;
    return genId;
  }

  setStreamLanguage(genId: number, language?: string) {
    if (genId !== this.streamSessionGenId || !this.streamSessionOpts || !language) return;
    this.streamSessionOpts = {
      ...this.streamSessionOpts,
      language: language as SpeakResponseOptions['language'],
    };
  }

  enqueueStreamSegment(genId: number, rawSegment: string, language?: string) {
    if (genId !== this.streamSessionGenId || genId !== this.speechGenId || this.muted) return;
    if (language) {
      this.setStreamLanguage(genId, language);
    }
    const clean = sanitizeTextForSpeech(rawSegment);
    if (!clean) return;
    if (this.speechRequestStartMs === null) {
      this.speechRequestStartMs = performance.now();
    }
    this.streamSessionFullText = this.streamSessionFullText
      ? `${this.streamSessionFullText} ${clean}`
      : clean;
    if (this.streamSessionOpts) {
      this.lastSpokenOptions = { ...this.streamSessionOpts, text: this.streamSessionFullText };
    }
    this.streamQueue.push(clean);
    if (!this.streamSessionDraining) {
      this.drainStreamSpeechQueue(genId).catch(() => {});
    } else if (
      this.streamQueue.length === 1 &&
      !this.streamPrefetch &&
      !this.streamForceBrowserOnly &&
      !this.isTtsCoolingDown() &&
      this.ttsAbortController &&
      !this.ttsAbortController.signal.aborted
    ) {
      // Bounded 1-ahead lookahead: safely pre-fetch sentence i+1 (never rejects)
      const lookaheadText = this.streamQueue[0];
      const currentOpts = this.streamSessionOpts || {};
      const signal = this.ttsAbortController.signal;
      this.streamPrefetch = {
        text: lookaheadText,
        promise: this.fetchGeminiTtsChunk(lookaheadText, { ...currentOpts, text: lookaheadText }, signal),
      };
    }
  }

  endStreamSpeechSession(genId: number) {
    if (genId !== this.streamSessionGenId) return;
    this.streamSessionEnded = true;
    if (!this.streamSessionDraining && this.streamQueue.length === 0 && genId === this.speechGenId) {
      this.setSpeakingState(false);
    }
  }

  private async drainStreamSpeechQueue(genId: number) {
    if (this.streamSessionDraining) return;
    this.streamSessionDraining = true;
    const abortCtrl = new AbortController();
    this.ttsAbortController = abortCtrl;
    const opts = () => this.streamSessionOpts || {};
    const effectiveVol =
      typeof opts().volume === 'number'
        ? Math.max(0, Math.min(1, opts().volume!))
        : this.outputVolume;

    let chunkIndex = 0;

    const consumeOrFetchTts = (text: string) => {
      if (this.streamPrefetch && this.streamPrefetch.text === text) {
        const p = this.streamPrefetch.promise;
        this.streamPrefetch = null;
        return p;
      }
      return this.fetchGeminiTtsChunk(text, { ...opts(), text }, abortCtrl.signal);
    };

    try {
      while (genId === this.speechGenId && !this.muted && !abortCtrl.signal.aborted) {
        const nextText = this.streamQueue.shift();
        if (!nextText) {
          if (this.streamSessionEnded) break;
          await new Promise((r) => setTimeout(r, 35));
          continue;
        }
        const currentOpts = opts();

        if (this.streamForceBrowserOnly || this.isTtsCoolingDown()) {
          this.streamForceBrowserOnly = true;
          const br = await this.speakBrowserChunk(nextText, currentOpts, genId, chunkIndex === 0);
          chunkIndex += 1;
          if (!br.ok && genId === this.speechGenId && br.errorMsg) {
            this.emitDiagnostic({
              status: br.errorCode === 'browser_autoplay_blocked' ? 'blocked' : 'error',
              provider: 'web_speech',
              code: br.errorCode || 'playback_error',
              message: br.errorMsg,
            });
            break;
          }
          continue;
        }

        try {
          if (chunkIndex === 0) {
            this.emitDiagnostic({
              status: 'synthesizing',
              provider: 'gemini_tts',
              code: 'ok',
              message: null,
            });
          }
          const fetched = await consumeOrFetchTts(nextText);
          if (abortCtrl.signal.aborted || genId !== this.speechGenId) break;
          if (!fetched.ok) {
            this.streamPrefetch = null;
            if (fetched.aborted) break;
            this.streamForceBrowserOnly = true;
            await this.speakBrowserChunk(nextText, currentOpts, genId, chunkIndex === 0);
            chunkIndex += 1;
            continue;
          }

          // Bounded 1-ahead prefetch while current sentence plays (non-rejecting promise)
          if (!this.streamPrefetch && this.streamQueue.length > 0 && !abortCtrl.signal.aborted && !this.isTtsCoolingDown()) {
            const lookaheadText = this.streamQueue[0];
            if (lookaheadText) {
              this.streamPrefetch = {
                text: lookaheadText,
                promise: this.fetchGeminiTtsChunk(lookaheadText, { ...currentOpts, text: lookaheadText }, abortCtrl.signal),
              };
            }
          }

          const playRes = await this.playWavChunkUntilEnded(
            fetched.bytes,
            { rate: currentOpts.rate ?? this.playbackRate, volume: effectiveVol },
            genId,
            abortCtrl.signal
          );
          chunkIndex += 1;
          if (!playRes.ok) {
            if (playRes.blocked) {
              this.emitDiagnostic({
                status: 'blocked',
                provider: 'gemini_tts',
                code: 'browser_autoplay_blocked',
                message:
                  playRes.errorMsg || 'Browser playback blocked — click Enable Audio to hear SHEIKH AI.',
              });
              break;
            }
            this.streamForceBrowserOnly = true;
            await this.speakBrowserChunk(nextText, currentOpts, genId, true);
          }
        } catch {
          this.streamPrefetch = null;
          if (abortCtrl.signal.aborted || genId !== this.speechGenId) break;
          this.streamForceBrowserOnly = true;
          await this.speakBrowserChunk(nextText, currentOpts, genId, chunkIndex === 0);
          chunkIndex += 1;
        }
      }
    } finally {
      this.streamSessionDraining = false;
      this.streamPrefetch = null;
      if (genId === this.speechGenId) {
        if (this.ttsStartedRecordedForGen === genId && !abortCtrl.signal.aborted) {
          voiceDiagnosticsStore.record({
            event: 'tts_completed',
            stage: 'SPEAKING',
            detail: `Streamed TTS completed (${chunkIndex} chunk${chunkIndex === 1 ? '' : 's'})`,
          });
        }
        this.setSpeakingState(false);
        if (this.diagnostic.status === 'speaking' || this.diagnostic.status === 'synthesizing') {
          this.emitDiagnostic({ status: 'idle', code: 'ok', message: null });
        }
      }
    }
  }

  stopSpeaking() {
    this.speechGenId += 1;
    this.streamQueue = [];
    this.streamPrefetch = null;
    this.streamSessionEnded = true;
    this.streamSessionDraining = false;
    this.speechRequestStartMs = null;
    if (this.speakDeferTimer !== null) {
      window.clearTimeout(this.speakDeferTimer);
      this.speakDeferTimer = null;
    }
    if (this.ttsAbortController) {
      this.ttsAbortController.abort();
      this.ttsAbortController = null;
    }
    if (this.telemetryRaf !== null) {
      cancelAnimationFrame(this.telemetryRaf);
      this.telemetryRaf = null;
    }
    if (this.speechCadenceRaf !== null) {
      cancelAnimationFrame(this.speechCadenceRaf);
      this.speechCadenceRaf = null;
    }
    if (this.activeSource) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
      } catch {}
      this.activeSource = null;
    }
    if (this.activeHtmlAudio) {
      try {
        this.activeHtmlAudio.onended = null;
        this.activeHtmlAudio.onerror = null;
        this.activeHtmlAudio.pause();
        this.activeHtmlAudio.currentTime = 0;
      } catch {}
      this.activeHtmlAudio = null;
    }
    if (this.activeBlobUrl) {
      try {
        URL.revokeObjectURL(this.activeBlobUrl);
      } catch {}
      this.activeBlobUrl = null;
    }
    this.activeGain = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.setPausedState(false);
    this.setSpeakingState(false);
    if (this.diagnostic.status === 'synthesizing' || this.diagnostic.status === 'speaking') {
      this.emitDiagnostic({ status: 'idle', code: 'ok', message: null });
    }
  }

  getSpeaking(): boolean {
    return this.isSpeaking;
  }
}

export const audioService = new AudioManager();

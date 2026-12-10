// Real Browser Microphone Capture + Web Audio AnalyserNode + Noise-Floor VAD + Continuous Auto-Listen + Wake-Word Filter + Barge-In Monitor
// Never fabricates microphone availability or listening states; strictly respects browser permissions.
// Cleanly separates finalized segments from the single mutable interim hypothesis so Chrome/Android Web Speech never duplicates tokens ("hello hello hello").

import { getAuthHeaders } from '../lib/authHeaders';
import { voiceDiagnosticsStore } from './voiceDiagnosticsStore';

export type BrowserVoiceStatus =
  | 'idle'
  | 'listening'
  | 'speech_detected'
  | 'barge_in_watch'
  | 'transcribing'
  | 'permission_denied'
  | 'unsupported'
  | 'error';

export type VoiceInputMode = 'auto_listen' | 'push_to_talk' | 'wake_word' | 'manual';

export type MicPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown';

export interface BrowserVoiceSnapshot {
  status: BrowserVoiceStatus;
  inputLevel: number;
  noiseFloor: number;
  speechDetected: boolean;
  frequencyData: Uint8Array | null;
  interimTranscript: string;
  errorMessage: string | null;
  permissionState: MicPermissionState;
  speechRecognitionSupported: boolean;
  continuousSupported: boolean;
  wakeWordWaiting: boolean;
  hasLiveMicTrack: boolean;
  activeCommandId: string | null;
}

export interface StartVoiceOptions {
  lang?: string;
  continuous?: boolean;
  mode?: VoiceInputMode;
  wakePhrase?: string;
  silenceSubmitMs?: number;
}

type SnapshotListener = (snapshot: BrowserVoiceSnapshot) => void;
type TranscriptListener = (finalTranscript: string, commandId: string) => void;
type BargeInListener = () => void;

let commandSeq = 0;
export function createVoiceCommandId(): string {
  commandSeq += 1;
  return `vcmd_${Date.now()}_${commandSeq}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function normalizePhrase(text: string): string {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Collapses Android/Chrome Web Speech overlapping or stuttered interim hypotheses
 * (e.g. ["hello", "hello", "hello"] or "hello hello hello hello") into clean non-duplicated text
 * without altering normal multi-word sentences like "open my security center".
 */
export function collapseSpeechStutter(rawText: string): string {
  const trimmed = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';
  // Collapse 2+ consecutive identical 1-3 word loops ("hello hello hello" -> "hello", "hello sheikh hello sheikh" -> "hello sheikh")
  let cleaned = trimmed.replace(/\b(\S+(?:\s+\S+){0,2})(?:\s+\1)+\b/gi, '$1');
  // Also collapse exact half-and-half verbatim duplicate if recognizer concatenated a longer 4+ word phrase twice
  const words = cleaned.split(/\s+/);
  if (words.length >= 2 && words.length % 2 === 0) {
    const half = words.length / 2;
    const firstHalf = words.slice(0, half).join(' ');
    const secondHalf = words.slice(half).join(' ');
    if (normalizePhrase(firstHalf) === normalizePhrase(secondHalf)) {
      cleaned = firstHalf;
    }
  }
  return cleaned.trim();
}

/**
 * Reconstructs clean finalized text + a single replaced interim segment from SpeechRecognitionResultList.
 * Keeps finalized segments indexed by resultIndex in a Map so repeated onresult firings never double-append.
 */
export function reconstructSpeechResults(
  results: ArrayLike<any>,
  startIndex: number,
  finalSegmentsByIndex: Map<number, string>
): { finalText: string; interimText: string; combinedText: string; hasNewFinal: boolean } {
  let hasNewFinal = false;
  const interimSlots: string[] = [];

  const from = Math.max(0, startIndex || 0);
  const len = results?.length || 0;

  for (let i = from; i < len; i++) {
    const res = results[i];
    const chunk = String(res?.[0]?.transcript || '').replace(/\s+/g, ' ').trim();
    if (!chunk) continue;
    if (res?.isFinal) {
      const prevFinal = finalSegmentsByIndex.get(i);
      const cleanedFinal = collapseSpeechStutter(chunk);
      if (prevFinal !== cleanedFinal) {
        finalSegmentsByIndex.set(i, cleanedFinal);
        hasNewFinal = true;
      }
    } else {
      interimSlots.push(chunk);
    }
  }

  // Assemble finalized segments in strict ascending index order, dropping immediate verbatim echoes
  const sortedFinalIndices = Array.from(finalSegmentsByIndex.keys()).sort((a, b) => a - b);
  const finalizedParts: string[] = [];
  let prevFinalNorm = '';
  for (const idx of sortedFinalIndices) {
    const seg = finalSegmentsByIndex.get(idx) || '';
    const segNorm = normalizePhrase(seg);
    if (!segNorm) continue;
    if (segNorm === prevFinalNorm) continue;
    finalizedParts.push(seg);
    prevFinalNorm = segNorm;
  }
  const finalText = finalizedParts.join(' ').trim();
  const finalNorm = normalizePhrase(finalText);

  // Merge non-final interim slots strictly by replacement/prefix-refinement, NEVER blind concatenation of echoes
  let activeInterim = '';
  for (const slotRaw of interimSlots) {
    const slot = collapseSpeechStutter(slotRaw);
    const slotNorm = normalizePhrase(slot);
    if (!slotNorm) continue;
    if (!activeInterim) {
      activeInterim = slot;
      continue;
    }
    const curNorm = normalizePhrase(activeInterim);
    if (slotNorm === curNorm) {
      // Exact duplicate slot ("hello", "hello") -> keep once
      continue;
    }
    if (slotNorm.startsWith(curNorm)) {
      // Progressive hypothesis ("hello" -> "hello sheikh ai") -> replace cleanly
      activeInterim = slot;
    } else if (curNorm.startsWith(slotNorm)) {
      // Earlier longer hypothesis still valid
      continue;
    } else {
      // Distinct trailing phrase in a multi-clause non-final buffer: overlap-trim if needed
      const curWords = activeInterim.split(/\s+/);
      const slotWords = slot.split(/\s+/);
      let overlap = 0;
      const maxCheck = Math.min(curWords.length, slotWords.length);
      for (let k = maxCheck; k >= 1; k--) {
        const tail = normalizePhrase(curWords.slice(-k).join(' '));
        const head = normalizePhrase(slotWords.slice(0, k).join(' '));
        if (tail && tail === head) {
          overlap = k;
          break;
        }
      }
      activeInterim = overlap > 0
        ? `${activeInterim} ${slotWords.slice(overlap).join(' ')}`.trim()
        : `${activeInterim} ${slot}`.trim();
    }
  }

  // Strip any prefix in activeInterim that already repeats the tail of finalText
  if (finalNorm && activeInterim) {
    const activeNorm = normalizePhrase(activeInterim);
    if (activeNorm === finalNorm || finalNorm.endsWith(activeNorm)) {
      activeInterim = '';
    } else if (activeNorm.startsWith(`${finalNorm} `)) {
      const finalWordCount = finalText.split(/\s+/).length;
      activeInterim = activeInterim.split(/\s+/).slice(finalWordCount).join(' ').trim();
    }
  }

  activeInterim = collapseSpeechStutter(activeInterim);
  const combinedText = [finalText, activeInterim].filter(Boolean).join(' ').trim();
  return {
    finalText,
    interimText: activeInterim,
    combinedText,
    hasNewFinal,
  };
}

export function extractAfterWakePhrase(
  transcript: string,
  wakePhrase: string
): { matched: boolean; command: string } {
  const normTranscript = normalizePhrase(transcript);
  const normWake = normalizePhrase(wakePhrase || 'hey sheikh');
  if (!normWake) return { matched: true, command: transcript.trim() };

  // Accept natural phonetic & multilingual variants of "Hey Sheikh" from browser speech engines
  const variants = [normWake];
  if (normWake.includes('sheikh')) {
    variants.push(
      normWake.replace(/sheikh/g, 'shake'),
      normWake.replace(/sheikh/g, 'shaikh'),
      normWake.replace(/sheikh/g, 'sheik'),
      normWake.replace(/sheikh/g, 'chic'),
      'हे शेख',
      'हेलो शेख',
      'اے شیخ',
      'ہیلو شیخ'
    );
  }

  for (const variant of variants) {
    const normVariant = normalizePhrase(variant);
    if (!normVariant) continue;
    const idx = normTranscript.indexOf(normVariant);
    if (idx !== -1) {
      const after = normTranscript.slice(idx + normVariant.length).trim();
      return { matched: true, command: after };
    }
  }
  return { matched: false, command: '' };
}

class BrowserVoiceInputService {
  private status: BrowserVoiceStatus = 'idle';
  private inputLevel = 0;
  private noiseFloor = 0.018;
  private speechDetected = false;
  private frequencyData: Uint8Array | null = null;
  private interimTranscript = '';
  private errorMessage: string | null = null;
  private permissionState: MicPermissionState = 'unknown';
  private wakeWordWaiting = false;

  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId: number | null = null;
  private recognition: any = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recordedMimeType = 'audio/webm';
  private speechRecWorking = false;
  private speechRecFailed = false;
  private active = false;
  private restartTimer: number | null = null;
  private silenceTimer: number | null = null;
  private maxUtteranceTimer: number | null = null;

  // Clean Utterance & Transcript State (final segments strictly separate from current interim)
  private finalSegmentsByIndex: Map<number, string> = new Map();
  private lastInterimNorm = '';
  private activeCommandId: string | null = null;
  private utteranceCommitted = false;

  // Session options
  private currentLang = 'en-US';
  private currentContinuous = false;
  private currentMode: VoiceInputMode = 'manual';
  private currentWakePhrase = 'Hey Sheikh';
  private currentSilenceSubmitMs = 1150;
  private wakeTriggeredUntil = 0;

  // Noise-floor & VAD tracking
  private calibrationSamples = 0;
  private calibrationSum = 0;
  private lastSpeechMs = 0;
  private lastVadFrameMs = 0;
  private speechConsecutiveMs = 0;
  private hadSpeechInUtterance = false;
  private gotResultThisUtterance = false;
  private consecutiveRestartFailures = 0;

  // Duplicate transcript guard
  private lastEmittedText = '';
  private lastEmittedAt = 0;

  // Barge-in monitoring while assistant speaks
  private bargeInActive = false;
  private bargeInConsecutiveMs = 0;
  private bargeInLastFrameMs = 0;
  private bargeInListeners: BargeInListener[] = [];

  private listeners: SnapshotListener[] = [];
  private transcriptListeners: TranscriptListener[] = [];

  constructor() {
    if (typeof window !== 'undefined') {
      this.checkPermission().catch(() => {});
    }
  }

  isSpeechRecognitionSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  }

  isMediaSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean(navigator.mediaDevices?.getUserMedia);
  }

  async checkPermission(): Promise<MicPermissionState> {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.permissionState = 'unsupported';
      this.emit();
      return 'unsupported';
    }
    try {
      if (navigator.permissions?.query) {
        const result = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        const mapped: MicPermissionState =
          result.state === 'granted' || result.state === 'denied' || result.state === 'prompt'
            ? result.state
            : 'unknown';
        this.permissionState = mapped;
        result.onchange = () => {
          const next = result.state;
          this.permissionState =
            next === 'granted' || next === 'denied' || next === 'prompt' ? next : 'unknown';
          if (this.permissionState === 'denied' && this.active) {
            this.errorMessage = 'Microphone permission was revoked in browser settings.';
            this.status = 'permission_denied';
            this.cleanupMedia();
            voiceDiagnosticsStore.setStage('ERROR', this.errorMessage);
            voiceDiagnosticsStore.record({
              event: 'error',
              stage: 'ERROR',
              detail: this.errorMessage,
              isError: true,
            });
          }
          this.emit();
        };
        this.emit();
        return mapped;
      }
    } catch {
      // Safari / Firefox may not expose microphone permission query; report 'prompt' honestly
    }
    this.permissionState = 'prompt';
    this.emit();
    return 'prompt';
  }

  isActivelyListening(): boolean {
    if (!this.active || !this.stream) return false;
    return this.stream.getAudioTracks().some((t) => t.readyState === 'live' && t.enabled);
  }

  getSnapshot(): BrowserVoiceSnapshot {
    const recSupported = this.isSpeechRecognitionSupported();
    const mediaSupported = this.isMediaSupported();
    return {
      status: this.status,
      inputLevel: this.inputLevel,
      noiseFloor: this.noiseFloor,
      speechDetected: this.speechDetected,
      frequencyData: this.frequencyData,
      interimTranscript: this.interimTranscript,
      errorMessage: this.errorMessage,
      permissionState: this.permissionState,
      speechRecognitionSupported: recSupported,
      continuousSupported: mediaSupported && (recSupported || typeof MediaRecorder !== 'undefined'),
      wakeWordWaiting: this.wakeWordWaiting,
      hasLiveMicTrack: this.isActivelyListening(),
      activeCommandId: this.activeCommandId,
    };
  }

  subscribe(cb: SnapshotListener): () => void {
    this.listeners.push(cb);
    cb(this.getSnapshot());
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  onFinalTranscript(cb: TranscriptListener): () => void {
    this.transcriptListeners.push(cb);
    return () => {
      this.transcriptListeners = this.transcriptListeners.filter((l) => l !== cb);
    };
  }

  onBargeIn(cb: BargeInListener): () => void {
    this.bargeInListeners.push(cb);
    return () => {
      this.bargeInListeners = this.bargeInListeners.filter((l) => l !== cb);
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    this.listeners.forEach((cb) => cb(snap));
  }

  private resetUtteranceBuffers() {
    this.finalSegmentsByIndex.clear();
    this.interimTranscript = '';
    this.lastInterimNorm = '';
    this.utteranceCommitted = false;
    this.gotResultThisUtterance = false;
    if (this.silenceTimer !== null) {
      window.clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
    if (this.maxUtteranceTimer !== null) {
      window.clearTimeout(this.maxUtteranceTimer);
      this.maxUtteranceTimer = null;
    }
  }

  /**
   * Commits a finalized utterance ONCE per speech turn with a unique commandId.
   * Stops capture before invoking listeners so recognition/audio cannot double-fire.
   */
  private commitUtterance(rawText: string): boolean {
    if (this.utteranceCommitted) return false;
    const clean = collapseSpeechStutter(rawText);
    const norm = normalizePhrase(clean);
    if (!clean || !norm) {
      return false;
    }

    const now = Date.now();
    // Deduplicate identical trailing emissions inside 2.5s window
    if (norm === this.lastEmittedText && now - this.lastEmittedAt < 2500) {
      return false;
    }

    this.utteranceCommitted = true;
    const commandId = this.activeCommandId || createVoiceCommandId();
    this.lastEmittedText = norm;
    this.lastEmittedAt = now;

    if (this.silenceTimer !== null) {
      window.clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
    if (this.maxUtteranceTimer !== null) {
      window.clearTimeout(this.maxUtteranceTimer);
      this.maxUtteranceTimer = null;
    }

    voiceDiagnosticsStore.record({
      event: 'final_received',
      stage: 'TRANSCRIBING',
      commandId,
      detail: clean,
    });
    voiceDiagnosticsStore.setStage('PROCESSING', `Finalized utterance: "${clean}"`, commandId);

    this.stop(false);
    this.transcriptListeners.forEach((cb) => cb(clean, commandId));
    return true;
  }

  async start(langOrOptions: string | StartVoiceOptions = 'en-US'): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    this.stop(false);

    const opts: StartVoiceOptions =
      typeof langOrOptions === 'string' ? { lang: langOrOptions } : langOrOptions || {};

    this.currentLang = opts.lang || 'en-US';
    this.currentMode = opts.mode || (opts.continuous ? 'auto_listen' : 'manual');
    this.currentContinuous = Boolean(
      opts.continuous ?? (this.currentMode === 'auto_listen' || this.currentMode === 'wake_word')
    );
    this.currentWakePhrase = opts.wakePhrase || 'Hey Sheikh';
    this.currentSilenceSubmitMs = opts.silenceSubmitMs ?? 1150;
    this.wakeWordWaiting = this.currentMode === 'wake_word';

    this.activeCommandId = createVoiceCommandId();
    voiceDiagnosticsStore.setActiveCommandId(this.activeCommandId);

    if (!navigator.mediaDevices?.getUserMedia) {
      this.status = 'unsupported';
      this.permissionState = 'unsupported';
      this.errorMessage = 'Microphone capture is not supported in this browser.';
      voiceDiagnosticsStore.setStage('ERROR', this.errorMessage, this.activeCommandId);
      voiceDiagnosticsStore.record({
        event: 'error',
        stage: 'ERROR',
        commandId: this.activeCommandId,
        detail: this.errorMessage,
        isError: true,
      });
      this.emit();
      return false;
    }

    if (this.currentMode === 'wake_word' && !this.isSpeechRecognitionSupported()) {
      this.status = 'error';
      this.errorMessage =
        'Local wake-word listening requires Web Speech Recognition, which is unavailable in this browser. Switch to Auto-Listen or Push-to-Talk.';
      voiceDiagnosticsStore.setStage('ERROR', this.errorMessage, this.activeCommandId);
      voiceDiagnosticsStore.record({
        event: 'error',
        stage: 'ERROR',
        commandId: this.activeCommandId,
        detail: this.errorMessage,
        isError: true,
      });
      this.emit();
      return false;
    }

    this.errorMessage = null;
    this.resetUtteranceBuffers();
    this.recordedChunks = [];
    this.speechRecWorking = false;
    this.speechRecFailed = false;
    this.active = true;
    this.bargeInActive = false;
    this.calibrationSamples = 0;
    this.calibrationSum = 0;
    this.noiseFloor = 0.012;
    this.speechDetected = false;
    this.hadSpeechInUtterance = false;
    this.speechConsecutiveMs = 0;
    this.lastVadFrameMs = performance.now();
    this.lastSpeechMs = 0;
    this.consecutiveRestartFailures = 0;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const liveTrack = stream.getAudioTracks().find((t) => t.readyState === 'live' && t.enabled);
      if (!this.active || !liveTrack) {
        stream.getTracks().forEach((t) => t.stop());
        if (this.active) {
          this.cleanupMedia();
          this.status = 'error';
          this.errorMessage = 'Microphone audio track is unavailable or disabled.';
          voiceDiagnosticsStore.setStage('ERROR', this.errorMessage, this.activeCommandId);
          voiceDiagnosticsStore.record({
            event: 'error',
            stage: 'ERROR',
            commandId: this.activeCommandId,
            detail: this.errorMessage,
            isError: true,
          });
          this.emit();
        }
        return false;
      }

      const trackLabel = liveTrack.label || 'Default Microphone Track';
      voiceDiagnosticsStore.setMicTrackLabel(trackLabel);
      voiceDiagnosticsStore.record({
        event: 'mic_initialized',
        stage: 'LISTENING',
        commandId: this.activeCommandId,
        detail: `${trackLabel} (mode=${this.currentMode}, lang=${this.currentLang})`,
      });

      liveTrack.onended = () => {
        if (!this.active) return;
        this.cleanupMedia();
        this.status = 'error';
        this.errorMessage = 'Microphone audio stream stopped unexpectedly.';
        voiceDiagnosticsStore.setStage('ERROR', this.errorMessage, this.activeCommandId);
        voiceDiagnosticsStore.record({
          event: 'error',
          stage: 'ERROR',
          commandId: this.activeCommandId,
          detail: this.errorMessage,
          isError: true,
        });
        this.emit();
      };

      this.permissionState = 'granted';
      this.stream = stream;
      this.setupAudioAnalyser(stream);
      this.setupMediaRecorder(stream);

      this.status = 'listening';
      voiceDiagnosticsStore.setStage('LISTENING', 'Microphone initialized and capturing audio', this.activeCommandId);
      this.emit();

      this.startSpeechRecognitionInstance();
      return true;
    } catch (err: any) {
      const name = String(err?.name || '');
      this.cleanupMedia();
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.status = 'permission_denied';
        this.permissionState = 'denied';
        this.errorMessage =
          'Microphone permission denied. Enable microphone access in your browser settings to use voice commands.';
      } else if (name === 'NotFoundError') {
        this.status = 'error';
        this.errorMessage = 'No microphone device was detected on this device.';
      } else {
        this.status = 'error';
        this.errorMessage = err?.message || 'Unable to access microphone.';
      }
      voiceDiagnosticsStore.setStage('ERROR', this.errorMessage || 'Microphone initialization failed', this.activeCommandId);
      voiceDiagnosticsStore.record({
        event: 'error',
        stage: 'ERROR',
        commandId: this.activeCommandId,
        detail: this.errorMessage || 'Microphone initialization failed',
        isError: true,
      });
      this.emit();
      return false;
    }
  }

  /**
   * Lightweight real-microphone barge-in watcher active ONLY while SHEIKH AI is speaking
   * in continuous/auto-listen mode. Requires sustained human speech above ambient+echo threshold
   * so speaker playback doesn't falsely trigger interruptions.
   */
  async startBargeInWatch(): Promise<boolean> {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) return false;
    if (this.active || this.bargeInActive) return true;
    if (this.permissionState !== 'granted') return false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });
      this.stream = stream;
      this.bargeInActive = true;
      this.bargeInConsecutiveMs = 0;
      this.bargeInLastFrameMs = performance.now();
      this.status = 'barge_in_watch';

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        this.audioCtx = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.7;
        source.connect(analyser);
        this.analyser = analyser;

        const timeBins = new Uint8Array(analyser.fftSize);
        const tickBarge = (now: number) => {
          if (!this.bargeInActive || !this.analyser) return;
          const dt = Math.min(80, Math.max(0, now - this.bargeInLastFrameMs));
          this.bargeInLastFrameMs = now;
          this.analyser.getByteTimeDomainData(timeBins);
          let sumSq = 0;
          for (let i = 0; i < timeBins.length; i++) {
            const norm = (timeBins[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / timeBins.length);
          const threshold = Math.max(0.11, this.noiseFloor * 4.2);
          if (rms > threshold) {
            this.bargeInConsecutiveMs += dt;
            if (this.bargeInConsecutiveMs >= 260) {
              this.stopBargeInWatch();
              this.bargeInListeners.forEach((cb) => cb());
              return;
            }
          } else {
            this.bargeInConsecutiveMs = Math.max(0, this.bargeInConsecutiveMs - dt * 1.4);
          }
          this.rafId = window.requestAnimationFrame(tickBarge);
        };
        this.rafId = window.requestAnimationFrame(tickBarge);
      }
      this.emit();
      return true;
    } catch {
      this.stopBargeInWatch();
      return false;
    }
  }

  stopBargeInWatch() {
    if (!this.bargeInActive) return;
    this.bargeInActive = false;
    this.bargeInConsecutiveMs = 0;
    this.cleanupMedia();
    if (this.status === 'barge_in_watch') {
      this.status = 'idle';
    }
    this.emit();
  }

  private setupAudioAnalyser(stream: MediaStream) {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    this.audioCtx = ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.76;
    source.connect(analyser);
    this.analyser = analyser;

    const freqBins = new Uint8Array(analyser.frequencyBinCount);
    const timeBins = new Uint8Array(analyser.fftSize);

    const tick = () => {
      if (!this.active || !this.analyser) return;
      this.analyser.getByteFrequencyData(freqBins);
      this.analyser.getByteTimeDomainData(timeBins);

      let sumSq = 0;
      for (let i = 0; i < timeBins.length; i++) {
        const norm = (timeBins[i] - 128) / 128;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / timeBins.length);

      // Ambient noise-floor calibration during the first ~24 frames (~400ms)
      if (this.calibrationSamples < 24) {
        this.calibrationSamples += 1;
        this.calibrationSum += rms;
        this.noiseFloor = Math.max(0.008, Math.min(0.06, this.calibrationSum / this.calibrationSamples));
      } else if (!this.speechDetected) {
        this.noiseFloor = this.noiseFloor * 0.992 + Math.min(0.06, rms) * 0.008;
      }

      const speechThreshold = Math.max(0.014, this.noiseFloor * 1.75);
      const isVoiceNow = rms > speechThreshold;
      const now = performance.now();
      const dt = Math.min(80, Math.max(0, now - this.lastVadFrameMs));
      this.lastVadFrameMs = now;

      if (isVoiceNow) {
        this.speechConsecutiveMs += dt;
        this.lastSpeechMs = now;
        // Require >=110ms of sustained vocal energy above ambient floor
        if (this.speechConsecutiveMs >= 110) {
          this.speechDetected = true;
          this.hadSpeechInUtterance = true;
          if (this.status === 'listening') {
            this.status = 'speech_detected';
          }
        }
      } else {
        this.speechConsecutiveMs = Math.max(0, this.speechConsecutiveMs - dt * 1.5);
        if (this.speechDetected && !this.interimTranscript && now - this.lastSpeechMs > 360) {
          this.speechDetected = false;
          if (this.status === 'speech_detected') {
            this.status = 'listening';
          }
        }
      }

      // Speech-end VAD auto-submit & anti-stall watchdog (never freeze in SPEECH_DETECTED after user stops talking)
      if (
        this.hadSpeechInUtterance &&
        !this.utteranceCommitted &&
        this.currentMode !== 'push_to_talk' &&
        now - this.lastSpeechMs > this.currentSilenceSubmitMs
      ) {
        if (this.gotResultThisUtterance && normalizePhrase(this.interimTranscript)) {
          this.hadSpeechInUtterance = false;
          this.finalizeInterimAfterSilence(this.interimTranscript);
          return;
        }
        if (
          (!this.gotResultThisUtterance || !this.speechRecWorking || this.speechRecFailed) &&
          this.currentMode !== 'wake_word' &&
          this.mediaRecorder &&
          this.mediaRecorder.state === 'recording'
        ) {
          this.hadSpeechInUtterance = false;
          this.stop(true);
          return;
        }
        if (now - this.lastSpeechMs > this.currentSilenceSubmitMs + 1000 && !normalizePhrase(this.interimTranscript)) {
          this.hadSpeechInUtterance = false;
          this.speechDetected = false;
          if (this.status === 'speech_detected') {
            this.status = 'listening';
          }
        }
      }

      this.inputLevel = Math.min(1, Math.max(0, (rms - this.noiseFloor * 0.6) * 4.5));
      this.frequencyData = new Uint8Array(freqBins);
      this.emit();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  /**
   * Seamlessly switches the active speech recognition language mid-conversation
   * without tearing down the microphone MediaStream.
   */
  setLanguage(lang: string) {
    const clean = (lang || 'en-IN').trim();
    if (this.currentLang === clean) return;
    this.currentLang = clean;
    if (this.active && this.recognition) {
      this.consecutiveRestartFailures = 0;
      this.scheduleRecognitionRestart(80);
    }
  }

  private setupMediaRecorder(stream: MediaStream) {
    if (typeof MediaRecorder === 'undefined') {
      this.mediaRecorder = null;
      return;
    }
    try {
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      this.recordedMimeType = (mimeType || recorder.mimeType || 'audio/webm').split(';')[0];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.recordedChunks.push(ev.data);
        }
      };
      recorder.start(250);
      this.mediaRecorder = recorder;
    } catch {
      this.mediaRecorder = null;
    }
  }

  private finalizeInterimAfterSilence(candidateRaw: string) {
    if (!this.active || this.utteranceCommitted) return;
    const candidate = collapseSpeechStutter(candidateRaw);
    if (!candidate || !normalizePhrase(candidate)) return;

    if (this.currentMode === 'wake_word') {
      const check = extractAfterWakePhrase(candidate, this.currentWakePhrase);
      if (check.matched && check.command) {
        this.status = 'transcribing';
        this.emit();
        this.commitUtterance(check.command);
      } else if (Date.now() < this.wakeTriggeredUntil) {
        this.status = 'transcribing';
        this.emit();
        this.commitUtterance(candidate);
      }
      return;
    }

    this.status = 'transcribing';
    this.emit();
    this.commitUtterance(candidate);
  }

  private startSpeechRecognitionInstance() {
    if (this.speechRecFailed || !this.active) return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      this.speechRecFailed = true;
      this.emit();
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = this.currentContinuous;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.lang = this.currentLang;

      this.finalSegmentsByIndex.clear();
      this.lastInterimNorm = '';

      rec.onresult = (event: any) => {
        if (!this.active || this.utteranceCommitted) return;
        this.consecutiveRestartFailures = 0;

        // Scan from index 0 so earlier results finalized after resultIndex advancement are never dropped
        const reconstructed = reconstructSpeechResults(
          event.results,
          0,
          this.finalSegmentsByIndex
        );

        const combined = reconstructed.combinedText;
        const combinedNorm = normalizePhrase(combined);
        if (combinedNorm) {
          this.speechRecWorking = true;
          this.speechRecFailed = false;
          this.gotResultThisUtterance = true;
        }

        // Replace displayed interim transcript cleanly (never append duplicate hypotheses)
        this.interimTranscript = combined;

        if (combinedNorm && (this.status === 'listening' || this.status === 'speech_detected')) {
          this.speechDetected = true;
          if (this.status === 'listening') {
            this.status = 'speech_detected';
            voiceDiagnosticsStore.setStage('SPEECH_DETECTED', 'Speech detected by recognizer', this.activeCommandId);
          }
        }

        if (this.currentMode === 'wake_word') {
          const wakeActiveWindow = Date.now() < this.wakeTriggeredUntil;
          if (!wakeActiveWindow) {
            const check = extractAfterWakePhrase(combined, this.currentWakePhrase);
            if (check.matched) {
              this.wakeWordWaiting = false;
              this.wakeTriggeredUntil = Date.now() + 9000;
              if (reconstructed.finalText && !reconstructed.interimText && check.command) {
                this.commitUtterance(check.command);
                return;
              }
              this.interimTranscript = check.command || '';
              this.emit();
              return;
            }
            this.wakeWordWaiting = true;
            this.emit();
            return;
          }
        }

        this.emit();

        // Case 1: Recognizer emitted genuine isFinal with no active trailing interim word
        if (reconstructed.finalText && !reconstructed.interimText && reconstructed.hasNewFinal) {
          let toEmit = reconstructed.finalText;
          if (this.currentMode === 'wake_word') {
            const stripped = extractAfterWakePhrase(toEmit, this.currentWakePhrase);
            if (stripped.matched) toEmit = stripped.command;
            this.wakeTriggeredUntil = 0;
            this.wakeWordWaiting = true;
          }
          if (toEmit && normalizePhrase(toEmit)) {
            this.status = 'transcribing';
            this.emit();
            this.commitUtterance(toEmit);
            return;
          }
        }

        // Case 2: Non-final or mixed hypothesis — ONLY reset silence timer if normalized text ACTUALLY CHANGED!
        // This directly fixes the Android/Chrome loop where duplicate onresult("hello") kept resetting the timer forever.
        if (combinedNorm && this.currentMode !== 'push_to_talk') {
          const textActuallyChanged = combinedNorm !== this.lastInterimNorm;
          if (textActuallyChanged) {
            this.lastInterimNorm = combinedNorm;
            voiceDiagnosticsStore.record({
              event: 'interim_received',
              stage: 'SPEECH_DETECTED',
              commandId: this.activeCommandId,
              detail: combined,
            });

            if (this.silenceTimer !== null) {
              window.clearTimeout(this.silenceTimer);
              this.silenceTimer = null;
            }
            this.silenceTimer = window.setTimeout(() => {
              this.silenceTimer = null;
              this.finalizeInterimAfterSilence(this.interimTranscript);
            }, this.currentSilenceSubmitMs);

            // Start max-utterance safeguard once per speech turn so continuous background chatter cannot stall submission
            if (this.maxUtteranceTimer === null) {
              this.maxUtteranceTimer = window.setTimeout(() => {
                this.maxUtteranceTimer = null;
                this.finalizeInterimAfterSilence(this.interimTranscript);
              }, 7500);
            }
          }
        }
      };

      rec.onerror = (event: any) => {
        if (!this.active) return;
        const errCode = String(event?.error || '');
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
            this.speechRecFailed = true;
            this.speechRecWorking = false;
            this.emit();
            return;
          }
          this.errorMessage =
            'Microphone permission was denied. Allow microphone access in browser settings.';
          this.status = 'permission_denied';
          this.permissionState = 'denied';
          this.cleanupMedia();
          voiceDiagnosticsStore.setStage('ERROR', this.errorMessage, this.activeCommandId);
          voiceDiagnosticsStore.record({
            event: 'error',
            stage: 'ERROR',
            commandId: this.activeCommandId,
            detail: this.errorMessage,
            isError: true,
          });
          this.emit();
          return;
        }
        if (errCode === 'network' || errCode === 'audio-capture') {
          if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
            this.speechRecFailed = true;
            this.speechRecWorking = false;
            this.emit();
            return;
          }
          this.errorMessage = 'Speech recognition service error. Please check your microphone and network.';
          this.status = 'error';
          this.cleanupMedia();
          voiceDiagnosticsStore.setStage('ERROR', this.errorMessage, this.activeCommandId);
          voiceDiagnosticsStore.record({
            event: 'error',
            stage: 'ERROR',
            commandId: this.activeCommandId,
            detail: this.errorMessage,
            isError: true,
          });
          this.emit();
          return;
        }
        if (errCode === 'no-speech' || errCode === 'aborted') {
          if (this.currentContinuous && this.active && !this.speechRecFailed) {
            this.scheduleRecognitionRestart();
          } else if (!this.mediaRecorder || this.mediaRecorder.state !== 'recording') {
            this.stop(false);
          }
        }
      };

      rec.onend = () => {
        if (!this.active || this.utteranceCommitted) return;
        const pending = collapseSpeechStutter(this.interimTranscript);
        const isUsablePending = this.speechRecWorking && Boolean(normalizePhrase(pending));

        if (isUsablePending) {
          if (this.currentMode === 'wake_word') {
            const check = extractAfterWakePhrase(pending, this.currentWakePhrase);
            if (check.matched && check.command) {
              this.status = 'transcribing';
              this.emit();
              this.commitUtterance(check.command);
              return;
            }
          } else {
            this.status = 'transcribing';
            this.emit();
            this.commitUtterance(pending);
            return;
          }
        }

        if (this.currentContinuous && this.active && !this.speechRecFailed) {
          this.scheduleRecognitionRestart();
        }
      };

      this.recognition = rec;
      rec.start();
      voiceDiagnosticsStore.record({
        event: 'speech_rec_started',
        stage: 'LISTENING',
        commandId: this.activeCommandId,
        detail: `Web SpeechRecognition started (${this.currentLang}, continuous=${this.currentContinuous})`,
      });
    } catch {
      this.speechRecFailed = true;
      if (this.mediaRecorder) {
        this.emit();
      }
    }
  }

  private scheduleRecognitionRestart(overrideDelayMs?: number) {
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
    }
    this.consecutiveRestartFailures += 1;
    if (this.consecutiveRestartFailures > 10 && !this.mediaRecorder) {
      this.errorMessage =
        'Browser speech recognition repeatedly interrupted. Click Enable Voice or use Push-to-Talk to retry.';
      this.status = 'error';
      this.cleanupMedia();
      voiceDiagnosticsStore.setStage('ERROR', this.errorMessage, this.activeCommandId);
      voiceDiagnosticsStore.record({
        event: 'error',
        stage: 'ERROR',
        commandId: this.activeCommandId,
        detail: this.errorMessage,
        isError: true,
      });
      this.emit();
      return;
    }
    const backoffDelay =
      typeof overrideDelayMs === 'number'
        ? overrideDelayMs
        : Math.min(2000, 240 * Math.pow(1.45, Math.min(5, this.consecutiveRestartFailures - 1)));
    this.restartTimer = window.setTimeout(() => {
      this.restartTimer = null;
      if (!this.active || this.utteranceCommitted) return;
      if (this.recognition) {
        try {
          this.recognition.onresult = null;
          this.recognition.onerror = null;
          this.recognition.onend = null;
          this.recognition.abort();
        } catch {}
        this.recognition = null;
      }
      this.startSpeechRecognitionInstance();
    }, backoffDelay);
  }

  private async transcribeRecordedAudio(chunks: Blob[], mimeType: string) {
    const commandId = this.activeCommandId || createVoiceCommandId();
    if (chunks.length === 0) {
      this.status = 'idle';
      this.interimTranscript = '';
      voiceDiagnosticsStore.setStage('IDLE', 'Audio buffer empty — nothing to transcribe', commandId);
      this.emit();
      return;
    }
    const blob = new Blob(chunks, { type: mimeType });
    if (blob.size < 1200) {
      this.status = 'idle';
      this.interimTranscript = '';
      voiceDiagnosticsStore.setStage('IDLE', 'Captured audio too short (<1.2KB)', commandId);
      this.emit();
      return;
    }

    this.status = 'transcribing';
    this.interimTranscript = '';
    voiceDiagnosticsStore.setStage('TRANSCRIBING', 'Sending captured audio to Gemini STT', commandId);
    this.emit();

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 16000);
    try {
      const audioBase64 = await blobToBase64(blob);
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/voice/transcribe', {
        method: 'POST',
        credentials: 'include',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          audioBase64,
          mimeType,
          languageHint: this.currentLang || 'auto',
        }),
      });
      voiceDiagnosticsStore.record({
        event: 'backend_http_status',
        stage: 'TRANSCRIBING',
        commandId,
        detail: `/api/voice/transcribe -> HTTP ${res.status}`,
        httpStatus: res.status,
        isError: !res.ok,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || `Voice transcription failed (HTTP ${res.status}).`);
      }
      const rawTranscript = String(json?.transcript || '').trim();
      const transcript =
        /^\[?(silence|no speech|inaudible|blank_audio)\]?$/i.test(rawTranscript) ||
        /^\d{1,2}:\d{2}(\s*[-–]\s*\d{1,2}:\d{2})?$/.test(rawTranscript)
          ? ''
          : collapseSpeechStutter(rawTranscript);
      this.status = 'idle';
      this.interimTranscript = '';
      if (!transcript) {
        this.errorMessage = 'No clear speech was detected. Please speak again.';
        voiceDiagnosticsStore.setStage('ERROR', this.errorMessage, commandId);
        voiceDiagnosticsStore.record({
          event: 'error',
          stage: 'TRANSCRIBING',
          commandId,
          detail: this.errorMessage,
          isError: true,
        });
      }
      this.emit();
      if (transcript) {
        this.utteranceCommitted = false;
        this.commitUtterance(transcript);
      }
    } catch (err: any) {
      this.status = 'error';
      this.interimTranscript = '';
      const errMsg: string =
        err?.name === 'AbortError'
          ? 'Voice transcription timed out after 16 seconds. Please try speaking again.'
          : err?.message || 'Unable to transcribe voice recording.';
      this.errorMessage = errMsg;
      voiceDiagnosticsStore.setStage('ERROR', errMsg, commandId);
      voiceDiagnosticsStore.record({
        event: 'error',
        stage: 'TRANSCRIBING',
        commandId,
        detail: errMsg,
        isError: true,
      });
      this.emit();
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  private cleanupMedia() {
    this.active = false;
    this.bargeInActive = false;
    this.speechDetected = false;
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.silenceTimer !== null) {
      window.clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
    if (this.maxUtteranceTimer !== null) {
      window.clearTimeout(this.maxUtteranceTimer);
      this.maxUtteranceTimer = null;
    }
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.recognition) {
      try {
        this.recognition.onresult = null;
        this.recognition.onerror = null;
        this.recognition.onend = null;
        this.recognition.abort();
      } catch {}
      this.recognition = null;
    }
    if (this.mediaRecorder) {
      try {
        if (this.mediaRecorder.state !== 'inactive') {
          this.mediaRecorder.stop();
        }
      } catch {}
      this.mediaRecorder = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => {
        try {
          track.onended = null;
          track.stop();
        } catch {}
      });
      this.stream = null;
    }
    if (this.audioCtx) {
      if (this.audioCtx.state !== 'closed') {
        this.audioCtx.close().catch(() => {});
      }
      this.audioCtx = null;
    }
    this.analyser = null;
    this.inputLevel = 0;
    this.frequencyData = null;
  }

  stop(submitRecording = true) {
    const wasListening =
      this.active && (this.status === 'listening' || this.status === 'speech_detected');
    const recorder = this.mediaRecorder;
    const shouldTranscribe =
      submitRecording &&
      wasListening &&
      !this.gotResultThisUtterance &&
      (this.hadSpeechInUtterance || this.speechRecFailed || !this.speechRecWorking) &&
      !(!this.hadSpeechInUtterance && !this.speechRecFailed && !normalizePhrase(this.interimTranscript)) &&
      recorder &&
      recorder.state === 'recording';

    if (shouldTranscribe) {
      const mimeType = this.recordedMimeType;
      let handledStop = false;
      const runTranscribe = () => {
        if (handledStop) return;
        handledStop = true;
        const finalChunks = [...this.recordedChunks];
        this.recordedChunks = [];
        this.transcribeRecordedAudio(finalChunks, mimeType);
      };
      this.status = 'transcribing';
      this.speechDetected = false;
      this.hadSpeechInUtterance = false;
      this.interimTranscript = '';
      voiceDiagnosticsStore.setStage('TRANSCRIBING', 'Transcribing captured speech via Gemini');
      this.emit();
      recorder.onstop = runTranscribe;
      window.setTimeout(runTranscribe, 850);
      this.cleanupMedia();
      return;
    }

    const pendingText =
      submitRecording &&
      wasListening &&
      this.speechRecWorking &&
      !this.utteranceCommitted &&
      this.interimTranscript
        ? collapseSpeechStutter(this.interimTranscript)
        : '';

    this.recordedChunks = [];
    this.cleanupMedia();
    this.finalSegmentsByIndex.clear();
    this.interimTranscript = '';
    this.lastInterimNorm = '';
    this.wakeWordWaiting = false;
    if (
      this.status === 'listening' ||
      this.status === 'speech_detected' ||
      this.status === 'barge_in_watch'
    ) {
      this.status = 'idle';
    }
    this.emit();

    if (pendingText && normalizePhrase(pendingText)) {
      this.commitUtterance(pendingText);
    }
  }

  clearError() {
    this.errorMessage = null;
    if (this.status !== 'listening' && this.status !== 'transcribing') {
      this.status = 'idle';
      voiceDiagnosticsStore.setStage('IDLE', 'Voice error cleared');
    }
    this.emit();
  }
}

export const browserVoiceInput = new BrowserVoiceInputService();

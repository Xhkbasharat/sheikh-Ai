import {
  LiveSessionStatus,
  LiveVoiceName,
  VoiceLanguageCode,
  VoiceTranscriptEntry,
  MemoryItem,
} from '../types/database';

export interface LiveSessionOptions {
  voiceName: LiveVoiceName;
  language: VoiceLanguageCode;
  userName: string;
  tone: string;
  memories: MemoryItem[];
  history: Array<{ role: string; text: string }>;
  playbackRate?: number;
  outputVolume?: number;
  authToken?: string | null;
}

export interface LiveAudioState {
  status: LiveSessionStatus;
  isMuted: boolean;
  isPaused: boolean;
  micPermission: 'unknown' | 'granted' | 'denied' | 'unavailable';
  error: string | null;
  errorRetryable: boolean;
  sessionExpiresAt: number | null;
  activeVoice: LiveVoiceName;
  activeLanguage: VoiceLanguageCode;
  inputLevel: number;
  outputLevel: number;
  frequencyData: Uint8Array | null;
  transcript: VoiceTranscriptEntry[];
  liveInputDraft: string;
  liveOutputDraft: string;
  reconnectAttempt: number;
}

type StateListener = (state: LiveAudioState) => void;
type TurnCompletedCallback = (
  userText: string,
  assistantText: string,
  language: VoiceLanguageCode
) => void;

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function downsampleTo16kHz(buffer: Float32Array, sourceRate: number): Int16Array {
  const targetRate = 16000;
  if (sourceRate === targetRate) {
    const out = new Int16Array(buffer.length);
    for (let i = 0; i < buffer.length; i++) {
      const s = Math.max(-1, Math.min(1, buffer[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = sourceRate / targetRate;
  const newLength = Math.max(1, Math.floor(buffer.length / ratio));
  const result = new Int16Array(newLength);

  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = buffer[idx] ?? 0;
    const s1 = buffer[Math.min(idx + 1, buffer.length - 1)] ?? s0;
    const interpolated = s0 + (s1 - s0) * frac;
    const clamped = Math.max(-1, Math.min(1, interpolated));
    result[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return result;
}

class LiveAudioController {
  private state: LiveAudioState = {
    status: 'disconnected',
    isMuted: false,
    isPaused: false,
    micPermission: 'unknown',
    error: null,
    errorRetryable: true,
    sessionExpiresAt: null,
    activeVoice: 'Charon',
    activeLanguage: 'en',
    inputLevel: 0,
    outputLevel: 0,
    frequencyData: null,
    transcript: [],
    liveInputDraft: '',
    liveOutputDraft: '',
    reconnectAttempt: 0,
  };

  private listeners = new Set<StateListener>();
  private turnCallbacks = new Set<TurnCompletedCallback>();

  private ws: WebSocket | null = null;
  private sessionToken: string | null = null;
  private lastOptions: LiveSessionOptions | null = null;
  private intentionalStop = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  // Input Audio (16kHz PCM capture — strictly scoped to active session)
  private mediaStream: MediaStream | null = null;
  private inputAudioCtx: AudioContext | null = null;
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private inputProcessor: ScriptProcessorNode | null = null;
  private inputMuteGain: GainNode | null = null;
  private inputBins = new Uint8Array(64);

  // Output Audio (24kHz PCM gapless playback + real AnalyserNode)
  private outputAudioCtx: AudioContext | null = null;
  private outputGain: GainNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private outputFreqBins = new Uint8Array(64);
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private meterAnimId: number | null = null;

  private playbackRate = 1.0;
  private outputVolume = 0.9;

  // Transcript turn accumulators & interruption suppression
  private currentUserTurnText = '';
  private currentAssistantTurnText = '';
  private suppressTurnAudio = false;

  public getState(): LiveAudioState {
    return this.state;
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onTurnCompleted(cb: TurnCompletedCallback): () => void {
    this.turnCallbacks.add(cb);
    return () => {
      this.turnCallbacks.delete(cb);
    };
  }

  private emit(patch: Partial<LiveAudioState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l(this.state));
  }

  public isAudioCaptureSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
      Boolean(window.AudioContext || (window as any).webkitAudioContext)
    );
  }

  public setOutputVolume(volume: number) {
    this.outputVolume = Math.max(0, Math.min(1.5, volume));
    if (this.outputGain && this.outputAudioCtx) {
      this.outputGain.gain.setValueAtTime(this.outputVolume, this.outputAudioCtx.currentTime);
    }
  }

  public setPlaybackRate(rate: number) {
    this.playbackRate = Math.max(0.75, Math.min(1.5, rate));
    this.activeSources.forEach((src) => {
      try {
        src.playbackRate.value = this.playbackRate;
      } catch {}
    });
  }

  public clearTranscript() {
    this.currentUserTurnText = '';
    this.currentAssistantTurnText = '';
    this.emit({ transcript: [], liveInputDraft: '', liveOutputDraft: '' });
  }

  public async startSession(options: LiveSessionOptions): Promise<void> {
    this.intentionalStop = false;
    this.clearReconnectTimer();
    this.lastOptions = options;

    if (typeof options.outputVolume === 'number') {
      this.outputVolume = options.outputVolume;
    }
    if (typeof options.playbackRate === 'number') {
      this.playbackRate = options.playbackRate;
    }

    // Close any prior socket/mic cleanly before starting
    await this.teardownConnectionOnly();

    this.emit({
      status: 'connecting',
      error: null,
      errorRetryable: true,
      isMuted: false,
      isPaused: false,
      activeVoice: options.voiceName,
      activeLanguage: options.language,
      reconnectAttempt: 0,
    });

    try {
      // 1. Acquire microphone ONLY when starting an active voice session
      await this.initMicCapture();

      // 2. Initialize 24kHz output audio graph
      this.initOutputAudio();

      // 3. Authenticate short-lived server session token (GEMINI_API_KEY stays strictly on backend)
      await this.openLiveWebSocket(options);
    } catch (err: any) {
      this.stopMicCapture();
      const message = err?.message || 'Unable to start live voice session.';
      this.emit({
        status: 'error',
        error: message,
        errorRetryable: !message.includes('denied') && !message.includes('GEMINI_API_KEY'),
      });
    }
  }

  private async initMicCapture(): Promise<void> {
    if (!this.isAudioCaptureSupported()) {
      this.emit({ micPermission: 'unavailable' });
      throw new Error(
        'Audio capture APIs are unavailable in this browser. Use the text input below to continue.'
      );
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      this.mediaStream = stream;
      this.emit({ micPermission: 'granted' });

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: 16000 });
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      this.inputAudioCtx = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const muteGain = ctx.createGain();
      muteGain.gain.value = 0; // Zero output gain prevents local mic loopback/echo

      processor.onaudioprocess = (event) => {
        const inputData = event.inputBuffer.getChannelData(0);

        // Compute real RMS input level
        let sumSq = 0;
        for (let i = 0; i < inputData.length; i++) {
          sumSq += inputData[i] * inputData[i];
        }
        const rms = Math.sqrt(sumSq / inputData.length);
        const normalizedLevel = Math.min(1, rms * 4.5);

        if (this.state.isMuted || this.state.isPaused) {
          this.inputBins.fill(0);
          if (this.state.inputLevel !== 0) {
            this.emit({ inputLevel: 0 });
          }
          return;
        }

        // Populate 64 real-time amplitude buckets from mic PCM window when listening
        const step = Math.max(1, Math.floor(inputData.length / 64));
        for (let b = 0; b < 64; b++) {
          let peak = 0;
          const start = b * step;
          for (let j = 0; j < step; j++) {
            const val = Math.abs(inputData[start + j] || 0);
            if (val > peak) peak = val;
          }
          this.inputBins[b] = Math.min(255, Math.round(peak * 420));
        }

        if (this.state.status === 'listening' || this.state.status === 'connected') {
          this.emit({
            inputLevel: normalizedLevel,
            frequencyData: new Uint8Array(this.inputBins),
          });
        } else {
          this.emit({ inputLevel: normalizedLevel });
        }

        // Stream 16kHz PCM over active WebSocket
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          const pcm16 = downsampleTo16kHz(inputData, ctx.sampleRate);
          const base64 = uint8ArrayToBase64(
            new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength)
          );
          this.ws.send(JSON.stringify({ type: 'audio', data: base64 }));
        }
      };

      source.connect(processor);
      processor.connect(muteGain);
      muteGain.connect(ctx.destination);

      this.inputSource = source;
      this.inputProcessor = processor;
      this.inputMuteGain = muteGain;
    } catch (err: any) {
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.emit({ micPermission: 'denied' });
        throw new Error(
          'Microphone permission was denied. Grant microphone access in your browser settings or use Text Fallback mode below.'
        );
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        this.emit({ micPermission: 'unavailable' });
        throw new Error(
          'No microphone device detected. Connect a microphone or use Text Fallback mode below.'
        );
      }
      throw new Error(`Microphone initialization failed: ${err?.message || 'Unknown audio error'}`);
    }
  }

  private stopMicCapture() {
    if (this.inputProcessor) {
      try {
        this.inputProcessor.disconnect();
        this.inputProcessor.onaudioprocess = null;
      } catch {}
      this.inputProcessor = null;
    }
    if (this.inputSource) {
      try {
        this.inputSource.disconnect();
      } catch {}
      this.inputSource = null;
    }
    if (this.inputMuteGain) {
      try {
        this.inputMuteGain.disconnect();
      } catch {}
      this.inputMuteGain = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      this.mediaStream = null;
    }
    if (this.inputAudioCtx) {
      try {
        this.inputAudioCtx.close();
      } catch {}
      this.inputAudioCtx = null;
    }
    this.inputBins.fill(0);
    this.emit({ inputLevel: 0 });
  }

  private initOutputAudio() {
    if (!this.outputAudioCtx || this.outputAudioCtx.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: 24000 });
      const gain = ctx.createGain();
      gain.gain.value = this.outputVolume;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;

      gain.connect(analyser);
      analyser.connect(ctx.destination);

      this.outputAudioCtx = ctx;
      this.outputGain = gain;
      this.outputAnalyser = analyser;
      this.outputFreqBins = new Uint8Array(analyser.frequencyBinCount);
    }

    if (this.outputAudioCtx.state === 'suspended') {
      this.outputAudioCtx.resume().catch(() => {});
    }

    this.startOutputMeterLoop();
  }

  private startOutputMeterLoop() {
    if (this.meterAnimId !== null) return;
    const tick = () => {
      if (this.outputAnalyser && this.activeSources.size > 0) {
        this.outputAnalyser.getByteFrequencyData(this.outputFreqBins);
        let sum = 0;
        for (let i = 0; i < this.outputFreqBins.length; i++) {
          sum += this.outputFreqBins[i];
        }
        const avgLevel = Math.min(1, sum / (this.outputFreqBins.length * 140));
        this.emit({
          outputLevel: avgLevel,
          frequencyData: new Uint8Array(this.outputFreqBins),
        });
      } else if (this.state.outputLevel > 0) {
        this.emit({ outputLevel: 0 });
      }
      this.meterAnimId = requestAnimationFrame(tick);
    };
    this.meterAnimId = requestAnimationFrame(tick);
  }

  private stopOutputMeterLoop() {
    if (this.meterAnimId !== null) {
      cancelAnimationFrame(this.meterAnimId);
      this.meterAnimId = null;
    }
  }

  private playPcm24kChunk(base64Data: string) {
    if (!this.outputAudioCtx || !this.outputGain) {
      this.initOutputAudio();
    }
    const ctx = this.outputAudioCtx;
    const gain = this.outputGain;
    if (!ctx || !gain) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const bytes = base64ToUint8Array(base64Data);
    const pcm16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    if (pcm16.length === 0) return;

    const float32 = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i++) {
      float32[i] = pcm16[i] / 32768.0;
    }

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = this.playbackRate;
    source.connect(gain);

    if (this.nextStartTime < ctx.currentTime) {
      this.nextStartTime = ctx.currentTime + 0.015;
    }
    const startAt = this.nextStartTime;
    const effectiveDuration = buffer.duration / this.playbackRate;
    this.nextStartTime = startAt + effectiveDuration;

    this.activeSources.add(source);
    if (this.state.status !== 'speaking' && !this.state.isPaused) {
      this.emit({ status: 'speaking' });
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.state.status === 'speaking') {
        this.emit({
          status: this.state.isPaused ? 'paused' : this.state.isMuted ? 'connected' : 'listening',
          outputLevel: 0,
        });
      }
    };

    source.start(startAt);
  }

  public interruptSpeech(fromServer = false) {
    if (!fromServer) {
      this.suppressTurnAudio = true;
    } else {
      this.suppressTurnAudio = false;
    }

    this.activeSources.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {}
    });
    this.activeSources.clear();
    if (this.outputAudioCtx) {
      this.nextStartTime = this.outputAudioCtx.currentTime;
    } else {
      this.nextStartTime = 0;
    }

    // Commit interrupted assistant draft if any
    if (this.currentAssistantTurnText.trim()) {
      this.commitAssistantTurn(this.currentAssistantTurnText.trim(), true);
      this.currentAssistantTurnText = '';
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.emit({
        status: this.state.isPaused ? 'paused' : this.state.isMuted ? 'connected' : 'listening',
        outputLevel: 0,
        liveOutputDraft: '',
      });
    }
  }

  private async openLiveWebSocket(options: LiveSessionOptions): Promise<void> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.authToken) {
      headers.Authorization = `Bearer ${options.authToken}`;
    }
    const res = await fetch('/api/live/session', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        voiceName: options.voiceName,
        language: options.language,
        userName: options.userName,
        tone: options.tone,
        memories: options.memories,
        history: options.history,
      }),
    });

    const data = await res.json();
    if (!res.ok || !data.sessionToken) {
      throw new Error(data.error || `Failed to create live voice session (HTTP ${res.status}).`);
    }

    this.sessionToken = data.sessionToken;
    this.emit({ sessionExpiresAt: data.expiresAt || null });

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/api/live?token=${encodeURIComponent(data.sessionToken)}`;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      let settled = false;

      ws.onopen = () => {
        // Wait for session_ready from Gemini Live upstream
        this.startPingLoop();
      };

      ws.onmessage = (event) => {
        let msg: any;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'session_ready') {
          this.suppressTurnAudio = false;
          if (!settled) {
            settled = true;
            resolve();
          }
          this.emit({
            status: this.state.isMuted ? 'connected' : 'listening',
            error: null,
            reconnectAttempt: 0,
            sessionExpiresAt: msg.expiresAt || this.state.sessionExpiresAt,
          });
        } else if (msg.type === 'audio' && msg.data) {
          if (!this.suppressTurnAudio) {
            this.playPcm24kChunk(msg.data);
          }
        } else if (msg.type === 'input_transcript' && msg.text) {
          this.suppressTurnAudio = false;
          this.currentUserTurnText += msg.text;
          this.emit({ liveInputDraft: this.currentUserTurnText.trim() });
        } else if (msg.type === 'output_transcript' && msg.text) {
          if (this.suppressTurnAudio) return;
          // Once assistant starts outputting, finalize pending user turn if present
          if (this.currentUserTurnText.trim()) {
            this.commitUserTurn(this.currentUserTurnText.trim());
            this.currentUserTurnText = '';
          }
          this.currentAssistantTurnText += msg.text;
          this.emit({
            liveInputDraft: '',
            liveOutputDraft: this.currentAssistantTurnText.trim(),
          });
        } else if (msg.type === 'interrupted') {
          this.interruptSpeech(true);
        } else if (msg.type === 'turn_complete') {
          const wasSuppressed = this.suppressTurnAudio;
          this.suppressTurnAudio = false;
          if (this.currentUserTurnText.trim()) {
            this.commitUserTurn(this.currentUserTurnText.trim());
            this.currentUserTurnText = '';
          }
          if (!wasSuppressed && this.currentAssistantTurnText.trim()) {
            this.commitAssistantTurn(this.currentAssistantTurnText.trim(), false);
          }
          this.currentAssistantTurnText = '';
          this.emit({ liveInputDraft: '', liveOutputDraft: '' });
          if (this.activeSources.size === 0 && !this.state.isPaused) {
            this.emit({ status: this.state.isMuted ? 'connected' : 'listening' });
          }
        } else if (msg.type === 'error') {
          const errMsg = msg.error || 'Gemini Live connection error.';
          if (!settled) {
            settled = true;
            reject(new Error(errMsg));
          }
          this.emit({
            status: 'error',
            error: errMsg,
            errorRetryable: msg.retryable !== false,
          });
        } else if (msg.type === 'pong' && msg.expiresAt) {
          this.emit({ sessionExpiresAt: msg.expiresAt });
        } else if (msg.type === 'closed') {
          if (!this.intentionalStop && !this.state.isPaused) {
            this.scheduleReconnect(msg.reason);
          }
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error('WebSocket connection to Gemini Live server failed.'));
        }
      };

      ws.onclose = (ev) => {
        this.stopPingLoop();
        if (!settled) {
          settled = true;
          reject(new Error(ev.reason || 'Live voice WebSocket closed before handshake completed.'));
          return;
        }
        if (!this.intentionalStop && !this.state.isPaused && this.state.errorRetryable) {
          if (ev.code === 4001) {
            this.emit({
              status: 'error',
              error: 'Voice session expired after 30 minutes. Click Reconnect to begin a fresh session.',
              errorRetryable: true,
            });
            this.stopMicCapture();
          } else if (this.state.status !== 'error') {
            this.scheduleReconnect(ev.reason || 'Connection interrupted');
          }
        }
      };
    });
  }

  private commitUserTurn(text: string) {
    const entry: VoiceTranscriptEntry = {
      id: `v_u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      language: this.state.activeLanguage,
    };
    this.emit({
      transcript: [...this.state.transcript, entry],
      liveInputDraft: '',
    });
  }

  private commitAssistantTurn(text: string, interrupted: boolean) {
    const lastUser = [...this.state.transcript].reverse().find((t) => t.role === 'user')?.text || '';
    const entry: VoiceTranscriptEntry = {
      id: `v_a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'assistant',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      language: this.state.activeLanguage,
      interrupted,
    };
    this.emit({
      transcript: [...this.state.transcript, entry],
      liveOutputDraft: '',
    });

    if (!interrupted || text.length > 0) {
      this.turnCallbacks.forEach((cb) => cb(lastUser, text, this.state.activeLanguage));
    }
  }

  private startPingLoop() {
    this.stopPingLoop();
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 25_000);
  }

  private stopPingLoop() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleReconnect(reason?: string) {
    if (this.intentionalStop || this.state.isPaused || !this.lastOptions) return;
    const nextAttempt = this.state.reconnectAttempt + 1;
    if (nextAttempt > 3) {
      this.stopMicCapture();
      this.emit({
        status: 'error',
        error: reason
          ? `Lost live voice connection (${reason}). Click Reconnect or switch to Text Fallback.`
          : 'Lost live voice connection after 3 retries.',
        errorRetryable: true,
      });
      return;
    }

    const delayMs = [1200, 2500, 4000][nextAttempt - 1] || 3000;
    this.emit({
      status: 'reconnecting',
      reconnectAttempt: nextAttempt,
      error: `Reconnecting to Gemini Live (attempt ${nextAttempt}/3)...`,
    });

    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(async () => {
      if (this.intentionalStop || this.state.isPaused || !this.lastOptions) return;
      try {
        if (!this.mediaStream) {
          await this.initMicCapture();
        }
        const recentTranscriptHistory = this.state.transcript.slice(-8).map((t) => ({
          role: t.role,
          text: t.text,
        }));
        await this.openLiveWebSocket({
          ...this.lastOptions,
          history: recentTranscriptHistory.length > 0 ? recentTranscriptHistory : this.lastOptions.history,
        });
      } catch (err: any) {
        this.scheduleReconnect(err?.message);
      }
    }, delayMs);
  }

  public muteMic() {
    if (this.state.isMuted) return;
    this.emit({
      isMuted: true,
      inputLevel: 0,
      status:
        this.activeSources.size > 0
          ? 'speaking'
          : this.ws?.readyState === WebSocket.OPEN
          ? 'connected'
          : this.state.status,
    });
  }

  public unmuteMic() {
    if (!this.state.isMuted) return;
    this.emit({
      isMuted: false,
      status:
        this.activeSources.size > 0
          ? 'speaking'
          : this.ws?.readyState === WebSocket.OPEN
          ? 'listening'
          : this.state.status,
    });
  }

  public toggleMute() {
    if (this.state.isMuted) this.unmuteMic();
    else this.muteMic();
  }

  public async pauseSession() {
    if (this.state.status === 'disconnected' || this.state.isPaused) return;
    this.interruptSpeech();
    this.stopMicCapture(); // Privacy guarantee: release mic stream while paused
    this.emit({ isPaused: true, status: 'paused' });
  }

  public async resumeSession(): Promise<void> {
    if (!this.lastOptions) return;
    this.emit({ isPaused: false, error: null });

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        await this.initMicCapture();
        this.emit({ status: this.state.isMuted ? 'connected' : 'listening' });
        return;
      } catch (err: any) {
        this.emit({ status: 'error', error: err?.message || 'Unable to resume microphone.' });
        return;
      }
    }

    // Re-open connection cleanly if socket had expired or closed while paused
    const recentHistory = this.state.transcript.slice(-8).map((t) => ({
      role: t.role,
      text: t.text,
    }));
    await this.startSession({
      ...this.lastOptions,
      history: recentHistory.length > 0 ? recentHistory : this.lastOptions.history,
    });
  }

  public sendTextInSession(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.interruptSpeech(false);
    this.suppressTurnAudio = false;
    this.commitUserTurn(trimmed);
    this.emit({ status: 'thinking' });
    this.ws.send(JSON.stringify({ type: 'text', text: trimmed }));
    return true;
  }

  private async teardownConnectionOnly() {
    this.stopPingLoop();
    this.interruptSpeech();
    this.stopMicCapture();

    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.onmessage = null;
        this.ws.close(1000, 'Session ended');
      } catch {}
      this.ws = null;
    }

    if (this.sessionToken) {
      const tok = this.sessionToken;
      this.sessionToken = null;
      fetch(`/api/live/session?token=${encodeURIComponent(tok)}`, { method: 'DELETE' }).catch(() => {});
    }
  }

  public async endSession() {
    this.intentionalStop = true;
    this.clearReconnectTimer();
    await this.teardownConnectionOnly();
    this.stopOutputMeterLoop();
    if (this.outputAudioCtx) {
      try {
        await this.outputAudioCtx.close();
      } catch {}
      this.outputAudioCtx = null;
      this.outputGain = null;
      this.outputAnalyser = null;
    }
    this.currentUserTurnText = '';
    this.currentAssistantTurnText = '';
    this.emit({
      status: 'disconnected',
      isMuted: false,
      isPaused: false,
      inputLevel: 0,
      outputLevel: 0,
      frequencyData: null,
      sessionExpiresAt: null,
      liveInputDraft: '',
      liveOutputDraft: '',
      reconnectAttempt: 0,
    });
  }
}

export const liveAudioService = new LiveAudioController();

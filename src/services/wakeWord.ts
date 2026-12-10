// Optional Foreground Wake-Word Listener for SHEIKH AI
// Browser sandbox limitation: Web apps CANNOT perform OS-level background wake-word
// detection when tabs are closed or backgrounded. This engine cleanly supports
// foreground-only wake-phrase detection via browser SpeechRecognition when explicitly
// authorized by the user and outside active Gemini Live sessions.

export type WakeWordStatus =
  | 'disabled'
  | 'listening_foreground'
  | 'triggered'
  | 'suspended_for_live_session'
  | 'unsupported'
  | 'permission_denied';

export interface WakeWordState {
  enabled: boolean;
  phrase: string;
  status: WakeWordStatus;
  supported: boolean;
  lastDetectedAt: string | null;
  lastHeardSnippet: string;
  error: string | null;
  capabilityDisclosure: string;
}

type WakeListener = (state: WakeWordState) => void;
type WakeTriggerCallback = (phrase: string) => void;

const CAPABILITY_DISCLOSURE =
  'Foreground-only experimental listener (requires active browser tab & microphone permission). True background / screen-off wake-word detection is unavailable in web browsers and requires a native Android or desktop audio service.';

class WakeWordController {
  private recognition: any = null;
  private listeners = new Set<WakeListener>();
  private triggerCallbacks = new Set<WakeTriggerCallback>();
  private liveSessionActive = false;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;

  private state: WakeWordState = {
    enabled: false,
    phrase: 'Hey Sheikh',
    status: 'disabled',
    supported:
      typeof window !== 'undefined' &&
      Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition),
    lastDetectedAt: null,
    lastHeardSnippet: '',
    error: null,
    capabilityDisclosure: CAPABILITY_DISCLOSURE,
  };

  public getState(): WakeWordState {
    return this.state;
  }

  public subscribe(listener: WakeListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onWakeDetected(cb: WakeTriggerCallback): () => void {
    this.triggerCallbacks.add(cb);
    return () => {
      this.triggerCallbacks.delete(cb);
    };
  }

  private emit(patch: Partial<WakeWordState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l(this.state));
  }

  public setPhrase(phrase: string) {
    const clean = phrase.trim() || 'Hey Sheikh';
    this.emit({ phrase: clean });
  }

  public setLiveSessionActive(active: boolean) {
    this.liveSessionActive = active;
    if (active && this.state.enabled) {
      this.stopRecognizer();
      this.emit({ status: 'suspended_for_live_session' });
    } else if (!active && this.state.enabled) {
      this.startRecognizer();
    }
  }

  public setEnabled(enabled: boolean, phrase?: string) {
    if (phrase) {
      this.emit({ phrase: phrase.trim() || 'Hey Sheikh' });
    }
    if (!enabled) {
      this.stopRecognizer();
      this.emit({ enabled: false, status: 'disabled', error: null });
      return;
    }

    if (!this.state.supported) {
      this.emit({
        enabled: false,
        status: 'unsupported',
        error: 'Browser SpeechRecognition API is not supported in this browser.',
      });
      return;
    }

    this.emit({ enabled: true, error: null });
    if (this.liveSessionActive) {
      this.emit({ status: 'suspended_for_live_session' });
    } else {
      this.startRecognizer();
    }
  }

  private startRecognizer() {
    this.stopRecognizer();
    if (!this.state.enabled || this.liveSessionActive || !this.state.supported) return;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    try {
      const rec = new SpeechRecognition();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';

      rec.onstart = () => {
        this.emit({ status: 'listening_foreground', error: null });
      };

      rec.onresult = (event: any) => {
        const latest = event.results[event.results.length - 1];
        const transcript = String(latest?.[0]?.transcript || '').trim();
        if (!transcript) return;

        this.emit({ lastHeardSnippet: transcript });

        const target = this.state.phrase.toLowerCase();
        const normalized = transcript.toLowerCase();
        if (
          normalized.includes(target) ||
          normalized.includes('hey sheikh') ||
          normalized.includes('hey shaikh') ||
          normalized.includes('ok sheikh')
        ) {
          this.stopRecognizer();
          this.emit({
            status: 'triggered',
            lastDetectedAt: new Date().toLocaleTimeString(),
          });
          this.triggerCallbacks.forEach((cb) => cb(transcript));
        }
      };

      rec.onerror = (event: any) => {
        const errCode = event?.error || 'unknown';
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          this.stopRecognizer();
          this.emit({
            enabled: false,
            status: 'permission_denied',
            error: 'Microphone permission denied for foreground wake-word listener.',
          });
          return;
        }
        if (errCode !== 'aborted' && errCode !== 'no-speech') {
          this.emit({ error: `Wake-word listener notice: ${errCode}` });
        }
      };

      rec.onend = () => {
        if (this.state.enabled && !this.liveSessionActive && this.state.status === 'listening_foreground') {
          this.restartTimer = setTimeout(() => {
            if (this.state.enabled && !this.liveSessionActive) {
              this.startRecognizer();
            }
          }, 400);
        }
      };

      rec.start();
      this.recognition = rec;
    } catch (err: any) {
      this.emit({
        enabled: false,
        status: 'unsupported',
        error: err?.message || 'Unable to start foreground wake-word listener.',
      });
    }
  }

  private stopRecognizer() {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.onerror = null;
        this.recognition.onresult = null;
        this.recognition.stop();
      } catch {}
      this.recognition = null;
    }
  }
}

export const wakeWordService = new WakeWordController();

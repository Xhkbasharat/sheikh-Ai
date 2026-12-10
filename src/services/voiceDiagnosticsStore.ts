// Real-time Developer Voice Pipeline Diagnostics Store
// Strictly records genuine runtime lifecycle events, HTTP statuses, transcripts, and errors. Zero fabricated telemetry.

import type { VoicePipelineState } from '../types/database';

export type VoiceDiagEventType =
  | 'mic_initialized'
  | 'speech_rec_started'
  | 'interim_received'
  | 'final_received'
  | 'command_submitted'
  | 'backend_http_status'
  | 'gemini_request_started'
  | 'gemini_response_received'
  | 'tts_started'
  | 'tts_completed'
  | 'state_transition'
  | 'error';

export interface VoiceDiagEntry {
  id: string;
  ts: number;
  isoTime: string;
  event: VoiceDiagEventType;
  stage: VoicePipelineState;
  commandId: string | null;
  detail: string;
  httpStatus?: number | null;
  latencyMs?: number | null;
  isError?: boolean;
}

export interface VoicePerformanceMetrics {
  commandText: string | null;
  modelUsed: string | null;
  mode: 'fast_route' | 'streamed_answer' | 'classified_plan' | null;
  requestInitMs: number | null;
  contextPrepMs: number | null;
  ttftMs: number | null;
  totalResponseMs: number | null;
  renderMs: number | null;
  ttsGenMs: number | null;
  firstAudibleMs: number | null;
  ttsProvider: 'gemini_tts' | 'web_speech' | null;
  fallbackActive: string | null;
  ttsCooldownUntil: number | null;
  ttsCooldownReason: string | null;
  client429Count: number;
  client503Count: number;
  updatedAt: number | null;
}

export interface VoiceDiagSnapshot {
  currentStage: VoicePipelineState;
  activeCommandId: string | null;
  lastTranscript: string | null;
  lastHttpStatus: number | null;
  lastGeminiLatencyMs: number | null;
  lastError: string | null;
  lastFailedStage: VoicePipelineState | null;
  micTrackLabel: string | null;
  metrics: VoicePerformanceMetrics;
  entries: VoiceDiagEntry[];
}

type DiagListener = (snapshot: VoiceDiagSnapshot) => void;

const MAX_ENTRIES = 80;

function createInitialMetrics(): VoicePerformanceMetrics {
  return {
    commandText: null,
    modelUsed: null,
    mode: null,
    requestInitMs: null,
    contextPrepMs: null,
    ttftMs: null,
    totalResponseMs: null,
    renderMs: null,
    ttsGenMs: null,
    firstAudibleMs: null,
    ttsProvider: null,
    fallbackActive: null,
    ttsCooldownUntil: null,
    ttsCooldownReason: null,
    client429Count: 0,
    client503Count: 0,
    updatedAt: null,
  };
}

class VoiceDiagnosticsStore {
  private entries: VoiceDiagEntry[] = [];
  private listeners: DiagListener[] = [];
  private currentStage: VoicePipelineState = 'IDLE';
  private activeCommandId: string | null = null;
  private lastTranscript: string | null = null;
  private lastHttpStatus: number | null = null;
  private lastGeminiLatencyMs: number | null = null;
  private lastError: string | null = null;
  private lastFailedStage: VoicePipelineState | null = null;
  private micTrackLabel: string | null = null;
  private metrics: VoicePerformanceMetrics = createInitialMetrics();

  getSnapshot(): VoiceDiagSnapshot {
    return {
      currentStage: this.currentStage,
      activeCommandId: this.activeCommandId,
      lastTranscript: this.lastTranscript,
      lastHttpStatus: this.lastHttpStatus,
      lastGeminiLatencyMs: this.lastGeminiLatencyMs,
      lastError: this.lastError,
      lastFailedStage: this.lastFailedStage,
      micTrackLabel: this.micTrackLabel,
      metrics: { ...this.metrics },
      entries: [...this.entries],
    };
  }

  subscribe(cb: DiagListener): () => void {
    this.listeners.push(cb);
    cb(this.getSnapshot());
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    this.listeners.forEach((cb) => cb(snap));
  }

  updateMetrics(patch: Partial<VoicePerformanceMetrics>) {
    this.metrics = {
      ...this.metrics,
      ...patch,
      updatedAt: Date.now(),
    };
    this.emit();
  }

  recordClientHttpError(status: number) {
    if (status === 429) {
      this.metrics = { ...this.metrics, client429Count: this.metrics.client429Count + 1, updatedAt: Date.now() };
      this.emit();
    } else if (status === 503) {
      this.metrics = { ...this.metrics, client503Count: this.metrics.client503Count + 1, updatedAt: Date.now() };
      this.emit();
    }
  }

  setStage(stage: VoicePipelineState, detail?: string, commandId?: string | null) {
    const changed = this.currentStage !== stage;
    this.currentStage = stage;
    if (commandId !== undefined) {
      this.activeCommandId = commandId;
    }
    if (changed || detail) {
      this.record({
        event: 'state_transition',
        stage,
        commandId: this.activeCommandId,
        detail: detail || `Lifecycle stage -> ${stage}`,
      });
    } else {
      this.emit();
    }
  }

  setActiveCommandId(commandId: string | null) {
    this.activeCommandId = commandId;
    this.emit();
  }

  setMicTrackLabel(label: string | null) {
    this.micTrackLabel = label;
    this.emit();
  }

  record(input: {
    event: VoiceDiagEventType;
    stage?: VoicePipelineState;
    commandId?: string | null;
    detail: string;
    httpStatus?: number | null;
    latencyMs?: number | null;
    isError?: boolean;
  }) {
    const now = Date.now();
    const resolvedStage = input.stage || this.currentStage;
    const resolvedCmdId =
      input.commandId !== undefined ? input.commandId : this.activeCommandId;

    if (input.event === 'final_received') {
      this.lastTranscript = input.detail;
    }
    if (typeof input.httpStatus === 'number') {
      this.lastHttpStatus = input.httpStatus;
    }
    if (input.event === 'gemini_response_received' && typeof input.latencyMs === 'number') {
      this.lastGeminiLatencyMs = input.latencyMs;
    }
    if (input.isError || input.event === 'error') {
      this.lastError = input.detail;
      this.lastFailedStage = resolvedStage;
    } else if (input.event === 'mic_initialized' || input.event === 'command_submitted') {
      this.lastError = null;
      this.lastFailedStage = null;
    }

    const entry: VoiceDiagEntry = {
      id: `vdiag_${now}_${Math.random().toString(36).slice(2, 7)}`,
      ts: now,
      isoTime: new Date(now).toISOString(),
      event: input.event,
      stage: resolvedStage,
      commandId: resolvedCmdId,
      detail: input.detail,
      httpStatus: input.httpStatus ?? null,
      latencyMs: input.latencyMs ?? null,
      isError: Boolean(input.isError || input.event === 'error'),
    };

    this.entries = [entry, ...this.entries.slice(0, MAX_ENTRIES - 1)];
    this.emit();
  }

  clear() {
    this.entries = [];
    this.lastError = null;
    this.lastFailedStage = null;
    this.emit();
  }
}

export const voiceDiagnosticsStore = new VoiceDiagnosticsStore();

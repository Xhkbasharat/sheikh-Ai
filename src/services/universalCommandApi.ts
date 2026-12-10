import type {
  AdvancedResearchReport,
  PresentationDeck,
  UniversalAgentStep,
  UniversalCommandAttachment,
  UniversalRoutePlan,
  UniversalTaskContext,
} from '../types/database';
import { voiceDiagnosticsStore } from './voiceDiagnosticsStore';

export interface OrchestrateResultPayload {
  targetWorkspace: string;
  workspaceSubMode?: string | null;
  presentationDeck?: PresentationDeck | null;
  researchReport?: AdvancedResearchReport | null;
  summary?: string | null;
}

export interface CommandHealthReport {
  checkedAt: string;
  commandRouter: {
    connected: boolean;
    endpoint: string;
    resolvedHost: string;
    csrfPolicy: string;
  };
  gemini: {
    configured: boolean;
    reachable: boolean | null;
    latencyMs: number | null;
    model: string;
    error: string | null;
  };
  voiceTts: {
    geminiTtsConfigured: boolean;
    model?: string;
    cooldownRemainingMs?: number;
    endpoint: string;
    browserFallbackSupported: boolean;
  };
  reliability?: {
    recent429Count: number;
    recent503Count: number;
    activeCooldowns: Array<{ model: string; until: number; remainingMs: number; reason: string }>;
    recentFailures: Array<{ id: string; ts: number; isoTime: string; model: string; status: number; message: string }>;
  };
}

export interface StreamCommandMetrics {
  firstTokenMs: number | null;
  totalMs: number;
  mode: 'fast_route' | 'streamed_answer' | 'classified_plan';
  modelUsed?: string;
  initMs?: number | null;
  contextPrepMs?: number | null;
  serverTtftMs?: number | null;
  fallbackUsed?: boolean;
}

async function parseApiError(res: Response, label: string): Promise<string> {
  const raw = await res.text().catch(() => '');
  let parsedError: string | null = null;
  try {
    const json = JSON.parse(raw);
    if (typeof json?.error === 'string' && json.error.trim()) {
      parsedError = json.error.trim();
    }
  } catch {
    // Non-JSON error body
  }
  if (parsedError) {
    return `${parsedError} (HTTP ${res.status})`;
  }
  if (res.status === 403) {
    return `${label} was rejected by origin/permission policy (HTTP 403). Refresh the preview or verify host permissions.`;
  }
  if (res.status === 401) {
    return `${label} requires authentication (HTTP 401).`;
  }
  if (res.status === 503) {
    return `${label} service is temporarily unavailable or missing GEMINI_API_KEY (HTTP 503).`;
  }
  return `${label} failed (HTTP ${res.status})`;
}

export const universalCommandApi = {
  async checkCommandHealth(probeGemini = false): Promise<CommandHealthReport> {
    const res = await fetch(`/api/diagnostics/command-health${probeGemini ? '?probeGemini=1' : ''}`, {
      credentials: 'include',
    });
    if (!res.ok) {
      throw new Error(await parseApiError(res, 'Command health check'));
    }
    return (await res.json()) as CommandHealthReport;
  },

  async routeCommand(params: {
    command: string;
    attachments?: UniversalCommandAttachment[];
    activeContext?: UniversalTaskContext | null;
    authToken?: string | null;
    signal?: AbortSignal;
    commandId?: string;
  }): Promise<UniversalRoutePlan> {
    const cmdId = params.commandId || null;
    const t0 = performance.now();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.authToken) headers.Authorization = `Bearer ${params.authToken}`;

    voiceDiagnosticsStore.record({
      event: 'command_submitted',
      stage: 'PROCESSING',
      commandId: cmdId,
      detail: `POST /api/command/route (${params.command.slice(0, 80)})`,
    });

    const res = await fetch('/api/command/route', {
      method: 'POST',
      credentials: 'include',
      headers,
      signal: params.signal,
      body: JSON.stringify({
        command: params.command,
        clientTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        clientLocalTime: new Date().toString(),
        attachments: (params.attachments || []).map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          kind: a.kind,
        })),
        activeContext: params.activeContext
          ? {
              activeTopic: params.activeContext.activeTopic,
              activeWorkspace: params.activeContext.activeWorkspace,
              activeSubMode: params.activeContext.activeSubMode,
              lastSummary: params.activeContext.lastSummary ? params.activeContext.lastSummary.slice(0, 200) : null,
              lastArtifactTitle: params.activeContext.lastArtifactTitle,
              lastArtifactKind: params.activeContext.lastArtifactKind,
            }
          : null,
        recentTurns: (params.activeContext?.turns || []).slice(-4).map((t) => ({
          role: t.role,
          text: String(t.text || '').slice(0, 200),
        })),
      }),
    });

    voiceDiagnosticsStore.record({
      event: 'backend_http_status',
      stage: 'PROCESSING',
      commandId: cmdId,
      detail: `/api/command/route -> HTTP ${res.status}`,
      httpStatus: res.status,
      isError: !res.ok,
    });
    if (res.status === 429 || res.status === 503) {
      voiceDiagnosticsStore.recordClientHttpError(res.status);
    }

    if (!res.ok) {
      const msg = await parseApiError(res, 'Command router');
      voiceDiagnosticsStore.record({
        event: 'error',
        stage: 'PROCESSING',
        commandId: cmdId,
        detail: msg,
        httpStatus: res.status,
        isError: true,
      });
      throw new Error(msg);
    }
    const plan = (await res.json()) as UniversalRoutePlan;
    voiceDiagnosticsStore.record({
      event: 'gemini_response_received',
      stage: 'PROCESSING',
      commandId: cmdId,
      detail: `Routed plan (${plan.intentType || 'workspace'})`,
      latencyMs: Math.round(performance.now() - t0),
    });
    return plan;
  },

  /**
   * Fast Streaming Command Engine:
   * - Deterministic workspace commands return in <15ms via `onPlan`
   * - Direct conversational Gemini answers stream live token-by-token (`onChunk`) and
   *   emit ready-to-speak sentences (`onSentence`) so voice output begins immediately.
   * - Supports full AbortSignal cancellation to cancel obsolete requests instantly.
   */
  async streamCommand(
    params: {
      command: string;
      attachments?: UniversalCommandAttachment[];
      activeContext?: UniversalTaskContext | null;
      authToken?: string | null;
      signal?: AbortSignal;
      commandId?: string;
      clientInitMs?: number;
    },
    callbacks: {
      onHttpStatus?: (status: number) => void;
      onPlan?: (plan: UniversalRoutePlan, metrics: StreamCommandMetrics) => void;
      onMeta?: (meta: { detectedLanguage?: 'en' | 'hi' | 'ur' | 'ks'; model?: string; initMs?: number; contextPrepMs?: number }) => void;
      onChunk?: (delta: string, accumulated: string, firstTokenMs: number) => void;
      onSentence?: (sentence: string, index: number, language?: 'en' | 'hi' | 'ur' | 'ks') => void;
      onComplete?: (
        fullText: string,
        metrics: StreamCommandMetrics,
        followUps: string[],
        detectedLanguage?: 'en' | 'hi' | 'ur' | 'ks'
      ) => void;
      onError?: (message: string) => void;
    }
  ): Promise<void> {
    const t0 = performance.now();
    const cmdId = params.commandId || null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.authToken) headers.Authorization = `Bearer ${params.authToken}`;

    voiceDiagnosticsStore.record({
      event: 'command_submitted',
      stage: 'PROCESSING',
      commandId: cmdId,
      detail: `POST /api/command/stream: "${params.command.slice(0, 80)}"`,
    });

    let res: Response;
    try {
      res = await fetch('/api/command/stream', {
        method: 'POST',
        credentials: 'include',
        headers,
        signal: params.signal,
        body: JSON.stringify({
          command: params.command,
          clientTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          clientLocalTime: new Date().toString(),
          attachments: (params.attachments || []).map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            kind: a.kind,
          })),
          activeContext: params.activeContext
            ? {
                activeTopic: params.activeContext.activeTopic,
                activeWorkspace: params.activeContext.activeWorkspace,
                activeSubMode: params.activeContext.activeSubMode,
                lastSummary: params.activeContext.lastSummary ? params.activeContext.lastSummary.slice(0, 200) : null,
                lastArtifactTitle: params.activeContext.lastArtifactTitle,
                lastArtifactKind: params.activeContext.lastArtifactKind,
              }
            : null,
          recentTurns: (params.activeContext?.turns || []).slice(-4).map((t) => ({
            role: t.role,
            text: String(t.text || '').slice(0, 200),
          })),
        }),
      });
    } catch (netErr: any) {
      if (params.signal?.aborted) return;
      const msg = netErr?.message || 'Network error connecting to backend command stream.';
      voiceDiagnosticsStore.record({
        event: 'error',
        stage: 'PROCESSING',
        commandId: cmdId,
        detail: msg,
        isError: true,
      });
      callbacks.onError?.(msg);
      return;
    }

    callbacks.onHttpStatus?.(res.status);
    voiceDiagnosticsStore.record({
      event: 'backend_http_status',
      stage: 'PROCESSING',
      commandId: cmdId,
      detail: `/api/command/stream -> HTTP ${res.status}`,
      httpStatus: res.status,
      isError: !res.ok,
    });
    if (res.status === 429 || res.status === 503) {
      voiceDiagnosticsStore.recordClientHttpError(res.status);
    }

    if (!res.ok || !res.body) {
      const msg = await parseApiError(res, 'Streaming command router');
      voiceDiagnosticsStore.record({
        event: 'error',
        stage: 'PROCESSING',
        commandId: cmdId,
        detail: msg,
        httpStatus: res.status,
        isError: true,
      });
      callbacks.onError?.(msg);
      return;
    }

    voiceDiagnosticsStore.record({
      event: 'gemini_request_started',
      stage: 'PROCESSING',
      commandId: cmdId,
      detail: 'Streaming Gemini response initialized',
    });

    voiceDiagnosticsStore.updateMetrics({
      commandText: params.command.slice(0, 90),
      requestInitMs: typeof params.clientInitMs === 'number' ? params.clientInitMs : null,
      contextPrepMs: null,
      ttftMs: null,
      totalResponseMs: null,
      renderMs: null,
      modelUsed: null,
      mode: null,
      fallbackActive: null,
    });

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';
    let firstTokenMs: number | null = null;
    let metaModel: string | null = null;
    let metaInitMs: number | null = null;
    let metaContextPrepMs: number | null = null;
    let sentenceIndex = 0;
    let receivedOutcome = false;
    let geminiResponseLogged = false;

    const processEventBlock = (block: string) => {
      if (!block.trim()) return;
      let eventType = 'message';
      let dataStr = '';
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) eventType = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) return;

      let parsed: any;
      try {
        parsed = JSON.parse(dataStr);
      } catch {
        // Ignore incomplete SSE JSON fragment
        return;
      }

      if (eventType === 'plan') {
        receivedOutcome = true;
        const totalMs = Math.round(performance.now() - t0);
        const srv = parsed.serverMetrics || {};
        const resolvedMode = parsed.mode === 'fast_route' ? 'fast_route' : 'classified_plan';
        if (!geminiResponseLogged) {
          geminiResponseLogged = true;
          voiceDiagnosticsStore.record({
            event: 'gemini_response_received',
            stage: 'PROCESSING',
            commandId: cmdId,
            detail: `Plan received (${parsed.mode || 'plan'})`,
            latencyMs: totalMs,
          });
        }
        voiceDiagnosticsStore.updateMetrics({
          mode: resolvedMode,
          modelUsed: resolvedMode === 'fast_route' ? 'deterministic-router' : 'gemini-3.1-flash-lite',
          requestInitMs: (params.clientInitMs ?? 0) + (typeof srv.initMs === 'number' ? srv.initMs : 0),
          contextPrepMs: typeof srv.contextPrepMs === 'number' ? srv.contextPrepMs : 0,
          ttftMs: totalMs,
          totalResponseMs: totalMs,
        });
        callbacks.onPlan?.(parsed.plan as UniversalRoutePlan, {
          firstTokenMs: totalMs,
          totalMs,
          mode: resolvedMode,
          initMs: srv.initMs ?? null,
          contextPrepMs: srv.contextPrepMs ?? null,
        });
      } else if (eventType === 'meta') {
        metaModel = typeof parsed.model === 'string' ? parsed.model : metaModel;
        metaInitMs = typeof parsed.initMs === 'number' ? parsed.initMs : metaInitMs;
        metaContextPrepMs = typeof parsed.contextPrepMs === 'number' ? parsed.contextPrepMs : metaContextPrepMs;
        voiceDiagnosticsStore.updateMetrics({
          mode: 'streamed_answer',
          modelUsed: metaModel,
          requestInitMs: (params.clientInitMs ?? 0) + (metaInitMs ?? 0),
          contextPrepMs: metaContextPrepMs,
        });
        callbacks.onMeta?.({
          detectedLanguage: parsed.detectedLanguage,
          model: parsed.model,
          initMs: parsed.initMs,
          contextPrepMs: parsed.contextPrepMs,
        });
      } else if (eventType === 'chunk') {
        const delta = String(parsed.delta || '');
        if (delta) {
          receivedOutcome = true;
          if (firstTokenMs === null) {
            firstTokenMs = Math.round(performance.now() - t0);
            voiceDiagnosticsStore.updateMetrics({ ttftMs: firstTokenMs });
          }
          if (!geminiResponseLogged) {
            geminiResponseLogged = true;
            voiceDiagnosticsStore.record({
              event: 'gemini_response_received',
              stage: 'PROCESSING',
              commandId: cmdId,
              detail: `First Gemini token (${firstTokenMs}ms)`,
              latencyMs: firstTokenMs,
            });
          }
          accumulated += delta;
          callbacks.onChunk?.(delta, accumulated, firstTokenMs);
        }
      } else if (eventType === 'sentence') {
        const sentence = String(parsed.text || '').trim();
        if (sentence) {
          callbacks.onSentence?.(sentence, sentenceIndex++, parsed.language);
        }
      } else if (eventType === 'done') {
        receivedOutcome = true;
        const totalMs = Math.round(performance.now() - t0);
        const finalText = String(parsed.fullText || accumulated).trim();
        const srv = parsed.serverMetrics || {};
        const modelUsed = typeof parsed.modelUsed === 'string' ? parsed.modelUsed : metaModel || 'gemini-3.1-flash-lite';
        const fallbackUsed = Boolean(parsed.fallbackUsed);
        if (!geminiResponseLogged) {
          geminiResponseLogged = true;
          voiceDiagnosticsStore.record({
            event: 'gemini_response_received',
            stage: 'PROCESSING',
            commandId: cmdId,
            detail: `Completed (${finalText.length} chars, ${totalMs}ms)`,
            latencyMs: totalMs,
          });
        }
        voiceDiagnosticsStore.updateMetrics({
          mode: 'streamed_answer',
          modelUsed,
          requestInitMs: (params.clientInitMs ?? 0) + (typeof srv.initMs === 'number' ? srv.initMs : metaInitMs ?? 0),
          contextPrepMs: typeof srv.contextPrepMs === 'number' ? srv.contextPrepMs : metaContextPrepMs,
          ttftMs: firstTokenMs ?? (typeof srv.ttftMs === 'number' ? srv.ttftMs : totalMs),
          totalResponseMs: totalMs,
          fallbackActive: fallbackUsed ? `Model Failover (${modelUsed})` : null,
        });
        callbacks.onComplete?.(
          finalText,
          {
            firstTokenMs: firstTokenMs ?? totalMs,
            totalMs,
            mode: 'streamed_answer',
            modelUsed,
            initMs: srv.initMs ?? metaInitMs,
            contextPrepMs: srv.contextPrepMs ?? metaContextPrepMs,
            serverTtftMs: srv.ttftMs ?? null,
            fallbackUsed,
          },
          Array.isArray(parsed.followUpSuggestions) ? parsed.followUpSuggestions : [],
          parsed.detectedLanguage
        );
      } else if (eventType === 'error') {
        receivedOutcome = true;
        const errMsg = String(parsed.error || 'Command stream error.');
        const errStatus = Number(parsed.status || 0);
        if (errStatus === 429 || errStatus === 503) {
          voiceDiagnosticsStore.recordClientHttpError(errStatus);
        }
        voiceDiagnosticsStore.record({
          event: 'error',
          stage: 'PROCESSING',
          commandId: cmdId,
          detail: errMsg,
          httpStatus: errStatus || undefined,
          isError: true,
        });
        callbacks.onError?.(errMsg);
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        if (buffer.trim()) {
          processEventBlock(buffer);
          buffer = '';
        }
        break;
      }
      if (params.signal?.aborted) break;

      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';

      for (const block of blocks) {
        processEventBlock(block);
      }
    }

    if (!params.signal?.aborted && !receivedOutcome) {
      const msg = 'Command stream ended before returning a response. Please try again.';
      voiceDiagnosticsStore.record({
        event: 'error',
        stage: 'PROCESSING',
        commandId: cmdId,
        detail: msg,
        isError: true,
      });
      callbacks.onError?.(msg);
    }
  },

  async orchestrateStream(
    params: {
      prompt: string;
      topic: string;
      workflowKind?: string;
      authToken?: string | null;
      signal?: AbortSignal;
    },
    callbacks: {
      onAgentStep: (step: UniversalAgentStep) => void;
      onResult: (result: OrchestrateResultPayload) => void;
      onError: (message: string) => void;
      onDone: () => void;
    }
  ): Promise<void> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.authToken) headers.Authorization = `Bearer ${params.authToken}`;

    const res = await fetch('/api/command/orchestrate', {
      method: 'POST',
      credentials: 'include',
      headers,
      signal: params.signal,
      body: JSON.stringify({
        prompt: params.prompt,
        topic: params.topic,
        workflowKind: params.workflowKind || 'research_to_presentation',
      }),
    });

    if (!res.ok || !res.body) {
      callbacks.onError(await parseApiError(res, 'Orchestration stream'));
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';

      for (const block of blocks) {
        if (!block.trim()) continue;
        let eventType = 'message';
        let dataStr = '';
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) eventType = line.slice(6).trim();
          else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
        }
        if (!dataStr) continue;
        try {
          const parsed = JSON.parse(dataStr);
          if (eventType === 'agent_step') callbacks.onAgentStep(parsed as UniversalAgentStep);
          else if (eventType === 'result') callbacks.onResult(parsed as OrchestrateResultPayload);
          else if (eventType === 'error') callbacks.onError(parsed.error || 'Orchestration error');
          else if (eventType === 'done') callbacks.onDone();
        } catch {
          // Ignore malformed SSE fragment
        }
      }
    }
  },
};

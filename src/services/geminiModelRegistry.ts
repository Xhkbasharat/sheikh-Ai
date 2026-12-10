import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  DEFAULT_FALLBACK_GEMINI_MODEL,
  DEFAULT_PRIMARY_GEMINI_MODEL,
  generateWithModelFallback,
  normalizeGeminiModelId,
} from './geminiResilience.ts';

export type GeminiCapabilityKind =
  | 'chat_reasoning'
  | 'fast_routing'
  | 'deep_reasoning'
  | 'tts_voice'
  | 'audio_transcription'
  | 'live_audio'
  | 'image_generation'
  | 'music_generation'
  | 'vector_embeddings';

export interface GeminiModelCatalogEntry {
  id: string;
  label: string;
  capability: GeminiCapabilityKind;
  tier: 'fast' | 'balanced' | 'reasoning' | 'multimodal';
  notes: string;
}

export interface GeminiUsageRecord {
  model: string;
  requests: number;
  failures: number;
  errors429: number;
  errors503: number;
  avgLatencyMs: number;
  lastUsedAt: string | null;
}

export interface GeminiFailureEvent {
  id: string;
  ts: number;
  isoTime: string;
  model: string;
  status: number;
  message: string;
}

export interface GeminiCooldownState {
  model: string;
  until: number;
  remainingMs: number;
  reason: string;
}

export interface GeminiReliabilitySnapshot {
  recent429Count: number;
  recent503Count: number;
  activeCooldowns: GeminiCooldownState[];
  recentFailures: GeminiFailureEvent[];
}

export const GEMINI_MODEL_CATALOG: GeminiModelCatalogEntry[] = [
  {
    id: DEFAULT_PRIMARY_GEMINI_MODEL,
    label: 'Gemini 4 Hydrogen (Primary Balanced)',
    capability: 'chat_reasoning',
    tier: 'balanced',
    notes: 'Default general intelligence, vision, grounded web search, and agent execution.',
  },
  {
    id: DEFAULT_FALLBACK_GEMINI_MODEL,
    label: 'Gemini 3.1 Flash-Lite (Ultra-Fast)',
    capability: 'fast_routing',
    tier: 'fast',
    notes: 'Low-latency voice streaming, command routing, and automatic high-availability fallback.',
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon (Deep Analytical)',
    capability: 'deep_reasoning',
    tier: 'reasoning',
    notes: 'Complex architecture, coding, research synthesis, and multi-step planning.',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon (Maximum Synthesis)',
    capability: 'deep_reasoning',
    tier: 'reasoning',
    notes: 'Highest-depth reasoning for critical deliverables and cross-document verification.',
  },
  {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Gemini 3.8 Flash-Lite TTS',
    capability: 'tts_voice',
    tier: 'multimodal',
    notes: 'Natural neural text-to-speech across English, Hindi, Urdu, and Kashmiri.',
  },
  {
    id: 'gemini-3.5-transcribe',
    label: 'Gemini 3.5 Transcribe',
    capability: 'audio_transcription',
    tier: 'multimodal',
    notes: 'Multilingual speech and meeting audio transcription.',
  },
  {
    id: 'gemini-3.8-live',
    label: 'Gemini 3.8 Live Audio',
    capability: 'live_audio',
    tier: 'multimodal',
    notes: 'Bidirectional real-time voice WebSocket session bridge.',
  },
  {
    id: 'gemini-nano-banana-2.1',
    label: 'Gemini Nano Banana 2.1 Image',
    capability: 'image_generation',
    tier: 'multimodal',
    notes: 'Native image generation and multimodal visual editing.',
  },
  {
    id: 'lyria-3-clip-preview',
    label: 'Lyria 3 Audio & Music',
    capability: 'music_generation',
    tier: 'multimodal',
    notes: 'Original audio and instrumental music generation.',
  },
  {
    id: 'gemini-embedding-2',
    label: 'Gemini Embedding 2 (768-dim)',
    capability: 'vector_embeddings',
    tier: 'fast',
    notes: 'Semantic vector search across Memory Vault and Knowledge Brain.',
  },
];

const geminiUsageMap = new Map<string, GeminiUsageRecord>();
const geminiModelCooldownMap = new Map<string, { until: number; reason: string }>();
const recentTransientFailures: GeminiFailureEvent[] = [];
let total429Count = 0;
let total503Count = 0;

let lastLiveProbe: {
  reachable: boolean | null;
  latencyMs: number | null;
  error: string | null;
  probedAt: string | null;
} = {
  reachable: null,
  latencyMs: null,
  error: null,
  probedAt: null,
};

function classifyGeminiErrorStatus(err: any): number {
  const direct = Number(err?.status || err?.code || err?.error?.code || 0);
  if (direct >= 400) return direct;
  const msg = String(err?.message || err || '');
  if (/429|RESOURCE_EXHAUSTED|quota exceeded|rate limit|GenerateRequestsPerDay/i.test(msg)) return 429;
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(msg)) return 503;
  if (/aborted|timed?\s*out/i.test(msg)) return 504;
  if (/404|NOT_FOUND/i.test(msg)) return 404;
  if (/401|403|API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) return 401;
  return 500;
}

export function isGeminiQuotaExceededError(err: any): boolean {
  return classifyGeminiErrorStatus(err) === 429;
}

export function getGeminiCooldownRemainingMs(modelId: string): number {
  const rec = geminiModelCooldownMap.get(normalizeGeminiModelId(modelId));
  if (!rec) return 0;
  const rem = rec.until - Date.now();
  if (rem <= 0) {
    geminiModelCooldownMap.delete(normalizeGeminiModelId(modelId));
    return 0;
  }
  return rem;
}

export function isGeminiModelInCooldown(modelId: string): boolean {
  return getGeminiCooldownRemainingMs(modelId) > 0;
}

export function applyGeminiModelCooldown(modelId: string, err: any, allow503Cooldown = false): number {
  const safeModel = normalizeGeminiModelId(modelId);
  const status = classifyGeminiErrorStatus(err);
  const msg = String(err?.message || err || '');
  if (status === 429) {
    const isDaily = /PerDay|daily/i.test(msg);
    const durationMs = isDaily ? 120_000 : 25_000;
    geminiModelCooldownMap.set(safeModel, {
      until: Date.now() + durationMs,
      reason: isDaily ? 'Daily quota exhausted (429)' : 'RPM quota cooldown (429)',
    });
    return durationMs;
  }
  if (allow503Cooldown && (status === 503 || status === 504)) {
    const durationMs = 12_000;
    geminiModelCooldownMap.set(safeModel, {
      until: Date.now() + durationMs,
      reason: status === 503 ? 'High demand cooldown (503)' : 'Timeout cooldown (504)',
    });
    return durationMs;
  }
  return 0;
}

export function getGeminiReliabilitySnapshot(): GeminiReliabilitySnapshot {
  const now = Date.now();
  const activeCooldowns: GeminiCooldownState[] = [];
  for (const [model, rec] of geminiModelCooldownMap.entries()) {
    const remainingMs = rec.until - now;
    if (remainingMs > 0) {
      activeCooldowns.push({
        model,
        until: rec.until,
        remainingMs,
        reason: rec.reason,
      });
    } else {
      geminiModelCooldownMap.delete(model);
    }
  }
  return {
    recent429Count: total429Count,
    recent503Count: total503Count,
    activeCooldowns,
    recentFailures: [...recentTransientFailures],
  };
}

export function recordGeminiCall(model: string, ok: boolean, latencyMs: number, err?: any) {
  const safeModel = normalizeGeminiModelId(model);
  const prev = geminiUsageMap.get(safeModel) || {
    model: safeModel,
    requests: 0,
    failures: 0,
    errors429: 0,
    errors503: 0,
    avgLatencyMs: 0,
    lastUsedAt: null,
  };
  let err429Inc = 0;
  let err503Inc = 0;
  if (!ok && err) {
    const status = classifyGeminiErrorStatus(err);
    if (status === 429) {
      err429Inc = 1;
      total429Count += 1;
    } else if (status === 503) {
      err503Inc = 1;
      total503Count += 1;
    }
    const now = Date.now();
    recentTransientFailures.unshift({
      id: `gf_${now}_${Math.random().toString(36).slice(2, 6)}`,
      ts: now,
      isoTime: new Date(now).toISOString(),
      model: safeModel,
      status,
      message: String(err?.message || err || `HTTP ${status}`).slice(0, 180),
    });
    if (recentTransientFailures.length > 15) {
      recentTransientFailures.length = 15;
    }
  }
  const nextReq = prev.requests + 1;
  const nextAvg = Math.round(((prev.avgLatencyMs * prev.requests) + latencyMs) / nextReq);
  geminiUsageMap.set(safeModel, {
    model: safeModel,
    requests: nextReq,
    failures: prev.failures + (ok ? 0 : 1),
    errors429: prev.errors429 + err429Inc,
    errors503: prev.errors503 + err503Inc,
    avgLatencyMs: nextAvg,
    lastUsedAt: new Date().toISOString(),
  });
}

export async function getGeminiEngineReport(ai: GoogleGenAI | null, probeLive = false) {
  const configured = Boolean(ai && process.env.GEMINI_API_KEY?.trim());
  let reachable: boolean | null = configured ? lastLiveProbe.reachable : false;
  let latencyMs: number | null = configured ? lastLiveProbe.latencyMs : null;
  let probeError: string | null = configured
    ? lastLiveProbe.error
    : 'GEMINI_API_KEY is not configured in server secrets.';
  let probedAt: string | null = configured ? lastLiveProbe.probedAt : null;

  if (configured && probeLive && ai) {
    const t0 = Date.now();
    try {
      const { modelUsed } = await generateWithModelFallback(
        ai,
        DEFAULT_FALLBACK_GEMINI_MODEL,
        (m) => ({
          model: m,
          contents: 'Reply OK.',
          config: m.startsWith('gemini-4-')
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }, maxOutputTokens: 32 },
        }),
        DEFAULT_PRIMARY_GEMINI_MODEL,
        9500
      );
      latencyMs = Date.now() - t0;
      reachable = true;
      probeError = null;
      probedAt = new Date().toISOString();
      lastLiveProbe = { reachable, latencyMs, error: null, probedAt };
      recordGeminiCall(modelUsed, true, latencyMs);
    } catch (err: any) {
      latencyMs = Date.now() - t0;
      reachable = false;
      probeError = err?.message || 'Gemini live probe failed.';
      probedAt = new Date().toISOString();
      lastLiveProbe = { reachable, latencyMs, error: probeError, probedAt };
      recordGeminiCall(DEFAULT_FALLBACK_GEMINI_MODEL, false, latencyMs, err);
    }
  }

  return {
    provider: 'Google Gemini (Exclusive AI Engine)',
    configured,
    reachable,
    latencyMs,
    error: probeError,
    probedAt,
    primaryModel: DEFAULT_PRIMARY_GEMINI_MODEL,
    fallbackModel: DEFAULT_FALLBACK_GEMINI_MODEL,
    models: GEMINI_MODEL_CATALOG,
    usage: Array.from(geminiUsageMap.values()),
    reliability: getGeminiReliabilitySnapshot(),
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Dual-model Gemini self-verification:
 * Uses Gemini 4 Hydrogen for primary reasoning and Gemini 3.1 Flash-Lite
 * as an independent verifier pass without requiring any external AI provider keys.
 */
export async function runGeminiDualVerification(
  ai: GoogleGenAI | null,
  prompt: string
): Promise<{
  primaryModel: string;
  verifierModel: string;
  primaryAnswer: string;
  verificationNotes: string;
  synthesizedAnswer: string;
  totalLatencyMs: number;
}> {
  if (!ai) {
    throw new Error('Google Gemini is not configured. Verify GEMINI_API_KEY in server secrets.');
  }
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new Error('Prompt is required.');

  const t0 = Date.now();
  const tPrimary = Date.now();
  const { response: primaryRes, modelUsed: primaryModel } = await generateWithModelFallback(
    ai,
    DEFAULT_PRIMARY_GEMINI_MODEL,
    (m) => ({
      model: m,
      contents: cleanPrompt,
      config: {
        systemInstruction:
          'You are SHEIKH AI powered by Google Gemini. Provide an accurate, concise, structured answer (under 300 words) and clearly distinguish verified facts from assumptions.',
        ...(m.startsWith('gemini-4-')
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : { maxOutputTokens: 450, temperature: 0.3 }),
      },
    }),
    DEFAULT_FALLBACK_GEMINI_MODEL,
    8000
  );
  recordGeminiCall(primaryModel, true, Date.now() - tPrimary);
  const primaryAnswer = (primaryRes.text || '').trim();

  const verifierTarget =
    primaryModel === DEFAULT_FALLBACK_GEMINI_MODEL
      ? DEFAULT_PRIMARY_GEMINI_MODEL
      : DEFAULT_FALLBACK_GEMINI_MODEL;

  const tVerify = Date.now();
  const { response: verifyRes, modelUsed: verifierModel } = await generateWithModelFallback(
    ai,
    verifierTarget,
    (m) => ({
      model: m,
      contents: `Independently audit this response for factual accuracy, missing caveats, or unsupported claims.\n\nQuestion:\n${cleanPrompt}\n\nPrimary Response (${primaryModel}):\n${primaryAnswer}\n\nOutput a concise verdict (Verified / Needs Caution) and brief notes.`,
      config: m.startsWith('gemini-4-')
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : { temperature: 0.2, maxOutputTokens: 320 },
    }),
    DEFAULT_FALLBACK_GEMINI_MODEL,
    8000
  );
  recordGeminiCall(verifierModel, true, Date.now() - tVerify);
  const verificationNotes = (verifyRes.text || '').trim();

  return {
    primaryModel,
    verifierModel,
    primaryAnswer,
    verificationNotes,
    synthesizedAnswer: `${primaryAnswer}\n\n---\n### Gemini Independent Audit (${verifierModel})\n${verificationNotes}`,
    totalLatencyMs: Date.now() - t0,
  };
}

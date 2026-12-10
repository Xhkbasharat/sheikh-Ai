import { GenerateContentParameters, GenerateContentResponse, GoogleGenAI } from '@google/genai';

export const DEFAULT_PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

export function isQuotaOrRateLimitError(err: any): boolean {
  const status = Number(err?.status || err?.code || err?.error?.code || 0);
  if (status === 429) return true;
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('rate limit') ||
    msg.includes('generaterequestsperday')
  );
}

function isRecoverableModelError(err: any): boolean {
  if (isQuotaOrRateLimitError(err)) return false;
  const msg = String(err?.message || err || '').toLowerCase();
  const status = Number(err?.status || err?.code || 0);
  return (
    status === 503 ||
    status === 404 ||
    status === 408 ||
    status === 504 ||
    msg.includes('503') ||
    msg.includes('404') ||
    msg.includes('not_found') ||
    msg.includes('not found') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('timed out') ||
    msg.includes('timeout')
  );
}

export function withPromiseTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * Normalizes legacy/deprecated Gemini model aliases onto verified supported models.
 */
export function normalizeGeminiModelId(model?: string): string {
  const raw = String(model || '').trim();
  if (!raw || raw === 'gemini-3.8-flash' || raw === 'gemini-flash-latest' || raw === 'gemini-2.5-flash') {
    return DEFAULT_PRIMARY_GEMINI_MODEL;
  }
  return raw;
}

/**
 * Calls `ai.models.generateContent` on `primaryModel` (`gemini-4-hydrogen`) with a
 * bounded timeout and automatically falls back to `fallbackModel` (`gemini-3.1-flash-lite`)
 * ONLY on non-quota transient 503/404/timeout errors (never retries immediately on 429).
 */
export async function generateWithModelFallback(
  ai: GoogleGenAI,
  primaryModel = DEFAULT_PRIMARY_GEMINI_MODEL,
  buildParams: (model: string) => GenerateContentParameters,
  fallbackModel = DEFAULT_FALLBACK_GEMINI_MODEL,
  timeoutMs = 15000
): Promise<{ response: GenerateContentResponse; modelUsed: string }> {
  const safePrimary = normalizeGeminiModelId(primaryModel);
  const safeFallback = normalizeGeminiModelId(fallbackModel);
  try {
    const response = await withPromiseTimeout(
      ai.models.generateContent(buildParams(safePrimary)),
      timeoutMs,
      `Gemini model ${safePrimary}`
    );
    return { response, modelUsed: safePrimary };
  } catch (err: any) {
    if (safePrimary !== safeFallback && isRecoverableModelError(err)) {
      const response = await withPromiseTimeout(
        ai.models.generateContent(buildParams(safeFallback)),
        timeoutMs,
        `Gemini fallback model ${safeFallback}`
      );
      return { response, modelUsed: safeFallback };
    }
    throw err;
  }
}

import { GoogleGenAI, Type } from '@google/genai';
import { nextNumericId, requireUserUid, toDate, userCol } from '../lib/firestore.ts';
import { generateWithModelFallback } from './geminiResilience.ts';
import type { TranslationRecord } from '../types/database.ts';

const guestTranslations = new Map<string, TranslationRecord[]>();

function mapTranslation(raw: Record<string, any>): TranslationRecord {
  return {
    id: Number(raw.id),
    sourceLanguage: String(raw.sourceLanguage || 'auto'),
    targetLanguage: String(raw.targetLanguage || 'English'),
    detectedLanguage: raw.detectedLanguage ? String(raw.detectedLanguage) : undefined,
    sourceText: String(raw.sourceText || ''),
    translatedText: String(raw.translatedText || ''),
    mode: (raw.mode || 'text') as TranslationRecord['mode'],
    createdAt: raw.createdAt ? toDate(raw.createdAt).toISOString() : new Date().toISOString(),
  };
}

export async function translateContent(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  params: {
    text: string;
    sourceLanguage?: string;
    targetLanguage: string;
    mode?: 'text' | 'document' | 'voice';
  },
  sessionKey = 'guest'
): Promise<TranslationRecord> {
  if (!ai) {
    throw new Error('GEMINI_API_KEY is required on the server to perform neural translation.');
  }
  const sourceText = String(params.text || '').trim().slice(0, 60000);
  if (!sourceText) throw new Error('Source text cannot be empty.');
  const targetLanguage = String(params.targetLanguage || 'English').trim().slice(0, 64);
  const sourceLanguage = String(params.sourceLanguage || 'auto').trim().slice(0, 64);
  const mode: TranslationRecord['mode'] = ['text', 'document', 'voice'].includes(params.mode || 'text')
    ? (params.mode as TranslationRecord['mode'])
    : 'text';

  const { response } = await generateWithModelFallback(
    ai,
    'gemini-3.1-flash-lite',
    (m) => ({
      model: m,
      contents: `Translate the following ${mode} content ${
        sourceLanguage === 'auto' ? '(auto-detect the source language)' : `from ${sourceLanguage}`
      } accurately into ${targetLanguage}. Preserve structure, numbers, and formatting. Do not omit content.\n\nCONTENT:\n${sourceText}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedLanguage: { type: Type.STRING },
            translatedText: { type: Type.STRING },
          },
          required: ['detectedLanguage', 'translatedText'],
        },
      },
    }),
    'gemini-4-hydrogen'
  );

  const parsed = JSON.parse(response.text || '{}');
  const translatedText = String(parsed.translatedText || '').trim();
  if (!translatedText) throw new Error('Translation model returned empty output.');
  const detectedLanguage = String(parsed.detectedLanguage || sourceLanguage).slice(0, 64);

  const now = new Date();
  const record: TranslationRecord = {
    id: nextNumericId(),
    sourceLanguage,
    targetLanguage,
    detectedLanguage,
    sourceText,
    translatedText,
    mode,
    createdAt: now.toISOString(),
  };

  if (!userId || userId <= 0) {
    const arr = guestTranslations.get(sessionKey) || [];
    arr.unshift(record);
    guestTranslations.set(sessionKey, arr.slice(0, 40));
    return record;
  }

  const uid = await requireUserUid(userId);
  await userCol(uid, 'translations')
    .doc(String(record.id))
    .set({
      ...record,
      uid,
      createdAt: now,
    });
  return record;
}

export async function listTranslations(
  userId: number | null | undefined,
  sessionKey = 'guest'
): Promise<TranslationRecord[]> {
  if (!userId || userId <= 0) {
    return guestTranslations.get(sessionKey) || [];
  }
  const uid = await requireUserUid(userId);
  const snap = await userCol(uid, 'translations').get();
  return snap.docs
    .map((d) => mapTranslation(d.data()))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 50);
}

export async function deleteTranslation(
  userId: number | null | undefined,
  id: number,
  sessionKey = 'guest'
): Promise<boolean> {
  if (!userId || userId <= 0) {
    const arr = guestTranslations.get(sessionKey) || [];
    guestTranslations.set(
      sessionKey,
      arr.filter((x) => x.id !== id)
    );
    return true;
  }
  const uid = await requireUserUid(userId);
  await userCol(uid, 'translations').doc(String(id)).delete();
  return true;
}

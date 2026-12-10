import { GoogleGenAI, Type } from '@google/genai';
import { nextNumericId, requireUserUid, toDate, userCol } from '../lib/firestore.ts';
import { generateWithModelFallback } from './geminiResilience.ts';
import type { MeetingRecord } from '../types/database.ts';

const guestMeetings = new Map<string, MeetingRecord[]>();

function mapMeeting(raw: Record<string, any>): MeetingRecord {
  return {
    id: Number(raw.id),
    title: String(raw.title || 'Untitled Meeting'),
    consentConfirmed: Boolean(raw.consentConfirmed),
    participants: Array.isArray(raw.participants) ? raw.participants.map(String) : [],
    durationLabel: raw.durationLabel ? String(raw.durationLabel) : undefined,
    transcriptText: String(raw.transcriptText || ''),
    summaryMarkdown: String(raw.summaryMarkdown || ''),
    decisions: Array.isArray(raw.decisions) ? raw.decisions.map(String) : [],
    actionItems: Array.isArray(raw.actionItems) ? raw.actionItems.map(String) : [],
    createdAt: raw.createdAt ? toDate(raw.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: raw.updatedAt ? toDate(raw.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export async function listMeetings(
  userId: number | null | undefined,
  sessionKey = 'guest'
): Promise<MeetingRecord[]> {
  if (!userId || userId <= 0) {
    return guestMeetings.get(sessionKey) || [];
  }
  const uid = await requireUserUid(userId);
  const snap = await userCol(uid, 'meetings').get();
  return snap.docs
    .map((d) => mapMeeting(d.data()))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 40);
}

export async function processMeetingTranscriptOrAudio(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  params: {
    title: string;
    consentConfirmed: boolean;
    transcriptText?: string;
    audioBuffer?: Buffer;
    audioMimeType?: string;
    participants?: string[];
  },
  sessionKey = 'guest'
): Promise<MeetingRecord> {
  if (!params.consentConfirmed) {
    throw new Error('Explicit participant recording/transcription consent confirmation is required.');
  }

  let transcript = String(params.transcriptText || '').trim();

  if (params.audioBuffer && params.audioBuffer.length > 0) {
    if (!ai) {
      throw new Error('GEMINI_API_KEY is required on the server to transcribe meeting audio.');
    }
    const base64Audio = params.audioBuffer.toString('base64');
    const mimeType = params.audioMimeType || 'audio/webm';
    const transcribeRes = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: 'Transcribe this meeting audio verbatim. Tag distinct speakers if clearly audible (e.g., Speaker 1, Speaker 2). Never invent speakers or words.',
            },
            { inlineData: { mimeType, data: base64Audio } },
          ],
        },
      ],
    });
    transcript = (transcribeRes.text || '').trim();
    if (!transcript) throw new Error('Audio transcription returned empty transcript.');
  }

  if (!transcript) {
    throw new Error('Provide either a meeting transcript or an audio recording.');
  }

  let summaryMarkdown = transcript.slice(0, 600);
  let decisions: string[] = [];
  let actionItems: string[] = [];

  if (ai) {
    try {
      const { response } = await generateWithModelFallback(
        ai,
        'gemini-4-hydrogen',
        (m) => ({
          model: m,
          contents: `Analyze this authorized meeting transcript and extract:\n1. Concise executive summaryMarkdown\n2. Key decisions made\n3. Concrete action items with owners if mentioned\n\nTRANSCRIPT:\n${transcript.slice(0, 60000)}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summaryMarkdown: { type: Type.STRING },
                decisions: { type: Type.ARRAY, items: { type: Type.STRING } },
                actionItems: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['summaryMarkdown', 'decisions', 'actionItems'],
            },
          },
        }),
        'gemini-3.1-flash-lite'
      );
      const parsed = JSON.parse(response.text || '{}');
      summaryMarkdown = String(parsed.summaryMarkdown || summaryMarkdown).slice(0, 30000);
      decisions = Array.isArray(parsed.decisions) ? parsed.decisions.map(String).slice(0, 40) : [];
      actionItems = Array.isArray(parsed.actionItems) ? parsed.actionItems.map(String).slice(0, 60) : [];
    } catch {
      // Fall back to raw summary snippet
    }
  }

  const now = new Date();
  const record: MeetingRecord = {
    id: nextNumericId(),
    title: String(params.title || 'Executive Meeting Notes').trim().slice(0, 300),
    consentConfirmed: true,
    participants: Array.isArray(params.participants) ? params.participants.map(String).slice(0, 40) : [],
    transcriptText: transcript.slice(0, 120000),
    summaryMarkdown,
    decisions,
    actionItems,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  if (!userId || userId <= 0) {
    const arr = guestMeetings.get(sessionKey) || [];
    arr.unshift(record);
    guestMeetings.set(sessionKey, arr.slice(0, 40));
    return record;
  }

  const uid = await requireUserUid(userId);
  await userCol(uid, 'meetings')
    .doc(String(record.id))
    .set({
      ...record,
      uid,
      createdAt: now,
      updatedAt: now,
    });
  return record;
}

export async function deleteMeeting(
  userId: number | null | undefined,
  meetingId: number,
  sessionKey = 'guest'
): Promise<boolean> {
  if (!userId || userId <= 0) {
    const arr = guestMeetings.get(sessionKey) || [];
    guestMeetings.set(
      sessionKey,
      arr.filter((m) => m.id !== meetingId)
    );
    return true;
  }
  const uid = await requireUserUid(userId);
  await userCol(uid, 'meetings').doc(String(meetingId)).delete();
  return true;
}

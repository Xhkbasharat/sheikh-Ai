import { GoogleGenAI, Type } from '@google/genai';
import { requireUserUid, toDate, userCol } from '../lib/firestore.ts';
import { generateWithModelFallback } from './geminiResilience.ts';
import type { DigitalTwinProfile, DigitalTwinRecommendation, NavigationTab } from '../types/database.ts';

const PRIVACY_NOTICE =
  'SHEIKH AI Digital Twin learns strictly from user-approved preferences, routines, tasks, and explicit feedback. It never infers sensitive personal attributes without your consent. You can inspect, edit, or delete every item at any time.';

const DEFAULT_PROFILE: Omit<DigitalTwinProfile, 'createdAt' | 'updatedAt'> = {
  id: 'default',
  preferredCommunicationStyle: 'Concise, executive-ready synthesis with transparent verification notes',
  decisionStyle: 'Evidence-first with explicit approval checkpoints for consequential actions',
  workingHours: '08:30 - 18:30 local time',
  recurringRoutines: ['Morning Executive Briefing', 'Evening Task & Habit Check-in'],
  longTermProjects: [],
  goals: [],
  frequentWorkflows: ['Universal Search -> Knowledge Vault', 'Multi-Agent Task Planning'],
  approvedPreferences: ['Concise structured outputs', 'Strict privacy & confirmation gates'],
  learningEnabled: true,
  privacyNotice: PRIVACY_NOTICE,
  recommendations: [],
};

const guestTwinStore = new Map<string, DigitalTwinProfile>();

function mapTwinDoc(raw: Record<string, any>): DigitalTwinProfile {
  return {
    id: String(raw.id || 'default'),
    preferredCommunicationStyle: String(raw.preferredCommunicationStyle || DEFAULT_PROFILE.preferredCommunicationStyle),
    decisionStyle: String(raw.decisionStyle || DEFAULT_PROFILE.decisionStyle),
    workingHours: String(raw.workingHours || DEFAULT_PROFILE.workingHours),
    recurringRoutines: Array.isArray(raw.recurringRoutines) ? raw.recurringRoutines.map(String) : [],
    longTermProjects: Array.isArray(raw.longTermProjects) ? raw.longTermProjects.map(String) : [],
    goals: Array.isArray(raw.goals) ? raw.goals.map(String) : [],
    frequentWorkflows: Array.isArray(raw.frequentWorkflows) ? raw.frequentWorkflows.map(String) : [],
    approvedPreferences: Array.isArray(raw.approvedPreferences) ? raw.approvedPreferences.map(String) : [],
    learningEnabled: raw.learningEnabled !== false,
    privacyNotice: PRIVACY_NOTICE,
    createdAt: raw.createdAt ? toDate(raw.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: raw.updatedAt ? toDate(raw.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export function generateContextualRecommendations(profile: DigitalTwinProfile): DigitalTwinRecommendation[] {
  const recs: DigitalTwinRecommendation[] = [];

  if (profile.longTermProjects.length > 0) {
    recs.push({
      id: 'rec_project_mission',
      title: `Launch Mission Control tracking for "${profile.longTermProjects[0]}"`,
      rationale: 'Breaking active long-term projects into milestone-tracked autonomous plans reduces manual coordination.',
      suggestedTab: 'missions',
      confidence: 0.91,
      category: 'project',
    });
  } else {
    recs.push({
      id: 'rec_add_project',
      title: 'Define a long-term flagship project in your Digital Twin',
      rationale: 'Adding at least one primary project allows SHEIKH AI to tailor briefings and research around your priorities.',
      suggestedTab: 'twin',
      confidence: 0.86,
      category: 'project',
    });
  }

  if (profile.recurringRoutines.length > 0) {
    recs.push({
      id: 'rec_life_sync',
      title: 'Align daily calendar & habits in Personal Life Manager',
      rationale: `Your active routine "${profile.recurringRoutines[0]}" can be scheduled directly alongside deadlines.`,
      suggestedTab: 'life',
      confidence: 0.88,
      category: 'routine',
    });
  }

  recs.push({
    id: 'rec_knowledge_index',
    title: 'Index reference docs & notes in Infinite Knowledge Brain',
    rationale: 'Grounded RAG citations ensure answers reflect your verified documents and decisions.',
    suggestedTab: 'knowledge',
    confidence: 0.85,
    category: 'knowledge' as unknown as 'efficiency',
  });

  return recs.map((r) => ({
    ...r,
    category: (['workflow', 'routine', 'project', 'efficiency'].includes(r.category) ? r.category : 'efficiency') as DigitalTwinRecommendation['category'],
  }));
}

export async function getDigitalTwinProfile(userId: number | null | undefined, sessionKey = 'guest'): Promise<DigitalTwinProfile> {
  if (!userId || userId <= 0) {
    const existing = guestTwinStore.get(sessionKey);
    const now = new Date().toISOString();
    const prof = existing || { ...DEFAULT_PROFILE, createdAt: now, updatedAt: now };
    prof.recommendations = generateContextualRecommendations(prof);
    guestTwinStore.set(sessionKey, prof);
    return prof;
  }

  const uid = await requireUserUid(userId);
  const docRef = userCol(uid, 'digitalTwin').doc('default');
  const snap = await docRef.get();
  if (!snap.exists) {
    const now = new Date();
    const payload = {
      id: 'default',
      uid,
      preferredCommunicationStyle: DEFAULT_PROFILE.preferredCommunicationStyle,
      decisionStyle: DEFAULT_PROFILE.decisionStyle,
      workingHours: DEFAULT_PROFILE.workingHours,
      recurringRoutines: DEFAULT_PROFILE.recurringRoutines,
      longTermProjects: DEFAULT_PROFILE.longTermProjects,
      goals: DEFAULT_PROFILE.goals,
      frequentWorkflows: DEFAULT_PROFILE.frequentWorkflows,
      approvedPreferences: DEFAULT_PROFILE.approvedPreferences,
      learningEnabled: true,
      createdAt: now,
      updatedAt: now,
    };
    await docRef.set(payload);
    const prof = mapTwinDoc(payload);
    prof.recommendations = generateContextualRecommendations(prof);
    return prof;
  }

  const prof = mapTwinDoc(snap.data() || {});
  prof.recommendations = generateContextualRecommendations(prof);
  return prof;
}

export async function updateDigitalTwinProfile(
  userId: number | null | undefined,
  updates: Partial<{
    preferredCommunicationStyle: string;
    decisionStyle: string;
    workingHours: string;
    recurringRoutines: string[];
    longTermProjects: string[];
    goals: string[];
    frequentWorkflows: string[];
    approvedPreferences: string[];
    learningEnabled: boolean;
  }>,
  sessionKey = 'guest'
): Promise<DigitalTwinProfile> {
  const current = await getDigitalTwinProfile(userId, sessionKey);
  const sanitizeList = (arr: unknown, max = 40) =>
    Array.isArray(arr) ? arr.map((x) => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, max) : undefined;

  const merged: DigitalTwinProfile = {
    ...current,
    preferredCommunicationStyle:
      typeof updates.preferredCommunicationStyle === 'string' && updates.preferredCommunicationStyle.trim()
        ? updates.preferredCommunicationStyle.trim().slice(0, 500)
        : current.preferredCommunicationStyle,
    decisionStyle:
      typeof updates.decisionStyle === 'string'
        ? updates.decisionStyle.trim().slice(0, 500)
        : current.decisionStyle,
    workingHours:
      typeof updates.workingHours === 'string'
        ? updates.workingHours.trim().slice(0, 200)
        : current.workingHours,
    recurringRoutines: sanitizeList(updates.recurringRoutines) ?? current.recurringRoutines,
    longTermProjects: sanitizeList(updates.longTermProjects) ?? current.longTermProjects,
    goals: sanitizeList(updates.goals) ?? current.goals,
    frequentWorkflows: sanitizeList(updates.frequentWorkflows) ?? current.frequentWorkflows,
    approvedPreferences: sanitizeList(updates.approvedPreferences, 60) ?? current.approvedPreferences,
    learningEnabled: typeof updates.learningEnabled === 'boolean' ? updates.learningEnabled : current.learningEnabled,
    updatedAt: new Date().toISOString(),
  };

  if (!userId || userId <= 0) {
    merged.recommendations = generateContextualRecommendations(merged);
    guestTwinStore.set(sessionKey, merged);
    return merged;
  }

  const uid = await requireUserUid(userId);
  await userCol(uid, 'digitalTwin')
    .doc('default')
    .set(
      {
        id: 'default',
        uid,
        preferredCommunicationStyle: merged.preferredCommunicationStyle,
        decisionStyle: merged.decisionStyle,
        workingHours: merged.workingHours,
        recurringRoutines: merged.recurringRoutines,
        longTermProjects: merged.longTermProjects,
        goals: merged.goals,
        frequentWorkflows: merged.frequentWorkflows,
        approvedPreferences: merged.approvedPreferences,
        learningEnabled: merged.learningEnabled,
        createdAt: new Date(current.createdAt),
        updatedAt: new Date(),
      },
      { merge: true }
    );

  merged.recommendations = generateContextualRecommendations(merged);
  return merged;
}

export async function recordTwinObservation(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  observation: string,
  sessionKey = 'guest'
): Promise<{ learned: boolean; profile: DigitalTwinProfile; addedNote?: string }> {
  const clean = observation.trim().slice(0, 400);
  if (!clean) throw new Error('Observation cannot be empty.');
  const profile = await getDigitalTwinProfile(userId, sessionKey);
  if (!profile.learningEnabled) {
    return { learned: false, profile, addedNote: 'Twin learning is currently paused by user preference.' };
  }

  let extractedPreference = clean;
  let category: 'preference' | 'project' | 'goal' | 'routine' | 'workflow' = 'preference';

  if (ai) {
    try {
      const { response: resp } = await generateWithModelFallback(
        ai,
        'gemini-3.1-flash-lite',
        (m) => ({
          model: m,
          contents: `Classify this user-authorized working pattern note into a non-sensitive productivity insight.\nNote: "${clean}"\nNEVER infer protected personal traits (health, religion, politics, finances unless explicitly a goal). Summarize cleanly in <120 chars.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING },
                conciseSummary: { type: Type.STRING },
              },
              required: ['category', 'conciseSummary'],
            },
          },
        }),
        'gemini-4-hydrogen'
      );
      const parsed = JSON.parse(resp.text || '{}');
      if (['preference', 'project', 'goal', 'routine', 'workflow'].includes(parsed.category)) {
        category = parsed.category;
      }
      if (typeof parsed.conciseSummary === 'string' && parsed.conciseSummary.trim()) {
        extractedPreference = parsed.conciseSummary.trim().slice(0, 200);
      }
    } catch {
      // Heuristic classification fallback
    }
  } else {
    const low = clean.toLowerCase();
    if (low.includes('project')) category = 'project';
    else if (low.includes('goal')) category = 'goal';
    else if (low.includes('morning') || low.includes('daily') || low.includes('routine')) category = 'routine';
    else if (low.includes('workflow')) category = 'workflow';
  }

  const patch: Record<string, string[]> = {};
  if (category === 'project') {
    patch.longTermProjects = Array.from(new Set([extractedPreference, ...profile.longTermProjects])).slice(0, 40);
  } else if (category === 'goal') {
    patch.goals = Array.from(new Set([extractedPreference, ...profile.goals])).slice(0, 40);
  } else if (category === 'routine') {
    patch.recurringRoutines = Array.from(new Set([extractedPreference, ...profile.recurringRoutines])).slice(0, 40);
  } else if (category === 'workflow') {
    patch.frequentWorkflows = Array.from(new Set([extractedPreference, ...profile.frequentWorkflows])).slice(0, 40);
  } else {
    patch.approvedPreferences = Array.from(new Set([extractedPreference, ...profile.approvedPreferences])).slice(0, 60);
  }

  const updated = await updateDigitalTwinProfile(userId, patch, sessionKey);
  return { learned: true, profile: updated, addedNote: extractedPreference };
}

export async function resetDigitalTwinProfile(userId: number | null | undefined, sessionKey = 'guest'): Promise<DigitalTwinProfile> {
  return updateDigitalTwinProfile(
    userId,
    {
      preferredCommunicationStyle: DEFAULT_PROFILE.preferredCommunicationStyle,
      decisionStyle: DEFAULT_PROFILE.decisionStyle,
      workingHours: DEFAULT_PROFILE.workingHours,
      recurringRoutines: [],
      longTermProjects: [],
      goals: [],
      frequentWorkflows: [],
      approvedPreferences: [],
      learningEnabled: true,
    },
    sessionKey
  );
}

export function getSuggestedTabLabel(tab: NavigationTab): string {
  return tab;
}

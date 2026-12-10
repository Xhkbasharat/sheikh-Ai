import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';
import { generateWithModelFallback } from './geminiResilience.ts';
import { recordGeminiCall } from './geminiModelRegistry.ts';
import { getAuthorityStatus } from './masterAuthorityService.ts';
import { listUniversalFiles } from './computerFileIntelService.ts';
import { listCommandHistory } from './osWorkbenchService.ts';
import { getDigitalTwinProfile } from './digitalTwinService.ts';
import { listUserMemories } from './memoryService.ts';

const CACHE_DIR = path.resolve(process.cwd(), '.sheikh_cache');
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

export type RecallEntryKind = 'fact' | 'preference' | 'decision' | 'learning' | 'project' | 'person';

export interface PerfectRecallItem {
  id: string;
  kind: RecallEntryKind;
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  supersedesId?: string | null;
}

export interface RecallSourceMatch {
  id: string;
  sourceKind: 'recall_vault' | 'uploaded_file' | 'authority_audit' | 'command_history' | 'digital_twin' | 'cloud_memory';
  title: string;
  snippet: string;
  timestamp: string;
  score: number;
}

export interface PredictiveRecallSuggestion {
  id: string;
  title: string;
  rationale: string;
  recommendedWorkspace: string;
  suggestedPrompt: string;
  confidence: number;
}

interface RecallStoreState {
  entries: PerfectRecallItem[];
}

const recallStores = new Map<string, RecallStoreState>();

function scopeHash(scopeKey: string): string {
  return crypto.createHash('sha256').update(scopeKey || 'local').digest('hex').slice(0, 20);
}

function storeFilePath(scopeKey: string): string {
  return path.join(CACHE_DIR, `recall_${scopeHash(scopeKey)}.json`);
}

function loadRecallStore(scopeKey: string): RecallStoreState {
  const existing = recallStores.get(scopeKey);
  if (existing) return existing;
  try {
    const file = storeFilePath(scopeKey);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<RecallStoreState>;
      const state: RecallStoreState = {
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      };
      recallStores.set(scopeKey, state);
      return state;
    }
  } catch {
    // fallback clean store
  }
  const fresh: RecallStoreState = { entries: [] };
  recallStores.set(scopeKey, fresh);
  return fresh;
}

function persistRecallStore(scopeKey: string, state: RecallStoreState): void {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(storeFilePath(scopeKey), JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // non-fatal
  }
}

export class PermissionDeniedError extends Error {
  statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'PermissionDeniedError';
  }
}

function assertMemoryWriteAllowed(scopeKey: string, firebaseEmail?: string | null, ownerToken?: string | null): void {
  const authStatus = getAuthorityStatus(scopeKey, { firebaseEmail, ownerToken });
  if (authStatus.isLocked) {
    throw new PermissionDeniedError('SHEIKH AI is locked. Unlock Owner Control Mode to modify memories.');
  }
  if (!authStatus.permissions.memoryWrite) {
    throw new PermissionDeniedError('Memory writes are disabled by Owner Permissions (memoryWrite = false).');
  }
}

export function listPerfectRecallEntries(scopeKey: string): PerfectRecallItem[] {
  const store = loadRecallStore(scopeKey);
  return [...store.entries].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

export function storePerfectRecallEntry(
  scopeKey: string,
  input: {
    kind?: RecallEntryKind;
    title?: string;
    content: string;
    tags?: string[];
    pinned?: boolean;
  },
  authContext?: { firebaseEmail?: string | null; ownerToken?: string | null }
): { entry: PerfectRecallItem; supersededEntry?: PerfectRecallItem | null } {
  assertMemoryWriteAllowed(scopeKey, authContext?.firebaseEmail, authContext?.ownerToken);

  const content = String(input.content || '').trim();
  if (content.length < 3) {
    throw new Error('Memory content must be at least 3 characters.');
  }

  const validKinds = new Set<RecallEntryKind>(['fact', 'preference', 'decision', 'learning', 'project', 'person']);
  const kind: RecallEntryKind = input.kind && validKinds.has(input.kind) ? input.kind : 'fact';
  const title =
    String(input.title || '').trim() ||
    content
      .split(/[.!?\n]/)[0]
      .trim()
      .slice(0, 72) ||
    'Saved Note';

  const store = loadRecallStore(scopeKey);
  // Detect obvious potential replacement (same kind & similar normalized title)
  const normTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const existingOverlap = store.entries.find(
    (e) =>
      e.kind === kind &&
      e.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === normTitle &&
      e.content.toLowerCase() !== content.toLowerCase()
  );

  const now = new Date().toISOString();
  const entry: PerfectRecallItem = {
    id: `rec_${crypto.randomBytes(5).toString('hex')}`,
    kind,
    title: title.slice(0, 120),
    content: content.slice(0, 4000),
    tags: Array.isArray(input.tags)
      ? input.tags.map((t) => String(t).trim().slice(0, 32)).filter(Boolean).slice(0, 8)
      : [kind],
    pinned: Boolean(input.pinned),
    createdAt: now,
    updatedAt: now,
    supersedesId: existingOverlap?.id || null,
  };

  store.entries = [entry, ...store.entries].slice(0, 400);
  persistRecallStore(scopeKey, store);

  return { entry, supersededEntry: existingOverlap || null };
}

export function togglePinPerfectRecallEntry(
  scopeKey: string,
  id: string,
  authContext?: { firebaseEmail?: string | null; ownerToken?: string | null }
): PerfectRecallItem {
  assertMemoryWriteAllowed(scopeKey, authContext?.firebaseEmail, authContext?.ownerToken);
  const store = loadRecallStore(scopeKey);
  const idx = store.entries.findIndex((e) => e.id === id);
  if (idx < 0) throw new Error('Recall entry not found.');
  store.entries[idx] = {
    ...store.entries[idx],
    pinned: !store.entries[idx].pinned,
    updatedAt: new Date().toISOString(),
  };
  persistRecallStore(scopeKey, store);
  return store.entries[idx];
}

export function deletePerfectRecallEntry(
  scopeKey: string,
  id: string,
  authContext?: { firebaseEmail?: string | null; ownerToken?: string | null }
): boolean {
  assertMemoryWriteAllowed(scopeKey, authContext?.firebaseEmail, authContext?.ownerToken);
  const store = loadRecallStore(scopeKey);
  const before = store.entries.length;
  store.entries = store.entries.filter((e) => e.id !== id);
  if (store.entries.length === before) return false;
  persistRecallStore(scopeKey, store);
  return true;
}

export async function queryPerfectRecall(
  ai: GoogleGenAI | null,
  scopeKey: string,
  question: string,
  dbUserId?: number | null
): Promise<{
  answer: string;
  matches: RecallSourceMatch[];
  searchedSourcesCount: number;
}> {
  const cleanQ = String(question || '').trim();
  if (!cleanQ) {
    throw new Error('Enter a recall question or topic to search.');
  }

  const tokens = cleanQ
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  const scoreText = (hay: string, pinnedBonus = 0): number => {
    const lower = hay.toLowerCase();
    let score = pinnedBonus;
    for (const tok of tokens) {
      if (lower.includes(tok)) score += 2.5;
    }
    if (lower.includes(cleanQ.toLowerCase())) score += 5;
    return score;
  };

  const candidates: RecallSourceMatch[] = [];

  // 1. Local/session Recall Store
  const recallEntries = loadRecallStore(scopeKey).entries;
  for (const r of recallEntries) {
    const sc = scoreText(`${r.kind} ${r.title} ${r.content} ${r.tags.join(' ')}`, r.pinned ? 0.5 : 0);
    candidates.push({
      id: r.id,
      sourceKind: 'recall_vault',
      title: `${r.title} [${r.kind}]`,
      snippet: r.content.slice(0, 320),
      timestamp: r.updatedAt,
      score: sc || 0.1,
    });
  }

  // 2. Universal File Intelligence
  const uFiles = listUniversalFiles(scopeKey);
  for (const uf of uFiles) {
    const sc = scoreText(`${uf.fileName} ${uf.summary} ${uf.extractedTextPreview}`);
    if (sc > 0 || tokens.length === 0) {
      candidates.push({
        id: uf.id,
        sourceKind: 'uploaded_file',
        title: `File: ${uf.fileName}`,
        snippet: (uf.summary || uf.extractedTextPreview).slice(0, 300),
        timestamp: uf.createdAt,
        score: sc || 0.1,
      });
    }
  }

  // 3. Command History
  const cmds = listCommandHistory(scopeKey);
  for (const c of cmds.slice(0, 40)) {
    const sc = scoreText(`${c.command} ${c.summary}`);
    if (sc > 0) {
      candidates.push({
        id: c.id,
        sourceKind: 'command_history',
        title: `Command: ${c.command.slice(0, 80)}`,
        snippet: c.summary.slice(0, 240),
        timestamp: c.createdAt,
        score: sc,
      });
    }
  }

  // 4. Master Authority Audit Ledger
  const ledger = getAuthorityStatus(scopeKey).auditLedger;
  for (const aud of ledger.slice(0, 40)) {
    const sc = scoreText(`${aud.title} ${aud.detail} ${aud.target}`);
    if (sc > 0) {
      candidates.push({
        id: aud.id,
        sourceKind: 'authority_audit',
        title: `Audit: ${aud.title}`,
        snippet: `${aud.detail} (${aud.outcome})`.slice(0, 240),
        timestamp: aud.timestamp,
        score: sc,
      });
    }
  }

  // 5. Digital Twin Profile
  try {
    const twin = await getDigitalTwinProfile(dbUserId, scopeKey);
    const twinText = [
      twin.preferredCommunicationStyle,
      twin.decisionStyle,
      twin.workingHours,
      ...twin.longTermProjects,
      ...twin.goals,
      ...twin.approvedPreferences,
      ...twin.recurringRoutines,
    ].join(' · ');
    const sc = scoreText(twinText);
    if (sc > 0) {
      candidates.push({
        id: 'twin_profile',
        sourceKind: 'digital_twin',
        title: 'Personal Digital Twin Profile',
        snippet: twinText.slice(0, 300),
        timestamp: twin.updatedAt,
        score: sc,
      });
    }
  } catch {
    // non-fatal
  }

  // 6. Authenticated encrypted Vault Memories (when Firebase user active)
  if (dbUserId && dbUserId > 0) {
    try {
      const vault = await listUserMemories(dbUserId);
      for (const m of vault.slice(0, 60)) {
        const sc = scoreText(`${m.title} ${m.category} ${m.content}`);
        candidates.push({
          id: `mem_${m.id}`,
          sourceKind: 'cloud_memory',
          title: `${m.title} (${m.category})`,
          snippet: m.content.slice(0, 280),
          timestamp: m.updatedAt,
          score: sc || 0.1,
        });
      }
    } catch {
      // fallback if cloud DB offline
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates.filter((c) => c.score >= 1.5).slice(0, 8);
  const effectiveMatches = top.length > 0 ? top : candidates.slice(0, 5);

  if (effectiveMatches.length === 0) {
    return {
      answer: `I checked your recall vault, uploaded files, command log, and Digital Twin, Sir, and found no saved record matching "${cleanQ}" yet.`,
      matches: [],
      searchedSourcesCount: 6,
    };
  }

  let answer = `Found ${effectiveMatches.length} relevant record(s), Sir:\n\n${effectiveMatches
    .slice(0, 4)
    .map((m) => `- **${m.title}** (${m.sourceKind.replace(/_/g, ' ')}): ${m.snippet}`)
    .join('\n')}`;

  if (ai) {
    const t0 = Date.now();
    try {
      const evidence = effectiveMatches
        .map(
          (m, idx) =>
            `[${idx + 1}] (${m.sourceKind} · ${m.timestamp.slice(0, 10)}) ${m.title}\n${m.snippet}`
        )
        .join('\n\n');

      const resp = await generateWithModelFallback(
        ai,
        PRIMARY_MODEL,
        (model) => ({
          model,
          contents: `You are SHEIKH AI's Perfect Recall System.
Answer the owner's recall question clearly in 2-4 crisp sentences addressed calmly to "Sir", referencing exact saved notes, decisions, files, or dates from the evidence below. If there is a newer decision overriding an older one, highlight the latest state.

Question: "${cleanQ}"

Evidence across personal memory layers:
${evidence.slice(0, 9000)}`,
        }),
        FALLBACK_MODEL
      );
      recordGeminiCall(resp.modelUsed, true, Date.now() - t0);
      if (resp.response.text) {
        answer = resp.response.text.trim();
      }
    } catch {
      recordGeminiCall(PRIMARY_MODEL, false, Date.now() - t0);
    }
  }

  return {
    answer,
    matches: effectiveMatches,
    searchedSourcesCount: 6,
  };
}

export async function generatePredictiveRecallSuggestions(
  ai: GoogleGenAI | null,
  scopeKey: string,
  dbUserId?: number | null
): Promise<PredictiveRecallSuggestion[]> {
  const recallEntries = loadRecallStore(scopeKey).entries.slice(0, 15);
  const files = listUniversalFiles(scopeKey).slice(0, 8);
  const twin = await getDigitalTwinProfile(dbUserId, scopeKey).catch(() => null);

  const fallback: PredictiveRecallSuggestion[] = [
    {
      id: 'pred_recall_review',
      title: recallEntries[0] ? `Follow up on "${recallEntries[0].title}"` : 'Capture key project decisions in Perfect Recall',
      rationale: recallEntries[0]
        ? 'Your most recent pinned or stored recall note can be expanded into tracked tasks or briefs.'
        : 'Saving core project facts and preferences enables cross-session recall and predictive briefings.',
      recommendedWorkspace: 'memory',
      suggestedPrompt: recallEntries[0] ? `Recall everything about ${recallEntries[0].title}` : 'Open memory vault',
      confidence: 0.86,
    },
    {
      id: 'pred_twin_align',
      title: twin?.longTermProjects[0]
        ? `Advance flagship project: ${twin.longTermProjects[0]}`
        : 'Calibrate Personal Digital Twin & Learning Track',
      rationale: 'Aligning working hours, communication style, and active projects personalizes every executive briefing.',
      recommendedWorkspace: 'twin',
      suggestedPrompt: 'Open digital twin',
      confidence: 0.82,
    },
    {
      id: 'pred_file_digest',
      title: files[0] ? `Cross-query indexed file "${files[0].fileName}"` : 'Index reference documents in File Intelligence',
      rationale: files[0]
        ? 'Extract open action items or risks directly from your recently uploaded documents.'
        : 'Upload PDFs, spreadsheets, or code docs once to make them searchable via voice.',
      recommendedWorkspace: 'os_workbench',
      suggestedPrompt: 'Open file manager',
      confidence: 0.79,
    },
  ];

  if (!ai || (recallEntries.length === 0 && files.length === 0 && (!twin || twin.longTermProjects.length === 0))) {
    return fallback;
  }

  const t0 = Date.now();
  try {
    const resp = await generateWithModelFallback(
      ai,
      FALLBACK_MODEL,
      (model) => ({
        model,
        contents: `Generate 3 realistic, actionable predictive intelligence suggestions for the owner based strictly on this workspace state.
Recall Notes: ${recallEntries.map((r) => `${r.kind}: ${r.title} - ${r.content.slice(0, 120)}`).join(' | ') || 'None'}
Files: ${files.map((f) => f.fileName).join(', ') || 'None'}
Twin Projects: ${twin?.longTermProjects.join(', ') || 'None'}
Twin Goals: ${twin?.goals.join(', ') || 'None'}

Return STRICT JSON array of 3 objects with fields: title, rationale, recommendedWorkspace (one of: memory, twin, os_workbench, tasks, creative_lab, research), suggestedPrompt, confidence (0.6-0.98).`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                rationale: { type: Type.STRING },
                recommendedWorkspace: { type: Type.STRING },
                suggestedPrompt: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
              },
              required: ['title', 'rationale', 'recommendedWorkspace', 'suggestedPrompt', 'confidence'],
            },
          },
        },
      }),
      PRIMARY_MODEL
    );
    recordGeminiCall(resp.modelUsed, true, Date.now() - t0);
    const parsed = JSON.parse((resp.response.text || '[]').trim());
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.slice(0, 4).map((item: any, idx: number) => ({
        id: `pred_${idx}_${Date.now()}`,
        title: String(item.title || 'Recommended Action').slice(0, 90),
        rationale: String(item.rationale || '').slice(0, 220),
        recommendedWorkspace: String(item.recommendedWorkspace || 'memory'),
        suggestedPrompt: String(item.suggestedPrompt || ''),
        confidence: Math.min(0.99, Math.max(0.5, Number(item.confidence) || 0.8)),
      }));
    }
  } catch {
    recordGeminiCall(FALLBACK_MODEL, false, Date.now() - t0);
  }

  return fallback;
}

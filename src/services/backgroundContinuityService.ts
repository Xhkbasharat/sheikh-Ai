import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { generateWithModelFallback } from './geminiResilience.ts';
import { getGeminiEngineReport, recordGeminiCall } from './geminiModelRegistry.ts';
import { getAuthorityStatus, recordAuthorityAudit } from './masterAuthorityService.ts';
import { listPerfectRecallEntries } from './perfectRecallService.ts';
import { dispatchSystemAlert } from './notificationService.ts';
import { getLifeOverview } from './lifeManagerService.ts';
import { listCalendarEvents } from './googleWorkspaceService.ts';

const CACHE_DIR = path.resolve(process.cwd(), '.sheikh_cache');
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

export interface ContinuityTaskRecord {
  id: string;
  title: string;
  objective: string;
  taskType: 'research' | 'monitor' | 'digest' | 'scheduler';
  intervalMinutes: number;
  status: 'pending' | 'running' | 'paused' | 'waiting_approval' | 'completed' | 'failed';
  progressPercent: number;
  runsCount: number;
  maxRuns: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastOutput: string;
  requiresApproval: boolean;
  approved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutiveBriefingRecord {
  id: string;
  createdAt: string;
  headline: string;
  markdown: string;
  voiceSummary: string;
  metrics: {
    activeTasks: number;
    recallNotes: number;
    pendingUpdates: number;
    geminiHealthy: boolean;
  };
}

interface ContinuityStoreState {
  scopeKey: string;
  tasks: ContinuityTaskRecord[];
  briefings: ExecutiveBriefingRecord[];
}

const stores = new Map<string, ContinuityStoreState>();
let schedulerStarted = false;

function scopeHash(scopeKey: string): string {
  return crypto.createHash('sha256').update(scopeKey || 'local').digest('hex').slice(0, 20);
}

function storePath(scopeKey: string): string {
  return path.join(CACHE_DIR, `continuity_${scopeHash(scopeKey)}.json`);
}

function loadStore(scopeKey: string): ContinuityStoreState {
  const existing = stores.get(scopeKey);
  if (existing) return existing;
  try {
    const file = storePath(scopeKey);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<ContinuityStoreState>;
      const state: ContinuityStoreState = {
        scopeKey: parsed.scopeKey || scopeKey,
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        briefings: Array.isArray(parsed.briefings) ? parsed.briefings : [],
      };
      stores.set(scopeKey, state);
      return state;
    }
  } catch {
    // fallback clean store
  }
  const fresh: ContinuityStoreState = { scopeKey, tasks: [], briefings: [] };
  stores.set(scopeKey, fresh);
  return fresh;
}

function saveStore(scopeKey: string, state: ContinuityStoreState): void {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(storePath(scopeKey), JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // non-fatal
  }
}

export class ContinuityPermissionError extends Error {
  statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'ContinuityPermissionError';
  }
}

function assertAutomationAllowed(
  scopeKey: string,
  authCtx?: { firebaseEmail?: string | null; ownerToken?: string | null }
): void {
  const status = getAuthorityStatus(scopeKey, authCtx);
  if (status.isLocked) {
    throw new ContinuityPermissionError('SHEIKH AI is locked. Unlock Owner Control Mode to manage background tasks.');
  }
  if (status.emergencyStopped) {
    throw new ContinuityPermissionError('Emergency Stop is engaged. Resume operations in Master Control first.');
  }
  if (!status.permissions.automations) {
    throw new ContinuityPermissionError('Background automations are disabled by Owner Permissions (automations = false).');
  }
}

export function listContinuityState(scopeKey: string): {
  tasks: ContinuityTaskRecord[];
  briefings: ExecutiveBriefingRecord[];
  automationsEnabled: boolean;
  emergencyStopped: boolean;
} {
  const store = loadStore(scopeKey);
  const auth = getAuthorityStatus(scopeKey);
  return {
    tasks: store.tasks,
    briefings: store.briefings.slice(0, 12),
    automationsEnabled: auth.permissions.automations,
    emergencyStopped: auth.emergencyStopped,
  };
}

export function createContinuityTask(
  scopeKey: string,
  input: {
    title: string;
    objective: string;
    taskType?: ContinuityTaskRecord['taskType'];
    intervalMinutes?: number;
    maxRuns?: number;
    requiresApproval?: boolean;
  },
  authCtx?: { firebaseEmail?: string | null; ownerToken?: string | null },
  dbUserId?: number | null
): ContinuityTaskRecord {
  assertAutomationAllowed(scopeKey, authCtx);
  const title = String(input.title || '').trim();
  const objective = String(input.objective || '').trim();
  if (title.length < 2 || objective.length < 3) {
    throw new Error('Provide both a title and objective for the background task.');
  }

  const validTypes = new Set<ContinuityTaskRecord['taskType']>(['research', 'monitor', 'digest', 'scheduler']);
  const taskType: ContinuityTaskRecord['taskType'] =
    input.taskType && validTypes.has(input.taskType) ? input.taskType : 'research';
  const intervalMinutes = Math.min(1440, Math.max(1, Math.round(Number(input.intervalMinutes || 30))));
  const maxRuns = Math.min(100, Math.max(1, Math.round(Number(input.maxRuns || 3))));
  const requiresApproval = Boolean(input.requiresApproval);
  const now = new Date().toISOString();

  const task: ContinuityTaskRecord = {
    id: `ctask_${crypto.randomBytes(4).toString('hex')}`,
    title: title.slice(0, 140),
    objective: objective.slice(0, 1000),
    taskType,
    intervalMinutes,
    status: requiresApproval ? 'waiting_approval' : 'running',
    progressPercent: 0,
    runsCount: 0,
    maxRuns,
    lastRunAt: null,
    nextRunAt: requiresApproval ? null : new Date(Date.now() + intervalMinutes * 60_000).toISOString(),
    lastOutput: requiresApproval
      ? 'Awaiting explicit owner approval before first background execution.'
      : 'Scheduled and active within authorized scope.',
    requiresApproval,
    approved: !requiresApproval,
    createdAt: now,
    updatedAt: now,
  };

  const store = loadStore(scopeKey);
  store.tasks = [task, ...store.tasks].slice(0, 40);
  saveStore(scopeKey, store);

  recordAuthorityAudit(
    scopeKey,
    {
      kind: 'command',
      title: `Background Task Created: ${task.title}`,
      detail: `Type: ${task.taskType}, interval: ${task.intervalMinutes}m, max runs: ${task.maxRuns}.`,
      target: 'background_continuity',
      outcome: task.status === 'waiting_approval' ? 'pending' : 'completed',
      sourceType: 'direct_owner_command',
      reversible: true,
      relatedId: task.id,
    },
    dbUserId
  );

  return task;
}

export async function runContinuityTaskStep(
  ai: GoogleGenAI | null,
  scopeKey: string,
  taskId: string,
  authCtx?: { firebaseEmail?: string | null; ownerToken?: string | null },
  dbUserId?: number | null
): Promise<ContinuityTaskRecord> {
  assertAutomationAllowed(scopeKey, authCtx);
  const store = loadStore(scopeKey);
  const idx = store.tasks.findIndex((t) => t.id === taskId);
  if (idx < 0) throw new Error('Background task not found.');

  const task = store.tasks[idx];
  if (task.requiresApproval && !task.approved) {
    throw new ContinuityPermissionError('Task is awaiting owner approval before execution.');
  }

  const nextRunNumber = task.runsCount + 1;
  let output = `Run #${nextRunNumber}/${task.maxRuns} verified for "${task.title}" (${task.taskType}).`;

  if (ai) {
    const t0 = Date.now();
    try {
      const resp = await generateWithModelFallback(
        ai,
        FALLBACK_MODEL,
        (model) => ({
          model,
          contents: `You are executing step ${nextRunNumber} of ${task.maxRuns} for an authorized continuous background task inside SHEIKH AI.
Task Title: ${task.title}
Task Type: ${task.taskType}
Objective: ${task.objective}
Previous Output: ${task.lastOutput}

Provide a concise, concrete status update / finding in 2-3 sentences suitable for notification delivery.`,
        }),
        PRIMARY_MODEL
      );
      recordGeminiCall(resp.modelUsed, true, Date.now() - t0);
      if (resp.response.text) {
        output = resp.response.text.trim().slice(0, 900);
      }
    } catch {
      recordGeminiCall(FALLBACK_MODEL, false, Date.now() - t0);
    }
  }

  const completed = nextRunNumber >= task.maxRuns;
  const now = new Date().toISOString();
  const updated: ContinuityTaskRecord = {
    ...task,
    runsCount: nextRunNumber,
    progressPercent: Math.min(100, Math.round((nextRunNumber / task.maxRuns) * 100)),
    status: completed ? 'completed' : 'running',
    lastRunAt: now,
    nextRunAt: completed ? null : new Date(Date.now() + task.intervalMinutes * 60_000).toISOString(),
    lastOutput: output,
    updatedAt: now,
  };

  store.tasks[idx] = updated;
  saveStore(scopeKey, store);

  if (dbUserId && (completed || nextRunNumber === 1)) {
    await dispatchSystemAlert(dbUserId, {
      kind: 'task_completed',
      title: completed ? `Task Completed: ${updated.title}` : `Task Progress: ${updated.title}`,
      message: updated.lastOutput,
      voiceAnnouncement: completed ? `Sir, background task ${updated.title} is complete.` : undefined,
    }).catch(() => {});
  }

  return updated;
}

export function setContinuityTaskControl(
  scopeKey: string,
  taskId: string,
  action: 'pause' | 'resume' | 'approve',
  authCtx?: { firebaseEmail?: string | null; ownerToken?: string | null }
): ContinuityTaskRecord {
  const status = getAuthorityStatus(scopeKey, authCtx);
  if (status.isLocked) {
    throw new ContinuityPermissionError('SHEIKH AI is locked.');
  }
  if ((action === 'resume' || action === 'approve') && (!status.permissions.automations || status.emergencyStopped)) {
    throw new ContinuityPermissionError('Cannot resume while automations are disabled or emergency stop is active.');
  }

  const store = loadStore(scopeKey);
  const idx = store.tasks.findIndex((t) => t.id === taskId);
  if (idx < 0) throw new Error('Background task not found.');
  const task = store.tasks[idx];
  const now = new Date().toISOString();

  let updated: ContinuityTaskRecord = { ...task, updatedAt: now };
  if (action === 'pause') {
    updated.status = 'paused';
    updated.nextRunAt = null;
  } else if (action === 'approve') {
    updated.approved = true;
    updated.status = 'running';
    updated.nextRunAt = new Date(Date.now() + task.intervalMinutes * 60_000).toISOString();
    updated.lastOutput = 'Approved by owner; active in continuity queue.';
  } else if (action === 'resume') {
    if (task.runsCount >= task.maxRuns) {
      updated.status = 'completed';
    } else {
      updated.status = 'running';
      updated.nextRunAt = new Date(Date.now() + task.intervalMinutes * 60_000).toISOString();
    }
  }

  store.tasks[idx] = updated;
  saveStore(scopeKey, store);
  return updated;
}

export function deleteContinuityTask(
  scopeKey: string,
  taskId: string,
  authCtx?: { firebaseEmail?: string | null; ownerToken?: string | null }
): boolean {
  const status = getAuthorityStatus(scopeKey, authCtx);
  if (status.isLocked) throw new ContinuityPermissionError('SHEIKH AI is locked.');
  const store = loadStore(scopeKey);
  const before = store.tasks.length;
  store.tasks = store.tasks.filter((t) => t.id !== taskId);
  if (store.tasks.length === before) return false;
  saveStore(scopeKey, store);
  return true;
}

export async function generateExecutiveDailyBriefing(
  ai: GoogleGenAI | null,
  scopeKey: string,
  options: { dbUserId?: number | null; googleAccessToken?: string | null; city?: string } = {}
): Promise<ExecutiveBriefingRecord> {
  const store = loadStore(scopeKey);
  const authority = getAuthorityStatus(scopeKey);
  const recallNotes = listPerfectRecallEntries(scopeKey).slice(0, 5);
  const geminiReport = await getGeminiEngineReport(ai, false);
  const life = await getLifeOverview(options.dbUserId ?? null, scopeKey).catch(() => ({
    goals: [],
    habits: [],
  }));
  const calendarEvents: Array<{ summary?: string }> =
    options.dbUserId && options.googleAccessToken
      ? await listCalendarEvents(options.dbUserId, options.googleAccessToken, { maxResults: 5 }).catch(() => [])
      : [];

  const runningTasks = store.tasks.filter((t) => t.status === 'running' || t.status === 'waiting_approval');
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  let markdown = `### Executive Briefing — ${dateStr} (${timeStr})\n\n` +
    `- **System Authority:** Version v${authority.currentVersion} · ${authority.isLocked ? 'Locked' : 'Operational'} · ${authority.pendingUpdatesCount} update(s) awaiting approval\n` +
    `- **Background Continuity:** ${runningTasks.length} active/queued task(s) (${authority.permissions.automations ? 'Automations enabled' : 'Automations paused'})\n` +
    `- **Recent Recall Highlights:** ${recallNotes.length > 0 ? recallNotes.map((r) => r.title).join(', ') : 'No saved recall notes yet'}\n` +
    `- **Schedule & Habits:** ${calendarEvents.length} calendar event(s) · ${life.goals.length} tracked goal(s) · ${life.habits.length} habit(s)\n`;
  let headline = `Executive Briefing · ${dateStr}`;
  let voiceSummary = `Good ${now.getHours() < 12 ? 'morning' : now.getHours() < 18 ? 'afternoon' : 'evening'}, Sir. You have ${runningTasks.length} active background task${runningTasks.length === 1 ? '' : 's'} and ${authority.pendingUpdatesCount} pending system update${authority.pendingUpdatesCount === 1 ? '' : 's'}.`;

  if (ai) {
    const t0 = Date.now();
    try {
      const resp = await generateWithModelFallback(
        ai,
        PRIMARY_MODEL,
        (model) => ({
          model,
          contents: `Create a concise, executive-grade Daily Briefing for SHEIKH AI's owner ("Sir") from this verified telemetry:
Date/Time: ${dateStr}, ${timeStr}
System Version: v${authority.currentVersion}
Automations Permission: ${authority.permissions.automations ? 'Enabled' : 'Disabled'}
Pending Software Updates: ${authority.pendingUpdatesCount}
Active Background Tasks (${runningTasks.length}): ${runningTasks.map((t) => `${t.title} (${t.progressPercent}%)`).join('; ') || 'None'}
Recent Recall Items (${recallNotes.length}): ${recallNotes.map((r) => `${r.title}: ${r.content.slice(0, 100)}`).join(' | ') || 'None'}
Life Goals (${life.goals.length}): ${life.goals.slice(0, 3).map((g) => `${g.title} (${g.progressPercent}%)`).join(', ') || 'None'}
Calendar Events Today: ${calendarEvents.slice(0, 4).map((e) => e.summary || 'Scheduled Event').join(', ') || 'No calendar synced'}

Format in clean Markdown with short bullet sections: Priorities, Background Tasks, Memory & Schedule, and Recommended First Action. Under 180 words.`,
        }),
        FALLBACK_MODEL
      );
      recordGeminiCall(resp.modelUsed, true, Date.now() - t0);
      if (resp.response.text) {
        markdown = resp.response.text.trim();
        const firstLine = markdown.split('\n').find((l) => l.trim().length > 4)?.replace(/^#+\s*/, '').trim();
        if (firstLine) headline = firstLine.slice(0, 90);
      }
    } catch {
      recordGeminiCall(PRIMARY_MODEL, false, Date.now() - t0);
    }
  }

  const briefing: ExecutiveBriefingRecord = {
    id: `brief_${crypto.randomBytes(4).toString('hex')}`,
    createdAt: now.toISOString(),
    headline,
    markdown,
    voiceSummary,
    metrics: {
      activeTasks: runningTasks.length,
      recallNotes: recallNotes.length,
      pendingUpdates: authority.pendingUpdatesCount,
      geminiHealthy: Boolean(geminiReport.configured),
    },
  };

  store.briefings = [briefing, ...store.briefings].slice(0, 20);
  saveStore(scopeKey, store);
  return briefing;
}

export function startContinuityScheduler(ai: GoogleGenAI | null): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  setInterval(async () => {
    try {
      if (!fs.existsSync(CACHE_DIR)) return;
      const files = fs.readdirSync(CACHE_DIR).filter((f) => f.startsWith('continuity_') && f.endsWith('.json'));
      const nowMs = Date.now();
      for (const file of files) {
        try {
          const parsed = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, file), 'utf-8')) as ContinuityStoreState;
          if (!parsed.scopeKey || !Array.isArray(parsed.tasks)) continue;
          const auth = getAuthorityStatus(parsed.scopeKey);
          if (auth.isLocked || auth.emergencyStopped || !auth.permissions.automations) continue;

          for (const task of parsed.tasks) {
            if (
              task.status === 'running' &&
              task.approved &&
              task.nextRunAt &&
              new Date(task.nextRunAt).getTime() <= nowMs
            ) {
              await runContinuityTaskStep(ai, parsed.scopeKey, task.id).catch(() => {});
            }
          }
        } catch {
          // skip corrupt cache file
        }
      }
    } catch {
      // non-fatal scheduler guard
    }
  }, 30_000).unref();
}

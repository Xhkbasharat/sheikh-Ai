import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { adminDb } from '../lib/firebase-admin.ts';
import {
  isTransientDbConnectionError,
  listAllUsers,
  nextNumericId,
  requireUserUid,
  testFirestoreConnection,
  toDate,
  toDateOrNull,
  userCol,
} from '../lib/firestore.ts';
import { generateUserBriefing } from './briefingService.ts';
import {
  dispatchNotification,
  isFcmAdminReady,
  listDevicePushTokens,
  listUserNotifications,
} from './notificationService.ts';
import {
  sanitizeExternalContent,
  validatePublicHttpUrl,
  writeWorkspaceAuditLog,
} from './promptInjectionGuard.ts';
import {
  computeNextRunAt,
  getZonedDateParts,
  normalizeTimeZone,
  parseNaturalLanguageReminder,
} from './scheduleEngine.ts';
import type {
  AutomationWorkflowItem,
  BackgroundJobItem,
  BackgroundJobRunItem,
  BackgroundJobType,
  BrowserMonitorItemExtended,
  ProactiveDashboardPayload,
  ProactivePreferencesItem,
  ScheduleConfig,
  ScheduleType,
  SmartReminderItem,
  VoiceLanguageCode,
  WorkflowActionType,
  WorkflowConditionType,
  WorkflowTriggerType,
} from '../types/database.ts';

const WORKER_ID = `worker_${process.pid}_${crypto.randomBytes(3).toString('hex')}`;
const TICK_INTERVAL_MS = 15_000;
const STALE_LOCK_MS = 180_000; // 3 minutes
const MIN_MONITOR_INTERVAL_MINUTES = 5;

let schedulerTimer: NodeJS.Timeout | null = null;
let schedulerRunning = false;
let schedulerActive = false;
let schedulerRecoveryDone = false;
let schedulerWasOffline = false;
let lastTickAt: Date | null = null;

function logSchedulerOfflineOnce(context: string) {
  if (!schedulerWasOffline) {
    schedulerWasOffline = true;
    console.log(`[ProactiveScheduler] ${context}`);
  }
}

interface ProactivePreferencesDoc {
  id: number;
  userId: number;
  proactiveEnabled: boolean;
  dailyMorningBriefing: boolean;
  eveningSummary: boolean;
  dailyScheduleOverview: boolean;
  deadlineAlerts: boolean;
  taskReminders: boolean;
  weeklyProductivityReport: boolean;
  scheduledResearch: boolean;
  websiteMonitoring: boolean;
  recurringTaskTracking: boolean;
  followUpNotifications: boolean;
  timezone: string;
  morningBriefingTime: string;
  eveningSummaryTime: string;
  weeklyReportDay: number;
  preferredLanguage: string;
  inAppNotificationsEnabled: boolean;
  webPushEnabled: boolean;
  androidPushEnabled: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  updatedAt: Date;
}

interface BackgroundJobDoc {
  id: number;
  userId: number;
  title: string;
  description: string;
  jobType: string;
  scheduleType: string;
  scheduleConfig: Record<string, unknown>;
  timezone: string;
  status: 'active' | 'paused' | 'completed' | 'failed' | 'cancelled';
  payload: Record<string, unknown>;
  requiresExternalPermission: boolean;
  permissionGranted: boolean;
  nextRunAt: Date | null;
  lastRunAt: Date | null;
  lastStatus: string | null;
  retryCount: number;
  maxRetries: number;
  idempotencyKey: string;
  lockedAt: Date | null;
  lockOwner: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function mapPreferences(row: Record<string, any>): ProactivePreferencesItem {
  return {
    id: Number(row.id || 1),
    proactiveEnabled: row.proactiveEnabled !== false,
    dailyMorningBriefing: row.dailyMorningBriefing !== false,
    eveningSummary: row.eveningSummary !== false,
    dailyScheduleOverview: row.dailyScheduleOverview !== false,
    deadlineAlerts: row.deadlineAlerts !== false,
    taskReminders: row.taskReminders !== false,
    weeklyProductivityReport: row.weeklyProductivityReport !== false,
    scheduledResearch: Boolean(row.scheduledResearch),
    websiteMonitoring: row.websiteMonitoring !== false,
    recurringTaskTracking: row.recurringTaskTracking !== false,
    followUpNotifications: row.followUpNotifications !== false,
    timezone: String(row.timezone || 'UTC'),
    morningBriefingTime: String(row.morningBriefingTime || '08:00'),
    eveningSummaryTime: String(row.eveningSummaryTime || '19:00'),
    weeklyReportDay: Number(row.weeklyReportDay ?? 1),
    preferredLanguage: (row.preferredLanguage || 'en') as VoiceLanguageCode,
    inAppNotificationsEnabled: row.inAppNotificationsEnabled !== false,
    webPushEnabled: row.webPushEnabled !== false,
    androidPushEnabled: row.androidPushEnabled !== false,
    quietHoursStart: row.quietHoursStart ?? null,
    quietHoursEnd: row.quietHoursEnd ?? null,
    updatedAt: toDate(row.updatedAt).toISOString(),
  };
}

function mapJobDoc(row: Record<string, any>): BackgroundJobDoc {
  return {
    id: Number(row.id),
    userId: Number(row.userId),
    title: String(row.title || ''),
    description: String(row.description || ''),
    jobType: String(row.jobType || 'reminder'),
    scheduleType: String(row.scheduleType || 'once'),
    scheduleConfig: (row.scheduleConfig || {}) as Record<string, unknown>,
    timezone: String(row.timezone || 'UTC'),
    status: (row.status || 'active') as BackgroundJobDoc['status'],
    payload: (row.payload || {}) as Record<string, unknown>,
    requiresExternalPermission: Boolean(row.requiresExternalPermission),
    permissionGranted: row.permissionGranted !== false,
    nextRunAt: toDateOrNull(row.nextRunAt),
    lastRunAt: toDateOrNull(row.lastRunAt),
    lastStatus: row.lastStatus ?? null,
    retryCount: Number(row.retryCount ?? 0),
    maxRetries: Number(row.maxRetries ?? 3),
    idempotencyKey: String(row.idempotencyKey || ''),
    lockedAt: toDateOrNull(row.lockedAt),
    lockOwner: row.lockOwner ?? null,
    createdAt: toDate(row.createdAt),
    updatedAt: toDate(row.updatedAt),
  };
}

function mapJob(row: Record<string, any>): BackgroundJobItem {
  const doc = mapJobDoc(row);
  return {
    id: doc.id,
    title: doc.title,
    description: doc.description,
    jobType: doc.jobType as BackgroundJobType,
    scheduleType: doc.scheduleType as ScheduleType,
    scheduleConfig: (doc.scheduleConfig || {}) as ScheduleConfig,
    timezone: doc.timezone,
    status: doc.status as BackgroundJobItem['status'],
    payload: doc.payload || {},
    requiresExternalPermission: doc.requiresExternalPermission,
    permissionGranted: doc.permissionGranted,
    nextRunAt: doc.nextRunAt ? doc.nextRunAt.toISOString() : null,
    lastRunAt: doc.lastRunAt ? doc.lastRunAt.toISOString() : null,
    lastStatus: doc.lastStatus,
    retryCount: doc.retryCount,
    maxRetries: doc.maxRetries,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function mapJobRun(
  row: Record<string, any>,
  jobTitle?: string
): BackgroundJobRunItem {
  const started = toDate(row.startedAt);
  const finished = toDateOrNull(row.finishedAt);
  return {
    id: Number(row.id),
    jobId: Number(row.jobId),
    jobTitle,
    attemptNumber: Number(row.attemptNumber ?? 1),
    status: (row.status || 'running') as BackgroundJobRunItem['status'],
    triggerSource: (row.triggerSource || 'manual') as BackgroundJobRunItem['triggerSource'],
    startedAt: started.toISOString(),
    finishedAt: finished ? finished.toISOString() : null,
    durationMs: row.durationMs ?? null,
    outputSummary: row.outputSummary ?? null,
    errorMessage: row.errorMessage ?? null,
  };
}

function mapReminder(row: Record<string, any>): SmartReminderItem {
  const nextT = toDateOrNull(row.nextTriggerAt);
  const lastT = toDateOrNull(row.lastTriggeredAt);
  return {
    id: Number(row.id),
    jobId: row.jobId ?? null,
    title: String(row.title || ''),
    rawNaturalLanguage: String(row.rawNaturalLanguage || ''),
    recurrenceType: (row.recurrenceType || 'once') as SmartReminderItem['recurrenceType'],
    scheduleLabel: String(row.scheduleLabel || ''),
    timezone: String(row.timezone || 'UTC'),
    nextTriggerAt: nextT ? nextT.toISOString() : null,
    lastTriggeredAt: lastT ? lastT.toISOString() : null,
    linkedTaskId: row.linkedTaskId ?? null,
    status: (row.status || 'active') as SmartReminderItem['status'],
    createdAt: toDate(row.createdAt).toISOString(),
    updatedAt: toDate(row.updatedAt).toISOString(),
  };
}

function mapWorkflow(row: Record<string, any>): AutomationWorkflowItem {
  const lastT = toDateOrNull(row.lastTriggeredAt);
  return {
    id: Number(row.id),
    jobId: row.jobId ?? null,
    name: String(row.name || ''),
    description: String(row.description || ''),
    triggerType: (row.triggerType || 'schedule') as WorkflowTriggerType,
    triggerConfig: (row.triggerConfig || {}) as Record<string, unknown>,
    conditionType: (row.conditionType || 'always') as WorkflowConditionType,
    conditionConfig: (row.conditionConfig || {}) as Record<string, unknown>,
    actionType: (row.actionType || 'send_notification') as WorkflowActionType,
    actionConfig: (row.actionConfig || {}) as Record<string, unknown>,
    requiresApproval: Boolean(row.requiresApproval),
    externalPermissionGranted: Boolean(row.externalPermissionGranted),
    status: (row.status || 'active') as AutomationWorkflowItem['status'],
    lastTriggeredAt: lastT ? lastT.toISOString() : null,
    lastOutcome: row.lastOutcome ?? null,
    createdAt: toDate(row.createdAt).toISOString(),
    updatedAt: toDate(row.updatedAt).toISOString(),
  };
}

function mapMonitor(row: Record<string, any>): BrowserMonitorItemExtended {
  const nextC = toDateOrNull(row.nextCheckAt);
  return {
    id: Number(row.id),
    url: String(row.url || ''),
    title: String(row.title || ''),
    lastContentHash: String(row.lastContentHash || ''),
    lastExcerpt: String(row.lastExcerpt || ''),
    changeDetected: Boolean(row.changeDetected),
    pollingEnabled: row.pollingEnabled !== false,
    pollingIntervalMinutes: Number(row.pollingIntervalMinutes ?? 60),
    respectRobots: row.respectRobots !== false,
    lastError: row.lastError ?? null,
    nextCheckAt: nextC ? nextC.toISOString() : null,
    lastCheckedAt: toDate(row.lastCheckedAt).toISOString(),
    createdAt: toDate(row.createdAt).toISOString(),
  };
}

export async function ensureProactivePreferences(userId: number): Promise<ProactivePreferencesItem> {
  const uid = await requireUserUid(userId);
  const prefRef = userCol(uid, 'proactivePreferences').doc('default');
  const existing = await prefRef.get();

  if (existing.exists) {
    return mapPreferences(existing.data() || {});
  }

  const now = new Date();
  const initialDoc: ProactivePreferencesDoc & { uid: string; createdAt: Date } = {
    id: nextNumericId(),
    uid,
    userId,
    proactiveEnabled: true,
    dailyMorningBriefing: true,
    eveningSummary: true,
    dailyScheduleOverview: true,
    deadlineAlerts: true,
    taskReminders: true,
    weeklyProductivityReport: true,
    scheduledResearch: false,
    websiteMonitoring: true,
    recurringTaskTracking: true,
    followUpNotifications: true,
    timezone: 'UTC',
    morningBriefingTime: '08:00',
    eveningSummaryTime: '19:00',
    weeklyReportDay: 1,
    preferredLanguage: 'en',
    inAppNotificationsEnabled: true,
    webPushEnabled: true,
    androidPushEnabled: true,
    quietHoursStart: null,
    quietHoursEnd: null,
    createdAt: now,
    updatedAt: now,
  };

  await prefRef.set(initialDoc);
  await syncManagedSystemJobs(userId, initialDoc);
  return mapPreferences(initialDoc);
}

async function syncManagedSystemJobs(
  userId: number,
  prefs: Record<string, any>
) {
  const uid = await requireUserUid(userId);
  const tz = normalizeTimeZone(prefs.timezone || 'UTC');
  const jobsSnap = await userCol(uid, 'backgroundJobs').get();
  const existingJobs = jobsSnap.docs.map((d) => mapJobDoc(d.data() || {}));

  const managedSpecs: Array<{
    key: string;
    title: string;
    description: string;
    jobType: BackgroundJobType;
    enabled: boolean;
    scheduleType: ScheduleType;
    scheduleConfig: ScheduleConfig;
  }> = [
    {
      key: `sys_morning_${userId}`,
      title: 'Daily Morning Executive Briefing',
      description: 'Synthesizes tasks, calendar overview, deadlines, and website monitor updates.',
      jobType: 'morning_briefing',
      enabled: Boolean(prefs.proactiveEnabled && prefs.dailyMorningBriefing),
      scheduleType: 'daily',
      scheduleConfig: { timeOfDay: prefs.morningBriefingTime || '08:00' },
    },
    {
      key: `sys_evening_${userId}`,
      title: 'Evening Activity Summary',
      description: 'Summarizes completed missions, pending items, and background executions.',
      jobType: 'evening_summary',
      enabled: Boolean(prefs.proactiveEnabled && prefs.eveningSummary),
      scheduleType: 'daily',
      scheduleConfig: { timeOfDay: prefs.eveningSummaryTime || '19:00' },
    },
    {
      key: `sys_weekly_${userId}`,
      title: 'Weekly Productivity Report',
      description: 'Weekly audit of task velocity, recurring workflows, and priority recommendations.',
      jobType: 'weekly_report',
      enabled: Boolean(prefs.proactiveEnabled && prefs.weeklyProductivityReport),
      scheduleType: 'weekly',
      scheduleConfig: {
        daysOfWeek: [Math.min(6, Math.max(0, prefs.weeklyReportDay ?? 1))],
        timeOfDay: prefs.morningBriefingTime || '08:00',
      },
    },
    {
      key: `sys_deadlines_${userId}`,
      title: 'Upcoming Deadline & Follow-up Scanner',
      description: 'Checks pending Task Memory deadlines and recurring follow-ups periodically.',
      jobType: 'deadline_check',
      enabled: Boolean(prefs.proactiveEnabled && (prefs.deadlineAlerts || prefs.followUpNotifications)),
      scheduleType: 'interval',
      scheduleConfig: { intervalMinutes: 120 },
    },
  ];

  const now = new Date();
  for (const spec of managedSpecs) {
    const match = existingJobs.find((j) => j.idempotencyKey === spec.key);
    const nextRun = spec.enabled
      ? computeNextRunAt(spec.scheduleType, spec.scheduleConfig, tz, now)
      : null;

    if (match) {
      await userCol(uid, 'backgroundJobs')
        .doc(String(match.id))
        .set(
          {
            title: spec.title,
            description: spec.description,
            scheduleType: spec.scheduleType,
            scheduleConfig: spec.scheduleConfig,
            timezone: tz,
            status: spec.enabled ? 'active' : 'paused',
            nextRunAt: spec.enabled ? nextRun : null,
            updatedAt: now,
          },
          { merge: true }
        );
    } else if (spec.enabled) {
      const id = nextNumericId();
      await userCol(uid, 'backgroundJobs')
        .doc(String(id))
        .set({
          id,
          uid,
          userId,
          title: spec.title,
          description: spec.description,
          jobType: spec.jobType,
          scheduleType: spec.scheduleType,
          scheduleConfig: spec.scheduleConfig,
          timezone: tz,
          status: 'active',
          payload: { systemManaged: true },
          requiresExternalPermission: false,
          permissionGranted: true,
          nextRunAt: nextRun,
          lastRunAt: null,
          lastStatus: null,
          retryCount: 0,
          maxRetries: 3,
          idempotencyKey: spec.key,
          lockedAt: null,
          lockOwner: null,
          createdAt: now,
          updatedAt: now,
        });
    }
  }
}

export async function updateProactivePreferences(
  userId: number,
  updates: Partial<ProactivePreferencesItem>
): Promise<ProactivePreferencesItem> {
  await ensureProactivePreferences(userId);
  const uid = await requireUserUid(userId);
  const prefRef = userCol(uid, 'proactivePreferences').doc('default');

  const validTime = (val: unknown, fallback: string) => {
    if (typeof val === 'string' && /^\d{2}:\d{2}$/.test(val.trim())) return val.trim();
    return fallback;
  };

  const patch: Record<string, any> = {
    updatedAt: new Date(),
  };

  const boolKeys = [
    'proactiveEnabled',
    'dailyMorningBriefing',
    'eveningSummary',
    'dailyScheduleOverview',
    'deadlineAlerts',
    'taskReminders',
    'weeklyProductivityReport',
    'scheduledResearch',
    'websiteMonitoring',
    'recurringTaskTracking',
    'followUpNotifications',
    'inAppNotificationsEnabled',
    'webPushEnabled',
    'androidPushEnabled',
  ] as const;

  for (const k of boolKeys) {
    if (typeof updates[k] === 'boolean') {
      patch[k] = updates[k];
    }
  }

  if (typeof updates.timezone === 'string') {
    patch.timezone = normalizeTimeZone(updates.timezone);
  }
  if (typeof updates.morningBriefingTime === 'string') {
    patch.morningBriefingTime = validTime(updates.morningBriefingTime, '08:00');
  }
  if (typeof updates.eveningSummaryTime === 'string') {
    patch.eveningSummaryTime = validTime(updates.eveningSummaryTime, '19:00');
  }
  if (typeof updates.weeklyReportDay === 'number') {
    patch.weeklyReportDay = Math.min(6, Math.max(0, Math.floor(updates.weeklyReportDay)));
  }
  if (typeof updates.preferredLanguage === 'string' && ['en', 'hi', 'ur', 'ks'].includes(updates.preferredLanguage)) {
    patch.preferredLanguage = updates.preferredLanguage;
  }
  if (updates.quietHoursStart !== undefined) {
    patch.quietHoursStart =
      updates.quietHoursStart && /^\d{2}:\d{2}$/.test(updates.quietHoursStart)
        ? updates.quietHoursStart
        : null;
  }
  if (updates.quietHoursEnd !== undefined) {
    patch.quietHoursEnd =
      updates.quietHoursEnd && /^\d{2}:\d{2}$/.test(updates.quietHoursEnd)
        ? updates.quietHoursEnd
        : null;
  }

  await prefRef.set(patch, { merge: true });
  const updatedSnap = await prefRef.get();
  const updated = updatedSnap.data() || {};

  await syncManagedSystemJobs(userId, updated);
  await writeWorkspaceAuditLog(
    userId,
    'proactive',
    'UPDATE_PROACTIVE_PREFERENCES',
    String(updated.timezone || 'UTC'),
    'success',
    `Updated proactive settings (enabled=${updated.proactiveEnabled}, lang=${updated.preferredLanguage}, tz=${updated.timezone}).`
  );

  return mapPreferences(updated);
}

// ============================================================================
// ROBOTS.TXT & SAFE RATE-LIMITED WEBSITE MONITORING
// ============================================================================

export async function checkRobotsCompliance(targetUrl: URL): Promise<{ allowed: boolean; reason?: string }> {
  try {
    const robotsUrl = new URL('/robots.txt', targetUrl.origin);
    const resp = await fetch(robotsUrl.toString(), {
      headers: { 'User-Agent': 'SHEIKH-AI-Operator/1.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) {
      // Missing or 404 robots.txt permits crawling by standard web conventions
      return { allowed: true };
    }
    const text = await resp.text();
    const lines = text.split(/\r?\n/);

    let currentAgents: string[] = [];
    const disallowsStar: string[] = [];
    const disallowsSpecific: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.split('#')[0].trim();
      if (!line) {
        currentAgents = [];
        continue;
      }
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;
      const directive = line.slice(0, colonIdx).trim().toLowerCase();
      const val = line.slice(colonIdx + 1).trim();

      if (directive === 'user-agent') {
        currentAgents.push(val.toLowerCase());
      } else if (directive === 'disallow' && val) {
        if (currentAgents.some((a) => a.includes('sheikh-ai'))) {
          disallowsSpecific.push(val);
        } else if (currentAgents.includes('*')) {
          disallowsStar.push(val);
        }
      }
    }

    const applicable = disallowsSpecific.length > 0 ? disallowsSpecific : disallowsStar;
    const reqPath = targetUrl.pathname || '/';
    for (const rule of applicable) {
      if (rule === '/' || (rule.length > 0 && reqPath.startsWith(rule))) {
        return {
          allowed: false,
          reason: `Blocked by remote robots.txt rule: Disallow: ${rule}`,
        };
      }
    }
    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}

export async function upsertSiteMonitor(
  userId: number,
  input: {
    url: string;
    pollingEnabled?: boolean;
    pollingIntervalMinutes?: number;
    respectRobots?: boolean;
  },
  ai: GoogleGenAI | null = null
): Promise<BrowserMonitorItemExtended> {
  const uid = await requireUserUid(userId);
  const parsedUrl = validatePublicHttpUrl(input.url);
  const intervalMins = Math.max(
    MIN_MONITOR_INTERVAL_MINUTES,
    Math.min(10080, Number(input.pollingIntervalMinutes) || 60)
  );
  const respectRobots = input.respectRobots !== false;
  const pollingEnabled = input.pollingEnabled !== false;

  if (respectRobots) {
    const robots = await checkRobotsCompliance(parsedUrl);
    if (!robots.allowed) {
      await writeWorkspaceAuditLog(
        userId,
        'proactive',
        'MONITOR_BLOCKED_ROBOTS',
        parsedUrl.toString(),
        'blocked',
        robots.reason || 'Disallowed by robots.txt'
      );
      throw new Error(robots.reason || 'Target path is disallowed by robots.txt.');
    }
  }

  const existingSnap = await userCol(uid, 'browserMonitors')
    .where('url', '==', parsedUrl.toString())
    .limit(1)
    .get();

  const nextCheck = pollingEnabled ? new Date(Date.now() + intervalMins * 60_000) : null;

  if (!existingSnap.empty) {
    const existingData = existingSnap.docs[0].data() || {};
    const monitorId = Number(existingData.id || existingSnap.docs[0].id);
    await existingSnap.docs[0].ref.set(
      {
        pollingEnabled,
        pollingIntervalMinutes: intervalMins,
        respectRobots,
        nextCheckAt: nextCheck,
        lastError: null,
      },
      { merge: true }
    );
    return checkMonitorSafe(userId, monitorId, ai, { bypassRateLimit: true });
  }

  const now = new Date();
  const id = nextNumericId();
  await userCol(uid, 'browserMonitors')
    .doc(String(id))
    .set({
      id,
      uid,
      userId,
      url: parsedUrl.toString(),
      title: parsedUrl.hostname,
      lastContentHash: 'pending_baseline',
      lastExcerpt: 'Initializing baseline snapshot...',
      changeDetected: false,
      pollingEnabled,
      pollingIntervalMinutes: intervalMins,
      respectRobots,
      lastError: null,
      nextCheckAt: nextCheck,
      lastCheckedAt: now,
      createdAt: now,
    });

  return checkMonitorSafe(userId, id, ai, { bypassRateLimit: true });
}

export async function updateSiteMonitor(
  userId: number,
  monitorId: number,
  updates: {
    pollingEnabled?: boolean;
    pollingIntervalMinutes?: number;
    respectRobots?: boolean;
  }
): Promise<BrowserMonitorItemExtended | null> {
  const uid = await requireUserUid(userId);
  const monRef = userCol(uid, 'browserMonitors').doc(String(monitorId));
  const monSnap = await monRef.get();
  if (!monSnap.exists) return null;
  const existing = monSnap.data() || {};

  const pollingEnabled =
    typeof updates.pollingEnabled === 'boolean' ? updates.pollingEnabled : existing.pollingEnabled !== false;
  const intervalMins =
    typeof updates.pollingIntervalMinutes === 'number'
      ? Math.max(MIN_MONITOR_INTERVAL_MINUTES, Math.min(10080, Math.floor(updates.pollingIntervalMinutes)))
      : Number(existing.pollingIntervalMinutes ?? 60);
  const respectRobots =
    typeof updates.respectRobots === 'boolean' ? updates.respectRobots : existing.respectRobots !== false;

  const patch = {
    pollingEnabled,
    pollingIntervalMinutes: intervalMins,
    respectRobots,
    nextCheckAt: pollingEnabled ? new Date(Date.now() + intervalMins * 60_000) : null,
  };
  await monRef.set(patch, { merge: true });
  return mapMonitor({ ...existing, ...patch });
}

export async function deleteSiteMonitor(userId: number, monitorId: number): Promise<boolean> {
  const uid = await requireUserUid(userId);
  const monRef = userCol(uid, 'browserMonitors').doc(String(monitorId));
  const snap = await monRef.get();
  if (!snap.exists) return false;
  await monRef.delete();
  return true;
}

export async function checkMonitorSafe(
  userId: number,
  monitorId: number,
  ai: GoogleGenAI | null = null,
  options: { bypassRateLimit?: boolean } = {}
): Promise<BrowserMonitorItemExtended> {
  const uid = await requireUserUid(userId);
  const monRef = userCol(uid, 'browserMonitors').doc(String(monitorId));
  const monSnap = await monRef.get();

  if (!monSnap.exists) {
    throw new Error('Website monitor not found.');
  }
  const monitor = monSnap.data() || {};
  const pollingEnabled = monitor.pollingEnabled !== false;
  const pollingIntervalMinutes = Number(monitor.pollingIntervalMinutes ?? 60);
  const respectRobots = monitor.respectRobots !== false;

  // Rate limit safeguard: never poll the same monitor faster than 60s on manual re-checks, or 5m automatically
  const elapsedMs = Date.now() - toDate(monitor.lastCheckedAt).getTime();
  if (!options.bypassRateLimit && monitor.lastContentHash !== 'pending_baseline' && elapsedMs < 30_000) {
    throw new Error('Rate limit protection: please wait at least 30 seconds between manual monitor checks.');
  }

  const parsedUrl = validatePublicHttpUrl(String(monitor.url || ''));
  if (respectRobots) {
    const robots = await checkRobotsCompliance(parsedUrl);
    if (!robots.allowed) {
      const errPatch = {
        lastError: robots.reason || 'Blocked by robots.txt',
        lastCheckedAt: new Date(),
        nextCheckAt: pollingEnabled
          ? new Date(Date.now() + pollingIntervalMinutes * 60_000)
          : null,
      };
      await monRef.set(errPatch, { merge: true });
      return mapMonitor({ ...monitor, ...errPatch });
    }
  }

  try {
    const resp = await fetch(parsedUrl.toString(), {
      headers: {
        'User-Agent': 'SHEIKH-AI-Monitor/1.0 (Authorized Personal Assistant)',
        Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9',
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} (${resp.statusText})`);
    }

    const html = await resp.text();
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = (titleMatch?.[1] || parsedUrl.hostname).replace(/\s+/g, ' ').trim().slice(0, 200);
    const stripped = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const sanitized = sanitizeExternalContent(stripped, parsedUrl.hostname);
    const hash = crypto.createHash('sha256').update(sanitized.cleanText).digest('hex');
    const isInitialBaseline = monitor.lastContentHash === 'pending_baseline';
    const changeDetected = !isInitialBaseline && monitor.lastContentHash !== hash;
    const now = new Date();
    const nextCheck = pollingEnabled
      ? new Date(now.getTime() + Math.max(MIN_MONITOR_INTERVAL_MINUTES, pollingIntervalMinutes) * 60_000)
      : null;

    const updatedPatch = {
      title,
      lastContentHash: hash,
      lastExcerpt: sanitized.cleanText.slice(0, 600),
      changeDetected,
      lastError: null,
      lastCheckedAt: now,
      nextCheckAt: nextCheck,
    };
    await monRef.set(updatedPatch, { merge: true });
    const updated: Record<string, any> = { ...monitor, ...updatedPatch };

    if (changeDetected) {
      await dispatchNotification(userId, {
        category: 'monitor',
        title: `Website Update Detected: ${title}`,
        message: `${parsedUrl.toString()} content changed (SHA-256 shifted to ${hash.slice(0, 12)}).`,
        severity: 'warning',
        metadataJson: { monitorId: Number(updated.id || monitorId), url: updated.url, hash },
      });

      await emitProactiveEvent(
        userId,
        'monitored_event',
        {
          monitorId: Number(updated.id || monitorId),
          url: updated.url,
          title,
          excerpt: updated.lastExcerpt,
        },
        ai
      );
    }

    await writeWorkspaceAuditLog(
      userId,
      'proactive',
      'CHECK_SITE_MONITOR',
      parsedUrl.toString(),
      'success',
      changeDetected ? `Change detected on ${parsedUrl.toString()}` : `Verified unchanged baseline on ${parsedUrl.toString()}`
    );

    return mapMonitor(updated);
  } catch (err: any) {
    const errMsg = err?.message || 'Monitor fetch failed.';
    const errPatch = {
      lastError: errMsg.slice(0, 400),
      lastCheckedAt: new Date(),
      nextCheckAt: pollingEnabled
        ? new Date(Date.now() + pollingIntervalMinutes * 60_000)
        : null,
    };
    await monRef.set(errPatch, { merge: true });

    await writeWorkspaceAuditLog(
      userId,
      'proactive',
      'CHECK_SITE_MONITOR',
      parsedUrl.toString(),
      'failed',
      errMsg
    );

    return mapMonitor({ ...monitor, ...errPatch });
  }
}

// ============================================================================
// BACKGROUND JOBS & PERSISTENT TASK QUEUE
// ============================================================================

export async function createBackgroundJob(
  userId: number,
  input: {
    title: string;
    description?: string;
    jobType: BackgroundJobType;
    scheduleType: ScheduleType;
    scheduleConfig?: ScheduleConfig;
    timezone?: string;
    payload?: Record<string, unknown>;
    requiresExternalPermission?: boolean;
    permissionGranted?: boolean;
    maxRetries?: number;
    idempotencyKey?: string;
  }
): Promise<BackgroundJobItem> {
  const uid = await requireUserUid(userId);
  const tz = normalizeTimeZone(input.timezone);
  const cfg = input.scheduleConfig || {};
  const now = new Date();
  const nextRun = computeNextRunAt(input.scheduleType, cfg, tz, now);
  const key = input.idempotencyKey || `job_${userId}_${crypto.randomBytes(6).toString('hex')}`;

  if (input.requiresExternalPermission && !input.permissionGranted) {
    throw new Error('Explicit user permission is required before scheduling automations touching external accounts.');
  }

  const id = nextNumericId();
  const doc = {
    id,
    uid,
    userId,
    title: input.title.trim().slice(0, 160),
    description: (input.description || '').trim().slice(0, 600),
    jobType: input.jobType,
    scheduleType: input.scheduleType,
    scheduleConfig: cfg,
    timezone: tz,
    status: 'active',
    payload: input.payload || {},
    requiresExternalPermission: Boolean(input.requiresExternalPermission),
    permissionGranted: input.permissionGranted !== false,
    nextRunAt: nextRun,
    lastRunAt: null,
    lastStatus: null,
    retryCount: 0,
    maxRetries: Math.min(5, Math.max(1, Number(input.maxRetries) || 3)),
    idempotencyKey: key,
    lockedAt: null,
    lockOwner: null,
    createdAt: now,
    updatedAt: now,
  };

  await userCol(uid, 'backgroundJobs').doc(String(id)).set(doc);

  await writeWorkspaceAuditLog(
    userId,
    'proactive',
    'CREATE_BACKGROUND_JOB',
    doc.title,
    'success',
    `Scheduled ${doc.jobType} (${doc.scheduleType}, tz=${tz}). Next run: ${nextRun ? nextRun.toISOString() : 'manual'}.`
  );

  return mapJob(doc);
}

export async function updateBackgroundJob(
  userId: number,
  jobId: number,
  updates: Partial<{
    title: string;
    description: string;
    scheduleType: ScheduleType;
    scheduleConfig: ScheduleConfig;
    timezone: string;
    status: 'active' | 'paused' | 'cancelled';
    maxRetries: number;
  }>
): Promise<BackgroundJobItem | null> {
  const uid = await requireUserUid(userId);
  const jobRef = userCol(uid, 'backgroundJobs').doc(String(jobId));
  const snap = await jobRef.get();
  if (!snap.exists) return null;
  const existing = mapJobDoc(snap.data() || {});

  const scheduleType = (updates.scheduleType || existing.scheduleType) as ScheduleType;
  const scheduleConfig = (updates.scheduleConfig || existing.scheduleConfig) as ScheduleConfig;
  const timezone = normalizeTimeZone(updates.timezone || existing.timezone);
  const status = updates.status || existing.status;

  const nextRunAt =
    status === 'active'
      ? computeNextRunAt(scheduleType, scheduleConfig, timezone, new Date())
      : null;

  const patch = {
    ...(updates.title !== undefined ? { title: updates.title.trim().slice(0, 160) } : {}),
    ...(updates.description !== undefined ? { description: updates.description.trim().slice(0, 600) } : {}),
    scheduleType,
    scheduleConfig,
    timezone,
    status,
    nextRunAt,
    ...(typeof updates.maxRetries === 'number'
      ? { maxRetries: Math.min(5, Math.max(1, Math.floor(updates.maxRetries))) }
      : {}),
    updatedAt: new Date(),
  };

  await jobRef.set(patch, { merge: true });
  return mapJob({ ...existing, ...patch });
}

export async function pauseBackgroundJob(userId: number, jobId: number) {
  const updated = await updateBackgroundJob(userId, jobId, { status: 'paused' });
  if (updated) {
    await writeWorkspaceAuditLog(userId, 'proactive', 'PAUSE_JOB', updated.title, 'success', `Paused job #${jobId}`);
  }
  return updated;
}

export async function resumeBackgroundJob(userId: number, jobId: number) {
  const uid = await requireUserUid(userId);
  const jobRef = userCol(uid, 'backgroundJobs').doc(String(jobId));
  const snap = await jobRef.get();
  if (!snap.exists) return null;
  const existing = mapJobDoc(snap.data() || {});

  const nextRun = computeNextRunAt(
    existing.scheduleType as ScheduleType,
    (existing.scheduleConfig || {}) as ScheduleConfig,
    existing.timezone,
    new Date()
  );

  const patch = {
    status: 'active',
    retryCount: 0,
    lockedAt: null,
    lockOwner: null,
    nextRunAt: nextRun || new Date(Date.now() + 60_000),
    updatedAt: new Date(),
  };

  await jobRef.set(patch, { merge: true });
  const updated = { ...existing, ...patch };
  await writeWorkspaceAuditLog(userId, 'proactive', 'RESUME_JOB', updated.title, 'success', `Resumed job #${jobId}`);
  return mapJob(updated);
}

export async function cancelBackgroundJob(userId: number, jobId: number) {
  const updated = await updateBackgroundJob(userId, jobId, { status: 'cancelled' });
  if (updated) {
    await writeWorkspaceAuditLog(userId, 'proactive', 'CANCEL_JOB', updated.title, 'success', `Cancelled job #${jobId}`);
  }
  return updated;
}

export async function deleteBackgroundJob(userId: number, jobId: number): Promise<boolean> {
  const uid = await requireUserUid(userId);
  const jobRef = userCol(uid, 'backgroundJobs').doc(String(jobId));
  const snap = await jobRef.get();
  if (!snap.exists) return false;
  await jobRef.delete();

  // Also clean up orphaned runs for this job
  const runsSnap = await userCol(uid, 'backgroundJobRuns').where('jobId', '==', jobId).get();
  if (!runsSnap.empty) {
    const batch = adminDb.batch();
    for (const d of runsSnap.docs) batch.delete(d.ref);
    await batch.commit();
  }

  await writeWorkspaceAuditLog(userId, 'proactive', 'DELETE_JOB', String(jobId), 'success', `Deleted background job #${jobId}`);
  return true;
}

// ============================================================================
// SMART NATURAL-LANGUAGE REMINDERS
// ============================================================================

export async function createSmartReminder(
  userId: number,
  input: {
    naturalLanguage?: string;
    title?: string;
    recurrenceType?: SmartReminderItem['recurrenceType'];
    scheduleType?: ScheduleType;
    scheduleConfig?: ScheduleConfig;
    timezone?: string;
    linkedTaskId?: number | null;
  },
  ai: GoogleGenAI | null = null
): Promise<SmartReminderItem> {
  const uid = await requireUserUid(userId);
  const prefsSnap = await userCol(uid, 'proactivePreferences').doc('default').get();
  const prefs = prefsSnap.exists ? prefsSnap.data() : undefined;

  const tz = normalizeTimeZone(input.timezone || prefs?.timezone || 'UTC');
  let title = (input.title || '').trim();
  let recurrenceType = input.recurrenceType || 'once';
  let scheduleType: ScheduleType = input.scheduleType || 'once';
  let scheduleConfig: ScheduleConfig = input.scheduleConfig || {};
  let scheduleLabel = '';
  let nextTriggerAt: Date | null = null;

  if (input.naturalLanguage && input.naturalLanguage.trim()) {
    const parsed = await parseNaturalLanguageReminder(input.naturalLanguage, tz, ai);
    title = title || parsed.title;
    recurrenceType = input.recurrenceType || parsed.recurrenceType;
    scheduleType = input.scheduleType || parsed.scheduleType;
    scheduleConfig = { ...parsed.scheduleConfig, ...input.scheduleConfig };
    scheduleLabel = parsed.scheduleLabel;
    nextTriggerAt = parsed.nextTriggerAt ? new Date(parsed.nextTriggerAt) : null;
  } else {
    if (!title) {
      throw new Error('Reminder text or title is required.');
    }
    nextTriggerAt = computeNextRunAt(scheduleType, scheduleConfig, tz, new Date());
    scheduleLabel = `${scheduleType} (${tz})`;
  }

  const job = await createBackgroundJob(userId, {
    title: `Reminder: ${title}`,
    description: input.naturalLanguage || scheduleLabel,
    jobType: 'reminder',
    scheduleType,
    scheduleConfig,
    timezone: tz,
    payload: {
      reminderTitle: title,
      recurrenceType,
      linkedTaskId: input.linkedTaskId ?? null,
    },
  });

  const now = new Date();
  const id = nextNumericId();
  const created = {
    id,
    uid,
    userId,
    jobId: job.id,
    title: title.slice(0, 180),
    rawNaturalLanguage: (input.naturalLanguage || title).slice(0, 400),
    recurrenceType,
    scheduleLabel: scheduleLabel.slice(0, 180),
    timezone: tz,
    nextTriggerAt: job.nextRunAt ? new Date(job.nextRunAt) : nextTriggerAt,
    lastTriggeredAt: null,
    linkedTaskId: input.linkedTaskId ?? null,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };

  await userCol(uid, 'smartReminders').doc(String(id)).set(created);

  await writeWorkspaceAuditLog(
    userId,
    'proactive',
    'CREATE_REMINDER',
    created.title,
    'success',
    `Created reminder "${created.title}" (${created.scheduleLabel}).`
  );

  return mapReminder(created);
}

export async function updateSmartReminder(
  userId: number,
  reminderId: number,
  updates: { status?: 'active' | 'paused' | 'completed' | 'cancelled'; title?: string }
): Promise<SmartReminderItem | null> {
  const uid = await requireUserUid(userId);
  const remRef = userCol(uid, 'smartReminders').doc(String(reminderId));
  const snap = await remRef.get();
  if (!snap.exists) return null;
  const existing = snap.data() || {};

  const patch = {
    ...(updates.title ? { title: updates.title.trim().slice(0, 180) } : {}),
    ...(updates.status ? { status: updates.status } : {}),
    updatedAt: new Date(),
  };
  await remRef.set(patch, { merge: true });
  const updated = { ...existing, ...patch };

  if (existing.jobId && updates.status) {
    if (updates.status === 'paused') await pauseBackgroundJob(userId, Number(existing.jobId));
    else if (updates.status === 'active') await resumeBackgroundJob(userId, Number(existing.jobId));
    else if (updates.status === 'cancelled' || updates.status === 'completed') {
      await cancelBackgroundJob(userId, Number(existing.jobId));
    }
  }

  return mapReminder(updated);
}

export async function deleteSmartReminder(userId: number, reminderId: number): Promise<boolean> {
  const uid = await requireUserUid(userId);
  const remRef = userCol(uid, 'smartReminders').doc(String(reminderId));
  const snap = await remRef.get();
  if (!snap.exists) return false;
  const existing = snap.data() || {};

  if (existing.jobId) {
    await deleteBackgroundJob(userId, Number(existing.jobId));
  }
  await remRef.delete();
  return true;
}

// ============================================================================
// VISUAL AUTOMATION STUDIO (TRIGGER -> CONDITION -> ACTION)
// ============================================================================

export async function createAutomationWorkflow(
  userId: number,
  input: {
    name: string;
    description?: string;
    triggerType: WorkflowTriggerType;
    triggerConfig?: Record<string, unknown>;
    conditionType?: WorkflowConditionType;
    conditionConfig?: Record<string, unknown>;
    actionType: WorkflowActionType;
    actionConfig?: Record<string, unknown>;
    requiresApproval?: boolean;
    externalPermissionGranted?: boolean;
  }
): Promise<AutomationWorkflowItem> {
  if (!input.name || !input.name.trim()) {
    throw new Error('Workflow name is required.');
  }

  const uid = await requireUserUid(userId);
  const touchesExternal =
    input.actionType === 'prepare_draft' || Boolean((input.actionConfig || {}).externalAccount);
  if (touchesExternal && !input.externalPermissionGranted) {
    throw new Error(
      'Explicit operator permission is required before activating workflows that interact with external accounts or drafts.'
    );
  }

  let linkedJobId: number | null = null;
  if (input.triggerType === 'schedule') {
    const tc = (input.triggerConfig || {}) as {
      scheduleType?: ScheduleType;
      scheduleConfig?: ScheduleConfig;
      timezone?: string;
    };
    const prefsSnap = await userCol(uid, 'proactivePreferences').doc('default').get();
    const prefs = prefsSnap.exists ? prefsSnap.data() : undefined;
    const job = await createBackgroundJob(userId, {
      title: `Workflow: ${input.name.trim()}`,
      description: input.description || `Automation Studio workflow (${input.actionType})`,
      jobType: 'automation_workflow',
      scheduleType: tc.scheduleType || 'daily',
      scheduleConfig: tc.scheduleConfig || { timeOfDay: '09:00' },
      timezone: tc.timezone || prefs?.timezone || 'UTC',
      requiresExternalPermission: touchesExternal,
      permissionGranted: Boolean(input.externalPermissionGranted || !touchesExternal),
    });
    linkedJobId = job.id;
  }

  const now = new Date();
  const id = nextNumericId();
  const created = {
    id,
    uid,
    userId,
    jobId: linkedJobId,
    name: input.name.trim().slice(0, 140),
    description: (input.description || '').trim().slice(0, 500),
    triggerType: input.triggerType,
    triggerConfig: input.triggerConfig || {},
    conditionType: input.conditionType || 'always',
    conditionConfig: input.conditionConfig || {},
    actionType: input.actionType,
    actionConfig: input.actionConfig || {},
    requiresApproval: Boolean(input.requiresApproval || input.actionType === 'prepare_draft'),
    externalPermissionGranted: Boolean(input.externalPermissionGranted),
    status: 'active',
    lastTriggeredAt: null,
    lastOutcome: null,
    createdAt: now,
    updatedAt: now,
  };

  await userCol(uid, 'automationWorkflows').doc(String(id)).set(created);

  if (linkedJobId) {
    await userCol(uid, 'backgroundJobs')
      .doc(String(linkedJobId))
      .set({ payload: { workflowId: id } }, { merge: true });
  }

  await writeWorkspaceAuditLog(
    userId,
    'proactive',
    'CREATE_WORKFLOW',
    created.name,
    'success',
    `Created workflow "${created.name}" (${created.triggerType} -> ${created.conditionType} -> ${created.actionType}).`
  );

  return mapWorkflow(created);
}

export async function updateAutomationWorkflow(
  userId: number,
  workflowId: number,
  updates: { status?: 'active' | 'paused'; name?: string }
): Promise<AutomationWorkflowItem | null> {
  const uid = await requireUserUid(userId);
  const wfRef = userCol(uid, 'automationWorkflows').doc(String(workflowId));
  const snap = await wfRef.get();
  if (!snap.exists) return null;
  const existing = snap.data() || {};

  const patch = {
    ...(updates.name ? { name: updates.name.trim().slice(0, 140) } : {}),
    ...(updates.status ? { status: updates.status } : {}),
    updatedAt: new Date(),
  };
  await wfRef.set(patch, { merge: true });
  const updated = { ...existing, ...patch };

  if (existing.jobId && updates.status) {
    if (updates.status === 'paused') await pauseBackgroundJob(userId, Number(existing.jobId));
    else if (updates.status === 'active') await resumeBackgroundJob(userId, Number(existing.jobId));
  }

  return mapWorkflow(updated);
}

export async function deleteAutomationWorkflow(userId: number, workflowId: number): Promise<boolean> {
  const uid = await requireUserUid(userId);
  const wfRef = userCol(uid, 'automationWorkflows').doc(String(workflowId));
  const snap = await wfRef.get();
  if (!snap.exists) return false;
  const existing = snap.data() || {};

  if (existing.jobId) {
    await deleteBackgroundJob(userId, Number(existing.jobId));
  }
  await wfRef.delete();
  await writeWorkspaceAuditLog(userId, 'proactive', 'DELETE_WORKFLOW', String(existing.name || workflowId), 'success', `Deleted workflow #${workflowId}`);
  return true;
}

async function evaluateWorkflowCondition(
  userId: number,
  workflow: Record<string, any>,
  eventData: Record<string, unknown>
): Promise<{ passed: boolean; reason: string }> {
  const uid = await requireUserUid(userId);
  const condType = workflow.conditionType as WorkflowConditionType;
  const cfg = (workflow.conditionConfig || {}) as Record<string, any>;

  if (condType === 'always') {
    return { passed: true, reason: 'Unconditional trigger.' };
  }

  if (condType === 'time_window') {
    const prefsSnap = await userCol(uid, 'proactivePreferences').doc('default').get();
    const prefs = prefsSnap.exists ? prefsSnap.data() : undefined;
    const tz = normalizeTimeZone(prefs?.timezone || 'UTC');
    const parts = getZonedDateParts(new Date(), tz);
    const startHour = Number(cfg.startHour ?? 8);
    const endHour = Number(cfg.endHour ?? 20);
    const passed = parts.hour >= startHour && parts.hour <= endHour;
    return {
      passed,
      reason: passed
        ? `Within configured time window (${startHour}:00-${endHour}:00 ${tz}).`
        : `Outside configured time window (${startHour}:00-${endHour}:00 ${tz}); current local hour=${parts.hour}.`,
    };
  }

  if (condType === 'task_status') {
    const targetStatus = String(cfg.status || 'pending');
    const tasksSnap = await userCol(uid, 'memoryTasks')
      .where('status', '==', targetStatus)
      .limit(5)
      .get();
    const passed = !tasksSnap.empty;
    return {
      passed,
      reason: passed
        ? `Found ${tasksSnap.size} task(s) matching status "${targetStatus}".`
        : `No tasks currently in status "${targetStatus}".`,
    };
  }

  if (condType === 'data_contains') {
    const keyword = String(cfg.keyword || '').toLowerCase().trim();
    if (!keyword) return { passed: true, reason: 'Empty keyword condition bypassed.' };
    const serialized = JSON.stringify(eventData).toLowerCase();
    const passed = serialized.includes(keyword);
    return {
      passed,
      reason: passed
        ? `Event payload matched keyword "${keyword}".`
        : `Event payload did not match keyword "${keyword}".`,
    };
  }

  return { passed: true, reason: 'Default allow.' };
}

export async function triggerWorkflowById(
  userId: number,
  workflowId: number,
  eventData: Record<string, unknown> = {},
  ai: GoogleGenAI | null = null
): Promise<{ executed: boolean; outcome: string }> {
  const uid = await requireUserUid(userId);
  const wfRef = userCol(uid, 'automationWorkflows').doc(String(workflowId));
  const wfSnap = await wfRef.get();

  if (!wfSnap.exists) {
    throw new Error('Workflow not found.');
  }
  const wf = wfSnap.data() || {};

  const evalResult = await evaluateWorkflowCondition(userId, wf, eventData);
  if (!evalResult.passed) {
    const outcome = `Skipped: ${evalResult.reason}`;
    await wfRef.set({ lastTriggeredAt: new Date(), lastOutcome: outcome, updatedAt: new Date() }, { merge: true });
    return { executed: false, outcome };
  }

  const actCfg = (wf.actionConfig || {}) as Record<string, any>;
  let outcome = '';

  if (wf.actionType === 'generate_report') {
    const reportType = (actCfg.briefingType as 'morning' | 'evening' | 'weekly') || 'morning';
    const briefing = await generateUserBriefing(userId, reportType, ai, { notify: true });
    outcome = `Generated ${reportType} report #${briefing.id}.`;
  } else if (wf.actionType === 'create_reminder') {
    const rem = await createSmartReminder(
      userId,
      {
        naturalLanguage: String(actCfg.reminderText || `Follow up on workflow ${wf.name} in 30 minutes`),
      },
      ai
    );
    outcome = `Created smart reminder "${rem.title}" (#${rem.id}).`;
  } else if (wf.actionType === 'prepare_draft') {
    if (!wf.externalPermissionGranted) {
      outcome = 'Blocked: externalPermissionGranted is false.';
    } else {
      const recipient = String(actCfg.to || 'Specified recipient');
      const subject = String(actCfg.subject || `Follow-up: ${wf.name}`);
      const draftBody = String(
        actCfg.body || `Draft prepared by SHEIKH AI workflow "${wf.name}". Review before sending.`
      );
      await dispatchNotification(userId, {
        category: 'approval',
        title: `Approval Required: Prepared Draft — ${subject}`,
        message: `Workflow "${wf.name}" prepared a draft for ${recipient}: "${draftBody.slice(0, 180)}". Approve to queue dispatch or reject to discard.`,
        severity: 'warning',
        requiresApproval: true,
        relatedWorkflowId: Number(wf.id || workflowId),
        metadataJson: { to: recipient, subject, draftBody },
      });
      outcome = `Prepared draft awaiting explicit operator approval.`;
    }
  } else if (wf.actionType === 'send_notification') {
    await dispatchNotification(userId, {
      category: 'task_complete',
      title: String(actCfg.title || `Automation: ${wf.name}`),
      message: String(actCfg.message || `Workflow "${wf.name}" triggered and passed condition (${evalResult.reason}).`),
      severity: 'info',
      relatedWorkflowId: Number(wf.id || workflowId),
      metadataJson: eventData,
    });
    outcome = `Dispatched proactive notification.`;
  } else if (wf.actionType === 'run_research') {
    const topic = String(actCfg.topic || wf.name);
    let summary = `Scheduled research executed for "${topic}" without LLM access.`;
    if (ai) {
      const resp = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: `Conduct a concise grounded 4-bullet research update on: ${topic}\nEvent context: ${JSON.stringify(eventData).slice(0, 500)}`,
        config: { tools: [{ googleSearch: {} }] },
      });
      summary = (resp.text || summary).trim();
    }
    await dispatchNotification(userId, {
      category: 'briefing',
      title: `Scheduled Research Complete: ${topic}`,
      message: summary.slice(0, 600),
      severity: 'success',
      relatedWorkflowId: Number(wf.id || workflowId),
    });
    outcome = `Completed grounded research update (${summary.length} chars).`;
  } else if (wf.actionType === 'update_task') {
    const targetTitle = String(actCfg.taskTitle || eventData.title || `Automated task: ${wf.name}`);
    const now = new Date();
    const taskId = nextNumericId();
    await userCol(uid, 'memoryTasks')
      .doc(String(taskId))
      .set({
        id: taskId,
        uid,
        userId,
        title: targetTitle.slice(0, 180),
        description: String(actCfg.description || `Tracked via Automation Workflow "${wf.name}"`),
        status: String(actCfg.status || 'pending'),
        priority: String(actCfg.priority || 'medium'),
        deadline: null,
        followUpInstruction: String(actCfg.followUp || 'Automated workflow follow-up'),
        createdAt: now,
        updatedAt: now,
      });
    outcome = `Recorded task update "${targetTitle}".`;
  }

  await wfRef.set(
    {
      lastTriggeredAt: new Date(),
      lastOutcome: outcome.slice(0, 400),
      updatedAt: new Date(),
    },
    { merge: true }
  );

  await writeWorkspaceAuditLog(userId, 'proactive', 'TRIGGER_WORKFLOW', String(wf.name || workflowId), 'success', outcome);
  return { executed: true, outcome };
}

export async function emitProactiveEvent(
  userId: number,
  triggerType: WorkflowTriggerType,
  eventData: Record<string, unknown>,
  ai: GoogleGenAI | null = null
) {
  try {
    const uid = await requireUserUid(userId);
    const snap = await userCol(uid, 'automationWorkflows')
      .where('triggerType', '==', triggerType)
      .get();
    const matching = snap.docs
      .map((d) => d.data() || {})
      .filter((w) => w.status === 'active');

    for (const wf of matching) {
      const wfId = Number(wf.id);
      await triggerWorkflowById(userId, wfId, eventData, ai).catch((err) =>
        console.warn(`Workflow #${wfId} trigger failure:`, err?.message || err)
      );
    }
  } catch (err) {
    if (!isTransientDbConnectionError(err)) {
      console.warn('emitProactiveEvent failed:', err);
    }
  }
}

export async function decideProactiveNotificationApproval(
  userId: number,
  notificationId: number,
  decision: 'approved' | 'rejected'
) {
  const uid = await requireUserUid(userId);
  const notifRef = userCol(uid, 'userNotifications').doc(String(notificationId));
  const snap = await notifRef.get();
  if (!snap.exists) return null;
  const notif: Record<string, any> = snap.data() || {};

  await notifRef.set(
    {
      approvalStatus: decision,
      isRead: true,
    },
    { merge: true }
  );
  const updated: Record<string, any> = { ...notif, approvalStatus: decision, isRead: true };

  await writeWorkspaceAuditLog(
    userId,
    'proactive',
    `APPROVAL_${decision.toUpperCase()}`,
    String(notif.title || notificationId),
    'success',
    `User ${decision} notification action #${notificationId}.`
  );

  return {
    id: Number(updated.id || notificationId),
    category: (updated.category || 'approval') as any,
    title: String(updated.title || ''),
    message: String(updated.message || ''),
    severity: (updated.severity || 'info') as any,
    isRead: Boolean(updated.isRead),
    requiresApproval: Boolean(updated.requiresApproval),
    approvalStatus: updated.approvalStatus as any,
    relatedJobId: updated.relatedJobId ?? null,
    relatedWorkflowId: updated.relatedWorkflowId ?? null,
    pushDeliveryStatus: updated.pushDeliveryStatus ?? null,
    pushDeliveryDetails: updated.pushDeliveryDetails ?? null,
    metadataJson: updated.metadataJson || {},
    createdAt: toDate(updated.createdAt).toISOString(),
  };
}

// ============================================================================
// PERSISTENT JOB EXECUTION ENGINE (MANUAL & BACKGROUND SCHEDULER)
// ============================================================================

async function executeJobCore(
  job: BackgroundJobDoc,
  ai: GoogleGenAI | null
): Promise<string> {
  const userId = job.userId;
  const uid = await requireUserUid(userId);
  const payload = (job.payload || {}) as Record<string, any>;

  if (job.requiresExternalPermission && !job.permissionGranted) {
    throw new Error('Execution halted: external permission has not been explicitly granted.');
  }

  switch (job.jobType as BackgroundJobType) {
    case 'morning_briefing': {
      const b = await generateUserBriefing(userId, 'morning', ai, { notify: true });
      return `Morning briefing #${b.id} generated (${b.verifiedSourcesCount} verified items).`;
    }
    case 'evening_summary': {
      const b = await generateUserBriefing(userId, 'evening', ai, { notify: true });
      return `Evening summary #${b.id} generated (${b.verifiedSourcesCount} verified items).`;
    }
    case 'weekly_report': {
      const b = await generateUserBriefing(userId, 'weekly', ai, { notify: true });
      return `Weekly productivity report #${b.id} generated (${b.verifiedSourcesCount} verified items).`;
    }
    case 'deadline_check': {
      const [tasksSnap, orchSnap, notifsSnap] = await Promise.all([
        userCol(uid, 'memoryTasks').limit(30).get(),
        userCol(uid, 'orchestratorTasks').limit(20).get(),
        userCol(uid, 'userNotifications').limit(40).get(),
      ]);
      const tasks = tasksSnap.docs.map((d) => d.data() || {});
      const pendingWithDeadlines = tasks.filter(
        (t) => t.status !== 'completed' && Boolean(t.deadline)
      );
      const orchAttention = orchSnap.docs
        .map((d) => d.data() || {})
        .filter((o) => o.status === 'awaiting_approval' || o.status === 'failed');

      const twelveHoursAgoMs = Date.now() - 12 * 3600_000;
      const recentNotifs = notifsSnap.docs
        .map((d) => d.data() || {})
        .filter((n) => toDate(n.createdAt).getTime() >= twelveHoursAgoMs);

      const deadlineTitle = `Upcoming Deadlines (${pendingWithDeadlines.length} active)`;
      const hasRecentDeadlineAlert = recentNotifs.some(
        (n) => n.category === 'reminder' && String(n.title || '').startsWith('Upcoming Deadlines')
      );

      if (pendingWithDeadlines.length > 0 && !hasRecentDeadlineAlert) {
        await dispatchNotification(userId, {
          category: 'reminder',
          title: deadlineTitle,
          message: pendingWithDeadlines
            .slice(0, 4)
            .map((t) => `${t.title} (${t.deadline})`)
            .join(' · '),
          severity: 'warning',
          relatedJobId: job.id,
        });
      }

      const attentionTitle = `Agent Missions Attention (${orchAttention.length})`;
      const hasRecentOrchAlert = recentNotifs.some(
        (n) => n.category === 'approval' && String(n.title || '').startsWith('Agent Missions Attention')
      );

      if (orchAttention.length > 0 && !hasRecentOrchAlert) {
        await dispatchNotification(userId, {
          category: 'approval',
          title: attentionTitle,
          message: orchAttention
            .slice(0, 3)
            .map((o) => `${o.title || `Task #${o.id}`} (${o.status})`)
            .join(' · '),
          severity: 'warning',
          relatedJobId: job.id,
        });
      }

      return `Scanned ${tasks.length} tasks (${pendingWithDeadlines.length} deadlines) and ${orchSnap.size} missions (${orchAttention.length} needing attention).`;
    }
    case 'reminder': {
      const title = String(payload.reminderTitle || job.title.replace(/^Reminder:\s*/i, ''));
      await dispatchNotification(userId, {
        category: 'reminder',
        title: `Reminder: ${title}`,
        message: job.description || `Scheduled reminder triggered in timezone ${job.timezone}.`,
        severity: 'info',
        relatedJobId: job.id,
      });

      const remSnap = await userCol(uid, 'smartReminders')
        .where('jobId', '==', job.id)
        .limit(1)
        .get();

      if (!remSnap.empty) {
        const nextRun =
          job.scheduleType === 'once'
            ? null
            : computeNextRunAt(
                job.scheduleType as ScheduleType,
                (job.scheduleConfig || {}) as ScheduleConfig,
                job.timezone,
                new Date()
              );
        await remSnap.docs[0].ref.set(
          {
            lastTriggeredAt: new Date(),
            nextTriggerAt: nextRun,
            status: job.scheduleType === 'once' ? 'completed' : 'active',
            updatedAt: new Date(),
          },
          { merge: true }
        );
      }
      return `Reminder "${title}" delivered.`;
    }
    case 'website_monitor': {
      const monitorId = Number(payload.monitorId);
      if (monitorId) {
        const m = await checkMonitorSafe(userId, monitorId, ai);
        return `Checked ${m.url} (changeDetected=${m.changeDetected}).`;
      }
      const monitorsSnap = await userCol(uid, 'browserMonitors').limit(5).get();
      for (const d of monitorsSnap.docs) {
        const m = d.data() || {};
        await checkMonitorSafe(userId, Number(m.id || d.id), ai);
      }
      return `Checked ${monitorsSnap.size} monitored website(s).`;
    }
    case 'research': {
      const topic = String(payload.topic || job.title);
      let summary = `Research job "${topic}" executed without AI client.`;
      if (ai) {
        const resp = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Provide a concise, factual 4-bullet research update on: ${topic}`,
          config: { tools: [{ googleSearch: {} }] },
        });
        summary = (resp.text || summary).trim();
      }
      await dispatchNotification(userId, {
        category: 'briefing',
        title: `Scheduled Research: ${topic}`,
        message: summary.slice(0, 500),
        severity: 'success',
        relatedJobId: job.id,
      });
      return `Completed scheduled research for "${topic}".`;
    }
    case 'automation_workflow': {
      const wfId = Number(payload.workflowId);
      if (!wfId) throw new Error('Workflow ID missing on job payload.');
      const res = await triggerWorkflowById(userId, wfId, { trigger: 'schedule' }, ai);
      return res.outcome;
    }
    default:
      return `Job ${job.jobType} completed.`;
  }
}

export async function runBackgroundJobNow(
  userId: number,
  jobId: number,
  ai: GoogleGenAI | null,
  triggerSource: 'scheduler' | 'manual' | 'retry' | 'event' = 'manual'
): Promise<BackgroundJobRunItem> {
  const uid = await requireUserUid(userId);
  const jobRef = userCol(uid, 'backgroundJobs').doc(String(jobId));
  const jobSnap = await jobRef.get();

  if (!jobSnap.exists) {
    throw new Error('Background job not found.');
  }
  const job = mapJobDoc(jobSnap.data() || {});

  const slotKey =
    triggerSource === 'manual'
      ? `manual_${job.id}_${Date.now()}`
      : `slot_${job.id}_${job.nextRunAt ? job.nextRunAt.toISOString() : Date.now()}`;

  // Duplicate execution guard for scheduler runs
  if (triggerSource === 'scheduler') {
    const existingRunsSnap = await userCol(uid, 'backgroundJobRuns')
      .where('idempotencyKey', '==', slotKey)
      .get();
    const existingCompleted = existingRunsSnap.docs
      .map((d) => d.data() || {})
      .find((r) => Number(r.jobId) === job.id && r.status === 'completed');
    if (existingCompleted) {
      return mapJobRun(existingCompleted, job.title);
    }
  }

  const startMs = Date.now();
  const startedAt = new Date();
  const attemptNumber = (job.retryCount || 0) + 1;
  const runId = nextNumericId();
  const runRef = userCol(uid, 'backgroundJobRuns').doc(String(runId));
  const initialRun = {
    id: runId,
    uid,
    jobId: job.id,
    userId,
    idempotencyKey: slotKey,
    attemptNumber,
    status: 'running',
    triggerSource,
    startedAt,
    finishedAt: null,
    durationMs: null,
    outputSummary: null,
    errorMessage: null,
  };
  await runRef.set(initialRun);

  try {
    const summary = await executeJobCore(job, ai);
    const durationMs = Date.now() - startMs;
    const now = new Date();

    const nextRun =
      job.scheduleType === 'once' || job.status === 'cancelled'
        ? null
        : computeNextRunAt(
            job.scheduleType as ScheduleType,
            (job.scheduleConfig || {}) as ScheduleConfig,
            job.timezone,
            now
          );

    await jobRef.set(
      {
        status: job.scheduleType === 'once' ? 'completed' : job.status,
        lastRunAt: now,
        lastStatus: 'completed',
        nextRunAt: job.status === 'active' ? nextRun : null,
        retryCount: 0,
        lockedAt: null,
        lockOwner: null,
        updatedAt: now,
      },
      { merge: true }
    );

    const finishPatch = {
      status: 'completed',
      finishedAt: now,
      durationMs,
      outputSummary: summary.slice(0, 1000),
    };
    await runRef.set(finishPatch, { merge: true });

    return mapJobRun({ ...initialRun, ...finishPatch }, job.title);
  } catch (err: any) {
    const durationMs = Date.now() - startMs;
    const errMsg = err?.message || 'Background job execution failed.';
    const nextRetry = (job.retryCount || 0) + 1;
    const canRetry = nextRetry <= (job.maxRetries || 3);
    const backoffSeconds = Math.min(3600, Math.pow(2, nextRetry) * 30);
    const now = new Date();

    const finishPatch = {
      status: canRetry ? 'retrying' : 'failed',
      finishedAt: now,
      durationMs,
      errorMessage: errMsg.slice(0, 1000),
    };
    await runRef.set(finishPatch, { merge: true });

    await jobRef.set(
      {
        status: canRetry ? job.status : 'failed',
        retryCount: nextRetry,
        lastRunAt: now,
        lastStatus: canRetry ? 'retrying' : 'failed',
        nextRunAt: canRetry ? new Date(now.getTime() + backoffSeconds * 1000) : null,
        lockedAt: null,
        lockOwner: null,
        updatedAt: now,
      },
      { merge: true }
    );

    if (!canRetry) {
      await dispatchNotification(userId, {
        category: 'failure',
        title: `Background Job Failed: ${job.title}`,
        message: `Exceeded ${job.maxRetries} retry attempts. Last error: ${errMsg}`,
        severity: 'error',
        relatedJobId: job.id,
      });
    }

    return mapJobRun({ ...initialRun, ...finishPatch }, job.title);
  }
}

// ============================================================================
// DASHBOARD AGGREGATOR
// ============================================================================

export async function getProactiveDashboard(userId: number): Promise<ProactiveDashboardPayload> {
  const preferences = await ensureProactivePreferences(userId);
  const uid = await requireUserUid(userId);

  const [
    jobsSnap,
    runsSnap,
    remindersSnap,
    workflowsSnap,
    briefingsSnap,
    monitorsSnap,
    notifications,
    pushTokens,
  ] = await Promise.all([
    userCol(uid, 'backgroundJobs').get(),
    userCol(uid, 'backgroundJobRuns').get(),
    userCol(uid, 'smartReminders').get(),
    userCol(uid, 'automationWorkflows').get(),
    userCol(uid, 'proactiveBriefings').get(),
    userCol(uid, 'browserMonitors').get(),
    listUserNotifications(userId, 50),
    listDevicePushTokens(userId),
  ]);

  const jobs = jobsSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => toDate(b.updatedAt).getTime() - toDate(a.updatedAt).getTime())
    .slice(0, 60);

  const runs = runsSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => toDate(b.startedAt).getTime() - toDate(a.startedAt).getTime())
    .slice(0, 50);

  const reminders = remindersSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => toDate(b.updatedAt).getTime() - toDate(a.updatedAt).getTime())
    .slice(0, 50);

  const workflows = workflowsSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => toDate(b.updatedAt).getTime() - toDate(a.updatedAt).getTime())
    .slice(0, 50);

  const briefings = briefingsSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime())
    .slice(0, 15);

  const monitors = monitorsSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => toDate(b.lastCheckedAt).getTime() - toDate(a.lastCheckedAt).getTime())
    .slice(0, 25);

  const titleById = new Map(jobs.map((j) => [Number(j.id), String(j.title || '')]));

  return {
    preferences,
    jobs: jobs.map(mapJob),
    recentRuns: runs.map((r) => mapJobRun(r, titleById.get(Number(r.jobId)))),
    reminders: reminders.map(mapReminder),
    workflows: workflows.map(mapWorkflow),
    briefings: briefings.map((b) => ({
      id: Number(b.id),
      briefingType: (b.briefingType || 'morning') as any,
      language: String(b.language || 'en'),
      timezone: String(b.timezone || 'UTC'),
      summaryMarkdown: String(b.summaryMarkdown || ''),
      sectionsJson: b.sectionsJson || {},
      verifiedSourcesCount: Number(b.verifiedSourcesCount ?? 0),
      createdAt: toDate(b.createdAt).toISOString(),
    })),
    monitors: monitors.map(mapMonitor),
    notifications,
    unreadNotificationCount: notifications.filter((n) => !n.isRead).length,
    pushTokens,
    schedulerHealth: {
      active: schedulerActive,
      tickIntervalMs: TICK_INTERVAL_MS,
      lastTickAt: lastTickAt ? lastTickAt.toISOString() : null,
      workerId: WORKER_ID,
      fcmInitialized: isFcmAdminReady(),
    },
  };
}

// ============================================================================
// SERVER-SIDE PERSISTENT SCHEDULER TICK LOOP (RUNS INDEPENDENTLY OF OPEN UI)
// ============================================================================

async function isSchedulerDbReady(): Promise<boolean> {
  try {
    const probe = await testFirestoreConnection();
    if (!probe.connected) {
      logSchedulerOfflineOnce(`Waiting for Cloud Firestore connection: ${probe.error || 'unavailable'}`);
      return false;
    }
    if (schedulerWasOffline) {
      schedulerWasOffline = false;
      console.log('[ProactiveScheduler] Cloud Firestore connection restored; background scheduler active.');
    }
    return true;
  } catch (err: any) {
    if (isTransientDbConnectionError(err)) {
      logSchedulerOfflineOnce('Cloud Firestore unreachable; background scheduler standing by cleanly.');
      return false;
    }
    throw err;
  }
}

async function runStartupLockRecoveryIfNeeded() {
  if (schedulerRecoveryDone) return;
  const users = await listAllUsers();
  const now = new Date();
  for (const u of users) {
    const [runsSnap, jobsSnap] = await Promise.all([
      userCol(u.uid, 'backgroundJobRuns').where('status', '==', 'running').get(),
      userCol(u.uid, 'backgroundJobs').get(),
    ]);
    const batch = adminDb.batch();
    let ops = 0;
    for (const d of runsSnap.docs) {
      batch.set(
        d.ref,
        {
          status: 'failed',
          finishedAt: now,
          errorMessage: 'Interrupted by server restart prior to completion.',
        },
        { merge: true }
      );
      ops++;
    }
    for (const d of jobsSnap.docs) {
      const data = d.data() || {};
      if (data.lockedAt || data.lockOwner) {
        batch.set(d.ref, { lockedAt: null, lockOwner: null }, { merge: true });
        ops++;
      }
    }
    if (ops > 0) {
      await batch.commit();
    }
  }
  schedulerRecoveryDone = true;
}

async function runSchedulerTick(ai: GoogleGenAI | null) {
  if (schedulerRunning) return;
  schedulerRunning = true;
  try {
    const ready = await isSchedulerDbReady();
    if (!ready) return;

    await runStartupLockRecoveryIfNeeded();

    const now = new Date();
    const staleThreshold = new Date(now.getTime() - STALE_LOCK_MS);
    const users = await listAllUsers();

    // 1. Claim due active background jobs atomically (no stale lock)
    const dueCandidates: Array<{ uid: string; userId: number; jobId: number }> = [];
    for (const u of users) {
      const jobsSnap = await userCol(u.uid, 'backgroundJobs').where('status', '==', 'active').get();
      for (const d of jobsSnap.docs) {
        const data = d.data() || {};
        const nextRunAt = toDateOrNull(data.nextRunAt);
        const lockedAt = toDateOrNull(data.lockedAt);
        if (
          nextRunAt &&
          nextRunAt.getTime() <= now.getTime() &&
          (!lockedAt || lockedAt.getTime() <= staleThreshold.getTime())
        ) {
          dueCandidates.push({
            uid: u.uid,
            userId: Number(data.userId || u.id),
            jobId: Number(data.id || d.id),
          });
        }
      }
      if (dueCandidates.length >= 8) break;
    }

    lastTickAt = now;

    for (const candidate of dueCandidates.slice(0, 8)) {
      const jobRef = userCol(candidate.uid, 'backgroundJobs').doc(String(candidate.jobId));
      const claimed = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(jobRef);
        if (!snap.exists) return false;
        const data = snap.data() || {};
        if (data.status !== 'active') return false;
        const lockedAt = toDateOrNull(data.lockedAt);
        if (lockedAt && lockedAt.getTime() > staleThreshold.getTime()) return false;
        tx.set(jobRef, { lockedAt: now, lockOwner: WORKER_ID }, { merge: true });
        return true;
      });

      if (!claimed) continue;
      await runBackgroundJobNow(candidate.userId, candidate.jobId, ai, 'scheduler');
    }

    // 2. Poll due website monitors independently
    const dueMonitors: Array<{ userId: number; monitorId: number }> = [];
    for (const u of users) {
      const monSnap = await userCol(u.uid, 'browserMonitors').where('pollingEnabled', '==', true).get();
      for (const d of monSnap.docs) {
        const data = d.data() || {};
        const nextCheckAt = toDateOrNull(data.nextCheckAt);
        if (nextCheckAt && nextCheckAt.getTime() <= now.getTime()) {
          dueMonitors.push({
            userId: Number(data.userId || u.id),
            monitorId: Number(data.id || d.id),
          });
        }
      }
      if (dueMonitors.length >= 4) break;
    }

    for (const mon of dueMonitors.slice(0, 4)) {
      await checkMonitorSafe(mon.userId, mon.monitorId, ai, { bypassRateLimit: true });
    }
  } catch (err: any) {
    if (isTransientDbConnectionError(err)) {
      logSchedulerOfflineOnce('Cloud Firestore unavailable during background tick; standing by cleanly.');
    } else {
      console.error('[ProactiveScheduler] Tick error:', err?.cause?.message || err?.message || err);
    }
  } finally {
    schedulerRunning = false;
  }
}

export function startBackgroundScheduler(options: { ai: GoogleGenAI | null }) {
  if (schedulerActive) return;
  schedulerActive = true;

  setTimeout(() => {
    runSchedulerTick(options.ai);
  }, 3000).unref();

  schedulerTimer = setInterval(() => {
    runSchedulerTick(options.ai);
  }, TICK_INTERVAL_MS);
  schedulerTimer.unref();

  console.log(`⏰ SHEIKH AI Background Scheduler started (${WORKER_ID}, interval=${TICK_INTERVAL_MS}ms)`);
}

export function stopBackgroundScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  schedulerActive = false;
}

export async function pauseAllUserAutomations(
  userId: number,
  reason = 'Master Control user override'
): Promise<{ pausedJobs: number; pausedWorkflows: number; remindersPaused: number }> {
  const uid = await requireUserUid(userId);
  const now = new Date();
  let pausedJobs = 0;
  let pausedWorkflows = 0;
  let remindersPaused = 0;

  try {
    const jobsSnap = await userCol(uid, 'backgroundJobs').where('status', '==', 'active').get();
    for (const d of jobsSnap.docs) {
      await d.ref.set({ status: 'paused', pausedReason: reason, updatedAt: now }, { merge: true });
      pausedJobs++;
    }
    const wfSnap = await userCol(uid, 'automationWorkflows').where('status', '==', 'active').get();
    for (const d of wfSnap.docs) {
      await d.ref.set({ status: 'paused', updatedAt: now }, { merge: true });
      pausedWorkflows++;
    }
    const remSnap = await userCol(uid, 'smartReminders').where('status', '==', 'active').get();
    for (const d of remSnap.docs) {
      await d.ref.set({ status: 'paused', updatedAt: now }, { merge: true });
      remindersPaused++;
    }
    await userCol(uid, 'proactivePreferences')
      .doc('default')
      .set({ proactiveEnabled: false, updatedAt: now }, { merge: true });

    await writeWorkspaceAuditLog(
      userId,
      'proactive',
      'MASTER_PAUSE_AUTOMATIONS',
      'all_automations',
      'success',
      `Paused ${pausedJobs} jobs, ${pausedWorkflows} workflows, ${remindersPaused} reminders (${reason}).`
    );
  } catch (err: any) {
    if (!isTransientDbConnectionError(err)) throw err;
  }

  return { pausedJobs, pausedWorkflows, remindersPaused };
}

export async function resumeAllUserAutomations(userId: number): Promise<void> {
  const uid = await requireUserUid(userId);
  const now = new Date();
  try {
    await userCol(uid, 'proactivePreferences')
      .doc('default')
      .set({ proactiveEnabled: true, updatedAt: now }, { merge: true });
    await writeWorkspaceAuditLog(
      userId,
      'proactive',
      'MASTER_RESUME_AUTOMATIONS',
      'all_automations',
      'success',
      'Re-enabled proactive automation subsystem via Master Control.'
    );
  } catch (err: any) {
    if (!isTransientDbConnectionError(err)) throw err;
  }
}


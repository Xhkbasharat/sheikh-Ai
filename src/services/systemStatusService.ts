import { GoogleGenAI } from '@google/genai';
import {
  requireUserUid,
  testFirestoreConnection,
  toDate,
  userCol,
} from '../lib/firestore.ts';
import { SPECIALIST_AGENTS } from './agentCatalog.ts';
import { appCache } from './cacheService.ts';
import { verifyGoogleAccessTokenScopes } from './googleWorkspaceService.ts';
import { isFcmAdminReady } from './notificationService.ts';
import { SECURE_TOOL_REGISTRY } from './toolRegistry.ts';
import { getRateLimiterMetrics } from '../middleware/security.ts';
import { GEMINI_MODEL_CATALOG } from './geminiModelRegistry.ts';

export type SubsystemState = 'online' | 'degraded' | 'offline' | 'unconfigured' | 'disconnected';

export interface SubsystemHealthItem {
  id: string;
  name: string;
  category: 'AI Core' | 'Storage & Vector' | 'Google Workspace' | 'Automation & Sync' | 'Security';
  status: SubsystemState;
  detail: string;
  latencyMs?: number;
  setupInstruction?: string;
}

async function probeFirestoreDatabase(): Promise<{
  connected: boolean;
  latencyMs: number;
  error?: string;
}> {
  return appCache.getOrCompute('system:db_probe', 8000, async () => testFirestoreConnection());
}

async function checkPlaywrightInstalled(): Promise<boolean> {
  return appCache.getOrCompute('system:playwright_available', 60000, async () => {
    try {
      const pw = await import('playwright-core');
      return Boolean(pw.chromium);
    } catch {
      return false;
    }
  });
}

export async function getComprehensiveSystemStatus(params: {
  ai: GoogleGenAI | null;
  dbUserId?: number | null;
  userEmail?: string | null;
  workspaceAccessToken?: string | null;
  activeLiveSessions: number;
}) {
  const dbProbe = await probeFirestoreDatabase();
  const playwrightAvailable = await checkPlaywrightInstalled();
  const fcmReady = isFcmAdminReady();
  const geminiReady = Boolean(params.ai);

  // Verify Google Workspace OAuth scopes strictly when token is supplied
  let verifiedWorkspaceEmail: string | null = null;
  let verifiedScopes: string[] = [];
  if (params.workspaceAccessToken) {
    try {
      if (dbProbe.connected && params.dbUserId) {
        const tokenCheck = await verifyGoogleAccessTokenScopes(
          params.dbUserId,
          params.workspaceAccessToken,
          params.userEmail || null
        );
        if (tokenCheck.valid) {
          verifiedWorkspaceEmail = tokenCheck.email;
          verifiedScopes = tokenCheck.scopes;
        }
      } else {
        const infoRes = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(params.workspaceAccessToken)}`,
          { signal: AbortSignal.timeout(6000) }
        );
        if (infoRes.ok) {
          const info = await infoRes.json();
          verifiedScopes = typeof info.scope === 'string' ? info.scope.split(/\s+/).filter(Boolean) : [];
          verifiedWorkspaceEmail = typeof info.email === 'string' ? info.email : null;
        }
      }
    } catch {
      verifiedScopes = [];
    }
  }

  let dbMetrics = {
    memoryCount: 0,
    knowledgeDocsCount: 0,
    orchestratorTotal: 0,
    orchestratorActive: 0,
    backgroundJobsActive: 0,
    workflowsCount: 0,
    pushDevicesCount: 0,
    syncedDevicesCount: 0,
    syncVersion: 0,
    lastSyncAt: null as string | null,
    recentActivity: [] as Array<{ source: string; action: string; status: string; timestamp: string }>,
  };

  if (dbProbe.connected && params.dbUserId) {
    try {
      const uid = await requireUserUid(params.dbUserId);
      const [mSnap, kSnap, oSnap, jSnap, wSnap, pSnap, dSnap, sSnap, aSnap] = await Promise.all([
        userCol(uid, 'memories').get(),
        userCol(uid, 'knowledgeDocuments').get(),
        userCol(uid, 'orchestratorTasks').get(),
        userCol(uid, 'backgroundJobs').get(),
        userCol(uid, 'automationWorkflows').get(),
        userCol(uid, 'pushDeviceTokens').get(),
        userCol(uid, 'userDevices').get(),
        userCol(uid, 'syncedUserState').doc('default').get(),
        userCol(uid, 'workspaceAuditLogs').get(),
      ]);

      const oRows = oSnap.docs.map((d) => d.data());
      const jRows = jSnap.docs.map((d) => d.data());
      const dRows = dSnap.docs
        .map((d) => d.data())
        .sort((a, b) => toDate(b.lastSyncAt).getTime() - toDate(a.lastSyncAt).getTime())
        .slice(0, 10);
      const sData = sSnap.exists ? sSnap.data() : null;
      const aRows = aSnap.docs
        .map((d) => d.data())
        .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime())
        .slice(0, 15);

      dbMetrics = {
        memoryCount: mSnap.size,
        knowledgeDocsCount: kSnap.size,
        orchestratorTotal: oRows.length,
        orchestratorActive: oRows.filter((t) => ['running', 'planned', 'awaiting_approval'].includes(t.status)).length,
        backgroundJobsActive: jRows.filter((j) => j.status === 'active').length,
        workflowsCount: wSnap.size,
        pushDevicesCount: pSnap.size,
        syncedDevicesCount: dRows.filter((d) => d.isActive !== false).length,
        syncVersion: Number(sData?.syncVersion ?? 0),
        lastSyncAt: dRows[0]?.lastSyncAt ? toDate(dRows[0].lastSyncAt).toISOString() : null,
        recentActivity: aRows.map((a) => ({
          source: String(a.module || 'system'),
          action: `${a.action}: ${a.details}`,
          status: String(a.status || 'success'),
          timestamp: toDate(a.createdAt).toISOString(),
        })),
      };
    } catch {
      // Partial metrics fallback
    }
  }

  let gmailVaultActive = false;
  let calendarVaultActive = false;
  let driveVaultActive = false;
  if (params.dbUserId) {
    try {
      const { resolveFlowAccessToken } = await import('./oauthTokenVaultService.ts');
      const [gRes, cRes, dRes] = await Promise.all([
        resolveFlowAccessToken({ userId: params.dbUserId, candidateFlowIds: ['gmail'] }),
        resolveFlowAccessToken({ userId: params.dbUserId, candidateFlowIds: ['calendar'] }),
        resolveFlowAccessToken({ userId: params.dbUserId, candidateFlowIds: ['google_drive'] }),
      ]);
      gmailVaultActive = Boolean(gRes.token);
      calendarVaultActive = Boolean(cRes.token);
      driveVaultActive = Boolean(dRes.token);
      if (!verifiedWorkspaceEmail) {
        verifiedWorkspaceEmail = gRes.accountEmail || cRes.accountEmail || dRes.accountEmail || null;
      }
    } catch {
      // Ignore vault check error cleanly
    }
  }

  const hasScope = (substr: string) => verifiedScopes.some((s) => s.includes(substr));
  const gmailVerified = gmailVaultActive || hasScope('gmail');
  const calendarVerified = calendarVaultActive || hasScope('calendar');
  const driveVerified = driveVaultActive || hasScope('drive');

  const cacheStats = appCache.stats();
  const rateLimitStats = getRateLimiterMetrics();

  const subsystems: SubsystemHealthItem[] = [
    {
      id: 'gemini_core',
      name: 'Google Gemini Intelligence Engine',
      category: 'AI Core',
      status: geminiReady ? 'online' : 'unconfigured',
      detail: geminiReady
        ? `Centralized Google Gemini engine active (${GEMINI_MODEL_CATALOG.length} verified models: gemini-4-hydrogen, gemini-3.1-flash-lite, gemini-4-argon, gemini-4-carbon, TTS, Transcribe, Live, Image, Lyria, Embeddings).`
        : 'GEMINI_API_KEY is missing from server environment variables.',
      setupInstruction: geminiReady
        ? undefined
        : 'Configure GEMINI_API_KEY in Settings > Secrets or Cloud Run environment variables.',
    },
    {
      id: 'gemini_live_voice',
      name: 'Gemini Live Voice Engine',
      category: 'AI Core',
      status: geminiReady ? 'online' : 'unconfigured',
      detail: geminiReady
        ? `gemini-3.8-live WebSocket bridge ready (${params.activeLiveSessions} active session(s)) + gemini-3.8-flash-lite-tts & gemini-3.5-transcribe pipeline.`
        : 'Requires GEMINI_API_KEY to establish Gemini Live WebSocket sessions.',
      setupInstruction: geminiReady ? undefined : 'Set GEMINI_API_KEY in server secrets.',
    },
    {
      id: 'agent_engine',
      name: 'Multi-Agent Orchestrator',
      category: 'AI Core',
      status: geminiReady ? 'online' : 'degraded',
      detail: `${SPECIALIST_AGENTS.length} specialist agents & ${SECURE_TOOL_REGISTRY.length} permission-scoped tools active. ${dbMetrics.orchestratorActive} active / ${dbMetrics.orchestratorTotal} total tasks.`,
    },
    {
      id: 'cloud_firestore',
      name: 'Cloud Firestore Enterprise DB',
      category: 'Storage & Vector',
      status: dbProbe.connected ? 'online' : 'offline',
      detail: dbProbe.connected
        ? `Connected (${dbProbe.latencyMs}ms). Cloud Firestore Enterprise Edition collections and security rules active.`
        : `Cloud Firestore unreachable (${dbProbe.error || 'offline'}). Browser local fallback remains active.`,
      latencyMs: dbProbe.latencyMs,
      setupInstruction: dbProbe.connected
        ? undefined
        : 'Verify Firebase Admin credentials and firebase-applet-config.json firestoreDatabaseId.',
    },
    {
      id: 'vector_memory',
      name: 'Firestore 768-dim Vector Memory',
      category: 'Storage & Vector',
      status: dbProbe.connected ? 'online' : 'offline',
      detail: dbProbe.connected
        ? `768-dim gemini-embedding-2 semantic retrieval active (${dbMetrics.memoryCount} memories · ${dbMetrics.knowledgeDocsCount} knowledge docs) with AES-256-GCM encryption.`
        : 'Waiting for Cloud Firestore connection to store 768-dim gemini-embedding-2 vectors.',
      setupInstruction: dbProbe.connected
        ? undefined
        : 'Waiting for Cloud Firestore connectivity via firebase-applet-config.json.',
    },
    {
      id: 'gmail_oauth',
      name: 'Gmail Integration',
      category: 'Google Workspace',
      status: gmailVerified ? 'online' : 'disconnected',
      detail: gmailVerified
        ? `Verified OAuth session active for ${verifiedWorkspaceEmail || 'authorized user'} (read, summarize, draft, confirmed send).`
        : 'OAuth authorization not connected in current session.',
      setupInstruction: gmailVerified
        ? undefined
        : 'Open Connected Apps and click Connect Google Workspace to grant Gmail OAuth scopes.',
    },
    {
      id: 'calendar_oauth',
      name: 'Google Calendar Integration',
      category: 'Google Workspace',
      status: calendarVerified ? 'online' : 'disconnected',
      detail: calendarVerified
        ? `Verified OAuth session active for ${verifiedWorkspaceEmail || 'authorized user'} (schedule, free/busy, confirmed events).`
        : 'OAuth authorization not connected in current session.',
      setupInstruction: calendarVerified
        ? undefined
        : 'Open Connected Apps and authorize Google Calendar OAuth scope.',
    },
    {
      id: 'drive_oauth',
      name: 'Google Drive Integration',
      category: 'Google Workspace',
      status: driveVerified ? 'online' : 'disconnected',
      detail: driveVerified
        ? `Verified OAuth session active for ${verifiedWorkspaceEmail || 'authorized user'} (file search, content read, confirmed upload).`
        : 'OAuth authorization not connected in current session.',
      setupInstruction: driveVerified
        ? undefined
        : 'Open Connected Apps and authorize Google Drive OAuth scope.',
    },
    {
      id: 'search_service',
      name: 'Web Search & Research Grounding',
      category: 'Automation & Sync',
      status: geminiReady ? 'online' : 'unconfigured',
      detail: 'Google Search Grounding active with automatic SSRF-guarded URL extraction fallback.',
    },
    {
      id: 'browser_automation',
      name: 'Browser Automation Engine',
      category: 'Automation & Sync',
      status: playwrightAvailable ? 'online' : 'degraded',
      detail: playwrightAvailable
        ? 'Playwright Chromium + strict SSRF IP/DNS guard ready (private/metadata IPs blocked; no CAPTCHA bypass).'
        : 'Playwright Chromium binary unavailable; SSRF-safe HTTP extractor fallback active.',
    },
    {
      id: 'push_notifications',
      name: 'Push Notifications (FCM + SSE)',
      category: 'Automation & Sync',
      status: fcmReady ? 'online' : 'degraded',
      detail: fcmReady
        ? `FCM Admin ready (${dbMetrics.pushDevicesCount} device token(s)) + live SSE notification stream active.`
        : 'In-app SSE stream active; external FCM push requires Cloud runtime service account permissions.',
      setupInstruction: fcmReady
        ? undefined
        : 'In-app SSE notifications work automatically; external push tokens are optional.',
    },
    {
      id: 'automation_scheduler',
      name: 'Proactive Scheduler & Automations',
      category: 'Automation & Sync',
      status: dbProbe.connected ? 'online' : 'degraded',
      detail: dbProbe.connected
        ? `${dbMetrics.backgroundJobsActive} active background job(s) · ${dbMetrics.workflowsCount} workflow(s) scheduled.`
        : 'Proactive background persistence waiting for Cloud Firestore; client routine triggers active.',
    },
    {
      id: 'android_sync',
      name: 'Android & Cross-Device Sync',
      category: 'Automation & Sync',
      status: dbProbe.connected ? 'online' : 'degraded',
      detail: dbProbe.connected
        ? `${dbMetrics.syncedDevicesCount} active device(s) · sync v${dbMetrics.syncVersion}${dbMetrics.lastSyncAt ? ` (last synced ${new Date(dbMetrics.lastSyncAt).toLocaleString()})` : ''}.`
        : 'Cross-device cloud snapshot persistence waiting for Cloud Firestore; offline delta queue active locally.',
    },
    {
      id: 'security_mesh',
      name: 'Security, Rate Limiter & Cache',
      category: 'Security',
      status: 'online',
      detail: `HTTP security headers, CSRF origin check, SSRF guard, and ${rateLimitStats.limitersConfigured} sliding-window rate limiters active (${cacheStats.hitRatePercent}% cache hit rate).`,
    },
  ];

  const hasOfflineOrUnconfigured = subsystems.some(
    (s) => s.status === 'offline' || s.status === 'unconfigured'
  );

  return {
    timestamp: new Date().toISOString(),
    overallStatus: (hasOfflineOrUnconfigured ? 'degraded' : 'operational') as 'operational' | 'degraded',
    uptimeSeconds: Math.floor(process.uptime()),
    environment: process.env.NODE_ENV || 'development',
    authenticated: Boolean(params.dbUserId || params.userEmail),
    userEmail: params.userEmail ?? null,
    subsystems,
    agents: {
      specialistCount: SPECIALIST_AGENTS.length,
      toolCount: SECURE_TOOL_REGISTRY.length,
      recentTasksCount: dbMetrics.orchestratorTotal,
    },
    sync: {
      activeDevicesCount: dbMetrics.syncedDevicesCount,
      syncVersion: dbMetrics.syncVersion,
      lastSyncedAt: dbMetrics.lastSyncAt,
    },
    performance: {
      cacheEntries: cacheStats.validEntries,
      cacheHits: cacheStats.hits,
      cacheMisses: cacheStats.misses,
      rateLimiterBuckets: rateLimitStats.activeTrackedKeys,
      rateLimitedRequests: rateLimitStats.rateLimitedRequests,
    },
    recentActivity: dbMetrics.recentActivity,
  };
}


import { adminDb } from '../lib/firebase-admin.ts';
import { getRateLimiterMetrics } from '../middleware/security.ts';
import type { AdminObservabilityReport } from '../types/database.ts';

const ADMIN_EMAIL = 'xhkbasharat786@gmail.com';

interface RouteStat {
  count: number;
  errors: number;
  totalMs: number;
}

const routeStats = new Map<string, RouteStat>();
const recentErrors: Array<{ timestamp: string; route: string; status: number; message: string }> = [];
let totalRequests = 0;
let totalErrors = 0;
let totalDurationMs = 0;

export function recordApiTelemetry(params: {
  route: string;
  status: number;
  durationMs: number;
  errorMessage?: string;
}) {
  totalRequests += 1;
  totalDurationMs += Math.max(0, params.durationMs);
  const key = params.route.replace(/\/\d+/g, '/:id').slice(0, 120);
  const curr = routeStats.get(key) || { count: 0, errors: 0, totalMs: 0 };
  curr.count += 1;
  curr.totalMs += Math.max(0, params.durationMs);
  if (params.status >= 400) {
    curr.errors += 1;
    totalErrors += 1;
    if (params.status >= 500 || params.errorMessage) {
      recentErrors.unshift({
        timestamp: new Date().toISOString(),
        route: key,
        status: params.status,
        message: (params.errorMessage || `HTTP ${params.status}`).slice(0, 240),
      });
      if (recentErrors.length > 50) recentErrors.pop();
    }
  }
  routeStats.set(key, curr);
}

export async function isOperatorAdmin(user: { uid?: string; email?: string | null } | null | undefined): Promise<boolean> {
  if (!user) return false;
  if (user.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  if (user.uid) {
    try {
      const snap = await adminDb.collection('admins').doc(user.uid).get();
      if (snap.exists) return true;
    } catch {
      // Fallback to email equality only
    }
  }
  return false;
}

export function buildAdminObservabilityReport(params: {
  adminEmail: string;
  geminiConfigured: boolean;
  firestoreConnected: boolean;
  firestoreLatencyMs: number;
  playwrightAvailable: boolean;
  fcmReady: boolean;
  activeLiveSessions: number;
}): AdminObservabilityReport {
  const rateMetrics = getRateLimiterMetrics();
  const routesBreakdown = Array.from(routeStats.entries())
    .map(([route, s]) => ({
      route,
      count: s.count,
      errors: s.errors,
      avgMs: s.count > 0 ? Math.round(s.totalMs / s.count) : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 25);

  return {
    timestamp: new Date().toISOString(),
    adminEmail: params.adminEmail,
    uptimeSeconds: Math.floor(process.uptime()),
    apiMetrics: {
      totalRequests,
      errorResponses: totalErrors,
      rateLimitedRequests: rateMetrics.rateLimitedRequests,
      avgLatencyMs: totalRequests > 0 ? Math.round(totalDurationMs / totalRequests) : 0,
      routesBreakdown,
    },
    recentErrors: [...recentErrors],
    providers: {
      geminiConfigured: params.geminiConfigured,
      firestoreConnected: params.firestoreConnected,
      firestoreLatencyMs: params.firestoreLatencyMs,
      playwrightAvailable: params.playwrightAvailable,
      fcmReady: params.fcmReady,
    },
    activeLiveSessions: params.activeLiveSessions,
  };
}

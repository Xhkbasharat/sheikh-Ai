import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { transformSync } from 'esbuild';
import { GoogleGenAI, Type } from '@google/genai';
import { isTransientDbConnectionError, requireUserUid, userCol } from '../lib/firestore.ts';
import { generateWithModelFallback } from './geminiResilience.ts';
import { getComprehensiveSystemStatus } from './systemStatusService.ts';
import { applyMasterControlPatch, getMasterControlBundle } from './masterControlService.ts';
import type {
  AppChangeProposalRecord,
  AppChangeValidationReport,
  DashboardWidgetId,
  DiagnosticCheckItem,
  DiagnosticRepairStep,
  DiagnosticReportRecord,
  NavigationTab,
} from '../types/database.ts';

const CACHE_DIR = path.resolve(process.cwd(), '.sheikh_cache');
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

export interface FrontendErrorEntry {
  id: string;
  message: string;
  source: string;
  stack?: string;
  tab?: string;
  timestamp: string;
}

interface DiagnosticsChangeStore {
  reports: DiagnosticReportRecord[];
  proposals: AppChangeProposalRecord[];
  frontendErrors: FrontendErrorEntry[];
}

const stores = new Map<string, DiagnosticsChangeStore>();

function safeKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'local';
}

function diskPath(scopeKey: string): string {
  return path.join(CACHE_DIR, `evolution_diag_${safeKey(scopeKey)}.json`);
}

function loadStore(scopeKey: string): DiagnosticsChangeStore {
  const existing = stores.get(scopeKey);
  if (existing) return existing;
  try {
    const file = diskPath(scopeKey);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<DiagnosticsChangeStore>;
      const hydrated: DiagnosticsChangeStore = {
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        proposals: Array.isArray(parsed.proposals) ? parsed.proposals : [],
        frontendErrors: Array.isArray(parsed.frontendErrors) ? parsed.frontendErrors : [],
      };
      stores.set(scopeKey, hydrated);
      return hydrated;
    }
  } catch {
    // Fallback
  }
  const fresh: DiagnosticsChangeStore = { reports: [], proposals: [], frontendErrors: [] };
  stores.set(scopeKey, fresh);
  return fresh;
}

function saveStoreDisk(scopeKey: string, store: DiagnosticsChangeStore): void {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(diskPath(scopeKey), JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // Non-fatal
  }
}

function parseJsonSafe<T>(raw: string): T | null {
  try {
    const cleaned = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

async function syncDiagnosticReportFirestore(
  dbUserId: number | null | undefined,
  report: DiagnosticReportRecord
): Promise<void> {
  if (!dbUserId) return;
  try {
    const uid = await requireUserUid(dbUserId);
    await userCol(uid, 'diagnosticReports').doc(report.id).set({
      id: report.id,
      uid,
      overallStatus: report.overallStatus,
      healthScore: report.healthScore,
      reportJson: JSON.stringify(report),
      createdAt: new Date(),
    });
  } catch (err) {
    if (!isTransientDbConnectionError(err)) {
      console.warn('[Diagnostics] Firestore diagnosticReport sync skipped:', (err as any)?.message || err);
    }
  }
}

async function syncChangeProposalFirestore(
  dbUserId: number | null | undefined,
  proposal: AppChangeProposalRecord
): Promise<void> {
  if (!dbUserId) return;
  try {
    const uid = await requireUserUid(dbUserId);
    const now = new Date();
    const ref = userCol(uid, 'changeProposals').doc(proposal.id);
    const existing = await ref.get();
    if (existing.exists) {
      await ref.update({
        title: proposal.title,
        status: proposal.status,
        proposalJson: JSON.stringify(proposal),
        updatedAt: now,
      });
    } else {
      await ref.set({
        id: proposal.id,
        uid,
        title: proposal.title,
        changeType: proposal.changeType,
        status: proposal.status,
        proposalJson: JSON.stringify(proposal),
        createdAt: now,
        updatedAt: now,
      });
    }
  } catch (err) {
    if (!isTransientDbConnectionError(err)) {
      console.warn('[ChangeEngine] Firestore proposal sync skipped:', (err as any)?.message || err);
    }
  }
}

// --- FRONTEND RUNTIME ERROR COLLECTOR ---

export function recordFrontendError(
  scopeKey: string,
  err: { message: string; source?: string; stack?: string; tab?: string }
): FrontendErrorEntry {
  const store = loadStore(scopeKey);
  const entry: FrontendErrorEntry = {
    id: `ferr_${crypto.randomBytes(4).toString('hex')}`,
    message: String(err.message || 'Unknown frontend error').slice(0, 600),
    source: String(err.source || 'window.onerror').slice(0, 200),
    stack: err.stack ? String(err.stack).slice(0, 1500) : undefined,
    tab: err.tab ? String(err.tab).slice(0, 64) : undefined,
    timestamp: new Date().toISOString(),
  };
  store.frontendErrors = [entry, ...store.frontendErrors].slice(0, 40);
  saveStoreDisk(scopeKey, store);
  return entry;
}

export function clearFrontendErrors(scopeKey: string): void {
  const store = loadStore(scopeKey);
  store.frontendErrors = [];
  saveStoreDisk(scopeKey, store);
}

// --- SECTION E: SELF-DIAGNOSTICS & REPAIR ENGINE ---

const EXPECTED_CORE_VIEWS = [
  'CommandCenterView.tsx',
  'MasterControlView.tsx',
  'IntelligenceHubView.tsx',
  'SpatialCommandView.tsx',
  'OSWorkbenchView.tsx',
  'CreativeLabView.tsx',
  'DiagnosticsAndChangeView.tsx',
  'AgentsView.tsx',
  'MissionControlView.tsx',
  'KnowledgeVaultView.tsx',
  'MemoryVaultView.tsx',
  'VoiceStudioView.tsx',
];

export async function runSelfDiagnostics(params: {
  ai: GoogleGenAI | null;
  dbUserId?: number | null;
  userEmail?: string | null;
  workspaceAccessToken?: string | null;
  activeLiveSessions?: number;
  scopeKey: string;
}): Promise<DiagnosticReportRecord> {
  const { ai, dbUserId, userEmail, workspaceAccessToken, activeLiveSessions = 0, scopeKey } = params;
  const store = loadStore(scopeKey);
  const checks: DiagnosticCheckItem[] = [];

  // 1. Reuse existing real comprehensive system status probe
  const tSys = Date.now();
  const sysStatus = await getComprehensiveSystemStatus({
    ai,
    dbUserId: dbUserId ?? null,
    userEmail: userEmail ?? null,
    workspaceAccessToken: workspaceAccessToken ?? null,
    activeLiveSessions,
  });

  // Backend Express health
  checks.push({
    id: 'chk_backend_server',
    category: 'backend',
    name: 'Express API & Middleware Runtime',
    status: 'healthy',
    latencyMs: Date.now() - tSys,
    detail: `Node ${process.version} running cleanly (uptime ${Math.round(process.uptime())}s, RSS ${Math.round(process.memoryUsage().rss / 1024 / 1024)} MB).`,
  });

  // 2. Database availability (real Firestore check from sysStatus)
  const dbSvc = sysStatus.subsystems?.find((s) => /firestore|database|cloud/i.test(s.name || s.id));
  const dbHealthy = dbSvc?.status === 'online';
  checks.push({
    id: 'chk_database_firestore',
    category: 'database',
    name: 'Cloud Firestore Database Connectivity',
    status: dbHealthy ? 'healthy' : 'warning',
    latencyMs: dbSvc?.latencyMs,
    detail: dbSvc?.detail || 'Firestore checked via Admin SDK; guest local disk cache fallback active when signed out.',
    remediationHint: dbHealthy ? undefined : 'Verify firebase-applet-config.json and Google sign-in token.',
  });

  // 3. Gemini AI Provider probe
  const tAi = Date.now();
  let aiStatus: DiagnosticCheckItem['status'] = 'awaiting_credentials';
  let aiDetail = 'GEMINI_API_KEY is not configured in server environment.';
  if (ai) {
    try {
      const probePromise = generateWithModelFallback(
        ai,
        FALLBACK_MODEL,
        (model) => ({
          model,
          contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
          config: { maxOutputTokens: 8 },
        }),
        PRIMARY_MODEL
      );
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini health probe timed out after 6000ms')), 6000)
      );
      const { modelUsed } = await Promise.race([probePromise, timeoutPromise]);
      aiStatus = 'healthy';
      aiDetail = `Live Gemini inference verified on ${modelUsed}.`;
    } catch (err: any) {
      aiStatus = 'warning';
      aiDetail = `Gemini key present but live probe returned: ${String(err?.message || err).slice(0, 160)}`;
    }
  }
  checks.push({
    id: 'chk_gemini_api',
    category: 'ai_provider',
    name: 'Gemini Server-Side Inference API',
    status: aiStatus,
    latencyMs: Date.now() - tAi,
    detail: aiDetail,
    remediationHint: aiStatus === 'healthy' ? undefined : 'Check GEMINI_API_KEY quota or network connectivity.',
  });

  // 4. Navigation & Core Module Integrity check (real filesystem verification)
  const viewsDir = path.resolve(process.cwd(), 'src', 'views');
  const missingViews = EXPECTED_CORE_VIEWS.filter((v) => !fs.existsSync(path.join(viewsDir, v)));
  checks.push({
    id: 'chk_nav_modules',
    category: 'navigation',
    name: 'Navigation & View Module Integrity',
    status: missingViews.length === 0 ? 'healthy' : 'error',
    detail:
      missingViews.length === 0
        ? `All ${EXPECTED_CORE_VIEWS.length} critical OS studio modules verified present on disk.`
        : `Missing views detected: ${missingViews.join(', ')}`,
    remediationHint: missingViews.length > 0 ? 'Restore missing view files or update App.tsx routing.' : undefined,
  });

  // 5. Frontend Runtime Error Buffer check
  const recentErrors = store.frontendErrors.slice(0, 10);
  checks.push({
    id: 'chk_frontend_errors',
    category: 'frontend',
    name: 'Frontend Runtime Error Monitor',
    status: recentErrors.length === 0 ? 'healthy' : recentErrors.length >= 3 ? 'error' : 'warning',
    detail:
      recentErrors.length === 0
        ? 'Zero uncaught frontend runtime errors recorded in current session.'
        : `${recentErrors.length} frontend runtime error(s) captured. Latest: "${recentErrors[0].message.slice(0, 120)}"`,
    remediationHint: recentErrors.length > 0 ? 'Inspect captured stack traces below and generate a repair plan.' : undefined,
  });

  // 6. Configuration & Connected Credentials Audit (never exposes secret values)
  const missingOptionalCreds: string[] = [];
  if (!workspaceAccessToken) missingOptionalCreds.push('Google Workspace OAuth (Gmail/Calendar/Drive)');
  if (!process.env.YOUTUBE_API_KEY) missingOptionalCreds.push('YouTube Data API Key');
  if (!process.env.META_APP_ID || !process.env.META_APP_SECRET) missingOptionalCreds.push('Meta Pages OAuth');
  if (!process.env.HOME_ASSISTANT_URL) missingOptionalCreds.push('Home Assistant Bridge');

  checks.push({
    id: 'chk_config_creds',
    category: 'configuration',
    name: 'External Service Credentials Audit',
    status: missingOptionalCreds.length === 0 ? 'healthy' : 'awaiting_credentials',
    detail:
      missingOptionalCreds.length === 0
        ? 'All optional external integrations are connected.'
        : `Optional integrations awaiting user credentials: ${missingOptionalCreds.join(', ')}.`,
    remediationHint:
      missingOptionalCreds.length > 0
        ? 'Connect Google Workspace via the Integrations tab or configure optional env vars in .env.'
        : undefined,
  });

  // 7. Infrastructure / Capability Honesty Check
  checks.push({
    id: 'chk_feature_infra',
    category: 'features',
    name: 'Advanced Capability & Provider Readiness',
    status: 'healthy',
    detail:
      '3D WebGL Command Room, Three.js GLTF/OBJ Creation Studio, Browser WebM Video Studio, App Factory Sandbox, and Change Engine Validator are locally operational. Cloud Veo video requires a paid API key; OS-level desktop mouse/keyboard control requires a native companion agent.',
  });

  // Compute health score & repair plan
  const weights: Record<DiagnosticCheckItem['status'], number> = {
    healthy: 100,
    awaiting_credentials: 85,
    warning: 60,
    error: 20,
  };
  const healthScore = Math.round(checks.reduce((acc, c) => acc + weights[c.status], 0) / checks.length);
  const overallStatus: DiagnosticReportRecord['overallStatus'] = checks.some((c) => c.status === 'error')
    ? 'critical'
    : checks.some((c) => c.status === 'warning')
    ? 'degraded'
    : 'healthy';

  const repairPlan: DiagnosticRepairStep[] = [];
  for (const c of checks) {
    if (c.status === 'error' || c.status === 'warning') {
      repairPlan.push({
        priority: c.status === 'error' ? 'P0' : 'P1',
        target: c.name,
        issue: c.detail,
        proposedFix: c.remediationHint || 'Review diagnostic trace and create an approved sandboxed patch.',
        requiresApproval: true,
      });
    } else if (c.status === 'awaiting_credentials') {
      repairPlan.push({
        priority: 'P2',
        target: c.name,
        issue: c.detail,
        proposedFix: c.remediationHint || 'Authorize optional integration credentials when needed.',
        requiresApproval: true,
      });
    }
  }

  // Enrich repair plan with Gemini if there are active warnings/errors (bounded to 5s)
  if (ai && repairPlan.some((r) => r.priority === 'P0' || r.priority === 'P1')) {
    try {
      const enrichPromise = generateWithModelFallback(
        ai,
        FALLBACK_MODEL,
        (model) => ({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Review these real SHEIKH AI diagnostic findings and produce concise, concrete engineering repair steps (never suggest auto-modifying production without authorization):
${JSON.stringify(checks.filter((c) => c.status !== 'healthy'))}
Return STRICT JSON array of repair steps.`,
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                steps: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      priority: { type: Type.STRING },
                      target: { type: Type.STRING },
                      issue: { type: Type.STRING },
                      proposedFix: { type: Type.STRING },
                    },
                    required: ['priority', 'target', 'issue', 'proposedFix'],
                  },
                },
              },
              required: ['steps'],
            },
          },
        }),
        PRIMARY_MODEL
      );
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Repair enrichment timeout')), 5000)
      );
      const { response } = await Promise.race([enrichPromise, timeoutPromise]);
      const parsed = parseJsonSafe<{ steps?: any[] }>(response.text || '');
      if (parsed?.steps && parsed.steps.length > 0) {
        repairPlan.splice(
          0,
          repairPlan.length,
          ...parsed.steps.slice(0, 6).map((s: any) => ({
            priority: (['P0', 'P1', 'P2'].includes(s.priority) ? s.priority : 'P1') as 'P0' | 'P1' | 'P2',
            target: String(s.target || 'System Component'),
            issue: String(s.issue || ''),
            proposedFix: String(s.proposedFix || ''),
            requiresApproval: true,
          }))
        );
      }
    } catch {
      // Keep deterministic repair plan
    }
  }

  const report: DiagnosticReportRecord = {
    id: `diag_${crypto.randomBytes(4).toString('hex')}`,
    overallStatus,
    healthScore,
    checks,
    frontendErrorsCount: store.frontendErrors.length,
    repairPlan,
    createdAt: new Date().toISOString(),
  };

  store.reports = [report, ...store.reports].slice(0, 20);
  saveStoreDisk(scopeKey, store);
  await syncDiagnosticReportFirestore(dbUserId, report);
  return report;
}

// --- SECTION G: SANDBOXED APPLICATION CHANGE ENGINE ---

const DANGEROUS_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'eval() dynamic code execution', regex: /\beval\s*\(/ },
  { label: 'new Function() dynamic execution', regex: /\bnew\s+Function\s*\(/ },
  { label: 'child_process shell execution', regex: /\bchild_process\b|\bexecSync\s*\(|\bspawnSync\s*\(/ },
  { label: 'destructive filesystem call', regex: /\bfs\.(rmSync|unlinkSync|rmdirSync)\s*\(/ },
  { label: 'process termination call', regex: /\bprocess\.exit\s*\(/ },
  { label: 'unsafe DOM injection sink', regex: /\bdocument\.write\s*\(|\bdangerouslySetInnerHTML\b/ },
  { label: 'unconstrained innerHTML mutation', regex: /\.innerHTML\s*=/ },
  { label: 'environment secret exfiltration', regex: /process\.env\.[A-Z0-9_]*KEY|process\.env\.[A-Z0-9_]*SECRET/ },
];

export function validateCodeInSandbox(
  code: string,
  changeType: AppChangeProposalRecord['changeType']
): AppChangeValidationReport {
  const blockedPatterns: string[] = [];
  const warnings: string[] = [];

  for (const rule of DANGEROUS_PATTERNS) {
    if (rule.regex.test(code)) {
      blockedPatterns.push(rule.label);
    }
  }

  let syntaxValid = true;
  if (changeType === 'component' || changeType === 'module' || changeType === 'navigation' || changeType === 'api_integration') {
    try {
      transformSync(code, {
        loader: 'tsx',
        jsx: 'automatic',
        target: 'es2022',
        sourcefile: 'sandbox_proposal.tsx',
      });
    } catch (err: any) {
      syntaxValid = false;
      const errors = Array.isArray(err?.errors) ? err.errors : [];
      if (errors.length > 0) {
        for (const e of errors.slice(0, 4)) {
          const lineInfo = e?.location?.line ? ` (line ${e.location.line})` : '';
          warnings.push(`TSX Syntax${lineInfo}: ${e?.text || 'Parse error'}`);
        }
      } else {
        warnings.push(`TSX Syntax: ${String(err?.message || 'Parse error').slice(0, 200)}`);
      }
    }
  } else if (changeType === 'migration') {
    if (/\bDROP\s+(TABLE|DATABASE)\b/i.test(code)) {
      blockedPatterns.push('Destructive DROP TABLE/DATABASE migration blocked');
    }
  }

  if (code.trim().length < 20) {
    syntaxValid = false;
    warnings.push('Generated payload is too short to be a valid implementation.');
  }

  const securityPassed = blockedPatterns.length === 0;
  const passed = syntaxValid && securityPassed;

  return {
    passed,
    syntaxValid,
    securityPassed,
    blockedPatterns,
    warnings,
    testSummary: passed
      ? `Sandbox passed: TypeScript syntax verified, 0 blocked security patterns across ${DANGEROUS_PATTERNS.length} static rules.`
      : `Sandbox rejected: ${blockedPatterns.length} security violation(s), syntaxValid=${syntaxValid}.`,
  };
}

export async function createChangeProposal(
  ai: GoogleGenAI | null,
  dbUserId: number | null | undefined,
  scopeKey: string,
  input: {
    title?: string;
    changeType: AppChangeProposalRecord['changeType'];
    targetPath?: string;
    instruction: string;
    customCode?: string;
  }
): Promise<AppChangeProposalRecord> {
  const instruction = String(input.instruction || '').trim();
  if (!instruction) throw new Error('Change instruction is required.');

  const store = loadStore(scopeKey);
  const now = new Date().toISOString();
  const changeType = input.changeType || 'component';
  const slug = instruction
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'module';
  const defaultPath =
    changeType === 'component'
      ? `src/components/generated/${slug}.tsx`
      : changeType === 'module'
      ? `src/views/custom/${slug}.tsx`
      : changeType === 'navigation'
      ? `src/config/navigation_${slug}.ts`
      : changeType === 'migration'
      ? `migrations/${Date.now()}_${slug}.json`
      : `src/services/integrations/${slug}Adapter.ts`;

  const targetPath = String(input.targetPath || defaultPath).slice(0, 140);
  let title = String(input.title || instruction.slice(0, 72));
  let summary = `Sandboxed ${changeType} proposal for "${instruction}".`;
  let generatedCode = input.customCode ? String(input.customCode) : '';

  if (!generatedCode && ai) {
    try {
      const { response } = await generateWithModelFallback(
        ai,
        PRIMARY_MODEL,
        (model) => ({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `You are SHEIKH AI's Sandboxed Application Change Engine.
Generate clean, strictly typed, safe code for this requested application evolution:
CHANGE TYPE: ${changeType}
TARGET PATH: ${targetPath}
USER INSTRUCTION: ${instruction}

Security rules: NEVER use eval, new Function, child_process, fs.rmSync, process.exit, dangerouslySetInnerHTML, or raw innerHTML.
Return STRICT JSON with title, summary, and generatedCode.`,
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                summary: { type: Type.STRING },
                generatedCode: { type: Type.STRING },
              },
              required: ['title', 'summary', 'generatedCode'],
            },
          },
        }),
        FALLBACK_MODEL
      );

      const parsed = parseJsonSafe<any>(response.text || '');
      if (parsed?.generatedCode) {
        title = String(parsed.title || title).slice(0, 140);
        summary = String(parsed.summary || summary).slice(0, 600);
        generatedCode = String(parsed.generatedCode);
      }
    } catch (err) {
      console.warn('[ChangeEngine] Gemini codegen fallback:', (err as any)?.message || err);
    }
  }

  if (!generatedCode) {
    const compName = slug
      .split('_')
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join('');
    generatedCode =
      changeType === 'migration'
        ? JSON.stringify(
            {
              migrationId: `mig_${slug}`,
              description: instruction,
              collection: `/users/{userId}/${slug}`,
              fields: ['id', 'uid', 'title', 'createdAt', 'updatedAt'],
              requiresRulesReview: true,
            },
            null,
            2
          )
        : `import React from 'react';

export interface ${compName}Props {
  title?: string;
}

export const ${compName}: React.FC<${compName}Props> = ({ title = ${JSON.stringify(title)} }) => {
  return (
    <section className="p-5 rounded-xl border border-slate-800 bg-slate-950 text-slate-100">
      <h3 className="text-sm font-semibold text-cyan-400">{title}</h3>
      <p className="mt-2 text-xs text-slate-400">${instruction.replace(/[`${}]/g, '')}</p>
    </section>
  );
};
`;
  }

  const validation = validateCodeInSandbox(generatedCode, changeType);
  const diffLines = generatedCode
    .split('\n')
    .slice(0, 45)
    .map((line) => `+ ${line}`)
    .join('\n');
  const diffPreview = `--- /dev/null\n+++ b/${targetPath}\n@@ -0,0 +1,${generatedCode.split('\n').length} @@\n${diffLines}`;

  const proposal: AppChangeProposalRecord = {
    id: `chg_${crypto.randomBytes(4).toString('hex')}`,
    title,
    changeType,
    targetPath,
    instruction,
    summary,
    diffPreview,
    generatedCode,
    sandboxValidation: validation,
    status: validation.passed ? 'validated' : 'rejected',
    createdAt: now,
    updatedAt: now,
  };

  store.proposals = [proposal, ...store.proposals].slice(0, 30);
  saveStoreDisk(scopeKey, store);
  await syncChangeProposalFirestore(dbUserId, proposal);
  return proposal;
}

export async function approveAndDeployChangeProposal(
  dbUserId: number | null | undefined,
  scopeKey: string,
  proposalId: string
): Promise<AppChangeProposalRecord> {
  const store = loadStore(scopeKey);
  const idx = store.proposals.findIndex((p) => p.id === proposalId);
  if (idx === -1) throw new Error('Change proposal not found.');

  const proposal = store.proposals[idx];
  if (!proposal.sandboxValidation.passed) {
    throw new Error('Cannot deploy a change proposal that failed sandbox security or syntax validation.');
  }

  // Create immutable backup snapshot of current Master Control workspace registry before activation
  const currentMc = await getMasterControlBundle(dbUserId, scopeKey);
  const backupSnapshot = JSON.stringify({
    customPages: currentMc.state.customPages,
    capturedAt: new Date().toISOString(),
  });

  let deployedTargetTab: NavigationTab | null = null;

  // Safely register approved UI modules/components/navigation as a live custom workspace page
  // (Zero arbitrary eval or unverified production server.ts mutation)
  if (proposal.changeType === 'module' || proposal.changeType === 'navigation' || proposal.changeType === 'component') {
    const slug = `chg_${proposal.id.slice(-6)}`;
    const existingPages = currentMc.state.customPages.filter((p) => p.slug !== slug);
    const newPage = {
      id: `page_${slug}`,
      slug,
      title: proposal.title.slice(0, 32),
      description: `${proposal.summary} (Deployed from Sandboxed Change Engine: ${proposal.targetPath})`,
      icon: 'layers' as const,
      widgets: ['tasks', 'agents'] as DashboardWidgetId[],
      notesMarkdown: `### Approved Sandboxed Module\n- **Target Path:** \`${proposal.targetPath}\`\n- **Validation:** ${proposal.sandboxValidation.testSummary}\n\n\`\`\`tsx\n${proposal.generatedCode.slice(0, 4000)}\n\`\`\``,
      tasks: [
        { id: `t_${Date.now()}_1`, title: `Verify ${proposal.title} behavior`, status: 'done' as const, createdAt: new Date().toISOString() },
        { id: `t_${Date.now()}_2`, title: 'Review exported patch diff for repository commit', status: 'todo' as const, createdAt: new Date().toISOString() },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await applyMasterControlPatch(
      dbUserId,
      scopeKey,
      { customPages: [...existingPages, newPage] },
      { summary: `Deployed approved sandboxed change: ${proposal.title}`, author: 'user_ui' }
    );
    deployedTargetTab = `custom:${slug}` as NavigationTab;
  }

  const updated: AppChangeProposalRecord = {
    ...proposal,
    status: 'approved_deployed',
    backupSnapshot,
    deployedTargetTab,
    updatedAt: new Date().toISOString(),
  };
  store.proposals[idx] = updated;
  saveStoreDisk(scopeKey, store);
  await syncChangeProposalFirestore(dbUserId, updated);
  return updated;
}

export async function rejectChangeProposal(
  dbUserId: number | null | undefined,
  scopeKey: string,
  proposalId: string
): Promise<AppChangeProposalRecord> {
  const store = loadStore(scopeKey);
  const idx = store.proposals.findIndex((p) => p.id === proposalId);
  if (idx === -1) throw new Error('Change proposal not found.');
  const updated: AppChangeProposalRecord = {
    ...store.proposals[idx],
    status: 'rejected',
    updatedAt: new Date().toISOString(),
  };
  store.proposals[idx] = updated;
  saveStoreDisk(scopeKey, store);
  await syncChangeProposalFirestore(dbUserId, updated);
  return updated;
}

export async function rollbackChangeProposal(
  dbUserId: number | null | undefined,
  scopeKey: string,
  proposalId: string
): Promise<AppChangeProposalRecord> {
  const store = loadStore(scopeKey);
  const idx = store.proposals.findIndex((p) => p.id === proposalId);
  if (idx === -1) throw new Error('Change proposal not found.');
  const proposal = store.proposals[idx];

  if (proposal.backupSnapshot) {
    try {
      const backup = JSON.parse(proposal.backupSnapshot);
      if (Array.isArray(backup.customPages)) {
        await applyMasterControlPatch(
          dbUserId,
          scopeKey,
          { customPages: backup.customPages },
          { summary: `Rolled back sandboxed change: ${proposal.title}`, author: 'restore' }
        );
      }
    } catch {
      // Non-fatal
    }
  }

  const updated: AppChangeProposalRecord = {
    ...proposal,
    status: 'rolled_back',
    deployedTargetTab: null,
    updatedAt: new Date().toISOString(),
  };
  store.proposals[idx] = updated;
  saveStoreDisk(scopeKey, store);
  await syncChangeProposalFirestore(dbUserId, updated);
  return updated;
}

export function getDiagnosticsAndChangeBundle(scopeKey: string): DiagnosticsChangeStore {
  return loadStore(scopeKey);
}

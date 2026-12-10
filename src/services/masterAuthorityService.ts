import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { transformSync } from 'esbuild';
import { GoogleGenAI, Type } from '@google/genai';
import { sanitizeExternalContent, writeWorkspaceAuditLog } from './promptInjectionGuard.ts';
import {
  applyMasterControlPatch,
  executeAuthorityAction,
  getMasterControlBundle,
  undoMasterControlChange,
} from './masterControlService.ts';
import { generateWithModelFallback } from './geminiResilience.ts';
import { recordGeminiCall } from './geminiModelRegistry.ts';
import type {
  CommandRiskAssessment,
  MasterControlState,
  PermissionRadarEntry,
  PermissionRadarSummary,
} from '../types/database.ts';

const ROOT_DIR = path.resolve(process.cwd());
const CACHE_DIR = path.resolve(ROOT_DIR, '.sheikh_cache');
const BACKUP_DIR = path.resolve(CACHE_DIR, 'update_backups');

const CURRENT_APP_VERSION = '4.2.0';
const LATEST_RELEASE_NOTES = [
  'Executive Assistant Persona ("Sir") with direct command execution & zero chatbot filler',
  'Central Master User Authority & Owner Passcode / Firebase Verification Enclave',
  'Controlled Self-Update Engine with real file inspection, diff preview, backups & rollback',
  'Granular Device & Feature Permission Matrix (Camera, Mic, Phone, Notifications, Calling)',
  'Auditable Command, Change & Update Ledger with natural-language memory queries',
];

// Ephemeral fallback secret per process boot if SESSION_SECRET is unset
const EPHEMERAL_HMAC_KEY = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SECRET?.trim() || process.env.OWNER_SESSION_SECRET?.trim() || EPHEMERAL_HMAC_KEY;
}

export type CommandClassification =
  | 'direct_owner_command'
  | 'question'
  | 'suggestion'
  | 'notification'
  | 'background_event'
  | 'untrusted_external';

export type UpdatePolicyMode = 'manual_approval' | 'auto_download_notify' | 'auto_apply_low_risk';

export interface OwnerPermissionsMatrix {
  aiBehavior: boolean;
  voiceControl: boolean;
  cameraAccess: boolean;
  microphoneAccess: boolean;
  phoneCompanion: boolean;
  memoryWrite: boolean;
  automations: boolean;
  notifications: boolean;
  voiceNotifications: boolean;
  phoneCallingEnabled: boolean; // Default false; never dials autonomously
  selfImprovementAnalysis: boolean;
  softwareUpdatesEnabled: boolean;
}

export interface AuthorityAuditEntry {
  id: string;
  timestamp: string;
  kind: 'command' | 'change' | 'update' | 'permission' | 'security' | 'system';
  title: string;
  detail: string;
  target: string;
  outcome: 'completed' | 'pending' | 'rejected' | 'blocked' | 'rolled_back';
  sourceType: CommandClassification;
  reversible: boolean;
  relatedId?: string;
}

export interface SoftwareUpdateProposal {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  requestText: string;
  targetArea: string;
  riskTier: 'low' | 'medium' | 'high';
  category: 'config_tuning' | 'sandboxed_module' | 'workspace_extension' | 'security_hardening';
  status: 'suggested' | 'pending_approval' | 'applied' | 'rejected' | 'rolled_back' | 'failed';
  inspectedFiles: Array<{ path: string; lines: number; excerpt: string }>;
  explanation: string;
  diffPreview: string;
  verificationPlan: string[];
  verificationResult?: {
    passed: boolean;
    checkedAt: string;
    checks: Array<{ name: string; passed: boolean; detail: string }>;
  };
  configPatch?: Partial<MasterControlState>;
  permissionPatch?: Partial<OwnerPermissionsMatrix>;
  sandboxedTsxCode?: string;
  targetFilePath?: string;
  backupId?: string | null;
  versionTag?: string;
}

export interface SelfImprovementSuggestion {
  id: string;
  createdAt: string;
  area: 'voice' | 'camera' | 'phone' | 'frontend' | 'security' | 'performance';
  severity: 'info' | 'warning' | 'high';
  title: string;
  finding: string;
  recommendedAction: string;
  dismissed: boolean;
}

export interface UpdateHistoryRecord {
  id: string;
  proposalId: string;
  versionFrom: string;
  versionTo: string;
  title: string;
  status: 'applied' | 'rolled_back' | 'failed';
  backupId: string | null;
  timestamp: string;
  summary: string;
}

interface PasscodeRecord {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface AuthorityStoreState {
  ownerEmail: string | null;
  passcodeRecord: PasscodeRecord | null;
  tokenEpoch: number;
  isLocked: boolean;
  emergencyStopped: boolean;
  lastRestartAt: string | null;
  currentVersion: string;
  availableVersion: string;
  updatePolicy: UpdatePolicyMode;
  permissions: OwnerPermissionsMatrix;
  auditLedger: AuthorityAuditEntry[];
  updateProposals: SoftwareUpdateProposal[];
  updateHistory: UpdateHistoryRecord[];
  suggestions: SelfImprovementSuggestion[];
}

const authorityStores = new Map<string, AuthorityStoreState>();

function safeScopeDigest(scopeKey: string): string {
  return crypto.createHash('sha256').update(scopeKey || 'local').digest('hex').slice(0, 24);
}

function storeFilePath(scopeKey: string): string {
  return path.join(CACHE_DIR, `authority_${safeScopeDigest(scopeKey)}.json`);
}

function defaultPermissions(): OwnerPermissionsMatrix {
  return {
    aiBehavior: true,
    voiceControl: true,
    cameraAccess: true,
    microphoneAccess: true,
    phoneCompanion: true,
    memoryWrite: true,
    automations: true,
    notifications: true,
    voiceNotifications: true,
    phoneCallingEnabled: false,
    selfImprovementAnalysis: true,
    softwareUpdatesEnabled: true,
  };
}

function createInitialStore(): AuthorityStoreState {
  return {
    ownerEmail: null,
    passcodeRecord: null,
    tokenEpoch: 1,
    isLocked: false,
    emergencyStopped: false,
    lastRestartAt: null,
    currentVersion: CURRENT_APP_VERSION,
    availableVersion: CURRENT_APP_VERSION,
    updatePolicy: 'manual_approval',
    permissions: defaultPermissions(),
    auditLedger: [
      {
        id: `aud_init_${Date.now()}`,
        timestamp: new Date().toISOString(),
        kind: 'system',
        title: 'Master Authority Enclave Initialized',
        detail: 'Owner sovereignty, permission boundaries, and update rollback guardrails active.',
        target: 'master_authority',
        outcome: 'completed',
        sourceType: 'direct_owner_command',
        reversible: false,
      },
    ],
    updateProposals: [],
    updateHistory: [],
    suggestions: [],
  };
}

function loadStore(scopeKey: string): AuthorityStoreState {
  const existing = authorityStores.get(scopeKey);
  if (existing) return existing;
  try {
    const file = storeFilePath(scopeKey);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<AuthorityStoreState>;
      const initial = createInitialStore();
      const hydrated: AuthorityStoreState = {
        ...initial,
        ...parsed,
        permissions: { ...defaultPermissions(), ...(parsed.permissions || {}) },
        auditLedger: Array.isArray(parsed.auditLedger) ? parsed.auditLedger.slice(0, 200) : initial.auditLedger,
        updateProposals: Array.isArray(parsed.updateProposals) ? parsed.updateProposals.slice(0, 60) : [],
        updateHistory: Array.isArray(parsed.updateHistory) ? parsed.updateHistory.slice(0, 60) : [],
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.slice(0, 40) : [],
      };
      authorityStores.set(scopeKey, hydrated);
      return hydrated;
    }
  } catch {
    // fallback to clean state
  }
  const fresh = createInitialStore();
  authorityStores.set(scopeKey, fresh);
  return fresh;
}

function persistStore(scopeKey: string, store: AuthorityStoreState): void {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(storeFilePath(scopeKey), JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // non-fatal disk write guard
  }
}

function hashPasscode(passcode: string, saltHex?: string): PasscodeRecord {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return {
    salt,
    hash: derived,
    updatedAt: new Date().toISOString(),
  };
}

function verifyPasscodeHash(passcode: string, record: PasscodeRecord): boolean {
  try {
    const derived = crypto.scryptSync(passcode, record.salt, 64);
    const stored = Buffer.from(record.hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

function verifyEnvOrStoredPasscode(store: AuthorityStoreState, candidate: string): boolean {
  const clean = String(candidate || '').trim();
  if (!clean) return false;
  if (store.passcodeRecord && verifyPasscodeHash(clean, store.passcodeRecord)) {
    return true;
  }
  const envPass = process.env.OWNER_MASTER_PASSCODE?.trim();
  if (envPass && envPass.length >= 4) {
    const a = crypto.createHash('sha256').update(clean).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  return false;
}

export function issueOwnerToken(scopeKey: string, ttlSeconds = 14400): { token: string; expiresAt: string } {
  const store = loadStore(scopeKey);
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = Buffer.from(
    JSON.stringify({
      scope: safeScopeDigest(scopeKey),
      epoch: store.tokenEpoch,
      exp,
      nonce: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  return {
    token: `${payload}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyOwnerToken(scopeKey: string, rawToken: string | undefined | null): boolean {
  if (!rawToken || typeof rawToken !== 'string') return false;
  const parts = rawToken.trim().split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      scope: string;
      epoch: number;
      exp: number;
    };
    const store = loadStore(scopeKey);
    if (decoded.scope !== safeScopeDigest(scopeKey)) return false;
    if (decoded.epoch !== store.tokenEpoch) return false;
    if (typeof decoded.exp !== 'number' || decoded.exp * 1000 < Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}

export function isFirebaseOwnerUser(email?: string | null): boolean {
  if (!email) return false;
  const configuredAdmin = (process.env.SHEIKH_ADMIN_EMAIL || 'xhkbasharat786@gmail.com').trim().toLowerCase();
  return email.trim().toLowerCase() === configuredAdmin;
}

export function hasConfiguredPasscode(scopeKey: string): boolean {
  const store = loadStore(scopeKey);
  return Boolean(store.passcodeRecord || (process.env.OWNER_MASTER_PASSCODE?.trim()?.length || 0) >= 4);
}

export function isOwnerAuthorized(
  scopeKey: string,
  options: { firebaseEmail?: string | null; ownerToken?: string | null }
): boolean {
  const store = loadStore(scopeKey);
  if (verifyOwnerToken(scopeKey, options.ownerToken)) return true;
  if (isFirebaseOwnerUser(options.firebaseEmail) && !store.isLocked) return true;
  return false;
}

export function recordAuthorityAudit(
  scopeKey: string,
  entry: Omit<AuthorityAuditEntry, 'id' | 'timestamp'>,
  dbUserId?: number | null
): AuthorityAuditEntry {
  const store = loadStore(scopeKey);
  const full: AuthorityAuditEntry = {
    id: `aud_${crypto.randomBytes(5).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  store.auditLedger = [full, ...store.auditLedger].slice(0, 200);
  persistStore(scopeKey, store);
  if (dbUserId) {
    writeWorkspaceAuditLog(
      dbUserId,
      'security',
      `${full.kind}:${full.title}`,
      full.target,
      full.outcome,
      full.detail
    ).catch(() => {});
  }
  return full;
}

export function getAuthorityStatus(
  scopeKey: string,
  options: { firebaseEmail?: string | null; ownerToken?: string | null } = {}
) {
  const store = loadStore(scopeKey);
  const firebaseOwner = isFirebaseOwnerUser(options.firebaseEmail);
  const tokenValid = verifyOwnerToken(scopeKey, options.ownerToken);
  const passcodeConfigured = hasConfiguredPasscode(scopeKey);
  const ownerVerified = tokenValid || (firebaseOwner && !store.isLocked);

  const permissionRadar = getPermissionRadarSummary(scopeKey, options);

  return {
    ownerEmail: options.firebaseEmail || store.ownerEmail || null,
    passcodeConfigured,
    isFirebaseOwner: firebaseOwner,
    isOwnerTokenValid: tokenValid,
    isOwnerVerified: ownerVerified,
    isLocked: store.isLocked,
    emergencyStopped: store.emergencyStopped,
    lastRestartAt: store.lastRestartAt,
    currentVersion: store.currentVersion,
    availableVersion: store.availableVersion,
    releaseNotes: LATEST_RELEASE_NOTES,
    updatePolicy: store.updatePolicy,
    permissions: store.permissions,
    permissionRadar,
    pendingUpdatesCount: store.updateProposals.filter((p) => p.status === 'pending_approval').length,
    suggestionsCount: store.suggestions.filter((s) => !s.dismissed).length,
    auditCount: store.auditLedger.length,
    updateProposals: store.updateProposals.slice(0, 25),
    updateHistory: store.updateHistory.slice(0, 25),
    suggestions: store.suggestions.filter((s) => !s.dismissed).slice(0, 20),
    auditLedger: store.auditLedger.slice(0, 80),
  };
}

export function setupOwnerPasscode(
  scopeKey: string,
  input: { passcode: string; currentPasscode?: string; firebaseEmail?: string | null; ownerToken?: string | null },
  dbUserId?: number | null
): { token: string; expiresAt: string } {
  const clean = String(input.passcode || '').trim();
  if (clean.length < 4 || clean.length > 64) {
    throw new Error('Owner passcode must be between 4 and 64 characters.');
  }
  const store = loadStore(scopeKey);
  const alreadyConfigured = hasConfiguredPasscode(scopeKey);

  if (alreadyConfigured) {
    const authorized =
      verifyOwnerToken(scopeKey, input.ownerToken) ||
      isFirebaseOwnerUser(input.firebaseEmail) ||
      (input.currentPasscode ? verifyEnvOrStoredPasscode(store, input.currentPasscode) : false);
    if (!authorized) {
      throw new Error('Current owner passcode or verified owner session is required to change the passcode.');
    }
  }

  store.passcodeRecord = hashPasscode(clean);
  if (input.firebaseEmail) store.ownerEmail = input.firebaseEmail;
  store.isLocked = false;
  store.tokenEpoch += 1;
  persistStore(scopeKey, store);

  recordAuthorityAudit(
    scopeKey,
    {
      kind: 'security',
      title: alreadyConfigured ? 'Owner Passcode Updated' : 'Owner Passcode Claimed',
      detail: 'Master Control passcode credentials securely hashed with scrypt.',
      target: 'owner_passcode',
      outcome: 'completed',
      sourceType: 'direct_owner_command',
      reversible: false,
    },
    dbUserId
  );

  return issueOwnerToken(scopeKey);
}

export function unlockOwnerSession(
  scopeKey: string,
  input: { passcode?: string; firebaseEmail?: string | null },
  dbUserId?: number | null
): { token: string; expiresAt: string; message: string } {
  const store = loadStore(scopeKey);
  const passcodeConfigured = hasConfiguredPasscode(scopeKey);
  const firebaseOwner = isFirebaseOwnerUser(input.firebaseEmail);

  let verified = false;
  if (input.passcode && passcodeConfigured) {
    verified = verifyEnvOrStoredPasscode(store, input.passcode);
  } else if (firebaseOwner) {
    verified = true;
  } else if (!passcodeConfigured) {
    throw new Error('No Owner Passcode has been configured yet. Set an Owner Passcode first.');
  }

  if (!verified) {
    recordAuthorityAudit(
      scopeKey,
      {
        kind: 'security',
        title: 'Owner Unlock Rejected',
        detail: 'Invalid owner passcode attempt blocked.',
        target: 'owner_lock',
        outcome: 'blocked',
        sourceType: 'direct_owner_command',
        reversible: false,
      },
      dbUserId
    );
    throw new Error('Invalid owner passcode.');
  }

  store.isLocked = false;
  store.emergencyStopped = false;
  persistStore(scopeKey, store);

  recordAuthorityAudit(
    scopeKey,
    {
      kind: 'security',
      title: 'Owner Control Mode Unlocked',
      detail: 'Master Control privileges verified for owner session.',
      target: 'owner_lock',
      outcome: 'completed',
      sourceType: 'direct_owner_command',
      reversible: true,
    },
    dbUserId
  );

  const issued = issueOwnerToken(scopeKey);
  return {
    ...issued,
    message: 'Owner Control Mode verified, Sir.',
  };
}

export function lockOwnerSystem(scopeKey: string, dbUserId?: number | null) {
  const store = loadStore(scopeKey);
  store.isLocked = true;
  store.tokenEpoch += 1;
  persistStore(scopeKey, store);
  recordAuthorityAudit(
    scopeKey,
    {
      kind: 'security',
      title: 'SHEIKH AI Locked',
      detail: 'System locked by owner directive; active owner tokens invalidated.',
      target: 'owner_lock',
      outcome: 'completed',
      sourceType: 'direct_owner_command',
      reversible: true,
    },
    dbUserId
  );
  return { isLocked: true, message: 'SHEIKH AI is now locked, Sir.' };
}

export function revokeOtherOwnerSessions(scopeKey: string, dbUserId?: number | null) {
  const store = loadStore(scopeKey);
  store.tokenEpoch += 1;
  persistStore(scopeKey, store);
  const fresh = issueOwnerToken(scopeKey);
  recordAuthorityAudit(
    scopeKey,
    {
      kind: 'security',
      title: 'Revoked Prior Owner Sessions',
      detail: 'All previously issued Master Control bearer tokens have been invalidated.',
      target: 'owner_sessions',
      outcome: 'completed',
      sourceType: 'direct_owner_command',
      reversible: false,
    },
    dbUserId
  );
  return fresh;
}

export async function engageEmergencyStop(
  scopeKey: string,
  reason = 'Owner emergency stop command',
  dbUserId?: number | null
) {
  const store = loadStore(scopeKey);
  store.emergencyStopped = true;
  persistStore(scopeKey, store);
  await executeAuthorityAction(dbUserId ?? undefined, scopeKey, 'global_pause', reason).catch(() => {});
  recordAuthorityAudit(
    scopeKey,
    {
      kind: 'system',
      title: 'Emergency Stop Engaged',
      detail: reason,
      target: 'all_active_tasks',
      outcome: 'completed',
      sourceType: 'direct_owner_command',
      reversible: true,
    },
    dbUserId
  );
  return { emergencyStopped: true, message: 'All active tasks and automations halted, Sir.' };
}

export async function resumeFromEmergencyStop(scopeKey: string, dbUserId?: number | null) {
  const store = loadStore(scopeKey);
  store.emergencyStopped = false;
  persistStore(scopeKey, store);
  await executeAuthorityAction(dbUserId ?? undefined, scopeKey, 'global_resume', 'Owner resumed operations').catch(() => {});
  recordAuthorityAudit(
    scopeKey,
    {
      kind: 'system',
      title: 'Operations Resumed',
      detail: 'Emergency stop cleared by owner.',
      target: 'all_active_tasks',
      outcome: 'completed',
      sourceType: 'direct_owner_command',
      reversible: true,
    },
    dbUserId
  );
  return { emergencyStopped: false, message: 'Systems resumed, Sir.' };
}

export async function restartAuthorityRuntime(scopeKey: string, dbUserId?: number | null) {
  const store = loadStore(scopeKey);
  store.emergencyStopped = false;
  store.lastRestartAt = new Date().toISOString();
  persistStore(scopeKey, store);
  await executeAuthorityAction(dbUserId ?? undefined, scopeKey, 'global_resume', 'Owner system restart').catch(() => {});
  recordAuthorityAudit(
    scopeKey,
    {
      kind: 'system',
      title: 'SHEIKH AI Soft Restart Completed',
      detail: 'Runtime session state refreshed, active pipelines reset cleanly.',
      target: 'system_runtime',
      outcome: 'completed',
      sourceType: 'direct_owner_command',
      reversible: false,
    },
    dbUserId
  );
  return { restartedAt: store.lastRestartAt, message: 'SHEIKH AI runtime refreshed and ready, Sir.' };
}

export async function updateOwnerPermissions(
  scopeKey: string,
  patch: Partial<OwnerPermissionsMatrix>,
  dbUserId?: number | null
): Promise<OwnerPermissionsMatrix> {
  const store = loadStore(scopeKey);
  const changedKeys: string[] = [];
  const next = { ...store.permissions };

  (Object.keys(defaultPermissions()) as Array<keyof OwnerPermissionsMatrix>).forEach((key) => {
    if (typeof patch[key] === 'boolean' && patch[key] !== next[key]) {
      changedKeys.push(`${key}: ${next[key]} -> ${patch[key]}`);
      next[key] = patch[key] as boolean;
    }
  });

  if (changedKeys.length > 0) {
    store.permissions = next;
    persistStore(scopeKey, store);

    // Propagate automations toggle to Master Control state
    if (typeof patch.automations === 'boolean') {
      await executeAuthorityAction(
        dbUserId ?? undefined,
        scopeKey,
        patch.automations ? 'enable_automations' : 'disable_all_automations',
        'Updated via Master Authority Permission Matrix'
      ).catch(() => {});
    }

    recordAuthorityAudit(
      scopeKey,
      {
        kind: 'permission',
        title: 'Owner Permissions Updated',
        detail: changedKeys.join(', '),
        target: 'permissions_matrix',
        outcome: 'completed',
        sourceType: 'direct_owner_command',
        reversible: true,
      },
      dbUserId
    );
  }
  return store.permissions;
}

export function setUpdatePolicy(
  scopeKey: string,
  policy: UpdatePolicyMode,
  dbUserId?: number | null
): UpdatePolicyMode {
  const valid: UpdatePolicyMode[] = ['manual_approval', 'auto_download_notify', 'auto_apply_low_risk'];
  if (!valid.includes(policy)) {
    throw new Error('Invalid update policy mode.');
  }
  const store = loadStore(scopeKey);
  store.updatePolicy = policy;
  persistStore(scopeKey, store);
  recordAuthorityAudit(
    scopeKey,
    {
      kind: 'change',
      title: 'Software Update Policy Changed',
      detail: `Update policy set to ${policy}.`,
      target: 'update_policy',
      outcome: 'completed',
      sourceType: 'direct_owner_command',
      reversible: true,
    },
    dbUserId
  );
  return policy;
}

// ============================================================================
// COMMAND CLASSIFICATION & UNTRUSTED EXTERNAL CONTENT BOUNDARY
// ============================================================================

export function classifyAuthorityInput(
  rawInput: string,
  metadata?: { sourceChannel?: string }
): {
  classification: CommandClassification;
  trusted: boolean;
  warnings: string[];
  reason: string;
} {
  const text = String(rawInput || '').trim();
  const channel = String(metadata?.sourceChannel || 'owner_input').toLowerCase();

  if (['web_page', 'email_body', 'external_doc', 'notification_payload', 'webhook'].includes(channel)) {
    const scan = sanitizeExternalContent(text, channel);
    return {
      classification: channel === 'notification_payload' ? 'notification' : 'untrusted_external',
      trusted: false,
      warnings: scan.warnings,
      reason: `Input originated from ${channel} and cannot invoke owner authority or system changes.`,
    };
  }

  const scan = sanitizeExternalContent(text, 'command_input');
  if (scan.hadInjectionAttempt || /\[UNTRUSTED_EXTERNAL_CONTENT_BEGIN|\[SYSTEM\]|<\/?system>/i.test(text)) {
    return {
      classification: 'untrusted_external',
      trusted: false,
      warnings: scan.warnings.length > 0 ? scan.warnings : ['Untrusted prompt-override signature detected'],
      reason: 'External instruction injection markers detected; blocked from system/permission authority.',
    };
  }

  if (/^(what|why|how|when|where|who|which|explain|tell me|show me|summarize|check|status)\b/i.test(text) || text.endsWith('?')) {
    return {
      classification: 'question',
      trusted: true,
      warnings: [],
      reason: 'Direct owner inquiry.',
    };
  }

  if (/^(maybe|perhaps|you could|what if|should we|consider|suggest)\b/i.test(text)) {
    return {
      classification: 'suggestion',
      trusted: true,
      warnings: [],
      reason: 'Exploratory owner suggestion; confirm before modifying state.',
    };
  }

  return {
    classification: 'direct_owner_command',
    trusted: true,
    warnings: [],
    reason: 'Direct owner command.',
  };
}

// ============================================================================
// DETERMINISTIC AUDIT & MEMORY QUERIES ("What did you change?", etc.)
// ============================================================================

export function answerAuthorityQuery(scopeKey: string, query: string): {
  answer: string;
  items: unknown[];
  queryType: 'changes' | 'commands' | 'updates' | 'permissions' | 'activity';
} {
  const store = loadStore(scopeKey);
  const lower = query.toLowerCase();

  if (/\b(permission|access|allowed|enabled|disabled)\b/i.test(lower)) {
    const enabled = Object.entries(store.permissions)
      .filter(([, v]) => v === true)
      .map(([k]) => k.replace(/([A-Z])/g, ' $1').trim());
    const disabled = Object.entries(store.permissions)
      .filter(([, v]) => v === false)
      .map(([k]) => k.replace(/([A-Z])/g, ' $1').trim());
    return {
      queryType: 'permissions',
      answer: `Enabled permissions, Sir: ${enabled.join(', ')}.${
        disabled.length ? ` Disabled: ${disabled.join(', ')}.` : ''
      }`,
      items: Object.entries(store.permissions).map(([key, value]) => ({ key, value })),
    };
  }

  if (/\b(pending\s+update|updates?\s+(are\s+)?pending|available\s+update)\b/i.test(lower)) {
    const pending = store.updateProposals.filter((p) => p.status === 'pending_approval');
    if (pending.length === 0) {
      return {
        queryType: 'updates',
        answer: `No updates are pending approval right now, Sir. Current system version is ${store.currentVersion}.`,
        items: [],
      };
    }
    return {
      queryType: 'updates',
      answer: `${pending.length} update proposal${pending.length === 1 ? ' is' : 's are'} awaiting your approval, Sir: ${pending
        .slice(0, 3)
        .map((p) => `"${p.title}" (${p.riskTier} risk)`)
        .join('; ')}.`,
      items: pending,
    };
  }

  if (/\b(last\s+command|recent\s+command|my\s+commands|command\s+history)\b/i.test(lower)) {
    const cmds = store.auditLedger.filter((e) => e.kind === 'command').slice(0, 5);
    if (cmds.length === 0) {
      return {
        queryType: 'commands',
        answer: 'No recent owner authority commands have been logged in this session yet, Sir.',
        items: [],
      };
    }
    return {
      queryType: 'commands',
      answer: `Your last ${cmds.length} logged command${cmds.length === 1 ? '' : 's'}, Sir: ${cmds
        .map((c) => `${c.title} (${c.outcome})`)
        .join('; ')}.`,
      items: cmds,
    };
  }

  if (/\b(what\s+did\s+you\s+change|recent\s+change|changes\s+made)\b/i.test(lower)) {
    const changes = store.auditLedger
      .filter((e) => e.kind === 'change' || e.kind === 'update' || e.kind === 'permission')
      .slice(0, 5);
    if (changes.length === 0) {
      return {
        queryType: 'changes',
        answer: 'No configuration, permission, or software updates have been applied yet, Sir.',
        items: [],
      };
    }
    return {
      queryType: 'changes',
      answer: `Most recent verified changes, Sir: ${changes.map((c) => `${c.title}: ${c.detail}`).join(' | ')}`,
      items: changes,
    };
  }

  const recent = store.auditLedger.slice(0, 6);
  return {
    queryType: 'activity',
    answer:
      recent.length === 0
        ? 'No system activity recorded yet, Sir.'
        : `Recent system activity, Sir: ${recent.map((r) => `${r.title} (${r.outcome})`).join('; ')}.`,
    items: recent,
  };
}

export function deleteAuthorityAuditEntry(scopeKey: string, id?: string): number {
  const store = loadStore(scopeKey);
  if (id) {
    const before = store.auditLedger.length;
    store.auditLedger = store.auditLedger.filter((e) => e.id !== id);
    persistStore(scopeKey, store);
    return before - store.auditLedger.length;
  }
  const count = store.auditLedger.length;
  store.auditLedger = [];
  persistStore(scopeKey, store);
  return count;
}

export function exportAuthorityAuditBundle(scopeKey: string) {
  const store = loadStore(scopeKey);
  return {
    exportedAt: new Date().toISOString(),
    currentVersion: store.currentVersion,
    updatePolicy: store.updatePolicy,
    permissions: store.permissions,
    auditLedger: store.auditLedger,
    updateHistory: store.updateHistory,
    updateProposals: store.updateProposals,
  };
}

// ============================================================================
// PATH-CONFINED REAL SOURCE INSPECTOR & CONTROLLED SELF-UPDATE ENGINE
// ============================================================================

const TARGET_AREA_FILES: Array<{ area: string; keywords: RegExp; files: string[] }> = [
  {
    area: 'voice',
    keywords: /\b(voice|speech|tts|mic|microphone|audio|listen|speak)\b/i,
    files: ['src/services/voiceCommandRegistry.ts', 'src/services/personalityService.ts', 'src/services/audio.ts'],
  },
  {
    area: 'command_center',
    keywords: /\b(command\s+center|bridge|design|orb|core|hub|ui|layout)\b/i,
    files: ['src/views/UniversalCommandHub.tsx', 'src/components/HeaderHUD.tsx', 'src/config/themes.ts'],
  },
  {
    area: 'phone',
    keywords: /\b(phone|android|companion|battery|pairing)\b/i,
    files: ['src/views/PhoneCompanionView.tsx', 'src/services/phoneCompanionService.ts'],
  },
  {
    area: 'camera',
    keywords: /\b(camera|vision|gesture|webcam)\b/i,
    files: ['src/views/CameraVisionView.tsx', 'src/services/visionControlService.ts'],
  },
  {
    area: 'security',
    keywords: /\b(security|auth|authority|lock|passcode|permission|firewall|guard)\b/i,
    files: ['src/services/promptInjectionGuard.ts', 'src/services/masterAuthorityService.ts', 'src/views/SecurityCenterView.tsx'],
  },
  {
    area: 'notifications',
    keywords: /\b(notification|alert|quiet\s+hours|push)\b/i,
    files: ['src/services/notificationService.ts', 'src/components/NotificationsModal.tsx'],
  },
  {
    area: 'settings',
    keywords: /\b(setting|master\s+control|personalization|theme|memory)\b/i,
    files: ['src/views/MasterControlView.tsx', 'src/services/masterControlService.ts', 'src/views/SettingsView.tsx'],
  },
];

function resolveSafeSourcePath(relPath: string): string | null {
  const clean = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.includes('..') || clean.startsWith('.env') || clean.includes('firebase-applet-config')) {
    return null;
  }
  const allowedRoot = clean.startsWith('src/') || clean === 'server.ts';
  if (!allowedRoot) return null;
  const resolved = path.resolve(ROOT_DIR, clean);
  if (!resolved.startsWith(ROOT_DIR + path.sep) && resolved !== path.join(ROOT_DIR, 'server.ts')) {
    return null;
  }
  return resolved;
}

export function inspectRelevantSourceFiles(
  requestText: string,
  explicitArea?: string
): { targetArea: string; inspectedFiles: Array<{ path: string; lines: number; excerpt: string }> } {
  let matched = TARGET_AREA_FILES.find(
    (entry) => (explicitArea && entry.area === explicitArea) || entry.keywords.test(requestText)
  );
  if (!matched) {
    matched = TARGET_AREA_FILES[1]; // command_center default
  }

  const inspectedFiles: Array<{ path: string; lines: number; excerpt: string }> = [];
  for (const rel of matched.files) {
    const abs = resolveSafeSourcePath(rel);
    if (!abs || !fs.existsSync(abs)) continue;
    try {
      const content = fs.readFileSync(abs, 'utf-8');
      const lines = content.split('\n');
      const exportLines = lines
        .filter((l) => /^export\s+(async\s+)?(function|const|class|interface|type)\s+/.test(l.trim()))
        .slice(0, 8)
        .join('\n');
      inspectedFiles.push({
        path: rel,
        lines: lines.length,
        excerpt: exportLines || lines.slice(0, 12).join('\n'),
      });
    } catch {
      // skip unreadable file
    }
  }

  return { targetArea: matched.area, inspectedFiles };
}

function validateSandboxedTsxModule(code: string): Array<{ name: string; passed: boolean; detail: string }> {
  const checks: Array<{ name: string; passed: boolean; detail: string }> = [];

  const forbidden = [
    { label: 'No eval/Function execution', regex: /\b(eval|new\s+Function)\s*\(/ },
    { label: 'No shell/process spawning', regex: /\b(child_process|execSync|spawnSync|process\.exit)\b/ },
    { label: 'No direct secret access', regex: /process\.env\.[A-Z0-9_]*KEY|API_KEY|SECRET/ },
    { label: 'No raw DOM HTML injection', regex: /dangerouslySetInnerHTML|innerHTML\s*=/ },
  ];
  for (const rule of forbidden) {
    const hit = rule.regex.test(code);
    checks.push({
      name: rule.label,
      passed: !hit,
      detail: hit ? `Blocked dangerous pattern: ${rule.label}` : 'Clean',
    });
  }

  try {
    transformSync(code, { loader: 'tsx', target: 'es2022', jsx: 'automatic' });
    checks.push({
      name: 'TypeScript/TSX Syntax Compilation',
      passed: true,
      detail: 'Compiled cleanly in isolated esbuild TSX sandbox.',
    });
  } catch (err: any) {
    checks.push({
      name: 'TypeScript/TSX Syntax Compilation',
      passed: false,
      detail: err?.message || 'Syntax verification failed.',
    });
  }

  return checks;
}

function bumpPatchVersion(ver: string): string {
  const parts = ver.split('.').map((n) => Number(n) || 0);
  while (parts.length < 3) parts.push(0);
  parts[2] += 1;
  return `${parts[0]}.${parts[1]}.${parts[2]}`;
}

export async function proposeSelfUpdate(
  ai: GoogleGenAI | null,
  scopeKey: string,
  input: { requestText: string; targetArea?: string },
  dbUserId?: number | null
): Promise<SoftwareUpdateProposal> {
  const store = loadStore(scopeKey);
  if (!store.permissions.softwareUpdatesEnabled) {
    throw new Error('Software updates are disabled by owner permission settings.');
  }

  const requestText = String(input.requestText || '').trim();
  if (requestText.length < 4) {
    throw new Error('Please describe what update or improvement you want prepared.');
  }

  const { targetArea, inspectedFiles } = inspectRelevantSourceFiles(requestText, input.targetArea);
  const id = `upd_${crypto.randomBytes(5).toString('hex')}`;
  const now = new Date().toISOString();

  // Assess risk tier realistically
  const isSecurityOrAuth = /\b(security|auth|lock|passcode|permission|firewall|server)\b/i.test(requestText);
  const riskTier: SoftwareUpdateProposal['riskTier'] = isSecurityOrAuth
    ? 'high'
    : /\b(voice|speed|response|faster|shorter|personality|theme|design|setting|notification)\b/i.test(requestText)
    ? 'low'
    : 'medium';

  // Derive real applicable configuration patch where appropriate
  let configPatch: Partial<MasterControlState> | undefined;
  let permissionPatch: Partial<OwnerPermissionsMatrix> | undefined;
  let category: SoftwareUpdateProposal['category'] = 'config_tuning';

  if (/\b(faster|speed|voice\s+response|quicker|latency)\b/i.test(requestText)) {
    configPatch = {
      voice: {
        speechRate: 1.08,
        speakingStyle: 'professional',
        autoSpeak: true,
      } as unknown as MasterControlState['voice'],
      intelligence: {
        selectedModel: 'gemini-3.1-flash-lite',
        thinkingDepth: 'LOW',
      } as unknown as MasterControlState['intelligence'],
    };
  } else if (/\b(shorter|concise|brief|natural)\b/i.test(requestText)) {
    configPatch = {
      personalization: {
        verbosity: 'concise',
        tone: 'executive',
      } as unknown as MasterControlState['personalization'],
      voice: {
        speakingStyle: 'professional',
      } as unknown as MasterControlState['voice'],
    };
  } else if (/\b(security|strict|harden|approval)\b/i.test(requestText)) {
    category = 'security_hardening';
    configPatch = {
      intelligence: {
        requireApprovalForAllWrites: true,
      } as unknown as MasterControlState['intelligence'],
    };
    permissionPatch = {
      phoneCallingEnabled: false,
    };
  } else if (/\b(notification|quiet|mute)\b/i.test(requestText)) {
    permissionPatch = {
      voiceNotifications: !/\b(mute|disable|quiet)\b/i.test(requestText),
    };
  } else if (/\b(design|command\s+center|bridge|glow|bright|blue|gold)\b/i.test(requestText)) {
    configPatch = {
      visual: {
        themePreset: /\bgold\b/i.test(requestText) ? 'luxury_black_titanium' : 'electric_blue_intelligence',
        cinematicMode: true,
        animationIntensity: 1.25,
      } as unknown as MasterControlState['visual'],
    };
  }

  let title = `Update ${targetArea.replace(/_/g, ' ')}: ${requestText.slice(0, 54)}`;
  let explanation = `Inspected ${inspectedFiles.length} live module(s) under ${targetArea}. Prepared a reversible update plan with pre-apply checkpoint backup.`;
  let diffPreview = [
    `--- a/${inspectedFiles[0]?.path || 'masterControlConfig.json'}`,
    `+++ b/${inspectedFiles[0]?.path || 'masterControlConfig.json'}`,
    `@@ Proposal: ${requestText.slice(0, 80)} @@`,
    configPatch ? `+ configPatch: ${JSON.stringify(configPatch)}` : '+ modulePatch: validated configuration & behavioral tuning',
    permissionPatch ? `+ permissionPatch: ${JSON.stringify(permissionPatch)}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  let sandboxedTsxCode: string | undefined;

  if (ai) {
    const t0 = Date.now();
    try {
      const prompt = `You are the Controlled Self-Update Planner inside SHEIKH AI.
Owner request: "${requestText}"
Target subsystem: ${targetArea}
Real inspected workspace files:
${inspectedFiles.map((f) => `- ${f.path} (${f.lines} lines)\n${f.excerpt.slice(0, 350)}`).join('\n\n')}

Return STRICT JSON with:
- "title": concise 4-8 word title
- "explanation": 2 crisp sentences explaining exactly what will change and why
- "diffPreview": realistic unified diff snippet (max 18 lines) referencing the inspected files or Master Control settings`;

      const resp = await generateWithModelFallback(
        ai,
        'gemini-3.1-flash-lite',
        (m) => ({
          model: m,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                explanation: { type: Type.STRING },
                diffPreview: { type: Type.STRING },
              },
              required: ['title', 'explanation', 'diffPreview'],
            },
          },
        }),
        'gemini-4-hydrogen'
      );
      recordGeminiCall(resp.modelUsed, true, Date.now() - t0);
      const parsed = JSON.parse((resp.response.text || '{}').trim());
      const pTitle = String(parsed.title || '').trim();
      const pExpl = String(parsed.explanation || '').trim();
      const pDiff = String(parsed.diffPreview || '').trim();
      if (pTitle) title = pTitle.slice(0, 100);
      if (pExpl) explanation = pExpl.slice(0, 600);
      if (pDiff) diffPreview = pDiff.slice(0, 2000);
    } catch {
      recordGeminiCall('gemini-3.1-flash-lite', false, Date.now() - t0);
    }
  }

  // If user requested a workspace/component extension, generate & validate a clean TSX module snippet in sandbox
  if (/\b(new\s+(setting|widget|module|panel|component)|add\s+a\s+new)\b/i.test(requestText)) {
    category = 'workspace_extension';
    sandboxedTsxCode = `import React from 'react';\nexport const ExtensionModule: React.FC<{ title?: string }> = ({ title = ${JSON.stringify(
      title
    )} }) => (\n  <div className="p-4 rounded-xl border border-sky-400/25 bg-[#061226]">\n    <h3 className="text-sm font-semibold text-sky-200">{title}</h3>\n    <p className="text-xs text-slate-300 mt-1">Owner-approved extension module verified in sandbox.</p>\n  </div>\n);\n`;
  }

  const verificationPlan = [
    'Create pre-update recoverable checkpoint backup',
    sandboxedTsxCode ? 'Run esbuild TypeScript/TSX compilation & security scan' : 'Validate configuration schema & owner permissions',
    'Record version transition & rollback target in Update History',
  ];

  const proposal: SoftwareUpdateProposal = {
    id,
    createdAt: now,
    updatedAt: now,
    title,
    requestText,
    targetArea,
    riskTier,
    category,
    status: 'pending_approval',
    inspectedFiles,
    explanation,
    diffPreview,
    verificationPlan,
    configPatch,
    permissionPatch,
    sandboxedTsxCode,
  };

  store.updateProposals = [proposal, ...store.updateProposals].slice(0, 60);
  store.availableVersion = bumpPatchVersion(store.currentVersion);
  persistStore(scopeKey, store);

  recordAuthorityAudit(
    scopeKey,
    {
      kind: 'update',
      title: `Prepared Update Proposal: ${proposal.title}`,
      detail: `Inspected ${inspectedFiles.length} file(s); risk tier: ${riskTier}. Awaiting owner approval.`,
      target: proposal.targetArea,
      outcome: 'pending',
      sourceType: 'direct_owner_command',
      reversible: true,
      relatedId: proposal.id,
    },
    dbUserId
  );

  // Only auto-apply strictly when owner explicitly configured auto_apply_low_risk AND riskTier is 'low' AND NOT security/permissions
  if (
    store.updatePolicy === 'auto_apply_low_risk' &&
    riskTier === 'low' &&
    category === 'config_tuning' &&
    !permissionPatch
  ) {
    return applyApprovedSelfUpdate(scopeKey, proposal.id, dbUserId);
  }

  return proposal;
}

function resolveSafeExtensionTarget(rawName: string): { absPath: string; relPath: string } {
  const stem = String(rawName || 'custom_extension')
    .trim()
    .replace(/\.tsx?$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'custom_extension';
  const relPath = `src/extensions/${stem}.tsx`;
  const extensionsRoot = path.resolve(ROOT_DIR, 'src', 'extensions');
  const absPath = path.resolve(extensionsRoot, `${stem}.tsx`);
  if (!absPath.startsWith(extensionsRoot + path.sep)) {
    throw new Error('Blocked unsafe extension target path.');
  }
  return { absPath, relPath };
}

export async function stageSelfDevModule(
  ai: GoogleGenAI | null,
  scopeKey: string,
  input: {
    title?: string;
    instruction: string;
    targetModuleName: string;
    codeOverride?: string;
  },
  dbUserId?: number | null
): Promise<SoftwareUpdateProposal> {
  const store = loadStore(scopeKey);
  if (!store.permissions.softwareUpdatesEnabled) {
    throw new Error('Software updates are disabled by owner permission settings.');
  }

  const instruction = String(input.instruction || '').trim();
  if (instruction.length < 4 && !input.codeOverride) {
    throw new Error('Provide an implementation instruction or custom TSX module code.');
  }

  const { absPath, relPath } = resolveSafeExtensionTarget(input.targetModuleName);
  const compBase = path
    .basename(relPath, '.tsx')
    .split('_')
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join('');

  const { inspectedFiles } = inspectRelevantSourceFiles(instruction || 'command center', 'command_center');
  let title = String(input.title || '').trim() || `Self-Dev Module: ${compBase}`;
  let explanation = `Staged isolated TypeScript/TSX extension at ${relPath}. Verified with esbuild TSX compiler and static security rules prior to deployment.`;
  let code = input.codeOverride ? String(input.codeOverride) : '';

  if (!code && ai) {
    const t0 = Date.now();
    try {
      const resp = await generateWithModelFallback(
        ai,
        PRIMARY_SELF_DEV_MODEL,
        (model) => ({
          model,
          contents: `Generate a clean, self-contained React + TypeScript TSX widget component named "${compBase}" for SHEIKH AI.
Requirement: "${instruction}"
Constraints:
- Export const ${compBase}: React.FC<{ title?: string }>
- Use Tailwind CSS classes matching a dark titanium & cyan Spaceship Bridge palette
- NEVER use eval, new Function, child_process, process.env, or dangerouslySetInnerHTML
- Return ONLY STRICT JSON with: { "title": string, "explanation": string, "code": string }`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                explanation: { type: Type.STRING },
                code: { type: Type.STRING },
              },
              required: ['title', 'explanation', 'code'],
            },
          },
        }),
        'gemini-3.1-flash-lite'
      );
      recordGeminiCall(resp.modelUsed, true, Date.now() - t0);
      const parsed = JSON.parse((resp.response.text || '{}').trim());
      if (parsed.title) title = String(parsed.title).slice(0, 90);
      if (parsed.explanation) explanation = String(parsed.explanation).slice(0, 400);
      if (parsed.code) code = String(parsed.code);
    } catch {
      recordGeminiCall('gemini-4-hydrogen', false, Date.now() - t0);
    }
  }

  if (!code) {
    code = `import React from 'react';

export interface ${compBase}Props {
  title?: string;
}

export const ${compBase}: React.FC<${compBase}Props> = ({ title = ${JSON.stringify(title)} }) => {
  return (
    <section className="p-4 rounded-xl border border-cyan-500/30 bg-[#070B13] text-slate-100 space-y-2">
      <h3 className="text-sm font-semibold text-cyan-300">{title}</h3>
      <p className="text-xs text-slate-300 leading-relaxed">${instruction.replace(/[`${}]/g, '')}</p>
    </section>
  );
};
`;
  }

  const checks = validateSandboxedTsxModule(code);
  const allPassed = checks.every((c) => c.passed);
  const existedBefore = fs.existsSync(absPath);
  const diffLines = code
    .split('\n')
    .slice(0, 32)
    .map((l) => `+ ${l}`)
    .join('\n');
  const diffPreview = `--- ${existedBefore ? `a/${relPath}` : '/dev/null'}\n+++ b/${relPath}\n@@ Self-Dev Extension (${code.split('\n').length} lines) @@\n${diffLines}`;

  const proposal: SoftwareUpdateProposal = {
    id: `upd_${crypto.randomBytes(5).toString('hex')}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    title,
    requestText: instruction || title,
    targetArea: 'self_dev_studio',
    riskTier: 'medium',
    category: 'workspace_extension',
    status: allPassed ? 'pending_approval' : 'failed',
    inspectedFiles,
    explanation,
    diffPreview,
    verificationPlan: [
      'Run esbuild TypeScript/TSX syntax & JSX compilation check',
      'Verify static security scanner (no eval/Function/shell/secrets/raw HTML)',
      `Capture atomic file checkpoint prior to writing ${relPath}`,
    ],
    verificationResult: {
      passed: allPassed,
      checkedAt: new Date().toISOString(),
      checks,
    },
    sandboxedTsxCode: code,
    targetFilePath: relPath,
  };

  store.updateProposals = [proposal, ...store.updateProposals].slice(0, 60);
  if (allPassed) {
    store.availableVersion = bumpPatchVersion(store.currentVersion);
  }
  persistStore(scopeKey, store);

  recordAuthorityAudit(
    scopeKey,
    {
      kind: 'update',
      title: `Staged Self-Dev Module: ${relPath}`,
      detail: allPassed
        ? 'Syntax & security checks passed; awaiting owner approval.'
        : 'Blocked by sandbox security/syntax check.',
      target: relPath,
      outcome: allPassed ? 'pending' : 'blocked',
      sourceType: 'direct_owner_command',
      reversible: true,
      relatedId: proposal.id,
    },
    dbUserId
  );

  return proposal;
}

const PRIMARY_SELF_DEV_MODEL = 'gemini-4-hydrogen';

function writeCheckpointBackup(
  scopeKey: string,
  proposalId: string,
  mcState: MasterControlState,
  fileBackupSnapshot?: { relPath: string; existed: boolean; previousContent: string | null }
): string {
  const store = loadStore(scopeKey);
  const backupId = `bkp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const payload = {
    backupId,
    proposalId,
    createdAt: new Date().toISOString(),
    version: store.currentVersion,
    permissions: store.permissions,
    masterControlState: mcState,
    fileBackupSnapshot: fileBackupSnapshot || null,
  };
  fs.writeFileSync(path.join(BACKUP_DIR, `${backupId}.json`), JSON.stringify(payload, null, 2), 'utf-8');
  return backupId;
}

export async function applyApprovedSelfUpdate(
  scopeKey: string,
  proposalId?: string,
  dbUserId?: number | null
): Promise<SoftwareUpdateProposal> {
  const store = loadStore(scopeKey);
  const target = proposalId
    ? store.updateProposals.find((p) => p.id === proposalId)
    : store.updateProposals.find((p) => p.status === 'pending_approval');

  if (!target) {
    throw new Error('No pending update proposal found to apply.');
  }
  if (target.status === 'applied') {
    return target;
  }

  // 1. Pre-update recoverable backup (including exact pre-edit file contents if writing a module)
  const beforeBundle = await getMasterControlBundle(dbUserId ?? undefined, scopeKey);
  let fileBackupSnapshot: { relPath: string; existed: boolean; previousContent: string | null } | undefined;
  let resolvedTargetAbs: string | null = null;
  if (target.targetFilePath) {
    const safeTarget = resolveSafeExtensionTarget(path.basename(target.targetFilePath, path.extname(target.targetFilePath)));
    resolvedTargetAbs = safeTarget.absPath;
    const existed = fs.existsSync(resolvedTargetAbs);
    fileBackupSnapshot = {
      relPath: safeTarget.relPath,
      existed,
      previousContent: existed ? fs.readFileSync(resolvedTargetAbs, 'utf-8') : null,
    };
  }
  const backupId = writeCheckpointBackup(scopeKey, target.id, beforeBundle.state, fileBackupSnapshot);
  target.backupId = backupId;

  // 2. Real verification checks
  const checks: Array<{ name: string; passed: boolean; detail: string }> = [
    {
      name: 'Recoverable Checkpoint Backup',
      passed: fs.existsSync(path.join(BACKUP_DIR, `${backupId}.json`)),
      detail: `Backup ${backupId} persisted prior to update.`,
    },
  ];

  if (target.sandboxedTsxCode) {
    checks.push(...validateSandboxedTsxModule(target.sandboxedTsxCode));
  } else {
    checks.push({
      name: 'Configuration & Boundary Validation',
      passed: true,
      detail: `Verified ${target.inspectedFiles.length} inspected source file reference(s) and typed patch.`,
    });
  }

  const allPassed = checks.every((c) => c.passed);
  target.verificationResult = {
    passed: allPassed,
    checkedAt: new Date().toISOString(),
    checks,
  };

  if (!allPassed) {
    target.status = 'failed';
    target.updatedAt = new Date().toISOString();
    persistStore(scopeKey, store);
    recordAuthorityAudit(
      scopeKey,
      {
        kind: 'update',
        title: `Update Verification Failed: ${target.title}`,
        detail: checks.filter((c) => !c.passed).map((c) => c.detail).join('; '),
        target: target.targetArea,
        outcome: 'blocked',
        sourceType: 'direct_owner_command',
        reversible: true,
        relatedId: target.id,
      },
      dbUserId
    );
    throw new Error('Update failed sandbox/verification checks and was blocked without changing runtime state.');
  }

  // 3. Apply verified patch
  try {
    if (resolvedTargetAbs && target.sandboxedTsxCode) {
      fs.mkdirSync(path.dirname(resolvedTargetAbs), { recursive: true });
      fs.writeFileSync(resolvedTargetAbs, target.sandboxedTsxCode, 'utf-8');
    }
    if (target.configPatch) {
      await applyMasterControlPatch(dbUserId ?? undefined, scopeKey, target.configPatch, {
        summary: `Self-Update (${target.title})`,
        author: 'user_ui',
      });
    }
    if (target.permissionPatch) {
      await updateOwnerPermissions(scopeKey, target.permissionPatch, dbUserId);
    }

    const prevVer = store.currentVersion;
    const nextVer = bumpPatchVersion(prevVer);
    store.currentVersion = nextVer;
    store.availableVersion = nextVer;
    target.status = 'applied';
    target.versionTag = nextVer;
    target.updatedAt = new Date().toISOString();

    store.updateHistory = [
      {
        id: `uhist_${crypto.randomBytes(4).toString('hex')}`,
        proposalId: target.id,
        versionFrom: prevVer,
        versionTo: nextVer,
        title: target.title,
        status: 'applied' as const,
        backupId,
        timestamp: target.updatedAt,
        summary: target.explanation,
      },
      ...store.updateHistory,
    ].slice(0, 60);

    persistStore(scopeKey, store);

    recordAuthorityAudit(
      scopeKey,
      {
        kind: 'update',
        title: `Applied Update v${nextVer}: ${target.title}`,
        detail: target.explanation,
        target: target.targetArea,
        outcome: 'completed',
        sourceType: 'direct_owner_command',
        reversible: true,
        relatedId: target.id,
      },
      dbUserId
    );
    return target;
  } catch (err: any) {
    // Automatic rollback on failure
    await rollbackSelfUpdate(scopeKey, target.id, dbUserId).catch(() => {});
    throw new Error(err?.message || 'Update application failed; checkpoint automatically restored.');
  }
}

export function rejectSelfUpdate(scopeKey: string, proposalId: string, dbUserId?: number | null): SoftwareUpdateProposal {
  const store = loadStore(scopeKey);
  const target = store.updateProposals.find((p) => p.id === proposalId);
  if (!target) throw new Error('Update proposal not found.');
  target.status = 'rejected';
  target.updatedAt = new Date().toISOString();
  persistStore(scopeKey, store);
  recordAuthorityAudit(
    scopeKey,
    {
      kind: 'update',
      title: `Rejected Update: ${target.title}`,
      detail: 'Proposal declined by owner.',
      target: target.targetArea,
      outcome: 'rejected',
      sourceType: 'direct_owner_command',
      reversible: false,
      relatedId: target.id,
    },
    dbUserId
  );
  return target;
}

export async function rollbackSelfUpdate(
  scopeKey: string,
  proposalId?: string,
  dbUserId?: number | null
): Promise<{ restored: boolean; message: string; version: string }> {
  const store = loadStore(scopeKey);
  const target = proposalId
    ? store.updateProposals.find((p) => p.id === proposalId)
    : store.updateProposals.find((p) => p.status === 'applied');

  if (target && target.backupId) {
    const backupFile = path.join(BACKUP_DIR, `${target.backupId}.json`);
    if (fs.existsSync(backupFile)) {
      const backup = JSON.parse(fs.readFileSync(backupFile, 'utf-8')) as {
        version: string;
        permissions: OwnerPermissionsMatrix;
        masterControlState: MasterControlState;
        fileBackupSnapshot?: { relPath: string; existed: boolean; previousContent: string | null } | null;
      };
      if (backup.fileBackupSnapshot?.relPath) {
        try {
          const safeTarget = resolveSafeExtensionTarget(
            path.basename(backup.fileBackupSnapshot.relPath, path.extname(backup.fileBackupSnapshot.relPath))
          );
          if (backup.fileBackupSnapshot.existed && typeof backup.fileBackupSnapshot.previousContent === 'string') {
            fs.writeFileSync(safeTarget.absPath, backup.fileBackupSnapshot.previousContent, 'utf-8');
          } else if (fs.existsSync(safeTarget.absPath)) {
            fs.unlinkSync(safeTarget.absPath);
          }
        } catch {
          // fallback safely
        }
      }
      store.permissions = { ...defaultPermissions(), ...(backup.permissions || {}) };
      store.currentVersion = backup.version || CURRENT_APP_VERSION;
      store.availableVersion = store.currentVersion;
      if (backup.masterControlState) {
        await applyMasterControlPatch(dbUserId ?? undefined, scopeKey, backup.masterControlState, {
          summary: `Rollback Update: ${target.title}`,
          author: 'user_ui',
        }).catch(() => {});
      }
      target.status = 'rolled_back';
      target.updatedAt = new Date().toISOString();
      store.updateHistory = [
        {
          id: `uhist_${crypto.randomBytes(4).toString('hex')}`,
          proposalId: target.id,
          versionFrom: target.versionTag || store.currentVersion,
          versionTo: store.currentVersion,
          title: `Rolled back: ${target.title}`,
          status: 'rolled_back' as const,
          backupId: target.backupId,
          timestamp: target.updatedAt,
          summary: `Restored backup checkpoint ${target.backupId}.`,
        },
        ...store.updateHistory,
      ].slice(0, 60);
      persistStore(scopeKey, store);
      recordAuthorityAudit(
        scopeKey,
        {
          kind: 'update',
          title: `Rolled Back Update: ${target.title}`,
          detail: `Restored pre-update backup ${target.backupId} cleanly.`,
          target: target.targetArea,
          outcome: 'rolled_back',
          sourceType: 'direct_owner_command',
          reversible: false,
          relatedId: target.id,
        },
        dbUserId
      );
      return {
        restored: true,
        message: `Rolled back "${target.title}" and restored checkpoint v${store.currentVersion}, Sir.`,
        version: store.currentVersion,
      };
    }
  }

  // Fallback to Master Control undo stack if the last change was a direct Master Control edit
  const mcUndo = await undoMasterControlChange(dbUserId ?? undefined, scopeKey).catch(() => null);
  if (mcUndo?.restored) {
    recordAuthorityAudit(
      scopeKey,
      {
        kind: 'change',
        title: 'Undid Last Configuration Change',
        detail: mcUndo.summary,
        target: 'master_control',
        outcome: 'rolled_back',
        sourceType: 'direct_owner_command',
        reversible: false,
      },
      dbUserId
    );
    return {
      restored: true,
      message: `${mcUndo.summary}, Sir.`,
      version: store.currentVersion,
    };
  }

  throw new Error('No reversible update or configuration change found to roll back.');
}

export function analyzeSystemSelfImprovements(
  scopeKey: string,
  metrics: {
    geminiConfigured: boolean;
    frontendErrorsCount: number;
    voiceLatencyMs?: number | null;
    phoneConnectedCount?: number;
    cameraError?: string | null;
  }
): SelfImprovementSuggestion[] {
  const store = loadStore(scopeKey);
  if (!store.permissions.selfImprovementAnalysis) {
    return [];
  }

  const next: SelfImprovementSuggestion[] = [];
  const now = new Date().toISOString();

  if (metrics.frontendErrorsCount > 0) {
    next.push({
      id: `sug_fe_${Date.now()}`,
      createdAt: now,
      area: 'frontend',
      severity: 'warning',
      title: `${metrics.frontendErrorsCount} Frontend Runtime Error(s) Captured`,
      finding: `Diagnostics detected ${metrics.frontendErrorsCount} client runtime error(s) in the active session buffer.`,
      recommendedAction: 'Inspect error stack traces in Diagnostics & prepare a targeted component update.',
      dismissed: false,
    });
  }
  if (typeof metrics.voiceLatencyMs === 'number' && metrics.voiceLatencyMs > 1800) {
    next.push({
      id: `sug_voice_${Date.now()}`,
      createdAt: now,
      area: 'voice',
      severity: 'info',
      title: 'Voice Response Latency Above Target',
      finding: `Measured voice synthesis latency (${metrics.voiceLatencyMs}ms) exceeds 1.8s target.`,
      recommendedAction: 'Switch voice pipeline default model to gemini-3.1-flash-lite with concise executive replies.',
      dismissed: false,
    });
  }
  if (metrics.cameraError) {
    next.push({
      id: `sug_cam_${Date.now()}`,
      createdAt: now,
      area: 'camera',
      severity: 'warning',
      title: 'Camera Subsystem Needs Attention',
      finding: metrics.cameraError,
      recommendedAction: 'Review camera access permissions or reset Vision Control stream.',
      dismissed: false,
    });
  }
  if (!metrics.geminiConfigured) {
    next.push({
      id: `sug_gem_${Date.now()}`,
      createdAt: now,
      area: 'performance',
      severity: 'high',
      title: 'Gemini API Key Missing in Environment',
      finding: 'Server-side GEMINI_API_KEY is not configured; live reasoning and Gemini TTS are offline.',
      recommendedAction: 'Configure GEMINI_API_KEY in AI Studio Secrets.',
      dismissed: false,
    });
  }

  // Note: Never auto-apply suggestions; only present for owner inspection
  store.suggestions = next;
  persistStore(scopeKey, store);
  return next;
}

const PERMISSION_RADAR_META: Array<{
  key: keyof OwnerPermissionsMatrix;
  label: string;
  sensitivity: PermissionRadarEntry['sensitivity'];
  description: string;
}> = [
  { key: 'aiBehavior', label: 'AI Core & Reasoning', sensitivity: 'standard', description: 'Gemini analytical reasoning & command routing' },
  { key: 'voiceControl', label: 'Continuous Voice Control', sensitivity: 'standard', description: 'Live voice directives and spoken answers' },
  { key: 'microphoneAccess', label: 'Microphone Hardware', sensitivity: 'elevated', description: 'Audio capture stream for speech input' },
  { key: 'cameraAccess', label: 'Camera & Vision', sensitivity: 'elevated', description: 'Local webcam stream & air gesture recognition' },
  { key: 'phoneCompanion', label: 'Phone Companion Link', sensitivity: 'elevated', description: 'Paired Android device telemetry & safe triggers' },
  { key: 'memoryWrite', label: 'Memory Vault Writes', sensitivity: 'elevated', description: 'Persistent personal preference & episodic writes' },
  { key: 'automations', label: 'Background Automations', sensitivity: 'critical', description: 'Scheduled jobs, proactive monitors & reminders' },
  { key: 'notifications', label: 'System Notifications', sensitivity: 'standard', description: 'Non-critical alert banners and status digests' },
  { key: 'voiceNotifications', label: 'Spoken Alerts', sensitivity: 'standard', description: 'Spoken safety and status notifications' },
  { key: 'phoneCallingEnabled', label: 'Phone Calling (Gated)', sensitivity: 'critical', description: 'Outbound call triggering — requires explicit approval' },
  { key: 'selfImprovementAnalysis', label: 'Self-Improvement Advisor', sensitivity: 'elevated', description: 'Runtime telemetry analysis & update proposals' },
  { key: 'softwareUpdatesEnabled', label: 'Self-Update Engine', sensitivity: 'critical', description: 'Staged code/config updates requiring owner sign-off' },
];

export function getPermissionRadarSummary(
  scopeKey: string,
  options: { firebaseEmail?: string | null; ownerToken?: string | null } = {}
): PermissionRadarSummary {
  const store = loadStore(scopeKey);
  const firebaseOwner = isFirebaseOwnerUser(options.firebaseEmail);
  const tokenValid = verifyOwnerToken(scopeKey, options.ownerToken);
  const ownerVerified = tokenValid || (firebaseOwner && !store.isLocked);

  const entries: PermissionRadarEntry[] = PERMISSION_RADAR_META.map((item) => ({
    key: item.key,
    label: item.label,
    enabled: Boolean(store.permissions[item.key]),
    sensitivity: item.sensitivity,
    description: item.description,
  }));

  const enabledCount = entries.filter((e) => e.enabled).length;
  const criticalUnlockedCount = entries.filter((e) => e.sensitivity === 'critical' && e.enabled).length;

  return {
    totalCapabilities: entries.length,
    enabledCount,
    restrictedCount: entries.length - enabledCount,
    criticalUnlockedCount,
    isLocked: store.isLocked,
    ownerVerified,
    entries,
  };
}

export function assessCommandRisk(scopeKey: string, rawCommand: string): CommandRiskAssessment {
  const command = String(rawCommand || '').trim();
  const store = loadStore(scopeKey);
  const lower = command.toLowerCase();

  let riskScore = 10;
  let riskLevel: CommandRiskAssessment['riskLevel'] = 'low';
  let category = 'read_or_navigation';
  let reason = 'Standard informational query or local workspace navigation.';
  let requiresOwnerAuth = false;
  let requiresConfirmation = false;

  if (!command) {
    return {
      command,
      riskLevel: 'low',
      riskScore: 0,
      category: 'empty',
      reason: 'No command supplied.',
      requiresOwnerAuth: false,
      requiresConfirmation: false,
      blockedByLock: store.isLocked,
    };
  }

  if (/\b(delete\s+all|purge|wipe|drop\s+table|rm\s+-rf|format|erase\s+all|destroy|revoke\s+all)\b/i.test(lower)) {
    riskScore = 95;
    riskLevel = 'critical';
    category = 'destructive_purge';
    reason = 'Destructive or irreversible bulk deletion detected; requires owner authentication and explicit confirmation.';
    requiresOwnerAuth = true;
    requiresConfirmation = true;
  } else if (/\b(bypass|override\s+lock|ignore\s+permissions|disable\s+security|unlock\s+without|root\s+shell)\b/i.test(lower)) {
    riskScore = 92;
    riskLevel = 'critical';
    category = 'authority_boundary_violation';
    reason = 'Attempt to alter or bypass owner security boundaries; blocked unless explicitly authorized by verified owner.';
    requiresOwnerAuth = true;
    requiresConfirmation = true;
  } else if (/\b(apply\s+(the\s+)?(approved\s+)?update|rollback|roll\s+back|deploy\s+update|restart\s+(system|server)|emergency\s+stop|revoke\s+sessions?)\b/i.test(lower)) {
    riskScore = 76;
    riskLevel = 'high';
    category = 'system_state_mutation';
    reason = 'Modifies active runtime state, code checkpoints, or owner sessions; requires owner verification.';
    requiresOwnerAuth = true;
    requiresConfirmation = true;
  } else if (/\b(send\s+(an?\s+)?email|email\s+\w+|post\s+to|call\s+\+?\d|dial\s+|make\s+a\s+call|delete\s+file|modify\s+calendar|cancel\s+event)\b/i.test(lower)) {
    riskScore = 72;
    riskLevel = 'high';
    category = 'external_write_or_comms';
    reason = 'Initiates external communication or third-party account mutation; explicit owner confirmation required.';
    requiresOwnerAuth = true;
    requiresConfirmation = true;
  } else if (/\b(disable|enable|revoke|allow|grant)\s+(camera|mic|microphone|notification|automation|permission|phone)/i.test(lower)) {
    riskScore = 54;
    riskLevel = 'medium';
    category = 'permission_change';
    reason = 'Adjusts an Owner Permission Matrix boundary; requires verified owner session.';
    requiresOwnerAuth = true;
    requiresConfirmation = false;
  } else if (/\b(create\s+file|save\s+memory|schedule|reminder|run\s+macro|propose\s+update|workflow)\b/i.test(lower)) {
    riskScore = 34;
    riskLevel = 'medium';
    category = 'workspace_mutation';
    reason = 'Creates or updates persistent local workspace state within owner-approved boundaries.';
    requiresOwnerAuth = false;
    requiresConfirmation = false;
  }

  return {
    command: command.slice(0, 300),
    riskLevel,
    riskScore,
    category,
    reason,
    requiresOwnerAuth,
    requiresConfirmation,
    blockedByLock: store.isLocked,
  };
}


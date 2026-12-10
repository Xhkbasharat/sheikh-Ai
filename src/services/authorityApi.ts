import { getAuthHeaders } from '../lib/authHeaders';
import type { CommandRiskAssessment, PermissionRadarSummary } from '../types/database';

// Owner Master Token stored strictly in JS runtime memory (never localStorage)
let inMemoryOwnerToken: string | null = null;
let inMemorySessionId: string | null = null;

function getClientSessionId(): string {
  if (inMemorySessionId) return inMemorySessionId;
  try {
    const existing = window.sessionStorage.getItem('sheikh_ai_tab_session_id');
    if (existing && existing.length >= 8) {
      inMemorySessionId = existing;
      return existing;
    }
    const fresh = `sid_${Math.random().toString(36).slice(2, 12)}_${Date.now().toString(36)}`;
    window.sessionStorage.setItem('sheikh_ai_tab_session_id', fresh);
    inMemorySessionId = fresh;
    return fresh;
  } catch {
    inMemorySessionId = `sid_${Date.now().toString(36)}`;
    return inMemorySessionId;
  }
}

export function setOwnerTokenMemory(token: string | null) {
  inMemoryOwnerToken = token ? token.trim() : null;
}

export function getOwnerTokenMemory(): string | null {
  return inMemoryOwnerToken;
}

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
  phoneCallingEnabled: boolean;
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
  sourceType: string;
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
  backupId?: string | null;
  targetFilePath?: string;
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

export type UpdatePolicyMode = 'manual_approval' | 'auto_download_notify' | 'auto_apply_low_risk';

export interface AuthorityStatusPayload {
  ownerEmail: string | null;
  passcodeConfigured: boolean;
  isFirebaseOwner: boolean;
  isOwnerTokenValid: boolean;
  isOwnerVerified: boolean;
  isLocked: boolean;
  emergencyStopped: boolean;
  lastRestartAt: string | null;
  currentVersion: string;
  availableVersion: string;
  releaseNotes: string[];
  updatePolicy: UpdatePolicyMode;
  permissions: OwnerPermissionsMatrix;
  permissionRadar?: PermissionRadarSummary;
  pendingUpdatesCount: number;
  suggestionsCount: number;
  auditCount: number;
  updateProposals: SoftwareUpdateProposal[];
  updateHistory: UpdateHistoryRecord[];
  suggestions: SelfImprovementSuggestion[];
  auditLedger: AuthorityAuditEntry[];
}

export async function getOwnerRequestHeaders(extra: Record<string, string> = {}, hasFormData = false): Promise<Record<string, string>> {
  const baseHeaders: Record<string, string> = {
    'x-sheikh-session-id': getClientSessionId(),
    ...(!hasFormData ? { 'Content-Type': 'application/json' } : {}),
    ...extra,
  };
  if (inMemoryOwnerToken) {
    baseHeaders['x-owner-token'] = inMemoryOwnerToken;
  }
  return getAuthHeaders(baseHeaders);
}

export async function ownerFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  const headers = await getOwnerRequestHeaders((init.headers as Record<string, string> | undefined) || {}, isFormData);
  const res = await fetch(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Master Authority request failed (HTTP ${res.status}).`);
  }
  return data as T;
}

async function authorityFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  return ownerFetch<T>(url, init);
}

function emitAuthorityUpdate(status: AuthorityStatusPayload) {
  try {
    window.dispatchEvent(new CustomEvent('sheikh-authority-updated', { detail: status }));
  } catch {
    // non-fatal
  }
}

export const authorityApi = {
  async getStatus(): Promise<AuthorityStatusPayload> {
    const status = await authorityFetch<AuthorityStatusPayload>('/api/authority/status');
    emitAuthorityUpdate(status);
    return status;
  },

  async setupPasscode(passcode: string, currentPasscode?: string): Promise<{ status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ token: string; expiresAt: string; status: AuthorityStatusPayload }>(
      '/api/authority/setup-passcode',
      {
        method: 'POST',
        body: JSON.stringify({ passcode, currentPasscode }),
      }
    );
    if (res.token) setOwnerTokenMemory(res.token);
    emitAuthorityUpdate(res.status);
    return { status: res.status };
  },

  async unlock(passcode?: string): Promise<{ message: string; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ token: string; expiresAt: string; message: string; status: AuthorityStatusPayload }>(
      '/api/authority/unlock',
      {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      }
    );
    if (res.token) setOwnerTokenMemory(res.token);
    emitAuthorityUpdate(res.status);
    return { message: res.message, status: res.status };
  },

  async lock(): Promise<{ message: string; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ isLocked: boolean; message: string; status: AuthorityStatusPayload }>(
      '/api/authority/lock',
      { method: 'POST' }
    );
    setOwnerTokenMemory(null);
    emitAuthorityUpdate(res.status);
    return { message: res.message, status: res.status };
  },

  async emergencyStop(reason?: string): Promise<{ message: string; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ message: string; status: AuthorityStatusPayload }>(
      '/api/authority/emergency-stop',
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    );
    emitAuthorityUpdate(res.status);
    return res;
  },

  async resumeOperations(): Promise<{ message: string; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ message: string; status: AuthorityStatusPayload }>(
      '/api/authority/resume',
      { method: 'POST' }
    );
    emitAuthorityUpdate(res.status);
    return res;
  },

  async restartRuntime(): Promise<{ message: string; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ message: string; status: AuthorityStatusPayload }>(
      '/api/authority/restart',
      { method: 'POST' }
    );
    emitAuthorityUpdate(res.status);
    return res;
  },

  async revokeOtherSessions(): Promise<{ status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ token: string; status: AuthorityStatusPayload }>(
      '/api/authority/revoke-sessions',
      { method: 'POST' }
    );
    if (res.token) setOwnerTokenMemory(res.token);
    emitAuthorityUpdate(res.status);
    return { status: res.status };
  },

  async updatePermissions(patch: Partial<OwnerPermissionsMatrix>): Promise<{ permissions: OwnerPermissionsMatrix; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ permissions: OwnerPermissionsMatrix; status: AuthorityStatusPayload }>(
      '/api/authority/permissions',
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    emitAuthorityUpdate(res.status);
    return res;
  },

  async setUpdatePolicy(policy: UpdatePolicyMode): Promise<{ updatePolicy: UpdatePolicyMode; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ updatePolicy: UpdatePolicyMode; status: AuthorityStatusPayload }>(
      '/api/authority/updates/policy',
      {
        method: 'POST',
        body: JSON.stringify({ policy }),
      }
    );
    emitAuthorityUpdate(res.status);
    return res;
  },

  async proposeUpdate(requestText: string, targetArea?: string): Promise<{ proposal: SoftwareUpdateProposal; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ proposal: SoftwareUpdateProposal; status: AuthorityStatusPayload }>(
      '/api/authority/updates/propose',
      {
        method: 'POST',
        body: JSON.stringify({ requestText, targetArea }),
      }
    );
    emitAuthorityUpdate(res.status);
    return res;
  },

  async stageSelfDevCode(payload: {
    targetModuleName: string;
    instruction: string;
    title?: string;
    codeOverride?: string;
  }): Promise<{ proposal: SoftwareUpdateProposal; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ proposal: SoftwareUpdateProposal; status: AuthorityStatusPayload }>(
      '/api/authority/updates/stage-code',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    emitAuthorityUpdate(res.status);
    return res;
  },

  async applyUpdate(proposalId?: string): Promise<{ proposal: SoftwareUpdateProposal; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ proposal: SoftwareUpdateProposal; status: AuthorityStatusPayload }>(
      '/api/authority/updates/approve',
      {
        method: 'POST',
        body: JSON.stringify({ proposalId }),
      }
    );
    emitAuthorityUpdate(res.status);
    return res;
  },

  async rejectUpdate(proposalId: string): Promise<{ proposal: SoftwareUpdateProposal; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ proposal: SoftwareUpdateProposal; status: AuthorityStatusPayload }>(
      '/api/authority/updates/reject',
      {
        method: 'POST',
        body: JSON.stringify({ proposalId }),
      }
    );
    emitAuthorityUpdate(res.status);
    return res;
  },

  async rollbackUpdate(proposalId?: string): Promise<{ restored: boolean; message: string; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ restored: boolean; message: string; status: AuthorityStatusPayload }>(
      '/api/authority/updates/rollback',
      {
        method: 'POST',
        body: JSON.stringify({ proposalId }),
      }
    );
    emitAuthorityUpdate(res.status);
    return res;
  },

  async analyzeImprovements(metrics: {
    frontendErrorsCount: number;
    voiceLatencyMs?: number | null;
    phoneConnectedCount?: number;
    cameraError?: string | null;
  }): Promise<{ suggestions: SelfImprovementSuggestion[]; status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ suggestions: SelfImprovementSuggestion[]; status: AuthorityStatusPayload }>(
      '/api/authority/updates/analyze-improvements',
      {
        method: 'POST',
        body: JSON.stringify(metrics),
      }
    );
    emitAuthorityUpdate(res.status);
    return res;
  },

  async queryAudit(query: string): Promise<{ answer: string; items: unknown[]; queryType: string }> {
    return authorityFetch<{ answer: string; items: unknown[]; queryType: string }>('/api/authority/query', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  },

  async logCommand(input: { title: string; detail: string; target?: string; outcome?: AuthorityAuditEntry['outcome'] }): Promise<void> {
    await authorityFetch('/api/authority/log-command', {
      method: 'POST',
      body: JSON.stringify(input),
    }).catch(() => {});
  },

  async deleteAuditEntry(id?: string): Promise<{ status: AuthorityStatusPayload }> {
    const res = await authorityFetch<{ deleted: number; status: AuthorityStatusPayload }>(
      id ? `/api/authority/history/${encodeURIComponent(id)}` : '/api/authority/history',
      { method: 'DELETE' }
    );
    emitAuthorityUpdate(res.status);
    return { status: res.status };
  },

  async exportLedger(): Promise<Record<string, unknown>> {
    return authorityFetch<Record<string, unknown>>('/api/authority/export');
  },

  async assessRisk(command: string): Promise<{ assessment: CommandRiskAssessment }> {
    return authorityFetch<{ assessment: CommandRiskAssessment }>('/api/authority/assess-risk', {
      method: 'POST',
      body: JSON.stringify({ command }),
    });
  },
};

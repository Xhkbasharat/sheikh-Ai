import { getDefaultMasterControlState } from '../config/themes';
import { getAuthHeaders } from '../lib/authHeaders';
import { db } from './storage';
import type {
  CustomAgentRecord,
  CustomWorkspaceTask,
  DashboardWidgetId,
  MasterControlCommandResponse,
  MasterControlState,
  MasterControlVersionEntry,
  OrchestratorExecutionMode,
  UserConfig,
} from '../types/database';

const LOCAL_VERSIONS_KEY = 'sheikh_ai_master_versions';
const LOCAL_AGENTS_KEY = 'sheikh_ai_custom_agents';

async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = await getAuthHeaders({
    ...(init.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
    ...(init.headers as Record<string, string> | undefined),
  });
  const res = await fetch(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Master Control request failed (HTTP ${res.status}).`);
  }
  return data as T;
}

export interface MasterControlBundle {
  state: MasterControlState;
  versions: MasterControlVersionEntry[];
  canUndo: boolean;
  canRedo: boolean;
  customAgents: CustomAgentRecord[];
  userConfigPatch?: Partial<UserConfig>;
}

export function syncLocalMasterControlState(bundle: {
  state?: MasterControlState;
  versions?: MasterControlVersionEntry[];
  customAgents?: CustomAgentRecord[];
  userConfigPatch?: Partial<UserConfig>;
}) {
  try {
    const cfg = db.getUserConfig();
    const nextCfg: UserConfig = {
      ...cfg,
      ...(bundle.userConfigPatch || {}),
      ...(bundle.state ? { masterControl: bundle.state } : {}),
    };
    db.setUserConfig(nextCfg);

    if (bundle.versions) {
      localStorage.setItem(LOCAL_VERSIONS_KEY, JSON.stringify(bundle.versions));
    }
    if (bundle.customAgents) {
      localStorage.setItem(LOCAL_AGENTS_KEY, JSON.stringify(bundle.customAgents));
    }
    window.dispatchEvent(new CustomEvent('sheikh-master-control-updated', { detail: bundle.state }));
    window.dispatchEvent(new CustomEvent('sheikh-config-updated'));
  } catch {
    // Non-fatal
  }
}

export function getCachedMasterControlState(): MasterControlState {
  const cfg = db.getUserConfig();
  if (cfg.masterControl) return cfg.masterControl;
  return getDefaultMasterControlState();
}

export function getCachedCustomAgents(): CustomAgentRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_AGENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const masterControlApi = {
  async getState(): Promise<MasterControlBundle> {
    const res = await apiJson<MasterControlBundle>('/api/master-control/state');
    syncLocalMasterControlState(res);
    return res;
  },

  async executeCommand(command: string): Promise<MasterControlCommandResponse> {
    const res = await apiJson<MasterControlCommandResponse>('/api/master-control/command', {
      method: 'POST',
      body: JSON.stringify({ command }),
    });
    if (res.applied) {
      syncLocalMasterControlState(res);
    }
    return res;
  },

  async applyPatch(
    patch: Partial<MasterControlState>,
    summary?: string
  ): Promise<MasterControlBundle> {
    const res = await apiJson<MasterControlBundle>('/api/master-control/apply', {
      method: 'POST',
      body: JSON.stringify({ patch, summary }),
    });
    syncLocalMasterControlState(res);
    return res;
  },

  async approveProposal(proposalId: string): Promise<MasterControlCommandResponse> {
    const res = await apiJson<MasterControlCommandResponse>('/api/master-control/approve-proposal', {
      method: 'POST',
      body: JSON.stringify({ proposalId }),
    });
    syncLocalMasterControlState(res);
    return res;
  },

  async undo(): Promise<MasterControlBundle & { restored: boolean; summary: string }> {
    const res = await apiJson<MasterControlBundle & { restored: boolean; summary: string }>(
      '/api/master-control/undo',
      { method: 'POST' }
    );
    syncLocalMasterControlState(res);
    return res;
  },

  async redo(): Promise<MasterControlBundle & { restored: boolean; summary: string }> {
    const res = await apiJson<MasterControlBundle & { restored: boolean; summary: string }>(
      '/api/master-control/redo',
      { method: 'POST' }
    );
    syncLocalMasterControlState(res);
    return res;
  },

  async restoreVersion(versionId: string): Promise<MasterControlBundle & { restored: boolean; summary: string }> {
    const res = await apiJson<MasterControlBundle & { restored: boolean; summary: string }>(
      `/api/master-control/restore/${encodeURIComponent(versionId)}`,
      { method: 'POST' }
    );
    syncLocalMasterControlState(res);
    return res;
  },

  async createCustomAgent(input: {
    name: string;
    role: string;
    description?: string;
    systemInstructions?: string;
    allowedTools?: string[];
    permissionMode?: OrchestratorExecutionMode;
  }): Promise<{ agent: CustomAgentRecord; customAgents: CustomAgentRecord[] }> {
    const res = await apiJson<{ agent: CustomAgentRecord; customAgents: CustomAgentRecord[] }>(
      '/api/master-control/agents',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    syncLocalMasterControlState({ customAgents: res.customAgents });
    return res;
  },

  async deleteCustomAgent(slug: string): Promise<{ deleted: boolean; customAgents: CustomAgentRecord[] }> {
    const res = await apiJson<{ deleted: boolean; customAgents: CustomAgentRecord[] }>(
      `/api/master-control/agents/${encodeURIComponent(slug)}`,
      { method: 'DELETE' }
    );
    syncLocalMasterControlState({ customAgents: res.customAgents });
    return res;
  },

  async runAuthorityAction(
    action:
      | 'disable_all_automations'
      | 'enable_automations'
      | 'pause_all_agents'
      | 'resume_all_agents'
      | 'global_pause'
      | 'global_resume'
      | 'revoke_external_connections'
      | 'require_approval_all'
      | 'restore_defaults',
    reason?: string
  ): Promise<MasterControlBundle & { summary: string }> {
    const res = await apiJson<MasterControlBundle & { summary: string }>('/api/master-control/authority', {
      method: 'POST',
      body: JSON.stringify({ action, reason }),
    });
    syncLocalMasterControlState(res);
    return res;
  },

  async updateWorkspacePage(
    slug: string,
    updates: {
      notesMarkdown?: string;
      tasks?: CustomWorkspaceTask[];
      widgets?: DashboardWidgetId[];
      title?: string;
      description?: string;
    }
  ): Promise<MasterControlBundle> {
    const res = await apiJson<MasterControlBundle>(
      `/api/master-control/workspaces/${encodeURIComponent(slug)}`,
      {
        method: 'PUT',
        body: JSON.stringify(updates),
      }
    );
    syncLocalMasterControlState(res);
    return res;
  },

  async deleteWorkspacePage(slug: string): Promise<MasterControlBundle> {
    const res = await apiJson<MasterControlBundle>(
      `/api/master-control/workspaces/${encodeURIComponent(slug)}`,
      { method: 'DELETE' }
    );
    syncLocalMasterControlState(res);
    return res;
  },
};

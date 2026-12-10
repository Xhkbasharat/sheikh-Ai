import {
  AgentUserConfig,
  KnowledgeDoc,
  OrchestratorExecutionMode,
  OrchestratorTaskDetail,
  OrchestratorWorkspacePayload,
  RegisteredToolMeta,
  SpecialistAgentSummary,
} from '../types/database';

async function authFetch<T>(
  url: string,
  token: string,
  options: RequestInit = {},
  googleAccessToken?: string | null
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(googleAccessToken ? { 'X-Google-Access-Token': googleAccessToken } : {}),
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with HTTP ${res.status}`);
  }
  return data as T;
}

export const orchestratorApi = {
  async getCatalog(): Promise<{ agents: SpecialistAgentSummary[]; tools: RegisteredToolMeta[] }> {
    const res = await fetch('/api/agents/catalog');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'Failed to load agent catalog.');
    }
    return data;
  },

  getWorkspace(token: string): Promise<OrchestratorWorkspacePayload> {
    return authFetch<OrchestratorWorkspacePayload>('/api/orchestrator/workspace', token);
  },

  updateAgentConfig(
    token: string,
    slug: string,
    updates: Partial<{
      enabled: boolean;
      permissionMode: OrchestratorExecutionMode;
      maxSteps: number;
      timeoutMs: number;
      allowedTools: string[];
      customInstructions: string;
    }>
  ): Promise<{ config: AgentUserConfig }> {
    return authFetch<{ config: AgentUserConfig }>(`/api/orchestrator/agents/${encodeURIComponent(slug)}`, token, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  createPlan(
    token: string,
    payload: {
      objective: string;
      executionMode: OrchestratorExecutionMode;
      idempotencyKey?: string;
      autoStart?: boolean;
      knowledgeDocs?: KnowledgeDoc[];
    },
    googleAccessToken?: string | null
  ): Promise<OrchestratorTaskDetail> {
    return authFetch<OrchestratorTaskDetail>(
      '/api/orchestrator/plan',
      token,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      googleAccessToken
    );
  },

  updatePlan(
    token: string,
    taskId: number,
    updates: {
      executionMode?: OrchestratorExecutionMode;
      title?: string;
      steps?: Array<{
        id?: number;
        title: string;
        description: string;
        agentSlug: string;
        toolName: string;
        toolArgs?: Record<string, unknown>;
        requiresApproval?: boolean;
        skipped?: boolean;
      }>;
    }
  ): Promise<OrchestratorTaskDetail> {
    return authFetch<OrchestratorTaskDetail>(`/api/orchestrator/tasks/${taskId}/plan`, token, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  getTaskDetail(token: string, taskId: number): Promise<OrchestratorTaskDetail> {
    return authFetch<OrchestratorTaskDetail>(`/api/orchestrator/tasks/${taskId}`, token);
  },

  startTask(
    token: string,
    taskId: number,
    knowledgeDocs?: KnowledgeDoc[],
    googleAccessToken?: string | null
  ): Promise<OrchestratorTaskDetail> {
    return authFetch<OrchestratorTaskDetail>(
      `/api/orchestrator/tasks/${taskId}/start`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ knowledgeDocs: knowledgeDocs || [] }),
      },
      googleAccessToken
    );
  },

  pauseTask(token: string, taskId: number): Promise<OrchestratorTaskDetail> {
    return authFetch<OrchestratorTaskDetail>(`/api/orchestrator/tasks/${taskId}/pause`, token, {
      method: 'POST',
    });
  },

  resumeTask(
    token: string,
    taskId: number,
    knowledgeDocs?: KnowledgeDoc[],
    googleAccessToken?: string | null
  ): Promise<OrchestratorTaskDetail> {
    return authFetch<OrchestratorTaskDetail>(
      `/api/orchestrator/tasks/${taskId}/resume`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ knowledgeDocs: knowledgeDocs || [] }),
      },
      googleAccessToken
    );
  },

  cancelTask(token: string, taskId: number): Promise<OrchestratorTaskDetail> {
    return authFetch<OrchestratorTaskDetail>(`/api/orchestrator/tasks/${taskId}/cancel`, token, {
      method: 'POST',
    });
  },

  retryTask(
    token: string,
    taskId: number,
    knowledgeDocs?: KnowledgeDoc[],
    googleAccessToken?: string | null
  ): Promise<OrchestratorTaskDetail> {
    return authFetch<OrchestratorTaskDetail>(
      `/api/orchestrator/tasks/${taskId}/retry`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ knowledgeDocs: knowledgeDocs || [] }),
      },
      googleAccessToken
    );
  },

  decideApproval(
    token: string,
    approvalId: number,
    decision: 'approved' | 'rejected',
    note?: string,
    knowledgeDocs?: KnowledgeDoc[],
    googleAccessToken?: string | null
  ): Promise<OrchestratorTaskDetail> {
    return authFetch<OrchestratorTaskDetail>(
      `/api/orchestrator/approvals/${approvalId}/decide`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ decision, note, knowledgeDocs: knowledgeDocs || [] }),
      },
      googleAccessToken
    );
  },

  deleteTask(token: string, taskId: number): Promise<{ deleted: boolean; id: number }> {
    return authFetch<{ deleted: boolean; id: number }>(`/api/orchestrator/tasks/${taskId}`, token, {
      method: 'DELETE',
    });
  },

  recoverTasks(
    token: string,
    googleAccessToken?: string | null
  ): Promise<{ recoveredCount: number; status: string; message: string }> {
    return authFetch<{ recoveredCount: number; status: string; message: string }>(
      '/api/orchestrator/recover',
      token,
      { method: 'POST' },
      googleAccessToken
    );
  },
};

import {
  MemoryCategoryType,
  MemoryConsentStatus,
  MemorySettings,
  MemoryTaskItem,
  MemoryVaultPayload,
  VaultMemoryItem,
  ConversationSummaryItem,
} from '../types/database';

async function authFetch<T>(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with HTTP ${res.status}`);
  }
  return data as T;
}

export const memoryApi = {
  getSettings(token: string): Promise<MemorySettings> {
    return authFetch<MemorySettings>('/api/memory/settings', token);
  },

  updateSettings(
    token: string,
    updates: Partial<Pick<MemorySettings, 'memoryEnabled' | 'autoExtractEnabled' | 'autoSummarizeEnabled' | 'retentionDays'>>
  ): Promise<MemorySettings> {
    return authFetch<MemorySettings>('/api/memory/settings', token, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  getVault(
    token: string,
    filters?: { memoryType?: string; category?: string; consentStatus?: string }
  ): Promise<MemoryVaultPayload> {
    const params = new URLSearchParams();
    if (filters?.memoryType) params.set('memoryType', filters.memoryType);
    if (filters?.category) params.set('category', filters.category);
    if (filters?.consentStatus) params.set('consentStatus', filters.consentStatus);
    const qs = params.toString();
    return authFetch<MemoryVaultPayload>(`/api/memory${qs ? `?${qs}` : ''}`, token);
  },

  createMemory(
    token: string,
    payload: {
      memoryType: MemoryCategoryType;
      category: string;
      title: string;
      content: string;
      isSensitive?: boolean;
      consentStatus?: MemoryConsentStatus;
      importance?: number;
      sourceConversationId?: string;
      ttlHours?: number;
    }
  ): Promise<{ memory: VaultMemoryItem; deduplicated: boolean }> {
    return authFetch<{ memory: VaultMemoryItem; deduplicated: boolean }>('/api/memory', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateMemory(
    token: string,
    id: number,
    updates: Partial<{
      title: string;
      content: string;
      category: string;
      memoryType: MemoryCategoryType;
      consentStatus: MemoryConsentStatus;
      isSensitive: boolean;
      importance: number;
    }>
  ): Promise<{ memory: VaultMemoryItem }> {
    return authFetch<{ memory: VaultMemoryItem }>(`/api/memory/${id}`, token, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  deleteMemory(token: string, id: number): Promise<{ deleted: boolean; id: number }> {
    return authFetch<{ deleted: boolean; id: number }>(`/api/memory/${id}`, token, {
      method: 'DELETE',
    });
  },

  purgeAll(token: string): Promise<{ purged: boolean }> {
    return authFetch<{ purged: boolean }>('/api/memory', token, {
      method: 'DELETE',
    });
  },

  semanticSearch(
    token: string,
    query: string,
    options?: { limit?: number; memoryType?: string }
  ): Promise<{ results: VaultMemoryItem[] }> {
    return authFetch<{ results: VaultMemoryItem[] }>('/api/memory/search', token, {
      method: 'POST',
      body: JSON.stringify({ query, ...options }),
    });
  },

  exportVault(token: string): Promise<Record<string, unknown>> {
    return authFetch<Record<string, unknown>>('/api/memory/export', token);
  },

  extractCandidates(
    token: string,
    conversationId: string,
    messages: Array<{ role: string; text: string }>
  ): Promise<{ candidates: VaultMemoryItem[]; skipped?: boolean }> {
    return authFetch<{ candidates: VaultMemoryItem[]; skipped?: boolean }>('/api/memory/extract', token, {
      method: 'POST',
      body: JSON.stringify({ conversationId, messages }),
    });
  },

  summarizeConversation(
    token: string,
    conversationId: string,
    title: string,
    messages: Array<{ role: string; text: string }>
  ): Promise<{ summary: ConversationSummaryItem }> {
    return authFetch<{ summary: ConversationSummaryItem }>('/api/memory/summarize', token, {
      method: 'POST',
      body: JSON.stringify({ conversationId, title, messages }),
    });
  },

  createTask(
    token: string,
    payload: {
      title: string;
      description?: string;
      status?: 'pending' | 'in_progress' | 'completed';
      priority?: 'critical' | 'high' | 'medium' | 'low';
      deadline?: string | null;
      followUpInstruction?: string | null;
      executionResult?: string | null;
    }
  ): Promise<{ task: MemoryTaskItem }> {
    return authFetch<{ task: MemoryTaskItem }>('/api/memory/tasks', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateTask(
    token: string,
    id: number,
    updates: Partial<{
      title: string;
      description: string;
      status: 'pending' | 'in_progress' | 'completed';
      priority: 'critical' | 'high' | 'medium' | 'low';
      deadline: string | null;
      followUpInstruction: string | null;
      executionResult: string | null;
    }>
  ): Promise<{ task: MemoryTaskItem }> {
    return authFetch<{ task: MemoryTaskItem }>(`/api/memory/tasks/${id}`, token, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  deleteTask(token: string, id: number): Promise<{ deleted: boolean; id: number }> {
    return authFetch<{ deleted: boolean; id: number }>(`/api/memory/tasks/${id}`, token, {
      method: 'DELETE',
    });
  },
};

import { getAuthHeaders } from '../lib/authHeaders';
import type {
  AdminObservabilityReport,
  BusinessReport,
  CreativeAsset,
  DailyWeeklyPlan,
  DigitalTwinProfile,
  FeatureTrackerReport,
  FinanceBudget,
  FinanceEntry,
  FinanceSummaryPayload,
  HabitItem,
  LifeGoal,
  LiveIntelResponse,
  MeetingRecord,
  OrchestratorExecutionMode,
  PresentationDeck,
  ProjectMission,
  SmartHomeStatus,
  TranslationRecord,
  VisualDiagramPayload,
} from '../types/database';

async function apiJson<T>(url: string, options: RequestInit = {}, workspaceToken?: string | null): Promise<T> {
  const extra: Record<string, string> = {};
  if (!(options.body instanceof FormData)) {
    extra['Content-Type'] = 'application/json';
  }
  if (workspaceToken) {
    extra['x-google-access-token'] = workspaceToken;
  }
  const headers = await getAuthHeaders(extra);
  const res = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (HTTP ${res.status}).`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const osModulesApi = {
  // 1. AI Digital Twin
  getTwin: () => apiJson<{ profile: DigitalTwinProfile }>('/api/twin'),
  updateTwin: (patch: Partial<DigitalTwinProfile>) =>
    apiJson<{ profile: DigitalTwinProfile }>('/api/twin', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  observeTwin: (observation: string) =>
    apiJson<{ learned: boolean; profile: DigitalTwinProfile; addedNote?: string }>('/api/twin/observe', {
      method: 'POST',
      body: JSON.stringify({ observation }),
    }),
  resetTwin: () => apiJson<{ profile: DigitalTwinProfile; reset: boolean }>('/api/twin', { method: 'DELETE' }),

  // 2. Mission Control
  listMissions: () => apiJson<{ missions: ProjectMission[] }>('/api/missions'),
  createMission: (objective: string, executionMode: OrchestratorExecutionMode = 'approval', autoStart = true) =>
    apiJson<{ mission: ProjectMission }>('/api/missions', {
      method: 'POST',
      body: JSON.stringify({ objective, executionMode, autoStart }),
    }),
  startMission: (id: number) => apiJson<{ mission: ProjectMission }>(`/api/missions/${id}/start`, { method: 'POST' }),
  controlMission: (id: number, action: 'pause' | 'resume' | 'cancel' | 'approve_and_continue' | 'retry') =>
    apiJson<{ mission: ProjectMission }>(`/api/missions/${id}/control`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
  deleteMission: (id: number) => apiJson<{ deleted: boolean }>(`/api/missions/${id}`, { method: 'DELETE' }),

  // 3. Creative Studio
  listCreativeAssets: () => apiJson<{ assets: CreativeAsset[] }>('/api/creative/assets'),
  saveCreativeAsset: (asset: {
    kind: CreativeAsset['kind'];
    title: string;
    prompt: string;
    content: string;
    metadata?: Record<string, unknown>;
  }) =>
    apiJson<{ asset: CreativeAsset }>('/api/creative/assets', {
      method: 'POST',
      body: JSON.stringify(asset),
    }),
  deleteCreativeAsset: (id: number) => apiJson<{ deleted: boolean }>(`/api/creative/assets/${id}`, { method: 'DELETE' }),
  generateSvgDesign: (params: {
    title: string;
    prompt: string;
    style?: 'logo' | 'poster' | 'badge';
    primaryColor?: string;
    secondaryColor?: string;
  }) =>
    apiJson<{ asset: CreativeAsset; svgMarkup: string }>('/api/creative/svg', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  generatePresentationDeck: (params: { topic: string; audience?: string; slideCount?: number; themeColor?: string }) =>
    apiJson<{ deck: PresentationDeck; asset: CreativeAsset }>('/api/creative/deck', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  generateCreativeCopy: (params: { format: string; prompt: string; tone?: string }) =>
    apiJson<{ asset: CreativeAsset }>('/api/creative/copy', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  generateVisualDiagram: (params: { prompt: string; kind?: string }) =>
    apiJson<{ diagram: VisualDiagramPayload }>('/api/visual/diagram', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  // 4. Meeting Intelligence
  listMeetings: () => apiJson<{ meetings: MeetingRecord[] }>('/api/meetings'),
  processMeeting: (params: {
    title: string;
    consentConfirmed: boolean;
    transcriptText?: string;
    participants?: string[];
    audioBlob?: Blob;
    audioFileName?: string;
  }) => {
    const fd = new FormData();
    fd.append('title', params.title);
    fd.append('consentConfirmed', String(params.consentConfirmed));
    if (params.transcriptText) fd.append('transcriptText', params.transcriptText);
    if (params.participants?.length) fd.append('participants', params.participants.join(','));
    if (params.audioBlob) fd.append('audio', params.audioBlob, params.audioFileName || 'meeting-recording.webm');
    return apiJson<{ meeting: MeetingRecord }>('/api/meetings/process', {
      method: 'POST',
      body: fd,
    });
  },
  deleteMeeting: (id: number) => apiJson<{ deleted: boolean }>(`/api/meetings/${id}`, { method: 'DELETE' }),

  // 5. Finance Intelligence
  getFinanceData: () =>
    apiJson<{ entries: FinanceEntry[]; budgets: FinanceBudget[]; summary: FinanceSummaryPayload }>('/api/finance'),
  addFinanceEntry: (input: {
    type: 'income' | 'expense' | 'subscription';
    category: string;
    description: string;
    amount: number;
    currency?: string;
    entryDate?: string;
    recurring?: boolean;
  }) =>
    apiJson<{ entry: FinanceEntry; entries: FinanceEntry[]; budgets: FinanceBudget[]; summary: FinanceSummaryPayload }>(
      '/api/finance',
      { method: 'POST', body: JSON.stringify(input) }
    ),
  deleteFinanceEntry: (id: number) =>
    apiJson<{ deleted: boolean; entries: FinanceEntry[]; budgets: FinanceBudget[]; summary: FinanceSummaryPayload }>(
      `/api/finance/${id}`,
      { method: 'DELETE' }
    ),
  upsertFinanceBudget: (input: { category: string; monthlyLimit: number; currency?: string }) =>
    apiJson<{ budget: FinanceBudget; entries: FinanceEntry[]; budgets: FinanceBudget[]; summary: FinanceSummaryPayload }>(
      '/api/finance/budget',
      { method: 'POST', body: JSON.stringify(input) }
    ),
  importFinanceCsv: (csvText: string) =>
    apiJson<{
      importedCount: number;
      skippedRows: number;
      entries: FinanceEntry[];
      budgets: FinanceBudget[];
      summary: FinanceSummaryPayload;
    }>('/api/finance/import-csv', {
      method: 'POST',
      body: JSON.stringify({ csvText }),
    }),

  // 6. Universal Translator
  listTranslations: () => apiJson<{ history: TranslationRecord[] }>('/api/translate'),
  translateText: (params: {
    text: string;
    sourceLanguage?: string;
    targetLanguage: string;
    mode?: 'text' | 'document' | 'voice';
  }) =>
    apiJson<{ record: TranslationRecord }>('/api/translate', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  deleteTranslation: (id: number) => apiJson<{ deleted: boolean }>(`/api/translate/${id}`, { method: 'DELETE' }),

  // 7. Smart Home Intelligence
  getSmartHomeStatus: () => apiJson<SmartHomeStatus>('/api/smarthome/status'),
  connectSmartHome: (baseUrl: string, accessToken: string) =>
    apiJson<SmartHomeStatus>('/api/smarthome/connect', {
      method: 'POST',
      body: JSON.stringify({ baseUrl, accessToken }),
    }),
  disconnectSmartHome: () => apiJson<{ disconnected: boolean }>('/api/smarthome/disconnect', { method: 'POST' }),
  invokeSmartHomeAction: (params: {
    entityId: string;
    service: string;
    domain?: string;
    serviceData?: Record<string, unknown>;
    confirmSafetyAction?: boolean;
  }) =>
    apiJson<{ executed: boolean; requiresConfirmation?: boolean; warning?: string; updatedState?: unknown }>(
      '/api/smarthome/action',
      { method: 'POST', body: JSON.stringify(params) }
    ),

  // 8. Personal Life Manager
  getLifeOverview: (workspaceToken?: string | null) =>
    apiJson<{
      goals: LifeGoal[];
      habits: HabitItem[];
      calendarEvents: Array<{ id: string; summary: string; start: string; end: string }>;
    }>('/api/life/overview', {}, workspaceToken),
  createGoal: (input: { title: string; description?: string; category?: string; targetDate?: string }) =>
    apiJson<{ goal: LifeGoal }>('/api/life/goals', { method: 'POST', body: JSON.stringify(input) }),
  updateGoal: (id: number, patch: Partial<{ progressPercent: number; status: LifeGoal['status']; title: string }>) =>
    apiJson<{ goal: LifeGoal }>(`/api/life/goals/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteGoal: (id: number) => apiJson<{ deleted: boolean }>(`/api/life/goals/${id}`, { method: 'DELETE' }),
  createHabit: (input: { name: string; cadence?: 'daily' | 'weekly' }) =>
    apiJson<{ habit: HabitItem }>('/api/life/habits', { method: 'POST', body: JSON.stringify(input) }),
  checkInHabit: (id: number) => apiJson<{ habit: HabitItem }>(`/api/life/habits/${id}/checkin`, { method: 'POST' }),
  deleteHabit: (id: number) => apiJson<{ deleted: boolean }>(`/api/life/habits/${id}`, { method: 'DELETE' }),
  generateLifePlan: (
    params: {
      horizon: 'daily' | 'weekly';
      directive?: string;
      clientTasks?: Array<{ title: string; priority: string; dueDate: string }>;
    },
    workspaceToken?: string | null
  ) =>
    apiJson<{ plan: DailyWeeklyPlan }>(
      '/api/life/plan',
      { method: 'POST', body: JSON.stringify(params) },
      workspaceToken
    ),

  // 9. Live Intelligence Centre
  getLiveIntelligence: (location = 'London') =>
    apiJson<LiveIntelResponse>(`/api/live-intel?location=${encodeURIComponent(location)}`),

  // 10. Business Intelligence
  analyzeBusiness: (params: { topic: string; industry?: string; budgetContext?: string }) =>
    apiJson<{ report: BusinessReport }>('/api/business/analyze', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  // 11. Knowledge Graph & Computer UI Elements
  getKnowledgeGraph: () =>
    apiJson<{
      nodes: Array<{ id: string; label: string; kind: 'collection' | 'document'; group: string; meta: string }>;
      edges: Array<{ source: string; target: string; relation: string; weight: number }>;
    }>('/api/knowledge/graph'),
  inspectComputerElements: (url?: string) =>
    apiJson<{
      url: string;
      title: string;
      screenshotDataUrl: string | null;
      elements: Array<{
        role: string;
        label: string;
        selectorHint: string;
        rect: { x: number; y: number; w: number; h: number };
      }>;
      visionSummary: string;
    }>('/api/computer/elements', { method: 'POST', body: JSON.stringify({ url }) }),

  // 12. Admin Observability & Feature Tracker
  getAdminObservability: () => apiJson<AdminObservabilityReport>('/api/admin/observability'),
  getFeatureTracker: (workspaceToken?: string | null) =>
    apiJson<FeatureTrackerReport>('/api/features/tracker', {}, workspaceToken),
};

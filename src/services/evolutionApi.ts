import { getAuthHeaders } from '../lib/authHeaders';
import type {
  AgentCollaborationSession,
  AppChangeProposalRecord,
  CommandHistoryEntry,
  ConversationActionResult,
  DeepReasoningPlan,
  DiagnosticReportRecord,
  ExpertiseSynthesis,
  GeneratedAppProject,
  KnowledgeGraphEdge,
  KnowledgeGraphNode,
  LearningTrackRecord,
  ManagedWorkspaceFile,
  NavigationTab,
  OpportunityRadarReport,
  ParallelDecisionReport,
  PredictiveSignal,
  Procedural3DBlueprint,
  ProjectContinuityCheckpoint,
  RealityCheckResult,
  SimulationReport,
  VideoProductionProject,
  VisualResponsePayload,
  VisualWorkflowEdge,
  VisualWorkflowNode,
  VisualWorkflowRecord,
  VoiceMacroRecord,
} from '../types/database';

async function evoFetch<T>(
  path: string,
  options: RequestInit = {},
  extraHeaders: Record<string, string> = {}
): Promise<T> {
  const headers = await getAuthHeaders({
    'Content-Type': 'application/json',
    ...extraHeaders,
  });
  const res = await fetch(path, {
    ...options,
    headers: { ...headers, ...(options.headers as Record<string, string> | undefined) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const evolutionApi = {
  // Section A: Advanced Intelligence
  getIntelligenceBundle: () =>
    evoFetch<{
      plans: DeepReasoningPlan[];
      collaborations: AgentCollaborationSession[];
      nodes: KnowledgeGraphNode[];
      edges: KnowledgeGraphEdge[];
      checkpoints: ProjectContinuityCheckpoint[];
    }>('/api/evolution/intelligence/bundle'),

  createReasoningPlan: (payload: { objective: string; context?: string; constraints?: string; depth?: 'HIGH' | 'XHIGH' }) =>
    evoFetch<{ plan: DeepReasoningPlan }>('/api/evolution/intelligence/plan', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runPredictiveIntelligence: (payload: {
    tasks?: Array<{ title: string; status?: string; priority?: string; dueDate?: string }>;
    memories?: Array<{ content: string; category?: string }>;
    recentCommands?: string[];
  }) =>
    evoFetch<{ signals: PredictiveSignal[]; modelUsed: string; generatedAt: string }>(
      '/api/evolution/intelligence/predict',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  runAgentCollaboration: (payload: { topic: string; agentSlugs?: string[]; rounds?: number }) =>
    evoFetch<{ session: AgentCollaborationSession }>('/api/evolution/intelligence/collaborate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addGraphNode: (payload: {
    label: string;
    kind: KnowledgeGraphNode['kind'];
    summary: string;
    tags?: string[];
    connectToNodeId?: string;
    relation?: string;
  }) =>
    evoFetch<{ node: KnowledgeGraphNode; nodes: KnowledgeGraphNode[]; edges: KnowledgeGraphEdge[] }>(
      '/api/evolution/intelligence/graph/node',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  extractGraphFromText: (text: string) =>
    evoFetch<{ addedNodes: KnowledgeGraphNode[]; addedEdges: KnowledgeGraphEdge[]; nodes: KnowledgeGraphNode[]; edges: KnowledgeGraphEdge[] }>(
      '/api/evolution/intelligence/graph/extract',
      { method: 'POST', body: JSON.stringify({ text }) }
    ),

  deleteGraphNode: (id: string) =>
    evoFetch<{ nodes: KnowledgeGraphNode[]; edges: KnowledgeGraphEdge[] }>(
      `/api/evolution/intelligence/graph/node/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  saveCheckpoint: (payload: {
    id?: string;
    projectName: string;
    tab: NavigationTab;
    summary: string;
    nextStep: string;
    pendingItems?: string[];
  }) =>
    evoFetch<{ checkpoint: ProjectContinuityCheckpoint; checkpoints: ProjectContinuityCheckpoint[] }>(
      '/api/evolution/intelligence/checkpoints',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  deleteCheckpoint: (id: string) =>
    evoFetch<{ checkpoints: ProjectContinuityCheckpoint[] }>(
      `/api/evolution/intelligence/checkpoints/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  runParallelDecision: (payload: { question: string; options?: string[]; context?: string }) =>
    evoFetch<{ report: ParallelDecisionReport }>('/api/evolution/intelligence/parallel-decision', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runRealityCheck: (prompt: string) =>
    evoFetch<{ result: RealityCheckResult }>('/api/evolution/intelligence/reality-check', {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    }),

  listVoiceMacros: () =>
    evoFetch<{ macros: VoiceMacroRecord[] }>('/api/evolution/intelligence/macros'),

  saveVoiceMacro: (payload: {
    id?: string;
    name: string;
    triggerPhrase?: string;
    description?: string;
    steps: string[];
  }) =>
    evoFetch<{ macro: VoiceMacroRecord; macros: VoiceMacroRecord[] }>('/api/evolution/intelligence/macros', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteVoiceMacro: (id: string) =>
    evoFetch<{ macros: VoiceMacroRecord[] }>(`/api/evolution/intelligence/macros/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  runVoiceMacroRecord: (idOrName: string) =>
    evoFetch<{ macro: VoiceMacroRecord; macros: VoiceMacroRecord[] }>(
      `/api/evolution/intelligence/macros/${encodeURIComponent(idOrName)}/run`,
      { method: 'POST' }
    ),

  synthesizeExpertise: (payload: {
    domain: string;
    memories?: Array<{ title?: string; content: string; category?: string }>;
    tasks?: Array<{ title: string; status?: string; priority?: string }>;
  }) =>
    evoFetch<{ expertise: ExpertiseSynthesis }>('/api/evolution/intelligence/expertise', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  scanOpportunityRadar: (payload: { focusTopic: string; externalNotes?: string; recentTopics?: string[] }) =>
    evoFetch<{ report: OpportunityRadarReport }>('/api/evolution/intelligence/radar', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  extractConversationActions: (payload: { transcript: string; contextTopic?: string }) =>
    evoFetch<{ result: ConversationActionResult }>('/api/evolution/intelligence/conversation-to-action', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Section C: OS Workbench
  listFiles: (googleAccessToken?: string | null) =>
    evoFetch<{ files: ManagedWorkspaceFile[]; googleDriveConnected: boolean }>(
      '/api/evolution/files',
      {},
      googleAccessToken ? { 'x-google-access-token': googleAccessToken } : {}
    ),

  createFile: (payload: { name: string; folder?: string; mimeType?: string; content: string; tags?: string[] }) =>
    evoFetch<{ file: ManagedWorkspaceFile }>('/api/evolution/files', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  summarizeFile: (id: string) =>
    evoFetch<{ file: ManagedWorkspaceFile }>(`/api/evolution/files/${encodeURIComponent(id)}/summarize`, {
      method: 'POST',
    }),

  deleteFile: (id: string) =>
    evoFetch<{ deleted: boolean }>(`/api/evolution/files/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listWorkflows: () => evoFetch<{ workflows: VisualWorkflowRecord[] }>('/api/evolution/workflows'),

  saveWorkflow: (payload: {
    id?: string;
    name: string;
    description?: string;
    enabled?: boolean;
    nodes: VisualWorkflowNode[];
    edges: VisualWorkflowEdge[];
  }) =>
    evoFetch<{ workflow: VisualWorkflowRecord }>('/api/evolution/workflows', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  executeWorkflow: (id: string, inputContext?: string, approvalGranted = false) =>
    evoFetch<{ workflow: VisualWorkflowRecord }>(`/api/evolution/workflows/${encodeURIComponent(id)}/execute`, {
      method: 'POST',
      body: JSON.stringify({ inputContext, approvalGranted }),
    }),

  deleteWorkflow: (id: string) =>
    evoFetch<{ deleted: boolean }>(`/api/evolution/workflows/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listCommandHistory: () => evoFetch<{ history: CommandHistoryEntry[] }>('/api/evolution/command-history'),

  recordCommandHistory: (payload: Omit<CommandHistoryEntry, 'id' | 'createdAt'>) =>
    evoFetch<{ entry: CommandHistoryEntry }>('/api/evolution/command-history', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  clearCommandHistory: () => evoFetch<{ cleared: boolean }>('/api/evolution/command-history', { method: 'DELETE' }),

  // Section D: Creative Intelligence Lab
  getCreativeBundle: () =>
    evoFetch<{
      blueprints3D: Procedural3DBlueprint[];
      videos: VideoProductionProject[];
      apps: GeneratedAppProject[];
      simulations: SimulationReport[];
      learningTracks: LearningTrackRecord[];
    }>('/api/evolution/creative/bundle'),

  generate3DBlueprint: (prompt: string, style?: string) =>
    evoFetch<{ blueprint: Procedural3DBlueprint }>('/api/evolution/creative/3d', {
      method: 'POST',
      body: JSON.stringify({ prompt, style }),
    }),

  generateVideoProject: (concept: string, aspectRatio: '16:9' | '9:16' | '1:1' = '16:9', sceneCount = 4) =>
    evoFetch<{ project: VideoProductionProject }>('/api/evolution/creative/video', {
      method: 'POST',
      body: JSON.stringify({ concept, aspectRatio, sceneCount }),
    }),

  generateAppProject: (prompt: string, stack: 'html_tailwind_js' | 'react_spa_bundle' = 'html_tailwind_js') =>
    evoFetch<{ project: GeneratedAppProject }>('/api/evolution/creative/app-factory', {
      method: 'POST',
      body: JSON.stringify({ prompt, stack }),
    }),

  runSimulation: (payload: {
    title?: string;
    domain?: string;
    scenarioPrompt: string;
    variables?: Array<{ name: string; value: number; unit: string }>;
    horizonPeriods?: number;
  }) =>
    evoFetch<{ report: SimulationReport }>('/api/evolution/creative/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createLearningTrack: (payload: { topic: string; level?: 'beginner' | 'intermediate' | 'advanced'; goal?: string }) =>
    evoFetch<{ track: LearningTrackRecord }>('/api/evolution/creative/learning', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateLearningProgress: (
    id: string,
    patch: { toggleModuleId?: string; toggleFlashcardId?: string; quizScorePercent?: number }
  ) =>
    evoFetch<{ track: LearningTrackRecord }>(`/api/evolution/creative/learning/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  // Sections E & G: Self-Diagnostics & Application Change Engine
  getDiagnosticsBundle: () =>
    evoFetch<{
      reports: DiagnosticReportRecord[];
      proposals: AppChangeProposalRecord[];
      frontendErrors: Array<{ id: string; message: string; source: string; stack?: string; tab?: string; timestamp: string }>;
    }>('/api/evolution/diagnostics/bundle'),

  runSelfDiagnostics: (googleAccessToken?: string | null) =>
    evoFetch<{ report: DiagnosticReportRecord }>(
      '/api/evolution/diagnostics/run',
      { method: 'POST' },
      googleAccessToken ? { 'x-google-access-token': googleAccessToken } : {}
    ),

  reportFrontendError: (payload: { message: string; source?: string; stack?: string; tab?: string }) =>
    evoFetch<{ entry: { id: string } }>('/api/evolution/diagnostics/frontend-error', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).catch(() => null),

  clearFrontendErrors: () =>
    evoFetch<{ cleared: boolean }>('/api/evolution/diagnostics/frontend-errors', { method: 'DELETE' }),

  proposeAppChange: (payload: {
    title?: string;
    changeType: AppChangeProposalRecord['changeType'];
    targetPath?: string;
    instruction: string;
    customCode?: string;
  }) =>
    evoFetch<{ proposal: AppChangeProposalRecord }>('/api/evolution/change-engine/propose', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  approveAppChange: (id: string) =>
    evoFetch<{ proposal: AppChangeProposalRecord }>(
      `/api/evolution/change-engine/${encodeURIComponent(id)}/approve`,
      { method: 'POST' }
    ),

  rejectAppChange: (id: string) =>
    evoFetch<{ proposal: AppChangeProposalRecord }>(
      `/api/evolution/change-engine/${encodeURIComponent(id)}/reject`,
      { method: 'POST' }
    ),

  rollbackAppChange: (id: string) =>
    evoFetch<{ proposal: AppChangeProposalRecord }>(
      `/api/evolution/change-engine/${encodeURIComponent(id)}/rollback`,
      { method: 'POST' }
    ),

  generateVisualResponse: (prompt: string, preferredWorkspace?: string) =>
    evoFetch<{ visual: VisualResponsePayload }>('/api/visual/respond', {
      method: 'POST',
      body: JSON.stringify({ prompt, preferredWorkspace }),
    }),
};

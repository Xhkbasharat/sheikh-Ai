import { ownerFetch } from './authorityApi';

export interface WorkspaceTreeEntryDto {
  name: string;
  relPath: string;
  kind: 'directory' | 'file';
  sizeBytes: number;
  updatedAt: string;
  extension: string;
}

export interface WorkspaceExcerptDto {
  relPath: string;
  extension: string;
  totalLines: number;
  sizeBytes: number;
  startLine: number;
  endLine: number;
  content: string;
  truncated: boolean;
}

export interface OperatorTaskDto {
  id: string;
  objective: string;
  status: 'running' | 'completed' | 'stopped' | 'failed';
  createdAt: string;
  updatedAt: string;
  steps: Array<{
    stepNumber: number;
    action: string;
    target: string;
    status: string;
    outputSummary: string;
  }>;
  finalReport: string;
}

export interface UniversalIndexedFileDto {
  id: string;
  fileName: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'document' | 'spreadsheet' | 'presentation' | 'code' | 'image';
  pageCount: number;
  sheetNames: string[];
  slideCount: number;
  summary: string;
  extractedTextPreview: string;
  tablesMarkdown: string[];
  injectionWarnings: string[];
  createdAt: string;
}

export const expansionApi = {
  // Phase 1: Authorized Workspace & Computer Operator
  listWorkspaceTree: (dir = '') =>
    ownerFetch<{ currentDir: string; parentDir: string | null; entries: WorkspaceTreeEntryDto[] }>(
      `/api/operator/workspace/tree?dir=${encodeURIComponent(dir)}`
    ),

  readWorkspaceFile: (filePath: string, startLine = 1, endLine = 220) =>
    ownerFetch<WorkspaceExcerptDto>(
      `/api/operator/workspace/read?path=${encodeURIComponent(filePath)}&start=${startLine}&end=${endLine}`
    ),

  searchWorkspace: (query: string) =>
    ownerFetch<{ matches: Array<{ relPath: string; line: number; snippet: string }> }>(
      '/api/operator/workspace/search',
      { method: 'POST', body: JSON.stringify({ query }) }
    ),

  runWorkspaceCheck: (kind: 'workspace_summary' | 'package_audit' | 'json_integrity' | 'source_stats') =>
    ownerFetch<{ check: { kind: string; passed: boolean; summary: string; details: Record<string, unknown> } }>(
      '/api/operator/checks',
      { method: 'POST', body: JSON.stringify({ kind }) }
    ),

  listOperatorTasks: () => ownerFetch<{ tasks: OperatorTaskDto[] }>('/api/operator/tasks'),

  runOperatorTask: (objective: string) =>
    ownerFetch<{ task: OperatorTaskDto }>('/api/operator/tasks', {
      method: 'POST',
      body: JSON.stringify({ objective }),
    }),

  stopOperatorTask: (id: string) =>
    ownerFetch<{ task: OperatorTaskDto }>(`/api/operator/tasks/${encodeURIComponent(id)}/stop`, {
      method: 'POST',
    }),

  // Phase 1: Universal File Intelligence Hub
  listUniversalFiles: () => ownerFetch<{ files: UniversalIndexedFileDto[] }>('/api/files-intel/list'),

  uploadUniversalFiles: async (files: FileList | File[]) => {
    const fd = new FormData();
    Array.from(files)
      .slice(0, 5)
      .forEach((f) => fd.append('files', f));
    return ownerFetch<{ uploaded: UniversalIndexedFileDto[]; files: UniversalIndexedFileDto[] }>(
      '/api/files-intel/upload',
      { method: 'POST', body: fd }
    );
  },

  queryUniversalFiles: (question: string, fileIds?: string[]) =>
    ownerFetch<{
      answer: string;
      citations: Array<{
        fileId: string;
        fileName: string;
        sectionTitle: string;
        pageNumber: number | null;
        snippet: string;
      }>;
      searchedFileCount: number;
    }>('/api/files-intel/query', {
      method: 'POST',
      body: JSON.stringify({ question, fileIds }),
    }),

  deleteUniversalFile: (id: string) =>
    ownerFetch<{ deleted: boolean }>(`/api/files-intel/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Phase 2: Perfect Recall & Predictive Personal Intelligence
  listRecallEntries: () => ownerFetch<{ entries: PerfectRecallItemDto[] }>('/api/recall/entries'),

  storeRecallEntry: (payload: {
    kind?: PerfectRecallItemDto['kind'];
    title?: string;
    content: string;
    tags?: string[];
    pinned?: boolean;
  }) =>
    ownerFetch<{ entry: PerfectRecallItemDto; supersededEntry?: PerfectRecallItemDto | null }>('/api/recall/store', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  queryPerfectRecall: (question: string) =>
    ownerFetch<{
      answer: string;
      matches: Array<{
        id: string;
        sourceKind: string;
        title: string;
        snippet: string;
        timestamp: string;
        score: number;
      }>;
      searchedSourcesCount: number;
    }>('/api/recall/query', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  togglePinRecall: (id: string) =>
    ownerFetch<{ entry: PerfectRecallItemDto }>(`/api/recall/${encodeURIComponent(id)}/pin`, {
      method: 'PATCH',
    }),

  deleteRecallEntry: (id: string) =>
    ownerFetch<{ deleted: boolean }>(`/api/recall/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getPredictiveRecall: () =>
    ownerFetch<{
      predictions: Array<{
        id: string;
        title: string;
        rationale: string;
        recommendedWorkspace: string;
        suggestedPrompt: string;
        confidence: number;
      }>;
    }>('/api/recall/predictions'),

  // Phase 4: Background Task Continuity & Daily Executive Briefing
  getContinuityState: () =>
    ownerFetch<{
      tasks: ContinuityTaskDto[];
      briefings: ExecutiveBriefingDto[];
      automationsEnabled: boolean;
      emergencyStopped: boolean;
    }>('/api/continuity/state'),

  createContinuityTask: (payload: {
    title: string;
    objective: string;
    taskType?: ContinuityTaskDto['taskType'];
    intervalMinutes?: number;
    maxRuns?: number;
    requiresApproval?: boolean;
  }) =>
    ownerFetch<{ task: ContinuityTaskDto }>('/api/continuity/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runContinuityTaskNow: (id: string) =>
    ownerFetch<{ task: ContinuityTaskDto }>(`/api/continuity/tasks/${encodeURIComponent(id)}/run-now`, {
      method: 'POST',
    }),

  controlContinuityTask: (id: string, action: 'pause' | 'resume' | 'approve') =>
    ownerFetch<{ task: ContinuityTaskDto }>(
      `/api/continuity/tasks/${encodeURIComponent(id)}/${action}`,
      { method: 'POST' }
    ),

  deleteContinuityTask: (id: string) =>
    ownerFetch<{ deleted: boolean }>(`/api/continuity/tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  generateDailyBriefing: (city?: string) =>
    ownerFetch<{ briefing: ExecutiveBriefingDto }>('/api/continuity/briefing', {
      method: 'POST',
      body: JSON.stringify({ city }),
    }),

  // Phase 5: Environment Intelligence

  getEnvironmentContext: (params?: { city?: string; lat?: number; lon?: number; focusIntent?: string }) => {
    const qs = new URLSearchParams();
    if (params?.city) qs.set('city', params.city);
    if (typeof params?.lat === 'number') qs.set('lat', String(params.lat));
    if (typeof params?.lon === 'number') qs.set('lon', String(params.lon));
    if (params?.focusIntent) qs.set('focusIntent', params.focusIntent);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return ownerFetch<EnvironmentContextDto>(`/api/environment/context${suffix}`);
  },
};

export interface PerfectRecallItemDto {
  id: string;
  kind: 'fact' | 'preference' | 'decision' | 'learning' | 'project' | 'person';
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  supersedesId?: string | null;
}

export interface ContinuityTaskDto {
  id: string;
  title: string;
  objective: string;
  taskType: 'research' | 'monitor' | 'digest' | 'scheduler';
  intervalMinutes: number;
  status: 'pending' | 'running' | 'paused' | 'waiting_approval' | 'completed' | 'failed';
  progressPercent: number;
  runsCount: number;
  maxRuns: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastOutput: string;
  requiresApproval: boolean;
  approved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutiveBriefingDto {
  id: string;
  createdAt: string;
  headline: string;
  markdown: string;
  voiceSummary: string;
  metrics: {
    activeTasks: number;
    recallNotes: number;
    pendingUpdates: number;
    geminiHealthy: boolean;
  };
}


export interface EnvironmentContextDto {
  checkedAt: string;
  locationLabel: string;
  coordinates: { lat: number; lon: number } | null;
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
  localTimeFormatted: string;
  timezone: string;
  weatherAvailable: boolean;
  weather: {
    temperatureC: number | null;
    humidityPercent: number | null;
    windKmh: number | null;
    conditionLabel: string;
    isDay: boolean | null;
  };
  workload: {
    activeContinuityTasks: number;
    pairedDevicesConnected: number;
    systemMemoryRssMb: number;
    hostCpuLoad1m: number;
    uptimeMinutes: number;
  };
  adaptiveRecommendation: {
    focusIntent: string;
    suggestedThemePreset:
      | 'luxury_black_titanium'
      | 'electric_blue_intelligence'
      | 'platinum_silver'
      | 'cyberpunk_neon'
      | 'deep_space'
      | 'minimal_professional'
      | 'midnight_purple'
      | 'holographic_interface';
    suggestedMood:
      | 'happy'
      | 'excited'
      | 'curious'
      | 'focused'
      | 'serious'
      | 'calm'
      | 'empathetic'
      | 'confident';
    suggestedCoreBrightness: number;
    rationale: string;
  };
}



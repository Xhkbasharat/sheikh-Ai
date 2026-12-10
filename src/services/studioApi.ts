import type {
  AdvancedResearchReport,
  CodingAssistantResult,
  CodingTaskMode,
  DatasetAnalysisResult,
  DocumentAnalysisResult,
  DocumentTaskMode,
  ImageCapabilityStatus,
  KnowledgeCollectionItem,
  KnowledgeDocumentItem,
  KnowledgeRagAnswer,
  KnowledgeSearchMatch,
  KnowledgeVaultOverview,
  MultimodalResultPayload,
  MultimodalTaskType,
  ResearchMode,
} from '../types/database';

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as any)?.error || `Request failed with HTTP ${res.status}`);
  }
  return data as T;
}

function authHeaders(token: string | null): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const studioApi = {
  async getMultimodalCapabilities(): Promise<ImageCapabilityStatus> {
    const res = await fetch('/api/multimodal/capabilities');
    return parseJsonResponse<ImageCapabilityStatus>(res);
  },

  async analyzeMultimodal(params: {
    taskType: MultimodalTaskType;
    prompt: string;
    files: File[];
  }): Promise<MultimodalResultPayload> {
    const form = new FormData();
    form.append('taskType', params.taskType);
    form.append('prompt', params.prompt);
    for (const file of params.files) {
      form.append('files', file);
    }
    const res = await fetch('/api/multimodal/analyze', {
      method: 'POST',
      body: form,
    });
    return parseJsonResponse<MultimodalResultPayload>(res);
  },

  async createImagePromptBlueprint(params: {
    prompt: string;
    aspectRatio: string;
    style: string;
    referenceFile?: File | null;
  }): Promise<{
    engineeredPrompt: string;
    negativePrompt: string;
    aspectRatio: string;
    editPlan?: string;
    modelUsed: string;
  }> {
    const form = new FormData();
    form.append('prompt', params.prompt);
    form.append('aspectRatio', params.aspectRatio);
    form.append('style', params.style);
    if (params.referenceFile) {
      form.append('file', params.referenceFile);
    }
    const res = await fetch('/api/multimodal/image/blueprint', {
      method: 'POST',
      body: form,
    });
    return parseJsonResponse(res);
  },

  async requestImageGeneration(prompt: string): Promise<void> {
    const res = await fetch('/api/multimodal/image/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
    });
    await parseJsonResponse(res);
  },

  async analyzeDocuments(params: {
    mode: DocumentTaskMode;
    prompt: string;
    targetLanguage: string;
    files: File[];
  }): Promise<DocumentAnalysisResult> {
    const form = new FormData();
    form.append('mode', params.mode);
    form.append('prompt', params.prompt);
    form.append('targetLanguage', params.targetLanguage);
    for (const file of params.files) {
      form.append('files', file);
    }
    const res = await fetch('/api/documents/analyze', {
      method: 'POST',
      body: form,
    });
    return parseJsonResponse<DocumentAnalysisResult>(res);
  },

  async runAdvancedResearch(
    token: string | null,
    params: { topic: string; mode: ResearchMode; focusAreas: string[]; urls: string[] }
  ): Promise<AdvancedResearchReport> {
    const res = await fetch('/api/research/advanced', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(token),
      },
      body: JSON.stringify(params),
    });
    return parseJsonResponse<AdvancedResearchReport>(res);
  },

  async listResearchReports(token: string): Promise<AdvancedResearchReport[]> {
    const res = await fetch('/api/research/reports', {
      headers: authHeaders(token),
    });
    const data = await parseJsonResponse<{ reports: AdvancedResearchReport[] }>(res);
    return data.reports || [];
  },

  async runCodingAssist(params: {
    mode: CodingTaskMode;
    language: string;
    prompt: string;
    inputCode: string;
    secondaryCode?: string;
    errorTrace?: string;
  }): Promise<CodingAssistantResult> {
    const res = await fetch('/api/coding/assist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return parseJsonResponse<CodingAssistantResult>(res);
  },

  async analyzeDataset(
    token: string | null,
    params: { file?: File | null; rawText?: string; sheetName?: string; question?: string }
  ): Promise<DatasetAnalysisResult> {
    const form = new FormData();
    if (params.file) form.append('file', params.file);
    if (params.rawText) form.append('rawText', params.rawText);
    if (params.sheetName) form.append('sheetName', params.sheetName);
    if (params.question) form.append('question', params.question);
    const res = await fetch('/api/data/analyze', {
      method: 'POST',
      headers: authHeaders(token),
      body: form,
    });
    return parseJsonResponse<DatasetAnalysisResult>(res);
  },

  async createChartFromPrompt(
    token: string | null,
    prompt: string
  ): Promise<DatasetAnalysisResult> {
    const res = await fetch('/api/data/chart', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(token),
      },
      body: JSON.stringify({ prompt }),
    });
    return parseJsonResponse<DatasetAnalysisResult>(res);
  },

  async getKnowledgeOverview(token: string): Promise<KnowledgeVaultOverview> {
    const res = await fetch('/api/knowledge/overview', {
      headers: authHeaders(token),
    });
    return parseJsonResponse<KnowledgeVaultOverview>(res);
  },

  async createKnowledgeCollection(
    token: string,
    payload: { name: string; description?: string; color?: string }
  ): Promise<KnowledgeCollectionItem> {
    const res = await fetch('/api/knowledge/collections', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(token),
      },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse<{ collection: KnowledgeCollectionItem }>(res);
    return data.collection;
  },

  async deleteKnowledgeCollection(token: string, id: number): Promise<void> {
    const res = await fetch(`/api/knowledge/collections/${id}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    await parseJsonResponse(res);
  },

  async uploadKnowledgeDocument(
    token: string,
    params: {
      file?: File | null;
      title?: string;
      textContent?: string;
      collectionId?: number | null;
      retentionDays?: number;
    }
  ): Promise<KnowledgeDocumentItem> {
    const form = new FormData();
    if (params.file) form.append('file', params.file);
    if (params.title) form.append('title', params.title);
    if (params.textContent) form.append('textContent', params.textContent);
    if (params.collectionId) form.append('collectionId', String(params.collectionId));
    if (params.retentionDays) form.append('retentionDays', String(params.retentionDays));
    const res = await fetch('/api/knowledge/upload', {
      method: 'POST',
      headers: authHeaders(token),
      body: form,
    });
    const data = await parseJsonResponse<{ document: KnowledgeDocumentItem }>(res);
    return data.document;
  },

  async getKnowledgeDocumentDetail(token: string, id: number): Promise<KnowledgeDocumentItem> {
    const res = await fetch(`/api/knowledge/documents/${id}`, {
      headers: authHeaders(token),
    });
    const data = await parseJsonResponse<{ document: KnowledgeDocumentItem }>(res);
    return data.document;
  },

  async deleteKnowledgeDocument(token: string, id: number): Promise<void> {
    const res = await fetch(`/api/knowledge/documents/${id}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    await parseJsonResponse(res);
  },

  async searchKnowledge(
    token: string,
    query: string,
    collectionId?: number | null
  ): Promise<KnowledgeSearchMatch[]> {
    const res = await fetch('/api/knowledge/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(token),
      },
      body: JSON.stringify({ query, collectionId }),
    });
    const data = await parseJsonResponse<{ matches: KnowledgeSearchMatch[] }>(res);
    return data.matches || [];
  },

  async askKnowledgeRag(
    token: string,
    query: string,
    collectionId?: number | null
  ): Promise<KnowledgeRagAnswer> {
    const res = await fetch('/api/knowledge/rag', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(token),
      },
      body: JSON.stringify({ query, collectionId }),
    });
    return parseJsonResponse<KnowledgeRagAnswer>(res);
  },

  async exportKnowledgeVault(token: string): Promise<Record<string, unknown>> {
    const res = await fetch('/api/knowledge/export', {
      headers: authHeaders(token),
    });
    return parseJsonResponse<Record<string, unknown>>(res);
  },
};

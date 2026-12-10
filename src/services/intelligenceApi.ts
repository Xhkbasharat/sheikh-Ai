import { getAuthHeaders } from '../lib/authHeaders';
import type {
  ExtendedPlatformStatus,
  MoodAnalysisResult,
  SearchComparisonResult,
  SearchContentType,
  SearchDateRange,
  SearchHistoryEntry,
  SearchPlatform,
  SearchSortBy,
  UnifiedCommandResponse,
  UniversalSearchResponse,
  UniversalSearchResult,
  YouTubeAnalyticsReport,
  YouTubeChannelOverview,
  YouTubeCreatorGuidance,
  YouTubePlaylistItem,
  YouTubeStudioVideo,
  YouTubeVideoDetail,
  YppEligibilityStatus,
} from '../types/database';

async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = await getAuthHeaders({
    ...(init.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
    ...(init.headers as Record<string, string> | undefined),
  });
  const res = await fetch(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`) as Error & {
      reauthRequired?: boolean;
      flowRequired?: import('../types/database').GoogleOAuthFlowId | null;
    };
    err.reauthRequired = Boolean(data?.reauthRequired);
    err.flowRequired = data?.flowRequired || null;
    throw err;
  }
  return data as T;
}

export const intelligenceApi = {
  runUniversalSearch(params: {
    query: string;
    platforms?: SearchPlatform[];
    dateRange?: SearchDateRange;
    sortBy?: SearchSortBy;
    contentType?: SearchContentType;
    limitPerPlatform?: number;
  }): Promise<UniversalSearchResponse> {
    return apiJson<UniversalSearchResponse>('/api/search/universal', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  inspectYouTubeVideo(videoUrlOrId: string): Promise<YouTubeVideoDetail> {
    return apiJson<YouTubeVideoDetail>('/api/search/youtube/inspect', {
      method: 'POST',
      body: JSON.stringify({ videoUrlOrId }),
    });
  },

  compareResults(params: {
    query: string;
    items: UniversalSearchResult[];
    criteria?: string;
  }): Promise<SearchComparisonResult> {
    return apiJson<SearchComparisonResult>('/api/search/compare', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  summarizeResults(params: {
    query: string;
    items: UniversalSearchResult[];
    focus?: string;
  }): Promise<{ summaryMarkdown: string; citationsCount: number }> {
    return apiJson('/api/search/summarize', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  saveToKnowledgeVault(params: {
    title: string;
    query: string;
    summaryMarkdown: string;
    results?: UniversalSearchResult[];
    comparison?: SearchComparisonResult | null;
    collectionId?: number | null;
  }): Promise<{ saved: boolean; document: { id: number; title: string; chunkCount: number } }> {
    return apiJson('/api/search/save-to-vault', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  getSearchHistory(): Promise<{ history: SearchHistoryEntry[] }> {
    return apiJson('/api/search/history');
  },

  deleteSearchHistoryItem(id: string): Promise<{ deleted: boolean }> {
    return apiJson(`/api/search/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  getExtendedPlatformStatus(googleAccessToken?: string | null): Promise<ExtendedPlatformStatus> {
    return apiJson('/api/platforms/status', {
      headers: googleAccessToken ? { 'x-google-access-token': googleAccessToken } : undefined,
    });
  },

  getMetaAuthUrl(): Promise<{ configured: boolean; authUrl?: string; redirectUri: string; reason?: string }> {
    return apiJson('/api/platforms/meta/auth-url');
  },

  disconnectMeta(): Promise<{ disconnected: boolean }> {
    return apiJson('/api/platforms/meta/disconnect', { method: 'POST' });
  },

  analyzeMood(params: { text: string; isError?: boolean; useModel?: boolean }): Promise<MoodAnalysisResult> {
    return apiJson('/api/personality/analyze-mood', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  executeUnifiedCommand(params: {
    command: string;
    collectionId?: number | null;
    previousContext?: string;
    source?: 'text' | 'voice';
    googleAccessToken?: string | null;
  }): Promise<UnifiedCommandResponse> {
    const { googleAccessToken, ...body } = params;
    return apiJson<UnifiedCommandResponse>('/api/command/execute', {
      method: 'POST',
      headers: googleAccessToken ? { 'x-google-access-token': googleAccessToken } : undefined,
      body: JSON.stringify(body),
    });
  },

  confirmUnifiedCommandAction(params: {
    toolName: string;
    proposedArgs: Record<string, unknown>;
    googleAccessToken?: string | null;
  }): Promise<{ result: { success: boolean; summary: string; data: Record<string, unknown>; error?: string } }> {
    const { googleAccessToken, ...body } = params;
    return apiJson('/api/command/confirm-action', {
      method: 'POST',
      headers: googleAccessToken ? { 'x-google-access-token': googleAccessToken } : undefined,
      body: JSON.stringify(body),
    });
  },

  getCapabilitiesRegistry(googleAccessToken?: string | null): Promise<{
    capabilities: Array<{
      name: string;
      displayName: string;
      description: string;
      category: string;
      riskTier: 'LOW RISK' | 'MEDIUM RISK' | 'HIGH RISK';
      availabilityStatus: string;
      available: boolean;
      requirementReason: string;
      verificationMethod: string;
    }>;
  }> {
    return apiJson('/api/capabilities/registry', {
      headers: googleAccessToken ? { 'x-google-access-token': googleAccessToken } : undefined,
    });
  },

  listDeliverables(): Promise<{ deliverables: import('../types/database').GeneratedDeliverableMeta[] }> {
    return apiJson('/api/deliverables');
  },

  // === Official YouTube Channel Studio, Analytics & Monetization Assistant ===
  getYouTubeChannelOverview(googleAccessToken: string | null): Promise<{ channel: YouTubeChannelOverview }> {
    return apiJson('/api/youtube/channel', {
      headers: googleAccessToken ? { 'X-Google-Access-Token': googleAccessToken } : undefined,
    });
  },

  getYouTubeStudioDashboard(
    googleAccessToken: string | null,
    days = 28
  ): Promise<{
    channel: YouTubeChannelOverview;
    videos: YouTubeStudioVideo[];
    analytics: YouTubeAnalyticsReport;
    ypp: YppEligibilityStatus;
  }> {
    return apiJson(`/api/youtube/analytics?days=${encodeURIComponent(String(days))}`, {
      headers: googleAccessToken ? { 'X-Google-Access-Token': googleAccessToken } : undefined,
    });
  },

  listYouTubePlaylists(googleAccessToken: string | null): Promise<{ playlists: YouTubePlaylistItem[] }> {
    return apiJson('/api/youtube/playlists', {
      headers: googleAccessToken ? { 'X-Google-Access-Token': googleAccessToken } : undefined,
    });
  },

  createYouTubePlaylist(
    googleAccessToken: string | null,
    payload: { title: string; description?: string; privacyStatus?: 'public' | 'unlisted' | 'private'; confirmed: boolean }
  ): Promise<{ playlist: YouTubePlaylistItem }> {
    return apiJson('/api/youtube/playlists', {
      method: 'POST',
      headers: googleAccessToken ? { 'X-Google-Access-Token': googleAccessToken } : undefined,
      body: JSON.stringify(payload),
    });
  },

  updateYouTubeVideoMetadata(
    googleAccessToken: string | null,
    videoId: string,
    payload: {
      title?: string;
      description?: string;
      tags?: string[];
      privacyStatus?: 'public' | 'unlisted' | 'private';
      confirmed: boolean;
    }
  ): Promise<{ video: YouTubeStudioVideo }> {
    return apiJson(`/api/youtube/videos/${encodeURIComponent(videoId)}`, {
      method: 'PATCH',
      headers: googleAccessToken ? { 'X-Google-Access-Token': googleAccessToken } : undefined,
      body: JSON.stringify(payload),
    });
  },

  generateYouTubeStrategy(
    googleAccessToken: string | null,
    focusTopic?: string
  ): Promise<{ guidance: YouTubeCreatorGuidance; ypp: YppEligibilityStatus }> {
    return apiJson('/api/youtube/strategy', {
      method: 'POST',
      headers: googleAccessToken ? { 'X-Google-Access-Token': googleAccessToken } : undefined,
      body: JSON.stringify({ focusTopic }),
    });
  },
};

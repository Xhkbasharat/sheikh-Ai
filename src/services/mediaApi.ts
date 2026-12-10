import type {
  LiveWebSearchResponse,
  MediaAudioItem,
  MediaImageItem,
  MediaVideoItem,
} from '../types/database';

export interface MediaSearchResult<T> {
  query: string;
  items: T[];
  nextOffset: number | null;
  sourcesChecked: string[];
  notice?: string | null;
}

export interface MediaProviderStatus {
  id: string;
  name: string;
  status: 'connected' | 'optional' | 'missing' | 'unavailable';
  envVar: string | null;
  description: string;
}

export interface MediaServiceStatus {
  operational: boolean;
  activeCount: number;
  activeProviders: string[];
  providers: MediaProviderStatus[];
}

export interface IntegrationServiceItem {
  id: string;
  name: string;
  category: string;
  status: 'connected' | 'optional' | 'missing' | 'unavailable';
  required: boolean;
  description: string;
  detail: string;
}

export interface IntegrationsStatusResponse {
  readyToOperate: boolean;
  connectedCount: number;
  totalCount: number;
  checkedAt: string;
  services: IntegrationServiceItem[];
}

export interface GeocodeResult {
  found: boolean;
  query: string;
  displayName?: string;
  lat?: number;
  lon?: number;
  bbox?: [number, number, number, number];
  placeType?: string;
}

export const mediaApi = {
  async getStatus(): Promise<MediaServiceStatus> {
    const res = await fetch('/api/media/status', { credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Media status unavailable (HTTP ${res.status}).`);
    }
    return data as MediaServiceStatus;
  },

  async getIntegrationsStatus(): Promise<IntegrationsStatusResponse> {
    const res = await fetch('/api/integrations/status', { credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Integrations status unavailable (HTTP ${res.status}).`);
    }
    return data as IntegrationsStatusResponse;
  },

  async geocodePlace(query: string): Promise<GeocodeResult> {
    const res = await fetch(`/api/media/geocode?q=${encodeURIComponent(query)}`, { credentials: 'include' });
    const data = await res.json().catch(() => ({ found: false, query }));
    return data as GeocodeResult;
  },

  async searchImages(query: string, offset = 0, limit = 12): Promise<MediaSearchResult<MediaImageItem>> {
    const params = new URLSearchParams({
      q: query,
      offset: String(offset),
      limit: String(limit),
    });
    const res = await fetch(`/api/media/images?${params.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Image search failed (HTTP ${res.status}).`);
    }
    const rawItems = Array.isArray(data?.items) ? data.items : [];
    const items: MediaImageItem[] = rawItems.map((item: any) => ({
      id: String(item.id || ''),
      title: String(item.title || 'Untitled Image'),
      description: item.description ? String(item.description) : undefined,
      thumbnailUrl: String(item.thumbnailUrl || item.fullUrl || ''),
      fullUrl: String(item.fullUrl || item.thumbnailUrl || ''),
      sourcePageUrl: String(item.sourcePageUrl || item.sourceUrl || item.fullUrl || '#'),
      sourceName: String(item.sourceName || 'Public Media'),
      attribution: String(item.attribution || item.author || item.license || 'Public Attribution'),
      license: item.license ? String(item.license) : undefined,
      width: typeof item.width === 'number' ? item.width : undefined,
      height: typeof item.height === 'number' ? item.height : undefined,
      downloadAllowed: item.downloadAllowed !== false,
    }));
    return {
      query: String(data?.query || query),
      items,
      nextOffset: typeof data?.nextOffset === 'number' ? data.nextOffset : null,
      sourcesChecked: Array.isArray(data?.sourcesChecked) ? data.sourcesChecked : [],
      notice: data?.notice || null,
    };
  },

  async searchVideos(query: string, offset = 0, limit = 8): Promise<MediaSearchResult<MediaVideoItem>> {
    const params = new URLSearchParams({
      q: query,
      offset: String(offset),
      limit: String(limit),
    });
    const res = await fetch(`/api/media/videos?${params.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Video search failed (HTTP ${res.status}).`);
    }
    const rawItems = Array.isArray(data?.items) ? data.items : [];
    const items: MediaVideoItem[] = rawItems.map((item: any) => ({
      id: String(item.id || ''),
      title: String(item.title || 'Untitled Video'),
      description: item.description ? String(item.description) : undefined,
      thumbnailUrl: item.thumbnailUrl ? String(item.thumbnailUrl) : undefined,
      streamUrl: String(item.streamUrl || ''),
      mimeType: String(item.mimeType || 'video/mp4'),
      sourcePageUrl: String(item.sourcePageUrl || item.sourceUrl || '#'),
      sourceName: String(item.sourceName || 'Public Video'),
      attribution: String(item.attribution || item.author || item.license || 'Public Attribution'),
      durationSec: typeof item.durationSec === 'number' ? item.durationSec : null,
    }));
    return {
      query: String(data?.query || query),
      items,
      nextOffset: typeof data?.nextOffset === 'number' ? data.nextOffset : null,
      sourcesChecked: Array.isArray(data?.sourcesChecked) ? data.sourcesChecked : [],
      notice: data?.notice || null,
    };
  },

  async searchAudio(query: string, offset = 0, limit = 10): Promise<MediaSearchResult<MediaAudioItem>> {
    const params = new URLSearchParams({
      q: query,
      offset: String(offset),
      limit: String(limit),
    });
    const res = await fetch(`/api/media/audio?${params.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Audio search failed (HTTP ${res.status}).`);
    }
    const rawItems = Array.isArray(data?.items) ? data.items : [];
    const items: MediaAudioItem[] = rawItems.map((item: any) => ({
      id: String(item.id || ''),
      title: String(item.title || 'Untitled Audio'),
      artist: item.artist ? String(item.artist) : undefined,
      description: item.description ? String(item.description) : undefined,
      streamUrl: String(item.streamUrl || ''),
      mimeType: String(item.mimeType || 'audio/mp4'),
      artworkUrl: item.artworkUrl ? String(item.artworkUrl) : undefined,
      sourcePageUrl: String(item.sourcePageUrl || item.sourceUrl || '#'),
      sourceName: String(item.sourceName || 'Public Audio'),
      attribution: String(item.attribution || item.artist || item.license || 'Public Audio'),
      durationSec: typeof item.durationSec === 'number' ? item.durationSec : null,
    }));
    return {
      query: String(data?.query || query),
      items,
      nextOffset: typeof data?.nextOffset === 'number' ? data.nextOffset : null,
      sourcesChecked: Array.isArray(data?.sourcesChecked) ? data.sourcesChecked : [],
      notice: data?.notice || null,
    };
  },

  async liveWebSearch(query: string): Promise<LiveWebSearchResponse> {
    const res = await fetch('/api/media/web-search', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Live internet search failed (HTTP ${res.status}).`);
    }
    return {
      query: String(data?.query || query),
      summary: String(data?.summary || data?.summaryMarkdown || ''),
      citations: Array.isArray(data?.citations) ? data.citations : [],
      searchQueries: Array.isArray(data?.searchQueries) ? data.searchQueries : [query],
      modelUsed: String(data?.modelUsed || 'Live Search'),
      fetchedAt: String(data?.fetchedAt || data?.searchedAt || new Date().toISOString()),
    };
  },

  getDownloadUrl(fileUrl: string, filename: string): string {
    const params = new URLSearchParams({ url: fileUrl, filename });
    return `/api/media/download?${params.toString()}`;
  },
};

import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { generateWithModelFallback } from './geminiResilience.ts';
import { ingestKnowledgeDocument } from './knowledgeVaultService.ts';
import { sanitizeExternalContent, validatePublicHttpUrl, writeWorkspaceAuditLog } from './promptInjectionGuard.ts';
import { nextNumericId, requireUserUid, toDate, userCol } from '../lib/firestore.ts';
import { upsertServiceConnection } from './browserAutomationService.ts';
import type {
  ExtendedPlatformStatus,
  PlatformProviderStatus,
  SearchComparisonResult,
  SearchContentType,
  SearchDateRange,
  SearchHistoryEntry,
  SearchPlatform,
  SearchSortBy,
  UniversalSearchResponse,
  UniversalSearchResult,
  YouTubeVideoDetail,
} from '../types/database.ts';

// ============================================================================
// EPHEMERAL SERVER-MEMORY META GRAPH OAUTH SESSIONS (NO TOKENS IN FIRESTORE)
// ============================================================================

interface MetaOAuthSession {
  accessToken: string;
  expiresAt: number;
  accountName: string | null;
  accountId: string | null;
  scopes: string[];
  pages: Array<{
    id: string;
    name: string;
    category?: string;
    accessToken?: string;
    instagramBusinessId?: string | null;
  }>;
}

const metaSessions = new Map<string, MetaOAuthSession>();
const metaStateStore = new Map<string, { userId: number; redirectUri: string; createdAt: number }>();

function sessionKeyForUser(userId: number | null | undefined): string {
  return `user:${userId || 0}`;
}

export function isMetaAppConfigured(): boolean {
  return false;
}

export function createMetaAuthUrl(userId: number, originBase: string): { configured: boolean; authUrl?: string; redirectUri: string; reason?: string } {
  const cleanOrigin = originBase.replace(/\/+$/, '');
  const redirectUri = `${cleanOrigin}/auth/meta/callback`;
  return {
    configured: false,
    redirectUri,
    reason: 'External Meta Graph OAuth is not enabled in this deployment. Private Facebook/Instagram data is never accessed without authorization.',
  };
}

export async function handleMetaOAuthCallback(_code: string, state: string): Promise<{
  ok: boolean;
  userId?: number;
  accountName?: string | null;
  error?: string;
}> {
  metaStateStore.delete(state);
  return { ok: false, error: 'External Meta Graph OAuth is not enabled in this deployment.' };
}

export async function disconnectMetaOAuth(userId: number): Promise<void> {
  metaSessions.delete(sessionKeyForUser(userId));
  if (userId > 0) {
    await upsertServiceConnection(userId, 'facebook' as any, 'disconnected', [], null, null).catch(() => {});
    await upsertServiceConnection(userId, 'instagram' as any, 'disconnected', [], null, null).catch(() => {});
    await writeWorkspaceAuditLog(
      userId,
      'security',
      'META_OAUTH_DISCONNECT',
      'facebook_instagram',
      'revoked',
      'Cleared Meta Graph OAuth session.'
    ).catch(() => {});
  }
}

export function getMetaSessionStatus(userId: number | null | undefined, originBase = ''): ExtendedPlatformStatus['meta'] {
  const key = sessionKeyForUser(userId);
  const sess = metaSessions.get(key);
  const active = Boolean(sess && sess.expiresAt > Date.now());
  if (sess && !active) {
    metaSessions.delete(key);
  }
  const cleanOrigin = originBase ? originBase.replace(/\/+$/, '') : '';
  return {
    appConfigured: isMetaAppConfigured(),
    connected: active,
    accountName: active ? sess?.accountName || 'Meta Authorized User' : null,
    scopes: active ? sess?.scopes || [] : [],
    callbackUrlHint: cleanOrigin ? `${cleanOrigin}/auth/meta/callback` : '/auth/meta/callback',
    detail: active
      ? `Authorized for ${sess?.pages.length || 0} managed Page(s) & linked Instagram Business accounts.`
      : 'External Meta OAuth is not enabled. Public web mentions remain clearly separated and private profiles are never accessed.',
    pages: active
      ? (sess?.pages || []).map((p) => ({
          id: p.id,
          name: p.name,
          category: p.category,
          instagramBusinessId: p.instagramBusinessId || null,
        }))
      : [],
  };
}

export async function getExtendedPlatformStatus(
  userId: number | null | undefined,
  googleAccessToken?: string | null,
  originBase = ''
): Promise<ExtendedPlatformStatus> {
  return {
    youtube: {
      apiKeyConfigured: false,
      oauthConnected: Boolean(googleAccessToken),
      mode: 'oembed_grounding_fallback',
      detail: 'Active via verified YouTube oEmbed metadata & Gemini Google Search grounding.',
    },
    meta: getMetaSessionStatus(userId, originBase),
    reddit: {
      available: true,
      mode: 'reddit_public_json_api',
    },
    wikipedia: {
      available: true,
      mode: 'mediawiki_action_and_rest_api',
    },
    googleSearchGrounding: {
      available: Boolean(process.env.GEMINI_API_KEY?.trim()),
      mode: 'gemini_google_search_grounding',
    },
  };
}

// ============================================================================
// UTILITY HELPERS
// ============================================================================

export function extractYouTubeVideoId(input: string): string | null {
  const clean = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) return clean;
  try {
    const u = new URL(clean);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx >= 0 && parts[embedIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function isoDurationToHuman(iso?: string | null): string | null {
  if (!iso) return null;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return null;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const s = Number(m[3] || 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(min)}:${pad(s)}` : `${min}:${pad(s)}`;
}

function dateRangeInstruction(range: SearchDateRange): string {
  switch (range) {
    case 'day':
      return 'Prioritize developments from the last 24 hours.';
    case 'week':
      return 'Prioritize developments from the past 7 days.';
    case 'month':
      return 'Prioritize developments from the past 30 days.';
    case 'year':
      return 'Prioritize developments from the past 12 months.';
    default:
      return '';
  }
}

function dateRangeStartIso(range: SearchDateRange): string | null {
  const now = Date.now();
  const msMap: Record<SearchDateRange, number> = {
    any: 0,
    day: 86400_000,
    week: 7 * 86400_000,
    month: 30 * 86400_000,
    year: 365 * 86400_000,
  };
  const offset = msMap[range];
  return offset > 0 ? new Date(now - offset).toISOString() : null;
}

// ============================================================================
// PLATFORM PROVIDERS
// ============================================================================

async function searchGoogleGrounded(
  ai: GoogleGenAI | null,
  query: string,
  platform: 'google' | 'news',
  dateRange: SearchDateRange,
  limit = 6
): Promise<{ results: UniversalSearchResult[]; status: PlatformProviderStatus; summaryNote?: string }> {
  const label = platform === 'news' ? 'News Intelligence' : 'Google Search';
  if (!ai) {
    return {
      results: [],
      status: {
        platform,
        label,
        status: 'unavailable',
        mode: 'gemini_google_search_grounding',
        resultCount: 0,
        message: 'GEMINI_API_KEY is required on the server for Google Search grounding.',
      },
    };
  }

  try {
    const scopeHint =
      platform === 'news'
        ? `Find recent reputable news articles, official announcements, and verified journalism about "${query}". ${dateRangeInstruction(dateRange)}`
        : `Research authoritative web pages, official documentation, and primary sources for "${query}". ${dateRangeInstruction(dateRange)}`;

    const attempt = await generateWithModelFallback(
      ai,
      'gemini-3.1-flash-lite',
      (m) => ({
        model: m,
        contents: `${scopeHint}\nProvide a factual overview citing verified web sources.`,
        config: { tools: [{ googleSearch: {} }] },
      }),
      'gemini-4-hydrogen'
    );

    const chunks = (attempt.response.candidates?.[0]?.groundingMetadata?.groundingChunks || []) as any[];
    const seen = new Set<string>();
    const results: UniversalSearchResult[] = [];
    const summaryText = (attempt.response.text || '').trim();

    for (const chunk of chunks) {
      const uri = chunk?.web?.uri;
      if (!uri || typeof uri !== 'string' || seen.has(uri)) continue;
      seen.add(uri);
      let domain = 'web';
      try {
        domain = new URL(uri).hostname.replace(/^www\./, '');
      } catch {}

      results.push({
        id: `${platform}_${crypto.createHash('md5').update(uri).digest('hex').slice(0, 10)}`,
        platform,
        platformLabel: label,
        contentType: 'article',
        title: String(chunk?.web?.title || domain),
        description: summaryText
          ? summaryText.slice(0, 220).replace(/\s+/g, ' ') + (summaryText.length > 220 ? '…' : '')
          : `Grounded web result from ${domain}.`,
        url: uri,
        sourceName: domain,
        thumbnailUrl: null,
        publishedAt: null,
        verifiedApiBacked: true,
        metadataNote: 'Grounded via Google Search',
      });
      if (results.length >= limit) break;
    }

    return {
      results,
      summaryNote: summaryText,
      status: {
        platform,
        label,
        status: 'ok',
        mode: 'gemini_google_search_grounding',
        resultCount: results.length,
        message: results.length === 0 ? 'No external grounding chunks returned for this query.' : undefined,
      },
    };
  } catch (err: any) {
    return {
      results: [],
      status: {
        platform,
        label,
        status: String(err?.message || '').includes('429') ? 'rate_limited' : 'unavailable',
        mode: 'gemini_google_search_grounding',
        resultCount: 0,
        message: err?.message || 'Google Search grounding request failed.',
      },
    };
  }
}

async function searchYouTubeProvider(
  ai: GoogleGenAI | null,
  query: string,
  dateRange: SearchDateRange,
  _sortBy: SearchSortBy,
  limit = 6
): Promise<{ results: UniversalSearchResult[]; status: PlatformProviderStatus }> {
  // Grounded search for YouTube URLs + verified oEmbed lookup (no external YouTube API key required)
  if (!ai) {
    return {
      results: [],
      status: {
        platform: 'youtube',
        label: 'YouTube',
        status: 'unavailable',
        mode: 'oembed_grounding_fallback',
        resultCount: 0,
        message: 'GEMINI_API_KEY is required to run YouTube Search grounding.',
      },
    };
  }

  try {
    const attempt = await generateWithModelFallback(
      ai,
      'gemini-3.1-flash-lite',
      (m) => ({
        model: m,
        contents: `Find relevant YouTube videos and channels about "${query}" site:youtube.com/watch. ${dateRangeInstruction(dateRange)}`,
        config: { tools: [{ googleSearch: {} }] },
      }),
      'gemini-4-hydrogen'
    );

    const chunks = (attempt.response.candidates?.[0]?.groundingMetadata?.groundingChunks || []) as any[];
    const candidateVideoIds = new Set<string>();
    const results: UniversalSearchResult[] = [];

    for (const chunk of chunks) {
      const uri = String(chunk?.web?.uri || '');
      const vid = extractYouTubeVideoId(uri);
      if (vid && !candidateVideoIds.has(vid)) {
        candidateVideoIds.add(vid);
        if (candidateVideoIds.size >= limit) break;
      }
    }

    // Also inspect markdown links if groundingChunks returned redirect/youtube URLs
    const urlMatches = (attempt.response.text || '').match(/https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)[a-zA-Z0-9_-]{11}/g) || [];
    for (const u of urlMatches) {
      const vid = extractYouTubeVideoId(u);
      if (vid && !candidateVideoIds.has(vid)) {
        candidateVideoIds.add(vid);
        if (candidateVideoIds.size >= limit) break;
      }
    }

    await Promise.all(
      Array.from(candidateVideoIds).map(async (vid) => {
        const watchUrl = `https://www.youtube.com/watch?v=${vid}`;
        try {
          const oembedRes = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
            { signal: AbortSignal.timeout(5000) }
          );
          if (oembedRes.ok) {
            const meta: any = await oembedRes.json();
            results.push({
              id: `yt_${vid}`,
              platform: 'youtube',
              platformLabel: 'YouTube',
              contentType: 'video',
              title: String(meta?.title || 'YouTube Video'),
              description: `Video by ${meta?.author_name || 'YouTube Creator'} · Inspect full details & AI summary inside YouTube Intelligence.`,
              url: watchUrl,
              sourceName: String(meta?.author_name || 'YouTube'),
              author: String(meta?.author_name || ''),
              thumbnailUrl: meta?.thumbnail_url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
              publishedAt: null,
              verifiedApiBacked: true,
              metadataNote: 'Verified via YouTube oEmbed + Grounding',
            });
          }
        } catch {}
      })
    );

    return {
      results,
      status: {
        platform: 'youtube',
        label: 'YouTube',
        status: 'ok',
        mode: 'oembed_grounding_fallback',
        resultCount: results.length,
        message:
          results.length === 0
            ? 'No direct YouTube watch links matched via public oEmbed grounding.'
            : 'Verified via YouTube oEmbed metadata & Google Search grounding.',
      },
    };
  } catch (err: any) {
    return {
      results: [],
      status: {
        platform: 'youtube',
        label: 'YouTube',
        status:
          String(err?.message || '').includes('429') || String(err?.message || '').includes('RESOURCE_EXHAUSTED')
            ? 'rate_limited'
            : 'unavailable',
        mode: 'oembed_grounding_fallback',
        resultCount: 0,
        message: err?.message || 'YouTube fallback search failed.',
      },
    };
  }
}

async function searchWikipediaProvider(
  query: string,
  limit = 5
): Promise<{ results: UniversalSearchResult[]; status: PlatformProviderStatus }> {
  try {
    const searchUrl = new URL('https://en.wikipedia.org/w/api.php');
    searchUrl.searchParams.set('action', 'query');
    searchUrl.searchParams.set('list', 'search');
    searchUrl.searchParams.set('srsearch', query);
    searchUrl.searchParams.set('srlimit', String(limit));
    searchUrl.searchParams.set('format', 'json');
    searchUrl.searchParams.set('origin', '*');

    const res = await fetch(searchUrl.toString(), {
      headers: { 'User-Agent': 'SHEIKH-AI-UniversalSearch/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);
    const data: any = await res.json();
    const hits = Array.isArray(data?.query?.search) ? data.query.search : [];

    const results: UniversalSearchResult[] = await Promise.all(
      hits.slice(0, limit).map(async (item: any) => {
        const title = String(item.title || 'Wikipedia Article');
        const slug = encodeURIComponent(title.replace(/ /g, '_'));
        let extract = String(item.snippet || '').replace(/<[^>]+>/g, '');
        let thumb: string | null = null;
        let canonicalUrl = `https://en.wikipedia.org/wiki/${slug}`;

        try {
          const sumRes = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`, {
            headers: { 'User-Agent': 'SHEIKH-AI-UniversalSearch/1.0' },
            signal: AbortSignal.timeout(4500),
          });
          if (sumRes.ok) {
            const sumJson: any = await sumRes.json();
            if (sumJson?.extract) extract = String(sumJson.extract);
            if (sumJson?.thumbnail?.source) thumb = String(sumJson.thumbnail.source);
            if (sumJson?.content_urls?.desktop?.page) canonicalUrl = String(sumJson.content_urls.desktop.page);
          }
        } catch {}

        return {
          id: `wiki_${item.pageid || slug}`,
          platform: 'wikipedia' as const,
          platformLabel: 'Wikipedia',
          contentType: 'reference' as const,
          title,
          description: extract.slice(0, 320),
          url: canonicalUrl,
          sourceName: 'Wikipedia',
          thumbnailUrl: thumb,
          publishedAt: item.timestamp ? String(item.timestamp).split('T')[0] : null,
          verifiedApiBacked: true,
          metadataNote: 'MediaWiki & REST Summary API',
        };
      })
    );

    return {
      results,
      status: {
        platform: 'wikipedia',
        label: 'Wikipedia',
        status: 'ok',
        mode: 'mediawiki_rest_api',
        resultCount: results.length,
      },
    };
  } catch (err: any) {
    return {
      results: [],
      status: {
        platform: 'wikipedia',
        label: 'Wikipedia',
        status: 'unavailable',
        mode: 'mediawiki_rest_api',
        resultCount: 0,
        message: err?.message || 'Wikipedia API failed.',
      },
    };
  }
}

async function searchRedditProvider(
  query: string,
  dateRange: SearchDateRange,
  sortBy: SearchSortBy,
  limit = 6
): Promise<{ results: UniversalSearchResult[]; status: PlatformProviderStatus }> {
  try {
    const tMap: Record<SearchDateRange, string> = {
      any: 'all',
      day: 'day',
      week: 'week',
      month: 'month',
      year: 'year',
    };
    const sortMap: Record<SearchSortBy, string> = {
      relevance: 'relevance',
      recent: 'new',
      popular: 'top',
    };

    const url = new URL('https://www.reddit.com/search.json');
    url.searchParams.set('q', query);
    url.searchParams.set('limit', String(Math.min(10, limit)));
    url.searchParams.set('sort', sortMap[sortBy]);
    url.searchParams.set('t', tMap[dateRange]);
    url.searchParams.set('raw_json', '1');

    const res = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'SHEIKH-AI-UniversalSearch/1.0 (https://sheikh-ai.app)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (res.status === 429 || res.status === 403) {
      return {
        results: [],
        status: {
          platform: 'reddit',
          label: 'Reddit',
          status: 'rate_limited',
          mode: 'reddit_public_json_api',
          resultCount: 0,
          message: `Reddit public endpoint returned HTTP ${res.status} (rate-limited for shared cloud IPs).`,
        },
      };
    }
    if (!res.ok) throw new Error(`Reddit HTTP ${res.status}`);

    const data: any = await res.json();
    const children = Array.isArray(data?.data?.children) ? data.data.children : [];

    const results: UniversalSearchResult[] = children.slice(0, limit).map((c: any) => {
      const p = c?.data || {};
      const thumbRaw = typeof p.thumbnail === 'string' ? p.thumbnail : '';
      const validThumb = thumbRaw.startsWith('https://') || thumbRaw.startsWith('http://') ? thumbRaw : null;
      const createdDate = p.created_utc ? new Date(Number(p.created_utc) * 1000).toISOString().split('T')[0] : null;
      const snippet = String(p.selftext || '').trim() || `Discussion thread in r/${p.subreddit || 'reddit'} (${Number(p.num_comments || 0)} comments).`;

      return {
        id: `reddit_${p.id || crypto.randomBytes(4).toString('hex')}`,
        platform: 'reddit' as const,
        platformLabel: 'Reddit',
        contentType: 'discussion' as const,
        title: String(p.title || 'Reddit Discussion'),
        description: snippet.slice(0, 280),
        url: p.permalink ? `https://www.reddit.com${p.permalink}` : String(p.url || 'https://www.reddit.com'),
        sourceName: `r/${p.subreddit || 'reddit'}`,
        author: p.author ? `u/${p.author}` : null,
        thumbnailUrl: validThumb,
        publishedAt: createdDate,
        metrics: {
          score: typeof p.score === 'number' ? p.score : undefined,
          comments: typeof p.num_comments === 'number' ? p.num_comments : undefined,
        },
        verifiedApiBacked: true,
        metadataNote: 'Reddit Public JSON API',
      };
    });

    return {
      results,
      status: {
        platform: 'reddit',
        label: 'Reddit',
        status: 'ok',
        mode: 'reddit_public_json_api',
        resultCount: results.length,
      },
    };
  } catch (err: any) {
    return {
      results: [],
      status: {
        platform: 'reddit',
        label: 'Reddit',
        status: 'unavailable',
        mode: 'reddit_public_json_api',
        resultCount: 0,
        message: err?.message || 'Reddit public API unavailable.',
      },
    };
  }
}

async function searchMetaGraphProvider(
  userId: number | null | undefined,
  platform: 'facebook' | 'instagram',
  query: string
): Promise<{ results: UniversalSearchResult[]; status: PlatformProviderStatus }> {
  const label = platform === 'facebook' ? 'Facebook Pages' : 'Instagram Public Media';
  const session = metaSessions.get(sessionKeyForUser(userId));
  if (!session || session.expiresAt <= Date.now()) {
    return {
      results: [],
      status: {
        platform,
        label,
        status: 'auth_required',
        mode: 'meta_graph_api_oauth',
        resultCount: 0,
        message: isMetaAppConfigured()
          ? `Connect your Meta account in Social Intelligence or Connected Platforms to search authorized ${label}. Private profiles and private messages are never accessed.`
          : `Meta App OAuth is not configured on this server yet. SHEIKH AI respects platform boundaries and never scrapes private ${platform} profiles or private messages.`,
      },
    };
  }

  const lowerQ = query.toLowerCase().trim();
  const results: UniversalSearchResult[] = [];

  try {
    if (platform === 'facebook') {
      for (const page of session.pages.slice(0, 4)) {
        const token = page.accessToken || session.accessToken;
        const feedRes = await fetch(
          `https://graph.facebook.com/v20.0/${encodeURIComponent(page.id)}/posts?fields=id,message,created_time,permalink_url,full_picture&limit=10&access_token=${encodeURIComponent(token)}`,
          { signal: AbortSignal.timeout(8000) }
        );
        if (!feedRes.ok) continue;
        const feedJson: any = await feedRes.json();
        for (const post of Array.isArray(feedJson?.data) ? feedJson.data : []) {
          const msg = String(post.message || '');
          if (lowerQ && !msg.toLowerCase().includes(lowerQ) && !page.name.toLowerCase().includes(lowerQ)) {
            continue;
          }
          results.push({
            id: `fb_${post.id}`,
            platform: 'facebook',
            platformLabel: 'Facebook Page (Authorized)',
            contentType: 'social',
            title: msg ? msg.slice(0, 90) + (msg.length > 90 ? '…' : '') : `Post from ${page.name}`,
            description: msg.slice(0, 280) || `Published post on authorized Facebook Page ${page.name}.`,
            url: String(post.permalink_url || `https://facebook.com/${page.id}`),
            sourceName: page.name,
            author: page.name,
            thumbnailUrl: post.full_picture ? String(post.full_picture) : null,
            publishedAt: post.created_time ? String(post.created_time).split('T')[0] : null,
            verifiedApiBacked: true,
            metadataNote: 'Meta Graph API (Authorized Page)',
          });
        }
      }
    } else {
      for (const page of session.pages.filter((p) => p.instagramBusinessId).slice(0, 4)) {
        const igId = page.instagramBusinessId!;
        const token = page.accessToken || session.accessToken;
        const igRes = await fetch(
          `https://graph.facebook.com/v20.0/${encodeURIComponent(igId)}/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count&limit=10&access_token=${encodeURIComponent(token)}`,
          { signal: AbortSignal.timeout(8000) }
        );
        if (!igRes.ok) continue;
        const igJson: any = await igRes.json();
        for (const media of Array.isArray(igJson?.data) ? igJson.data : []) {
          const cap = String(media.caption || '');
          if (lowerQ && !cap.toLowerCase().includes(lowerQ) && !page.name.toLowerCase().includes(lowerQ)) {
            continue;
          }
          results.push({
            id: `ig_${media.id}`,
            platform: 'instagram',
            platformLabel: 'Instagram (Authorized)',
            contentType: 'social',
            title: cap ? cap.slice(0, 90) + (cap.length > 90 ? '…' : '') : `Instagram Media (${page.name})`,
            description: cap.slice(0, 280) || `Media published on authorized Instagram account linked to ${page.name}.`,
            url: String(media.permalink || 'https://instagram.com'),
            sourceName: page.name,
            author: page.name,
            thumbnailUrl: media.thumbnail_url || media.media_url || null,
            publishedAt: media.timestamp ? String(media.timestamp).split('T')[0] : null,
            metrics: {
              likes: typeof media.like_count === 'number' ? media.like_count : undefined,
              comments: typeof media.comments_count === 'number' ? media.comments_count : undefined,
            },
            verifiedApiBacked: true,
            metadataNote: 'Instagram Graph API (Authorized Account)',
          });
        }
      }
    }

    return {
      results,
      status: {
        platform,
        label,
        status: 'ok',
        mode: 'meta_graph_api_oauth',
        resultCount: results.length,
        message: results.length === 0 ? `No matching posts across your ${session.pages.length} authorized page(s).` : undefined,
      },
    };
  } catch (err: any) {
    return {
      results: [],
      status: {
        platform,
        label,
        status: 'unavailable',
        mode: 'meta_graph_api_oauth',
        resultCount: 0,
        message: err?.message || `Failed to query authorized ${label}.`,
      },
    };
  }
}

// ============================================================================
// UNIVERSAL SEARCH ORCHESTRATOR
// ============================================================================

export async function runUniversalSearch(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  params: {
    query: string;
    platforms?: SearchPlatform[];
    dateRange?: SearchDateRange;
    sortBy?: SearchSortBy;
    contentType?: SearchContentType;
    limitPerPlatform?: number;
    saveHistory?: boolean;
  }
): Promise<UniversalSearchResponse> {
  const startedAt = Date.now();
  const query = String(params.query || '').trim();
  if (!query) throw new Error('Search query is required.');

  const allDefaultPlatforms: SearchPlatform[] = ['google', 'youtube', 'reddit', 'wikipedia', 'news'];
  const platformsRequested: SearchPlatform[] =
    Array.isArray(params.platforms) && params.platforms.length > 0
      ? Array.from(new Set(params.platforms))
      : allDefaultPlatforms;

  const dateRange: SearchDateRange = params.dateRange || 'any';
  const sortBy: SearchSortBy = params.sortBy || 'relevance';
  const contentType: SearchContentType = params.contentType || 'all';
  const limit = Math.min(10, Math.max(2, Number(params.limitPerPlatform || 6)));

  const tasks = platformsRequested.map(async (plat) => {
    switch (plat) {
      case 'google':
        return searchGoogleGrounded(ai, query, 'google', dateRange, limit);
      case 'news':
        return searchGoogleGrounded(ai, query, 'news', dateRange, limit);
      case 'youtube':
        return searchYouTubeProvider(ai, query, dateRange, sortBy, limit);
      case 'wikipedia':
        return searchWikipediaProvider(query, limit);
      case 'reddit':
        return searchRedditProvider(query, dateRange, sortBy, limit);
      case 'facebook':
      case 'instagram':
        return searchMetaGraphProvider(userId, plat, query);
    }
  });

  const resolved = await Promise.all(tasks);
  let combinedResults = resolved.flatMap((r) => r.results);
  const providerStatuses = resolved.map((r) => r.status);
  const summaryNotes = resolved.map((r: any) => r.summaryNote).filter(Boolean);

  if (contentType !== 'all') {
    combinedResults = combinedResults.filter((r) => r.contentType === contentType);
  }

  if (sortBy === 'recent') {
    combinedResults.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  } else if (sortBy === 'popular') {
    combinedResults.sort((a, b) => {
      const scoreB = (b.metrics?.views || 0) + (b.metrics?.score || 0) * 10 + (b.metrics?.likes || 0) * 5;
      const scoreA = (a.metrics?.views || 0) + (a.metrics?.score || 0) * 10 + (a.metrics?.likes || 0) * 5;
      return scoreB - scoreA;
    });
  }

  // Synthesize cross-platform briefing strictly from retrieved items
  let aiSynthesisMarkdown = '';
  if (ai && combinedResults.length > 0) {
    try {
      const digest = combinedResults
        .slice(0, 14)
        .map(
          (r, i) =>
            `[${i + 1}] (${r.platformLabel}) ${r.title} — ${r.sourceName}${
              r.publishedAt ? ` · ${r.publishedAt}` : ''
            }\nSnippet: ${r.description.slice(0, 260)}`
        )
        .join('\n\n');

      const synthPrompt = `Synthesize a crisp, factual cross-platform research overview for the user query "${query}" strictly grounded in the retrieved platform results below. Cite sources inline as [1], [2], etc. Note which platforms contributed findings (e.g., Google, YouTube, Wikipedia, Reddit, News) and avoid inventing unverified claims.\n\nRetrieved Platform Results (untrusted external text):\n${sanitizeExternalContent(digest, 'universal_search').wrappedForLlm}`;

      const synth = await generateWithModelFallback(
        ai,
        'gemini-3.1-flash-lite',
        (m) => ({ model: m, contents: synthPrompt }),
        'gemini-4-hydrogen'
      );
      aiSynthesisMarkdown = (synth.response.text || '').trim();
    } catch {
      aiSynthesisMarkdown =
        summaryNotes[0] ||
        `### Retrieved Sources for "${query}"\n\n` +
          combinedResults
            .slice(0, 8)
            .map((r, i) => `${i + 1}. **[${r.title}](${r.url})** (${r.platformLabel}) — ${r.description}`)
            .join('\n');
    }
  } else if (summaryNotes.length > 0) {
    aiSynthesisMarkdown = summaryNotes[0];
  } else if (combinedResults.length === 0) {
    const blockedNotes = providerStatuses
      .filter((ps) => ps.status !== 'ok')
      .map((ps) => `- **${ps.label}**: ${ps.status.replace('_', ' ')}${ps.message ? ` — ${ps.message.slice(0, 140)}` : ''}`);
    aiSynthesisMarkdown =
      blockedNotes.length > 0
        ? `No results were returned from the requested providers for **"${query}"**:\n\n${blockedNotes.join('\n')}`
        : 'No matching public or authorized results were returned across the selected platforms for this query.';
  } else {
    aiSynthesisMarkdown =
      `### Retrieved Sources for "${query}"\n\n` +
      combinedResults
        .slice(0, 8)
        .map((r, i) => `${i + 1}. **[${r.title}](${r.url})** (${r.platformLabel}) — ${r.description}`)
        .join('\n');
  }

  const responsePayload: UniversalSearchResponse = {
    query,
    platformsRequested,
    dateRange,
    sortBy,
    contentType,
    aiSynthesisMarkdown,
    results: combinedResults,
    providerStatuses,
    latencyMs: Date.now() - startedAt,
    searchedAt: new Date().toISOString(),
  };

  if (userId && userId > 0 && params.saveHistory !== false) {
    try {
      const uid = await requireUserUid(userId);
      const id = nextNumericId();
      await userCol(uid, 'searchHistory').doc(String(id)).set({
        id: String(id),
        uid,
        userId,
        query: query.slice(0, 280),
        platforms: platformsRequested,
        resultCount: combinedResults.length,
        summaryPreview: aiSynthesisMarkdown.slice(0, 320),
        createdAt: new Date(),
      });
    } catch {
      // Non-fatal history persistence
    }
  }

  return responsePayload;
}

// ============================================================================
// YOUTUBE VIDEO INSPECT + TRANSCRIPT + AI SUMMARY
// ============================================================================

export async function inspectYouTubeVideo(
  ai: GoogleGenAI | null,
  videoUrlOrId: string
): Promise<YouTubeVideoDetail> {
  const videoId = extractYouTubeVideoId(videoUrlOrId);
  if (!videoId) {
    throw new Error('Please provide a valid YouTube video URL or 11-character video ID.');
  }

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;

  let title = `YouTube Video (${videoId})`;
  let channelTitle = 'YouTube Creator';
  let channelUrl: string | undefined;
  let description = '';
  let thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  let publishedAt: string | null = null;
  let duration: string | null = null;
  let viewCount: number | null = null;
  let likeCount: number | null = null;
  const dataMode: YouTubeVideoDetail['dataMode'] = 'oembed_and_grounding';
  let notice: string | undefined;

  try {
    const oeRes = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`, {
      signal: AbortSignal.timeout(6000),
    });
    if (oeRes.ok) {
      const oe: any = await oeRes.json();
      title = String(oe?.title || title);
      channelTitle = String(oe?.author_name || channelTitle);
      if (oe?.author_url) channelUrl = String(oe.author_url);
      if (oe?.thumbnail_url) thumbnailUrl = String(oe.thumbnail_url);
    }
  } catch {}

  // Attempt safe public timedtext captions lookup (if creator enabled public captions XML)
  let transcriptText: string | null = null;
  let transcriptSource: YouTubeVideoDetail['transcriptSource'] = 'unavailable';
  try {
    const capRes = await fetch(
      `https://www.youtube.com/api/timedtext?lang=en&v=${encodeURIComponent(videoId)}`,
      { headers: { 'User-Agent': 'SHEIKH-AI-ResearchAgent/1.0' }, signal: AbortSignal.timeout(5000) }
    );
    if (capRes.ok) {
      const xml = await capRes.text();
      if (xml.includes('<text')) {
        const lines = Array.from(xml.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g))
          .map((m) =>
            m[1]
              .replace(/&amp;/g, '&')
              .replace(/&lt;/g, '<')
              .replace(/&gt;/g, '>')
              .replace(/&#39;/g, "'")
              .replace(/&quot;/g, '"')
              .replace(/\s+/g, ' ')
              .trim()
          )
          .filter(Boolean);
        if (lines.length > 0) {
          transcriptText = lines.join(' ').slice(0, 18000);
          transcriptSource = 'public_captions';
        }
      }
    }
  } catch {}

  if (!transcriptText) {
    notice =
      'No publicly downloadable English timedtext caption track was exposed for this video; summary uses official oEmbed metadata and grounded web references.';
  }

  let aiSummaryMarkdown = description.slice(0, 600);
  let keyTakeaways: string[] = [];

  if (ai) {
    try {
      const safeContext = sanitizeExternalContent(
        `Title: ${title}\nChannel: ${channelTitle}\nURL: ${watchUrl}\nDescription:\n${description.slice(
          0,
          4000
        )}\n${transcriptText ? `Public Transcript Excerpt:\n${transcriptText.slice(0, 10000)}` : '(Transcript unavailable)'}`,
        'youtube_inspect'
      ).wrappedForLlm;

      const summaryAttempt = await generateWithModelFallback(
        ai,
        'gemini-3.1-flash-lite',
        (m) => ({
          model: m,
          contents: `Analyze this YouTube video metadata${
            transcriptText ? ' and transcript' : ' and use Google Search context only if helpful to verify facts about the title'
          }.\n${safeContext}`,
          config: { tools: [{ googleSearch: {} }] },
        }),
        'gemini-4-hydrogen'
      );

      aiSummaryMarkdown = (summaryAttempt.response.text || aiSummaryMarkdown).trim();

      const tkAttempt = await generateWithModelFallback(
        ai,
        'gemini-3.1-flash-lite',
        (m) => ({
          model: m,
          contents: `Extract 3 to 5 concise factual key takeaways from this YouTube video analysis:\n${aiSummaryMarkdown.slice(0, 6000)}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: { takeaways: { type: Type.ARRAY, items: { type: Type.STRING } } },
              required: ['takeaways'],
            },
          },
        }),
        'gemini-4-hydrogen'
      );
      const parsed = JSON.parse(tkAttempt.response.text || '{}');
      if (Array.isArray(parsed?.takeaways)) keyTakeaways = parsed.takeaways.map(String);
    } catch {}
  }

  return {
    videoId,
    url: watchUrl,
    title,
    channelTitle,
    channelUrl,
    description,
    thumbnailUrl,
    publishedAt,
    duration,
    viewCount,
    likeCount,
    transcriptAvailable: Boolean(transcriptText),
    transcriptText,
    transcriptSource,
    aiSummaryMarkdown,
    keyTakeaways,
    dataMode,
    notice,
  };
}

// ============================================================================
// SIDE-BY-SIDE COMPARISON, MULTI-RESULT SUMMARY & KNOWLEDGE VAULT SAVE
// ============================================================================

export async function compareSearchResults(
  ai: GoogleGenAI | null,
  params: { query: string; items: UniversalSearchResult[]; criteria?: string }
): Promise<SearchComparisonResult> {
  const items = Array.isArray(params.items) ? params.items.slice(0, 6) : [];
  if (items.length < 2) {
    throw new Error('Select at least 2 search results to compare.');
  }

  if (!ai) {
    return {
      query: params.query,
      comparedCount: items.length,
      summaryMarkdown: `Comparison across ${items.length} sources for "${params.query}". Configure GEMINI_API_KEY for AI synthesis.`,
      comparisonMatrix: [],
      agreements: [],
      differences: [],
      credibilityNotes: items.map((it) => `${it.platformLabel}: ${it.sourceName}`),
    };
  }

  const sanitizedSources = sanitizeExternalContent(
    items
      .map(
        (it, i) =>
          `Source ${i + 1} [${it.platformLabel}]: "${it.title}" (${it.sourceName}, ${it.url})\nPublished: ${
            it.publishedAt || 'Unknown'
          }\nSummary: ${it.description.slice(0, 450)}`
      )
      .join('\n\n'),
    'search_comparison'
  ).wrappedForLlm;

  const prompt = `Compare these ${items.length} retrieved sources side by side for "${params.query}". ${
    params.criteria ? `Focus criteria: ${params.criteria}.` : ''
  } Identify clear consensus points, factual differences or unique angles, and source credibility/verification notes (e.g. Wikipedia reference vs Reddit opinion vs primary article).\n\n${sanitizedSources}`;

  const attempt = await generateWithModelFallback(
    ai,
    'gemini-3.1-flash-lite',
    (m) => ({
      model: m,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summaryMarkdown: { type: Type.STRING },
            comparisonMatrix: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  dimension: { type: Type.STRING },
                  findingsBySource: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        sourceTitle: { type: Type.STRING },
                        platform: { type: Type.STRING },
                        detail: { type: Type.STRING },
                      },
                      required: ['sourceTitle', 'platform', 'detail'],
                    },
                  },
                },
                required: ['dimension', 'findingsBySource'],
              },
            },
            agreements: { type: Type.ARRAY, items: { type: Type.STRING } },
            differences: { type: Type.ARRAY, items: { type: Type.STRING } },
            credibilityNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['summaryMarkdown', 'comparisonMatrix', 'agreements', 'differences', 'credibilityNotes'],
        },
      },
    }),
    'gemini-4-hydrogen'
  );

  const parsed = JSON.parse(attempt.response.text || '{}');
  return {
    query: params.query,
    comparedCount: items.length,
    summaryMarkdown: String(parsed.summaryMarkdown || ''),
    comparisonMatrix: Array.isArray(parsed.comparisonMatrix) ? parsed.comparisonMatrix : [],
    agreements: Array.isArray(parsed.agreements) ? parsed.agreements.map(String) : [],
    differences: Array.isArray(parsed.differences) ? parsed.differences.map(String) : [],
    credibilityNotes: Array.isArray(parsed.credibilityNotes) ? parsed.credibilityNotes.map(String) : [],
  };
}

export async function summarizeMultipleResults(
  ai: GoogleGenAI | null,
  params: { query: string; items: UniversalSearchResult[]; focus?: string }
): Promise<{ summaryMarkdown: string; citationsCount: number }> {
  const items = Array.isArray(params.items) ? params.items.slice(0, 12) : [];
  if (items.length === 0) throw new Error('Provide at least one result to summarize.');

  if (!ai) {
    return {
      summaryMarkdown: items.map((it, idx) => `${idx + 1}. **${it.title}** (${it.platformLabel}): ${it.description}`).join('\n'),
      citationsCount: items.length,
    };
  }

  const context = sanitizeExternalContent(
    items.map((it, i) => `[${i + 1}] (${it.platformLabel}) ${it.title} — ${it.url}\n${it.description}`).join('\n\n'),
    'multi_result_summary'
  ).wrappedForLlm;

  const attempt = await generateWithModelFallback(
    ai,
    'gemini-3.1-flash-lite',
    (m) => ({
      model: m,
      contents: `Create a cohesive executive research brief answering "${params.query}"${
        params.focus ? ` focusing on "${params.focus}"` : ''
      } using ONLY the retrieved results below. Cite sources inline as [1], [2], etc.\n\n${context}`,
    }),
    'gemini-4-hydrogen'
  );

  return {
    summaryMarkdown: (attempt.response.text || '').trim(),
    citationsCount: items.length,
  };
}

export async function saveSearchToKnowledgeVault(
  ai: GoogleGenAI | null,
  userId: number,
  params: {
    title: string;
    query: string;
    summaryMarkdown: string;
    results?: UniversalSearchResult[];
    comparison?: SearchComparisonResult | null;
    collectionId?: number | null;
  }
) {
  const lines: string[] = [
    `# ${params.title || `Universal Research: ${params.query}`}`,
    '',
    `**Search Query:** ${params.query}`,
    `**Saved:** ${new Date().toISOString()}`,
    '',
    '## Executive Synthesis',
    params.summaryMarkdown || 'No synthesis generated.',
    '',
  ];

  if (params.comparison) {
    lines.push('## Cross-Source Comparison');
    lines.push(params.comparison.summaryMarkdown);
    if (params.comparison.agreements.length > 0) {
      lines.push('', '### Agreements', ...params.comparison.agreements.map((a) => `- ${a}`));
    }
    if (params.comparison.differences.length > 0) {
      lines.push('', '### Differences & Perspectives', ...params.comparison.differences.map((d) => `- ${d}`));
    }
    lines.push('');
  }

  if (Array.isArray(params.results) && params.results.length > 0) {
    lines.push('## Retrieved Sources');
    for (const [idx, r] of params.results.entries()) {
      lines.push(
        `### [${idx + 1}] ${r.title}`,
        `- Platform: ${r.platformLabel} (${r.sourceName})`,
        `- URL: ${r.url}`,
        r.publishedAt ? `- Published: ${r.publishedAt}` : '',
        '',
        r.description,
        ''
      );
    }
  }

  const markdownContent = lines.filter((l) => l !== undefined).join('\n');
  const safeSlug = (params.title || params.query || 'research')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

  return ingestKnowledgeDocument(ai, userId, {
    title: String(params.title || `Research: ${params.query}`).slice(0, 120),
    textContent: markdownContent,
    collectionId: params.collectionId ?? null,
    retentionDays: 365,
    file: {
      originalname: `${safeSlug || 'research-dossier'}.md`,
      mimetype: 'text/markdown',
      size: Buffer.byteLength(markdownContent, 'utf-8'),
      buffer: Buffer.from(markdownContent, 'utf-8'),
    },
  });
}

// ============================================================================
// SEARCH HISTORY CRUD
// ============================================================================

export async function listSearchHistory(userId: number, limit = 20): Promise<SearchHistoryEntry[]> {
  try {
    const uid = await requireUserUid(userId);
    const snap = await userCol(uid, 'searchHistory').get();
    return snap.docs
      .map((d) => d.data())
      .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime())
      .slice(0, limit)
      .map((d) => ({
        id: String(d.id),
        query: String(d.query || ''),
        platforms: Array.isArray(d.platforms) ? d.platforms : ['google'],
        resultCount: Number(d.resultCount || 0),
        summaryPreview: d.summaryPreview ? String(d.summaryPreview) : undefined,
        createdAt: toDate(d.createdAt).toISOString(),
      }));
  } catch {
    return [];
  }
}

export async function deleteSearchHistoryItem(userId: number, searchId: string): Promise<boolean> {
  const uid = await requireUserUid(userId);
  const ref = userCol(uid, 'searchHistory').doc(String(searchId));
  const snap = await ref.get();
  if (!snap.exists) return false;
  await ref.delete();
  return true;
}

// Ensure URL safety re-export for browser opening
export function sanitizeOpenInBrowserUrl(url: string): string {
  return validatePublicHttpUrl(url).toString();
}

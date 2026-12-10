import { GoogleGenAI, Type } from '@google/genai';
import { assertWorkspaceOperationAllowed, googleApiFetch, WorkspaceAuthError } from './googleWorkspaceService.ts';
import { resolveFlowAccessToken } from './oauthTokenVaultService.ts';
import { sanitizeExternalContent, writeWorkspaceAuditLog } from './promptInjectionGuard.ts';
import type {
  YouTubeAnalyticsDailyPoint,
  YouTubeAnalyticsReport,
  YouTubeChannelOverview,
  YouTubeCreatorGuidance,
  YouTubePlaylistItem,
  YouTubeStudioVideo,
  YppEligibilityStatus,
  YppTierProgress,
} from '../types/database.ts';

function parseIsoDurationSeconds(iso?: string | null): number {
  if (!iso || typeof iso !== 'string') return 0;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/i);
  if (!match) return 0;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

function isoDateDaysAgo(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86400_000);
  return d.toISOString().slice(0, 10);
}

export async function getMyYouTubeChannelOverview(
  userId: number,
  accessToken: string | null
): Promise<YouTubeChannelOverview> {
  const data = await googleApiFetch(
    userId,
    'youtube',
    accessToken,
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails,status&mine=true'
  );

  const items: any[] = Array.isArray(data?.items) ? data.items : [];
  if (items.length === 0) {
    await writeWorkspaceAuditLog(
      userId,
      'youtube',
      'GET_CHANNEL_OVERVIEW',
      'mine',
      'no_channel',
      'Authorized Google account has no active YouTube channel.'
    );
    return {
      hasChannel: false,
      channelId: null,
      title: 'No YouTube Channel Found',
      customUrl: null,
      description: '',
      publishedAt: null,
      country: null,
      thumbnailUrl: null,
      uploadsPlaylistId: null,
      statistics: {
        subscriberCount: null,
        hiddenSubscriberCount: false,
        viewCount: 0,
        videoCount: 0,
      },
      status: {
        privacyStatus: null,
        isLinked: null,
        longUploadsStatus: null,
        madeForKids: null,
      },
      notice:
        'No YouTube channel is linked to this authorized Google account yet. Create a channel in YouTube Studio or switch to the Google account that owns your channel.',
    };
  }

  const ch = items[0];
  const hiddenSubs = Boolean(ch.statistics?.hiddenSubscriberCount);
  const overview: YouTubeChannelOverview = {
    hasChannel: true,
    channelId: String(ch.id),
    title: String(ch.snippet?.title || 'My YouTube Channel'),
    customUrl: ch.snippet?.customUrl || null,
    description: String(ch.snippet?.description || ''),
    publishedAt: ch.snippet?.publishedAt || null,
    country: ch.snippet?.country || null,
    thumbnailUrl:
      ch.snippet?.thumbnails?.high?.url ||
      ch.snippet?.thumbnails?.medium?.url ||
      ch.snippet?.thumbnails?.default?.url ||
      null,
    uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads || null,
    statistics: {
      subscriberCount: hiddenSubs ? null : Number(ch.statistics?.subscriberCount || 0),
      hiddenSubscriberCount: hiddenSubs,
      viewCount: Number(ch.statistics?.viewCount || 0),
      videoCount: Number(ch.statistics?.videoCount || 0),
    },
    status: {
      privacyStatus: ch.status?.privacyStatus || null,
      isLinked: typeof ch.status?.isLinked === 'boolean' ? ch.status.isLinked : null,
      longUploadsStatus: ch.status?.longUploadsStatus || null,
      madeForKids: typeof ch.status?.madeForKids === 'boolean' ? ch.status.madeForKids : null,
    },
  };

  await writeWorkspaceAuditLog(
    userId,
    'youtube',
    'GET_CHANNEL_OVERVIEW',
    overview.channelId,
    'success',
    `Fetched YouTube channel "${overview.title}" (${overview.statistics.videoCount} videos, ${overview.statistics.viewCount} views).`
  );

  return overview;
}

export async function listMyYouTubeVideos(
  userId: number,
  accessToken: string | null,
  maxResults = 24
): Promise<{ channel: YouTubeChannelOverview; videos: YouTubeStudioVideo[] }> {
  const channel = await getMyYouTubeChannelOverview(userId, accessToken);
  if (!channel.hasChannel || !channel.uploadsPlaylistId) {
    return { channel, videos: [] };
  }

  const limit = Math.min(50, Math.max(1, maxResults));
  const plData = await googleApiFetch(
    userId,
    'youtube',
    accessToken,
    `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(
      channel.uploadsPlaylistId
    )}&maxResults=${limit}`
  );

  const videoIds: string[] = (plData?.items || [])
    .map((it: any) => it?.contentDetails?.videoId)
    .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);

  if (videoIds.length === 0) {
    return { channel, videos: [] };
  }

  const vidData = await googleApiFetch(
    userId,
    'youtube',
    accessToken,
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails,status&id=${encodeURIComponent(
      videoIds.join(',')
    )}`
  );

  const videos: YouTubeStudioVideo[] = (vidData?.items || []).map((v: any) => {
    const duration = v.contentDetails?.duration || null;
    const durationSeconds = parseIsoDurationSeconds(duration);
    return {
      videoId: String(v.id),
      title: String(v.snippet?.title || '(Untitled Video)'),
      description: String(v.snippet?.description || ''),
      publishedAt: String(v.snippet?.publishedAt || ''),
      thumbnailUrl:
        v.snippet?.thumbnails?.medium?.url ||
        v.snippet?.thumbnails?.high?.url ||
        v.snippet?.thumbnails?.default?.url ||
        null,
      privacyStatus: String(v.status?.privacyStatus || 'public'),
      tags: Array.isArray(v.snippet?.tags) ? v.snippet.tags.map(String) : [],
      categoryId: v.snippet?.categoryId ? String(v.snippet.categoryId) : null,
      duration,
      durationSeconds,
      isShort: durationSeconds > 0 && durationSeconds <= 65,
      madeForKids: Boolean(v.status?.selfDeclaredMadeForKids ?? v.status?.madeForKids),
      statistics: {
        viewCount: Number(v.statistics?.viewCount || 0),
        likeCount: Number(v.statistics?.likeCount || 0),
        commentCount: Number(v.statistics?.commentCount || 0),
      },
    };
  });

  await writeWorkspaceAuditLog(
    userId,
    'youtube',
    'LIST_VIDEOS',
    channel.channelId,
    'success',
    `Listed ${videos.length} uploaded video(s) for channel "${channel.title}".`
  );

  return { channel, videos };
}

export async function listMyYouTubePlaylists(
  userId: number,
  accessToken: string | null
): Promise<YouTubePlaylistItem[]> {
  const data = await googleApiFetch(
    userId,
    'youtube',
    accessToken,
    'https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails,status&mine=true&maxResults=25'
  );

  const playlists: YouTubePlaylistItem[] = (data?.items || []).map((p: any) => ({
    playlistId: String(p.id),
    title: String(p.snippet?.title || '(Untitled Playlist)'),
    description: String(p.snippet?.description || ''),
    privacyStatus: String(p.status?.privacyStatus || 'private'),
    itemCount: Number(p.contentDetails?.itemCount || 0),
    publishedAt: p.snippet?.publishedAt || null,
    thumbnailUrl: p.snippet?.thumbnails?.medium?.url || p.snippet?.thumbnails?.default?.url || null,
  }));

  await writeWorkspaceAuditLog(
    userId,
    'youtube',
    'LIST_PLAYLISTS',
    'mine',
    'success',
    `Fetched ${playlists.length} YouTube playlist(s).`
  );

  return playlists;
}

export async function createYouTubePlaylist(
  userId: number,
  accessToken: string | null,
  payload: {
    title: string;
    description?: string;
    privacyStatus?: 'public' | 'unlisted' | 'private';
    confirmed: boolean;
  }
): Promise<YouTubePlaylistItem> {
  if (!payload.confirmed) {
    await writeWorkspaceAuditLog(
      userId,
      'youtube',
      'CREATE_PLAYLIST_BLOCKED',
      payload.title,
      'awaiting_approval',
      'Blocked unconfirmed YouTube playlist creation.'
    );
    throw new Error('Explicit user confirmation is required before creating a YouTube playlist.');
  }

  const cleanTitle = payload.title.trim();
  if (!cleanTitle) {
    throw new Error('Playlist title is required.');
  }

  const privacy = payload.privacyStatus || 'private';
  const created = await googleApiFetch(
    userId,
    'youtube',
    accessToken,
    'https://www.googleapis.com/youtube/v3/playlists?part=snippet,status',
    {
      accessMode: 'write',
      requiredFlowIds: ['youtube_manage'],
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        snippet: {
          title: cleanTitle.slice(0, 150),
          description: (payload.description || '').slice(0, 5000),
        },
        status: {
          privacyStatus: ['public', 'unlisted', 'private'].includes(privacy) ? privacy : 'private',
        },
      }),
    }
  );

  await writeWorkspaceAuditLog(
    userId,
    'youtube',
    'CREATE_PLAYLIST',
    created?.id || cleanTitle,
    'success',
    `Created YouTube playlist "${cleanTitle}" (${privacy}).`
  );

  return {
    playlistId: String(created.id),
    title: String(created.snippet?.title || cleanTitle),
    description: String(created.snippet?.description || ''),
    privacyStatus: String(created.status?.privacyStatus || privacy),
    itemCount: 0,
    publishedAt: created.snippet?.publishedAt || new Date().toISOString(),
    thumbnailUrl: null,
  };
}

export async function updateYouTubeVideoMetadata(
  userId: number,
  accessToken: string | null,
  payload: {
    videoId: string;
    title?: string;
    description?: string;
    tags?: string[];
    privacyStatus?: 'public' | 'unlisted' | 'private';
    confirmed: boolean;
  }
): Promise<YouTubeStudioVideo> {
  if (!payload.confirmed) {
    await writeWorkspaceAuditLog(
      userId,
      'youtube',
      'UPDATE_VIDEO_BLOCKED',
      payload.videoId,
      'awaiting_approval',
      `Blocked unconfirmed metadata update for YouTube video ${payload.videoId}.`
    );
    throw new Error('Explicit user confirmation is required before updating YouTube video metadata.');
  }

  const videoId = payload.videoId.trim();
  if (!videoId) {
    throw new Error('Video ID is required.');
  }
  await assertWorkspaceOperationAllowed(userId, 'youtube', 'write');

  // Always read existing snippet + status first using youtube_manage flow so categoryId and non-edited fields are preserved
  const currentRes = await googleApiFetch(
    userId,
    'youtube',
    accessToken,
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails,status&id=${encodeURIComponent(
      videoId
    )}`,
    {
      accessMode: 'write',
      requiredFlowIds: ['youtube_manage'],
    }
  );
  const existing = currentRes?.items?.[0];
  if (!existing) {
    throw new Error(`YouTube video "${videoId}" was not found or is not accessible on this channel.`);
  }

  const nextSnippet = {
    title: (payload.title !== undefined ? payload.title.trim() : String(existing.snippet?.title || '')).slice(0, 100),
    description: (
      payload.description !== undefined ? payload.description : String(existing.snippet?.description || '')
    ).slice(0, 5000),
    categoryId: String(existing.snippet?.categoryId || '22'),
    tags:
      Array.isArray(payload.tags)
        ? payload.tags.map((t) => t.trim()).filter(Boolean).slice(0, 40)
        : Array.isArray(existing.snippet?.tags)
        ? existing.snippet.tags
        : [],
  };

  if (!nextSnippet.title) {
    throw new Error('Video title cannot be empty.');
  }

  const nextPrivacy = payload.privacyStatus || existing.status?.privacyStatus || 'public';
  const nextStatus = {
    privacyStatus: ['public', 'unlisted', 'private'].includes(nextPrivacy) ? nextPrivacy : 'public',
    ...(typeof existing.status?.selfDeclaredMadeForKids === 'boolean'
      ? { selfDeclaredMadeForKids: existing.status.selfDeclaredMadeForKids }
      : {}),
  };

  const updated = await googleApiFetch(
    userId,
    'youtube',
    accessToken,
    'https://www.googleapis.com/youtube/v3/videos?part=snippet,status',
    {
      accessMode: 'write',
      requiredFlowIds: ['youtube_manage'],
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: videoId,
        snippet: nextSnippet,
        status: nextStatus,
      }),
    }
  );

  await writeWorkspaceAuditLog(
    userId,
    'youtube',
    'UPDATE_VIDEO_METADATA',
    videoId,
    'success',
    `Updated confirmed metadata for video "${updated.snippet?.title || nextSnippet.title}" (${nextStatus.privacyStatus}).`
  );

  const duration = existing.contentDetails?.duration || null;
  const durationSeconds = parseIsoDurationSeconds(duration);
  return {
    videoId: String(updated.id || videoId),
    title: String(updated.snippet?.title || nextSnippet.title),
    description: String(updated.snippet?.description || nextSnippet.description),
    publishedAt: String(updated.snippet?.publishedAt || existing.snippet?.publishedAt || ''),
    thumbnailUrl:
      updated.snippet?.thumbnails?.medium?.url || existing.snippet?.thumbnails?.medium?.url || null,
    privacyStatus: String(updated.status?.privacyStatus || nextStatus.privacyStatus),
    tags: Array.isArray(updated.snippet?.tags) ? updated.snippet.tags.map(String) : nextSnippet.tags,
    categoryId: updated.snippet?.categoryId ? String(updated.snippet.categoryId) : nextSnippet.categoryId,
    duration,
    durationSeconds,
    isShort: durationSeconds > 0 && durationSeconds <= 65,
    madeForKids: Boolean(updated.status?.selfDeclaredMadeForKids ?? existing.status?.madeForKids),
    statistics: {
      viewCount: Number(existing.statistics?.viewCount || 0),
      likeCount: Number(existing.statistics?.likeCount || 0),
      commentCount: Number(existing.statistics?.commentCount || 0),
    },
  };
}

export async function getYouTubeAnalyticsReport(
  userId: number,
  accessToken: string | null,
  periodDays = 28,
  channelIdOverride: string | null = null
): Promise<YouTubeAnalyticsReport> {
  const days = Math.min(365, Math.max(7, Number(periodDays) || 28));
  const endDate = isoDateDaysAgo(0);
  const startDate = isoDateDaysAgo(days);
  const prevEndDate = isoDateDaysAgo(days + 1);
  const prevStartDate = isoDateDaysAgo(days * 2);

  const analyticsAuth = await resolveFlowAccessToken({
    userId,
    candidateFlowIds: ['youtube_analytics'],
    fallbackHeaderToken: accessToken,
  });

  if (!analyticsAuth.token) {
    return {
      channelId: channelIdOverride,
      periodDays: days,
      startDate,
      endDate,
      available: false,
      unavailableReason:
        analyticsAuth.reason ||
        'YouTube Analytics (yt-analytics.readonly) is not authorized yet. Connect YouTube Analytics separately to load views, watch hours, and retention metrics.',
      summary: {
        views: 0,
        estimatedMinutesWatched: 0,
        watchTimeHours: 0,
        averageViewDurationSeconds: 0,
        subscribersGained: 0,
        subscribersLost: 0,
        netSubscribers: 0,
        likes: 0,
        comments: 0,
        shares: 0,
      },
      previousSummary: null,
      dailySeries: [],
      watchHours365Days: null,
      shortsViews90Days: null,
      monetary: {
        available: false,
        estimatedRevenue: null,
        estimatedAdRevenue: null,
        cpm: null,
        currency: 'USD',
        reason: 'Connect YouTube Revenue Analytics separately if needed.',
      },
    };
  }

  let channelId = channelIdOverride;
  if (!channelId) {
    const ch = await getMyYouTubeChannelOverview(userId, accessToken);
    channelId = ch.channelId;
    if (!ch.hasChannel) {
      return {
        channelId: null,
        periodDays: days,
        startDate,
        endDate,
        available: false,
        unavailableReason: ch.notice || 'No YouTube channel exists on this Google account.',
        summary: {
          views: 0,
          estimatedMinutesWatched: 0,
          watchTimeHours: 0,
          averageViewDurationSeconds: 0,
          subscribersGained: 0,
          subscribersLost: 0,
          netSubscribers: 0,
          likes: 0,
          comments: 0,
          shares: 0,
        },
        previousSummary: null,
        dailySeries: [],
        watchHours365Days: null,
        shortsViews90Days: null,
        monetary: {
          available: false,
          estimatedRevenue: null,
          estimatedAdRevenue: null,
          cpm: null,
          currency: 'USD',
          reason: 'No channel found.',
        },
      };
    }
  }

  const baseParams = new URLSearchParams({
    ids: 'channel==MINE',
    startDate,
    endDate,
    metrics: 'views,estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost,likes,comments,shares',
    dimensions: 'day',
    sort: 'day',
  });

  let dailyData: any = null;
  try {
    dailyData = await googleApiFetch(
      userId,
      'youtube',
      analyticsAuth.token,
      `https://youtubeanalytics.googleapis.com/v2/reports?${baseParams.toString()}`,
      { requiredFlowIds: ['youtube_analytics'] }
    );
  } catch (err: any) {
    if (err instanceof WorkspaceAuthError && err.statusCode === 401) {
      throw err;
    }
    return {
      channelId,
      periodDays: days,
      startDate,
      endDate,
      available: false,
      unavailableReason:
        err?.message || 'YouTube Analytics permission was not granted or analytics data is unavailable.',
      summary: {
        views: 0,
        estimatedMinutesWatched: 0,
        watchTimeHours: 0,
        averageViewDurationSeconds: 0,
        subscribersGained: 0,
        subscribersLost: 0,
        netSubscribers: 0,
        likes: 0,
        comments: 0,
        shares: 0,
      },
      previousSummary: null,
      dailySeries: [],
      watchHours365Days: null,
      shortsViews90Days: null,
      monetary: {
        available: false,
        estimatedRevenue: null,
        estimatedAdRevenue: null,
        cpm: null,
        currency: 'USD',
        reason: 'Analytics scope unavailable.',
      },
    };
  }

  const rows: any[][] = Array.isArray(dailyData?.rows) ? dailyData.rows : [];
  const dailySeries: YouTubeAnalyticsDailyPoint[] = rows.map((r) => ({
    date: String(r[0]),
    views: Number(r[1] || 0),
    estimatedMinutesWatched: Number(r[2] || 0),
    subscribersGained: Number(r[4] || 0),
    subscribersLost: Number(r[5] || 0),
    likes: Number(r[6] || 0),
    comments: Number(r[7] || 0),
  }));

  const totals = rows.reduce(
    (acc, r) => {
      acc.views += Number(r[1] || 0);
      acc.mins += Number(r[2] || 0);
      acc.avgDurSum += Number(r[3] || 0) * Number(r[1] || 0);
      acc.gained += Number(r[4] || 0);
      acc.lost += Number(r[5] || 0);
      acc.likes += Number(r[6] || 0);
      acc.comments += Number(r[7] || 0);
      acc.shares += Number(r[8] || 0);
      return acc;
    },
    { views: 0, mins: 0, avgDurSum: 0, gained: 0, lost: 0, likes: 0, comments: 0, shares: 0 }
  );

  // Previous period comparison (non-fatal)
  let previousSummary: YouTubeAnalyticsReport['previousSummary'] = null;
  try {
    const prevParams = new URLSearchParams({
      ids: 'channel==MINE',
      startDate: prevStartDate,
      endDate: prevEndDate,
      metrics: 'views,estimatedMinutesWatched,subscribersGained,subscribersLost',
    });
    const prevRes = await googleApiFetch(
      userId,
      'youtube',
      analyticsAuth.token,
      `https://youtubeanalytics.googleapis.com/v2/reports?${prevParams.toString()}`,
      { requiredFlowIds: ['youtube_analytics'] }
    );
    const pr = prevRes?.rows?.[0];
    if (Array.isArray(pr)) {
      previousSummary = {
        views: Number(pr[0] || 0),
        watchTimeHours: Math.round((Number(pr[1] || 0) / 60) * 10) / 10,
        netSubscribers: Number(pr[2] || 0) - Number(pr[3] || 0),
      };
    }
  } catch {
    previousSummary = null;
  }

  // 365-day watch hours for YPP eligibility tracking (non-fatal)
  let watchHours365Days: number | null = null;
  try {
    const ypp365Params = new URLSearchParams({
      ids: 'channel==MINE',
      startDate: isoDateDaysAgo(365),
      endDate,
      metrics: 'estimatedMinutesWatched',
    });
    const yppRes = await googleApiFetch(
      userId,
      'youtube',
      analyticsAuth.token,
      `https://youtubeanalytics.googleapis.com/v2/reports?${ypp365Params.toString()}`,
      { requiredFlowIds: ['youtube_analytics'] }
    );
    const mins365 = yppRes?.rows?.[0]?.[0];
    if (typeof mins365 === 'number') {
      watchHours365Days = Math.round((mins365 / 60) * 10) / 10;
    }
  } catch {
    watchHours365Days = null;
  }

  // 90-day Shorts views (non-fatal; some accounts/APIs reject creatorContentType filter)
  let shortsViews90Days: number | null = null;
  try {
    const shortsParams = new URLSearchParams({
      ids: 'channel==MINE',
      startDate: isoDateDaysAgo(90),
      endDate,
      metrics: 'views',
      filters: 'creatorContentType==shorts',
    });
    const shortsRes = await googleApiFetch(
      userId,
      'youtube',
      analyticsAuth.token,
      `https://youtubeanalytics.googleapis.com/v2/reports?${shortsParams.toString()}`,
      { requiredFlowIds: ['youtube_analytics'] }
    );
    const sv = shortsRes?.rows?.[0]?.[0];
    if (typeof sv === 'number') {
      shortsViews90Days = sv;
    }
  } catch {
    shortsViews90Days = null;
  }

  // Monetary metrics check using SEPARATE youtube_revenue flow (never bundled into basic/analytics auth)
  let monetary: YouTubeAnalyticsReport['monetary'] = {
    available: false,
    estimatedRevenue: null,
    estimatedAdRevenue: null,
    cpm: null,
    currency: 'USD',
    reason: 'YouTube Revenue Analytics (yt-analytics-monetary.readonly) has not been authorized separately.',
  };

  try {
    const revenueAuth = await resolveFlowAccessToken({
      userId,
      candidateFlowIds: ['youtube_revenue'],
      fallbackHeaderToken: accessToken,
    });
    if (!revenueAuth.token) {
      monetary = {
        available: false,
        estimatedRevenue: null,
        estimatedAdRevenue: null,
        cpm: null,
        currency: 'USD',
        reason:
          revenueAuth.reason ||
          'YouTube Revenue Analytics is optional and requested separately. Click Connect Revenue Analytics to enable monetization metrics.',
      };
    } else {
      const monParams = new URLSearchParams({
        ids: 'channel==MINE',
        startDate,
        endDate,
        metrics: 'estimatedRevenue,estimatedAdRevenue,cpm',
      });
      const monRes = await fetch(
        `https://youtubeanalytics.googleapis.com/v2/reports?${monParams.toString()}`,
        {
          headers: { Authorization: `Bearer ${revenueAuth.token}` },
          signal: AbortSignal.timeout(10000),
        }
      );
      if (monRes.ok) {
        const monJson = await monRes.json();
        const row = monJson?.rows?.[0];
        monetary = {
          available: true,
          estimatedRevenue: row ? Number(row[0] || 0) : 0,
          estimatedAdRevenue: row ? Number(row[1] || 0) : 0,
          cpm: row ? Number(row[2] || 0) : 0,
          currency: 'USD',
        };
      } else {
        const errJson = await monRes.json().catch(() => ({}));
        const msg = errJson?.error?.message || `HTTP ${monRes.status}`;
        monetary = {
          available: false,
          estimatedRevenue: null,
          estimatedAdRevenue: null,
          cpm: null,
          currency: 'USD',
          reason:
            monRes.status === 403 || monRes.status === 401
              ? 'Estimated revenue is unavailable because this channel is not currently reporting YouTube Partner Program monetary data or monetary scope was unchecked.'
              : `Revenue report unavailable (${msg}).`,
        };
      }
    }
  } catch {
    monetary = {
      available: false,
      estimatedRevenue: null,
      estimatedAdRevenue: null,
      cpm: null,
      currency: 'USD',
      reason: 'Unable to query monetary analytics report at this time.',
    };
  }

  await writeWorkspaceAuditLog(
    userId,
    'youtube',
    'GET_ANALYTICS_REPORT',
    channelId,
    'success',
    `Fetched ${days}-day YouTube Analytics report (${totals.views} views, ${Math.round(totals.mins / 60)}h watch time, monetary=${monetary.available}).`
  );

  return {
    channelId,
    periodDays: days,
    startDate,
    endDate,
    available: true,
    summary: {
      views: totals.views,
      estimatedMinutesWatched: Math.round(totals.mins),
      watchTimeHours: Math.round((totals.mins / 60) * 10) / 10,
      averageViewDurationSeconds: totals.views > 0 ? Math.round(totals.avgDurSum / totals.views) : 0,
      subscribersGained: totals.gained,
      subscribersLost: totals.lost,
      netSubscribers: totals.gained - totals.lost,
      likes: totals.likes,
      comments: totals.comments,
      shares: totals.shares,
    },
    previousSummary,
    dailySeries,
    watchHours365Days,
    shortsViews90Days,
    monetary,
  };
}

function buildYppTierProgress(params: {
  tierName: string;
  label: string;
  subsReq: number;
  uploadsReq: number;
  watchReq: number;
  shortsReq: number;
  subs: number | null;
  uploads90d: number;
  watchHours365: number | null;
  shortsViews90d: number | null;
}): YppTierProgress {
  const subsPct =
    params.subs === null ? null : Math.min(100, Math.round((params.subs / params.subsReq) * 100));
  const watchPct =
    params.watchHours365 === null
      ? null
      : Math.min(100, Math.round((params.watchHours365 / params.watchReq) * 100));
  const shortsPct =
    params.shortsViews90d === null
      ? null
      : Math.min(100, Math.round((params.shortsViews90d / params.shortsReq) * 100));

  const missing: string[] = [];
  const subsOk = params.subs !== null && params.subs >= params.subsReq;
  const uploadsOk = params.uploads90d >= params.uploadsReq;
  const watchOk = params.watchHours365 !== null && params.watchHours365 >= params.watchReq;
  const shortsOk = params.shortsViews90d !== null && params.shortsViews90d >= params.shortsReq;

  if (params.subs === null) {
    missing.push(`Subscriber count hidden in channel settings (${params.subsReq.toLocaleString()} required).`);
  } else if (!subsOk) {
    missing.push(
      `Need ${(params.subsReq - params.subs).toLocaleString()} more subscribers (${params.subs.toLocaleString()} / ${params.subsReq.toLocaleString()}).`
    );
  }
  if (!uploadsOk && params.uploadsReq > 0) {
    missing.push(
      `Need ${params.uploadsReq - params.uploads90d} more public video uploads in the last 90 days (${params.uploads90d} / ${params.uploadsReq}).`
    );
  }
  if (!watchOk && !shortsOk) {
    const watchGap =
      params.watchHours365 !== null
        ? `${Math.max(0, Math.round((params.watchReq - params.watchHours365) * 10) / 10).toLocaleString()} public watch hours`
        : `${params.watchReq.toLocaleString()} public watch hours`;
    missing.push(
      `Need either ${watchGap} in 365 days OR ${params.shortsReq.toLocaleString()} public Shorts views in 90 days.`
    );
  }

  return {
    tierName: params.tierName,
    label: params.label,
    eligibleThresholdMet: subsOk && uploadsOk && (watchOk || shortsOk),
    subscribersRequired: params.subsReq,
    subscribersCurrent: params.subs,
    subscribersPct: subsPct,
    uploads90dRequired: params.uploadsReq,
    uploads90dCurrent: params.uploads90d,
    watchHours365dRequired: params.watchReq,
    watchHours365dCurrent: params.watchHours365,
    watchHoursPct: watchPct,
    shortsViews90dRequired: params.shortsReq,
    shortsViews90dCurrent: params.shortsViews90d,
    shortsViewsPct: shortsPct,
    missingRequirements: missing,
  };
}

export function computeYppEligibilityStatus(
  channel: YouTubeChannelOverview,
  videos: YouTubeStudioVideo[],
  analytics: YouTubeAnalyticsReport | null
): YppEligibilityStatus {
  const cutoff90d = Date.now() - 90 * 86400_000;
  const publicVideos90d = videos.filter(
    (v) => v.privacyStatus === 'public' && new Date(v.publishedAt).getTime() >= cutoff90d
  );
  const uploads90d = publicVideos90d.length;

  const fallbackShortsViews = publicVideos90d
    .filter((v) => v.isShort)
    .reduce((sum, v) => sum + v.statistics.viewCount, 0);

  const subs = channel.hasChannel ? channel.statistics.subscriberCount : null;
  const watchHours365 = analytics?.watchHours365Days ?? null;
  const shortsViews90d =
    analytics?.shortsViews90Days !== null && analytics?.shortsViews90Days !== undefined
      ? analytics.shortsViews90Days
      : channel.hasChannel
      ? fallbackShortsViews
      : null;

  const tier1FanFunding = buildYppTierProgress({
    tierName: 'YPP Tier 1',
    label: 'Fan Funding (Channel Memberships, Super Chat, Super Thanks, Shopping)',
    subsReq: 500,
    uploadsReq: 3,
    watchReq: 3000,
    shortsReq: 3_000_000,
    subs,
    uploads90d,
    watchHours365,
    shortsViews90d,
  });

  const tier2AdRevenue = buildYppTierProgress({
    tierName: 'YPP Tier 2',
    label: 'Full Watch Page & Shorts Feed Ad Revenue Share',
    subsReq: 1000,
    uploadsReq: 0,
    watchReq: 4000,
    shortsReq: 10_000_000,
    subs,
    uploads90d,
    watchHours365,
    shortsViews90d,
  });

  const hasDescriptions = videos.length > 0 && videos.filter((v) => v.description.trim().length > 40).length >= Math.ceil(videos.length * 0.5);

  return {
    evaluatedAt: new Date().toISOString(),
    hasChannel: channel.hasChannel,
    tier1FanFunding,
    tier2AdRevenue,
    policyChecklist: [
      {
        id: 'original_content',
        label: 'Originality & Reused Content Compliance',
        status: 'review_required',
        detail:
          'YouTube requires human commentary, transformative editing, or original creation. Automated/unmodified re-uploads fail YPP review.',
      },
      {
        id: 'channel_security',
        label: '2-Step Verification & Active Guidelines Standing',
        status: channel.status.isLinked ? 'verified' : 'review_required',
        detail:
          'Verify 2-Step Verification is enabled on your Google account and zero active Community Guidelines strikes exist in YouTube Studio.',
      },
      {
        id: 'metadata_hygiene',
        label: 'Accurate Metadata, Disclosures & Audience Settings',
        status: hasDescriptions ? 'verified' : 'action_needed',
        detail: hasDescriptions
          ? 'Recent uploads include structured descriptions supporting viewer clarity and search discovery.'
          : 'Add clear, accurate descriptions and audience disclosures (Made for Kids / paid promotion) on uploaded videos.',
      },
      {
        id: 'adsense_account',
        label: 'Linked Google AdSense for YouTube Account',
        status: analytics?.monetary.available ? 'verified' : 'review_required',
        detail: analytics?.monetary.available
          ? 'Monetary analytics data is active on this channel.'
          : 'When numeric thresholds are met, you apply inside YouTube Studio → Earn and link an approved AdSense account.',
      },
    ],
    disclaimer:
      'Thresholds shown reflect public YouTube Partner Program requirements (watch hours exclude private/unlisted/deleted videos and ad-promoted views). Meeting numeric thresholds makes a channel eligible to apply, and final approval is decided solely by YouTube policy review.',
  };
}

export async function generateYouTubeCreatorGuidance(
  userId: number,
  ai: GoogleGenAI | null,
  params: {
    channel: YouTubeChannelOverview;
    videos: YouTubeStudioVideo[];
    analytics: YouTubeAnalyticsReport | null;
    ypp: YppEligibilityStatus;
    focusTopic?: string;
  }
): Promise<YouTubeCreatorGuidance> {
  const { channel, videos, analytics, ypp, focusTopic } = params;
  if (!channel.hasChannel) {
    throw new Error('Cannot generate channel strategy without an active YouTube channel.');
  }

  const recentVideosContext = videos.slice(0, 8).map((v) => ({
    videoId: v.videoId,
    title: sanitizeExternalContent(v.title, 'yt_title').cleanText,
    views: v.statistics.viewCount,
    likes: v.statistics.likeCount,
    comments: v.statistics.commentCount,
    durationSeconds: v.durationSeconds,
    isShort: v.isShort,
    tagsCount: v.tags.length,
    descriptionPreview: sanitizeExternalContent(v.description.slice(0, 200), 'yt_desc').cleanText,
  }));

  const contextPayload = {
    channelTitle: channel.title,
    subscribers: channel.statistics.subscriberCount,
    totalViews: channel.statistics.viewCount,
    videoCount: channel.statistics.videoCount,
    analytics28d: analytics?.available ? analytics.summary : null,
    watchHours365Days: analytics?.watchHours365Days ?? null,
    yppTier1Missing: ypp.tier1FanFunding.missingRequirements,
    yppTier2Missing: ypp.tier2AdRevenue.missingRequirements,
    recentVideos: recentVideosContext,
    userFocusTopic: focusTopic || null,
  };

  if (ai) {
    try {
      const prompt = [
        'You are the YouTube Creator Strategy Advisor for SHEIKH AI.',
        'Generate an actionable, 100% policy-compliant growth, metadata, and YPP readiness plan grounded strictly in the real channel data below.',
        'RULES:',
        '1. Never fabricate subscriber counts, views, or revenue.',
        '2. Never promise YouTube Partner Program approval.',
        '3. Never recommend fake engagement, view buying, bots, sub4sub, clickbait deception, or reused spam.',
        '4. In metadataProposals, only reference actual videoId values present in recentVideos so the user can review and confirm edits.',
        '',
        JSON.stringify(contextPayload, null, 2),
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveDiagnosis: { type: Type.STRING },
              contentIdeas: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    format: { type: Type.STRING },
                    hook: { type: Type.STRING },
                    whyItFits: { type: Type.STRING },
                  },
                },
              },
              metadataProposals: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    videoId: { type: Type.STRING },
                    currentTitle: { type: Type.STRING },
                    proposedTitle: { type: Type.STRING },
                    proposedDescriptionExcerpt: { type: Type.STRING },
                    proposedTags: { type: Type.ARRAY, items: { type: Type.STRING } },
                    rationale: { type: Type.STRING },
                  },
                },
              },
              monetizationRoadmap: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}');
      await writeWorkspaceAuditLog(
        userId,
        'youtube',
        'GENERATE_CREATOR_GUIDANCE',
        channel.channelId,
        'success',
        `Generated policy-compliant YouTube creator & monetization roadmap for "${channel.title}".`
      );

      const validIds = new Set(videos.map((v) => v.videoId));
      return {
        generatedAt: new Date().toISOString(),
        executiveDiagnosis: String(parsed.executiveDiagnosis || 'Channel strategy synthesized from live YouTube Data and Analytics.'),
        contentIdeas: Array.isArray(parsed.contentIdeas)
          ? parsed.contentIdeas.slice(0, 5).map((item: any) => ({
              title: String(item.title || ''),
              format: (['Long-form', 'Shorts', 'Series'].includes(item.format) ? item.format : 'Long-form') as
                | 'Long-form'
                | 'Shorts'
                | 'Series',
              hook: String(item.hook || ''),
              whyItFits: String(item.whyItFits || ''),
            }))
          : [],
        metadataProposals: Array.isArray(parsed.metadataProposals)
          ? parsed.metadataProposals
              .filter((p: any) => validIds.has(String(p.videoId)))
              .slice(0, 4)
              .map((p: any) => ({
                videoId: String(p.videoId),
                currentTitle: String(p.currentTitle || ''),
                proposedTitle: String(p.proposedTitle || '').slice(0, 100),
                proposedDescriptionExcerpt: String(p.proposedDescriptionExcerpt || ''),
                proposedTags: Array.isArray(p.proposedTags) ? p.proposedTags.map(String).slice(0, 15) : [],
                rationale: String(p.rationale || ''),
              }))
          : [],
        monetizationRoadmap: Array.isArray(parsed.monetizationRoadmap)
          ? parsed.monetizationRoadmap.map(String).slice(0, 6)
          : ypp.tier1FanFunding.missingRequirements,
        policyNotice:
          'All draft metadata edits require your explicit confirmation before applying to YouTube. Final YPP eligibility and approval are evaluated by YouTube review.',
      };
    } catch {
      // Fall back to deterministic grounded summary if Gemini call fails
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    executiveDiagnosis: `Channel "${channel.title}" currently has ${channel.statistics.videoCount} published videos and ${channel.statistics.viewCount.toLocaleString()} total views. Focus on viewer retention in the first 30 seconds and consistent publishing cadence to close the watch-hour and subscriber gaps.`,
    contentIdeas: [
      {
        title: focusTopic ? `Deep Dive: ${focusTopic} (Step-by-Step Guide)` : 'Flagship High-Retention Tutorial in Your Core Niche',
        format: 'Long-form',
        hook: 'Open with the final result in the first 10 seconds before explaining the steps.',
        whyItFits: 'Longer helpful tutorials build 365-day public watch hours efficiently.',
      },
      {
        title: '3 Common Mistakes Beginners Make (60s Breakdown)',
        format: 'Shorts',
        hook: 'Start with a crisp visual contrast to improve swipe-stay rate.',
        whyItFits: 'Shorts expand top-of-funnel subscriber discovery.',
      },
    ],
    metadataProposals: videos.slice(0, 2).map((v) => ({
      videoId: v.videoId,
      currentTitle: v.title,
      proposedTitle: v.title.length < 40 ? `${v.title} — Complete Walkthrough` : v.title,
      proposedDescriptionExcerpt: v.description || `Detailed breakdown covering ${v.title}. Subscribe for more guides.`,
      proposedTags: v.tags.length > 0 ? v.tags : ['tutorial', 'guide', channel.title.toLowerCase()],
      rationale: 'Improves search clarity while preserving accurate topic representation.',
    })),
    monetizationRoadmap: [
      ...ypp.tier1FanFunding.missingRequirements,
      'Ensure all content is original or meaningfully transformative under YouTube Monetization Policies.',
      'Enable 2-Step Verification on your Google account and keep Community Guidelines standing clean.',
    ],
    policyNotice:
      'All draft metadata edits require your explicit confirmation before applying to YouTube. Final YPP eligibility and approval are evaluated by YouTube review.',
  };
}

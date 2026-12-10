import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Award,
  BarChart3,
  BookmarkPlus,
  CheckCircle2,
  DollarSign,
  Edit3,
  ExternalLink,
  FileText,
  ListVideo,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Volume2,
  Youtube,
} from 'lucide-react';
import { intelligenceApi } from '../services/intelligenceApi';
import { audioService } from '../services/audio';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../services/storage';
import { ConfirmActionModal } from '../components/ConfirmActionModal';
import type {
  NavigationTab,
  UniversalSearchResult,
  UniversalWorkspaceLaunch,
  YouTubeAnalyticsReport,
  YouTubeChannelOverview,
  YouTubeCreatorGuidance,
  YouTubePlaylistItem,
  YouTubeStudioVideo,
  YouTubeVideoDetail,
  YppEligibilityStatus,
  YppTierProgress,
} from '../types/database';

interface YouTubeIntelligenceViewProps {
  initialVideoUrl?: string;
  onNavigate?: (tab: NavigationTab) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
  workspaceAccessToken?: string | null;
  workspaceConnectedEmail?: string | null;
  workspaceConnecting?: boolean;
  onConnectWorkspace?: () => Promise<{ token: string | null; scopes: string[]; email: string | null }>;
  onClearWorkspaceToken?: () => void;
  onSignIn?: () => Promise<any>;
  workspaceLaunch?: UniversalWorkspaceLaunch | null;
}

type StudioSubMode = 'studio' | 'public_search';

export const YouTubeIntelligenceView: React.FC<YouTubeIntelligenceViewProps> = ({
  initialVideoUrl = '',
  onNavigate,
  onNotify,
  workspaceAccessToken = null,
  workspaceConnectedEmail = null,
  workspaceConnecting = false,
  onConnectWorkspace,
  onClearWorkspaceToken,
  onSignIn,
  workspaceLaunch,
}) => {
  const {
    user,
    oauthFlows,
    connectingFlowId,
    oauthDiagnostic,
    clearOAuthDiagnostic,
    connectGoogleFlow,
    disconnectGoogleFlow,
  } = useAuth();
  const [mode, setMode] = useState<StudioSubMode>(initialVideoUrl ? 'public_search' : 'studio');

  const ytReadFlow = oauthFlows?.youtube_read;
  const ytManageFlow = oauthFlows?.youtube_manage;
  const ytAnalyticsFlow = oauthFlows?.youtube_analytics;
  const ytRevenueFlow = oauthFlows?.youtube_revenue;
  const ytUploadFlow = oauthFlows?.youtube_upload;
  const hasChannelFlowConnected = Boolean(
    user &&
      (ytReadFlow?.status === 'CONNECTED' ||
        ytManageFlow?.status === 'CONNECTED' ||
        workspaceAccessToken)
  );
  const ytFlowBusy =
    connectingFlowId === 'youtube_read' ||
    connectingFlowId === 'youtube_manage' ||
    connectingFlowId === 'youtube_analytics' ||
    connectingFlowId === 'youtube_revenue' ||
    connectingFlowId === 'youtube_upload' ||
    workspaceConnecting;

  // Public Search & Video Inspector State
  const [searchQuery, setSearchQuery] = useState('');
  const [videoUrlInput, setVideoUrlInput] = useState(initialVideoUrl);
  const [videos, setVideos] = useState<UniversalSearchResult[]>([]);
  const [selectedVideo, setSelectedVideo] = useState<YouTubeVideoDetail | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [apiModeNote, setApiModeNote] = useState<string>('');
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  // Official Creator Studio State (OAuth-backed)
  const [studioLoading, setStudioLoading] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState<7 | 28 | 90>(28);
  const [myChannel, setMyChannel] = useState<YouTubeChannelOverview | null>(null);
  const [myVideos, setMyVideos] = useState<YouTubeStudioVideo[]>([]);
  const [myPlaylists, setMyPlaylists] = useState<YouTubePlaylistItem[]>([]);
  const [analytics, setAnalytics] = useState<YouTubeAnalyticsReport | null>(null);
  const [yppStatus, setYppStatus] = useState<YppEligibilityStatus | null>(null);

  // Strategy & Guidance State
  const [strategyTopic, setStrategyTopic] = useState('');
  const [strategyLoading, setStrategyLoading] = useState(false);
  const [guidance, setGuidance] = useState<YouTubeCreatorGuidance | null>(null);

  // Video Metadata Editor State
  const [editingVideo, setEditingVideo] = useState<YouTubeStudioVideo | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editTagsText, setEditTagsText] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<'public' | 'unlisted' | 'private'>('public');

  // Create Playlist State
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [newPlaylistPrivacy, setNewPlaylistPrivacy] = useState<'public' | 'unlisted' | 'private'>('private');

  // Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    title: string;
    description: string;
    impactSummary: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    if (workspaceLaunch?.subMode === 'studio') {
      setMode('studio');
    } else if (workspaceLaunch?.subMode === 'explore' || workspaceLaunch?.subMode === 'public_search') {
      setMode('public_search');
    }
  }, [workspaceLaunch?.id]);

  useEffect(() => {
    intelligenceApi
      .getExtendedPlatformStatus(workspaceAccessToken)
      .then((s) => setApiModeNote(s.youtube.detail))
      .catch(() => {});
  }, [workspaceAccessToken, ytReadFlow?.status, ytManageFlow?.status]);

  const loadStudioDashboard = async (
    daysOverride?: 7 | 28 | 90,
    tokenOverride?: string | null,
    forceAttempt?: boolean
  ) => {
    const activeToken = tokenOverride !== undefined ? tokenOverride : workspaceAccessToken;
    const canFetch =
      Boolean(user) &&
      (Boolean(forceAttempt) ||
        Boolean(activeToken) ||
        ytReadFlow?.status === 'CONNECTED' ||
        ytManageFlow?.status === 'CONNECTED');
    if (!canFetch) return;
    const days = daysOverride || analyticsDays;
    setStudioLoading(true);
    setStudioError(null);
    try {
      const [dash, plRes] = await Promise.all([
        intelligenceApi.getYouTubeStudioDashboard(activeToken || null, days),
        intelligenceApi.listYouTubePlaylists(activeToken || null).catch(() => ({ playlists: [] })),
      ]);
      setMyChannel(dash.channel);
      setMyVideos(dash.videos);
      setAnalytics(dash.analytics);
      setYppStatus(dash.ypp);
      setMyPlaylists(plRes.playlists);
    } catch (err: any) {
      if (err?.reauthRequired) {
        onClearWorkspaceToken?.();
      }
      setStudioError(err?.message || 'Failed to load YouTube Studio analytics.');
    } finally {
      setStudioLoading(false);
    }
  };

  useEffect(() => {
    if (hasChannelFlowConnected && mode === 'studio') {
      loadStudioDashboard(analyticsDays);
    }
  }, [user?.uid, workspaceAccessToken, ytReadFlow?.status, ytManageFlow?.status, analyticsDays, mode]);

  const handleConnectYouTubeFlow = async (
    flowId: 'youtube_read' | 'youtube_manage' | 'youtube_analytics' | 'youtube_revenue' | 'youtube_upload'
  ) => {
    setStudioError(null);
    clearOAuthDiagnostic();
    const res = await connectGoogleFlow(flowId);
    if (res.card?.status === 'CONNECTED') {
      audioService.playSuccess();
      onNotify?.(
        `${res.card.shortName} Authorized`,
        `Connected ${res.email || 'Google account'}. Refreshing Studio metrics...`,
        'success'
      );
      await loadStudioDashboard(analyticsDays, res.token, true);
    } else if (res.error) {
      setStudioError(res.error);
    } else if (!connectGoogleFlow && onConnectWorkspace) {
      onNavigate?.('connections');
    }
  };

  const inspectUrl = async (target: string) => {
    const clean = target.trim();
    if (!clean) return;
    setIsInspecting(true);
    setError(null);
    try {
      const detail = await intelligenceApi.inspectYouTubeVideo(clean);
      setSelectedVideo(detail);
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Failed to inspect YouTube video.');
    } finally {
      setIsInspecting(false);
    }
  };

  useEffect(() => {
    if (initialVideoUrl && initialVideoUrl.trim()) {
      setMode('public_search');
      setVideoUrlInput(initialVideoUrl);
      inspectUrl(initialVideoUrl);
    }
  }, [initialVideoUrl]);

  const handleSearchYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setError(null);
    try {
      const res = await intelligenceApi.runUniversalSearch({
        query: searchQuery.trim(),
        platforms: ['youtube'],
        limitPerPlatform: 8,
      });
      setVideos(res.results);
      const ytStatus = res.providerStatuses.find((p) => p.platform === 'youtube');
      if (ytStatus?.message) setApiModeNote(ytStatus.message);
    } catch (err: any) {
      setError(err?.message || 'YouTube search failed.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleSaveVideoToVault = async () => {
    if (!selectedVideo) return;
    setIsSaving(true);
    try {
      const summary = `${selectedVideo.aiSummaryMarkdown}\n\n## Key Takeaways\n${selectedVideo.keyTakeaways
        .map((k) => `- ${k}`)
        .join('\n')}${selectedVideo.transcriptText ? `\n\n## Transcript Excerpt\n${selectedVideo.transcriptText.slice(0, 6000)}` : ''}`;

      if (user) {
        await intelligenceApi.saveToKnowledgeVault({
          title: `YouTube: ${selectedVideo.title.slice(0, 90)}`,
          query: selectedVideo.url,
          summaryMarkdown: summary,
        });
      } else {
        db.saveKnowledgeDoc({
          id: `kb_yt_${Date.now()}`,
          title: `YouTube: ${selectedVideo.title.slice(0, 90)}`,
          category: 'Intelligence',
          snippet: selectedVideo.keyTakeaways[0] || selectedVideo.description.slice(0, 140),
          content: summary,
          fileSize: `${Math.max(1, Math.round(summary.length / 1024))} KB`,
          updatedAt: new Date().toISOString().split('T')[0],
          tags: ['youtube', selectedVideo.channelTitle],
        });
      }
      onNotify?.('Saved to Knowledge Vault', `"${selectedVideo.title}" archived cleanly.`, 'success');
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Failed to save video analysis.');
    } finally {
      setIsSaving(false);
    }
  };

  const openVideoEditor = (
    video: YouTubeStudioVideo,
    draft?: { title?: string; description?: string; tags?: string[] }
  ) => {
    setEditingVideo(video);
    setEditTitle(draft?.title ?? video.title);
    setEditDescription(draft?.description ?? video.description);
    setEditTagsText((draft?.tags ?? video.tags).join(', '));
    setEditPrivacy(
      ['public', 'unlisted', 'private'].includes(video.privacyStatus)
        ? (video.privacyStatus as 'public' | 'unlisted' | 'private')
        : 'public'
    );
  };

  const triggerConfirmedVideoUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVideo) return;
    if (ytManageFlow?.status !== 'CONNECTED') {
      void handleConnectYouTubeFlow('youtube_manage');
      return;
    }
    const tags = editTagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setConfirmModal({
      open: true,
      title: 'Confirm YouTube Video Metadata Update',
      description:
        'You are about to update live metadata on your authorized YouTube channel via the official YouTube Data API.',
      impactSummary: `Video ID: ${editingVideo.videoId}\nTitle: ${editTitle}\nPrivacy: ${editPrivacy}\nTags (${tags.length}): ${tags.slice(0, 8).join(', ')}`,
      confirmLabel: 'Apply YouTube Update',
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          const res = await intelligenceApi.updateYouTubeVideoMetadata(workspaceAccessToken, editingVideo.videoId, {
            title: editTitle,
            description: editDescription,
            tags,
            privacyStatus: editPrivacy,
            confirmed: true,
          });
          setMyVideos((prev) => prev.map((v) => (v.videoId === res.video.videoId ? res.video : v)));
          setEditingVideo(null);
          audioService.playSuccess();
          onNotify?.('YouTube Video Updated', `Saved metadata changes for "${res.video.title}".`, 'success');
        } catch (err: any) {
          setStudioError(
            err?.flowRequired === 'youtube_manage'
              ? 'YouTube Management permission (youtube.force-ssl) is required before editing video metadata. Authorize "YouTube Management" above and retry.'
              : err?.message || 'Failed to update video metadata.'
          );
        } finally {
          setConfirmBusy(false);
          setConfirmModal(null);
        }
      },
    });
  };

  const triggerConfirmedCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistTitle.trim()) return;
    if (ytManageFlow?.status !== 'CONNECTED') {
      void handleConnectYouTubeFlow('youtube_manage');
      return;
    }
    setConfirmModal({
      open: true,
      title: 'Confirm Create YouTube Playlist',
      description: 'This creates a real playlist on your authorized YouTube channel.',
      impactSummary: `Title: ${newPlaylistTitle.trim()}\nPrivacy: ${newPlaylistPrivacy}\nDescription: ${newPlaylistDesc.trim() || '(none)'}`,
      confirmLabel: 'Create Playlist',
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          const res = await intelligenceApi.createYouTubePlaylist(workspaceAccessToken, {
            title: newPlaylistTitle.trim(),
            description: newPlaylistDesc.trim(),
            privacyStatus: newPlaylistPrivacy,
            confirmed: true,
          });
          setMyPlaylists((prev) => [res.playlist, ...prev]);
          setNewPlaylistTitle('');
          setNewPlaylistDesc('');
          audioService.playSuccess();
          onNotify?.('Playlist Created', `Created playlist "${res.playlist.title}".`, 'success');
        } catch (err: any) {
          setStudioError(
            err?.flowRequired === 'youtube_manage'
              ? 'YouTube Management permission (youtube.force-ssl) is required to create playlists. Authorize "YouTube Management" above and retry.'
              : err?.message || 'Failed to create playlist.'
          );
        } finally {
          setConfirmBusy(false);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleGenerateStrategy = async () => {
    if (!hasChannelFlowConnected) return;
    setStrategyLoading(true);
    setStudioError(null);
    try {
      const res = await intelligenceApi.generateYouTubeStrategy(
        workspaceAccessToken,
        strategyTopic.trim() || undefined
      );
      setGuidance(res.guidance);
      setYppStatus(res.ypp);
      audioService.playSuccess();
    } catch (err: any) {
      setStudioError(err?.message || 'Failed to generate YouTube creator strategy.');
    } finally {
      setStrategyLoading(false);
    }
  };

  const renderTierCard = (tier: YppTierProgress, accentColor: 'cyan' | 'gold') => {
    const barClass = accentColor === 'gold' ? 'bg-amber-400' : 'bg-cyan-400';
    const borderClass = tier.eligibleThresholdMet
      ? 'border-emerald-500/40 bg-emerald-950/15'
      : 'border-slate-800 bg-slate-950/60';

    return (
      <div className={`rounded-xl border p-4 space-y-3 ${borderClass}`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-slate-100">{tier.tierName}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{tier.label}</div>
          </div>
          <span
            className={`text-[10px] font-mono uppercase ${
              tier.eligibleThresholdMet ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {tier.eligibleThresholdMet ? 'Thresholds Met' : 'In Progress'}
          </span>
        </div>

        <div className="space-y-2.5 text-xs">
          {/* Subscribers */}
          <div>
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-300 mb-1">
              <span>Subscribers</span>
              <span>
                {tier.subscribersCurrent === null ? 'Hidden' : tier.subscribersCurrent.toLocaleString()} /{' '}
                {tier.subscribersRequired.toLocaleString()}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div className={`h-full ${barClass}`} style={{ width: `${tier.subscribersPct ?? 0}%` }} />
            </div>
          </div>

          {/* 365-day Watch Hours */}
          <div>
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-300 mb-1">
              <span>365-Day Watch Hours</span>
              <span>
                {tier.watchHours365dCurrent === null
                  ? 'Unavailable'
                  : tier.watchHours365dCurrent.toLocaleString()}{' '}
                / {tier.watchHours365dRequired.toLocaleString()} hrs
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div className={`h-full ${barClass}`} style={{ width: `${tier.watchHoursPct ?? 0}%` }} />
            </div>
          </div>

          {/* 90-day Shorts Views OR 90-day Uploads */}
          <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] font-mono tabular-nums text-slate-400">
            <div>
              90d Shorts:{' '}
              <span className="text-slate-200">
                {tier.shortsViews90dCurrent === null ? '—' : tier.shortsViews90dCurrent.toLocaleString()} /{' '}
                {(tier.shortsViews90dRequired / 1_000_000).toFixed(0)}M
              </span>
            </div>
            {tier.uploads90dRequired > 0 && (
              <div className="text-right">
                90d Uploads:{' '}
                <span className="text-slate-200">
                  {tier.uploads90dCurrent} / {tier.uploads90dRequired}
                </span>
              </div>
            )}
          </div>
        </div>

        {tier.missingRequirements.length > 0 && (
          <ul className="space-y-1 text-[11px] text-slate-300 border-t border-slate-800/80 pt-2.5">
            {tier.missingRequirements.map((req, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span className="text-amber-300 mt-0.5">•</span>
                <span>{req}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  const maxDailyViews = analytics?.dailySeries.length
    ? Math.max(1, ...analytics.dailySeries.map((d) => d.views))
    : 1;

  return (
    <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6 space-y-6 pb-14">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sheikh-text-strong)] tracking-tight flex items-center gap-2.5">
            <Youtube className="w-6 h-6 text-rose-500" />
            YouTube Creator Studio &amp; Intelligence
          </h1>
          <p className="text-xs md:text-sm text-[var(--sheikh-text-muted)] mt-1">
            {mode === 'studio'
              ? 'Official YouTube Data API v3 & Analytics v2 integration. Real metrics, confirmation-gated edits, and YPP readiness.'
              : apiModeNote || 'Search public YouTube videos, inspect details, extract captions, and synthesize takeaways.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('studio')}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors ${
              mode === 'studio'
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/40'
                : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <BarChart3 size={14} />
            My Channel &amp; Creator Studio
          </button>
          <button
            type="button"
            onClick={() => setMode('public_search')}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors ${
              mode === 'public_search'
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/40'
                : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <Search size={14} />
            Public Search &amp; Video Inspector
          </button>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('connections')}
              className="px-3 py-2 rounded-lg text-xs font-mono border border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600"
            >
              Connected Apps
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODE 1: OFFICIAL MY CHANNEL & CREATOR STUDIO                          */}
      {/* ===================================================================== */}
      {mode === 'studio' && (
        <div className="space-y-6">
          {oauthDiagnostic && (
            <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="font-semibold text-rose-100">{oauthDiagnostic.message}</div>
                <p className="text-[11px] font-mono text-rose-200/80">
                  {oauthDiagnostic.code} · Flow: {oauthDiagnostic.flowId}
                  {oauthDiagnostic.requestedScopes.length > 0
                    ? ` · Scope(s): ${oauthDiagnostic.requestedScopes.join(', ')}`
                    : ''}
                </p>
              </div>
              <button type="button" onClick={clearOAuthDiagnostic} className="font-mono text-rose-300 shrink-0">
                Dismiss
              </button>
            </div>
          )}

          {/* OAuth Status & Action Bar */}
          {!hasChannelFlowConnected ? (
            <div className="titanium-panel rounded-2xl p-6 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-5 border border-amber-500/35">
              <div className="space-y-2 max-w-2xl">
                <div className="flex items-center gap-2 text-amber-300 text-xs font-mono uppercase tracking-wider">
                  <ShieldAlert size={15} />
                  {!user
                    ? 'NOT CONNECTED · Google Sign-In Required'
                    : ytReadFlow?.status === 'ERROR'
                    ? 'ERROR · YouTube Channel Read'
                    : ytReadFlow?.status === 'AUTHORIZATION REQUIRED'
                    ? 'AUTHORIZATION REQUIRED · YouTube Channel Read'
                    : 'NOT CONNECTED · Separate YouTube Authorization Required'}
                </div>
                <h2 className="text-lg font-bold text-slate-100">
                  Connect Your Authorized YouTube Channel
                </h2>
                <p className="text-xs text-slate-400 leading-relaxed">
                  SHEIKH AI requests each Google &amp; YouTube permission independently so Google never rejects combined scopes. Starting with <span className="font-mono text-slate-200">youtube.readonly</span> connects your channel identity and videos safely; Analytics, Revenue, and Management are authorized separately only when needed.
                </p>
                {ytReadFlow?.errorMessage && (
                  <p className="text-xs text-amber-300">{ytReadFlow.errorMessage}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleConnectYouTubeFlow('youtube_read')}
                  disabled={ytFlowBusy}
                  className="px-5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 text-xs font-semibold flex items-center gap-2 shrink-0 disabled:opacity-50"
                >
                  {ytFlowBusy ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <ShieldCheck size={14} className="text-emerald-600" />
                  )}
                  <span>{!user ? 'Sign In & Connect YouTube Read' : 'Connect YouTube Channel (Read)'}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="titanium-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {myChannel?.thumbnailUrl ? (
                    <img
                      src={myChannel.thumbnailUrl}
                      alt={myChannel.title}
                      className="w-11 h-11 rounded-full border border-slate-700 object-cover"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center">
                      <Youtube size={18} className="text-rose-400" />
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-slate-100">
                        {myChannel ? myChannel.title : 'Authorized YouTube Account'}
                      </h2>
                      {myChannel?.customUrl && (
                        <span className="text-xs font-mono text-cyan-300">{myChannel.customUrl}</span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-slate-400">
                      Connected as {ytReadFlow?.accountEmail || ytManageFlow?.accountEmail || workspaceConnectedEmail || user?.email}
                      {myChannel?.channelId ? ` · Channel ID: ${myChannel.channelId}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {([7, 28, 90] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setAnalyticsDays(d)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border ${
                        analyticsDays === d
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => loadStudioDashboard(analyticsDays)}
                    disabled={studioLoading}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-500 text-xs font-mono text-slate-200 flex items-center gap-1.5"
                  >
                    <RefreshCw size={13} className={studioLoading ? 'animate-spin' : ''} />
                    Refresh Metrics
                  </button>
                </div>
              </div>

              {/* Isolated Incremental YouTube Permission Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {(
                  [
                    { id: 'youtube_read', label: 'Channel Read', scope: 'youtube.readonly', flow: ytReadFlow },
                    { id: 'youtube_manage', label: 'Management', scope: 'youtube.force-ssl', flow: ytManageFlow },
                    { id: 'youtube_upload', label: 'Uploads', scope: 'youtube.upload', flow: ytUploadFlow },
                    { id: 'youtube_analytics', label: 'Analytics', scope: 'yt-analytics.readonly', flow: ytAnalyticsFlow },
                    { id: 'youtube_revenue', label: 'Revenue', scope: 'yt-analytics-monetary.readonly', flow: ytRevenueFlow },
                  ] as const
                ).map((item) => {
                  const st = item.flow?.status || 'NOT CONNECTED';
                  const isConn = st === 'CONNECTED';
                  const busy = connectingFlowId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl bg-slate-950/75 border border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-100 truncate">{item.label}</div>
                        <div
                          className={`text-[10px] font-mono truncate ${
                            isConn
                              ? 'text-emerald-400'
                              : st === 'ERROR'
                              ? 'text-rose-400'
                              : st === 'AUTHORIZATION REQUIRED'
                              ? 'text-amber-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {busy ? 'CONNECTING' : st}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!isConn ? (
                          <button
                            type="button"
                            onClick={() => handleConnectYouTubeFlow(item.id)}
                            disabled={ytFlowBusy}
                            className="px-2 py-1 rounded-md bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 text-[10px] font-mono hover:bg-cyan-500/25 disabled:opacity-50"
                          >
                            {busy ? '...' : 'Connect'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => disconnectGoogleFlow(item.id)}
                            className="px-2 py-1 rounded-md border border-slate-700 text-slate-400 hover:text-rose-300 text-[10px] font-mono"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {studioError && (
                <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-3">
                  <span>{studioError}</span>
                  <button onClick={() => setStudioError(null)} className="font-mono text-rose-300">
                    Dismiss
                  </button>
                </div>
              )}

              {studioLoading && !myChannel ? (
                <div className="titanium-panel rounded-2xl p-10 flex items-center justify-center gap-3 text-slate-300">
                  <Loader2 size={18} className="animate-spin text-cyan-400" />
                  <span className="text-xs font-mono">Fetching live YouTube Data &amp; Analytics...</span>
                </div>
              ) : myChannel && !myChannel.hasChannel ? (
                <div className="titanium-panel rounded-2xl p-6 border border-amber-500/35 space-y-2">
                  <h3 className="text-sm font-semibold text-amber-200">No Active YouTube Channel Detected</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">{myChannel.notice}</p>
                </div>
              ) : (
                <>
                  {/* Real Channel + Period Metrics Grid */}
                  <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                    <div className="titanium-panel rounded-xl p-4">
                      <div className="text-[11px] font-mono text-slate-400">Subscribers</div>
                      <div className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                        {myChannel?.statistics.hiddenSubscriberCount
                          ? 'Hidden'
                          : myChannel?.statistics.subscriberCount?.toLocaleString() ?? '0'}
                      </div>
                      <div className="text-[11px] font-mono text-cyan-300 mt-1">
                        {analytics?.available
                          ? `${analytics.summary.netSubscribers >= 0 ? '+' : ''}${analytics.summary.netSubscribers} (${analyticsDays}d)`
                          : 'Lifetime total'}
                      </div>
                    </div>

                    <div className="titanium-panel rounded-xl p-4">
                      <div className="text-[11px] font-mono text-slate-400">Channel Views</div>
                      <div className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                        {myChannel?.statistics.viewCount.toLocaleString() ?? '0'}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-1">
                        {analytics?.available ? `${analytics.summary.views.toLocaleString()} in ${analyticsDays}d` : 'Lifetime total'}
                      </div>
                    </div>

                    <div className="titanium-panel rounded-xl p-4">
                      <div className="text-[11px] font-mono text-slate-400">Watch Time ({analyticsDays}d)</div>
                      <div className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                        {analytics?.available ? `${analytics.summary.watchTimeHours.toLocaleString()}h` : '—'}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-1">
                        {analytics?.watchHours365Days !== null && analytics?.watchHours365Days !== undefined
                          ? `365d: ${analytics.watchHours365Days.toLocaleString()}h`
                          : 'Public + Private'}
                      </div>
                    </div>

                    <div className="titanium-panel rounded-xl p-4">
                      <div className="text-[11px] font-mono text-slate-400">Avg View Duration</div>
                      <div className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                        {analytics?.available
                          ? `${Math.floor(analytics.summary.averageViewDurationSeconds / 60)}m ${
                              analytics.summary.averageViewDurationSeconds % 60
                            }s`
                          : '—'}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-1">
                        {analytics?.available
                          ? `${analytics.summary.likes} likes · ${analytics.summary.comments} comments`
                          : 'Requires Analytics scope'}
                      </div>
                    </div>

                    <div className="titanium-panel rounded-xl p-4">
                      <div className="text-[11px] font-mono text-slate-400">Published Videos</div>
                      <div className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                        {myChannel?.statistics.videoCount.toLocaleString() ?? '0'}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-1">
                        Long uploads: {myChannel?.status.longUploadsStatus || 'standard'}
                      </div>
                    </div>

                    <div className="titanium-panel rounded-xl p-4 border border-amber-400/20">
                      <div className="text-[11px] font-mono text-amber-300 flex items-center gap-1">
                        <DollarSign size={12} />
                        Est. Revenue ({analyticsDays}d)
                      </div>
                      <div className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                        {analytics?.monetary.available && analytics.monetary.estimatedRevenue !== null
                          ? `$${analytics.monetary.estimatedRevenue.toFixed(2)}`
                          : 'Unavailable'}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-1 truncate" title={analytics?.monetary.reason}>
                        {analytics?.monetary.available && analytics.monetary.cpm !== null
                          ? `CPM $${analytics.monetary.cpm.toFixed(2)}`
                          : ytRevenueFlow?.status !== 'CONNECTED'
                          ? 'Separate Revenue OAuth required'
                          : 'Non-YPP or ungranted'}
                      </div>
                    </div>
                  </div>

                  {/* Honest Analytics Authorization Prompt when Analytics scope is not yet connected */}
                  {ytAnalyticsFlow?.status !== 'CONNECTED' && !analytics?.available && (
                    <div className="p-3.5 rounded-xl bg-slate-900/80 border border-cyan-500/30 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <BarChart3 size={15} className="text-cyan-400 shrink-0 mt-0.5" />
                        <span>
                          YouTube Analytics (<span className="font-mono text-slate-200">yt-analytics.readonly</span>) is authorized separately from Channel Read so you can inspect watch time, retention, and daily trends safely.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleConnectYouTubeFlow('youtube_analytics')}
                        disabled={ytFlowBusy}
                        className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold shrink-0 disabled:opacity-50"
                      >
                        Connect YouTube Analytics
                      </button>
                    </div>
                  )}

                  {/* Honest Revenue & Analytics Notice if Monetary or Analytics Unavailable */}
                  {analytics && !analytics.monetary.available && (
                    <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <DollarSign size={15} className="text-amber-300 shrink-0 mt-0.5" />
                        <span>{analytics.monetary.reason}</span>
                      </div>
                      {ytRevenueFlow?.status !== 'CONNECTED' && (
                        <button
                          type="button"
                          onClick={() => handleConnectYouTubeFlow('youtube_revenue')}
                          disabled={ytFlowBusy}
                          className="px-3.5 py-1.5 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-200 hover:bg-amber-400/25 text-xs font-medium shrink-0 disabled:opacity-50"
                        >
                          Connect Revenue Analytics
                        </button>
                      )}
                    </div>
                  )}

                  {/* Daily Analytics Views Sparkline + Previous Period Comparison */}
                  {analytics?.available && (
                    <div className="titanium-panel rounded-2xl p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                            <TrendingUp size={15} className="text-cyan-400" />
                            Daily Performance Trend ({analytics.startDate} to {analytics.endDate})
                          </h3>
                          {analytics.previousSummary && (
                            <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                              Prior {analyticsDays}d comparison: {analytics.previousSummary.views.toLocaleString()} views ·{' '}
                              {analytics.previousSummary.watchTimeHours.toLocaleString()}h watch time ·{' '}
                              {analytics.previousSummary.netSubscribers >= 0 ? '+' : ''}
                              {analytics.previousSummary.netSubscribers} net subs
                            </p>
                          )}
                        </div>
                        <div className="text-xs font-mono text-slate-300">
                          {analytics.summary.shares} shares · +{analytics.summary.subscribersGained} / -{analytics.summary.subscribersLost} subs
                        </div>
                      </div>

                      {analytics.dailySeries.length > 0 ? (
                        <div className="flex items-end gap-1 h-28 pt-2">
                          {analytics.dailySeries.map((pt) => {
                            const hPct = Math.max(4, Math.round((pt.views / maxDailyViews) * 100));
                            return (
                              <div
                                key={pt.date}
                                className="flex-1 bg-cyan-500/70 hover:bg-cyan-300 rounded-t transition-colors"
                                style={{ height: `${hPct}%` }}
                                title={`${pt.date}: ${pt.views.toLocaleString()} views · ${Math.round(
                                  pt.estimatedMinutesWatched
                                )} mins`}
                              />
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">No daily analytics rows recorded for this window yet.</p>
                      )}
                    </div>
                  )}

                  {/* PHASE 5: YPP MONETIZATION ELIGIBILITY TRACKER */}
                  {yppStatus && (
                    <div className="titanium-panel rounded-2xl p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                            <Award size={16} className="text-amber-300" />
                            YouTube Partner Program (YPP) Eligibility Tracker
                          </h3>
                          <p className="text-xs text-slate-400 mt-0.5">
                            Live comparison against official Tier 1 (Fan Funding) and Tier 2 (Ad Revenue) thresholds.
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {renderTierCard(yppStatus.tier1FanFunding, 'cyan')}
                        {renderTierCard(yppStatus.tier2AdRevenue, 'gold')}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        {yppStatus.policyChecklist.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 flex items-start gap-2.5"
                          >
                            <CheckCircle2
                              size={15}
                              className={`shrink-0 mt-0.5 ${
                                item.status === 'verified'
                                  ? 'text-emerald-400'
                                  : item.status === 'action_needed'
                                  ? 'text-rose-400'
                                  : 'text-amber-300'
                              }`}
                            />
                            <div>
                              <div className="text-xs font-medium text-slate-200">{item.label}</div>
                              <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{item.detail}</p>
                            </div>
                          </div>
                        ))}
                      </div>

                      <p className="text-[11px] text-slate-400 italic">{yppStatus.disclaimer}</p>
                    </div>
                  )}

                  {/* PHASE 5: GEMINI CREATOR GROWTH & METADATA STRATEGY */}
                  <div className="titanium-panel rounded-2xl p-5 space-y-4">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                          <Sparkles size={15} className="text-cyan-400" />
                          AI Channel Growth, Content Ideas &amp; Policy-Compliant Metadata Advisor
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Generates grounded video ideas, retention hooks, and draft title/tag optimizations you can load into the editor and confirm.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={strategyTopic}
                          onChange={(e) => setStrategyTopic(e.target.value)}
                          placeholder="Optional niche / focus topic..."
                          className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                        />
                        <button
                          type="button"
                          onClick={handleGenerateStrategy}
                          disabled={strategyLoading}
                          className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                        >
                          {strategyLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                          Generate Creator Plan
                        </button>
                      </div>
                    </div>

                    {guidance && (
                      <div className="space-y-4 pt-2 border-t border-slate-800">
                        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-200 leading-relaxed">
                          {guidance.executiveDiagnosis}
                        </div>

                        {guidance.contentIdeas.length > 0 && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {guidance.contentIdeas.map((idea, idx) => (
                              <div key={idx} className="rounded-xl bg-slate-950/60 border border-slate-800 p-3.5 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-slate-100">{idea.title}</span>
                                  <span className="text-[10px] font-mono text-cyan-300">{idea.format}</span>
                                </div>
                                <p className="text-[11px] text-amber-200/90">Hook: {idea.hook}</p>
                                <p className="text-[11px] text-slate-400">{idea.whyItFits}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        {guidance.metadataProposals.length > 0 && (
                          <div className="space-y-2.5">
                            <div className="text-xs font-semibold text-slate-200">
                              Draft Video Metadata Optimizations (Review &amp; Confirm Before Applying)
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {guidance.metadataProposals.map((prop) => {
                                const matchedVideo = myVideos.find((v) => v.videoId === prop.videoId);
                                return (
                                  <div key={prop.videoId} className="rounded-xl bg-slate-950/60 border border-slate-800 p-3.5 space-y-2">
                                    <div className="text-[11px] font-mono text-slate-400 truncate">
                                      Current: {prop.currentTitle}
                                    </div>
                                    <div className="text-xs font-semibold text-cyan-300">
                                      Draft Title: {prop.proposedTitle}
                                    </div>
                                    <p className="text-[11px] text-slate-400 line-clamp-2">
                                      {prop.proposedDescriptionExcerpt}
                                    </p>
                                    <p className="text-[11px] text-slate-300">{prop.rationale}</p>
                                    {matchedVideo && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openVideoEditor(matchedVideo, {
                                            title: prop.proposedTitle,
                                            description: prop.proposedDescriptionExcerpt,
                                            tags: prop.proposedTags,
                                          })
                                        }
                                        className="px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 text-[11px] font-medium hover:bg-cyan-500/25"
                                      >
                                        Load Draft into Editor
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <p className="text-[11px] text-slate-400">{guidance.policyNotice}</p>
                      </div>
                    )}
                  </div>

                  {/* Video Metadata Editor Drawer/Panel */}
                  {editingVideo && (
                    <form
                      onSubmit={triggerConfirmedVideoUpdate}
                      className="titanium-panel-glow rounded-2xl p-5 border border-cyan-400/40 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                          <Edit3 size={15} className="text-cyan-400" />
                          Edit YouTube Video Metadata ({editingVideo.videoId})
                        </h3>
                        <button
                          type="button"
                          onClick={() => setEditingVideo(null)}
                          className="text-xs font-mono text-slate-400 hover:text-white"
                        >
                          Close
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-mono text-slate-400 mb-1">Video Title (max 100)</label>
                          <input
                            type="text"
                            maxLength={100}
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-mono text-slate-400 mb-1">Privacy Status</label>
                          <select
                            value={editPrivacy}
                            onChange={(e) => setEditPrivacy(e.target.value as any)}
                            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100"
                          >
                            <option value="public">Public</option>
                            <option value="unlisted">Unlisted</option>
                            <option value="private">Private</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-mono text-slate-400 mb-1">Description</label>
                        <textarea
                          rows={4}
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-mono text-slate-400 mb-1">Tags (comma separated)</label>
                        <input
                          type="text"
                          value={editTagsText}
                          onChange={(e) => setEditTagsText(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {ytManageFlow?.status !== 'CONNECTED' ? (
                          <button
                            type="button"
                            onClick={() => handleConnectYouTubeFlow('youtube_manage')}
                            disabled={ytFlowBusy}
                            className="px-3.5 py-2 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-medium hover:bg-amber-500/25"
                          >
                            Authorize YouTube Management (youtube.force-ssl)
                          </button>
                        ) : (
                          <span className="text-[11px] font-mono text-emerald-400">
                            YouTube Management authorized (youtube.force-ssl)
                          </span>
                        )}
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingVideo(null)}
                            className="px-3.5 py-2 rounded-lg border border-slate-700 text-xs text-slate-300"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
                          >
                            {ytManageFlow?.status !== 'CONNECTED'
                              ? 'Authorize Management to Save'
                              : 'Review & Confirm YouTube Update'}
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {/* Channel Videos & Playlists Grid */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                    <div className="xl:col-span-8 titanium-panel rounded-2xl p-5 space-y-4">
                      <h3 className="text-sm font-semibold text-slate-100">
                        Uploaded Channel Videos ({myVideos.length})
                      </h3>
                      {myVideos.length === 0 ? (
                        <p className="text-xs text-slate-400">No uploaded videos returned for this channel.</p>
                      ) : (
                        <div className="space-y-3">
                          {myVideos.map((v) => (
                            <div
                              key={v.videoId}
                              className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="flex items-start gap-3 min-w-0">
                                {v.thumbnailUrl && (
                                  <img
                                    src={v.thumbnailUrl}
                                    alt={v.title}
                                    className="w-24 aspect-video rounded-lg object-cover border border-slate-800 shrink-0"
                                  />
                                )}
                                <div className="min-w-0 space-y-1">
                                  <div className="text-xs font-semibold text-slate-100 truncate">{v.title}</div>
                                  <div className="text-[11px] font-mono text-slate-400">
                                    {v.privacyStatus.toUpperCase()} {v.isShort ? '· SHORT' : ''} ·{' '}
                                    {v.statistics.viewCount.toLocaleString()} views · {v.statistics.likeCount} likes ·{' '}
                                    {v.statistics.commentCount} comments
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openVideoEditor(v)}
                                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400 text-xs text-slate-200 flex items-center gap-1"
                                >
                                  <Edit3 size={12} />
                                  Edit Metadata
                                </button>
                                <a
                                  href={`https://www.youtube.com/watch?v=${v.videoId}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-cyan-300"
                                >
                                  <ExternalLink size={13} />
                                </a>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="xl:col-span-4 titanium-panel rounded-2xl p-5 space-y-4">
                      <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                        <ListVideo size={15} className="text-cyan-400" />
                        Playlists ({myPlaylists.length})
                      </h3>

                      <form onSubmit={triggerConfirmedCreatePlaylist} className="space-y-2.5 p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-slate-400">Create Playlist (Confirmation Required)</span>
                          {ytManageFlow?.status !== 'CONNECTED' && (
                            <span className="text-[10px] font-mono text-amber-300">Requires Management OAuth</span>
                          )}
                        </div>
                        <input
                          type="text"
                          value={newPlaylistTitle}
                          onChange={(e) => setNewPlaylistTitle(e.target.value)}
                          placeholder="Playlist title..."
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100"
                        />
                        <div className="flex gap-2">
                          <select
                            value={newPlaylistPrivacy}
                            onChange={(e) => setNewPlaylistPrivacy(e.target.value as any)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100"
                          >
                            <option value="private">Private</option>
                            <option value="unlisted">Unlisted</option>
                            <option value="public">Public</option>
                          </select>
                          <button
                            type="submit"
                            disabled={!newPlaylistTitle.trim()}
                            className="flex-1 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-40"
                          >
                            <Plus size={12} />
                            {ytManageFlow?.status !== 'CONNECTED' ? 'Authorize & Create' : 'Create'}
                          </button>
                        </div>
                      </form>

                      <div className="space-y-2">
                        {myPlaylists.length === 0 ? (
                          <p className="text-xs text-slate-400">No playlists found on this channel.</p>
                        ) : (
                          myPlaylists.map((pl) => (
                            <div
                              key={pl.playlistId}
                              className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 space-y-1"
                            >
                              <div className="text-xs font-semibold text-slate-100">{pl.title}</div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {pl.privacyStatus} · {pl.itemCount} item(s)
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODE 2: PUBLIC SEARCH & VIDEO INSPECTOR (PRESERVED)                   */}
      {/* ===================================================================== */}
      {mode === 'public_search' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form onSubmit={handleSearchYouTube} className="titanium-panel rounded-2xl p-4 flex gap-2.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search YouTube videos or channels..."
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-sm text-[var(--sheikh-text-strong)] focus:outline-none focus:border-[var(--sheikh-accent)]"
              />
              <button
                type="submit"
                disabled={isSearching || !searchQuery.trim()}
                className="px-4 py-2.5 rounded-xl text-xs font-medium bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
              >
                {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                Search Videos
              </button>
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                inspectUrl(videoUrlInput);
              }}
              className="titanium-panel rounded-2xl p-4 flex gap-2.5"
            >
              <input
                type="text"
                value={videoUrlInput}
                onChange={(e) => setVideoUrlInput(e.target.value)}
                placeholder="Paste YouTube watch URL or 11-char ID to inspect & summarize..."
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-sm text-[var(--sheikh-text-strong)] focus:outline-none focus:border-[var(--sheikh-accent)]"
              />
              <button
                type="submit"
                disabled={isInspecting || !videoUrlInput.trim()}
                className="px-4 py-2.5 rounded-xl text-xs font-medium border border-[var(--sheikh-accent)]/50 text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/10 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
              >
                {isInspecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Inspect Video
              </button>
            </form>
          </div>

          {error && (
            <div className="p-4 rounded-xl border border-rose-500/35 bg-rose-500/10 text-sm text-rose-400">{error}</div>
          )}

          {selectedVideo && (
            <div className="titanium-panel-glow rounded-2xl p-6 space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 space-y-3">
                  <div className="relative aspect-video rounded-xl overflow-hidden border border-[var(--sheikh-border)] bg-slate-900">
                    {!imgErrors[selectedVideo.videoId] ? (
                      <img
                        src={selectedVideo.thumbnailUrl}
                        alt={selectedVideo.title}
                        referrerPolicy="no-referrer"
                        onError={() => setImgErrors((p) => ({ ...p, [selectedVideo.videoId]: true }))}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-slate-900 text-slate-400 text-xs">
                        Preview thumbnail unavailable
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={selectedVideo.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-lg text-xs font-medium bg-rose-500/15 border border-rose-500/40 text-rose-400 hover:bg-rose-500/25 flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Watch on YouTube
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        audioService.speakWithGeminiTTS({
                          text: selectedVideo.aiSummaryMarkdown,
                          mood: 'focused',
                        })
                      }
                      className="px-3.5 py-2 rounded-lg text-xs font-medium border border-[var(--sheikh-border)] text-[var(--sheikh-text)] hover:border-[var(--sheikh-accent)] flex items-center gap-1.5"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      Speak Summary
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveVideoToVault}
                      disabled={isSaving}
                      className="px-3.5 py-2 rounded-lg text-xs font-medium bg-cyan-500 text-slate-950 hover:bg-cyan-400 flex items-center gap-1.5"
                    >
                      {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                      Save to Vault
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-7 space-y-4">
                  <div>
                    <div className="text-xs text-[var(--sheikh-text-muted)]">
                      <span className="text-[var(--sheikh-accent)] font-medium">{selectedVideo.channelTitle}</span>
                      {selectedVideo.publishedAt && ` · ${selectedVideo.publishedAt}`}
                      {selectedVideo.duration && ` · ${selectedVideo.duration}`}
                      {typeof selectedVideo.viewCount === 'number' &&
                        ` · ${selectedVideo.viewCount.toLocaleString()} views`}
                    </div>
                    <h2 className="text-lg font-bold text-[var(--sheikh-text-strong)] mt-1">{selectedVideo.title}</h2>
                    {selectedVideo.notice && (
                      <p className="text-xs text-amber-400 mt-1">{selectedVideo.notice}</p>
                    )}
                  </div>

                  {selectedVideo.keyTakeaways.length > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold text-[var(--sheikh-accent)] uppercase tracking-wider mb-1.5">
                        Key Takeaways
                      </h3>
                      <ul className="space-y-1 text-sm text-[var(--sheikh-text)] list-disc pl-5">
                        {selectedVideo.keyTakeaways.map((tk, idx) => (
                          <li key={idx}>{tk}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{selectedVideo.aiSummaryMarkdown}</ReactMarkdown>
                  </div>

                  {selectedVideo.transcriptAvailable && selectedVideo.transcriptText && (
                    <details className="rounded-xl border border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] p-3">
                      <summary className="cursor-pointer text-xs font-medium text-[var(--sheikh-text-strong)] flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-[var(--sheikh-accent)]" />
                        Available Captions / Transcript ({selectedVideo.transcriptSource})
                      </summary>
                      <p className="mt-2.5 text-xs text-[var(--sheikh-text-muted)] leading-relaxed whitespace-pre-wrap max-h-60 overflow-y-auto">
                        {selectedVideo.transcriptText}
                      </p>
                    </details>
                  )}
                </div>
              </div>
            </div>
          )}

          {videos.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {videos.map((v) => (
                <div key={v.id} className="titanium-panel rounded-xl p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-2.5">
                    <div className="relative aspect-video rounded-lg overflow-hidden border border-[var(--sheikh-border)] bg-slate-900">
                      {v.thumbnailUrl && !imgErrors[v.id] ? (
                        <img
                          src={v.thumbnailUrl}
                          alt={v.title}
                          referrerPolicy="no-referrer"
                          onError={() => setImgErrors((p) => ({ ...p, [v.id]: true }))}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-[var(--sheikh-text-muted)]">
                          YouTube Video
                        </div>
                      )}
                    </div>
                    <div className="text-xs text-[var(--sheikh-text-muted)] truncate">
                      {v.sourceName}
                      {v.publishedAt && ` · ${v.publishedAt}`}
                      {v.duration && ` · ${v.duration}`}
                    </div>
                    <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)] line-clamp-2">{v.title}</h3>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--sheikh-border)]">
                    <button
                      type="button"
                      onClick={() => inspectUrl(v.url)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--sheikh-accent)]/15 text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/25 flex items-center gap-1"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Inspect &amp; Summarize
                    </button>
                    <a
                      href={v.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-accent)]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {confirmModal && (
        <ConfirmActionModal
          isOpen={confirmModal.open}
          title={confirmModal.title}
          description={confirmModal.description}
          impactSummary={confirmModal.impactSummary}
          confirmLabel={confirmModal.confirmLabel}
          isProcessing={confirmBusy}
          onCancel={() => !confirmBusy && setConfirmModal(null)}
          onConfirm={confirmModal.onConfirm}
        />
      )}
    </div>
  );
};

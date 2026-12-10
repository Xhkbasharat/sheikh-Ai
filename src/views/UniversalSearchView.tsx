import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  BookmarkPlus,
  Check,
  Columns2,
  ExternalLink,
  FileText,
  Globe,
  History,
  Loader2,
  Mic,
  MicOff,
  Play,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { intelligenceApi } from '../services/intelligenceApi';
import { audioService } from '../services/audio';
import { db } from '../services/storage';
import { useAuth } from '../contexts/AuthContext';
import type {
  NavigationTab,
  SearchComparisonResult,
  SearchContentType,
  SearchDateRange,
  SearchHistoryEntry,
  SearchPlatform,
  SearchSortBy,
  UniversalSearchResponse,
  UniversalSearchResult,
} from '../types/database';

interface UniversalSearchViewProps {
  initialQuery?: string;
  onNavigate?: (tab: NavigationTab) => void;
  onOpenInBrowser?: (url: string) => void;
  onInspectYouTube?: (url: string) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
  onVoiceAppearanceCommand?: (text: string) => boolean;
}

const PLATFORM_OPTIONS: Array<{ id: SearchPlatform; label: string }> = [
  { id: 'google', label: 'Google' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'wikipedia', label: 'Wikipedia' },
  { id: 'reddit', label: 'Reddit' },
  { id: 'news', label: 'News' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' },
];

const QUICK_PROMPTS = [
  'Latest breakthroughs in humanoid robotics 2026',
  'Autonomous AI agents architecture benchmarks',
  'Renewable grid battery storage technologies',
  'Quantum error correction milestones',
];

const ResultThumbnail: React.FC<{ src?: string | null; title: string; platformLabel: string }> = ({
  src,
  title,
  platformLabel,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="w-full h-36 rounded-lg border border-[var(--sheikh-border)] bg-gradient-to-br from-slate-800/40 via-slate-900/50 to-cyan-950/30 flex flex-col items-center justify-center p-3 text-center">
        <Globe className="w-6 h-6 text-[var(--sheikh-accent)] opacity-75 mb-1.5" />
        <span className="text-[11px] font-medium text-[var(--sheikh-text-muted)] line-clamp-2">
          {platformLabel} · {title}
        </span>
      </div>
    );
  }

  return (
    <div className="relative w-full h-36 rounded-lg overflow-hidden border border-[var(--sheikh-border)] bg-slate-900/60">
      <img
        src={src}
        alt={title}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
    </div>
  );
};

export const UniversalSearchView: React.FC<UniversalSearchViewProps> = ({
  initialQuery = '',
  onNavigate,
  onOpenInBrowser,
  onInspectYouTube,
  onNotify,
  onVoiceAppearanceCommand,
}) => {
  const { user } = useAuth();
  const [query, setQuery] = useState(initialQuery);
  const [selectedPlatforms, setSelectedPlatforms] = useState<SearchPlatform[]>([
    'google',
    'youtube',
    'wikipedia',
    'reddit',
    'news',
  ]);
  const [dateRange, setDateRange] = useState<SearchDateRange>('any');
  const [sortBy, setSortBy] = useState<SearchSortBy>('relevance');
  const [contentType, setContentType] = useState<SearchContentType>('all');
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<UniversalSearchResponse | null>(null);

  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [isComparing, setIsComparing] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [comparison, setComparison] = useState<SearchComparisonResult | null>(null);
  const [multiSummary, setMultiSummary] = useState<string | null>(null);
  const [isSavingVault, setIsSavingVault] = useState(false);
  const [vaultSavedMsg, setVaultSavedMsg] = useState<string | null>(null);

  const [history, setHistory] = useState<SearchHistoryEntry[]>([]);
  const [isListeningVoice, setIsListeningVoice] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!user) return;
    try {
      const res = await intelligenceApi.getSearchHistory();
      setHistory(res.history || []);
    } catch {
      // Non-fatal
    }
  }, [user]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const executeSearch = useCallback(
    async (overrideQuery?: string) => {
      const q = (overrideQuery ?? query).trim();
      if (!q) return;

      if (onVoiceAppearanceCommand?.(q)) {
        return;
      }

      audioService.playClick();
      setIsSearching(true);
      setError(null);
      setComparison(null);
      setMultiSummary(null);
      setVaultSavedMsg(null);
      setCompareIds([]);

      try {
        const res = await intelligenceApi.runUniversalSearch({
          query: q,
          platforms: selectedPlatforms,
          dateRange,
          sortBy,
          contentType,
          limitPerPlatform: 6,
        });
        setResponse(res);
        audioService.playSuccess();
        loadHistory();
      } catch (err: any) {
        setError(err?.message || 'Universal Search failed.');
        audioService.playAlert();
      } finally {
        setIsSearching(false);
      }
    },
    [query, selectedPlatforms, dateRange, sortBy, contentType, loadHistory, onVoiceAppearanceCommand]
  );

  useEffect(() => {
    if (initialQuery && initialQuery.trim()) {
      setQuery(initialQuery);
      executeSearch(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const togglePlatform = (id: SearchPlatform) => {
    setSelectedPlatforms((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((p) => p !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const toggleCompareItem = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 6) return prev;
      return [...prev, id];
    });
  };

  const selectedCompareItems = useMemo(() => {
    if (!response) return [];
    return response.results.filter((r) => compareIds.includes(r.id));
  }, [response, compareIds]);

  const handleCompareSelected = async () => {
    if (selectedCompareItems.length < 2) return;
    setIsComparing(true);
    setError(null);
    try {
      const cmp = await intelligenceApi.compareResults({
        query: response?.query || query,
        items: selectedCompareItems,
      });
      setComparison(cmp);
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Comparison failed.');
    } finally {
      setIsComparing(false);
    }
  };

  const handleSummarizeSelected = async () => {
    if (selectedCompareItems.length < 1) return;
    setIsSummarizing(true);
    setError(null);
    try {
      const res = await intelligenceApi.summarizeResults({
        query: response?.query || query,
        items: selectedCompareItems,
      });
      setMultiSummary(res.summaryMarkdown);
      audioService.playSuccess();
      onNotify?.(
        'Summary Generated',
        `Synthesized briefing across ${selectedCompareItems.length} selected source${selectedCompareItems.length === 1 ? '' : 's'}.`,
        'success'
      );
    } catch (err: any) {
      setError(err?.message || 'Summarization failed.');
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleSaveToVault = async (singleItem?: UniversalSearchResult) => {
    if (!response && !singleItem) return;
    setIsSavingVault(true);
    setVaultSavedMsg(null);
    try {
      const title = singleItem
        ? singleItem.title.slice(0, 100)
        : `Research: ${(response?.query || query).slice(0, 80)}`;
      const summaryMarkdown = singleItem
        ? `${singleItem.description}\n\nSource: [${singleItem.sourceName}](${singleItem.url})`
        : multiSummary || response?.aiSynthesisMarkdown || '';
      const resultsToSave = singleItem ? [singleItem] : (response?.results || []).slice(0, 12);

      if (user) {
        const res = await intelligenceApi.saveToKnowledgeVault({
          title,
          query: response?.query || query || title,
          summaryMarkdown,
          results: resultsToSave,
          comparison,
        });
        setVaultSavedMsg(`Saved "${res.document.title}" (${res.document.chunkCount} indexed vector chunks).`);
        onNotify?.('Knowledge Vault Updated', `Saved "${res.document.title}" cleanly.`, 'success');
      } else {
        db.saveKnowledgeDoc({
          id: `kb_${Date.now()}`,
          title,
          category: 'Intelligence',
          snippet: summaryMarkdown.slice(0, 160),
          content: summaryMarkdown,
          fileSize: `${Math.max(1, Math.round(summaryMarkdown.length / 1024))} KB`,
          updatedAt: new Date().toISOString().split('T')[0],
          tags: response?.platformsRequested || ['search'],
        });
        setVaultSavedMsg(`Saved "${title}" into local Knowledge Vault.`);
        onNotify?.('Saved Locally', `Saved "${title}" to local Knowledge Vault.`, 'success');
      }
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Could not save to Knowledge Vault.');
    } finally {
      setIsSavingVault(false);
    }
  };

  const handleVoiceSearch = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Browser speech recognition is unavailable here; type your query or use Live Voice Studio.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setIsListeningVoice(true);
    rec.onresult = (evt: any) => {
      const transcript = String(evt?.results?.[0]?.[0]?.transcript || '').trim();
      setIsListeningVoice(false);
      if (transcript) {
        setQuery(transcript);
        executeSearch(transcript);
      }
    };
    rec.onerror = () => setIsListeningVoice(false);
    rec.onend = () => setIsListeningVoice(false);
    rec.start();
  };

  const handleDeleteHistory = async (id: string) => {
    try {
      await intelligenceApi.deleteSearchHistoryItem(id);
      setHistory((prev) => prev.filter((h) => h.id !== id));
    } catch {}
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sheikh-text-strong)] tracking-tight">
            Universal Platform Search
          </h1>
          <p className="text-sm text-[var(--sheikh-text-muted)] mt-1">
            Live multi-platform intelligence across Google Search, YouTube, Wikipedia, Reddit, News, and authorized Facebook & Instagram accounts.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onNavigate && (
            <button
              onClick={() => onNavigate('youtube')}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] text-[var(--sheikh-text)] hover:border-[var(--sheikh-accent)] transition-colors whitespace-nowrap"
            >
              YouTube Studio
            </button>
          )}
          {onNavigate && (
            <button
              onClick={() => onNavigate('social')}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] text-[var(--sheikh-text)] hover:border-[var(--sheikh-accent)] transition-colors whitespace-nowrap"
            >
              Social Auth
            </button>
          )}
        </div>
      </div>

      {/* Search Bar & Platform Filters */}
      <div className="titanium-panel rounded-2xl p-5 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeSearch();
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--sheikh-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Google, YouTube, Wikipedia, Reddit, News — or say 'Sheikh, activate electric blue theme'..."
              className="w-full pl-10 pr-11 py-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-sm text-[var(--sheikh-text-strong)] placeholder:text-[var(--sheikh-text-muted)] focus:outline-none focus:border-[var(--sheikh-accent)]"
            />
            <button
              type="button"
              onClick={handleVoiceSearch}
              title="Voice Search"
              className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg transition-colors ${
                isListeningVoice
                  ? 'bg-rose-500/20 text-rose-400'
                  : 'text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-accent)]'
              }`}
            >
              {isListeningVoice ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          </div>
          <button
            type="submit"
            disabled={isSearching || !query.trim()}
            className="px-6 py-3 rounded-xl font-medium text-sm bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors disabled:opacity-50 flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            {isSearching ? 'Searching...' : 'Search Platforms'}
          </button>
        </form>

        {/* Interactive Platform & Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {PLATFORM_OPTIONS.map((p) => {
              const active = selectedPlatforms.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => togglePlatform(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--sheikh-accent)]/15 border-[var(--sheikh-accent)] text-[var(--sheikh-accent)]'
                      : 'border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text)]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as SearchDateRange)}
              aria-label="Date range filter"
              className="px-2.5 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[var(--sheikh-text)]"
            >
              <option value="any">Any time</option>
              <option value="day">Past 24 hours</option>
              <option value="week">Past week</option>
              <option value="month">Past month</option>
              <option value="year">Past year</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SearchSortBy)}
              aria-label="Sort order"
              className="px-2.5 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[var(--sheikh-text)]"
            >
              <option value="relevance">Relevance</option>
              <option value="recent">Most recent</option>
              <option value="popular">Most popular</option>
            </select>

            <select
              value={contentType}
              onChange={(e) => setContentType(e.target.value as SearchContentType)}
              aria-label="Content type filter"
              className="px-2.5 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[var(--sheikh-text)]"
            >
              <option value="all">All formats</option>
              <option value="article">Articles</option>
              <option value="video">Videos</option>
              <option value="reference">Reference</option>
              <option value="discussion">Discussions</option>
              <option value="social">Social Pages</option>
            </select>
          </div>
        </div>

        {/* Quick prompts when empty */}
        {!response && !isSearching && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-[var(--sheikh-text-muted)]">
            <span>Suggested:</span>
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                onClick={() => {
                  setQuery(qp);
                  executeSearch(qp);
                }}
                className="underline decoration-dotted underline-offset-4 hover:text-[var(--sheikh-accent)] transition-colors text-left"
              >
                {qp}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/35 bg-rose-500/10 text-sm text-rose-400">
          {error}
        </div>
      )}

      {vaultSavedMsg && (
        <div className="p-4 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-sm text-emerald-400 flex items-center justify-between gap-3">
          <span>{vaultSavedMsg}</span>
          {onNavigate && (
            <button
              onClick={() => onNavigate('knowledge')}
              className="text-xs underline underline-offset-2 font-medium whitespace-nowrap"
            >
              Open Knowledge Vault
            </button>
          )}
        </div>
      )}

      {/* Results & Research Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Results Column */}
        <div className="lg:col-span-8 space-y-6">
          {response && (
            <>
              {/* Provider Transparency Line (Zero-Pill plain metadata) */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--sheikh-text-muted)] px-1">
                <span className="font-medium text-[var(--sheikh-text)]">
                  {response.results.length} results · {response.latencyMs}ms
                </span>
                {response.providerStatuses.map((ps) => (
                  <span key={ps.platform} title={ps.message || ps.mode}>
                    {ps.label}:{' '}
                    <span
                      className={
                        ps.status === 'ok'
                          ? 'text-emerald-400'
                          : ps.status === 'auth_required'
                          ? 'text-amber-400'
                          : 'text-rose-400'
                      }
                    >
                      {ps.status === 'ok'
                        ? `${ps.resultCount} found`
                        : ps.status === 'auth_required'
                        ? 'OAuth required'
                        : ps.status}
                    </span>
                  </span>
                ))}
              </div>

              {/* Auth Notice if Facebook/Instagram requested while disconnected */}
              {response.providerStatuses.some((ps) => ps.status === 'auth_required') && (
                <div className="titanium-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--sheikh-text-muted)]">
                  <div>
                    Facebook & Instagram results require authorized Meta OAuth permissions for Pages & Business accounts. Private profiles and messages are never accessed.
                  </div>
                  {onNavigate && (
                    <button
                      onClick={() => onNavigate('social')}
                      className="px-3 py-1.5 rounded-lg border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/10 whitespace-nowrap shrink-0"
                    >
                      Configure Meta OAuth
                    </button>
                  )}
                </div>
              )}

              {/* AI Multi-Source Synthesis Card */}
              {(multiSummary || response.aiSynthesisMarkdown) && (
                <div className="titanium-panel-glow rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[var(--sheikh-accent)]" />
                      <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                        {multiSummary ? 'Focused Summary of Selected Results' : 'Cross-Platform AI Synthesis'}
                      </h2>
                      {multiSummary && response.aiSynthesisMarkdown && (
                        <button
                          type="button"
                          onClick={() => setMultiSummary(null)}
                          className="text-[11px] text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-accent)] underline underline-offset-2 ml-1"
                        >
                          Show full synthesis
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          audioService.speakWithGeminiTTS({
                            text: multiSummary || response.aiSynthesisMarkdown,
                            mood: 'curious',
                          })
                        }
                        className="px-3 py-1.5 rounded-lg text-xs border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-text)] whitespace-nowrap"
                      >
                        Speak Summary
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveToVault()}
                        disabled={isSavingVault}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/15 border border-cyan-500/40 text-cyan-400 hover:bg-cyan-500/25 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        {isSavingVault ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                        Save to Knowledge Vault
                      </button>
                    </div>
                  </div>
                  <div className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {multiSummary || response.aiSynthesisMarkdown}
                    </ReactMarkdown>
                  </div>
                </div>
              )}

              {/* Side-by-Side Comparison & Multi-Result Summary Action Bar */}
              {compareIds.length > 0 && (
                <div className="titanium-panel rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[var(--sheikh-text)] tabular-nums">
                    {compareIds.length} result{compareIds.length === 1 ? '' : 's'} selected
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCompareIds([])}
                      className="px-2.5 py-1.5 rounded-lg text-xs text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text)]"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      disabled={compareIds.length < 1 || isSummarizing}
                      onClick={handleSummarizeSelected}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--sheikh-accent)]/50 bg-[var(--sheikh-accent)]/12 text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/20 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {isSummarizing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                      Summarize Selected ({compareIds.length})
                    </button>
                    <button
                      type="button"
                      disabled={compareIds.length < 2 || isComparing}
                      onClick={handleCompareSelected}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-cyan-500 text-slate-950 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {isComparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Columns2 className="w-3.5 h-3.5" />}
                      Compare Selected ({compareIds.length})
                    </button>
                  </div>
                </div>
              )}

              {/* Comparison Panel */}
              {comparison && (
                <div className="titanium-panel rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-base font-semibold text-[var(--sheikh-text-strong)]">
                      Side-by-Side Source Comparison ({comparison.comparedCount} sources)
                    </h3>
                    <button
                      type="button"
                      onClick={() => setComparison(null)}
                      className="p-1 text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text)]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-sm text-[var(--sheikh-text)] leading-relaxed">{comparison.summaryMarkdown}</p>
                  {comparison.comparisonMatrix.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)]">
                            <th className="py-2 pr-4 font-medium">Dimension</th>
                            <th className="py-2 font-medium">Source Findings</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--sheikh-border)]">
                          {comparison.comparisonMatrix.map((row, idx) => (
                            <tr key={idx}>
                              <td className="py-2.5 pr-4 font-medium text-[var(--sheikh-text-strong)] align-top whitespace-nowrap">
                                {row.dimension}
                              </td>
                              <td className="py-2.5 space-y-1.5">
                                {row.findingsBySource.map((f, fIdx) => (
                                  <div key={fIdx} className="text-[var(--sheikh-text)]">
                                    <span className="font-medium text-[var(--sheikh-accent)]">{f.sourceTitle}</span>{' '}
                                    <span className="text-[var(--sheikh-text-muted)]">({f.platform})</span>: {f.detail}
                                  </div>
                                ))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div>
                      <div className="font-semibold text-emerald-400 mb-1">Consensus Points</div>
                      <ul className="space-y-1 text-[var(--sheikh-text-muted)] list-disc pl-4">
                        {comparison.agreements.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="font-semibold text-amber-400 mb-1">Differences & Caveats</div>
                      <ul className="space-y-1 text-[var(--sheikh-text-muted)] list-disc pl-4">
                        {[...comparison.differences, ...comparison.credibilityNotes].map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {/* Search Result Cards */}
              {response.results.length === 0 ? (
                <div className="titanium-panel rounded-2xl p-8 text-center text-sm text-[var(--sheikh-text-muted)]">
                  No results matched the active filters across the selected platforms. Try broadening platforms or switching format filter to All.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {response.results.map((item) => {
                    const isChecked = compareIds.includes(item.id);
                    return (
                      <div
                        key={item.id}
                        className={`titanium-panel rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors ${
                          isChecked ? 'border-[var(--sheikh-accent)]' : ''
                        }`}
                      >
                        <div className="space-y-3">
                          {(item.thumbnailUrl || item.platform === 'youtube') && (
                            <ResultThumbnail
                              src={item.thumbnailUrl}
                              title={item.title}
                              platformLabel={item.platformLabel}
                            />
                          )}

                          <div>
                            <div className="text-xs text-[var(--sheikh-text-muted)] mb-1 truncate">
                              <span className="text-[var(--sheikh-accent)] font-medium">{item.platformLabel}</span>
                              {' · '}
                              <span>{item.sourceName}</span>
                              {item.publishedAt && (
                                <>
                                  {' · '}
                                  <span className="tabular-nums">{item.publishedAt}</span>
                                </>
                              )}
                              {item.duration && (
                                <>
                                  {' · '}
                                  <span className="tabular-nums">{item.duration}</span>
                                </>
                              )}
                            </div>

                            <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)] leading-snug line-clamp-2">
                              {item.title}
                            </h3>
                          </div>

                          <p className="text-xs text-[var(--sheikh-text-muted)] leading-relaxed line-clamp-3">
                            {item.description}
                          </p>

                          {item.metrics && (item.metrics.views || item.metrics.score || item.metrics.comments) && (
                            <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                              {typeof item.metrics.views === 'number' && `${item.metrics.views.toLocaleString()} views `}
                              {typeof item.metrics.score === 'number' && `${item.metrics.score.toLocaleString()} upvotes `}
                              {typeof item.metrics.comments === 'number' && `· ${item.metrics.comments.toLocaleString()} comments`}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--sheikh-border)]">
                          <button
                            type="button"
                            onClick={() => toggleCompareItem(item.id)}
                            className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1 transition-colors ${
                              isChecked
                                ? 'bg-[var(--sheikh-accent)]/20 text-[var(--sheikh-accent)]'
                                : 'text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text)]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            Compare
                          </button>

                          <div className="flex items-center gap-1.5">
                            {item.platform === 'youtube' && onInspectYouTube && (
                              <button
                                type="button"
                                onClick={() => onInspectYouTube(item.url)}
                                className="px-2.5 py-1 rounded-md text-xs border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-text)] flex items-center gap-1"
                              >
                                <Play className="w-3 h-3" />
                                Inspect
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSaveToVault(item)}
                              title="Save to Knowledge Vault"
                              className="p-1.5 rounded-md text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-accent)]"
                            >
                              <BookmarkPlus className="w-3.5 h-3.5" />
                            </button>
                            {onOpenInBrowser && (
                              <button
                                type="button"
                                onClick={() => onOpenInBrowser(item.url)}
                                className="px-2.5 py-1 rounded-md text-xs border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-text)]"
                              >
                                Browser
                              </button>
                            )}
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-md text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-accent)]"
                              title="Open source link"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {!response && !isSearching && (
            <div className="titanium-panel rounded-2xl p-8 space-y-3">
              <h2 className="text-base font-semibold text-[var(--sheikh-text-strong)]">
                Research Workspace Ready
              </h2>
              <p className="text-sm text-[var(--sheikh-text-muted)] leading-relaxed">
                Enter any topic above to search across Google Search grounding, YouTube videos, Wikipedia references, Reddit threads, news, and authorized Meta social pages simultaneously. Select multiple results to run a structured comparison or archive findings directly into your Knowledge Vault.
              </p>
            </div>
          )}
        </div>

        {/* Right Research History & Comparison Sidebar */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="titanium-panel rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[var(--sheikh-accent)]" />
                <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                  Recent Search History
                </h3>
              </div>
              <span className="text-xs text-[var(--sheikh-text-muted)] tabular-nums">{history.length}</span>
            </div>

            {history.length === 0 ? (
              <p className="text-xs text-[var(--sheikh-text-muted)] py-3">
                {user
                  ? 'Your Universal Search queries will be archived here in Firestore.'
                  : 'Sign in with Firebase Auth to persist cross-device search history.'}
              </p>
            ) : (
              <div className="divide-y divide-[var(--sheikh-border)]">
                {history.slice(0, 10).map((h) => (
                  <div key={h.id} className="py-2.5 flex items-start justify-between gap-2 group">
                    <button
                      type="button"
                      onClick={() => {
                        setQuery(h.query);
                        executeSearch(h.query);
                      }}
                      className="text-left flex-1 min-w-0"
                    >
                      <div className="text-xs font-medium text-[var(--sheikh-text-strong)] group-hover:text-[var(--sheikh-accent)] truncate">
                        {h.query}
                      </div>
                      <div className="text-[11px] text-[var(--sheikh-text-muted)] mt-0.5 truncate">
                        {h.platforms.join(', ')} · {h.resultCount} results
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHistory(h.id)}
                      className="p-1 text-[var(--sheikh-text-muted)] hover:text-rose-400 opacity-60 group-hover:opacity-100"
                      title="Delete history entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};

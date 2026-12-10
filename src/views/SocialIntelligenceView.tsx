import React, { useCallback, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  BookmarkPlus,
  ExternalLink,
  Link2,
  Loader2,
  Search,
  Share2,
  ShieldCheck,
  Unlink,
} from 'lucide-react';
import { intelligenceApi } from '../services/intelligenceApi';
import { audioService } from '../services/audio';
import { useAuth } from '../contexts/AuthContext';
import type { ExtendedPlatformStatus, SearchPlatform, UniversalSearchResponse } from '../types/database';

interface SocialIntelligenceViewProps {
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

export const SocialIntelligenceView: React.FC<SocialIntelligenceViewProps> = ({ onNotify }) => {
  const { user } = useAuth();
  const [status, setStatus] = useState<ExtendedPlatformStatus | null>(null);
  const [query, setQuery] = useState('');
  const [platforms, setPlatforms] = useState<SearchPlatform[]>(['reddit', 'facebook', 'instagram']);
  const [result, setResult] = useState<UniversalSearchResponse | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setIsLoadingStatus(true);
    try {
      const s = await intelligenceApi.getExtendedPlatformStatus();
      setStatus(s);
    } catch {
      // Non-fatal
    } finally {
      setIsLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    const onMessage = (evt: MessageEvent) => {
      if (evt.data?.type === 'META_OAUTH_SUCCESS') {
        onNotify?.('Meta OAuth Connected', 'Authorized Facebook Pages & Instagram Business accounts.', 'success');
        loadStatus();
      } else if (evt.data?.type === 'META_OAUTH_ERROR') {
        setError(evt.data?.error || 'Meta OAuth authorization declined or failed.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadStatus, onNotify]);

  const handleConnectMeta = async () => {
    setError(null);
    try {
      const info = await intelligenceApi.getMetaAuthUrl();
      if (!info.configured || !info.authUrl) {
        setError(info.reason || 'Meta OAuth is not configured on the server.');
        return;
      }
      const w = 620;
      const h = 720;
      const left = window.screenX + (window.outerWidth - w) / 2;
      const top = window.screenY + (window.outerHeight - h) / 2;
      window.open(info.authUrl, 'meta_oauth', `width=${w},height=${h},left=${left},top=${top}`);
    } catch (err: any) {
      setError(err?.message || 'Unable to launch Meta authorization.');
    }
  };

  const handleDisconnectMeta = async () => {
    try {
      await intelligenceApi.disconnectMeta();
      await loadStatus();
      onNotify?.('Disconnected', 'Cleared Meta OAuth session.', 'info');
    } catch (err: any) {
      setError(err?.message || 'Disconnect failed.');
    }
  };

  const toggleSocialPlatform = (p: SearchPlatform) => {
    setPlatforms((prev) => {
      if (prev.includes(p)) return prev.length > 1 ? prev.filter((x) => x !== p) : prev;
      return [...prev, p];
    });
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setIsSearching(true);
    setError(null);
    try {
      const res = await intelligenceApi.runUniversalSearch({
        query: query.trim(),
        platforms,
        limitPerPlatform: 6,
      });
      setResult(res);
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Social search failed.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleSaveBrief = async () => {
    if (!result || !user) return;
    try {
      await intelligenceApi.saveToKnowledgeVault({
        title: `Social Brief: ${result.query.slice(0, 72)}`,
        query: result.query,
        summaryMarkdown: result.aiSynthesisMarkdown,
        results: result.results,
      });
      onNotify?.('Archived', 'Saved Social Intelligence brief to Knowledge Vault.', 'success');
    } catch (err: any) {
      setError(err?.message || 'Could not save brief.');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--sheikh-text-strong)] tracking-tight flex items-center gap-2.5">
          <Share2 className="w-6 h-6 text-[var(--sheikh-accent)]" />
          Social & Community Intelligence
        </h1>
        <p className="text-sm text-[var(--sheikh-text-muted)] mt-1">
          Authorized Meta Graph API integration for Facebook Pages & Instagram Business accounts paired with live Reddit discussion intelligence.
        </p>
      </div>

      {/* Privacy & Platform Compliance Card */}
      <div className="titanium-panel rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
              Strict Permission & Privacy Boundaries
            </h2>
            <p className="text-xs text-[var(--sheikh-text-muted)] leading-relaxed">
              SHEIKH AI uses official APIs and user-authorized OAuth scopes only. It never accesses private Facebook profiles, private direct messages, or restricted Instagram content without explicit authorization.
            </p>
            {status?.meta.callbackUrlHint && (
              <p className="text-[11px] font-mono text-[var(--sheikh-text-muted)]">
                OAuth Redirect Callback: {status.meta.callbackUrlHint}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isLoadingStatus ? (
            <Loader2 className="w-4 h-4 animate-spin text-[var(--sheikh-accent)]" />
          ) : status?.meta.connected ? (
            <button
              type="button"
              onClick={handleDisconnectMeta}
              className="px-4 py-2 rounded-xl text-xs font-medium border border-rose-500/40 text-rose-400 hover:bg-rose-500/10 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Unlink className="w-3.5 h-3.5" />
              Disconnect Meta ({status.meta.accountName || 'Active'})
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConnectMeta}
              disabled={!user}
              title={!user ? 'Sign in first to link Meta Pages' : 'Connect Facebook Pages & Instagram Business'}
              className="px-4 py-2 rounded-xl text-xs font-medium bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5" />
              Connect Meta OAuth
            </button>
          )}
        </div>
      </div>

      {status?.meta.connected && status.meta.pages.length > 0 && (
        <div className="titanium-panel rounded-xl p-4 space-y-2">
          <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">
            Authorized Meta Pages ({status.meta.pages.length})
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--sheikh-text-muted)]">
            {status.meta.pages.map((p) => (
              <span key={p.id}>
                {p.name}
                {p.instagramBusinessId ? ' · Instagram Linked' : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Search Form */}
      <div className="titanium-panel rounded-2xl p-5 space-y-4">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Reddit discussions, authorized Facebook Page posts, or Instagram captions..."
            className="flex-1 px-4 py-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-sm text-[var(--sheikh-text-strong)] focus:outline-none focus:border-[var(--sheikh-accent)]"
          />
          <button
            type="submit"
            disabled={isSearching || !query.trim()}
            className="px-5 py-3 rounded-xl text-sm font-medium bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-50 flex items-center justify-center gap-2 whitespace-nowrap"
          >
            {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Search Social
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          {(['reddit', 'facebook', 'instagram'] as SearchPlatform[]).map((p) => {
            const active = platforms.includes(p);
            return (
              <button
                key={p}
                type="button"
                onClick={() => toggleSocialPlatform(p)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border capitalize transition-colors ${
                  active
                    ? 'bg-[var(--sheikh-accent)]/15 border-[var(--sheikh-accent)] text-[var(--sheikh-accent)]'
                    : 'border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)]'
                }`}
              >
                {p}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/35 bg-rose-500/10 text-sm text-rose-400">{error}</div>
      )}

      {result && (
        <div className="space-y-5">
          {result.aiSynthesisMarkdown && (
            <div className="titanium-panel-glow rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Social Pulse Summary</h2>
                {user && (
                  <button
                    type="button"
                    onClick={handleSaveBrief}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/15 border border-cyan-500/40 text-cyan-400 flex items-center gap-1.5"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Save Brief
                  </button>
                )}
              </div>
              <div className="prose prose-sm dark:prose-invert max-w-none text-sm">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.aiSynthesisMarkdown}</ReactMarkdown>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {result.results.map((item) => (
              <div key={item.id} className="titanium-panel rounded-xl p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="text-xs text-[var(--sheikh-text-muted)]">
                    <span className="text-[var(--sheikh-accent)] font-medium">{item.platformLabel}</span>
                    {' · '}
                    <span>{item.sourceName}</span>
                    {item.publishedAt && ` · ${item.publishedAt}`}
                  </div>
                  <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">{item.title}</h3>
                  <p className="text-xs text-[var(--sheikh-text-muted)] leading-relaxed line-clamp-4">
                    {item.description}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[var(--sheikh-border)] text-xs text-[var(--sheikh-text-muted)]">
                  <span className="tabular-nums">
                    {typeof item.metrics?.score === 'number' && `${item.metrics.score} score`}
                    {typeof item.metrics?.comments === 'number' && ` · ${item.metrics.comments} comments`}
                    {typeof item.metrics?.likes === 'number' && `${item.metrics.likes} likes`}
                  </span>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--sheikh-accent)] hover:underline flex items-center gap-1"
                  >
                    View <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

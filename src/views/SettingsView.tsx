import React, { useCallback, useEffect, useState } from 'react';
import {
  Settings as SettingsIcon,
  User as UserIcon,
  Database,
  Download,
  Check,
  CheckCircle2,
  Cpu,
  Trash2,
  AlertTriangle,
  RefreshCw,
  Plug,
  CircleDashed,
  XCircle,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { UserConfig, GeminiModelId, ThinkingDepth } from '../types/database';
import { audioService } from '../services/audio';
import { SHEIKH_WELCOME_GREETING } from '../services/storage';
import { mediaApi, type IntegrationsStatusResponse } from '../services/mediaApi';

interface SettingsViewProps {
  userConfig: UserConfig;
  onUpdateConfig: (updates: Partial<UserConfig>) => void;
  onResetData: () => void;
  user?: User | null;
  getIdToken?: () => Promise<string | null>;
  onAccountDeleted?: () => Promise<void>;
  onOpenStatus?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  userConfig,
  onUpdateConfig,
  onResetData,
  user,
  getIdToken,
  onAccountDeleted,
  onOpenStatus,
}) => {
  const [savedNotice, setSavedNotice] = useState(false);
  const [name, setName] = useState(userConfig.name);
  const [title, setTitle] = useState(userConfig.title);
  const [tone, setTone] = useState(userConfig.tone);
  const normalizedInitialModel: GeminiModelId =
    userConfig.selectedModel === 'gemini-flash-latest'
      ? 'gemini-3.1-flash-lite'
      : userConfig.selectedModel || 'gemini-3.1-flash-lite';
  const [selectedModel, setSelectedModel] = useState<GeminiModelId>(normalizedInitialModel);
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingDepth>(userConfig.thinkingLevel || 'MEDIUM');

  const [welcomeGreeting, setWelcomeGreeting] = useState(
    userConfig.welcomeGreeting || SHEIKH_WELCOME_GREETING
  );

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [integrations, setIntegrations] = useState<IntegrationsStatusResponse | null>(null);
  const [integrationsLoading, setIntegrationsLoading] = useState(false);
  const [integrationsError, setIntegrationsError] = useState<string | null>(null);

  const loadIntegrationsStatus = useCallback(async () => {
    setIntegrationsLoading(true);
    setIntegrationsError(null);
    try {
      const data = await mediaApi.getIntegrationsStatus();
      setIntegrations(data);
    } catch (err: any) {
      setIntegrationsError(err?.message || 'Unable to inspect service connections.');
    } finally {
      setIntegrationsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadIntegrationsStatus();
  }, [loadIntegrationsStatus]);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateConfig({
      name,
      title,
      tone,
      selectedModel,
      thinkingLevel,
      welcomeGreeting: welcomeGreeting.trim() || SHEIKH_WELCOME_GREETING,
    });
    audioService.playSuccess();
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleExportFullBackup = () => {
    const backup: Record<string, any> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('sheikh_ai_')) {
        backup[key] = localStorage.getItem(key);
      }
    }
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(backup, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute(
      'download',
      `sheikh_ai_system_backup_${new Date().toISOString().split('T')[0]}.json`
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    audioService.playSuccess();
  };

  const handleConfirmAccountDeletion = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE ACCOUNT') return;
    if (!getIdToken) return;
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired. Please sign in again.');
      const res = await fetch('/api/account', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ confirm: 'DELETE ACCOUNT', revokeFirebase: true }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || 'Failed to delete account data.');
      }
      localStorage.clear();
      if (onAccountDeleted) {
        await onAccountDeleted();
      }
      setShowDeleteModal(false);
      audioService.playAlert();
    } catch (err: any) {
      setDeleteError(err?.message || 'Account deletion failed.');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-6 pb-12 max-w-4xl mx-auto">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl titanium-panel">
        <div className="flex items-center gap-3">
          <span className="p-2 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-300">
            <SettingsIcon size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-100">System Calibration & Settings</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Executive persona matrix, Gemini inference parameters, cross-device state, and account lifecycle.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {savedNotice && (
            <span className="px-3 py-1.5 rounded-lg bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-xs font-mono flex items-center gap-1.5">
              <Check size={14} /> Directives Saved
            </span>
          )}
          {onOpenStatus && (
            <button
              onClick={onOpenStatus}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-xs font-mono text-cyan-300 transition-colors"
            >
              System Status
            </button>
          )}
        </div>
      </div>

      {/* User Profile & Personality Matrix */}
      <div className="titanium-panel p-6 rounded-2xl space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
          <UserIcon size={16} className="text-cyan-400" />
          <h3 className="text-sm font-semibold text-slate-200">
            Executive Operator Profile, Model & Persona Alignment
          </h3>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-300 font-medium mb-1.5">
                Executive Designation (Name)
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Sheikh, Operator..."
                className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-medium mb-1.5">Executive Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Chief Strategist, Sovereign Operator..."
                className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden font-mono"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-slate-300 font-medium">
                Dashboard Welcome Greeting (Editable / Configurable)
              </label>
              <button
                type="button"
                onClick={() => setWelcomeGreeting(SHEIKH_WELCOME_GREETING)}
                className="text-[11px] font-mono text-cyan-400 hover:underline"
              >
                Reset Default
              </button>
            </div>
            <textarea
              rows={3}
              value={welcomeGreeting}
              onChange={(e) => setWelcomeGreeting(e.target.value)}
              placeholder={SHEIKH_WELCOME_GREETING}
              className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden font-mono leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-300 font-medium mb-1.5">
                Default Gemini Intelligence Model
              </label>
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value as GeminiModelId)}
                className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden font-mono"
              >
                <option value="gemini-4-hydrogen">
                  gemini-4-hydrogen (Flagship Balanced · Recommended)
                </option>
                <option value="gemini-3.1-flash-lite">
                  gemini-3.1-flash-lite (Ultra-Fast Low-Latency)
                </option>
                <option value="gemini-4-argon">
                  gemini-4-argon (Deep Analytical Reasoning)
                </option>
                <option value="gemini-4-carbon">
                  gemini-4-carbon (Maximum Complexity)
                </option>
              </select>
            </div>

            <div>
              <label className="block text-slate-300 font-medium mb-1.5">
                Reasoning Depth (Gemini 4 Models)
              </label>
              <select
                value={thinkingLevel}
                onChange={(e) => setThinkingLevel(e.target.value as ThinkingDepth)}
                disabled={selectedModel === 'gemini-3.1-flash-lite'}
                className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden font-mono disabled:opacity-40"
              >
                <option value="LOW">LOW (Fastest Turnaround)</option>
                <option value="MEDIUM">MEDIUM (Balanced Reasoning)</option>
                <option value="HIGH">HIGH (Deep Analytical Synthesis)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-slate-300 font-medium mb-1.5">
              Neural Personality Matrix
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  id: 'jarvis',
                  name: 'JARVIS Classic',
                  desc: 'Poised, razor-sharp, exceptionally loyal, articulate with refined British cadence.',
                },
                {
                  id: 'tactical',
                  name: 'Tactical Operator',
                  desc: 'Strict brevity, risk matrices, threat probability, and decisive execution directives.',
                },
                {
                  id: 'executive',
                  name: 'Executive Strategist',
                  desc: 'Boardroom-level synthesis, capital efficiency, market positioning, and leverage.',
                },
                {
                  id: 'creative',
                  name: 'Visionary Polymath',
                  desc: 'Breakthrough lateral thinking, philosophical depth, and architectural innovation.',
                },
              ].map((p) => {
                const isSelected = tone === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      audioService.playClick();
                      setTone(p.id as any);
                    }}
                    className={`p-3.5 rounded-xl cursor-pointer border transition-all ${
                      isSelected
                        ? 'bg-cyan-950/40 border-cyan-400/50 shadow-sm'
                        : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold text-slate-200">{p.name}</span>
                      {isSelected && <span className="text-[10px] font-mono text-cyan-400">ACTIVE</span>}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{p.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors"
            >
              Save Calibration
            </button>
          </div>
        </form>
      </div>

      {/* Integration Settings — Real Service Readiness (Connected / Optional / Missing / Unavailable) */}
      <div className="titanium-panel p-6 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Plug size={16} className="text-cyan-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-200">Integration Settings</h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Live status of connected, optional, missing, and unavailable services. Missing optional services never block SHEIKH AI.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            {integrations && (
              <span className="text-[11px] font-mono text-cyan-300 tabular-nums">
                {integrations.connectedCount}/{integrations.totalCount} Connected
              </span>
            )}
            <button
              type="button"
              onClick={loadIntegrationsStatus}
              disabled={integrationsLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-xs text-slate-200 hover:text-cyan-300 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={12} className={integrationsLoading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {integrationsError && (
          <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/35 text-xs text-rose-200">
            {integrationsError}
          </div>
        )}

        {integrations ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {integrations.services.map((svc) => {
              const statusStyle =
                svc.status === 'connected'
                  ? { label: 'Connected', color: 'text-emerald-300', icon: <CheckCircle2 size={14} className="text-emerald-400 shrink-0" /> }
                  : svc.status === 'missing'
                  ? { label: 'Missing', color: 'text-rose-300', icon: <XCircle size={14} className="text-rose-400 shrink-0" /> }
                  : svc.status === 'unavailable'
                  ? { label: 'Unavailable', color: 'text-amber-300', icon: <AlertTriangle size={14} className="text-amber-400 shrink-0" /> }
                  : { label: 'Optional', color: 'text-slate-400', icon: <CircleDashed size={14} className="text-slate-400 shrink-0" /> };

              return (
                <div
                  key={svc.id}
                  className="p-3.5 rounded-xl bg-slate-900/65 border border-slate-800 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {statusStyle.icon}
                      <span className="text-xs font-semibold text-slate-100 truncate">{svc.name}</span>
                    </div>
                    <span className={`text-[11px] font-mono shrink-0 ${statusStyle.color}`}>
                      {statusStyle.label}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 leading-relaxed">{svc.description}</div>
                  <div className="flex items-center justify-between gap-2 pt-1 text-[10px] font-mono text-slate-500">
                    <span>{svc.category}</span>
                    <span className="truncate text-right text-slate-400">{svc.detail}</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-xs text-slate-400 py-4 text-center">
            Checking live service availability...
          </div>
        )}
      </div>

      {/* Backend & Architecture Diagnostics */}
      <div className="titanium-panel p-6 rounded-2xl space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
          <Cpu size={16} className="text-cyan-400" />
          <h3 className="text-sm font-semibold text-slate-200">
            Architecture & Cross-Platform Security
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
          <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
            <div className="text-slate-400 text-[10px]">GEMINI PROXY CONDUIT</div>
            <div className="text-cyan-400 font-semibold">Server-Side Express Proxy</div>
            <div className="text-[10px] text-slate-500">API key never sent to browser</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
            <div className="text-slate-400 text-[10px]">CROSS-DEVICE SYNC</div>
            <div className="text-emerald-400 font-semibold">Web · Desktop · Android</div>
            <div className="text-[10px] text-slate-500">Offline delta queue + SSE push</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
            <div className="text-slate-400 text-[10px]">ACOUSTIC ENGINE</div>
            <div className="text-teal-400 font-semibold">Gemini Live + WebAudio</div>
            <div className="text-[10px] text-slate-500">16kHz PCM duplex WebSocket</div>
          </div>
        </div>
      </div>

      {/* Data Operations, Vault Backup & Account Deletion */}
      <div className="titanium-panel p-6 rounded-2xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Database size={16} className="text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-200">
              Data Management, Backup & Account Deletion
            </h3>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-slate-200">Export Complete Local Snapshot</div>
            <div className="text-[11px] text-slate-400">
              Download conversations, tasks, memory vectors, and routines as JSON
            </div>
          </div>
          <button
            onClick={handleExportFullBackup}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 transition-colors shrink-0"
          >
            <Download size={14} />
            <span>Export Snapshot</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-3 border-t border-slate-800/80">
          <div>
            <div className="text-xs font-semibold text-amber-300">Reset Local Browser State</div>
            <div className="text-[11px] text-slate-400">
              Clear browser localStorage and restore default starter preferences
            </div>
          </div>
          <button
            onClick={() => {
              onResetData();
              audioService.playAlert();
            }}
            className="px-4 py-2 rounded-xl bg-amber-950/30 border border-amber-500/40 hover:bg-amber-900/40 text-xs font-mono text-amber-300 transition-colors shrink-0"
          >
            Reset Local Defaults
          </button>
        </div>

        {user && (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-3 border-t border-slate-800/80">
            <div>
              <div className="text-xs font-semibold text-rose-300">
                Permanently Delete Cloud Account & All Data
              </div>
              <div className="text-[11px] text-slate-400">
                Cascades across Cloud Firestore memories, summaries, knowledge documents, tasks, synced devices, and revokes tokens.
              </div>
            </div>
            <button
              onClick={() => {
                setDeleteConfirmText('');
                setDeleteError(null);
                setShowDeleteModal(true);
              }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-950/50 border border-rose-500/50 hover:bg-rose-900/60 text-xs font-mono text-rose-200 transition-colors shrink-0"
            >
              <Trash2 size={14} />
              <span>Delete Account</span>
            </button>
          </div>
        )}
      </div>

      {/* Account Deletion Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0B0F19] border border-rose-500/40 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-rose-300">
              <AlertTriangle size={20} />
              <h3 className="text-base font-bold">Confirm Permanent Account Deletion</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              This action irreversibly deletes your cloud profile ({user?.email || user?.uid}), all encrypted Memory Vault entries, Knowledge Vault documents & embeddings, orchestrator logs, proactive schedules, synced device sessions, and local cache.
            </p>
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1.5">
                Type <span className="text-rose-300 font-semibold">DELETE ACCOUNT</span> to authorize:
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE ACCOUNT"
                className="w-full bg-[#06080D] border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:border-rose-400 outline-hidden"
              />
            </div>
            {deleteError && (
              <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
                {deleteError}
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setShowDeleteModal(false)}
                disabled={deletingAccount}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmAccountDeletion}
                disabled={
                  deletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE ACCOUNT'
                }
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-mono font-semibold text-white"
              >
                {deletingAccount ? <RefreshCw size={13} className="animate-spin" /> : <Trash2 size={13} />}
                <span>{deletingAccount ? 'Purging...' : 'Erase Everything'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

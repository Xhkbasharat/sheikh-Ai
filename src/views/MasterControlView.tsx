import React, { useEffect, useState } from 'react';
import {
  Sliders,
  Sparkles,
  Palette,
  Mic,
  Cpu,
  ShieldAlert,
  History,
  Undo2,
  Redo2,
  Download,
  RotateCcw,
  Send,
  Loader2,
  Check,
  X,
  Plus,
  Trash2,
  Bot,
  Power,
  Eye,
  Volume2,
  LayoutGrid,
  UserCheck,
  Layers,
  Lock,
  GitBranch,
  Search,
} from 'lucide-react';
import { AIOrb } from '../components/AIOrb';
import { OwnerAuthorityPanel } from '../components/OwnerAuthorityPanel';
import { SoftwareUpdateCenterPanel } from '../components/SoftwareUpdateCenterPanel';
import { authorityApi, AuthorityStatusPayload } from '../services/authorityApi';
import {
  AIExpressionMood,
  AIOrbState,
  AvatarAccessory,
  AvatarCharacterStyle,
  AvatarChassisFinish,
  AvatarFaceStyle,
  AvatarQualityPreset,
  CustomAgentRecord,
  DashboardLayoutPreset,
  DashboardWidgetId,
  GeminiModelId,
  HolographicEnvironmentMode,
  LiveVoiceName,
  MasterControlProposal,
  MasterControlState,
  MasterControlVersionEntry,
  NavigationTab,
  OrchestratorExecutionMode,
  SidebarStyleMode,
  ThemePresetId,
  ThinkingDepth,
  VoiceSpeakingStyle,
} from '../types/database';
import {
  AI_EXPRESSION_MOODS,
  getDefaultMasterControlState,
  THEME_PRESETS,
} from '../config/themes';
import { masterControlApi } from '../services/masterControlApi';
import { audioService } from '../services/audio';
import { getAuthHeaders } from '../lib/authHeaders';

type MasterControlTab =
  | 'owner_authority'
  | 'updates'
  | 'personalization'
  | 'visual'
  | 'voice'
  | 'intelligence'
  | 'authority'
  | 'history';

interface MasterControlViewProps {
  masterControlState?: MasterControlState;
  versions?: MasterControlVersionEntry[];
  customAgents?: CustomAgentRecord[];
  authorityStatus?: AuthorityStatusPayload | null;
  onAuthorityStatusChange?: (next: AuthorityStatusPayload) => void;
  initialSubTab?: MasterControlTab;
  onRefreshState?: () => Promise<void> | void;
  onNavigate?: (tab: NavigationTab) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

const AVATAR_STATES_13: Array<{ state: AIOrbState; label: string; desc: string }> = [
  { state: 'idle', label: 'Idle', desc: 'Gentle breathing, blink cycle, ambient rings' },
  { state: 'listening', label: 'Listening', desc: 'Leaning in, brightened optic sensors' },
  { state: 'thinking', label: 'Thinking', desc: 'Analytic tilt, accelerated orbital rings' },
  { state: 'speaking', label: 'Speaking', desc: 'Vocal jaw modulation & acoustic equalizer' },
  { state: 'happy', label: 'Happy', desc: 'Warm smile arc & buoyant levitation' },
  { state: 'curious', label: 'Curious', desc: 'Inquisitive head tilt & asymmetric optics' },
  { state: 'serious', label: 'Serious', desc: 'Laser-locked posture & precision ring plane' },
  { state: 'excited', label: 'Excited', desc: 'High-energy bounce & emerald glow burst' },
  { state: 'empathetic', label: 'Empathetic', desc: 'Supportive calm tilt & warm rose-gold aura' },
  { state: 'sleeping', label: 'Sleeping', desc: 'Dimmed closed optics & low-power hover' },
  { state: 'working', label: 'Working', desc: 'Scanning active telemetry HUDs' },
  { state: 'celebrating', label: 'Celebrating', desc: 'Triumphant crown spin & luminous surge' },
  { state: 'error', label: 'Error', desc: 'Alert state shake & crimson optics' },
];

const QUICK_NL_DIRECTIVES = [
  'Change dashboard theme to electric blue',
  'Change avatar colour to gold and add royal crown',
  'Increase avatar animation speed to 1.8x',
  'Put the AI avatar in the center of the dashboard',
  'Add a weather widget to dashboard',
  'Create a new agent for research',
  'Add another page called My Projects',
  'Apply a complete futuristic spaceship dashboard redesign',
];

export const MasterControlView: React.FC<MasterControlViewProps> = ({
  masterControlState,
  versions: propVersions,
  customAgents: propCustomAgents,
  authorityStatus: propAuthorityStatus,
  onAuthorityStatusChange,
  initialSubTab,
  onRefreshState,
  onNavigate,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<MasterControlTab>(initialSubTab || 'owner_authority');
  const [localState, setLocalState] = useState<MasterControlState>(
    () => masterControlState || getDefaultMasterControlState()
  );
  const [authorityStatus, setAuthorityStatus] = useState<AuthorityStatusPayload | null>(
    propAuthorityStatus || null
  );
  const [auditQuery, setAuditQuery] = useState('');
  const [auditQueryAnswer, setAuditQueryAnswer] = useState<string | null>(null);
  const [versions, setVersions] = useState<MasterControlVersionEntry[]>(propVersions || []);
  const [customAgents, setCustomAgents] = useState<CustomAgentRecord[]>(propCustomAgents || []);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);

  // NL Command Console State
  const [commandInput, setCommandInput] = useState('');
  const [executingCommand, setExecutingCommand] = useState(false);
  const [commandFeedback, setCommandFeedback] = useState<string | null>(null);
  const [pendingProposal, setPendingProposal] = useState<MasterControlProposal | null>(null);

  // 13-State Avatar Interactive Preview State
  const [previewOrbState, setPreviewOrbState] = useState<AIOrbState>('idle');

  // Inline Create Custom Agent Form State
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentRole, setNewAgentRole] = useState('');
  const [newAgentInstructions, setNewAgentInstructions] = useState('');
  const [newAgentMode, setNewAgentMode] = useState<OrchestratorExecutionMode>('approval');

  useEffect(() => {
    if (initialSubTab) setActiveTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (propAuthorityStatus) setAuthorityStatus(propAuthorityStatus);
  }, [propAuthorityStatus]);

  useEffect(() => {
    if (masterControlState) setLocalState(masterControlState);
  }, [masterControlState]);

  useEffect(() => {
    if (propVersions) setVersions(propVersions);
  }, [propVersions]);

  useEffect(() => {
    if (propCustomAgents) setCustomAgents(propCustomAgents);
  }, [propCustomAgents]);

  const handleAuthorityStatusUpdate = (next: AuthorityStatusPayload) => {
    setAuthorityStatus(next);
    onAuthorityStatusChange?.(next);
  };

  const hydrateFromServer = async () => {
    setLoading(true);
    try {
      const [bundle, auth] = await Promise.all([
        masterControlApi.getState(),
        authorityApi.getStatus().catch(() => null),
      ]);
      setLocalState(bundle.state);
      setVersions(bundle.versions || []);
      setCanUndo(Boolean(bundle.canUndo));
      setCanRedo(Boolean(bundle.canRedo));
      setCustomAgents(bundle.customAgents || []);
      if (auth) handleAuthorityStatusUpdate(auth);
    } catch (err: any) {
      onNotify?.('Master Control Sync Notice', err?.message || 'Unable to sync Master Control.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    hydrateFromServer();
  }, []);

  const syncBundle = async (bundle: {
    state: MasterControlState;
    versions: MasterControlVersionEntry[];
    canUndo: boolean;
    canRedo: boolean;
    customAgents: CustomAgentRecord[];
  }) => {
    setLocalState(bundle.state);
    setVersions(bundle.versions || []);
    setCanUndo(Boolean(bundle.canUndo));
    setCanRedo(Boolean(bundle.canRedo));
    setCustomAgents(bundle.customAgents || []);
    await onRefreshState?.();
  };

  const applySectionPatch = async (patch: Partial<MasterControlState>, summary: string) => {
    setBusyMsg(summary);
    try {
      const res = await masterControlApi.applyPatch(patch, summary);
      await syncBundle(res);
      audioService.playSuccess();
      onNotify?.('Master Control Updated', summary, 'success');
    } catch (err: any) {
      onNotify?.('Update Failed', err?.message || 'Could not apply patch.', 'alert');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleRunCommand = async (e?: React.FormEvent, overrideCmd?: string) => {
    if (e) e.preventDefault();
    const cmd = (overrideCmd ?? commandInput).trim();
    if (!cmd || executingCommand) return;
    setExecutingCommand(true);
    setCommandFeedback(null);
    try {
      const res = await masterControlApi.executeCommand(cmd);
      setLocalState(res.state);
      setVersions(res.versions || []);
      setCustomAgents(res.customAgents || []);
      if (res.pendingProposal) {
        setPendingProposal(res.pendingProposal);
        setCommandFeedback(res.summary);
        audioService.playClick();
      } else if (res.applied) {
        setPendingProposal(null);
        setCommandFeedback(res.summary);
        audioService.playSuccess();
        onNotify?.('Master Control Applied', res.summary, 'success');
        await hydrateFromServer();
        await onRefreshState?.();
        if (res.navigateTo && onNavigate) {
          onNavigate(res.navigateTo);
        }
      } else {
        setCommandFeedback(res.summary || 'Instruction did not target an application configuration parameter.');
      }
      if (!overrideCmd) setCommandInput('');
    } catch (err: any) {
      onNotify?.('Command Failed', err?.message || 'Unable to execute Master Control directive.', 'alert');
    } finally {
      setExecutingCommand(false);
    }
  };

  const handleApproveProposal = async () => {
    if (!pendingProposal) return;
    setExecutingCommand(true);
    try {
      const res = await masterControlApi.approveProposal(pendingProposal.id);
      setPendingProposal(null);
      setCommandFeedback(res.summary);
      audioService.playSuccess();
      await hydrateFromServer();
      await onRefreshState?.();
      onNotify?.('Redesign Applied', res.summary, 'success');
    } catch (err: any) {
      onNotify?.('Approval Failed', err?.message || 'Unable to apply proposal.', 'alert');
    } finally {
      setExecutingCommand(false);
    }
  };

  const handleUndo = async () => {
    setBusyMsg('Reverting previous state...');
    try {
      const res = await masterControlApi.undo();
      await syncBundle(res);
      setCommandFeedback(res.summary);
      audioService.playSuccess();
      onNotify?.('Configuration Undone', res.summary, 'success');
    } catch (err: any) {
      onNotify?.('Undo Notice', err?.message || 'Nothing to undo.', 'alert');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleRedo = async () => {
    setBusyMsg('Re-applying configuration...');
    try {
      const res = await masterControlApi.redo();
      await syncBundle(res);
      setCommandFeedback(res.summary);
      audioService.playSuccess();
      onNotify?.('Configuration Redone', res.summary, 'success');
    } catch (err: any) {
      onNotify?.('Redo Notice', err?.message || 'Nothing to redo.', 'alert');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    setBusyMsg('Restoring snapshot...');
    try {
      const res = await masterControlApi.restoreVersion(versionId);
      await syncBundle(res);
      setCommandFeedback(res.summary);
      audioService.playSuccess();
      onNotify?.('Snapshot Restored', res.summary, 'success');
    } catch (err: any) {
      onNotify?.('Restore Failed', err?.message || 'Could not restore snapshot.', 'alert');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleExportConfig = async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/master-control/export', { headers });
      if (!res.ok) throw new Error('Export failed');
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sheikh_ai_master_control_v${localState.version}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify?.('Configuration Exported', 'Downloaded Master Control JSON snapshot.', 'success');
    } catch (err: any) {
      onNotify?.('Export Error', err?.message || 'Unable to export configuration.', 'alert');
    }
  };

  const handleAuthorityToggle = async (
    action:
      | 'disable_all_automations'
      | 'enable_automations'
      | 'pause_all_agents'
      | 'resume_all_agents'
      | 'global_pause'
      | 'global_resume'
      | 'revoke_external_connections'
      | 'require_approval_all'
      | 'restore_defaults',
    reason?: string
  ) => {
    setBusyMsg(`Applying authority action (${action})...`);
    try {
      const res = await masterControlApi.runAuthorityAction(action, reason);
      await syncBundle(res);
      setCommandFeedback(res.summary);
      audioService.playClick();
      onNotify?.('Authority Command Applied', res.summary, 'success');
    } catch (err: any) {
      onNotify?.('Authority Error', err?.message || 'Unable to apply authority action.', 'alert');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleCreateCustomAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAgentName.trim()) return;
    setBusyMsg(`Creating agent ${newAgentName.trim()}...`);
    try {
      const res = await masterControlApi.createCustomAgent({
        name: newAgentName.trim(),
        role: newAgentRole.trim() || 'Specialized Domain Assistant',
        systemInstructions: newAgentInstructions.trim() || undefined,
        permissionMode: newAgentMode,
      });
      setCustomAgents(res.customAgents);
      setNewAgentName('');
      setNewAgentRole('');
      setNewAgentInstructions('');
      audioService.playSuccess();
      await onRefreshState?.();
      onNotify?.('Custom Agent Created', `${res.agent.name} is now registered in AI Agents.`, 'success');
    } catch (err: any) {
      onNotify?.('Agent Error', err?.message || 'Unable to create custom agent.', 'alert');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleDeleteCustomAgent = async (slug: string) => {
    try {
      const res = await masterControlApi.deleteCustomAgent(slug);
      setCustomAgents(res.customAgents);
      await onRefreshState?.();
      onNotify?.('Custom Agent Removed', `Removed custom agent (${slug}).`, 'info');
    } catch (err: any) {
      onNotify?.('Delete Failed', err?.message || 'Could not remove custom agent.', 'alert');
    }
  };

  const toggleWidget = (widgetId: DashboardWidgetId) => {
    const nextWidgets = localState.visual.widgets.map((w) =>
      w.id === widgetId ? { ...w, enabled: !w.enabled } : w
    );
    applySectionPatch(
      { visual: { ...localState.visual, widgets: nextWidgets } },
      `Toggled dashboard widget: ${widgetId}`
    );
  };

  const toggleModuleVisibility = (moduleId: string, label: string) => {
    const current = localState.visual.disabledModules || [];
    const exists = current.includes(moduleId);
    const next = exists ? current.filter((m) => m !== moduleId) : [...current, moduleId];
    applySectionPatch(
      { visual: { ...localState.visual, disabledModules: next } },
      `${exists ? 'Enabled' : 'Disabled'} ${label} panel`
    );
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 lg:pb-12">
      {/* Header Bar */}
      <div className="titanium-panel-glow rounded-2xl p-5 md:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[10px] font-mono uppercase tracking-widest text-[var(--sheikh-accent)]">
              <Sliders size={11} />
              Master Control Engine
            </span>
            <span className="text-[11px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
              v{localState.version} · {versions.length} snapshot{versions.length === 1 ? '' : 's'}
            </span>
            {(localState.authority.globalPaused ||
              localState.authority.automationsDisabled ||
              localState.authority.agentsPaused) && (
              <span className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/40 text-[10px] font-mono text-rose-300">
                SAFETY OVERRIDE ACTIVE
              </span>
            )}
          </div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-[var(--sheikh-text-strong)]">
            SHEIKH AI Master Control &amp; 3D Evolution Studio
          </h1>
          <p className="text-xs text-[var(--sheikh-text-muted)] max-w-2xl">
            Customize identity, visual architecture, 3D avatar evolution, voice cadence, intelligence depth, dashboard widgets, workspaces, and instant kill-switches via natural language or precision controls.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo || Boolean(busyMsg)}
            className="px-3 py-2 rounded-lg border border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] hover:border-[var(--sheikh-accent)]/50 disabled:opacity-40 text-xs font-mono text-[var(--sheikh-text-strong)] flex items-center gap-1.5"
            title="Undo last configuration change"
          >
            <Undo2 size={14} />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo || Boolean(busyMsg)}
            className="px-3 py-2 rounded-lg border border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] hover:border-[var(--sheikh-accent)]/50 disabled:opacity-40 text-xs font-mono text-[var(--sheikh-text-strong)] flex items-center gap-1.5"
            title="Redo configuration change"
          >
            <Redo2 size={14} />
            <span>Redo</span>
          </button>
          <button
            type="button"
            onClick={handleExportConfig}
            className="px-3 py-2 rounded-lg border border-[var(--sheikh-accent)]/40 bg-[var(--sheikh-accent)]/12 hover:bg-[var(--sheikh-accent)]/20 text-xs font-mono text-[var(--sheikh-accent)] flex items-center gap-1.5"
          >
            <Download size={14} />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {/* Conversational Self-Modification Bar */}
      <div className="titanium-panel rounded-2xl p-4 md:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[var(--sheikh-accent)]">
            <Sparkles size={14} />
            <span>Natural-Language Application Control</span>
          </div>
          {busyMsg && (
            <span className="text-[11px] font-mono text-[var(--sheikh-accent)] flex items-center gap-1.5">
              <Loader2 size={12} className="animate-spin" />
              {busyMsg}
            </span>
          )}
        </div>

        <form onSubmit={(e) => handleRunCommand(e)} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder='Try: "Change avatar colour to gold", "Add a weather widget", "Create a new agent for research", or "Disable all automations"...'
            className="flex-1 bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/40 focus:border-[var(--sheikh-accent)] rounded-xl px-4 py-3 text-sm text-[var(--sheikh-text-strong)] placeholder:text-[var(--sheikh-text-muted)] outline-hidden"
          />
          <button
            type="submit"
            disabled={!commandInput.trim() || executingCommand}
            className="px-5 py-3 rounded-xl bg-[var(--sheikh-accent)] hover:opacity-90 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center justify-center gap-2 shrink-0"
          >
            {executingCommand ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            <span>Execute Directive</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_NL_DIRECTIVES.map((directive) => (
            <button
              key={directive}
              type="button"
              onClick={() => handleRunCommand(undefined, directive)}
              className="px-2.5 py-1 rounded-md bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/50 text-[11px] text-[var(--sheikh-text)] hover:text-[var(--sheikh-accent)] transition-colors"
            >
              {directive}
            </button>
          ))}
        </div>

        {commandFeedback && !pendingProposal && (
          <div className="p-3 rounded-xl bg-[var(--sheikh-accent)]/10 border border-[var(--sheikh-accent)]/35 text-xs text-[var(--sheikh-text-strong)] flex items-center justify-between gap-2">
            <span>{commandFeedback}</span>
            <button
              type="button"
              onClick={() => setCommandFeedback(null)}
              className="text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)]"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Pending Complete Redesign Preview + Approval Card */}
        {pendingProposal && (
          <div className="p-4 rounded-xl bg-amber-950/25 border border-amber-500/50 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono uppercase text-amber-300 font-semibold">
                  {pendingProposal.riskTier} RISK · Redesign Preview &amp; Approval Required
                </div>
                <h3 className="text-sm font-semibold text-slate-100 mt-0.5">{pendingProposal.title}</h3>
                <p className="text-xs text-slate-300 mt-0.5">{pendingProposal.summary}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPendingProposal(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={executingCommand}
                  onClick={handleApproveProposal}
                  className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
                >
                  <Check size={14} />
                  <span>Approve &amp; Apply Redesign</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {pendingProposal.changes.map((c, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg bg-black/40 border border-white/10 text-xs space-y-1"
                >
                  <div className="text-[10px] font-mono uppercase text-amber-300">{c.area} · {c.field}</div>
                  <div className="text-[11px] text-slate-400 line-through truncate">{c.before}</div>
                  <div className="text-[11px] text-emerald-300 font-mono truncate">→ {c.after}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--sheikh-border)] pb-3">
        {[
          { id: 'owner_authority' as MasterControlTab, label: 'Owner Authority & Permissions', icon: <Lock size={15} /> },
          {
            id: 'updates' as MasterControlTab,
            label: `Software Update Center${authorityStatus?.pendingUpdatesCount ? ` (${authorityStatus.pendingUpdatesCount})` : ''}`,
            icon: <GitBranch size={15} />,
          },
          { id: 'personalization' as MasterControlTab, label: 'Personalization', icon: <UserCheck size={15} /> },
          { id: 'visual' as MasterControlTab, label: 'Visual & 3D Avatar', icon: <Palette size={15} /> },
          { id: 'voice' as MasterControlTab, label: 'Voice Control', icon: <Mic size={15} /> },
          { id: 'intelligence' as MasterControlTab, label: 'Intelligence & Agents', icon: <Cpu size={15} /> },
          { id: 'authority' as MasterControlTab, label: 'Automation & Kill-Switches', icon: <ShieldAlert size={15} /> },
          { id: 'history' as MasterControlTab, label: `Audit & History (${(authorityStatus?.auditLedger.length || 0) + versions.length})`, icon: <History size={15} /> },
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                audioService.playClick();
                setActiveTab(tab.id);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 border transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[var(--sheikh-accent)]/15 border-[var(--sheikh-accent)]/50 text-[var(--sheikh-accent)] font-semibold'
                  : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 0: OWNER AUTHORITY, LOCK & PERMISSIONS MATRIX */}
      {activeTab === 'owner_authority' && authorityStatus && (
        <OwnerAuthorityPanel
          status={authorityStatus}
          onStatusChange={handleAuthorityStatusUpdate}
          onNotify={onNotify}
        />
      )}

      {/* TAB 0B: SOFTWARE UPDATE CENTER & CONTROLLED SELF-UPDATES */}
      {activeTab === 'updates' && authorityStatus && (
        <SoftwareUpdateCenterPanel
          status={authorityStatus}
          onStatusChange={handleAuthorityStatusUpdate}
          onAfterApply={hydrateFromServer}
          onNotify={onNotify}
        />
      )}

      {/* TAB 1: PERSONALIZATION */}
      {activeTab === 'personalization' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 titanium-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Identity &amp; Personality Engine</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                  Assistant Designation
                </label>
                <input
                  type="text"
                  value={localState.personalization.assistantName}
                  onChange={(e) =>
                    setLocalState({
                      ...localState,
                      personalization: { ...localState.personalization, assistantName: e.target.value },
                    })
                  }
                  className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
                />
              </div>
              <div>
                <label className="text-[11px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                  How SHEIKH AI Addresses You
                </label>
                <input
                  type="text"
                  value={localState.personalization.userTitle}
                  onChange={(e) =>
                    setLocalState({
                      ...localState,
                      personalization: { ...localState.personalization, userTitle: e.target.value },
                    })
                  }
                  className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-mono text-[var(--sheikh-text-muted)] block mb-1.5">
                Personality Archetype
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  { id: 'jarvis_executive', label: 'JARVIS Executive', tone: 'jarvis', desc: 'Poised, sharp, proactive' },
                  { id: 'friendly_companion', label: 'Friendly Companion', tone: 'creative', desc: 'Warm, upbeat, conversational' },
                  { id: 'tactical_commander', label: 'Tactical Commander', tone: 'tactical', desc: 'Crisp, zero-fluff operational cadence' },
                  { id: 'research_scholar', label: 'Research Scholar', tone: 'executive', desc: 'Analytical, evidence-grounded' },
                  { id: 'creative_muse', label: 'Creative Muse', tone: 'creative', desc: 'Imaginative, expressive synthesis' },
                ].map((preset) => {
                  const selected = localState.personalization.personalityPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        applySectionPatch(
                          {
                            personalization: {
                              ...localState.personalization,
                              personalityPreset: preset.id as typeof localState.personalization.personalityPreset,
                              tone: preset.tone as typeof localState.personalization.tone,
                            },
                          },
                          `Changed personality to ${preset.label}`
                        )
                      }
                      className={`p-3 rounded-xl border text-left transition-all ${
                        selected
                          ? 'bg-[var(--sheikh-accent)]/15 border-[var(--sheikh-accent)] text-[var(--sheikh-accent)]'
                          : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text)] hover:border-[var(--sheikh-accent)]/40'
                      }`}
                    >
                      <div className="text-xs font-semibold">{preset.label}</div>
                      <div className="text-[10px] text-[var(--sheikh-text-muted)] mt-0.5">{preset.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                  Expressive Mood
                </label>
                <select
                  value={localState.personalization.mood}
                  onChange={(e) =>
                    applySectionPatch(
                      {
                        personalization: {
                          ...localState.personalization,
                          mood: e.target.value as AIExpressionMood,
                        },
                      },
                      `Set mood to ${e.target.value}`
                    )
                  }
                  className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
                >
                  {AI_EXPRESSION_MOODS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} — {m.summary}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                  Behavior Style
                </label>
                <select
                  value={localState.personalization.behaviorStyle}
                  onChange={(e) =>
                    applySectionPatch(
                      {
                        personalization: {
                          ...localState.personalization,
                          behaviorStyle: e.target.value as typeof localState.personalization.behaviorStyle,
                        },
                      },
                      `Updated behavior style to ${e.target.value}`
                    )
                  }
                  className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
                >
                  <option value="concise">Concise</option>
                  <option value="balanced">Balanced</option>
                  <option value="detailed">Detailed</option>
                  <option value="proactive">Proactive Executive</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                Dashboard Welcome Greeting
              </label>
              <textarea
                rows={2}
                value={localState.personalization.welcomeGreeting}
                onChange={(e) =>
                  setLocalState({
                    ...localState,
                    personalization: { ...localState.personalization, welcomeGreeting: e.target.value },
                  })
                }
                className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                applySectionPatch(
                  { personalization: localState.personalization },
                  'Saved personalization profile'
                )
              }
              className="px-4 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center gap-1.5"
            >
              <Check size={14} />
              <span>Save Personalization Profile</span>
            </button>
          </div>

          {/* Right: Custom Workspaces List */}
          <div className="lg:col-span-5 titanium-panel rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers size={16} className="text-[var(--sheikh-accent)]" />
                <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                  Custom Workspace Pages ({localState.customPages.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => handleRunCommand(undefined, 'Add another page called My Projects')}
                className="px-2.5 py-1 rounded-lg bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[11px] font-mono text-[var(--sheikh-accent)] flex items-center gap-1"
              >
                <Plus size={12} />
                <span>Quick Add Page</span>
              </button>
            </div>
            <p className="text-xs text-[var(--sheikh-text-muted)]">
              Create dedicated persistent workspace pages via chat (e.g., &ldquo;Add another page called My Projects&rdquo;) or above.
            </p>
            {localState.customPages.length === 0 ? (
              <div className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs text-[var(--sheikh-text-muted)]">
                No custom pages created yet.
              </div>
            ) : (
              <div className="space-y-2">
                {localState.customPages.map((pg) => (
                  <div
                    key={pg.slug}
                    className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate?.(`custom:${pg.slug}`)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate hover:text-[var(--sheikh-accent)]">
                        {pg.title}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                        /custom:{pg.slug} · {pg.tasks.length} tasks
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await masterControlApi.deleteWorkspacePage(pg.slug);
                        await syncBundle(res);
                        onNotify?.('Workspace Removed', `Deleted "${pg.title}".`, 'info');
                      }}
                      className="p-1.5 rounded-lg text-[var(--sheikh-text-muted)] hover:text-rose-400"
                      title="Delete custom page"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: VISUAL CONTROL & 13-STATE 3D AVATAR PLAYGROUND */}
      {activeTab === 'visual' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Interactive 3D Avatar Evolution Studio */}
            <div className="xl:col-span-5 titanium-panel-glow rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">3D Avatar Evolution Studio</h2>
                  <p className="text-[11px] font-mono text-[var(--sheikh-text-muted)]">
                    Interactive 13-State Holographic Rig · Click orb to pulse
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded border border-[var(--sheikh-accent)]/40 text-[10px] font-mono text-[var(--sheikh-accent)] uppercase">
                  {previewOrbState}
                </span>
              </div>

              <div className="flex justify-center py-2">
                <AIOrb
                  state={localState.avatar.forcedState || previewOrbState}
                  mood={localState.personalization.mood}
                  avatarConfig={localState.avatar}
                  size={270}
                  showStatusLabel
                />
              </div>

              {/* 13 State Trigger Pills */}
              <div>
                <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)] mb-1.5">
                  Test All 13 Animation States
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                  {AVATAR_STATES_13.map((item) => {
                    const active = previewOrbState === item.state;
                    return (
                      <button
                        key={item.state}
                        type="button"
                        title={item.desc}
                        onClick={() => {
                          audioService.playClick();
                          setPreviewOrbState(item.state);
                        }}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-mono border transition-colors ${
                          active
                            ? 'bg-[var(--sheikh-accent)]/20 border-[var(--sheikh-accent)] text-[var(--sheikh-accent)] font-semibold'
                            : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right: Avatar Rig + Visual Theme & Layout Matrix */}
            <div className="xl:col-span-7 space-y-5">
              {/* Avatar Configurator */}
              <div className="titanium-panel rounded-2xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                  3D Avatar Chassis, Optics, Style &amp; Motion
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                      Chassis Finish
                    </label>
                    <select
                      value={localState.avatar.chassisFinish}
                      onChange={(e) =>
                        applySectionPatch(
                          { avatar: { ...localState.avatar, chassisFinish: e.target.value as AvatarChassisFinish } },
                          `Changed avatar chassis to ${e.target.value}`
                        )
                      }
                      className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-2.5 py-2 text-xs text-[var(--sheikh-text-strong)]"
                    >
                      <option value="black_titanium">Black Titanium</option>
                      <option value="platinum_silver">Platinum Silver</option>
                      <option value="obsidian_gold">Obsidian Gold</option>
                      <option value="spaceship_white">Spaceship White</option>
                      <option value="crimson_carbon">Crimson Carbon</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                      Character Style
                    </label>
                    <select
                      value={localState.avatar.characterStyle}
                      onChange={(e) =>
                        applySectionPatch(
                          { avatar: { ...localState.avatar, characterStyle: e.target.value as AvatarCharacterStyle } },
                          `Changed avatar character style to ${e.target.value}`
                        )
                      }
                      className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-2.5 py-2 text-xs text-[var(--sheikh-text-strong)]"
                    >
                      <option value="cartoon_chibi">3D Cartoon Chibi</option>
                      <option value="sleek_android">Sleek Android</option>
                      <option value="holographic_hologram">Holographic Core</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                      Face Style
                    </label>
                    <select
                      value={localState.avatar.faceStyle}
                      onChange={(e) =>
                        applySectionPatch(
                          { avatar: { ...localState.avatar, faceStyle: e.target.value as AvatarFaceStyle } },
                          `Changed avatar face style to ${e.target.value}`
                        )
                      }
                      className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-2.5 py-2 text-xs text-[var(--sheikh-text-strong)]"
                    >
                      <option value="classic_cute">Classic Cute Optics</option>
                      <option value="sleek_visor">Sleek Cyclops Visor</option>
                      <option value="holographic_knight">Knight Helmet Visor</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="text-[10px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                      Modular Accessory
                    </label>
                    <select
                      value={localState.avatar.accessory}
                      onChange={(e) =>
                        applySectionPatch(
                          { avatar: { ...localState.avatar, accessory: e.target.value as AvatarAccessory } },
                          `Changed avatar accessory to ${e.target.value}`
                        )
                      }
                      className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-2.5 py-2 text-xs text-[var(--sheikh-text-strong)]"
                    >
                      <option value="none">None</option>
                      <option value="royal_crown">Royal Crown</option>
                      <option value="visor_hud">Tactical Visor HUD</option>
                      <option value="halo_emitter">Halo Emitter</option>
                      <option value="shoulder_pauldrons">Shoulder Pauldrons</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                      Eye / Hologram Color
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={localState.avatar.eyeColor}
                        onChange={(e) =>
                          applySectionPatch(
                            { avatar: { ...localState.avatar, eyeColor: e.target.value } },
                            `Changed avatar eye color to ${e.target.value}`
                          )
                        }
                        className="w-10 h-9 rounded border border-[var(--sheikh-border)] bg-transparent cursor-pointer"
                      />
                      <span className="text-xs font-mono text-[var(--sheikh-text-strong)]">
                        {localState.avatar.eyeColor}
                      </span>
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                      Performance Quality
                    </label>
                    <select
                      value={localState.avatar.qualityPreset}
                      onChange={(e) =>
                        applySectionPatch(
                          { avatar: { ...localState.avatar, qualityPreset: e.target.value as AvatarQualityPreset } },
                          `Set 3D quality preset to ${e.target.value}`
                        )
                      }
                      className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-2.5 py-2 text-xs text-[var(--sheikh-text-strong)]"
                    >
                      <option value="auto">Auto</option>
                      <option value="high">High Fidelity</option>
                      <option value="balanced">Balanced</option>
                      <option value="battery_saver">Battery Saver</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <div className="flex justify-between text-[11px] font-mono text-[var(--sheikh-text-muted)] mb-1">
                      <span>Animation Speed</span>
                      <span className="text-[var(--sheikh-accent)] tabular-nums">
                        {localState.avatar.animationSpeed.toFixed(1)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.3}
                      max={2.5}
                      step={0.1}
                      value={localState.avatar.animationSpeed}
                      onChange={(e) =>
                        setLocalState({
                          ...localState,
                          avatar: { ...localState.avatar, animationSpeed: Number(e.target.value) },
                        })
                      }
                      onMouseUp={() =>
                        applySectionPatch(
                          { avatar: localState.avatar },
                          `Updated avatar animation speed to ${localState.avatar.animationSpeed.toFixed(1)}x`
                        )
                      }
                      className="w-full accent-cyan-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-mono text-[var(--sheikh-text-muted)] mb-1">
                      <span>Motion Intensity</span>
                      <span className="text-[var(--sheikh-accent)] tabular-nums">
                        {localState.avatar.animationIntensity.toFixed(1)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1.5}
                      step={0.1}
                      value={localState.avatar.animationIntensity}
                      onChange={(e) =>
                        setLocalState({
                          ...localState,
                          avatar: { ...localState.avatar, animationIntensity: Number(e.target.value) },
                        })
                      }
                      onMouseUp={() =>
                        applySectionPatch(
                          { avatar: localState.avatar },
                          `Updated avatar motion intensity to ${localState.avatar.animationIntensity.toFixed(1)}x`
                        )
                      }
                      className="w-full accent-cyan-400"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-1">
                  {[
                    { key: 'showParticles' as const, label: 'Ambient Particles' },
                    { key: 'showHoloPanels' as const, label: 'Curved Holo Panels' },
                    { key: 'showEnergyWaves' as const, label: 'Click Energy Waves' },
                  ].map((toggle) => (
                    <label
                      key={toggle.key}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={localState.avatar[toggle.key]}
                        onChange={(e) =>
                          applySectionPatch(
                            { avatar: { ...localState.avatar, [toggle.key]: e.target.checked } },
                            `${e.target.checked ? 'Enabled' : 'Disabled'} ${toggle.label}`
                          )
                        }
                        className="accent-cyan-400"
                      />
                      <span>{toggle.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Theme, HUD, Layout & Dashboard Widget Toggles */}
              <div className="titanium-panel rounded-2xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                  Dashboard Theme, Layout, Sidebar &amp; HUD
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {THEME_PRESETS.map((preset) => {
                    const active = localState.visual.themePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          applySectionPatch(
                            {
                              visual: {
                                ...localState.visual,
                                themePreset: preset.id as ThemePresetId,
                                accentColor: preset.darkAccent,
                              },
                            },
                            `Switched theme to ${preset.name}`
                          )
                        }
                        className={`p-2.5 rounded-xl border text-left transition-all ${
                          active
                            ? 'border-[var(--sheikh-accent)] bg-[var(--sheikh-accent)]/15'
                            : 'border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] hover:border-[var(--sheikh-accent)]/40'
                        }`}
                      >
                        <div className="h-3 rounded mb-1.5" style={{ background: preset.swatchGradient }} />
                        <div className="text-[11px] font-semibold text-[var(--sheikh-text-strong)] truncate">
                          {preset.name}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[10px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                      Dashboard Layout
                    </label>
                    <select
                      value={localState.visual.layoutPreset}
                      onChange={(e) =>
                        applySectionPatch(
                          { visual: { ...localState.visual, layoutPreset: e.target.value as DashboardLayoutPreset } },
                          `Set layout preset to ${e.target.value}`
                        )
                      }
                      className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-2.5 py-2 text-xs text-[var(--sheikh-text-strong)]"
                    >
                      <option value="command_left">Command Left + Health</option>
                      <option value="centered_avatar">Centered 3D Avatar</option>
                      <option value="mission_cockpit">Mission Cockpit</option>
                      <option value="minimal_focus">Minimal Focus</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                      Sidebar Mode
                    </label>
                    <select
                      value={localState.visual.sidebarStyle}
                      onChange={(e) =>
                        applySectionPatch(
                          { visual: { ...localState.visual, sidebarStyle: e.target.value as SidebarStyleMode } },
                          `Set sidebar mode to ${e.target.value}`
                        )
                      }
                      className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-2.5 py-2 text-xs text-[var(--sheikh-text-strong)]"
                    >
                      <option value="solid">Solid Titanium</option>
                      <option value="glass">Frosted Glass</option>
                      <option value="transparent">Transparent</option>
                      <option value="compact">Compact Rail</option>
                      <option value="hidden">Hidden</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                      HUD Environment
                    </label>
                    <select
                      value={localState.visual.holographicEnvironment}
                      onChange={(e) =>
                        applySectionPatch(
                          {
                            visual: {
                              ...localState.visual,
                              holographicEnvironment: e.target.value as HolographicEnvironmentMode,
                            },
                          },
                          `Set HUD environment to ${e.target.value}`
                        )
                      }
                      className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-2.5 py-2 text-xs text-[var(--sheikh-text-strong)]"
                    >
                      <option value="standard">Standard Titanium</option>
                      <option value="spaceship_hud">Futuristic Spaceship HUD</option>
                      <option value="minimal_titanium">Minimal Matte</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
                      Button Glow
                    </label>
                    <select
                      value={localState.visual.buttonGlow}
                      onChange={(e) =>
                        applySectionPatch(
                          {
                            visual: {
                              ...localState.visual,
                              buttonGlow: e.target.value as typeof localState.visual.buttonGlow,
                            },
                          },
                          `Set button glow to ${e.target.value}`
                        )
                      }
                      className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-2.5 py-2 text-xs text-[var(--sheikh-text-strong)]"
                    >
                      <option value="subtle">Subtle</option>
                      <option value="standard">Standard</option>
                      <option value="high">High Electric</option>
                    </select>
                  </div>
                </div>

                {/* Dashboard Widgets Toggles */}
                <div className="pt-2 border-t border-[var(--sheikh-border)] space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sheikh-text-strong)]">
                    <LayoutGrid size={14} className="text-[var(--sheikh-accent)]" />
                    <span>Dashboard Widgets &amp; Modules</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {localState.visual.widgets.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => toggleWidget(w.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors flex items-center gap-1.5 ${
                          w.enabled
                            ? 'bg-[var(--sheikh-accent)]/15 border-[var(--sheikh-accent)]/50 text-[var(--sheikh-accent)]'
                            : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)] opacity-65'
                        }`}
                      >
                        <Eye size={12} />
                        <span>{w.title}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {[
                      { id: 'finance', label: 'Finance Panel' },
                      { id: 'smarthome', label: 'Smart Home Panel' },
                      { id: 'meetings', label: 'Meetings Panel' },
                    ].map((mod) => {
                      const disabled = (localState.visual.disabledModules || []).includes(mod.id);
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => toggleModuleVisibility(mod.id, mod.label)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border ${
                            disabled
                              ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                              : 'border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-accent)]'
                          }`}
                        >
                          {disabled ? `Hidden: ${mod.label}` : `Visible: ${mod.label}`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: VOICE CONTROL */}
      {activeTab === 'voice' && (
        <div className="titanium-panel rounded-2xl p-5 md:p-6 space-y-5 max-w-4xl">
          <div className="flex items-center gap-2">
            <Volume2 size={17} className="text-[var(--sheikh-accent)]" />
            <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
              Voice Cadence, Live Synthesis &amp; Wake Word
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="text-[11px] font-mono text-[var(--sheikh-text-muted)] block mb-1">Live Neural Voice</label>
              <select
                value={localState.voice.liveVoiceName}
                onChange={(e) =>
                  applySectionPatch(
                    { voice: { ...localState.voice, liveVoiceName: e.target.value as LiveVoiceName } },
                    `Changed voice profile to ${e.target.value}`
                  )
                }
                className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
              >
                <option value="Charon">Charon — Deep Executive</option>
                <option value="Fenrir">Fenrir — Tactical Resonance</option>
                <option value="Zephyr">Zephyr — Balanced Clarity</option>
                <option value="Puck">Puck — Bright &amp; Energetic</option>
                <option value="Kore">Kore — Calm &amp; Warm</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-mono text-[var(--sheikh-text-muted)] block mb-1">Speaking Style</label>
              <select
                value={localState.voice.speakingStyle}
                onChange={(e) =>
                  applySectionPatch(
                    { voice: { ...localState.voice, speakingStyle: e.target.value as VoiceSpeakingStyle } },
                    `Set speaking style to ${e.target.value}`
                  )
                }
                className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
              >
                <option value="professional">Professional</option>
                <option value="focused">Focused</option>
                <option value="casual">Friendly / Casual</option>
                <option value="whisper">Quiet Whisper</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-mono text-[var(--sheikh-text-muted)] block mb-1">Wake Word Phrase</label>
              <input
                type="text"
                value={localState.voice.wakeWordPhrase}
                onChange={(e) =>
                  setLocalState({
                    ...localState,
                    voice: { ...localState.voice, wakeWordPhrase: e.target.value },
                  })
                }
                className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <div className="flex justify-between text-[11px] font-mono text-[var(--sheikh-text-muted)] mb-1">
                <span>Speech Rate</span>
                <span>{localState.voice.speechRate.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.05}
                value={localState.voice.speechRate}
                onChange={(e) =>
                  setLocalState({
                    ...localState,
                    voice: { ...localState.voice, speechRate: Number(e.target.value) },
                  })
                }
                className="w-full accent-cyan-400"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] font-mono text-[var(--sheikh-text-muted)] mb-1">
                <span>Pitch</span>
                <span>{localState.voice.speechPitch.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.4}
                step={0.05}
                value={localState.voice.speechPitch}
                onChange={(e) =>
                  setLocalState({
                    ...localState,
                    voice: { ...localState.voice, speechPitch: Number(e.target.value) },
                  })
                }
                className="w-full accent-cyan-400"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] font-mono text-[var(--sheikh-text-muted)] mb-1">
                <span>Output Volume</span>
                <span>{Math.round(localState.voice.outputVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={localState.voice.outputVolume}
                onChange={(e) =>
                  setLocalState({
                    ...localState,
                    voice: { ...localState.voice, outputVolume: Number(e.target.value) },
                  })
                }
                className="w-full accent-cyan-400"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            {[
              { key: 'voiceEnabled' as const, label: 'Voice Subsystem Enabled' },
              { key: 'wakeWordEnabled' as const, label: 'Foreground Wake Word' },
              { key: 'autoSpeakResponse' as const, label: 'Auto-Speak Assistant Replies' },
            ].map((item) => (
              <label
                key={item.key}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={localState.voice[item.key]}
                  onChange={(e) =>
                    setLocalState({
                      ...localState,
                      voice: { ...localState.voice, [item.key]: e.target.checked },
                    })
                  }
                  className="accent-cyan-400"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <button
            type="button"
            onClick={() => applySectionPatch({ voice: localState.voice }, 'Saved voice configuration')}
            className="px-4 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center gap-1.5"
          >
            <Check size={14} />
            <span>Save Voice Controls</span>
          </button>
        </div>
      )}

      {/* TAB 4: INTELLIGENCE CONTROL & CUSTOM AGENTS */}
      {activeTab === 'intelligence' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 titanium-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
              Reasoning Model, Grounding &amp; Safety Policies
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-mono text-[var(--sheikh-text-muted)] block mb-1">Default Gemini Model</label>
                <select
                  value={localState.intelligence.defaultModel}
                  onChange={(e) =>
                    applySectionPatch(
                      { intelligence: { ...localState.intelligence, defaultModel: e.target.value as GeminiModelId } },
                      `Set default model to ${e.target.value}`
                    )
                  }
                  className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
                >
                  <option value="gemini-4-hydrogen">gemini-4-hydrogen (Flagship Balanced)</option>
                  <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Ultra-Fast)</option>
                  <option value="gemini-4-argon">gemini-4-argon (Deep Reasoning)</option>
                  <option value="gemini-4-carbon">gemini-4-carbon (Max Synthesis)</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-mono text-[var(--sheikh-text-muted)] block mb-1">Thinking Depth</label>
                <select
                  value={localState.intelligence.thinkingDepth}
                  onChange={(e) =>
                    applySectionPatch(
                      { intelligence: { ...localState.intelligence, thinkingDepth: e.target.value as ThinkingDepth } },
                      `Set thinking depth to ${e.target.value}`
                    )
                  }
                  className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
                >
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                </select>
              </div>
            </div>

            <div className="space-y-2">
              {[
                { key: 'searchGroundingEnabled' as const, label: 'Enable Google Search Grounding by default' },
                { key: 'memoryLearningEnabled' as const, label: 'Consent-first Digital Twin & Memory learning' },
                { key: 'requireApprovalForAllWrites' as const, label: 'Require explicit approval for external writes' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs cursor-pointer"
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={localState.intelligence[item.key]}
                    onChange={(e) =>
                      applySectionPatch(
                        { intelligence: { ...localState.intelligence, [item.key]: e.target.checked } },
                        `Updated ${item.label}`
                      )
                    }
                    className="accent-cyan-400 w-4 h-4"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Create & Manage Custom AI Agents */}
          <div className="lg:col-span-6 titanium-panel rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot size={16} className="text-[var(--sheikh-accent)]" />
                <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                  Custom User-Defined AI Agents ({customAgents.length})
                </h2>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('agents')}
                  className="text-xs font-mono text-[var(--sheikh-accent)] hover:underline"
                >
                  Open AI Agents →
                </button>
              )}
            </div>

            <form onSubmit={handleCreateCustomAgent} className="space-y-2.5 p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newAgentName}
                  onChange={(e) => setNewAgentName(e.target.value)}
                  placeholder="Agent Name (e.g. Research Agent)"
                  className="rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
                />
                <input
                  type="text"
                  value={newAgentRole}
                  onChange={(e) => setNewAgentRole(e.target.value)}
                  placeholder="Role (e.g. Academic & Tech Analysis)"
                  className="rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
                />
              </div>
              <textarea
                rows={2}
                value={newAgentInstructions}
                onChange={(e) => setNewAgentInstructions(e.target.value)}
                placeholder="System instructions / behavioral guardrails..."
                className="w-full rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
              />
              <div className="flex items-center justify-between gap-2">
                <select
                  value={newAgentMode}
                  onChange={(e) => setNewAgentMode(e.target.value as OrchestratorExecutionMode)}
                  className="rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-2.5 py-1.5 text-xs text-[var(--sheikh-text-strong)]"
                >
                  <option value="observe">observe</option>
                  <option value="approval">approval</option>
                  <option value="autonomous">autonomous</option>
                </select>
                <button
                  type="submit"
                  disabled={!newAgentName.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Plus size={13} />
                  <span>Create Agent</span>
                </button>
              </div>
            </form>

            {customAgents.length === 0 ? (
              <div className="text-xs text-[var(--sheikh-text-muted)]">
                No custom agents created yet. Built-in 20 specialist agents remain active.
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {customAgents.map((ag) => (
                  <div
                    key={ag.slug}
                    className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">
                        {ag.name} <span className="font-mono text-[10px] text-[var(--sheikh-accent)]">[{ag.codeName}]</span>
                      </div>
                      <div className="text-[11px] text-[var(--sheikh-text-muted)] truncate">{ag.role} · {ag.permissionMode}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomAgent(ag.slug)}
                      className="p-1.5 rounded-lg text-[var(--sheikh-text-muted)] hover:text-rose-400"
                      title="Delete custom agent"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: AUTOMATION & AUTHORITY KILL-SWITCHES */}
      {activeTab === 'authority' && (
        <div className="titanium-panel rounded-2xl p-5 md:p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-[var(--sheikh-border)] pb-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                User Sovereignty &amp; Emergency Override Controls
              </h2>
              <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
                Instant kill-switches immediately halt background automations, proactive schedulers, and active multi-agent pipelines.
              </p>
            </div>
            <Power
              size={20}
              className={localState.authority.globalPaused ? 'text-rose-400' : 'text-emerald-400'}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-3">
              <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">Background Automations</div>
              <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)]">
                Status:{' '}
                <span className={localState.authority.automationsDisabled ? 'text-rose-400' : 'text-emerald-400'}>
                  {localState.authority.automationsDisabled ? 'DISABLED' : 'ACTIVE'}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleAuthorityToggle(
                    localState.authority.automationsDisabled ? 'enable_automations' : 'disable_all_automations'
                  )
                }
                className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border ${
                  localState.authority.automationsDisabled
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                }`}
              >
                {localState.authority.automationsDisabled ? 'Enable Automations' : 'Disable All Automations'}
              </button>
            </div>

            <div className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-3">
              <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">Autonomous AI Agents</div>
              <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)]">
                Status:{' '}
                <span className={localState.authority.agentsPaused ? 'text-rose-400' : 'text-emerald-400'}>
                  {localState.authority.agentsPaused ? 'PAUSED' : 'OPERATIONAL'}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleAuthorityToggle(
                    localState.authority.agentsPaused ? 'resume_all_agents' : 'pause_all_agents'
                  )
                }
                className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border ${
                  localState.authority.agentsPaused
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                }`}
              >
                {localState.authority.agentsPaused ? 'Resume All Agents' : 'Pause All Agents'}
              </button>
            </div>

            <div className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-3">
              <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">Global Master Kill-Switch</div>
              <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)]">
                Status:{' '}
                <span className={localState.authority.globalPaused ? 'text-rose-400' : 'text-emerald-400'}>
                  {localState.authority.globalPaused ? 'GLOBAL PAUSE' : 'ONLINE'}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleAuthorityToggle(localState.authority.globalPaused ? 'global_resume' : 'global_pause')
                }
                className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border ${
                  localState.authority.globalPaused
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-600/25 border-rose-500/50 text-rose-200'
                }`}
              >
                {localState.authority.globalPaused ? 'Resume Global Operations' : 'Engage Global Pause'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2 border-t border-[var(--sheikh-border)]">
            <button
              type="button"
              onClick={() => handleAuthorityToggle('require_approval_all')}
              className="px-3.5 py-2 rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-200 text-xs font-medium"
            >
              Enforce Approval For All External Writes
            </button>
            <button
              type="button"
              onClick={() => handleAuthorityToggle('revoke_external_connections')}
              className="px-3.5 py-2 rounded-lg border border-rose-500/40 bg-rose-500/15 text-rose-300 text-xs font-medium"
            >
              Revoke External Write Authorizations
            </button>
            <button
              type="button"
              onClick={() => handleAuthorityToggle('restore_defaults')}
              className="px-3.5 py-2 rounded-lg border border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)] text-xs font-medium flex items-center gap-1.5 ml-auto"
            >
              <RotateCcw size={13} />
              <span>Restore Clean Factory Defaults</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 6: AUDITABLE COMMAND & CHANGE LEDGER + VERSION HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-6">
          {authorityStatus && (
            <div className="titanium-panel rounded-2xl p-5 md:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--sheikh-border)] pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                    Auditable Command &amp; Change Ledger ({authorityStatus.auditLedger.length})
                  </h2>
                  <p className="text-xs text-[var(--sheikh-text-muted)]">
                    Inspect authorized commands, permission edits, blocked untrusted inputs, and software updates.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const data = await authorityApi.exportLedger();
                      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `sheikh_ai_authority_audit_${Date.now()}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[var(--sheikh-accent)]/40 text-xs font-mono text-[var(--sheikh-accent)] flex items-center gap-1.5"
                  >
                    <Download size={12} />
                    <span>Export Audit</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await authorityApi.deleteAuditEntry();
                      handleAuthorityStatusUpdate(res.status);
                      onNotify?.('Audit Cleared', 'Cleared stored authority audit entries.', 'info');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-xs font-mono text-rose-300 flex items-center gap-1.5"
                  >
                    <Trash2 size={12} />
                    <span>Clear Ledger</span>
                  </button>
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!auditQuery.trim()) return;
                  const ans = await authorityApi.queryAudit(auditQuery.trim());
                  setAuditQueryAnswer(ans.answer);
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <div className="relative flex-1">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--sheikh-text-muted)]" />
                  <input
                    type="text"
                    value={auditQuery}
                    onChange={(e) => setAuditQuery(e.target.value)}
                    placeholder='Ask: "What did you change?", "Show my last commands", "Which permissions are enabled?"...'
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs text-[var(--sheikh-text-strong)]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0"
                >
                  Query Ledger
                </button>
              </form>

              {auditQueryAnswer && (
                <div className="p-3 rounded-xl bg-[var(--sheikh-accent)]/10 border border-[var(--sheikh-accent)]/35 text-xs text-[var(--sheikh-text-strong)]">
                  {auditQueryAnswer}
                </div>
              )}

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {authorityStatus.auditLedger.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px] font-mono uppercase">
                          {entry.kind}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase ${
                            entry.outcome === 'blocked'
                              ? 'bg-rose-500/15 text-rose-300'
                              : entry.outcome === 'pending'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {entry.outcome}
                        </span>
                        <span className="text-xs font-semibold text-[var(--sheikh-text-strong)]">
                          {entry.title}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--sheikh-text-muted)]">{entry.detail}</p>
                      <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                        {new Date(entry.timestamp).toLocaleString()} · source: {entry.sourceType}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await authorityApi.deleteAuditEntry(entry.id);
                        handleAuthorityStatusUpdate(res.status);
                      }}
                      className="p-1 text-[var(--sheikh-text-muted)] hover:text-rose-400 shrink-0"
                      title="Delete entry"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="titanium-panel rounded-2xl p-5 md:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sheikh-border)] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                  Configuration Version Timeline &amp; Rollback
                </h2>
                <p className="text-xs text-[var(--sheikh-text-muted)]">
                  Every modification is recorded with a complete snapshot so you can restore any previous state cleanly.
                </p>
              </div>
              {loading && <Loader2 size={15} className="animate-spin text-[var(--sheikh-accent)]" />}
            </div>

            {versions.length === 0 ? (
              <div className="text-xs text-[var(--sheikh-text-muted)] py-6 text-center">
                No historical revisions recorded yet. Make any change via chat or controls to start a timeline.
              </div>
            ) : (
              <div className="space-y-2.5">
                {versions.map((ver) => (
                  <div
                    key={ver.id}
                    className="p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/35 text-[10px] font-mono text-[var(--sheikh-accent)]">
                          v{ver.versionNumber}
                        </span>
                        <span className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate">
                          {ver.summary}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)] truncate">
                        {new Date(ver.createdAt).toLocaleString()} · source: {ver.author}
                        {ver.sourceCommand ? ` · "${ver.sourceCommand}"` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreVersion(ver.id)}
                      className="px-3 py-1.5 rounded-lg border border-[var(--sheikh-accent)]/40 bg-[var(--sheikh-accent)]/10 hover:bg-[var(--sheikh-accent)]/20 text-xs font-mono text-[var(--sheikh-accent)] shrink-0 flex items-center gap-1.5"
                    >
                      <RotateCcw size={12} />
                      <span>Restore This Version</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

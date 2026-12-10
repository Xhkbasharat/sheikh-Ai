import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Target,
  Play,
  Pause,
  Square,
  RotateCcw,
  CheckCircle2,
  ShieldAlert,
  Download,
  Trash2,
  Rocket,
  FileCode,
  Clock,
} from 'lucide-react';
import type { OrchestratorExecutionMode, ProjectMission } from '../types/database';
import { osModulesApi } from '../services/osModulesApi';
import { audioService } from '../services/audio';

interface MissionControlViewProps {
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

export const MissionControlView: React.FC<MissionControlViewProps> = ({ onNotify }) => {
  const [missions, setMissions] = useState<ProjectMission[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [objective, setObjective] = useState('');
  const [executionMode, setExecutionMode] = useState<OrchestratorExecutionMode>('approval');
  const [autoStart, setAutoStart] = useState(true);
  const [loading, setLoading] = useState(true);
  const [launching, setLaunching] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmIntent, setConfirmIntent] = useState<{
    type: 'delete' | 'cancel';
    missionId: number;
    title: string;
  } | null>(null);

  const loadMissions = async () => {
    setLoading(true);
    try {
      const res = await osModulesApi.listMissions();
      const list = res.missions || [];
      setMissions(list);
      if (!selectedId && list.length > 0) {
        setSelectedId(list[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load missions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMissions();
  }, []);

  const selectedMission = missions.find((m) => m.id === selectedId) || missions[0] || null;

  const upsertMission = (updated: ProjectMission) => {
    setMissions((prev) => {
      const exists = prev.some((m) => m.id === updated.id);
      return exists ? prev.map((m) => (m.id === updated.id ? updated : m)) : [updated, ...prev];
    });
    setSelectedId(updated.id);
  };

  const handleLaunchMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objective.trim()) return;
    setLaunching(true);
    setError(null);
    audioService.playActivate();
    try {
      const res = await osModulesApi.createMission(objective.trim(), executionMode, autoStart);
      upsertMission(res.mission);
      setObjective('');
      audioService.playSuccess();
      onNotify?.('Mission Launched', res.mission.title, 'success');
    } catch (err: any) {
      setError(err?.message || 'Mission launch failed.');
      audioService.playAlert();
    } finally {
      setLaunching(false);
    }
  };

  const handleControl = async (
    id: number,
    action: 'pause' | 'resume' | 'cancel' | 'approve_and_continue' | 'retry'
  ) => {
    setActionLoading(true);
    setError(null);
    try {
      const res = await osModulesApi.controlMission(id, action);
      upsertMission(res.mission);
      audioService.playSuccess();
      onNotify?.('Mission Updated', `Action "${action}" executed.`, 'info');
    } catch (err: any) {
      setError(err?.message || 'Control action failed.');
      audioService.playAlert();
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartPlanned = async (id: number) => {
    setActionLoading(true);
    try {
      const res = await osModulesApi.startMission(id);
      upsertMission(res.mission);
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Unable to start mission.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteMission = async (id: number) => {
    setConfirmIntent(null);
    try {
      await osModulesApi.deleteMission(id);
      setMissions((prev) => prev.filter((m) => m.id !== id));
      if (selectedId === id) setSelectedId(null);
      audioService.playClick();
    } catch (err: any) {
      setError(err?.message || 'Unable to delete mission.');
    }
  };

  const downloadReport = (mission: ProjectMission, format: 'md' | 'json') => {
    const content =
      format === 'json'
        ? JSON.stringify(mission, null, 2)
        : `# ${mission.title}\n\nStatus: ${mission.status} (${mission.progressPercent}%)\n\n${mission.summaryMarkdown}`;
    const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mission_${mission.id}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      {/* Header */}
      <div className="titanium-panel p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)] shrink-0">
            <Target size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-[var(--sheikh-text-strong)]">Autonomous Project & Mission Control</h2>
            <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
              Decompose complex directives into dependency-ordered milestones executed across specialist agents with QA verification & pause/approval gates.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadMissions}
          className="px-3.5 py-2 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/40 text-xs font-mono text-[var(--sheikh-text)] flex items-center gap-1.5 whitespace-nowrap"
        >
          <RotateCcw size={13} />
          <span>Sync Missions</span>
        </button>
      </div>

      {/* Mission Launch Form */}
      <form onSubmit={handleLaunchMission} className="titanium-panel p-6 rounded-2xl space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="text-[11px] font-mono uppercase text-[var(--sheikh-text-muted)] block mb-1">
              Mission Objective
            </label>
            <input
              type="text"
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="e.g. Architect zero-trust Cloud API rollout with cost benchmark, security scan & executive deck..."
              className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-xl px-4 py-2.5 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
            />
          </div>
          <div>
            <label className="text-[11px] font-mono uppercase text-[var(--sheikh-text-muted)] block mb-1">
              Execution Mode
            </label>
            <select
              value={executionMode}
              onChange={(e) => setExecutionMode(e.target.value as OrchestratorExecutionMode)}
              className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-xl px-3 py-2.5 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
            >
              <option value="approval">Approval Checkpoints (Recommended)</option>
              <option value="autonomous">Full Autonomous Run</option>
              <option value="observe">Observe Only (Plan Milestones First)</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--sheikh-text-muted)] cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={autoStart}
                onChange={(e) => setAutoStart(e.target.checked)}
                className="accent-cyan-400"
              />
              <span>Auto-Run</span>
            </label>
            <button
              type="submit"
              disabled={launching || !objective.trim()}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[var(--sheikh-accent)] hover:opacity-90 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {launching ? <RotateCcw size={13} className="animate-spin" /> : <Rocket size={13} />}
              <span>{launching ? 'Deploying...' : 'Launch Mission'}</span>
            </button>
          </div>
        </div>
        {error && (
          <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">{error}</div>
        )}
      </form>

      {/* Split Workspace: Missions List + Selected Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="titanium-panel p-5 rounded-2xl space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--sheikh-border)]">
            <span className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">Active & Past Missions</span>
            <span className="text-xs font-mono text-[var(--sheikh-text-muted)] tabular-nums">{missions.length}</span>
          </div>
          {loading ? (
            <div className="py-8 text-center text-xs font-mono text-[var(--sheikh-text-muted)]">Loading...</div>
          ) : missions.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--sheikh-text-muted)]">
              No missions queued yet. Enter an objective above to orchestrate specialist agents.
            </div>
          ) : (
            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {missions.map((m) => (
                <div
                  key={m.id}
                  onClick={() => setSelectedId(m.id)}
                  className={`p-3 rounded-xl border cursor-pointer transition-all space-y-1.5 ${
                    selectedMission?.id === m.id
                      ? 'bg-[var(--sheikh-accent)]/12 border-[var(--sheikh-accent)]/50'
                      : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate">{m.title}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(m.id);
                        setConfirmIntent({ type: 'delete', missionId: m.id, title: m.title });
                      }}
                      title="Delete mission"
                      aria-label={`Delete mission ${m.title}`}
                      className="text-[var(--sheikh-text-muted)] hover:text-rose-400 shrink-0"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                    <span className="uppercase">{m.status.replace('_', ' ')}</span>
                    <span>{m.progressPercent}% · {m.milestones.length} steps</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-2 space-y-4">
          {selectedMission ? (
            <div className="titanium-panel p-6 rounded-2xl space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--sheikh-border)]">
                <div>
                  <div className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)] tabular-nums">
                    Mission #{selectedMission.id} · Mode: {selectedMission.executionMode} · Status:{' '}
                    {selectedMission.status.replace('_', ' ')}
                  </div>
                  <h3 className="text-base font-bold text-[var(--sheikh-text-strong)] mt-0.5">
                    {selectedMission.title}
                  </h3>
                  <p className="text-xs text-[var(--sheikh-text-muted)] mt-1">{selectedMission.objective}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedMission.status === 'planned' && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => handleStartPlanned(selectedMission.id)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs font-mono flex items-center gap-1"
                    >
                      <Play size={12} />
                      <span>Start</span>
                    </button>
                  )}
                  {selectedMission.status === 'awaiting_approval' && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => handleControl(selectedMission.id, 'approve_and_continue')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs font-mono flex items-center gap-1"
                    >
                      <CheckCircle2 size={12} />
                      <span>Approve Checkpoint</span>
                    </button>
                  )}
                  {selectedMission.status === 'running' && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => handleControl(selectedMission.id, 'pause')}
                      className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-mono flex items-center gap-1"
                    >
                      <Pause size={12} />
                      <span>Pause</span>
                    </button>
                  )}
                  {selectedMission.status === 'paused' && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => handleControl(selectedMission.id, 'resume')}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs font-mono flex items-center gap-1"
                    >
                      <Play size={12} />
                      <span>Resume</span>
                    </button>
                  )}
                  {selectedMission.status === 'failed' && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => handleControl(selectedMission.id, 'retry')}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs font-mono flex items-center gap-1"
                    >
                      <RotateCcw size={12} />
                      <span>Retry</span>
                    </button>
                  )}
                  {selectedMission.status !== 'completed' && selectedMission.status !== 'cancelled' && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() =>
                        setConfirmIntent({
                          type: 'cancel',
                          missionId: selectedMission.id,
                          title: selectedMission.title,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs font-mono flex items-center gap-1"
                    >
                      <Square size={12} />
                      <span>Cancel</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => downloadReport(selectedMission, 'md')}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs font-mono text-[var(--sheikh-text)] flex items-center gap-1"
                  >
                    <Download size={12} />
                    <span>.MD</span>
                  </button>
                </div>
              </div>

              {confirmIntent && confirmIntent.missionId === selectedMission.id && (
                <div
                  role="alertdialog"
                  aria-label="Confirm destructive mission action"
                  className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/50 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="text-xs text-rose-100">
                    {confirmIntent.type === 'delete'
                      ? `Permanently delete mission "${confirmIntent.title}" and its milestone records?`
                      : `Cancel active mission "${confirmIntent.title}"? Running milestones will stop.`}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => {
                        const target = confirmIntent;
                        setConfirmIntent(null);
                        if (target.type === 'delete') {
                          handleDeleteMission(target.missionId);
                        } else {
                          handleControl(target.missionId, 'cancel');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 font-semibold text-xs font-mono"
                    >
                      {confirmIntent.type === 'delete' ? 'Confirm Delete' : 'Confirm Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmIntent(null)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs font-mono text-[var(--sheikh-text)]"
                    >
                      Keep Mission
                    </button>
                  </div>
                </div>
              )}

              {/* Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                  <span>Mission Completion</span>
                  <span className="text-[var(--sheikh-accent)] font-semibold">{selectedMission.progressPercent}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--sheikh-accent)] transition-all"
                    style={{ width: `${selectedMission.progressPercent}%` }}
                  />
                </div>
              </div>

              {/* Milestones Timeline */}
              <div className="space-y-2.5">
                <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">
                  Milestone Dependency Graph & Specialist Logs
                </div>
                {selectedMission.milestones.map((ms) => (
                  <div
                    key={ms.id}
                    className="p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-[var(--sheikh-accent)] tabular-nums">
                          #{ms.order}
                        </span>
                        <span className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{ms.title}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] font-mono">
                        <span className="text-[var(--sheikh-text-muted)]">Agent: {ms.assignedAgent}</span>
                        <span
                          className={`px-2 py-0.5 rounded border uppercase ${
                            ms.status === 'completed'
                              ? 'border-emerald-500/40 text-emerald-300 bg-emerald-950/30'
                              : ms.status === 'awaiting_approval'
                              ? 'border-amber-500/40 text-amber-300 bg-amber-950/30'
                              : ms.status === 'failed'
                              ? 'border-rose-500/40 text-rose-300 bg-rose-950/30'
                              : 'border-slate-700 text-slate-300'
                          }`}
                        >
                          {ms.status}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-[var(--sheikh-text-muted)]">{ms.description}</p>
                    {ms.dependsOnIds.length > 0 && (
                      <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)] flex items-center gap-1">
                        <Clock size={11} />
                        <span>Depends on: {ms.dependsOnIds.join(', ')}</span>
                      </div>
                    )}
                    {ms.qaNotes && (
                      <div className="text-[11px] font-mono text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 size={12} />
                        <span>QA Verification: {ms.qaNotes}</span>
                      </div>
                    )}
                    {ms.requiresApproval && ms.status === 'awaiting_approval' && (
                      <div className="text-[11px] font-mono text-amber-300 flex items-center gap-1.5">
                        <ShieldAlert size={12} />
                        <span>Paused at safety/approval checkpoint. Click "Approve Checkpoint" above to continue.</span>
                      </div>
                    )}
                    {ms.outputMarkdown && (
                      <div className="prose prose-sm dark:prose-invert max-w-none bg-[var(--sheikh-bg)]/50 p-3 rounded-lg border border-[var(--sheikh-border)] text-xs">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{ms.outputMarkdown}</ReactMarkdown>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Deliverable Artifacts */}
              {selectedMission.artifacts.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-[var(--sheikh-border)]">
                  <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)] flex items-center gap-1.5">
                    <FileCode size={13} />
                    <span>Mission Deliverables ({selectedMission.artifacts.length})</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {selectedMission.artifacts.map((art) => (
                      <div
                        key={art.id}
                        className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--sheikh-text-strong)] truncate">{art.title}</span>
                          <span className="text-[10px] font-mono text-[var(--sheikh-accent)] uppercase">{art.format}</span>
                        </div>
                        <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                          By {art.createdByAgent}
                        </div>
                        <pre className="text-[11px] text-[var(--sheikh-text)] bg-[var(--sheikh-bg)]/60 p-2 rounded max-h-28 overflow-y-auto whitespace-pre-wrap">
                          {art.content}
                        </pre>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedMission.summaryMarkdown && (
                <div className="prose prose-sm dark:prose-invert max-w-none bg-[var(--sheikh-surface-solid)] p-4 rounded-xl border border-[var(--sheikh-border)] text-xs">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{selectedMission.summaryMarkdown}</ReactMarkdown>
                </div>
              )}
            </div>
          ) : (
            <div className="titanium-panel p-12 rounded-2xl text-center text-xs text-[var(--sheikh-text-muted)]">
              Select or launch a mission to inspect real-time milestones, dependencies, and artifacts.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

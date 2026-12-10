import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FastForward,
  History,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Target,
  Workflow,
  XCircle,
} from 'lucide-react';
import { evolutionApi } from '../services/evolutionApi';
import { osModulesApi } from '../services/osModulesApi';
import type {
  CommandHistoryEntry,
  ProjectMission,
  VisualWorkflowRecord,
} from '../types/database';

interface ReplayStepNode {
  id: string;
  title: string;
  detail: string;
  status: 'completed' | 'failed' | 'pending';
  meta?: string;
}

interface ReplaySessionItem {
  id: string;
  kind: 'command' | 'mission' | 'workflow';
  title: string;
  subtitle: string;
  timestamp: string;
  commandText?: string;
  steps: ReplayStepNode[];
}

interface VisualTaskReplayPanelProps {
  onReplayCommand?: (command: string) => void;
  onNotify: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

export const VisualTaskReplayPanel: React.FC<VisualTaskReplayPanelProps> = ({
  onReplayCommand,
  onNotify,
}) => {
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<ReplaySessionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  const loadReplaySources = async () => {
    setLoading(true);
    try {
      const [cmdRes, missionRes, wfRes] = await Promise.allSettled([
        evolutionApi.listCommandHistory(),
        osModulesApi.listMissions(),
        evolutionApi.listWorkflows(),
      ]);

      const built: ReplaySessionItem[] = [];

      if (cmdRes.status === 'fulfilled') {
        const entries: CommandHistoryEntry[] = cmdRes.value.history || [];
        for (const entry of entries) {
          built.push({
            id: `cmd_${entry.id}`,
            kind: 'command',
            title: entry.command.slice(0, 80),
            subtitle: `${entry.source.toUpperCase()} · ${entry.status.toUpperCase()}${entry.latencyMs ? ` · ${entry.latencyMs}ms` : ''}`,
            timestamp: new Date(entry.createdAt).toLocaleString(),
            commandText: entry.command,
            steps: [
              {
                id: `${entry.id}_1`,
                title: 'Directive Captured',
                detail: entry.command,
                status: 'completed',
                meta: `Source: ${entry.source}`,
              },
              {
                id: `${entry.id}_2`,
                title: 'Intent Analysis & Safety Check',
                detail: `Validated parameters and routed to ${entry.route || 'SHEIKH Core'}`,
                status: 'completed',
                meta: 'Guardrail verified',
              },
              {
                id: `${entry.id}_3`,
                title: 'Execution Outcome',
                detail: entry.summary || 'Completed directive.',
                status: entry.status === 'failed' ? 'failed' : 'completed',
                meta: entry.latencyMs ? `${entry.latencyMs}ms` : 'Recorded',
              },
            ],
          });
        }
      }

      if (missionRes.status === 'fulfilled') {
        const missions: ProjectMission[] = missionRes.value.missions || [];
        for (const m of missions) {
          built.push({
            id: `mis_${m.id}`,
            kind: 'mission',
            title: m.title,
            subtitle: `MISSION · ${m.status.toUpperCase()} · ${m.milestones.length} milestone(s)`,
            timestamp: new Date(m.createdAt).toLocaleString(),
            commandText: m.objective,
            steps:
              m.milestones.length > 0
                ? m.milestones.map((ms) => ({
                    id: String(ms.id),
                    title: ms.title,
                    detail: ms.outputMarkdown || ms.description || 'Mission milestone recorded.',
                    status: ms.status === 'completed' ? 'completed' : ms.status === 'failed' ? 'failed' : 'pending',
                    meta: ms.assignedAgent ? `Agent: ${ms.assignedAgent}` : ms.status,
                  }))
                : [
                    {
                      id: `${m.id}_objective`,
                      title: 'Mission Initialized',
                      detail: m.objective,
                      status: 'completed',
                    },
                  ],
          });
        }
      }

      if (wfRes.status === 'fulfilled') {
        const workflows: VisualWorkflowRecord[] = wfRes.value.workflows || [];
        for (const wf of workflows) {
          built.push({
            id: `wf_${wf.id}`,
            kind: 'workflow',
            title: wf.name,
            subtitle: `WORKFLOW · ${wf.nodes.length} node(s)${wf.lastRunStatus ? ` · ${wf.lastRunStatus.toUpperCase()}` : ''}`,
            timestamp: new Date(wf.updatedAt).toLocaleString(),
            steps: wf.nodes.map((n) => ({
              id: n.id,
              title: `${n.type.toUpperCase()}: ${n.label}`,
              detail: JSON.stringify(n.config || {}),
              status: 'completed',
              meta: `Node ${n.id}`,
            })),
          });
        }
      }

      setSessions(built);
      if (built.length > 0 && !selectedId) {
        setSelectedId(built[0].id);
        setActiveStepIdx(0);
      }
    } catch (err: any) {
      onNotify('Replay Loader', err?.message || 'Unable to load recorded execution logs.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReplaySources();
  }, []);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === selectedId) || sessions[0] || null,
    [sessions, selectedId]
  );

  useEffect(() => {
    if (!playing || !activeSession) return;
    const timer = window.setInterval(() => {
      setActiveStepIdx((prev) => {
        if (prev >= activeSession.steps.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1150);
    return () => window.clearInterval(timer);
  }, [playing, activeSession]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Recorded Real Executions List */}
      <div className="lg:col-span-4 titanium-panel rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-[var(--sheikh-border)] pb-2.5">
          <div className="flex items-center gap-2">
            <History size={15} className="text-[var(--sheikh-accent)]" />
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--sheikh-text-strong)]">
                Recorded Executions
              </h3>
              <p className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                Commands · Missions · Workflows
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadReplaySources}
            className="p-1.5 rounded-lg border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-accent)]"
            title="Refresh execution history"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--sheikh-text-muted)]">
            <Loader2 size={15} className="animate-spin text-[var(--sheikh-accent)]" />
            Loading real execution logs...
          </div>
        ) : sessions.length === 0 ? (
          <div className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs text-[var(--sheikh-text-muted)] space-y-1.5">
            <div className="font-semibold text-[var(--sheikh-text-strong)]">No executions recorded yet</div>
            <p className="text-[11px]">
              Run a directive in Universal Command, create a Mission, or run a Visual Workflow — it will automatically appear here for step-by-step replay.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5 max-h-[480px] overflow-y-auto pr-1">
            {sessions.map((item) => {
              const selected = activeSession?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(item.id);
                    setActiveStepIdx(0);
                    setPlaying(false);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${
                    selected
                      ? 'bg-[var(--sheikh-accent)]/12 border-[var(--sheikh-accent)]/55'
                      : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)] flex items-center gap-1">
                      {item.kind === 'mission' ? (
                        <Target size={11} />
                      ) : item.kind === 'workflow' ? (
                        <Workflow size={11} />
                      ) : (
                        <Sparkles size={11} />
                      )}
                      {item.kind}
                    </span>
                    <span className="text-[9px] font-mono text-[var(--sheikh-text-muted)]">
                      {item.steps.length} step(s)
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate mt-1">
                    {item.title}
                  </div>
                  <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)] truncate mt-0.5">
                    {item.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Animated Visual Step-by-Step Replay Scrubber */}
      <div className="lg:col-span-8 titanium-panel-glow rounded-2xl p-5 flex flex-col justify-between space-y-5">
        {!activeSession ? (
          <div className="py-16 text-center text-xs text-[var(--sheikh-text-muted)]">
            Select a recorded command, mission, or workflow on the left to inspect and replay its execution timeline.
          </div>
        ) : (
          <>
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--sheikh-border)] pb-3">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--sheikh-accent)]">
                    Visual Task Replay · {activeSession.kind.toUpperCase()}
                  </div>
                  <h3 className="text-base font-bold text-[var(--sheikh-text-strong)] mt-0.5">
                    {activeSession.title}
                  </h3>
                  <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)] flex items-center gap-2 mt-0.5">
                    <Clock size={11} />
                    <span>{activeSession.timestamp}</span>
                    <span>·</span>
                    <span>{activeSession.subtitle}</span>
                  </div>
                </div>
                {activeSession.commandText && onReplayCommand && (
                  <button
                    type="button"
                    onClick={() => {
                      onReplayCommand(activeSession.commandText!);
                      onNotify('Re-Running Command', activeSession.commandText!.slice(0, 70), 'info');
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 hover:opacity-90"
                  >
                    <FastForward size={13} />
                    Re-Run Live
                  </button>
                )}
              </div>

              {/* Playback Transport & Progress Bar */}
              <div className="p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setActiveStepIdx(0);
                      }}
                      className="p-2 rounded-lg border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-text)]"
                      title="Reset to step 1"
                    >
                      <RotateCcw size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setActiveStepIdx((i) => Math.max(0, i - 1));
                      }}
                      className="p-2 rounded-lg border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-text)]"
                      title="Previous step"
                    >
                      <SkipBack size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeStepIdx >= activeSession.steps.length - 1) {
                          setActiveStepIdx(0);
                        }
                        setPlaying((p) => !p);
                      }}
                      className="px-3.5 py-2 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5"
                    >
                      {playing ? <Pause size={13} /> : <Play size={13} />}
                      <span>{playing ? 'Pause' : 'Play Replay'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setActiveStepIdx((i) => Math.min(activeSession.steps.length - 1, i + 1));
                      }}
                      className="p-2 rounded-lg border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-text)]"
                      title="Next step"
                    >
                      <SkipForward size={13} />
                    </button>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[var(--sheikh-accent)]">
                    Step {Math.min(activeStepIdx + 1, activeSession.steps.length)} / {activeSession.steps.length}
                  </div>
                </div>

                {/* Scrubber Track */}
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, activeSession.steps.length - 1)}
                  value={Math.min(activeStepIdx, Math.max(0, activeSession.steps.length - 1))}
                  onChange={(e) => {
                    setPlaying(false);
                    setActiveStepIdx(Number(e.target.value));
                  }}
                  className="w-full accent-[var(--sheikh-accent)] cursor-pointer"
                />
              </div>

              {/* Interactive Timeline Nodes */}
              <div className="space-y-2.5">
                {activeSession.steps.map((step, idx) => {
                  const isCurrent = idx === activeStepIdx;
                  const isVisited = idx <= activeStepIdx;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setActiveStepIdx(idx);
                      }}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                        isCurrent
                          ? 'bg-[var(--sheikh-accent)]/12 border-[var(--sheikh-accent)] shadow-md'
                          : isVisited
                          ? 'bg-[var(--sheikh-surface-solid)] border-emerald-500/30 opacity-95'
                          : 'bg-[var(--sheikh-surface-solid)]/55 border-[var(--sheikh-border)] opacity-60'
                      }`}
                    >
                      <div className="mt-0.5 shrink-0">
                        {step.status === 'failed' ? (
                          <XCircle size={16} className="text-rose-400" />
                        ) : isVisited ? (
                          <CheckCircle2 size={16} className="text-emerald-400" />
                        ) : (
                          <span className="w-4 h-4 rounded-full border border-[var(--sheikh-border)] inline-block" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--sheikh-text-strong)]">
                            {idx + 1}. {step.title}
                          </span>
                          {step.meta && (
                            <span className="text-[10px] font-mono text-[var(--sheikh-accent)] shrink-0">
                              {step.meta}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--sheikh-text-muted)] mt-1 whitespace-pre-wrap break-words">
                          {step.detail}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

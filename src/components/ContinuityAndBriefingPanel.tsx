import React, { useCallback, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Activity,
  CheckCircle2,
  Clock,
  FileText,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { ContinuityTaskDto, ExecutiveBriefingDto, expansionApi } from '../services/expansionApi';
import { audioService } from '../services/audio';

interface ContinuityAndBriefingPanelProps {
  onSpeakText?: (text: string) => void;
  onNotify?: (title: string, message: string, type: 'info' | 'success' | 'alert') => void;
}

export const ContinuityAndBriefingPanel: React.FC<ContinuityAndBriefingPanelProps> = ({
  onSpeakText,
  onNotify,
}) => {
  const [tasks, setTasks] = useState<ContinuityTaskDto[]>([]);
  const [briefings, setBriefings] = useState<ExecutiveBriefingDto[]>([]);
  const [automationsEnabled, setAutomationsEnabled] = useState(true);
  const [emergencyStopped, setEmergencyStopped] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [briefingBusy, setBriefingBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [taskType, setTaskType] = useState<ContinuityTaskDto['taskType']>('research');
  const [intervalMinutes, setIntervalMinutes] = useState(30);
  const [maxRuns, setMaxRuns] = useState(3);
  const [requiresApproval, setRequiresApproval] = useState(false);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const data = await expansionApi.getContinuityState();
      setTasks(data.tasks || []);
      setBriefings(data.briefings || []);
      setAutomationsEnabled(Boolean(data.automationsEnabled));
      setEmergencyStopped(Boolean(data.emergencyStopped));
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load continuity queue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleGenerateBriefing = async () => {
    setBriefingBusy(true);
    setError(null);
    audioService.playActivate();
    try {
      const res = await expansionApi.generateDailyBriefing();
      setBriefings((prev) => [res.briefing, ...prev.filter((b) => b.id !== res.briefing.id)]);
      audioService.playSuccess();
      onNotify?.('Daily Executive Briefing Ready', res.briefing.headline, 'success');
      if (onSpeakText && res.briefing.voiceSummary) {
        onSpeakText(res.briefing.voiceSummary);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to generate Daily Executive Briefing.');
      audioService.playAlert();
    } finally {
      setBriefingBusy(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !objective.trim()) return;
    setBusyId('create');
    setError(null);
    try {
      const res = await expansionApi.createContinuityTask({
        title: title.trim(),
        objective: objective.trim(),
        taskType,
        intervalMinutes,
        maxRuns,
        requiresApproval,
      });
      setTasks((prev) => [res.task, ...prev]);
      setTitle('');
      setObjective('');
      audioService.playSuccess();
      onNotify?.('Background Task Queued', res.task.title, 'info');
    } catch (err: any) {
      setError(err?.message || 'Task creation blocked by Owner Authority permissions.');
      audioService.playAlert();
    } finally {
      setBusyId(null);
    }
  };

  const handleRunNow = async (task: ContinuityTaskDto) => {
    setBusyId(task.id);
    setError(null);
    try {
      const res = await expansionApi.runContinuityTaskNow(task.id);
      setTasks((prev) => prev.map((t) => (t.id === task.id ? res.task : t)));
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Step execution blocked.');
      audioService.playAlert();
    } finally {
      setBusyId(null);
    }
  };

  const handleControl = async (taskId: string, action: 'pause' | 'resume' | 'approve') => {
    setBusyId(taskId);
    setError(null);
    try {
      const res = await expansionApi.controlContinuityTask(taskId, action);
      setTasks((prev) => prev.map((t) => (t.id === taskId ? res.task : t)));
      audioService.playClick();
    } catch (err: any) {
      setError(err?.message || `Unable to ${action} task.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (taskId: string) => {
    setBusyId(taskId);
    try {
      await expansionApi.deleteContinuityTask(taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err: any) {
      setError(err?.message || 'Unable to remove task.');
    } finally {
      setBusyId(null);
    }
  };

  const latestBriefing = briefings[0] || null;

  return (
    <div className="space-y-5">
      {(!automationsEnabled || emergencyStopped) && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-amber-500/40 bg-amber-950/30 text-xs text-amber-200">
          <ShieldAlert size={16} className="shrink-0 text-amber-400" />
          <span>
            {emergencyStopped
              ? 'Emergency Stop is engaged in Master Authority. Background continuity steps are halted until resumed by the owner.'
              : 'Owner Permissions have background automations disabled (automations = false). Enable automations in Master Control to resume automatic execution.'}
          </span>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-xl border border-rose-500/40 bg-rose-950/30 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Daily Executive Briefing Card */}
      <div className="p-5 rounded-2xl titanium-panel border border-cyan-500/25 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-300">
              <FileText size={16} />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Daily Executive Briefing</h3>
              <p className="text-[11px] text-slate-400">
                Synthesizes active continuity tasks, Perfect Recall notes, system updates, and schedule status via Google Gemini.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {latestBriefing && onSpeakText && (
              <button
                type="button"
                onClick={() => onSpeakText(latestBriefing.voiceSummary)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-slate-900/70 hover:border-cyan-400 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
              >
                <Volume2 size={13} />
                <span>Speak Summary</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleGenerateBriefing}
              disabled={briefingBusy}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-all disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Sparkles size={13} className={briefingBusy ? 'animate-spin' : ''} />
              <span>{briefingBusy ? 'Synthesizing...' : "Generate Today's Briefing"}</span>
            </button>
          </div>
        </div>

        {latestBriefing ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
              <span className="text-cyan-300 font-semibold">{latestBriefing.headline}</span>
              <span className="tabular-nums">
                {new Date(latestBriefing.createdAt).toLocaleString()} · Tasks: {latestBriefing.metrics.activeTasks} · Recall: {latestBriefing.metrics.recallNotes} · Updates: {latestBriefing.metrics.pendingUpdates}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs text-slate-200 prose prose-invert prose-sm max-w-none leading-relaxed">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{latestBriefing.markdown}</ReactMarkdown>
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-400 py-3">
            No executive briefing generated yet in this session. Click &ldquo;Generate Today&apos;s Briefing&rdquo; or ask SHEIKH AI: &ldquo;Give me my daily briefing.&rdquo;
          </div>
        )}
      </div>

      {/* Background Task Continuity Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <form onSubmit={handleCreateTask} className="p-5 rounded-2xl titanium-panel border border-slate-800 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <span className="text-xs font-mono uppercase text-cyan-300">Schedule Continuous Task</span>
            <button
              type="button"
              onClick={loadState}
              disabled={loading}
              className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-cyan-300"
              title="Refresh continuity queue"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task title (e.g. Track Q4 Workspace Audit)"
            className="w-full px-3 py-2 rounded-lg bg-[#07090F] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />

          <textarea
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            rows={3}
            placeholder="Authorized objective for SHEIKH AI to continue across steps..."
            className="w-full px-3 py-2 rounded-lg bg-[#07090F] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />

          <div className="grid grid-cols-3 gap-2">
            <select
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as ContinuityTaskDto['taskType'])}
              className="px-2 py-2 rounded-lg bg-[#07090F] border border-slate-800 text-[11px] text-slate-200"
            >
              <option value="research">Research</option>
              <option value="monitor">Monitor</option>
              <option value="digest">Digest</option>
              <option value="scheduler">Scheduler</option>
            </select>
            <input
              type="number"
              min={1}
              max={1440}
              value={intervalMinutes}
              onChange={(e) => setIntervalMinutes(Number(e.target.value) || 30)}
              title="Interval minutes"
              className="px-2 py-2 rounded-lg bg-[#07090F] border border-slate-800 text-[11px] text-slate-200 tabular-nums"
            />
            <input
              type="number"
              min={1}
              max={100}
              value={maxRuns}
              onChange={(e) => setMaxRuns(Number(e.target.value) || 3)}
              title="Max runs"
              className="px-2 py-2 rounded-lg bg-[#07090F] border border-slate-800 text-[11px] text-slate-200 tabular-nums"
            />
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={requiresApproval}
              onChange={(e) => setRequiresApproval(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-cyan-500"
            />
            <span>Require explicit owner approval before first run</span>
          </label>

          <button
            type="submit"
            disabled={busyId === 'create' || !title.trim() || !objective.trim()}
            className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-all disabled:opacity-50"
          >
            <Plus size={14} />
            <span>{busyId === 'create' ? 'Queuing...' : 'Add Continuity Task'}</span>
          </button>
        </form>

        <div className="lg:col-span-2 p-5 rounded-2xl titanium-panel border border-slate-800 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <Activity size={15} className="text-cyan-400" />
              <span className="text-xs font-mono uppercase text-slate-200">
                Authorized Background Continuity Queue ({tasks.length})
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {tasks.filter((t) => t.status === 'running').length} active
            </span>
          </div>

          {tasks.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No continuity tasks queued yet. Create a bounded multi-run task on the left to test continuous execution and owner pause/permission controls.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/90 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-100">{task.title}</span>
                        <span className="text-[10px] font-mono uppercase text-cyan-300">{task.taskType}</span>
                        <span
                          className={`text-[10px] font-mono uppercase ${
                            task.status === 'completed'
                              ? 'text-emerald-300'
                              : task.status === 'paused' || task.status === 'waiting_approval'
                                ? 'text-amber-300'
                                : 'text-sky-300'
                          }`}
                        >
                          {task.status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{task.objective}</p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {task.status === 'waiting_approval' && (
                        <button
                          type="button"
                          onClick={() => handleControl(task.id, 'approve')}
                          disabled={busyId === task.id}
                          className="px-2.5 py-1 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-[11px] font-mono whitespace-nowrap"
                        >
                          Approve
                        </button>
                      )}
                      {task.status === 'running' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRunNow(task)}
                            disabled={busyId === task.id}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-500/20 border border-cyan-500/40 text-cyan-200 text-[11px] font-mono whitespace-nowrap"
                          >
                            <Play size={11} />
                            <span>Step</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleControl(task.id, 'pause')}
                            disabled={busyId === task.id}
                            className="p-1.5 rounded-md border border-slate-700 text-amber-300 hover:border-amber-400"
                            title="Pause task"
                          >
                            <Pause size={12} />
                          </button>
                        </>
                      )}
                      {task.status === 'paused' && (
                        <button
                          type="button"
                          onClick={() => handleControl(task.id, 'resume')}
                          disabled={busyId === task.id}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/40 text-emerald-300 text-[11px] font-mono whitespace-nowrap"
                        >
                          <Play size={11} />
                          <span>Resume</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(task.id)}
                        disabled={busyId === task.id}
                        className="p-1.5 rounded-md border border-slate-800 text-slate-400 hover:text-rose-400"
                        title="Remove task"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400 tabular-nums">
                    <span className="flex items-center gap-1">
                      <CheckCircle2 size={11} className="text-cyan-400" />
                      {task.runsCount}/{task.maxRuns} runs ({task.progressPercent}%)
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock size={11} />
                      Every {task.intervalMinutes}m
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-sky-400 transition-all"
                      style={{ width: `${task.progressPercent}%` }}
                    />
                  </div>

                  {task.lastOutput && (
                    <p className="text-[11px] text-slate-300 bg-slate-900/70 px-3 py-2 rounded-lg border border-slate-800/70">
                      {task.lastOutput}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  CalendarClock,
  Target,
  Flame,
  Plus,
  Trash2,
  CheckCircle2,
  Sparkles,
  RotateCcw,
  Calendar,
} from 'lucide-react';
import type { DailyWeeklyPlan, HabitItem, LifeGoal, NavigationTab, TaskItem } from '../types/database';
import { osModulesApi } from '../services/osModulesApi';
import { audioService } from '../services/audio';

interface LifeManagerViewProps {
  tasks: TaskItem[];
  workspaceAccessToken?: string | null;
  onNavigate: (tab: NavigationTab) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

export const LifeManagerView: React.FC<LifeManagerViewProps> = ({
  tasks,
  workspaceAccessToken,
  onNavigate,
  onNotify,
}) => {
  const [goals, setGoals] = useState<LifeGoal[]>([]);
  const [habits, setHabits] = useState<HabitItem[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<Array<{ id: string; summary: string; start: string; end: string }>>([]);
  const [plan, setPlan] = useState<DailyWeeklyPlan | null>(null);
  const [horizon, setHorizon] = useState<'daily' | 'weekly'>('daily');
  const [directive, setDirective] = useState('');
  const [loading, setLoading] = useState(true);
  const [planning, setPlanning] = useState(false);

  const [goalTitle, setGoalTitle] = useState('');
  const [goalCategory, setGoalCategory] = useState('Career');
  const [goalTargetDate, setGoalTargetDate] = useState('');
  const [habitName, setHabitName] = useState('');
  const [habitCadence, setHabitCadence] = useState<'daily' | 'weekly'>('daily');
  const [error, setError] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await osModulesApi.getLifeOverview(workspaceAccessToken);
      setGoals(res.goals || []);
      setHabits(res.habits || []);
      setCalendarEvents(res.calendarEvents || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load Life Manager data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, [workspaceAccessToken]);

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    try {
      const res = await osModulesApi.createGoal({
        title: goalTitle.trim(),
        category: goalCategory,
        targetDate: goalTargetDate || undefined,
      });
      setGoals((prev) => [res.goal, ...prev]);
      setGoalTitle('');
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Unable to create goal.');
    }
  };

  const handleGoalProgress = async (goal: LifeGoal, progressPercent: number) => {
    const res = await osModulesApi.updateGoal(goal.id, {
      progressPercent,
      status: progressPercent >= 100 ? 'completed' : 'active',
    });
    setGoals((prev) => prev.map((g) => (g.id === goal.id ? res.goal : g)));
  };

  const handleDeleteGoal = async (id: number) => {
    await osModulesApi.deleteGoal(id).catch(() => {});
    setGoals((prev) => prev.filter((g) => g.id !== id));
  };

  const handleCreateHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!habitName.trim()) return;
    try {
      const res = await osModulesApi.createHabit({ name: habitName.trim(), cadence: habitCadence });
      setHabits((prev) => [res.habit, ...prev]);
      setHabitName('');
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Unable to create habit.');
    }
  };

  const handleCheckInHabit = async (id: number) => {
    try {
      const res = await osModulesApi.checkInHabit(id);
      setHabits((prev) => prev.map((h) => (h.id === id ? res.habit : h)));
      audioService.playSuccess();
      onNotify?.('Habit Checked In', `Streak: ${res.habit.streakCount}`, 'success');
    } catch (err: any) {
      setError(err?.message || 'Habit check-in failed.');
    }
  };

  const handleDeleteHabit = async (id: number) => {
    await osModulesApi.deleteHabit(id).catch(() => {});
    setHabits((prev) => prev.filter((h) => h.id !== id));
  };

  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlanning(true);
    setError(null);
    audioService.playActivate();
    try {
      const res = await osModulesApi.generateLifePlan(
        {
          horizon,
          directive: directive.trim() || undefined,
          clientTasks: tasks
            .filter((t) => t.status !== 'completed')
            .slice(0, 8)
            .map((t) => ({ title: t.title, priority: t.priority, dueDate: t.dueDate })),
        },
        workspaceAccessToken
      );
      setPlan(res.plan);
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Unable to generate schedule plan.');
      audioService.playAlert();
    } finally {
      setPlanning(false);
    }
  };

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      <div className="titanium-panel p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)] shrink-0">
            <CalendarClock size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-[var(--sheikh-text-strong)]">Personal Life & Schedule Manager</h2>
            <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
              Unifies long-term goals, daily/weekly habit streaks, Tasks Board deadlines, and Google Calendar events into actionable AI schedules.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">{error}</div>
      )}

      {/* AI Daily/Weekly Planner */}
      <form onSubmit={handleGeneratePlan} className="titanium-panel p-6 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--sheikh-border)]">
          <span className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">AI Daily / Weekly Schedule Architect</span>
          <div className="flex items-center gap-1.5">
            {(['daily', 'weekly'] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHorizon(h)}
                className={`px-3 py-1 rounded-lg text-xs font-mono border capitalize ${
                  horizon === h
                    ? 'bg-[var(--sheikh-accent)]/15 border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)]'
                    : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)]'
                }`}
              >
                {h}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={directive}
            onChange={(e) => setDirective(e.target.value)}
            placeholder="Optional constraint (e.g. 'Reserve 2h deep work before noon and 45m evening training')..."
            className="flex-1 bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-xl px-4 py-2.5 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
          />
          <button
            type="submit"
            disabled={planning}
            className="px-5 py-2.5 rounded-xl bg-[var(--sheikh-accent)] hover:opacity-90 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            {planning ? <RotateCcw size={13} className="animate-spin" /> : <Sparkles size={13} />}
            <span>{planning ? 'Architecting Plan...' : `Generate ${horizon} Plan`}</span>
          </button>
        </div>

        {plan && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
            <div className="prose prose-sm dark:prose-invert max-w-none bg-[var(--sheikh-surface-solid)] p-4 rounded-xl border border-[var(--sheikh-border)] text-xs">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{plan.scheduleMarkdown}</ReactMarkdown>
            </div>
            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase text-[var(--sheikh-accent)]">
                Time-Blocked Agenda {plan.calendarSynced ? '· Google Calendar Merged' : ''}
              </div>
              {plan.blocks.map((b, i) => (
                <div
                  key={i}
                  className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-mono text-[11px] text-[var(--sheikh-accent)] tabular-nums">{b.time}</div>
                    <div className="font-medium text-[var(--sheikh-text-strong)]">{b.focus}</div>
                  </div>
                  <span className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">
                    {b.source} · {b.priority}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>

      {/* Goals + Habits + Calendar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Goals */}
        <div className="titanium-panel p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--sheikh-border)]">
            <span className="text-xs font-mono uppercase text-[var(--sheikh-accent)] flex items-center gap-1.5">
              <Target size={14} /> Life Goals
            </span>
            <span className="text-xs font-mono text-[var(--sheikh-text-muted)] tabular-nums">{goals.length}</span>
          </div>

          <form onSubmit={handleCreateGoal} className="space-y-2 text-xs">
            <input
              type="text"
              required
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder="New goal..."
              className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2 text-[var(--sheikh-text-strong)]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={goalCategory}
                onChange={(e) => setGoalCategory(e.target.value)}
                placeholder="Category"
                className="bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2 text-[var(--sheikh-text-strong)]"
              />
              <input
                type="date"
                value={goalTargetDate}
                onChange={(e) => setGoalTargetDate(e.target.value)}
                className="bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2 font-mono text-[var(--sheikh-text-strong)]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-[var(--sheikh-accent)]/20 border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] font-mono font-semibold flex items-center justify-center gap-1"
            >
              <Plus size={13} /> Add Goal
            </button>
          </form>

          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {goals.map((g) => (
              <div
                key={g.id}
                className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[var(--sheikh-text-strong)]">{g.title}</div>
                    <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                      {g.category} {g.targetDate ? `· Due ${g.targetDate}` : ''}
                    </div>
                  </div>
                  <button type="button" onClick={() => handleDeleteGoal(g.id)} className="text-[var(--sheikh-text-muted)] hover:text-rose-400">
                    <Trash2 size={12} />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={g.progressPercent}
                    onChange={(e) => handleGoalProgress(g, Number(e.target.value))}
                    className="flex-1 accent-cyan-400"
                  />
                  <span className="font-mono text-[11px] tabular-nums text-[var(--sheikh-accent)] w-9 text-right">
                    {g.progressPercent}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Habits */}
        <div className="titanium-panel p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--sheikh-border)]">
            <span className="text-xs font-mono uppercase text-[var(--sheikh-accent)] flex items-center gap-1.5">
              <Flame size={14} /> Habit Streaks
            </span>
            <span className="text-xs font-mono text-[var(--sheikh-text-muted)] tabular-nums">{habits.length}</span>
          </div>

          <form onSubmit={handleCreateHabit} className="flex gap-2 text-xs">
            <input
              type="text"
              required
              value={habitName}
              onChange={(e) => setHabitName(e.target.value)}
              placeholder="New habit..."
              className="flex-1 bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2 text-[var(--sheikh-text-strong)]"
            />
            <select
              value={habitCadence}
              onChange={(e) => setHabitCadence(e.target.value as 'daily' | 'weekly')}
              className="bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2 text-[var(--sheikh-text-strong)]"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
            <button
              type="submit"
              className="p-2 rounded-lg bg-[var(--sheikh-accent)]/20 border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)]"
            >
              <Plus size={14} />
            </button>
          </form>

          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {habits.map((h) => (
              <div
                key={h.id}
                className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[var(--sheikh-text-strong)] truncate">{h.name}</div>
                  <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                    {h.cadence} · Streak: <span className="text-emerald-400 font-semibold">{h.streakCount}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCheckInHabit(h.id)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-mono text-[11px] flex items-center gap-1"
                  >
                    <CheckCircle2 size={11} /> Check In
                  </button>
                  <button type="button" onClick={() => handleDeleteHabit(h.id)} className="text-[var(--sheikh-text-muted)] hover:text-rose-400 p-1">
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Google Calendar + Active Tasks Snapshot */}
        <div className="titanium-panel p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--sheikh-border)]">
            <span className="text-xs font-mono uppercase text-[var(--sheikh-accent)] flex items-center gap-1.5">
              <Calendar size={14} /> Calendar & Tasks
            </span>
            <button
              type="button"
              onClick={() => onNavigate('connections')}
              className="text-[11px] font-mono text-[var(--sheikh-accent)] hover:underline"
            >
              {workspaceAccessToken ? 'Synced' : 'Connect Cal →'}
            </button>
          </div>

          {loading ? (
            <div className="text-xs font-mono text-[var(--sheikh-text-muted)]">Syncing schedule...</div>
          ) : (
            <>
              <div className="space-y-1.5">
                <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">
                  Upcoming Google Calendar Events ({calendarEvents.length})
                </div>
                {calendarEvents.length === 0 ? (
                  <p className="text-[11px] text-[var(--sheikh-text-muted)]">
                    {workspaceAccessToken ? 'No upcoming events found.' : 'Authorize Google Calendar in Connected Apps to pull live events.'}
                  </p>
                ) : (
                  calendarEvents.slice(0, 4).map((ev) => (
                    <div key={ev.id} className="p-2 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs">
                      <div className="font-medium text-[var(--sheikh-text-strong)] truncate">{ev.summary}</div>
                      <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">{ev.start}</div>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-1.5 pt-2 border-t border-[var(--sheikh-border)]">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">
                  <span>Active Tasks Board</span>
                  <button type="button" onClick={() => onNavigate('tasks')} className="text-[var(--sheikh-accent)]">
                    Open →
                  </button>
                </div>
                {tasks.filter((t) => t.status !== 'completed').slice(0, 4).map((t) => (
                  <div key={t.id} className="p-2 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs flex justify-between gap-2">
                    <span className="truncate text-[var(--sheikh-text-strong)]">{t.title}</span>
                    <span className="text-[10px] font-mono text-[var(--sheikh-accent)] shrink-0">{t.priority}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

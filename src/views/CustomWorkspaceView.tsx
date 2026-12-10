import React, { useEffect, useState } from 'react';
import {
  FolderKanban,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  Clock,
  Save,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { CustomWorkspacePage, CustomWorkspaceTask, NavigationTab } from '../types/database';
import { masterControlApi } from '../services/masterControlApi';
import { audioService } from '../services/audio';

interface CustomWorkspaceViewProps {
  page: CustomWorkspacePage;
  onRefreshState?: () => Promise<void> | void;
  onDeleted?: (fallbackTab: NavigationTab) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

export const CustomWorkspaceView: React.FC<CustomWorkspaceViewProps> = ({
  page,
  onRefreshState,
  onDeleted,
  onNotify,
}) => {
  const [tasks, setTasks] = useState<CustomWorkspaceTask[]>(page.tasks || []);
  const [notesMarkdown, setNotesMarkdown] = useState(page.notesMarkdown || '');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTasks(page.tasks || []);
    setNotesMarkdown(page.notesMarkdown || '');
  }, [page.slug, page.updatedAt]);

  const persistWorkspace = async (nextTasks: CustomWorkspaceTask[], nextNotes: string, message: string) => {
    setSaving(true);
    try {
      await masterControlApi.updateWorkspacePage(page.slug, {
        tasks: nextTasks,
        notesMarkdown: nextNotes,
      });
      await onRefreshState?.();
      audioService.playSuccess();
      onNotify?.(page.title, message, 'success');
    } catch (err: any) {
      onNotify?.('Workspace Save Error', err?.message || 'Unable to save workspace updates.', 'alert');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const item: CustomWorkspaceTask = {
      id: `wtask_${Date.now()}`,
      title: newTaskTitle.trim(),
      status: 'todo',
      createdAt: new Date().toISOString(),
    };
    const nextTasks = [...tasks, item];
    setTasks(nextTasks);
    setNewTaskTitle('');
    await persistWorkspace(nextTasks, notesMarkdown, `Added task "${item.title}".`);
  };

  const cycleTaskStatus = async (taskId: string) => {
    const order: Array<CustomWorkspaceTask['status']> = ['todo', 'in_progress', 'done'];
    const nextTasks = tasks.map((t) => {
      if (t.id !== taskId) return t;
      const idx = order.indexOf(t.status);
      return { ...t, status: order[(idx + 1) % order.length] };
    });
    setTasks(nextTasks);
    await persistWorkspace(nextTasks, notesMarkdown, 'Updated task progress.');
  };

  const removeTask = async (taskId: string) => {
    const nextTasks = tasks.filter((t) => t.id !== taskId);
    setTasks(nextTasks);
    await persistWorkspace(nextTasks, notesMarkdown, 'Removed workspace task.');
  };

  const handleDeletePage = async () => {
    setSaving(true);
    try {
      await masterControlApi.deleteWorkspacePage(page.slug);
      await onRefreshState?.();
      onNotify?.('Workspace Deleted', `Removed "${page.title}".`, 'info');
      onDeleted?.('command');
    } catch (err: any) {
      onNotify?.('Delete Failed', err?.message || 'Could not remove custom page.', 'alert');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-20 lg:pb-12">
      {/* Header */}
      <div className="titanium-panel-glow rounded-2xl p-5 md:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[10px] font-mono uppercase text-[var(--sheikh-accent)]">
            <Sparkles size={11} />
            Custom User Workspace
          </div>
          <h1 className="text-xl md:text-2xl font-bold text-[var(--sheikh-text-strong)] flex items-center gap-2">
            <FolderKanban size={22} className="text-[var(--sheikh-accent)]" />
            <span>{page.title}</span>
          </h1>
          <p className="text-xs text-[var(--sheikh-text-muted)]">{page.description}</p>
        </div>

        <div className="flex items-center gap-2">
          {saving && (
            <span className="text-xs font-mono text-[var(--sheikh-accent)] flex items-center gap-1">
              <Loader2 size={13} className="animate-spin" />
              Saving...
            </span>
          )}
          <button
            type="button"
            onClick={handleDeletePage}
            disabled={saving}
            className="px-3 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-mono text-rose-300 flex items-center gap-1.5"
          >
            <Trash2 size={13} />
            <span>Delete Workspace</span>
          </button>
        </div>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Tasks Board */}
        <div className="lg:col-span-6 titanium-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
              Workspace Action Items ({tasks.length})
            </h2>
            <span className="text-[11px] font-mono text-[var(--sheikh-text-muted)]">Click status to cycle</span>
          </div>

          <form onSubmit={handleAddTask} className="flex gap-2">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder={`Add task to ${page.title}...`}
              className="flex-1 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
            />
            <button
              type="submit"
              disabled={!newTaskTitle.trim() || saving}
              className="px-3.5 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center gap-1 disabled:opacity-40"
            >
              <Plus size={14} />
              <span>Add</span>
            </button>
          </form>

          {tasks.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--sheikh-text-muted)]">
              No items yet. Add your first milestone or task above.
            </div>
          ) : (
            <div className="space-y-2">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => cycleTaskStatus(task.id)}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                  >
                    {task.status === 'done' ? (
                      <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                    ) : task.status === 'in_progress' ? (
                      <Clock size={16} className="text-[var(--sheikh-accent)] shrink-0" />
                    ) : (
                      <Circle size={16} className="text-[var(--sheikh-text-muted)] shrink-0" />
                    )}
                    <span
                      className={`text-xs truncate ${
                        task.status === 'done'
                          ? 'line-through text-[var(--sheikh-text-muted)]'
                          : 'text-[var(--sheikh-text-strong)] font-medium'
                      }`}
                    >
                      {task.title}
                    </span>
                  </button>
                  <span className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)] shrink-0">
                    {task.status.replace('_', ' ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeTask(task.id)}
                    className="p-1 text-[var(--sheikh-text-muted)] hover:text-rose-400 shrink-0"
                    title="Delete task"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Notes Editor */}
        <div className="lg:col-span-6 titanium-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Workspace Notes &amp; Brief</h2>
            <button
              type="button"
              disabled={saving}
              onClick={() => persistWorkspace(tasks, notesMarkdown, 'Saved workspace notes.')}
              className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/45 text-xs font-mono text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/25 flex items-center gap-1.5"
            >
              <Save size={13} />
              <span>Save Notes</span>
            </button>
          </div>
          <textarea
            rows={12}
            value={notesMarkdown}
            onChange={(e) => setNotesMarkdown(e.target.value)}
            placeholder="Capture markdown notes, architecture plans, and deliverables for this workspace..."
            className="w-full rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] p-3.5 text-xs font-mono text-[var(--sheikh-text-strong)] outline-hidden leading-relaxed"
          />
        </div>
      </div>
    </div>
  );
};

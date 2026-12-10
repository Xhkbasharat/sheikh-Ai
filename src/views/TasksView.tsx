import React, { useState } from 'react';
import { 
  CheckSquare, 
  Plus, 
  Trash2, 
  Clock, 
  AlertCircle, 
  CheckCircle2, 
  Filter, 
  Search,
  Sparkles,
  ArrowRight
} from 'lucide-react';
import { TaskItem, TaskPriority, TaskStatus } from '../types/database';
import { audioService } from '../services/audio';

interface TasksViewProps {
  tasks: TaskItem[];
  onSaveTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
  onAIBreakdownTask?: (title: string) => Promise<string[]>;
}

export const TasksView: React.FC<TasksViewProps> = ({
  tasks,
  onSaveTask,
  onDeleteTask,
  onAIBreakdownTask,
}) => {
  const [filterPriority, setFilterPriority] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriority>('high');
  const [newCategory, setNewCategory] = useState('Operations');
  const [newDueDate, setNewDueDate] = useState('Today, 18:00');

  const filteredTasks = tasks.filter(t => {
    if (filterPriority !== 'all' && t.priority !== filterPriority) return false;
    if (searchQuery && !t.title.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  const columns: Array<{ id: TaskStatus; title: string }> = [
    { id: 'backlog', title: 'Backlog Queue' },
    { id: 'in_progress', title: 'Active In-Progress' },
    { id: 'completed', title: 'Completed Directives' },
  ];

  const handleStatusChange = (task: TaskItem, newStatus: TaskStatus) => {
    audioService.playClick();
    onSaveTask({ ...task, status: newStatus });
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const task: TaskItem = {
      id: `tsk_${Date.now()}`,
      title: newTitle.trim(),
      description: newDesc.trim() || 'No description provided.',
      priority: newPriority,
      status: 'in_progress',
      dueDate: newDueDate,
      category: newCategory,
      createdAt: new Date().toISOString(),
    };
    onSaveTask(task);
    audioService.playSuccess();
    setNewTitle('');
    setNewDesc('');
    setIsModalOpen(false);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner & Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl titanium-panel">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-300">
              <CheckSquare size={20} />
            </span>
            <div>
              <h2 className="text-xl font-bold text-slate-100">Executive Task Directives</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Strategic action board with automated triaging, priority matrices, and sub-agent task routing.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              audioService.playClick();
              setIsModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 text-slate-950 font-semibold text-xs transition-all shadow-md"
          >
            <Plus size={15} />
            <span>Create Directive</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 rounded-xl bg-slate-900/60 border border-slate-800">
        <div className="relative w-full sm:w-72">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search task directives..."
            className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-lg px-3 py-1.5 pl-8 text-xs text-slate-200 outline-hidden"
          />
          <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
        </div>

        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          <span className="text-xs text-slate-400 mr-1 font-mono">Priority:</span>
          {['all', 'critical', 'high', 'medium', 'low'].map((p) => (
            <button
              key={p}
              onClick={() => setFilterPriority(p)}
              className={`px-2.5 py-1 rounded text-xs capitalize font-mono transition-colors ${
                filterPriority === p
                  ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Kanban Board Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {columns.map((col) => {
          const colTasks = filteredTasks.filter(t => t.status === col.id);
          return (
            <div key={col.id} className="titanium-panel p-4 rounded-2xl space-y-3 flex flex-col">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <span className="text-xs font-semibold text-slate-200 tracking-wide">
                  {col.title}
                </span>
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                  {colTasks.length}
                </span>
              </div>

              <div className="flex-1 space-y-3 min-h-[280px]">
                {colTasks.length === 0 ? (
                  <div className="h-40 flex items-center justify-center text-center text-xs text-slate-400 border border-dashed border-slate-800/80 rounded-xl">
                    No directives in this column
                  </div>
                ) : (
                  colTasks.map((task) => (
                    <div
                      key={task.id}
                      className="p-4 rounded-xl bg-slate-900/80 border border-slate-800/90 hover:border-cyan-500/30 transition-all space-y-2 group shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-xs font-semibold text-slate-100 group-hover:text-cyan-300 transition-colors">
                          {task.title}
                        </h4>
                        <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded uppercase shrink-0 ${
                          task.priority === 'critical' ? 'text-rose-400 bg-rose-950/40 border border-rose-800/40' :
                          task.priority === 'high' ? 'text-amber-400 bg-amber-950/40 border border-amber-800/40' :
                          'text-slate-400 bg-slate-800'
                        }`}>
                          {task.priority}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-400 leading-relaxed line-clamp-2">
                        {task.description}
                      </p>

                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-2 border-t border-slate-800">
                        <span>{task.category}</span>
                        <span>Due {task.dueDate}</span>
                      </div>

                      {/* Quick Move Status Buttons */}
                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center gap-1">
                          {col.id !== 'backlog' && (
                            <button
                              onClick={() => handleStatusChange(task, 'backlog')}
                              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 hover:text-slate-200"
                              title="Move to Backlog"
                            >
                              ← Backlog
                            </button>
                          )}
                          {col.id !== 'in_progress' && (
                            <button
                              onClick={() => handleStatusChange(task, 'in_progress')}
                              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-950/60 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-900"
                              title="Set Active"
                            >
                              Active
                            </button>
                          )}
                          {col.id !== 'completed' && (
                            <button
                              onClick={() => handleStatusChange(task, 'completed')}
                              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-900"
                              title="Mark Completed"
                            >
                              ✓ Done
                            </button>
                          )}
                        </div>

                        <button
                          onClick={() => {
                            audioService.playClick();
                            onDeleteTask(task.id);
                          }}
                          className="text-slate-400 hover:text-rose-400 p-1"
                          title="Delete task"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create Task Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="titanium-panel p-6 rounded-2xl max-w-lg w-full border border-cyan-500/30 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Plus size={16} className="text-cyan-400" />
                <span>Create Strategic Task Directive</span>
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Conduct cryptographic key exchange..."
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Description</label>
                <textarea
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Operational parameters and deliverable expectations..."
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Priority</label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 focus:border-cyan-400 outline-hidden"
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">Category</label>
                  <input
                    type="text"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    placeholder="Operations, Security, Architecture..."
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 focus:border-cyan-400 outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Due Deadline</label>
                <input
                  type="text"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  placeholder="Today, 18:00 or Nov 15..."
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 focus:border-cyan-400 outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-slate-400 hover:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold"
                >
                  Save Directive
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowLeft,
  CheckCircle2,
  FileCode2,
  Folder,
  FolderOpen,
  Loader2,
  Play,
  Search,
  ShieldCheck,
  Square,
  Terminal,
} from 'lucide-react';
import {
  expansionApi,
  OperatorTaskDto,
  WorkspaceExcerptDto,
  WorkspaceTreeEntryDto,
} from '../services/expansionApi';

interface WorkspaceOperatorPanelProps {
  onNotify: (title: string, message: string, type: 'info' | 'success' | 'alert') => void;
}

export const WorkspaceOperatorPanel: React.FC<WorkspaceOperatorPanelProps> = ({ onNotify }) => {
  const [currentDir, setCurrentDir] = useState('');
  const [parentDir, setParentDir] = useState<string | null>(null);
  const [entries, setEntries] = useState<WorkspaceTreeEntryDto[]>([]);
  const [excerpt, setExcerpt] = useState<WorkspaceExcerptDto | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<Array<{ relPath: string; line: number; snippet: string }>>([]);
  const [objective, setObjective] = useState('');
  const [tasks, setTasks] = useState<OperatorTaskDto[]>([]);
  const [checkResult, setCheckResult] = useState<{
    kind: string;
    passed: boolean;
    summary: string;
    details: Record<string, unknown>;
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDirectory = async (dir = '') => {
    setBusy('Loading workspace tree...');
    setErrorMsg(null);
    try {
      const res = await expansionApi.listWorkspaceTree(dir);
      setCurrentDir(res.currentDir);
      setParentDir(res.parentDir);
      setEntries(res.entries);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to inspect workspace directory.');
    } finally {
      setBusy(null);
    }
  };

  const loadTasks = async () => {
    try {
      const res = await expansionApi.listOperatorTasks();
      setTasks(res.tasks);
    } catch {
      // non-fatal
    }
  };

  useEffect(() => {
    loadDirectory('');
    loadTasks();
  }, []);

  const handleOpenFile = async (relPath: string) => {
    setBusy(`Inspecting ${relPath}...`);
    setErrorMsg(null);
    try {
      const res = await expansionApi.readWorkspaceFile(relPath, 1, 220);
      setExcerpt(res);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to inspect file.');
    } finally {
      setBusy(null);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setBusy('Searching workspace...');
    setErrorMsg(null);
    try {
      const res = await expansionApi.searchWorkspace(searchQuery.trim());
      setSearchMatches(res.matches);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Workspace search failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleRunCheck = async (kind: 'workspace_summary' | 'package_audit' | 'json_integrity' | 'source_stats') => {
    setBusy(`Running ${kind}...`);
    setErrorMsg(null);
    try {
      const res = await expansionApi.runWorkspaceCheck(kind);
      setCheckResult(res.check);
      onNotify('Operator Check Complete', res.check.summary, res.check.passed ? 'success' : 'alert');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Check failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleRunOperatorTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objective.trim()) return;
    setBusy('Executing operator task...');
    setErrorMsg(null);
    try {
      const res = await expansionApi.runOperatorTask(objective.trim());
      setTasks((prev) => [res.task, ...prev.filter((t) => t.id !== res.task.id)]);
      setObjective('');
      onNotify('Operator Task Complete', `${res.task.steps.length} steps completed.`, 'success');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Operator task execution failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleStopTask = async (id: string) => {
    try {
      const res = await expansionApi.stopOperatorTask(id);
      setTasks((prev) => prev.map((t) => (t.id === id ? res.task : t)));
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-rose-300 font-mono text-[11px]">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left 5 Cols: Multi-Step Operator + Search + Safe Diagnostics */}
        <div className="xl:col-span-5 space-y-5">
          <div className="titanium-panel rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal size={15} className="text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-100">Authorized Workspace Operator</h3>
              </div>
              <span className="text-[11px] font-mono text-emerald-400">PATH-CONFINED</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Inspect authorized project files, search source symbols, run allowlisted verification checks, or execute multi-step inspection directives. Sensitive secrets and environment files remain blocked.
            </p>
            <form onSubmit={handleRunOperatorTask} className="space-y-2.5">
              <textarea
                rows={2}
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="e.g., Inspect src/services/voiceCommandRegistry.ts and summarize supported commands"
                className="w-full rounded-xl bg-[#070B13] border border-slate-800 focus:border-cyan-400 p-3 text-xs text-slate-100 placeholder:text-slate-500 outline-hidden"
              />
              <button
                type="submit"
                disabled={Boolean(busy) || !objective.trim()}
                className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} fill="currentColor" />}
                <span>{busy || 'Execute Operator Directive'}</span>
              </button>
            </form>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80">
              {(
                [
                  { id: 'workspace_summary', label: 'Workspace Summary' },
                  { id: 'package_audit', label: 'Package Audit' },
                  { id: 'json_integrity', label: 'JSON Integrity' },
                  { id: 'source_stats', label: 'Source Stats' },
                ] as const
              ).map((chk) => (
                <button
                  key={chk.id}
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => handleRunCheck(chk.id)}
                  className="px-3 py-2 rounded-lg bg-slate-900/70 border border-slate-800 hover:border-cyan-500/40 text-[11px] font-medium text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ShieldCheck size={12} className="text-cyan-400" />
                  <span>{chk.label}</span>
                </button>
              ))}
            </div>

            {checkResult && (
              <div className="p-3 rounded-xl bg-[#070B13] border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-cyan-300 uppercase">{checkResult.kind.replace(/_/g, ' ')}</span>
                  <span className={checkResult.passed ? 'text-emerald-400' : 'text-amber-300'}>
                    {checkResult.passed ? 'PASSED' : 'ATTENTION'}
                  </span>
                </div>
                <p className="text-xs text-slate-200">{checkResult.summary}</p>
              </div>
            )}
          </div>

          {/* Code & Document Search */}
          <div className="titanium-panel rounded-2xl p-5 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300">Workspace Text Search</h3>
            <form onSubmit={handleSearch} className="flex gap-2">
              <div className="relative flex-1">
                <Search size={13} className="absolute left-3 top-2.5 text-slate-500" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search symbol, route, or setting..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#070B13] border border-slate-800 text-xs text-slate-100 outline-hidden"
                />
              </div>
              <button
                type="submit"
                disabled={Boolean(busy) || searchQuery.trim().length < 2}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium whitespace-nowrap shrink-0"
              >
                Search
              </button>
            </form>
            {searchMatches.length > 0 && (
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-800 border border-slate-800 rounded-xl">
                {searchMatches.map((m, idx) => (
                  <button
                    key={`${m.relPath}-${m.line}-${idx}`}
                    type="button"
                    onClick={() => handleOpenFile(m.relPath)}
                    className="w-full text-left p-2.5 bg-[#070B13]/80 hover:bg-slate-900/90 transition-colors"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-cyan-300">
                      <span className="truncate">{m.relPath}</span>
                      <span className="tabular-nums shrink-0">L{m.line}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">{m.snippet}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 7 Cols: Safe File Tree, Excerpt Inspector & Operator Reports */}
        <div className="xl:col-span-7 space-y-5">
          <div className="titanium-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <FolderOpen size={15} className="text-cyan-400 shrink-0" />
                <span className="text-xs font-mono text-slate-200 truncate">
                  /{currentDir || '(workspace root)'}
                </span>
              </div>
              {parentDir !== null && (
                <button
                  type="button"
                  onClick={() => loadDirectory(parentDir)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-mono text-slate-200 flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <ArrowLeft size={12} />
                  <span>Up</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {entries.map((item) => (
                <button
                  key={item.relPath}
                  type="button"
                  onClick={() => (item.kind === 'directory' ? loadDirectory(item.relPath) : handleOpenFile(item.relPath))}
                  className="p-2.5 rounded-xl bg-[#070B13] border border-slate-800 hover:border-cyan-500/40 text-left flex items-center justify-between gap-2 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.kind === 'directory' ? (
                      <Folder size={14} className="text-amber-300 shrink-0" />
                    ) : (
                      <FileCode2 size={14} className="text-cyan-300 shrink-0" />
                    )}
                    <span className="text-xs text-slate-200 truncate">{item.name}</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
                    {item.kind === 'directory' ? 'DIR' : `${(item.sizeBytes / 1024).toFixed(1)} KB`}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {excerpt && (
            <div className="titanium-panel rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                <span className="text-xs font-mono text-cyan-300 truncate">{excerpt.relPath}</span>
                <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                  Lines {excerpt.startLine}–{excerpt.endLine} of {excerpt.totalLines}
                </span>
              </div>
              <pre className="p-3 rounded-xl bg-[#050810] border border-slate-800 text-[11px] font-mono text-slate-300 max-h-72 overflow-auto leading-relaxed">
                {excerpt.content}
              </pre>
            </div>
          )}

          {tasks.length > 0 && (
            <div className="titanium-panel rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-emerald-400" />
                  <h3 className="text-sm font-semibold text-slate-100">Executed Operator Directives</h3>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">{tasks.length}</span>
              </div>
              <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                {tasks.map((t) => (
                  <div key={t.id} className="p-3.5 rounded-xl bg-[#070B13] border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100">{t.objective}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-mono uppercase text-emerald-400">{t.status}</span>
                        {t.status === 'running' && (
                          <button
                            type="button"
                            onClick={() => handleStopTask(t.id)}
                            className="px-2 py-0.5 rounded bg-rose-950/60 border border-rose-500/40 text-[10px] text-rose-300 flex items-center gap-1"
                          >
                            <Square size={9} fill="currentColor" />
                            Stop
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="space-y-1">
                      {t.steps.map((s) => (
                        <div key={s.stepNumber} className="text-[11px] font-mono text-slate-400">
                          #{s.stepNumber} [{s.action}] {s.target} — {s.outputSummary}
                        </div>
                      ))}
                    </div>
                    {t.finalReport && (
                      <div className="prose prose-invert prose-xs max-w-none text-slate-200 border-t border-slate-800/80 pt-2">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{t.finalReport}</ReactMarkdown>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

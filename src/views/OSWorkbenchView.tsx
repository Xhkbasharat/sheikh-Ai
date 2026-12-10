import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Download,
  FileText,
  FolderOpen,
  History,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  Workflow,
} from 'lucide-react';
import { evolutionApi } from '../services/evolutionApi';
import { UniversalFileIntelPanel } from '../components/UniversalFileIntelPanel';
import type {
  CommandHistoryEntry,
  KnowledgeDoc,
  ManagedWorkspaceFile,
  MemoryItem,
  SystemNotification,
  TaskItem,
  UniversalWorkspaceLaunch,
  VisualWorkflowEdge,
  VisualWorkflowNode,
  VisualWorkflowRecord,
} from '../types/database';

interface OSWorkbenchViewProps {
  notifications: SystemNotification[];
  onMarkAllRead: () => void;
  workspaceAccessToken: string | null;
  tasks: TaskItem[];
  memories: MemoryItem[];
  knowledgeDocs: KnowledgeDoc[];
  onReplayCommand: (command: string) => void;
  onNotify: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
  launchRequest?: UniversalWorkspaceLaunch | null;
}

type WorkbenchTab = 'notifications' | 'files' | 'workflows' | 'history' | 'offline';

const OFFLINE_QUEUE_KEY = 'sheikh_offline_prompt_queue_v1';

interface OfflineQueueItem {
  id: string;
  prompt: string;
  createdAt: string;
}

export const OSWorkbenchView: React.FC<OSWorkbenchViewProps> = ({
  notifications,
  onMarkAllRead,
  workspaceAccessToken,
  tasks,
  memories,
  knowledgeDocs,
  onReplayCommand,
  onNotify,
  launchRequest,
}) => {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('notifications');
  const [busy, setBusy] = useState(false);

  // Notifications filter
  const [notifSearch, setNotifSearch] = useState('');
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread' | 'alert'>('all');

  // Files state
  const [files, setFiles] = useState<ManagedWorkspaceFile[]>([]);
  const [gdriveConnected, setGdriveConnected] = useState(false);
  const [fileSearch, setFileSearch] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [newFileFolder, setNewFileFolder] = useState('Projects');
  const [newFileContent, setNewFileContent] = useState('');

  useEffect(() => {
    if (!launchRequest || launchRequest.workspace !== 'os_workbench') return;
    if (launchRequest.subMode === 'files' || launchRequest.subMode === 'workflows' || launchRequest.subMode === 'history') {
      setActiveTab(launchRequest.subMode);
    }
    const q = String(launchRequest.extractedParams?.fileQuery || launchRequest.prompt || '').trim();
    if (q) {
      setActiveTab('files');
      setFileSearch(q);
    }
  }, [launchRequest?.id]);

  // Visual Workflows state
  const [workflows, setWorkflows] = useState<VisualWorkflowRecord[]>([]);
  const [selectedWfId, setSelectedWfId] = useState<string | null>(null);
  const [wfName, setWfName] = useState('');
  const [wfDesc, setWfDesc] = useState('');
  const [draftNodes, setDraftNodes] = useState<VisualWorkflowNode[]>([
    { id: 'n_1', type: 'trigger', label: 'Manual Trigger', x: 40, y: 110, config: { schedule: 'manual' } },
    { id: 'n_2', type: 'ai_reason', label: 'Gemini Synthesis', x: 240, y: 110, config: { prompt: 'Summarize key next actions concisely.' } },
    { id: 'n_3', type: 'approval', label: 'Operator Approval', x: 440, y: 110, config: { reason: 'Confirm saving workflow report' } },
    { id: 'n_4', type: 'tool_action', label: 'Save Workspace Note', x: 640, y: 110, config: { action: 'save_workspace_note' } },
  ]);
  const [draftEdges, setDraftEdges] = useState<VisualWorkflowEdge[]>([
    { id: 'e_1', from: 'n_1', to: 'n_2' },
    { id: 'e_2', from: 'n_2', to: 'n_3' },
    { id: 'e_3', from: 'n_3', to: 'n_4' },
  ]);
  const [runContext, setRunContext] = useState('');

  // Command History
  const [history, setHistory] = useState<CommandHistoryEntry[]>([]);

  // Offline Intelligence Mode
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [offlineSimMode, setOfflineSimMode] = useState(false);
  const [offlineQuery, setOfflineQuery] = useState('');
  const [offlinePrompt, setOfflinePrompt] = useState('');
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refreshFiles = async () => {
    try {
      const res = await evolutionApi.listFiles(workspaceAccessToken);
      setFiles(res.files || []);
      setGdriveConnected(Boolean(res.googleDriveConnected));
    } catch {
      // Non-fatal
    }
  };

  const refreshWorkflows = async () => {
    try {
      const res = await evolutionApi.listWorkflows();
      setWorkflows(res.workflows || []);
      if (!selectedWfId && res.workflows?.[0]) {
        setSelectedWfId(res.workflows[0].id);
      }
    } catch {
      // Non-fatal
    }
  };

  const refreshHistory = async () => {
    try {
      const res = await evolutionApi.listCommandHistory();
      setHistory(res.history || []);
    } catch {
      // Non-fatal
    }
  };

  useEffect(() => {
    refreshFiles();
    refreshWorkflows();
    refreshHistory();
  }, [workspaceAccessToken]);

  const filteredNotifs = notifications.filter((n) => {
    if (notifFilter === 'unread' && n.read) return false;
    if (notifFilter === 'alert' && n.type !== 'alert') return false;
    if (notifSearch.trim()) {
      const q = notifSearch.toLowerCase();
      return n.title.toLowerCase().includes(q) || n.message.toLowerCase().includes(q);
    }
    return true;
  });

  const filteredFiles = files.filter((f) => {
    if (!fileSearch.trim()) return true;
    const q = fileSearch.toLowerCase();
    return f.name.toLowerCase().includes(q) || f.folder.toLowerCase().includes(q) || (f.summary || '').toLowerCase().includes(q);
  });

  const handleCreateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim()) return;
    setBusy(true);
    try {
      await evolutionApi.createFile({
        name: newFileName,
        folder: newFileFolder,
        content: newFileContent || `# ${newFileName}\nCreated inside SHEIKH AI File Manager.`,
        mimeType: newFileName.endsWith('.json') ? 'application/json' : 'text/markdown',
      });
      setNewFileName('');
      setNewFileContent('');
      await refreshFiles();
      onNotify('File Saved', 'Created workspace file cleanly.', 'success');
    } catch (err: any) {
      onNotify('File Error', err?.message || 'Failed to save file.', 'alert');
    } finally {
      setBusy(false);
    }
  };

  const handleLocalUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      await evolutionApi.createFile({
        name: file.name,
        folder: 'Uploads',
        mimeType: file.type || 'text/plain',
        content: text,
        tags: ['uploaded'],
      });
      await refreshFiles();
      onNotify('File Uploaded', `Added "${file.name}" to workspace.`, 'success');
    } catch (err: any) {
      onNotify('Upload Error', err?.message || 'Upload failed.', 'alert');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleAddWorkflowNode = (type: VisualWorkflowNode['type']) => {
    const idx = draftNodes.length + 1;
    const id = `n_${Date.now().toString(36)}`;
    const prevNode = draftNodes[draftNodes.length - 1];
    const labelMap: Record<VisualWorkflowNode['type'], string> = {
      trigger: 'Schedule Trigger',
      ai_reason: 'Gemini Analysis',
      tool_action: 'Save Workspace Note',
      condition: 'Keyword Gate',
      approval: 'Human Approval Gate',
      notify: 'Send OS Notification',
    };
    const newNode: VisualWorkflowNode = {
      id,
      type,
      label: `${labelMap[type]} ${idx}`,
      x: 40 + ((idx - 1) % 4) * 200,
      y: idx > 4 ? 220 : 110,
      config:
        type === 'ai_reason'
          ? { prompt: 'Produce a concise structured recommendation.' }
          : type === 'tool_action'
          ? { action: 'save_workspace_note' }
          : type === 'approval'
          ? { reason: 'Operator sign-off required' }
          : {},
    };
    setDraftNodes((prev) => [...prev, newNode]);
    if (prevNode) {
      setDraftEdges((prev) => [...prev, { id: `e_${id}`, from: prevNode.id, to: id }]);
    }
  };

  const handleSaveWorkflow = async () => {
    if (!wfName.trim()) {
      onNotify('Workflow Name Needed', 'Enter a name for your visual workflow before saving.', 'info');
      return;
    }
    setBusy(true);
    try {
      const res = await evolutionApi.saveWorkflow({
        name: wfName,
        description: wfDesc || 'Custom visual node workflow built in OS Workbench.',
        nodes: draftNodes,
        edges: draftEdges,
      });
      await refreshWorkflows();
      setSelectedWfId(res.workflow.id);
      setWfName('');
      setWfDesc('');
      onNotify('Workflow Saved', `Saved "${res.workflow.name}" with ${res.workflow.nodes.length} nodes.`, 'success');
    } catch (err: any) {
      onNotify('Workflow Error', err?.message || 'Save failed.', 'alert');
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteWorkflow = async (wfId: string, approvalGranted = false) => {
    setBusy(true);
    try {
      const res = await evolutionApi.executeWorkflow(wfId, runContext || undefined, approvalGranted);
      setWorkflows((prev) => prev.map((w) => (w.id === res.workflow.id ? res.workflow : w)));
      await evolutionApi.recordCommandHistory({
        command: `Execute Workflow: ${res.workflow.name}`,
        source: 'workflow',
        route: `/api/evolution/workflows/${wfId}/execute`,
        status: res.workflow.lastRunStatus === 'awaiting_approval' ? 'pending_approval' : 'success',
        summary: `Completed ${res.workflow.lastRunLogs?.length || 0} workflow steps (${res.workflow.lastRunStatus}).`,
        latencyMs: (res.workflow.lastRunLogs || []).reduce((acc, l) => acc + l.durationMs, 0),
      });
      await refreshHistory();
      await refreshFiles();
      onNotify(
        res.workflow.lastRunStatus === 'awaiting_approval' ? 'Approval Gate Paused' : 'Workflow Executed',
        res.workflow.lastRunStatus === 'awaiting_approval'
          ? 'Review execution trace and click Approve & Continue.'
          : `Workflow "${res.workflow.name}" finished cleanly.`,
        res.workflow.lastRunStatus === 'awaiting_approval' ? 'info' : 'success'
      );
    } catch (err: any) {
      onNotify('Execution Error', err?.message || 'Workflow execution failed.', 'alert');
    } finally {
      setBusy(false);
    }
  };

  const persistOfflineQueue = (items: OfflineQueueItem[]) => {
    setOfflineQueue(items);
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  };

  const localOfflineMatches = offlineQuery.trim()
    ? [
        ...tasks
          .filter((t) => t.title.toLowerCase().includes(offlineQuery.toLowerCase()))
          .map((t) => ({ kind: 'Task', title: t.title, detail: `${t.status} · ${t.priority}` })),
        ...memories
          .filter((m) => m.content.toLowerCase().includes(offlineQuery.toLowerCase()))
          .map((m) => ({ kind: 'Memory', title: m.category, detail: m.content.slice(0, 140) })),
        ...knowledgeDocs
          .filter((d) => d.title.toLowerCase().includes(offlineQuery.toLowerCase()) || d.content.toLowerCase().includes(offlineQuery.toLowerCase()))
          .map((d) => ({ kind: 'Doc', title: d.title, detail: d.content.slice(0, 140) })),
      ]
    : [];

  const activeWf = workflows.find((w) => w.id === selectedWfId) || workflows[0] || null;
  const effectiveOnline = isOnline && !offlineSimMode;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-14">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--sheikh-border)] pb-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-[var(--sheikh-accent)]">
            SHEIKH AI · Section C Personal OS
          </div>
          <h1 className="text-2xl font-bold text-[var(--sheikh-text-strong)] tracking-tight mt-0.5">
            Personal OS Workbench
          </h1>
          <p className="text-xs text-[var(--sheikh-text-muted)] mt-1">
            Universal Notification Centre, Intelligent File Manager, Visual Workflow Designer, Command History &amp; Replay, and Offline Intelligence Mode.
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-xs px-3 py-1.5 rounded-xl border border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] self-start">
          {effectiveOnline ? <Wifi size={14} className="text-emerald-400" /> : <WifiOff size={14} className="text-amber-400" />}
          <span className={effectiveOnline ? 'text-emerald-300' : 'text-amber-300'}>
            {effectiveOnline ? 'ONLINE SYNC READY' : 'OFFLINE INTELLIGENCE MODE'}
          </span>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'notifications' as WorkbenchTab, label: `Notifications (${notifications.filter((n) => !n.read).length})`, icon: <Bell size={14} /> },
          { id: 'files' as WorkbenchTab, label: `File Manager (${files.length})`, icon: <FolderOpen size={14} /> },
          { id: 'workflows' as WorkbenchTab, label: `Visual Workflows (${workflows.length})`, icon: <Workflow size={14} /> },
          { id: 'history' as WorkbenchTab, label: `Command History (${history.length})`, icon: <History size={14} /> },
          { id: 'offline' as WorkbenchTab, label: `Offline Mode (${offlineQueue.length} queued)`, icon: <WifiOff size={14} /> },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium border flex items-center gap-2 transition-colors ${
              activeTab === t.id
                ? 'bg-[var(--sheikh-accent)] text-slate-950 border-[var(--sheikh-accent)] font-semibold'
                : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text)] hover:border-[var(--sheikh-accent)]/50'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: UNIVERSAL NOTIFICATION CENTRE */}
      {activeTab === 'notifications' && (
        <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search size={14} className="absolute left-3 top-2.5 text-[var(--sheikh-text-muted)]" />
                <input
                  value={notifSearch}
                  onChange={(e) => setNotifSearch(e.target.value)}
                  placeholder="Filter notifications..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] text-xs"
                />
              </div>
              {(['all', 'unread', 'alert'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setNotifFilter(f)}
                  className={`px-3 py-2 rounded-xl text-xs border capitalize ${
                    notifFilter === f
                      ? 'bg-[var(--sheikh-accent)]/20 border-[var(--sheikh-accent)] text-[var(--sheikh-accent)]'
                      : 'border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onMarkAllRead}
              className="px-3 py-2 rounded-xl border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-xs flex items-center gap-1.5"
            >
              <CheckCheck size={14} />
              <span>Mark All Read</span>
            </button>
          </div>

          <div className="divide-y divide-[var(--sheikh-border)] border border-[var(--sheikh-border)] rounded-xl overflow-hidden">
            {filteredNotifs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--sheikh-text-muted)]">No matching notifications.</div>
            ) : (
              filteredNotifs.map((n) => (
                <div key={n.id} className="p-3.5 bg-[var(--sheikh-bg)]/60 flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-mono uppercase ${
                          n.type === 'alert' ? 'text-rose-400' : n.type === 'success' ? 'text-emerald-400' : 'text-[var(--sheikh-accent)]'
                        }`}
                      >
                        {n.type}
                      </span>
                      <span className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{n.title}</span>
                      {!n.read && <span className="text-[10px] font-mono text-amber-400">NEW</span>}
                    </div>
                    <p className="text-xs text-[var(--sheikh-text-muted)] mt-1">{n.message}</p>
                  </div>
                  <span className="text-[10px] font-mono text-[var(--sheikh-text-muted)] shrink-0 tabular-nums">
                    {new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: INTELLIGENT FILE MANAGER */}
      {activeTab === 'files' && (
        <div className="space-y-6">
          <UniversalFileIntelPanel onNotify={onNotify} />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Create or Upload File</div>
              <label className="px-2.5 py-1.5 rounded-lg border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] text-xs cursor-pointer flex items-center gap-1">
                <Upload size={12} />
                <span>Upload</span>
                <input type="file" accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.html" onChange={handleLocalUpload} className="hidden" />
              </label>
            </div>
            <form onSubmit={handleCreateFile} className="space-y-3">
              <input
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="Filename (e.g., roadmap.md)"
                className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
              />
              <input
                value={newFileFolder}
                onChange={(e) => setNewFileFolder(e.target.value)}
                placeholder="Folder (e.g., Projects)"
                className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
              />
              <textarea
                rows={4}
                value={newFileContent}
                onChange={(e) => setNewFileContent(e.target.value)}
                placeholder="File content..."
                className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={busy || !newFileName.trim()}
                className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs"
              >
                Save to Workspace
              </button>
            </form>
            <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)] pt-2 border-t border-[var(--sheikh-border)]">
              Google Drive Sync: {gdriveConnected ? 'Connected (Live Files Merged)' : 'Awaiting Google Workspace OAuth'}
            </div>
          </div>

          <div className="lg:col-span-2 titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-2.5 text-[var(--sheikh-text-muted)]" />
                <input
                  value={fileSearch}
                  onChange={(e) => setFileSearch(e.target.value)}
                  placeholder="Search workspace, deliverables, and Drive files..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] text-xs"
                />
              </div>
              <button type="button" onClick={refreshFiles} className="px-3 py-2 rounded-xl border border-[var(--sheikh-border)] text-xs">
                Refresh
              </button>
            </div>

            {filteredFiles.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--sheikh-text-muted)]">
                No files found. Create or upload a file on the left, or generate deliverables via SHEIKH AI.
              </div>
            ) : (
              <div className="divide-y divide-[var(--sheikh-border)] border border-[var(--sheikh-border)] rounded-xl overflow-hidden">
                {filteredFiles.map((f) => (
                  <div key={f.id} className="p-3.5 bg-[var(--sheikh-bg)]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <FileText size={14} className="text-[var(--sheikh-accent)] shrink-0" />
                        <span className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate">{f.name}</span>
                        <span className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                          {f.folder} · {(f.sizeBytes / 1024).toFixed(1)} KB
                        </span>
                      </div>
                      {f.summary && <p className="text-[11px] text-[var(--sheikh-text-muted)] mt-1 line-clamp-2">{f.summary}</p>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {f.source === 'workspace' && (
                        <button
                          type="button"
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await evolutionApi.summarizeFile(f.id);
                              await refreshFiles();
                              onNotify('AI Summary Updated', `Summarized "${f.name}".`, 'success');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] text-[11px] flex items-center gap-1"
                        >
                          <Sparkles size={11} />
                          <span>Summarize</span>
                        </button>
                      )}
                      {f.downloadUrl && (
                        <a
                          href={f.downloadUrl}
                          target={f.source === 'google_drive' ? '_blank' : undefined}
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded-lg border border-[var(--sheikh-border)] text-xs flex items-center gap-1 hover:border-[var(--sheikh-accent)]"
                        >
                          <Download size={11} />
                          <span>Get</span>
                        </a>
                      )}
                      {f.source === 'workspace' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await evolutionApi.deleteFile(f.id);
                            await refreshFiles();
                          }}
                          className="p-1.5 rounded-lg border border-[var(--sheikh-border)] text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          </div>
        </div>
      )}

      {/* TAB 3: VISUAL WORKFLOW DESIGNER */}
      {activeTab === 'workflows' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Saved Visual Workflows</div>
            <div className="space-y-2">
              {workflows.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => {
                    setSelectedWfId(wf.id);
                    setDraftNodes(wf.nodes);
                    setDraftEdges(wf.edges);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${
                    activeWf?.id === wf.id
                      ? 'bg-[var(--sheikh-accent)]/12 border-[var(--sheikh-accent)]'
                      : 'bg-[var(--sheikh-bg)] border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/40'
                  }`}
                >
                  <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{wf.name}</div>
                  <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)] mt-0.5">
                    {wf.nodes.length} nodes · {wf.lastRunStatus || 'ready'}
                  </div>
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-[var(--sheikh-border)] space-y-2.5">
              <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">Save Current Graph as New Workflow</div>
              <input
                value={wfName}
                onChange={(e) => setWfName(e.target.value)}
                placeholder="Workflow name"
                className="w-full rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-1.5 text-xs"
              />
              <input
                value={wfDesc}
                onChange={(e) => setWfDesc(e.target.value)}
                placeholder="Short description"
                className="w-full rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={handleSaveWorkflow}
                disabled={busy || !wfName.trim()}
                className="w-full py-2 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs"
              >
                Save Visual Workflow
              </button>
            </div>
          </div>

          <div className="lg:col-span-2 titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">
                Node Graph Canvas ({draftNodes.length} nodes · {draftEdges.length} connections)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['ai_reason', 'condition', 'approval', 'tool_action', 'notify'] as VisualWorkflowNode['type'][]).map((nt) => (
                  <button
                    key={nt}
                    type="button"
                    onClick={() => handleAddWorkflowNode(nt)}
                    className="px-2 py-1 rounded-lg border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[11px] font-mono flex items-center gap-1"
                  >
                    <Plus size={11} />
                    <span>{nt}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-[#050912] border border-slate-800 overflow-x-auto">
              <svg viewBox="0 0 840 300" className="w-full min-w-[640px] h-[270px]">
                <defs>
                  <marker id="wfArrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
                    <path d="M0,0 L0,6 L7,3 z" fill="#00d4ff" />
                  </marker>
                </defs>
                {draftEdges.map((edge) => {
                  const a = draftNodes.find((n) => n.id === edge.from);
                  const b = draftNodes.find((n) => n.id === edge.to);
                  if (!a || !b) return null;
                  return (
                    <line
                      key={edge.id}
                      x1={a.x + 150}
                      y1={a.y + 26}
                      x2={b.x}
                      y2={b.y + 26}
                      stroke="#00d4ff"
                      strokeWidth={2}
                      strokeOpacity={0.7}
                      markerEnd="url(#wfArrow)"
                    />
                  );
                })}
                {draftNodes.map((node) => {
                  const stroke =
                    node.type === 'approval'
                      ? '#f59e0b'
                      : node.type === 'ai_reason'
                      ? '#00d4ff'
                      : node.type === 'tool_action'
                      ? '#10b981'
                      : '#94a3b8';
                  return (
                    <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                      <rect width="150" height="54" rx="10" fill="#0f172a" stroke={stroke} strokeWidth="1.6" />
                      <text x="10" y="18" fill={stroke} fontSize="9" fontFamily="monospace">
                        {node.type.toUpperCase()}
                      </text>
                      <text x="10" y="36" fill="#f8fafc" fontSize="11" fontWeight="600">
                        {node.label.slice(0, 19)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {activeWf && (
              <div className="space-y-3 pt-2 border-t border-[var(--sheikh-border)]">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={runContext}
                    onChange={(e) => setRunContext(e.target.value)}
                    placeholder="Optional input directive for this workflow run..."
                    className="flex-1 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleExecuteWorkflow(activeWf.id, false)}
                    className="px-4 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center gap-1.5 shrink-0"
                  >
                    {busy ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                    <span>Run Workflow</span>
                  </button>
                  {activeWf.lastRunStatus === 'awaiting_approval' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleExecuteWorkflow(activeWf.id, true)}
                      className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 shrink-0"
                    >
                      <ShieldCheck size={13} />
                      <span>Approve &amp; Continue</span>
                    </button>
                  )}
                </div>

                {activeWf.lastRunLogs && activeWf.lastRunLogs.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">
                      Last Execution Trace ({activeWf.lastRunStatus})
                    </div>
                    {activeWf.lastRunLogs.map((log, i) => (
                      <div key={i} className="p-2.5 rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] text-xs flex items-start justify-between gap-3">
                        <div>
                          <span className="font-semibold text-[var(--sheikh-accent)]">{log.label}: </span>
                          <span className="text-[var(--sheikh-text)]">{log.output}</span>
                        </div>
                        <span className="font-mono text-[10px] text-[var(--sheikh-text-muted)] tabular-nums shrink-0">
                          {log.durationMs}ms
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: COMMAND HISTORY & 1-CLICK REPLAY */}
      {activeTab === 'history' && (
        <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Command History &amp; 1-Click Replay</h2>
              <p className="text-xs text-[var(--sheikh-text-muted)]">Audit executed directives and replay any command immediately.</p>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await evolutionApi.clearCommandHistory();
                  setHistory([]);
                }}
                className="px-3 py-1.5 rounded-lg border border-[var(--sheikh-border)] text-xs text-rose-400 hover:border-rose-400"
              >
                Clear History
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--sheikh-text-muted)]">
              No commands recorded yet. Execute a workflow, chat directive, or dashboard command to populate replay history.
            </div>
          ) : (
            <div className="divide-y divide-[var(--sheikh-border)] border border-[var(--sheikh-border)] rounded-xl overflow-hidden">
              {history.map((item) => (
                <div key={item.id} className="p-3.5 bg-[var(--sheikh-bg)]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sheikh-text-strong)]">
                      <span>{item.command}</span>
                      <span className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)]">{item.source}</span>
                    </div>
                    <div className="text-[11px] text-[var(--sheikh-text-muted)] mt-0.5">{item.summary}</div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-[10px] text-[var(--sheikh-text-muted)] tabular-nums">
                      {item.latencyMs}ms
                    </span>
                    <button
                      type="button"
                      onClick={() => onReplayCommand(item.command)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] text-xs flex items-center gap-1"
                    >
                      <RotateCcw size={12} />
                      <span>Replay</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: OFFLINE INTELLIGENCE MODE */}
      {activeTab === 'offline' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Offline Cache &amp; Local Search</div>
              <button
                type="button"
                onClick={() => setOfflineSimMode((v) => !v)}
                className="px-3 py-1.5 rounded-lg border border-[var(--sheikh-border)] text-xs font-mono"
              >
                {offlineSimMode ? 'Exit Offline Test' : 'Test Offline Mode'}
              </button>
            </div>
            <p className="text-xs text-[var(--sheikh-text-muted)]">
              Locally cached in browser storage: <strong className="text-[var(--sheikh-text-strong)]">{tasks.length}</strong> tasks,{' '}
              <strong className="text-[var(--sheikh-text-strong)]">{memories.length}</strong> memories,{' '}
              <strong className="text-[var(--sheikh-text-strong)]">{knowledgeDocs.length}</strong> documents — searchable with zero network access.
            </p>
            <input
              value={offlineQuery}
              onChange={(e) => setOfflineQuery(e.target.value)}
              placeholder="Search local offline knowledge, tasks, and memories..."
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            />
            {offlineQuery.trim() && (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {localOfflineMatches.length === 0 ? (
                  <div className="text-xs text-[var(--sheikh-text-muted)]">No local cached matches.</div>
                ) : (
                  localOfflineMatches.map((m, idx) => (
                    <div key={idx} className="p-2.5 rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] text-xs">
                      <span className="font-mono text-[10px] uppercase text-[var(--sheikh-accent)] mr-2">{m.kind}</span>
                      <span className="font-semibold text-[var(--sheikh-text-strong)]">{m.title}</span>
                      <div className="text-[11px] text-[var(--sheikh-text-muted)] mt-0.5">{m.detail}</div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Offline Command Sync Queue</div>
            <p className="text-xs text-[var(--sheikh-text-muted)]">
              Queue directives while offline. When connectivity returns, dispatch them into SHEIKH AI in one click.
            </p>
            <div className="flex gap-2">
              <input
                value={offlinePrompt}
                onChange={(e) => setOfflinePrompt(e.target.value)}
                placeholder="Queue a directive for next online sync..."
                className="flex-1 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!offlinePrompt.trim()) return;
                  persistOfflineQueue([
                    { id: `oq_${Date.now()}`, prompt: offlinePrompt.trim(), createdAt: new Date().toISOString() },
                    ...offlineQueue,
                  ]);
                  setOfflinePrompt('');
                  onNotify('Queued Offline', 'Directive saved locally for reconnect sync.', 'info');
                }}
                className="px-3.5 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs"
              >
                Queue
              </button>
            </div>
            <div className="space-y-2">
              {offlineQueue.map((q) => (
                <div key={q.id} className="p-3 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--sheikh-text-strong)]">{q.prompt}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!effectiveOnline}
                      onClick={() => {
                        onReplayCommand(q.prompt);
                        persistOfflineQueue(offlineQueue.filter((x) => x.id !== q.id));
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-[11px] disabled:opacity-40"
                    >
                      Sync Now
                    </button>
                    <button
                      type="button"
                      onClick={() => persistOfflineQueue(offlineQueue.filter((x) => x.id !== q.id))}
                      className="p-1 text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

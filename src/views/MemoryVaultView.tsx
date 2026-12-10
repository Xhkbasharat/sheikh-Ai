import React, { useState } from 'react';
import {
  Database,
  Plus,
  Trash2,
  Search,
  Sparkles,
  Check,
  ShieldCheck,
  Lock,
  Pencil,
  Download,
  RefreshCw,
  LogIn,
  LogOut,
  AlertTriangle,
  Sliders,
  History,
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  ListTodo,
  EyeOff,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  ConversationSummaryItem,
  MemoryAuditLogItem,
  MemoryCategoryType,
  MemoryConsentStatus,
  MemorySettings,
  MemoryTaskItem,
  VaultMemoryItem,
} from '../types/database';
import { audioService } from '../services/audio';
import { PerfectRecallPanel } from '../components/PerfectRecallPanel';

type VaultTab =
  | 'all'
  | 'preferences'
  | 'projects'
  | 'short_term'
  | 'summaries'
  | 'tasks'
  | 'controls';

interface MemoryVaultViewProps {
  user: User | null;
  authLoading: boolean;
  authError: string | null;
  onSignIn: () => Promise<any>;
  onSignOut: () => Promise<void>;
  onNavigateWorkspace?: (workspace: string, prompt?: string) => void;
  memories: VaultMemoryItem[];
  summaries: ConversationSummaryItem[];
  memoryTasks: MemoryTaskItem[];
  auditLogs: MemoryAuditLogItem[];
  settings: MemorySettings | null;
  vaultLoading: boolean;
  vaultError: string | null;
  onRefreshVault: () => Promise<void>;
  onCreateMemory: (payload: {
    memoryType: MemoryCategoryType;
    category: string;
    title: string;
    content: string;
    isSensitive?: boolean;
    consentStatus?: MemoryConsentStatus;
    importance?: number;
  }) => Promise<{ deduplicated?: boolean }>;
  onUpdateMemory: (
    id: number,
    updates: Partial<{
      title: string;
      content: string;
      category: string;
      memoryType: MemoryCategoryType;
      consentStatus: MemoryConsentStatus;
      isSensitive: boolean;
      importance: number;
    }>
  ) => Promise<void>;
  onDeleteMemory: (id: number) => Promise<void>;
  onPurgeAll: () => Promise<void>;
  onUpdateSettings: (
    updates: Partial<
      Pick<MemorySettings, 'memoryEnabled' | 'autoExtractEnabled' | 'autoSummarizeEnabled' | 'retentionDays'>
    >
  ) => Promise<void>;
  onSemanticSearch: (query: string) => Promise<VaultMemoryItem[]>;
  onExportVault: () => Promise<void>;
  onCreateTask: (payload: {
    title: string;
    description?: string;
    status?: 'pending' | 'in_progress' | 'completed';
    priority?: 'critical' | 'high' | 'medium' | 'low';
    deadline?: string | null;
    followUpInstruction?: string | null;
    executionResult?: string | null;
  }) => Promise<void>;
  onUpdateTask: (
    id: number,
    updates: Partial<{
      title: string;
      description: string;
      status: 'pending' | 'in_progress' | 'completed';
      priority: 'critical' | 'high' | 'medium' | 'low';
      deadline: string | null;
      followUpInstruction: string | null;
      executionResult: string | null;
    }>
  ) => Promise<void>;
  onDeleteTask: (id: number) => Promise<void>;
}

const MEMORY_TYPE_LABELS: Record<MemoryCategoryType, string> = {
  short_term: 'Short-Term',
  long_term: 'Long-Term',
  semantic: 'Semantic',
  episodic: 'Episodic',
  task: 'Task',
};

const MEMORY_CATEGORIES = [
  'Preference',
  'Style',
  'Project',
  'Fact',
  'Directive',
  'Instruction',
  'Context',
  'Knowledge',
  'Personal',
  'Security',
];

export const MemoryVaultView: React.FC<MemoryVaultViewProps> = ({
  user,
  authLoading,
  authError,
  onSignIn,
  onSignOut,
  onNavigateWorkspace,
  memories,
  summaries,
  memoryTasks,
  auditLogs,
  settings,
  vaultLoading,
  vaultError,
  onRefreshVault,
  onCreateMemory,
  onUpdateMemory,
  onDeleteMemory,
  onPurgeAll,
  onUpdateSettings,
  onSemanticSearch,
  onExportVault,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
}) => {
  const [activeTab, setActiveTab] = useState<VaultTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [semanticResults, setSemanticResults] = useState<VaultMemoryItem[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Memory Create/Edit Modal
  const [isMemoryModalOpen, setIsMemoryModalOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<VaultMemoryItem | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formType, setFormType] = useState<MemoryCategoryType>('long_term');
  const [formCategory, setFormCategory] = useState('Preference');
  const [formImportance, setFormImportance] = useState(7);
  const [formSensitive, setFormSensitive] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Task Memory Modal
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskPriority, setTaskPriority] = useState<'critical' | 'high' | 'medium' | 'low'>('medium');
  const [taskDeadline, setTaskDeadline] = useState('');
  const [taskFollowUp, setTaskFollowUp] = useState('');
  const [taskSubmitting, setTaskSubmitting] = useState(false);

  // Purge Confirmation Modal
  const [isPurgeModalOpen, setIsPurgeModalOpen] = useState(false);
  const [purging, setPurging] = useState(false);

  const showToast = (type: 'success' | 'error', text: string) => {
    setActionFeedback({ type, text });
    setTimeout(() => setActionFeedback(null), 4500);
  };

  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-[55vh]">
        <div className="flex items-center gap-3 text-xs font-mono text-cyan-300">
          <RefreshCw size={16} className="animate-spin" />
          <span>Verifying Memory Vault session...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="space-y-6 pb-14">
        <PerfectRecallPanel onNavigateWorkspace={onNavigateWorkspace} />

        <div className="max-w-3xl mx-auto p-6 rounded-2xl titanium-panel border border-cyan-500/30 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-950/60 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shrink-0">
              <Lock size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">Encrypted Cloud Memory Vault Sync</h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Local Perfect Recall above is active now. Sign in with Google to also sync encrypted 5-layer cloud memories, episodic conversation summaries, and cross-device retention settings.
              </p>
              {authError && (
                <div className="mt-2 p-2 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                  <AlertTriangle size={13} className="shrink-0 text-rose-400" />
                  <span>{authError}</span>
                </div>
              )}
            </div>
          </div>

          <button
            onClick={() => {
              audioService.playClick();
              onSignIn();
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 text-slate-950 font-semibold text-xs transition-all whitespace-nowrap shrink-0"
          >
            <LogIn size={15} />
            <span>Sign in for Cloud Sync</span>
          </button>
        </div>
      </div>
    );
  }

  const pendingMemories = memories.filter((m) => m.consentStatus === 'pending');
  const approvedMemories = memories.filter((m) => m.consentStatus === 'approved');

  const getFilteredMemories = (): VaultMemoryItem[] => {
    const source = semanticResults !== null ? semanticResults : approvedMemories;

    return source.filter((m) => {
      if (activeTab === 'preferences') {
        return ['Preference', 'Style', 'Personal'].includes(m.category);
      }
      if (activeTab === 'projects') {
        return ['Project', 'Directive', 'Fact', 'Knowledge', 'Instruction', 'Security', 'Context'].includes(m.category) || m.memoryType === 'semantic';
      }
      if (activeTab === 'short_term') {
        return m.memoryType === 'short_term';
      }
      return true;
    });
  };

  const displayedMemories = getFilteredMemories();

  const openCreateModal = () => {
    audioService.playClick();
    setEditingMemory(null);
    setFormTitle('');
    setFormContent('');
    setFormType(activeTab === 'short_term' ? 'short_term' : 'long_term');
    setFormCategory(activeTab === 'preferences' ? 'Preference' : activeTab === 'projects' ? 'Project' : 'Preference');
    setFormImportance(7);
    setFormSensitive(false);
    setFormError(null);
    setIsMemoryModalOpen(true);
  };

  const openEditModal = (item: VaultMemoryItem) => {
    audioService.playClick();
    setEditingMemory(item);
    setFormTitle(item.title);
    setFormContent(item.content);
    setFormType(item.memoryType);
    setFormCategory(item.category);
    setFormImportance(item.importance);
    setFormSensitive(item.isSensitive || item.isEncrypted);
    setFormError(null);
    setIsMemoryModalOpen(true);
  };

  const handleSaveMemoryModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !formContent.trim()) return;
    setFormSubmitting(true);
    setFormError(null);
    try {
      if (editingMemory) {
        await onUpdateMemory(editingMemory.id, {
          title: formTitle.trim(),
          content: formContent.trim(),
          memoryType: formType,
          category: formCategory,
          importance: formImportance,
          isSensitive: formSensitive,
          consentStatus: 'approved',
        });
        showToast('success', 'Memory updated and re-indexed.');
      } else {
        const result = await onCreateMemory({
          title: formTitle.trim(),
          content: formContent.trim(),
          memoryType: formType,
          category: formCategory,
          importance: formImportance,
          isSensitive: formSensitive,
          consentStatus: 'approved',
        });
        showToast(
          'success',
          result.deduplicated
            ? 'Equivalent memory merged to prevent duplicates.'
            : 'Memory stored and indexed for semantic recall.'
        );
      }
      audioService.playSuccess();
      setIsMemoryModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save memory.');
      audioService.playAlert();
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleRunSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSemanticResults(null);
      return;
    }
    setIsSearching(true);
    try {
      const results = await onSemanticSearch(q);
      setSemanticResults(results);
      audioService.playClick();
    } catch (err: any) {
      showToast('error', err?.message || 'Semantic search failed.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setSemanticResults(null);
  };

  const handleCreateTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setTaskSubmitting(true);
    try {
      await onCreateTask({
        title: taskTitle.trim(),
        description: taskDescription.trim(),
        priority: taskPriority,
        status: 'pending',
        deadline: taskDeadline.trim() || null,
        followUpInstruction: taskFollowUp.trim() || null,
      });
      audioService.playSuccess();
      setTaskTitle('');
      setTaskDescription('');
      setTaskDeadline('');
      setTaskFollowUp('');
      setIsTaskModalOpen(false);
      showToast('success', 'Task memory recorded.');
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to store task memory.');
    } finally {
      setTaskSubmitting(false);
    }
  };

  const handleConfirmPurge = async () => {
    setPurging(true);
    try {
      await onPurgeAll();
      setSemanticResults(null);
      setIsPurgeModalOpen(false);
      audioService.playDeactivate();
      showToast('success', 'All personal memories, summaries, and task history purged.');
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to purge memory vault.');
    } finally {
      setPurging(false);
    }
  };

  const tabs: Array<{ id: VaultTab; label: string; count?: number }> = [
    { id: 'all', label: 'All Memories', count: approvedMemories.length },
    {
      id: 'preferences',
      label: 'Preferences & Styles',
      count: approvedMemories.filter((m) => ['Preference', 'Style', 'Personal'].includes(m.category)).length,
    },
    {
      id: 'projects',
      label: 'Projects & Notes',
      count: approvedMemories.filter(
        (m) =>
          ['Project', 'Directive', 'Fact', 'Knowledge', 'Instruction', 'Security', 'Context'].includes(m.category) ||
          m.memoryType === 'semantic'
      ).length,
    },
    {
      id: 'short_term',
      label: 'Short-Term',
      count: approvedMemories.filter((m) => m.memoryType === 'short_term').length,
    },
    { id: 'summaries', label: 'Summaries', count: summaries.length },
    { id: 'tasks', label: 'Task History', count: memoryTasks.length },
    { id: 'controls', label: 'Control Center' },
  ];

  const isMemoryEnabled = settings?.memoryEnabled ?? true;

  return (
    <div className="space-y-6 pb-14">
      <PerfectRecallPanel onNavigateWorkspace={onNavigateWorkspace} />

      {/* Top Executive Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-6 rounded-2xl titanium-panel">
        <div className="flex items-start gap-3.5">
          <span className="p-2.5 rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-300 shrink-0">
            <Database size={22} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-slate-100">Personal Memory Vault</h2>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                  isMemoryEnabled
                    ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                    : 'bg-amber-950/50 border-amber-500/40 text-amber-300'
                }`}
              >
                {isMemoryEnabled ? 'PERSONALIZATION ACTIVE' : 'MEMORY PAUSED'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Five-layer persistent memory with semantic recall, episodic summaries, task continuity, and user-first privacy controls.
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] font-mono text-slate-400">
              <span className="text-cyan-300">{user.email || user.displayName}</span>
              <span>·</span>
              <span>{approvedMemories.length} Active</span>
              <span>·</span>
              <span>{summaries.length} Summaries</span>
              <span>·</span>
              <span>{memoryTasks.length} Tasks</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              audioService.playClick();
              onRefreshVault();
            }}
            disabled={vaultLoading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-800 bg-slate-900/70 hover:border-slate-700 text-xs font-mono text-slate-300 transition-colors"
            title="Refresh Memory Vault"
          >
            <RefreshCw size={13} className={vaultLoading ? 'animate-spin text-cyan-400' : ''} />
            <span>Sync</span>
          </button>

          <button
            onClick={() => {
              audioService.playClick();
              onExportVault();
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-800 bg-slate-900/70 hover:border-cyan-500/40 text-xs font-mono text-slate-300 hover:text-cyan-300 transition-colors"
          >
            <Download size={13} />
            <span>Export</span>
          </button>

          <button
            onClick={openCreateModal}
            disabled={!isMemoryEnabled}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs transition-all shadow-md"
          >
            <Plus size={15} />
            <span>Store Memory</span>
          </button>

          <button
            onClick={() => {
              audioService.playClick();
              onSignOut();
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-800 bg-slate-900/60 hover:border-rose-500/40 hover:text-rose-300 text-xs font-mono text-slate-400 transition-colors"
            title="Sign out"
          >
            <LogOut size={13} />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>

      {/* Feedback / Error Banners */}
      {(actionFeedback || vaultError) && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            vaultError || actionFeedback?.type === 'error'
              ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
              : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {vaultError || actionFeedback?.type === 'error' ? (
              <AlertTriangle size={15} className="text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
            )}
            <span>{vaultError || actionFeedback?.text}</span>
          </div>
          {actionFeedback && (
            <button onClick={() => setActionFeedback(null)} className="text-slate-400 hover:text-white">
              <X size={14} />
            </button>
          )}
        </div>
      )}

      {/* Pending Consent Approval Queue */}
      {pendingMemories.length > 0 && (
        <div className="p-5 rounded-2xl bg-cyan-950/20 border border-cyan-500/40 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-cyan-300">
              <Sparkles size={16} />
              <h3 className="text-sm font-semibold">
                Pending Memory Consent ({pendingMemories.length})
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              Review before adding to long-term recall
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingMemories.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-[#070A12] border border-cyan-500/30 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-100">{item.title}</div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-cyan-300 border border-cyan-500/20">
                        {MEMORY_TYPE_LABELS[item.memoryType]} · {item.category}
                      </span>
                      {item.isSensitive && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                          <Lock size={9} />
                          Sensitive (Encrypted)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">{item.content}</p>
                {Boolean(item.metadataJson?.extractionReason) && (
                  <p className="text-[10px] font-mono text-slate-400">
                    Reason: {String(item.metadataJson.extractionReason)}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    onClick={() => onDeleteMemory(item.id)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-rose-500/40 text-[11px] font-mono text-slate-300 hover:text-rose-300 flex items-center gap-1"
                  >
                    <XCircle size={12} />
                    <span>Reject</span>
                  </button>
                  <button
                    onClick={() => openEditModal(item)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-cyan-500/40 text-[11px] font-mono text-slate-300 hover:text-cyan-300 flex items-center gap-1"
                  >
                    <Pencil size={12} />
                    <span>Edit</span>
                  </button>
                  <button
                    onClick={async () => {
                      await onUpdateMemory(item.id, { consentStatus: 'approved' });
                      audioService.playSuccess();
                      showToast('success', `Approved "${item.title}" for personalized recall.`);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-semibold flex items-center gap-1"
                  >
                    <Check size={12} />
                    <span>Approve</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              audioService.playClick();
              setActiveTab(t.id);
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-mono transition-all shrink-0 flex items-center gap-2 border ${
              activeTab === t.id
                ? 'bg-cyan-950/70 text-cyan-300 border-cyan-500/40 font-semibold'
                : 'bg-slate-900/50 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
            }`}
          >
            <span>{t.label}</span>
            {typeof t.count === 'number' && (
              <span className="px-1.5 py-0.2 rounded bg-black/40 text-[10px] tabular-nums">
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Semantic Search Bar for Memory Tabs */}
      {(activeTab === 'all' || activeTab === 'preferences' || activeTab === 'projects' || activeTab === 'short_term') && (
        <form
          onSubmit={handleRunSemanticSearch}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 p-3 rounded-xl bg-slate-900/60 border border-slate-800"
        >
          <div className="relative flex-1">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value.trim() && semanticResults !== null) {
                  setSemanticResults(null);
                }
              }}
              placeholder="Semantic search by meaning (e.g. 'coding style rules' or 'current architecture project')..."
              className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-lg px-3 py-2 pl-9 text-xs text-slate-200 outline-hidden"
            />
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={isSearching || !searchQuery.trim()}
              className="px-4 py-2 rounded-lg bg-cyan-950/80 border border-cyan-500/40 hover:bg-cyan-500 hover:text-slate-950 disabled:opacity-40 text-xs font-mono text-cyan-300 transition-colors flex items-center gap-1.5"
            >
              <Sparkles size={13} />
              <span>{isSearching ? 'Searching...' : 'Semantic Search'}</span>
            </button>

            {semanticResults !== null && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="px-3 py-2 rounded-lg border border-slate-800 text-xs font-mono text-slate-300 hover:text-white"
              >
                Clear ({semanticResults.length})
              </button>
            )}
          </div>
        </form>
      )}

      {/* Memory Cards Grid */}
      {(activeTab === 'all' || activeTab === 'preferences' || activeTab === 'projects' || activeTab === 'short_term') && (
        <>
          {displayedMemories.length === 0 ? (
            <div className="p-10 rounded-2xl titanium-panel text-center space-y-3">
              <Database size={28} className="mx-auto text-slate-500" />
              <div className="text-sm font-medium text-slate-300">
                {semanticResults !== null
                  ? 'No memories semantically matched your query.'
                  : 'No memories stored in this category yet.'}
              </div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Store preferences, project context, or active directives manually — or chat with SHEIKH AI and approve extracted suggestions.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {displayedMemories.map((item) => (
                <div
                  key={item.id}
                  className="p-5 rounded-2xl titanium-panel hover:border-cyan-500/35 transition-all space-y-3 group"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-100 group-hover:text-cyan-300 transition-colors truncate">
                        {item.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-cyan-300 border border-cyan-500/20">
                          {MEMORY_TYPE_LABELS[item.memoryType]}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700">
                          {item.category}
                        </span>
                        {item.isEncrypted && (
                          <span
                            className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950/50 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1"
                            title="Encrypted at rest"
                          >
                            <Lock size={9} />
                            Encrypted
                          </span>
                        )}
                        {typeof item.similarity === 'number' && (
                          <span className="text-[10px] font-mono text-cyan-300">
                            {(item.similarity * 100).toFixed(0)}% Match
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => openEditModal(item)}
                        className="text-slate-400 hover:text-cyan-300 p-1.5 rounded-lg hover:bg-slate-800/70 transition-colors"
                        title="Edit memory"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={async () => {
                          audioService.playClick();
                          await onDeleteMemory(item.id);
                          if (semanticResults) {
                            setSemanticResults((prev) => (prev ? prev.filter((r) => r.id !== item.id) : null));
                          }
                          showToast('success', 'Memory deleted and removed from recall index.');
                        }}
                        className="text-slate-400 hover:text-rose-400 p-1.5 rounded-lg hover:bg-slate-800/70 transition-colors"
                        title="Delete memory"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed bg-[#07090F] p-3.5 rounded-xl border border-slate-800/80 whitespace-pre-wrap">
                    {item.content}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400 pt-0.5">
                    <span>Importance {item.importance}/10 · {item.hasEmbedding ? 'Vector Indexed' : 'Lexical'}</span>
                    <span>
                      Updated: {new Date(item.updatedAt).toLocaleDateString()}
                      {item.expiresAt ? ` · Expires ${new Date(item.expiresAt).toLocaleDateString()}` : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Episodic Summaries Tab */}
      {activeTab === 'summaries' && (
        <div className="space-y-4">
          {summaries.length === 0 ? (
            <div className="p-10 rounded-2xl titanium-panel text-center space-y-2">
              <FileText size={28} className="mx-auto text-slate-500" />
              <div className="text-sm font-medium text-slate-300">No conversation summaries recorded yet</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Use "Summarize to Vault" inside any AI Chat session to store episodic summaries, decisions, and outcomes.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {summaries.map((s) => (
                <div key={s.id} className="p-5 rounded-2xl titanium-panel space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">{s.title}</h3>
                      <span className="text-[10px] font-mono text-slate-400">
                        {new Date(s.updatedAt).toLocaleString()}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950/60 text-cyan-300 border border-cyan-500/30">
                      Episodic
                    </span>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed bg-[#07090F] p-3.5 rounded-xl border border-slate-800/80">
                    {s.summary}
                  </p>

                  {s.decisions.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-300">Key Decisions</div>
                      <ul className="space-y-1 text-xs text-slate-300">
                        {s.decisions.map((d, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="text-cyan-400">•</span>
                            <span>{d}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {s.outcomes.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-300">Outcomes</div>
                      <ul className="space-y-1 text-xs text-slate-300">
                        {s.outcomes.map((o, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="text-emerald-400">✓</span>
                            <span>{o}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Task Memory History Tab */}
      {activeTab === 'tasks' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">
              Persistent task directives, deadlines, follow-up instructions, and past execution outcomes recalled across sessions.
            </p>
            <button
              onClick={() => {
                audioService.playClick();
                setIsTaskModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-950/70 border border-cyan-500/40 hover:bg-cyan-500 hover:text-slate-950 text-xs font-mono text-cyan-300 transition-colors"
            >
              <Plus size={13} />
              <span>Add Task Memory</span>
            </button>
          </div>

          {memoryTasks.length === 0 ? (
            <div className="p-10 rounded-2xl titanium-panel text-center space-y-2">
              <ListTodo size={28} className="mx-auto text-slate-500" />
              <div className="text-sm font-medium text-slate-300">No task memory entries yet</div>
              <p className="text-xs text-slate-400">
                Add pending follow-ups, deadlines, or execution results so SHEIKH AI tracks continuity.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {memoryTasks.map((t) => (
                <div key={t.id} className="p-4 rounded-2xl titanium-panel flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-100">{t.title}</span>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded border capitalize ${
                          t.status === 'completed'
                            ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                            : t.status === 'in_progress'
                            ? 'bg-cyan-950/50 border-cyan-500/40 text-cyan-300'
                            : 'bg-amber-950/50 border-amber-500/40 text-amber-300'
                        }`}
                      >
                        {t.status.replace('_', ' ')}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800 uppercase">
                        {t.priority}
                      </span>
                      {t.deadline && (
                        <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                          <Clock size={10} />
                          {t.deadline}
                        </span>
                      )}
                    </div>
                    {t.description && <p className="text-xs text-slate-300">{t.description}</p>}
                    {t.followUpInstruction && (
                      <p className="text-[11px] font-mono text-cyan-300">
                        Follow-up: {t.followUpInstruction}
                      </p>
                    )}
                    {t.executionResult && (
                      <p className="text-[11px] font-mono text-emerald-300">
                        Result: {t.executionResult}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={t.status}
                      onChange={(e) => onUpdateTask(t.id, { status: e.target.value as MemoryTaskItem['status'] })}
                      className="bg-[#07090F] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-200 outline-hidden"
                    >
                      <option value="pending">Pending</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                    </select>
                    <button
                      onClick={() => onDeleteTask(t.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800/70"
                      title="Delete task memory"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Memory Control Center & Privacy Tab */}
      {activeTab === 'controls' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 rounded-2xl titanium-panel space-y-5">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <Sliders size={16} className="text-cyan-400" />
              <h3 className="text-sm font-semibold text-slate-100">Memory Control Center</h3>
            </div>

            <div className="space-y-4">
              {/* Toggle: Memory Enabled */}
              <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#07090F] border border-slate-800">
                <div>
                  <div className="text-xs font-semibold text-slate-100">Enable Personal Memory</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Allow SHEIKH AI to personalize responses using your approved memories.
                  </div>
                </div>
                <button
                  onClick={() => onUpdateSettings({ memoryEnabled: !isMemoryEnabled })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition-colors ${
                    isMemoryEnabled
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {isMemoryEnabled ? 'ENABLED' : 'DISABLED'}
                </button>
              </div>

              {/* Toggle: Auto-Extract */}
              <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#07090F] border border-slate-800">
                <div>
                  <div className="text-xs font-semibold text-slate-100">Consent-First Memory Extraction</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Identify helpful preferences & project facts as pending suggestions for your approval.
                  </div>
                </div>
                <button
                  onClick={() =>
                    onUpdateSettings({ autoExtractEnabled: !(settings?.autoExtractEnabled ?? true) })
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition-colors ${
                    (settings?.autoExtractEnabled ?? true)
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {(settings?.autoExtractEnabled ?? true) ? 'ACTIVE' : 'OFF'}
                </button>
              </div>

              {/* Toggle: Auto-Summarize */}
              <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#07090F] border border-slate-800">
                <div>
                  <div className="text-xs font-semibold text-slate-100">Episodic Summarization</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Enable structured summaries of important decisions and outcomes.
                  </div>
                </div>
                <button
                  onClick={() =>
                    onUpdateSettings({ autoSummarizeEnabled: !(settings?.autoSummarizeEnabled ?? true) })
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition-colors ${
                    (settings?.autoSummarizeEnabled ?? true)
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {(settings?.autoSummarizeEnabled ?? true) ? 'ACTIVE' : 'OFF'}
                </button>
              </div>

              {/* Retention Policy */}
              <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#07090F] border border-slate-800">
                <div>
                  <div className="text-xs font-semibold text-slate-100">Retention Window</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Automatically expire older memories beyond your selected retention horizon.
                  </div>
                </div>
                <select
                  value={settings?.retentionDays ?? 0}
                  onChange={(e) => onUpdateSettings({ retentionDays: Number(e.target.value) })}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-cyan-300 outline-hidden"
                >
                  <option value={0}>Keep Forever</option>
                  <option value={7}>7 Days</option>
                  <option value={30}>30 Days</option>
                  <option value={90}>90 Days</option>
                  <option value={365}>365 Days</option>
                </select>
              </div>

              {/* Security Guardrails Notice */}
              <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/30 flex items-start gap-2.5 text-xs text-emerald-200">
                <ShieldCheck size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Credential & Secret Protection Active</div>
                  <div className="text-[11px] text-emerald-200/80 mt-0.5">
                    Passwords, API keys, private keys, and tokens are automatically blocked from memory storage. Personal memories are encrypted at rest and strictly isolated to your account.
                  </div>
                </div>
              </div>

              {/* Danger Zone: Export & Purge */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                <button
                  onClick={onExportVault}
                  className="px-4 py-2 rounded-xl border border-cyan-500/40 bg-cyan-950/40 hover:bg-cyan-950/70 text-xs font-mono text-cyan-300 flex items-center gap-1.5"
                >
                  <Download size={14} />
                  <span>Export Personal Memory (JSON)</span>
                </button>

                <button
                  onClick={() => setIsPurgeModalOpen(true)}
                  className="px-4 py-2 rounded-xl border border-rose-500/50 bg-rose-950/40 hover:bg-rose-500/20 text-xs font-mono text-rose-300 flex items-center gap-1.5"
                >
                  <Trash2 size={14} />
                  <span>Purge All Memory</span>
                </button>
              </div>
            </div>
          </div>

          {/* Audit Log Panel */}
          <div className="p-6 rounded-2xl titanium-panel space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <History size={16} className="text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-100">Privacy & Access Audit Log</h3>
              </div>
              <span className="text-[10px] font-mono text-slate-400">Recent {auditLogs.length} events</span>
            </div>

            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {auditLogs.length === 0 ? (
                <div className="text-xs text-slate-500 py-8 text-center">No audit events recorded yet.</div>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl bg-[#07090F] border border-slate-800/80 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-cyan-300 border border-cyan-500/20">
                          {log.action}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">{log.targetType}</span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-1 break-words">{log.details}</p>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">
                      {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Memory Modal */}
      {isMemoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="titanium-panel p-6 rounded-2xl max-w-lg w-full border border-cyan-500/30 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                {editingMemory ? <Pencil size={15} className="text-cyan-400" /> : <Plus size={16} className="text-cyan-400" />}
                <span>{editingMemory ? 'Edit Memory Record' : 'Store Personalized Memory'}</span>
              </h3>
              <button onClick={() => setIsMemoryModalOpen(false)} className="text-slate-400 hover:text-slate-200">
                ✕
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
                <AlertTriangle size={14} className="text-rose-400 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveMemoryModal} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. TypeScript Architecture Preference"
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Memory Layer</label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as MemoryCategoryType)}
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 focus:border-cyan-400 outline-hidden"
                  >
                    <option value="long_term">Long-Term Memory</option>
                    <option value="short_term">Short-Term (24h TTL)</option>
                    <option value="semantic">Semantic Memory</option>
                    <option value="episodic">Episodic Memory</option>
                    <option value="task">Task Memory</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 focus:border-cyan-400 outline-hidden"
                  >
                    {MEMORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Content / Instruction</label>
                <textarea
                  rows={4}
                  required
                  value={formContent}
                  onChange={(e) => setFormContent(e.target.value)}
                  placeholder="Describe preferences, ongoing project context, or rules. Never enter passwords or API keys..."
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formSensitive}
                    onChange={(e) => setFormSensitive(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  <EyeOff size={13} className="text-cyan-400" />
                  <span>Sensitive (Encrypt at rest)</span>
                </label>

                <div className="flex items-center gap-2 text-slate-300">
                  <span>Importance:</span>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={formImportance}
                    onChange={(e) => setFormImportance(Number(e.target.value))}
                    className="accent-cyan-400 w-24"
                  />
                  <span className="font-mono text-cyan-300 w-6 text-right">{formImportance}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsMemoryModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-slate-400 hover:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold"
                >
                  {formSubmitting ? 'Saving...' : editingMemory ? 'Save Changes' : 'Store Memory'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Task Memory Modal */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="titanium-panel p-6 rounded-2xl max-w-lg w-full border border-cyan-500/30 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-slate-100">Record Task Memory</h3>
              <button onClick={() => setIsTaskModalOpen(false)} className="text-slate-400 hover:text-slate-200">
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateTaskSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Task Title</label>
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="e.g. Finalize Q4 API Rate Limiter Audit"
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Priority</label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as any)}
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100"
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Deadline (optional)</label>
                  <input
                    type="text"
                    value={taskDeadline}
                    onChange={(e) => setTaskDeadline(e.target.value)}
                    placeholder="e.g. Friday 17:00"
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Details</label>
                <textarea
                  rows={2}
                  value={taskDescription}
                  onChange={(e) => setTaskDescription(e.target.value)}
                  placeholder="Context or acceptance criteria..."
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Follow-Up Instruction (optional)</label>
                <input
                  type="text"
                  value={taskFollowUp}
                  onChange={(e) => setTaskFollowUp(e.target.value)}
                  placeholder="e.g. Remind me to check latency metrics next session"
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsTaskModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-slate-400 hover:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={taskSubmitting}
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold"
                >
                  {taskSubmitting ? 'Saving...' : 'Save Task Memory'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Purge Confirmation Modal */}
      {isPurgeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="titanium-panel p-6 rounded-2xl max-w-md w-full border border-rose-500/40 space-y-4">
            <div className="flex items-center gap-2.5 text-rose-300">
              <AlertTriangle size={20} />
              <h3 className="text-sm font-bold">Purge All Personal Memory?</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              This will permanently delete all stored preferences, semantic vectors, episodic conversation summaries, and task history for your account. This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setIsPurgeModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmPurge}
                disabled={purging}
                className="px-4 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 font-semibold text-xs"
              >
                {purging ? 'Purging...' : 'Confirm Purge All'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

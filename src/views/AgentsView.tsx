import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bot,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Compass,
  Cpu,
  Database,
  FileText,
  Globe,
  Layers,
  Lock,
  Mail,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  Wrench,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  AIOrbState,
  ApprovalRequestItem,
  KnowledgeDoc,
  NavigationTab,
  OrchestratorExecutionMode,
  OrchestratorTask,
  OrchestratorTaskDetail,
  OrchestratorTaskStatus,
  OrchestratorWorkspacePayload,
  RegisteredToolMeta,
  SpecialistAgentSummary,
  CustomAgentRecord,
} from '../types/database';
import { orchestratorApi } from '../services/orchestratorApi';
import { getCachedCustomAgents, masterControlApi } from '../services/masterControlApi';
import { audioService } from '../services/audio';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { useAuth } from '../contexts/AuthContext';

interface AgentsViewProps {
  user: User | null;
  authLoading: boolean;
  onSignIn: () => Promise<User | null | void>;
  getIdToken: () => Promise<string | null>;
  knowledgeDocs: KnowledgeDoc[];
  workspaceAccessToken?: string | null;
  workspaceConnectedEmail?: string | null;
  onConnectWorkspace?: () => Promise<any>;
  onNavigateTab?: (tab: NavigationTab) => void;
  onOrbStateChange?: (state: AIOrbState) => void;
  onNotify?: (title: string, message: string, type: 'info' | 'alert' | 'success' | 'task') => void;
  initialObjective?: string | null;
  initialSubMode?: string | null;
}

type AgentsSubTab = 'planner' | 'execution' | 'agents' | 'tools';

interface EditableStepDraft {
  id?: number;
  title: string;
  description: string;
  agentSlug: string;
  toolName: string;
  toolArgsText: string;
  requiresApproval: boolean;
  skipped: boolean;
}

const MODE_OPTIONS: Array<{
  id: OrchestratorExecutionMode;
  label: string;
  summary: string;
}> = [
  {
    id: 'observe',
    label: 'Observe Mode',
    summary: 'Read-only analysis. Blocks state-changing actions and records recommendations only.',
  },
  {
    id: 'approval',
    label: 'Approval Mode',
    summary: 'Executes read-only checks and pauses for explicit confirmation before writes or external actions.',
  },
  {
    id: 'autonomous',
    label: 'Controlled Autonomy',
    summary: 'Executes authorized low-risk tasks automatically; still requires confirmation for consequential actions.',
  },
];

const MISSION_PRESETS: Array<{ label: string; mode: OrchestratorExecutionMode; prompt: string }> = [
  {
    label: 'Market & Vault Briefing',
    mode: 'approval',
    prompt: 'Research recent enterprise AI agent orchestration trends, check my Memory Vault preferences, and create a follow-up briefing task.',
  },
  {
    label: 'Dataset Metrics Analysis',
    mode: 'autonomous',
    prompt:
      'Analyze this quarterly dataset and compute exact metrics: [{"quarter":"Q1","revenue":142000,"cost":84000},{"quarter":"Q2","revenue":178500,"cost":91000},{"quarter":"Q3","revenue":215000,"cost":99500}]',
  },
  {
    label: 'Code Architecture Review',
    mode: 'autonomous',
    prompt: 'Design an idempotent PostgreSQL task queue worker in TypeScript with retry backoff and verify safety checks.',
  },
  {
    label: 'Email Dispatch (Approval Gate)',
    mode: 'approval',
    prompt: 'Draft a concise executive status email to the leadership team and prepare to send email.',
  },
];

function getAgentIcon(slug: string, size = 18) {
  switch (slug) {
    case 'executive':
      return <Cpu size={size} className="text-cyan-400" />;
    case 'research':
      return <Compass size={size} className="text-sky-400" />;
    case 'google_search':
      return <Globe size={size} className="text-blue-400" />;
    case 'youtube_research':
      return <Sparkles size={size} className="text-rose-400" />;
    case 'social_media':
      return <Globe size={size} className="text-pink-400" />;
    case 'browser':
    case 'computer_control':
      return <Globe size={size} className="text-indigo-400" />;
    case 'coding':
      return <Code2 size={size} className="text-emerald-400" />;
    case 'document':
      return <FileText size={size} className="text-sky-300" />;
    case 'personal_assistant':
      return <CalendarClock size={size} className="text-amber-400" />;
    case 'communication':
      return <Mail size={size} className="text-cyan-300" />;
    case 'data_analyst':
      return <TrendingUp size={size} className="text-teal-400" />;
    case 'creative':
      return <Sparkles size={size} className="text-purple-400" />;
    case 'knowledge':
      return <Database size={size} className="text-blue-400" />;
    case 'automation':
      return <Zap size={size} className="text-amber-300" />;
    case 'finance':
      return <TrendingUp size={size} className="text-emerald-400" />;
    case 'security':
      return <ShieldCheck size={size} className="text-rose-400" />;
    case 'project_manager':
      return <Layers size={size} className="text-sky-300" />;
    case 'translation':
      return <Globe size={size} className="text-indigo-300" />;
    case 'quality_assurance':
      return <CheckCircle2 size={size} className="text-emerald-300" />;
    default:
      return <Bot size={size} className="text-slate-300" />;
  }
}

function getStatusTextClass(status: string): string {
  switch (status) {
    case 'completed':
    case 'verified':
    case 'success':
    case 'approved':
      return 'text-emerald-400';
    case 'running':
      return 'text-cyan-400';
    case 'awaiting_approval':
    case 'paused':
    case 'pending':
      return 'text-amber-400';
    case 'failed':
    case 'rejected':
    case 'timeout':
    case 'blocked_permission':
      return 'text-rose-400';
    case 'cancelled':
    case 'skipped':
    default:
      return 'text-slate-400';
  }
}

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const AgentsView: React.FC<AgentsViewProps> = ({
  user,
  authLoading,
  onSignIn,
  getIdToken,
  knowledgeDocs,
  workspaceAccessToken,
  workspaceConnectedEmail,
  onConnectWorkspace,
  onNavigateTab,
  onOrbStateChange,
  onNotify,
  initialObjective,
  initialSubMode,
}) => {
  const { oauthFlows } = useAuth();
  const connectedGoogleFlowCount = Object.values(oauthFlows || {}).filter(
    (f) => f && f.flowId !== 'google_basic' && f.status === 'CONNECTED'
  ).length;
  const hasGoogleServiceConnected = Boolean(workspaceAccessToken || connectedGoogleFlowCount > 0);
  const [activeTab, setActiveTab] = useState<AgentsSubTab>(
    initialSubMode === 'execution' || initialSubMode === 'approvals' ? 'execution' : 'planner'
  );
  const [catalogAgents, setCatalogAgents] = useState<SpecialistAgentSummary[]>([]);
  const [catalogTools, setCatalogTools] = useState<RegisteredToolMeta[]>([]);
  const [workspace, setWorkspace] = useState<OrchestratorWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Planner state
  const [objective, setObjective] = useState(initialObjective || '');
  const [executionMode, setExecutionMode] = useState<OrchestratorExecutionMode>('approval');
  const [isPlanning, setIsPlanning] = useState(false);

  useEffect(() => {
    if (initialObjective && initialObjective.trim()) {
      setObjective(initialObjective);
    }
    if (initialSubMode === 'execution' || initialSubMode === 'approvals') {
      setActiveTab('execution');
    } else if (initialObjective) {
      setActiveTab('planner');
    }
  }, [initialObjective, initialSubMode]);
  const [plannedDetail, setPlannedDetail] = useState<OrchestratorTaskDetail | null>(null);
  const [editableTitle, setEditableTitle] = useState('');
  const [editableMode, setEditableMode] = useState<OrchestratorExecutionMode>('approval');
  const [editableSteps, setEditableSteps] = useState<EditableStepDraft[]>([]);
  const [isSavingPlan, setIsSavingPlan] = useState(false);

  // Execution Center state
  const [statusFilter, setStatusFilter] = useState<'all' | OrchestratorTaskStatus>('all');
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<OrchestratorTaskDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [approvalNotes, setApprovalNotes] = useState<Record<number, string>>({});
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [expandedStepIds, setExpandedStepIds] = useState<Record<number, boolean>>({});

  // Agent configuration tab state
  const [selectedAgentSlug, setSelectedAgentSlug] = useState<string>('executive');
  const [agentDraft, setAgentDraft] = useState<{
    enabled: boolean;
    permissionMode: OrchestratorExecutionMode;
    maxSteps: number;
    timeoutMs: number;
    allowedTools: string[];
    customInstructions: string;
  } | null>(null);
  const [savingAgent, setSavingAgent] = useState(false);
  const [customAgents, setCustomAgents] = useState<CustomAgentRecord[]>(() => getCachedCustomAgents());
  const [showCreateCustom, setShowCreateCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customRole, setCustomRole] = useState('');
  const [customInstructions, setCustomInstructions] = useState('');
  const [customMode, setCustomMode] = useState<OrchestratorExecutionMode>('approval');
  const [creatingCustom, setCreatingCustom] = useState(false);

  // Load public catalog even before sign-in
  useEffect(() => {
    orchestratorApi
      .getCatalog()
      .then((cat) => {
        setCatalogAgents(cat.agents || []);
        setCatalogTools(cat.tools || []);
      })
      .catch(() => {});

    masterControlApi
      .getState()
      .then((b) => setCustomAgents(b.customAgents || []))
      .catch(() => {});

    const onUpdated = () => {
      setCustomAgents(getCachedCustomAgents());
    };
    window.addEventListener('sheikh-master-control-updated', onUpdated);
    return () => window.removeEventListener('sheikh-master-control-updated', onUpdated);
  }, []);

  const hydrateEditablePlan = useCallback((detail: OrchestratorTaskDetail | null) => {
    setPlannedDetail(detail);
    if (!detail) {
      setEditableSteps([]);
      return;
    }
    setEditableTitle(detail.task.title);
    setEditableMode(detail.task.executionMode);
    setEditableSteps(
      detail.steps.map((s) => ({
        id: s.id,
        title: s.title,
        description: s.description,
        agentSlug: s.agentSlug,
        toolName: s.toolName,
        toolArgsText: JSON.stringify(s.toolArgs || {}, null, 2),
        requiresApproval: s.requiresApproval,
        skipped: s.status === 'skipped',
      }))
    );
  }, []);

  const refreshWorkspace = useCallback(async () => {
    const token = await getIdToken();
    if (!token) {
      setWorkspace(null);
      return;
    }
    try {
      const ws = await orchestratorApi.getWorkspace(token);
      setWorkspace(ws);
      if (ws.agents.length > 0) setCatalogAgents(ws.agents);
      if (ws.tools.length > 0) setCatalogTools(ws.tools);
      setSelectedTaskId((prev) => {
        if (prev && ws.tasks.some((t) => t.id === prev)) return prev;
        return ws.tasks[0]?.id ?? null;
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load multi-agent workspace.');
    }
  }, [getIdToken]);

  const refreshSelectedTask = useCallback(
    async (taskId: number | null) => {
      if (!taskId) {
        setSelectedDetail(null);
        return;
      }
      const token = await getIdToken();
      if (!token) return;
      try {
        const detail = await orchestratorApi.getTaskDetail(token, taskId);
        setSelectedDetail(detail);
        if (detail.task.status === 'planned' && plannedDetail?.task.id === detail.task.id) {
          hydrateEditablePlan(detail);
        }
      } catch {
        // Task may have been deleted
      }
    },
    [getIdToken, hydrateEditablePlan, plannedDetail?.task.id]
  );

  useEffect(() => {
    if (user) {
      setLoading(true);
      refreshWorkspace().finally(() => setLoading(false));
    } else {
      setWorkspace(null);
      setSelectedDetail(null);
      setPlannedDetail(null);
    }
  }, [user?.uid, refreshWorkspace]);

  useEffect(() => {
    if (user && selectedTaskId) {
      setDetailLoading(true);
      refreshSelectedTask(selectedTaskId).finally(() => setDetailLoading(false));
    } else {
      setSelectedDetail(null);
    }
  }, [user?.uid, selectedTaskId]);

  // Real-time polling when any task is actively running
  const hasRunningTasks = useMemo(() => {
    const listHasRunning = workspace?.tasks.some((t) => t.status === 'running');
    const detailRunning = selectedDetail?.task.status === 'running';
    return Boolean(listHasRunning || detailRunning);
  }, [workspace?.tasks, selectedDetail?.task.status]);

  useEffect(() => {
    if (onOrbStateChange) {
      onOrbStateChange(hasRunningTasks ? 'executing' : 'idle');
    }
  }, [hasRunningTasks, onOrbStateChange]);

  useEffect(() => {
    if (!user || !hasRunningTasks) return;
    const timer = setInterval(() => {
      refreshWorkspace();
      if (selectedTaskId) {
        refreshSelectedTask(selectedTaskId);
      }
    }, 1800);
    return () => clearInterval(timer);
  }, [user, hasRunningTasks, selectedTaskId, refreshWorkspace, refreshSelectedTask]);

  // Keep selected agent config draft synchronized
  const displayAgents = workspace?.agents || catalogAgents;
  const displayTools = workspace?.tools || catalogTools;

  useEffect(() => {
    const found = displayAgents.find((a) => a.slug === selectedAgentSlug) || displayAgents[0];
    if (!found) return;
    if (found.config) {
      setAgentDraft({
        enabled: found.config.enabled,
        permissionMode: found.config.permissionMode,
        maxSteps: found.config.maxSteps,
        timeoutMs: found.config.timeoutMs,
        allowedTools: found.config.allowedTools,
        customInstructions: found.config.customInstructions || '',
      });
    } else {
      setAgentDraft({
        enabled: true,
        permissionMode: found.defaultPermissionMode,
        maxSteps: 6,
        timeoutMs: 30000,
        allowedTools: found.defaultTools,
        customInstructions: '',
      });
    }
  }, [selectedAgentSlug, displayAgents]);

  const counts = useMemo(() => {
    const tasks = workspace?.tasks || [];
    return {
      running: tasks.filter((t) => t.status === 'running').length,
      paused: tasks.filter((t) => t.status === 'paused').length,
      planned: tasks.filter((t) => t.status === 'planned').length,
      awaitingApproval: tasks.filter((t) => t.status === 'awaiting_approval').length,
      completed: tasks.filter((t) => t.status === 'completed').length,
      failed: tasks.filter((t) => t.status === 'failed').length,
      pendingApprovals: workspace?.pendingApprovals.length || 0,
    };
  }, [workspace]);

  const unfinishedTasks = useMemo(() => {
    return (workspace?.tasks || []).filter((t) =>
      t.status === 'paused' || t.status === 'planned' || t.status === 'running'
    );
  }, [workspace?.tasks]);

  const filteredTasks = useMemo(() => {
    const tasks = workspace?.tasks || [];
    if (statusFilter === 'all') return tasks;
    return tasks.filter((t) => t.status === statusFilter);
  }, [workspace?.tasks, statusFilter]);

  const seenApprovalIdsRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    const pending = workspace?.pendingApprovals || [];
    for (const a of pending) {
      if (!seenApprovalIdsRef.current.has(a.id)) {
        seenApprovalIdsRef.current.add(a.id);
        onNotify?.('Approval Required', `${a.summary} (${a.agentSlug})`, 'alert');
      }
    }
  }, [workspace?.pendingApprovals, onNotify]);

  const liveAgentStatuses = useMemo(() => {
    const map: Record<string, 'executing' | 'awaiting_approval' | 'standby' | 'disabled'> = {};
    const runningTasks = (workspace?.tasks || []).filter((t) => t.status === 'running');
    const awaitingApprovals = workspace?.pendingApprovals || [];

    for (const agent of displayAgents) {
      if (agent.config && !agent.config.enabled) {
        map[agent.slug] = 'disabled';
        continue;
      }
      if (awaitingApprovals.some((a) => a.agentSlug === agent.slug)) {
        map[agent.slug] = 'awaiting_approval';
        continue;
      }
      if (runningTasks.some((t) => t.assignedAgentSlugs.includes(agent.slug))) {
        map[agent.slug] = 'executing';
        continue;
      }
      map[agent.slug] = 'standby';
    }
    return map;
  }, [displayAgents, workspace?.tasks, workspace?.pendingApprovals]);

  // Handlers
  const handleCreatePlan = async (autoStart: boolean) => {
    const trimmed = objective.trim();
    if (!trimmed || isPlanning) return;
    const token = await getIdToken();
    if (!token) return;

    setIsPlanning(true);
    setErrorMsg(null);
    audioService.playActivate();

    try {
      const detail = await orchestratorApi.createPlan(
        token,
        {
          objective: trimmed,
          executionMode,
          autoStart,
          knowledgeDocs,
        },
        workspaceAccessToken
      );
      await refreshWorkspace();
      setSelectedTaskId(detail.task.id);
      setSelectedDetail(detail);

      if (autoStart) {
        setActiveTab('execution');
        onNotify?.('Multi-Agent Execution Started', `Task "${detail.task.title}" dispatched.`, 'task');
      } else {
        hydrateEditablePlan(detail);
        audioService.playSuccess();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to generate multi-agent execution plan.');
      audioService.playAlert();
    } finally {
      setIsPlanning(false);
    }
  };

  const buildStepsPayloadFromDraft = () => {
    return editableSteps.map((s) => {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(s.toolArgsText || '{}');
      } catch {
        throw new Error(`Invalid JSON arguments on step "${s.title}".`);
      }
      return {
        id: s.id,
        title: s.title,
        description: s.description,
        agentSlug: s.agentSlug,
        toolName: s.toolName,
        toolArgs: parsedArgs,
        requiresApproval: s.requiresApproval,
        skipped: s.skipped,
      };
    });
  };

  const handleSavePlan = async () => {
    if (!plannedDetail || isSavingPlan) return;
    const token = await getIdToken();
    if (!token) return;

    setIsSavingPlan(true);
    setErrorMsg(null);
    try {
      const stepsPayload = buildStepsPayloadFromDraft();
      const updated = await orchestratorApi.updatePlan(token, plannedDetail.task.id, {
        title: editableTitle,
        executionMode: editableMode,
        steps: stepsPayload,
      });
      hydrateEditablePlan(updated);
      await refreshWorkspace();
      setSelectedDetail(updated);
      audioService.playSuccess();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update execution plan.');
      audioService.playAlert();
    } finally {
      setIsSavingPlan(false);
    }
  };

  const handleExecutePlannedTask = async () => {
    if (!plannedDetail || busyAction) return;
    const token = await getIdToken();
    if (!token) return;

    setBusyAction('start');
    setErrorMsg(null);
    audioService.playActivate();
    try {
      // Save any pending plan edits before launching
      const stepsPayload = buildStepsPayloadFromDraft();
      await orchestratorApi.updatePlan(token, plannedDetail.task.id, {
        title: editableTitle,
        executionMode: editableMode,
        steps: stepsPayload,
      });
      const started = await orchestratorApi.startTask(
        token,
        plannedDetail.task.id,
        knowledgeDocs,
        workspaceAccessToken
      );
      setSelectedTaskId(started.task.id);
      setSelectedDetail(started);
      setPlannedDetail(null);
      setActiveTab('execution');
      await refreshWorkspace();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to start execution.');
      audioService.playAlert();
    } finally {
      setBusyAction(null);
    }
  };

  const handleTaskAction = async (
    taskId: number,
    action: 'start' | 'pause' | 'resume' | 'cancel' | 'retry' | 'delete'
  ) => {
    const token = await getIdToken();
    if (!token || busyAction) return;
    setBusyAction(`${action}_${taskId}`);
    setErrorMsg(null);
    try {
      if (action === 'delete') {
        await orchestratorApi.deleteTask(token, taskId);
        if (selectedTaskId === taskId) {
          setSelectedTaskId(null);
          setSelectedDetail(null);
        }
        await refreshWorkspace();
        return;
      }

      let detail: OrchestratorTaskDetail;
      if (action === 'start') {
        detail = await orchestratorApi.startTask(token, taskId, knowledgeDocs, workspaceAccessToken);
      } else if (action === 'pause') {
        detail = await orchestratorApi.pauseTask(token, taskId);
      } else if (action === 'resume') {
        detail = await orchestratorApi.resumeTask(token, taskId, knowledgeDocs, workspaceAccessToken);
      } else if (action === 'cancel') {
        detail = await orchestratorApi.cancelTask(token, taskId);
      } else {
        detail = await orchestratorApi.retryTask(token, taskId, knowledgeDocs, workspaceAccessToken);
      }

      setSelectedDetail(detail);
      await refreshWorkspace();
      audioService.playClick();
    } catch (err: any) {
      setErrorMsg(err?.message || `Failed to ${action} task.`);
      audioService.playAlert();
    } finally {
      setBusyAction(null);
    }
  };

  const handleRecoverUnfinished = async () => {
    const token = await getIdToken();
    if (!token || busyAction) return;
    setBusyAction('recover_all');
    setErrorMsg(null);
    try {
      const res = await orchestratorApi.recoverTasks(token, workspaceAccessToken);
      await refreshWorkspace();
      onNotify?.('Task Recovery', res.message || 'Checked durable execution checkpoints.', 'info');
      audioService.playSuccess();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to recover unfinished tasks.');
      audioService.playAlert();
    } finally {
      setBusyAction(null);
    }
  };

  const handleApprovalDecision = async (
    approval: ApprovalRequestItem,
    decision: 'approved' | 'rejected'
  ) => {
    const token = await getIdToken();
    if (!token || busyAction) return;
    setBusyAction(`approval_${approval.id}`);
    setErrorMsg(null);
    try {
      const detail = await orchestratorApi.decideApproval(
        token,
        approval.id,
        decision,
        approvalNotes[approval.id],
        knowledgeDocs,
        workspaceAccessToken
      );
      setSelectedDetail(detail);
      await refreshWorkspace();
      if (decision === 'approved') audioService.playSuccess();
      else audioService.playClick();
      onNotify?.(
        decision === 'approved' ? 'Step Approved' : 'Step Rejected',
        `${approval.toolName} ${decision}.`,
        decision === 'approved' ? 'success' : 'info'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit approval decision.');
      audioService.playAlert();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveAgentConfig = async () => {
    if (!agentDraft || savingAgent) return;
    const token = await getIdToken();
    if (!token) return;
    setSavingAgent(true);
    setErrorMsg(null);
    try {
      await orchestratorApi.updateAgentConfig(token, selectedAgentSlug, agentDraft);
      await refreshWorkspace();
      audioService.playSuccess();
      onNotify?.('Agent Configured', `Saved runtime policy for ${selectedAgentSlug}.`, 'success');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save agent configuration.');
      audioService.playAlert();
    } finally {
      setSavingAgent(false);
    }
  };

  const moveStep = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= editableSteps.length) return;
    setEditableSteps((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const addDraftStep = () => {
    setEditableSteps((prev) => [
      ...prev,
      {
        title: `Additional Step ${prev.length + 1}`,
        description: 'Custom specialist step added during plan review.',
        agentSlug: 'knowledge',
        toolName: 'memory_vault_search',
        toolArgsText: JSON.stringify({ query: objective.slice(0, 120) || 'project context' }, null, 2),
        requiresApproval: false,
        skipped: false,
      },
    ]);
  };

  const pendingApprovalsForSelected = useMemo(() => {
    return (selectedDetail?.approvals || []).filter((a) => a.status === 'pending');
  }, [selectedDetail?.approvals]);

  return (
    <div className="space-y-6 pb-14">
      {/* Header + Global Orchestration Metrics */}
      <div className="rounded-xl bg-[#080B13] border border-slate-800/90 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-cyan-950/50 border border-cyan-500/30 flex items-center justify-center shrink-0">
            <Cpu size={20} className="text-cyan-400" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-100 tracking-tight">
              Multi-Agent Orchestration & Execution Center
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Executive coordination across {displayAgents.length || 16} specialist agents with Gemini function calling, 3-tier permission enforcement, and durable task checkpoints.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs font-mono tabular-nums">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Agents</div>
            <div className="text-sm font-semibold text-slate-100">{displayAgents.length || 16}</div>
          </div>
          <div className="h-6 w-px bg-slate-800" />
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Running</div>
            <div className="text-sm font-semibold text-cyan-400">{counts.running}</div>
          </div>
          <div className="h-6 w-px bg-slate-800" />
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Approvals</div>
            <div className={`text-sm font-semibold ${counts.pendingApprovals > 0 ? 'text-amber-400' : 'text-slate-300'}`}>
              {counts.pendingApprovals}
            </div>
          </div>
          <div className="h-6 w-px bg-slate-800" />
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Completed</div>
            <div className="text-sm font-semibold text-emerald-400">{counts.completed}</div>
          </div>
          <div className="h-6 w-px bg-slate-800" />
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Failed</div>
            <div className="text-sm font-semibold text-rose-400">{counts.failed}</div>
          </div>
        </div>
      </div>

      {/* Personal Agent Command Center Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#080B13] border border-slate-800/90 p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider font-mono text-slate-400">
              Current Mission Progress
            </span>
            <span className="text-[11px] font-mono text-cyan-400 tabular-nums">
              {workspace?.tasks[0]
                ? `${Math.min(workspace.tasks[0].currentStepIndex || 0, workspace.tasks[0].totalSteps || 0)}/${workspace.tasks[0].totalSteps || 0} steps`
                : 'Standby'}
            </span>
          </div>
          <div className="text-xs font-medium text-slate-100 truncate">
            {workspace?.tasks[0]?.title || 'No mission launched in this session'}
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
            <span className={`text-[11px] font-mono ${getStatusTextClass(workspace?.tasks[0]?.status || 'idle')}`}>
              {workspace?.tasks[0]?.status || 'ready'}
            </span>
            {workspace?.tasks[0] && (
              <button
                type="button"
                onClick={() => {
                  setSelectedTaskId(workspace.tasks[0].id);
                  setActiveTab('execution');
                }}
                className="text-[11px] font-mono text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
              >
                Inspect Mission →
              </button>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-[#080B13] border border-slate-800/90 p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider font-mono text-slate-400">
              Pending Approvals & Recovery
            </span>
            <span className={`text-[11px] font-mono tabular-nums ${counts.pendingApprovals > 0 ? 'text-amber-400' : 'text-slate-400'}`}>
              {counts.pendingApprovals} pending
            </span>
          </div>
          <div className="text-xs text-slate-300">
            {counts.pendingApprovals > 0
              ? 'Consequential actions awaiting human confirmation.'
              : unfinishedTasks.length > 0
                ? `${unfinishedTasks.length} unfinished mission checkpoint(s) persisted.`
                : 'All checkpoints clear. Human gate active for external writes.'}
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {counts.paused + counts.planned} resumable
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('execution')}
              className="text-[11px] font-mono text-amber-300 hover:text-amber-200 whitespace-nowrap"
            >
              Review Queue →
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-[#080B13] border border-slate-800/90 p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider font-mono text-slate-400">
              Google &amp; Creator Services
            </span>
            <span className={`text-[11px] font-mono ${hasGoogleServiceConnected ? 'text-emerald-400' : 'text-amber-300'}`}>
              {hasGoogleServiceConnected ? `${Math.max(1, connectedGoogleFlowCount)} Flow(s) Active` : 'Authorization Required'}
            </span>
          </div>
          <div className="text-xs text-slate-200 truncate">
            {hasGoogleServiceConnected
              ? workspaceConnectedEmail || `${connectedGoogleFlowCount} isolated Google / YouTube API flow(s) verified`
              : 'Authorize Drive, YouTube, Gmail, Calendar, Contacts & Tasks separately in Connected Apps'}
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
            {hasGoogleServiceConnected ? (
              <button
                type="button"
                onClick={() => onNavigateTab?.('youtube')}
                className="text-[11px] font-mono text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
              >
                YouTube Studio →
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigateTab?.('connections')}
                className="text-[11px] font-mono text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
              >
                Authorize Services →
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab?.('connections')}
              className="text-[11px] font-mono text-slate-300 hover:text-white whitespace-nowrap"
            >
              Connected Apps →
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-[#080B13] border border-slate-800/90 p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider font-mono text-slate-400">
              Proactive Routines & Tools
            </span>
            <span className="text-[11px] font-mono text-slate-300 tabular-nums">
              {displayTools.length || 51} tools
            </span>
          </div>
          <div className="text-xs text-slate-300">
            Scheduled briefings, deadline watches, and real OAuth tool audit registry.
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
            <button
              type="button"
              onClick={() => setActiveTab('tools')}
              className="text-[11px] font-mono text-slate-300 hover:text-white whitespace-nowrap"
            >
              Inspect Tools →
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab?.('automation')}
              className="text-[11px] font-mono text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
            >
              Proactive Studio →
            </button>
          </div>
        </div>
      </div>

      {/* Global Error Banner */}
      {errorMsg && (
        <div className="rounded-xl bg-rose-950/30 border border-rose-500/40 px-4 py-3 flex items-start justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={15} className="text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          <button
            onClick={() => setErrorMsg(null)}
            className="text-rose-300 hover:text-white text-xs font-mono shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'planner', label: 'Task Planner', icon: <Sparkles size={14} /> },
              {
                id: 'execution',
                label: `Execution Center${counts.pendingApprovals > 0 ? ` (${counts.pendingApprovals} Pending)` : ''}`,
                icon: <Layers size={14} />,
              },
              { id: 'agents', label: `Specialist Agents (${displayAgents.length || 16})`, icon: <Bot size={14} /> },
              { id: 'tools', label: `Tool Registry & Audit (${displayTools.length || 25})`, icon: <Wrench size={14} /> },
            ] as Array<{ id: AgentsSubTab; label: string; icon: React.ReactNode }>
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  audioService.playClick();
                  setActiveTab(tab.id);
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-cyan-950/60 text-cyan-300 border border-cyan-500/40'
                    : 'bg-[#080B13] text-slate-300 border border-slate-800 hover:border-slate-700 hover:text-white'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {user && (
          <button
            onClick={() => {
              refreshWorkspace();
              if (selectedTaskId) refreshSelectedTask(selectedTaskId);
            }}
            className="px-3 py-1.5 rounded-lg bg-[#080B13] border border-slate-800 hover:border-slate-700 text-xs text-slate-300 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        )}
      </div>

      {/* Global Pending Approval Notification Banner */}
      {user && (workspace?.pendingApprovals.length || 0) > 0 && (
        <div className="rounded-xl bg-amber-950/20 border border-amber-500/40 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              <ShieldAlert size={16} className="text-amber-400 shrink-0" />
              <span className="tabular-nums">
                {workspace?.pendingApprovals.length} Pending Action Approval
                {(workspace?.pendingApprovals.length || 0) > 1 ? 's' : ''} Required
              </span>
            </div>
            <span className="text-[11px] font-mono text-amber-300/80">
              Execution paused until confirmed or rejected
            </span>
          </div>
          <div className="space-y-2">
            {(workspace?.pendingApprovals || []).map((ap) => (
              <div
                key={ap.id}
                className="rounded-lg bg-[#05070C] border border-slate-800 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-100 truncate">{ap.summary}</div>
                  <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                    Task #{ap.taskId} · {ap.agentSlug} · {ap.toolName} · {formatShortTime(ap.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTaskId(ap.taskId);
                      setActiveTab('execution');
                    }}
                    className="px-2.5 py-1 rounded border border-slate-700 hover:border-cyan-500/40 text-[11px] text-slate-200 whitespace-nowrap"
                  >
                    Inspect
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => handleApprovalDecision(ap, 'approved')}
                    className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[11px] whitespace-nowrap"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => handleApprovalDecision(ap, 'rejected')}
                    className="px-2.5 py-1 rounded bg-rose-950/60 border border-rose-500/40 hover:bg-rose-900/60 text-rose-200 text-[11px] whitespace-nowrap"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Unfinished / Resumable Tasks Recovery Strip */}
      {user && unfinishedTasks.length > 0 && (
        <div className="rounded-xl bg-[#080B13] border border-cyan-500/30 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-200">
            <RotateCcw size={15} className="text-cyan-400 shrink-0" />
            <span>
              <strong className="text-cyan-300 tabular-nums">{unfinishedTasks.length}</strong> unfinished mission
              {unfinishedTasks.length > 1 ? 's' : ''} persisted in Firestore checkpoints (
              {counts.paused > 0 ? `${counts.paused} paused` : ''}
              {counts.paused > 0 && (counts.planned > 0 || counts.running > 0) ? ', ' : ''}
              {counts.planned > 0 ? `${counts.planned} planned` : ''}
              {counts.planned > 0 && counts.running > 0 ? ', ' : ''}
              {counts.running > 0 ? `${counts.running} running` : ''}).
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelectedTaskId(unfinishedTasks[0].id);
                setActiveTab('execution');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#05070C] border border-slate-700 hover:border-cyan-500/40 text-[11px] text-slate-200 whitespace-nowrap"
            >
              Inspect Latest
            </button>
            {unfinishedTasks[0].status === 'paused' && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => handleTaskAction(unfinishedTasks[0].id, 'resume')}
                className="px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px] whitespace-nowrap"
              >
                Resume #{unfinishedTasks[0].id}
              </button>
            )}
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={handleRecoverUnfinished}
              className="px-2.5 py-1.5 rounded-lg bg-cyan-950/50 border border-cyan-500/40 hover:bg-cyan-900/50 text-cyan-200 text-[11px] whitespace-nowrap"
            >
              Recover Interrupted
            </button>
          </div>
        </div>
      )}

      {/* Authentication Gate for Interactive Planning & Execution */}
      {!authLoading && !user && (activeTab === 'planner' || activeTab === 'execution') && (
        <div className="rounded-xl bg-[#080B13] border border-slate-800 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Lock size={16} className="text-cyan-400" />
              <span>Sign in to launch & persist autonomous multi-agent missions</span>
            </div>
            <p className="text-xs text-slate-400 max-w-2xl">
              Your execution plans, approval gates, Memory Vault access, and durable task checkpoints are strictly isolated per authenticated user account. You can still browse all {displayAgents.length || 16} Specialist Agents and {displayTools.length || 25} registered tools right now.
            </p>
          </div>
          <button
            onClick={onSignIn}
            className="px-4 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0"
          >
            Sign in with Google
          </button>
        </div>
      )}

      {/* ================= TAB 1: TASK PLANNER ================= */}
      {activeTab === 'planner' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left: Objective & Execution Mode */}
          <div className="xl:col-span-5 space-y-4">
            <div className="rounded-xl bg-[#080B13] border border-slate-800/90 p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">New Multi-Agent Objective</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  The Executive Agent decomposes your goal, selects specialist agents, verifies permissions, and builds an editable execution plan.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300 block">Objective</label>
                <textarea
                  rows={4}
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  disabled={!user}
                  placeholder="Describe a multi-step objective (e.g., research a topic, inspect a URL, analyze JSON/CSV data, write code, organize vault tasks, or draft an email)..."
                  className="w-full rounded-lg bg-[#05070C] border border-slate-800 focus:border-cyan-400 focus:outline-hidden p-3 text-xs text-slate-100 placeholder:text-slate-500 disabled:opacity-50"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-300 block">Permission & Execution Mode</label>
                <div className="space-y-2">
                  {MODE_OPTIONS.map((m) => {
                    const selected = executionMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setExecutionMode(m.id)}
                        className={`w-full text-left p-3 rounded-lg border transition-colors ${
                          selected
                            ? 'bg-cyan-950/35 border-cyan-500/50 text-slate-100'
                            : 'bg-[#05070C] border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold">{m.label}</span>
                          <span className={`text-[10px] font-mono ${selected ? 'text-cyan-400' : 'text-slate-500'}`}>
                            {m.id}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{m.summary}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-mono text-slate-400">Example Workflows</div>
                <div className="flex flex-wrap gap-1.5">
                  {MISSION_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setObjective(p.prompt);
                        setExecutionMode(p.mode);
                      }}
                      className="text-[11px] px-2.5 py-1 rounded bg-[#05070C] border border-slate-800 hover:border-cyan-500/40 text-slate-300 hover:text-cyan-300 transition-colors"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!user || !objective.trim() || isPlanning}
                  onClick={() => handleCreatePlan(false)}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  {isPlanning ? <RotateCcw size={14} className="animate-spin" /> : <FileText size={14} />}
                  <span>{isPlanning ? 'Planning...' : 'Generate Plan for Review'}</span>
                </button>
                <button
                  type="button"
                  disabled={!user || !objective.trim() || isPlanning}
                  onClick={() => handleCreatePlan(true)}
                  className="py-2.5 px-4 rounded-lg bg-[#05070C] border border-cyan-500/40 hover:bg-cyan-950/40 disabled:opacity-40 text-cyan-300 font-semibold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Play size={13} fill="currentColor" />
                  <span>Plan & Run</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right: Interactive Plan Review & Step Editor */}
          <div className="xl:col-span-7">
            <div className="rounded-xl bg-[#080B13] border border-slate-800/90 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">Plan Review & Step Editor</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Inspect, reorder, reassign agents/tools, adjust arguments, or skip steps before launching execution.
                  </p>
                </div>
                {plannedDetail && (
                  <div className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                    Task #{plannedDetail.task.id} · {plannedDetail.task.complexity}
                  </div>
                )}
              </div>

              {!plannedDetail ? (
                <div className="py-16 text-center space-y-2">
                  <Layers size={28} className="mx-auto text-slate-600" />
                  <p className="text-xs text-slate-400">
                    Generate a plan on the left to review and customize its multi-agent workflow here.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Plan Header Inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-mono text-slate-400 block mb-1">Plan Title</label>
                      <input
                        type="text"
                        value={editableTitle}
                        onChange={(e) => setEditableTitle(e.target.value)}
                        className="w-full rounded-lg bg-[#05070C] border border-slate-800 focus:border-cyan-400 focus:outline-hidden px-3 py-2 text-xs text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-mono text-slate-400 block mb-1">Execution Mode</label>
                      <select
                        value={editableMode}
                        onChange={(e) => setEditableMode(e.target.value as OrchestratorExecutionMode)}
                        className="w-full rounded-lg bg-[#05070C] border border-slate-800 focus:border-cyan-400 focus:outline-hidden px-3 py-2 text-xs text-slate-100"
                      >
                        <option value="observe">observe</option>
                        <option value="approval">approval</option>
                        <option value="autonomous">autonomous</option>
                      </select>
                    </div>
                  </div>

                  {/* Steps List */}
                  <div className="space-y-3">
                    {editableSteps.map((step, idx) => (
                      <div
                        key={idx}
                        className={`rounded-lg border p-3.5 space-y-2.5 ${
                          step.skipped
                            ? 'bg-[#05070C]/50 border-slate-800/60 opacity-60'
                            : 'bg-[#05070C] border-slate-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-semibold text-cyan-400 tabular-nums">
                              Step {idx + 1}
                            </span>
                            {step.requiresApproval && (
                              <span className="text-[11px] font-mono text-amber-400">
                                · Approval Gated
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => moveStep(idx, -1)}
                              disabled={idx === 0}
                              className="p-1 rounded border border-slate-800 text-slate-400 hover:text-white disabled:opacity-30"
                              title="Move step up"
                            >
                              <ArrowUp size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveStep(idx, 1)}
                              disabled={idx === editableSteps.length - 1}
                              className="p-1 rounded border border-slate-800 text-slate-400 hover:text-white disabled:opacity-30"
                              title="Move step down"
                            >
                              <ArrowDown size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEditableSteps((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, skipped: !item.skipped } : item))
                                )
                              }
                              className={`px-2 py-1 rounded border text-[11px] font-mono ${
                                step.skipped
                                  ? 'border-amber-500/40 text-amber-300'
                                  : 'border-slate-800 text-slate-400 hover:text-white'
                              }`}
                            >
                              {step.skipped ? 'Include' : 'Skip'}
                            </button>
                            {editableSteps.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditableSteps((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1 rounded border border-slate-800 text-slate-400 hover:text-rose-400"
                                title="Remove step"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            value={step.title}
                            onChange={(e) =>
                              setEditableSteps((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, title: e.target.value } : it))
                              )
                            }
                            placeholder="Step title"
                            className="rounded bg-[#080B13] border border-slate-800 px-2.5 py-1.5 text-xs text-slate-100"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={step.agentSlug}
                              onChange={(e) =>
                                setEditableSteps((prev) =>
                                  prev.map((it, i) => (i === idx ? { ...it, agentSlug: e.target.value } : it))
                                )
                              }
                              className="rounded bg-[#080B13] border border-slate-800 px-2 py-1.5 text-xs text-slate-200"
                            >
                              {displayAgents.map((a) => (
                                <option key={a.slug} value={a.slug}>
                                  {a.name}
                                </option>
                              ))}
                            </select>
                            <select
                              value={step.toolName}
                              onChange={(e) =>
                                setEditableSteps((prev) =>
                                  prev.map((it, i) => (i === idx ? { ...it, toolName: e.target.value } : it))
                                )
                              }
                              className="rounded bg-[#080B13] border border-slate-800 px-2 py-1.5 text-xs text-slate-200 font-mono"
                            >
                              {displayTools.map((t) => (
                                <option key={t.name} value={t.name}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <input
                          type="text"
                          value={step.description}
                          onChange={(e) =>
                            setEditableSteps((prev) =>
                              prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it))
                            )
                          }
                          placeholder="Step instructions"
                          className="w-full rounded bg-[#080B13] border border-slate-800 px-2.5 py-1.5 text-xs text-slate-300"
                        />

                        <div>
                          <label className="text-[10px] font-mono text-slate-500 block mb-1">
                            Tool Parameters (JSON)
                          </label>
                          <textarea
                            rows={2}
                            value={step.toolArgsText}
                            onChange={(e) =>
                              setEditableSteps((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, toolArgsText: e.target.value } : it))
                              )
                            }
                            className="w-full rounded bg-[#080B13] border border-slate-800 px-2.5 py-1.5 text-[11px] font-mono text-slate-300"
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Plan Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={addDraftStep}
                      disabled={editableSteps.length >= 10}
                      className="px-3 py-2 rounded-lg bg-[#05070C] border border-slate-800 hover:border-slate-700 text-xs text-slate-300 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Plus size={13} />
                      <span>Add Step</span>
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSavePlan}
                        disabled={isSavingPlan}
                        className="px-3.5 py-2 rounded-lg bg-[#05070C] border border-slate-700 hover:border-cyan-500/40 text-xs text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Save size={13} />
                        <span>{isSavingPlan ? 'Saving...' : 'Save Changes'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExecutePlannedTask}
                        disabled={Boolean(busyAction)}
                        className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Play size={13} fill="currentColor" />
                        <span>Execute Plan</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: EXECUTION CENTER ================= */}
      {activeTab === 'execution' && (
        <div className="space-y-4">
          {/* Status Filter Row */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'All Tasks' },
                { id: 'running', label: 'Running' },
                { id: 'awaiting_approval', label: 'Awaiting Approval' },
                { id: 'planned', label: 'Pending / Planned' },
                { id: 'paused', label: 'Paused' },
                { id: 'completed', label: 'Completed' },
                { id: 'failed', label: 'Failed' },
                { id: 'cancelled', label: 'Cancelled' },
              ] as Array<{ id: 'all' | OrchestratorTaskStatus; label: string }>
            ).map((f) => {
              const active = statusFilter === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-cyan-950/50 border-cyan-500/40 text-cyan-300'
                      : 'bg-[#080B13] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Task Queue List */}
            <div className="xl:col-span-4 space-y-2.5">
              {filteredTasks.length === 0 ? (
                <div className="rounded-xl bg-[#080B13] border border-slate-800 p-8 text-center space-y-2">
                  <Layers size={24} className="mx-auto text-slate-600" />
                  <p className="text-xs text-slate-400">
                    No tasks match this filter yet. Create a plan in the Task Planner tab.
                  </p>
                </div>
              ) : (
                filteredTasks.map((t: OrchestratorTask) => {
                  const selected = selectedTaskId === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => {
                        audioService.playClick();
                        setSelectedTaskId(t.id);
                      }}
                      className={`w-full text-left rounded-xl p-4 border transition-colors space-y-2.5 ${
                        selected
                          ? 'bg-[#0B111E] border-cyan-500/50'
                          : 'bg-[#080B13] border-slate-800/90 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-semibold text-slate-100 line-clamp-2">{t.title}</div>
                        <span className={`text-[11px] font-mono shrink-0 ${getStatusTextClass(t.status)}`}>
                          {t.status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="text-[11px] font-mono text-slate-400 tabular-nums flex items-center justify-between">
                        <span>
                          #{t.id} · {t.executionMode} · {t.currentStepIndex}/{t.totalSteps} steps
                        </span>
                        <span>{t.progressPercent}%</span>
                      </div>

                      <div className="text-[10px] font-mono text-slate-500 tabular-nums flex items-center justify-between gap-2">
                        <span className="truncate">{t.assignedAgentSlugs.join(', ')}</span>
                        <span className="shrink-0">{formatShortTime(t.updatedAt)}</span>
                      </div>

                      <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            t.status === 'failed'
                              ? 'bg-rose-500'
                              : t.status === 'awaiting_approval'
                                ? 'bg-amber-400'
                                : t.status === 'completed'
                                  ? 'bg-emerald-400'
                                  : 'bg-cyan-400'
                          }`}
                          style={{ width: `${Math.max(4, t.progressPercent)}%` }}
                        />
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Selected Task Inspector */}
            <div className="xl:col-span-8">
              {!selectedDetail ? (
                <div className="rounded-xl bg-[#080B13] border border-slate-800 p-12 text-center text-xs text-slate-400">
                  {detailLoading ? 'Loading task telemetry...' : 'Select a task from the queue to inspect steps, logs, approvals, and deliverables.'}
                </div>
              ) : (
                <div className="rounded-xl bg-[#080B13] border border-slate-800/90 p-5 space-y-5">
                  {/* Task Header & Lifecycle Controls */}
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                        <span className="text-slate-400">Task #{selectedDetail.task.id}</span>
                        <span className="text-slate-600">·</span>
                        <span className={getStatusTextClass(selectedDetail.task.status)}>
                          {selectedDetail.task.status.toUpperCase()}
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-400">{selectedDetail.task.executionMode} mode</span>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-400">{selectedDetail.task.progressPercent}%</span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-100">{selectedDetail.task.title}</h3>
                      <p className="text-xs text-slate-400">{selectedDetail.task.objective}</p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-400 tabular-nums pt-1">
                        <span>Agents: {selectedDetail.task.assignedAgentSlugs.join(', ')}</span>
                        <span>Created: {formatShortTime(selectedDetail.task.createdAt)}</span>
                        <span>Started: {formatShortTime(selectedDetail.task.startedAt)}</span>
                        <span>Completed: {formatShortTime(selectedDetail.task.completedAt)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {selectedDetail.task.status === 'planned' && (
                        <>
                          <button
                            onClick={() => {
                              hydrateEditablePlan(selectedDetail);
                              setActiveTab('planner');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#05070C] border border-slate-700 text-xs text-slate-200 whitespace-nowrap"
                          >
                            Edit Plan
                          </button>
                          <button
                            onClick={() => handleTaskAction(selectedDetail.task.id, 'start')}
                            disabled={Boolean(busyAction)}
                            className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Play size={12} fill="currentColor" />
                            <span>Start</span>
                          </button>
                        </>
                      )}

                      {selectedDetail.task.status === 'running' && (
                        <button
                          onClick={() => handleTaskAction(selectedDetail.task.id, 'pause')}
                          disabled={Boolean(busyAction)}
                          className="px-3 py-1.5 rounded-lg bg-[#05070C] border border-amber-500/40 text-amber-300 text-xs flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Pause size={12} />
                          <span>Pause</span>
                        </button>
                      )}

                      {selectedDetail.task.status === 'paused' && (
                        <button
                          onClick={() => handleTaskAction(selectedDetail.task.id, 'resume')}
                          disabled={Boolean(busyAction)}
                          className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Play size={12} fill="currentColor" />
                          <span>Resume</span>
                        </button>
                      )}

                      {['running', 'paused', 'awaiting_approval', 'planned'].includes(selectedDetail.task.status) && (
                        <button
                          onClick={() => handleTaskAction(selectedDetail.task.id, 'cancel')}
                          disabled={Boolean(busyAction)}
                          className="px-3 py-1.5 rounded-lg bg-[#05070C] border border-rose-500/40 text-rose-300 text-xs flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Square size={12} />
                          <span>Cancel</span>
                        </button>
                      )}

                      {['failed', 'cancelled', 'completed'].includes(selectedDetail.task.status) && (
                        <button
                          onClick={() => handleTaskAction(selectedDetail.task.id, 'retry')}
                          disabled={Boolean(busyAction)}
                          className="px-3 py-1.5 rounded-lg bg-[#05070C] border border-cyan-500/40 text-cyan-300 text-xs flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <RotateCcw size={12} />
                          <span>Retry</span>
                        </button>
                      )}

                      <button
                        onClick={() => handleTaskAction(selectedDetail.task.id, 'delete')}
                        disabled={Boolean(busyAction)}
                        className="p-1.5 rounded-lg bg-[#05070C] border border-slate-800 hover:border-rose-500/40 text-slate-400 hover:text-rose-400"
                        title="Delete task"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Pending Human-in-the-Loop Approval Requests */}
                  {pendingApprovalsForSelected.length > 0 && (
                    <div className="space-y-3">
                      {pendingApprovalsForSelected.map((approval) => (
                        <div
                          key={approval.id}
                          className="rounded-xl bg-amber-950/20 border border-amber-500/40 p-4 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5">
                              <ShieldAlert size={18} className="text-amber-400 shrink-0 mt-0.5" />
                              <div>
                                <div className="text-xs font-semibold text-amber-200">
                                  Human Approval Required · {approval.summary}
                                </div>
                                <p className="text-xs text-slate-300 mt-0.5">{approval.impactDetails}</p>
                                <div className="text-[11px] font-mono text-slate-400 mt-1">
                                  Agent: {approval.agentSlug} · Tool: {approval.toolName}
                                </div>
                              </div>
                            </div>
                          </div>

                          <pre className="rounded-lg bg-[#05070C] border border-slate-800 p-2.5 text-[11px] font-mono text-slate-300 overflow-x-auto">
                            {JSON.stringify(approval.proposedArgs, null, 2)}
                          </pre>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={approvalNotes[approval.id] || ''}
                              onChange={(e) =>
                                setApprovalNotes((prev) => ({ ...prev, [approval.id]: e.target.value }))
                              }
                              placeholder="Optional decision note..."
                              className="flex-1 rounded-lg bg-[#05070C] border border-slate-800 px-3 py-1.5 text-xs text-slate-200"
                            />
                            <button
                              onClick={() => handleApprovalDecision(approval, 'approved')}
                              disabled={Boolean(busyAction)}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <CheckCircle2 size={13} />
                              <span>Approve & Execute</span>
                            </button>
                            <button
                              onClick={() => handleApprovalDecision(approval, 'rejected')}
                              disabled={Boolean(busyAction)}
                              className="px-3.5 py-1.5 rounded-lg bg-rose-950/60 border border-rose-500/40 hover:bg-rose-900/60 text-rose-200 text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <XCircle size={13} />
                              <span>Reject Step</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Steps Timeline */}
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-slate-200">Specialist Step Pipeline</div>
                    <div className="space-y-2">
                      {selectedDetail.steps.map((step) => {
                        const expanded = Boolean(expandedStepIds[step.id]);
                        return (
                          <div
                            key={step.id}
                            className="rounded-lg bg-[#05070C] border border-slate-800/90 p-3.5 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-2.5">
                                <div className="mt-0.5">{getAgentIcon(step.agentSlug, 15)}</div>
                                <div>
                                  <div className="text-xs font-semibold text-slate-100">
                                    <span className="font-mono text-slate-500 tabular-nums mr-1.5">
                                      {step.stepIndex + 1}.
                                    </span>
                                    {step.title}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-400 mt-0.5 tabular-nums">
                                    {step.agentSlug} · {step.toolName} · attempts {step.attemptCount}/{step.maxAttempts} · verification:{' '}
                                    <span className={getStatusTextClass(step.verificationStatus)}>
                                      {step.verificationStatus}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span className={`text-[11px] font-mono ${getStatusTextClass(step.status)}`}>
                                  {step.status.replace('_', ' ')}
                                </span>
                                <button
                                  onClick={() =>
                                    setExpandedStepIds((prev) => ({ ...prev, [step.id]: !prev[step.id] }))
                                  }
                                  className="text-slate-400 hover:text-slate-200 p-0.5"
                                >
                                  {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                </button>
                              </div>
                            </div>

                            {step.outputSummary && (
                              <div className="text-xs text-slate-300 pl-6">{step.outputSummary}</div>
                            )}

                            {step.errorMessage && (
                              <div className="text-xs text-rose-300 pl-6 font-mono">{step.errorMessage}</div>
                            )}

                            {expanded && (
                              <div className="pl-6 pt-2 space-y-2 border-t border-slate-800/70">
                                <div className="text-[11px] text-slate-400">{step.description}</div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                  <div>
                                    <div className="text-[10px] font-mono text-slate-500 mb-1">Input Arguments</div>
                                    <pre className="rounded bg-[#080B13] border border-slate-800 p-2 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-40">
                                      {JSON.stringify(step.toolArgs, null, 2)}
                                    </pre>
                                  </div>
                                  <div>
                                    <div className="text-[10px] font-mono text-slate-500 mb-1">Verified Output Data</div>
                                    <pre className="rounded bg-[#080B13] border border-slate-800 p-2 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-40">
                                      {JSON.stringify(step.outputData, null, 2)}
                                    </pre>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Executive Agent Final Verified Report */}
                  {selectedDetail.result && (
                    <div className="rounded-xl bg-[#05070C] border border-cyan-500/30 p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                        <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
                          <ShieldCheck size={16} />
                          <span>Executive Agent Final Deliverable</span>
                        </div>
                        <span
                          className={`text-[11px] font-mono ${
                            selectedDetail.result.verificationPassed ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {selectedDetail.result.verificationPassed ? 'Verification Passed' : 'Completed with Notices'}
                        </span>
                      </div>

                      <p className="text-xs text-slate-200 leading-relaxed">
                        {selectedDetail.result.executiveSummary}
                      </p>

                      {selectedDetail.result.missingInformation && (
                        <div className="rounded-lg bg-amber-950/20 border border-amber-500/30 p-3 text-xs text-amber-200">
                          <span className="font-semibold">Honest Limitation / Notice: </span>
                          {selectedDetail.result.missingInformation}
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-800/80 text-xs">
                        <MarkdownRenderer content={selectedDetail.result.finalReportMarkdown} />
                      </div>
                    </div>
                  )}

                  {/* Execution & Inter-Agent Coordination Logs */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-300">Execution & Coordination Logs</div>
                    <div className="rounded-lg bg-[#05070C] border border-slate-800 p-3 max-h-56 overflow-y-auto space-y-1.5 font-mono text-[11px]">
                      {selectedDetail.logs.map((log) => (
                        <div key={log.id} className="flex items-start gap-2 tabular-nums">
                          <span className="text-slate-500 shrink-0">{formatShortTime(log.createdAt)}</span>
                          <span className="text-cyan-400 shrink-0">[{log.agentSlug}]</span>
                          <span
                            className={
                              log.level === 'error'
                                ? 'text-rose-300'
                                : log.level === 'warn'
                                  ? 'text-amber-300'
                                  : log.level === 'verify'
                                    ? 'text-emerald-300'
                                    : 'text-slate-300'
                            }
                          >
                            {log.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: SPECIALIST AGENTS + USER CUSTOM AGENTS ================= */}
      {activeTab === 'agents' && (
        <div className="space-y-6">
          {/* User-Created Custom Agents Section */}
          <div className="rounded-xl bg-[#080B13] border border-cyan-500/30 p-4 md:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-cyan-400" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Custom User-Defined Agents ({customAgents.length})
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Agents created via Master Control chat commands or directly below.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateCustom((prev) => !prev)}
                className="px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-xs font-mono text-cyan-300 hover:bg-cyan-500/25 flex items-center gap-1.5"
              >
                <Plus size={13} />
                <span>{showCreateCustom ? 'Close Form' : 'New Custom Agent'}</span>
              </button>
            </div>

            {showCreateCustom && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!customName.trim() || creatingCustom) return;
                  setCreatingCustom(true);
                  try {
                    const res = await masterControlApi.createCustomAgent({
                      name: customName.trim(),
                      role: customRole.trim() || 'Specialized Domain Assistant',
                      systemInstructions: customInstructions.trim() || undefined,
                      permissionMode: customMode,
                    });
                    setCustomAgents(res.customAgents);
                    setCustomName('');
                    setCustomRole('');
                    setCustomInstructions('');
                    setShowCreateCustom(false);
                    audioService.playSuccess();
                    onNotify?.('Custom Agent Created', `${res.agent.name} registered successfully.`, 'success');
                  } catch (err: any) {
                    onNotify?.('Creation Failed', err?.message || 'Unable to create custom agent.', 'alert');
                  } finally {
                    setCreatingCustom(false);
                  }
                }}
                className="grid grid-cols-1 md:grid-cols-4 gap-2.5 p-3 rounded-lg bg-[#05070C] border border-slate-800"
              >
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Agent name (e.g. Research Agent)"
                  className="rounded-lg bg-[#080B13] border border-slate-800 px-3 py-2 text-xs text-slate-100"
                />
                <input
                  type="text"
                  value={customRole}
                  onChange={(e) => setCustomRole(e.target.value)}
                  placeholder="Role (e.g. Deep Literature Analyst)"
                  className="rounded-lg bg-[#080B13] border border-slate-800 px-3 py-2 text-xs text-slate-100"
                />
                <input
                  type="text"
                  value={customInstructions}
                  onChange={(e) => setCustomInstructions(e.target.value)}
                  placeholder="System instructions (optional)"
                  className="rounded-lg bg-[#080B13] border border-slate-800 px-3 py-2 text-xs text-slate-100"
                />
                <div className="flex gap-2">
                  <select
                    value={customMode}
                    onChange={(e) => setCustomMode(e.target.value as OrchestratorExecutionMode)}
                    className="rounded-lg bg-[#080B13] border border-slate-800 px-2 py-2 text-xs text-slate-100"
                  >
                    <option value="approval">approval</option>
                    <option value="observe">observe</option>
                    <option value="autonomous">autonomous</option>
                  </select>
                  <button
                    type="submit"
                    disabled={!customName.trim() || creatingCustom}
                    className="flex-1 px-3 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs disabled:opacity-40"
                  >
                    {creatingCustom ? 'Creating...' : 'Create'}
                  </button>
                </div>
              </form>
            )}

            {customAgents.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {customAgents.map((cAgent) => (
                  <div
                    key={cAgent.slug}
                    className="rounded-xl bg-[#05070C] border border-cyan-500/35 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-100">{cAgent.name}</div>
                        <div className="text-[11px] font-mono text-cyan-400">[{cAgent.codeName}]</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await masterControlApi.deleteCustomAgent(cAgent.slug);
                          setCustomAgents(res.customAgents);
                          onNotify?.('Custom Agent Removed', `Deleted ${cAgent.name}.`, 'info');
                        }}
                        className="p-1 text-slate-500 hover:text-rose-400"
                        title="Delete custom agent"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-300">{cAgent.role}</div>
                    <p className="text-xs text-slate-400 line-clamp-2">{cAgent.description}</p>
                    <div className="text-[10px] font-mono text-slate-500">
                      {cAgent.permissionMode} mode · custom
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {displayAgents.map((agent) => {
              const selected = selectedAgentSlug === agent.slug;
              const liveStatus = liveAgentStatuses[agent.slug] || 'standby';
              const missions = agent.config?.missionsCount ?? 0;
              const success = agent.config?.successCount ?? 0;
              const mode = agent.config?.permissionMode ?? agent.defaultPermissionMode;
              return (
                <button
                  key={agent.slug}
                  onClick={() => {
                    audioService.playClick();
                    setSelectedAgentSlug(agent.slug);
                  }}
                  className={`text-left rounded-xl p-4 border transition-colors space-y-2.5 ${
                    selected
                      ? 'bg-[#0B111E] border-cyan-500/50'
                      : 'bg-[#080B13] border-slate-800/90 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-[#05070C] border border-slate-800 flex items-center justify-center shrink-0">
                        {getAgentIcon(agent.slug, 16)}
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-slate-100">{agent.name}</div>
                        <div className="text-[11px] font-mono text-cyan-400">{agent.codeName}</div>
                      </div>
                    </div>
                    <span className={`text-[11px] font-mono ${getStatusTextClass(liveStatus === 'standby' ? 'completed' : liveStatus)}`}>
                      {liveStatus.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="text-[11px] font-medium text-slate-300">{agent.role}</div>
                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">{agent.description}</p>

                  <div className="pt-2 border-t border-slate-800/80 text-[11px] font-mono text-slate-400 tabular-nums flex items-center justify-between">
                    <span>{mode} mode</span>
                    <span>
                      {missions} runs · {missions > 0 ? Math.round((success / missions) * 100) : 100}% ok
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Per-Agent Runtime Configurator */}
          <div className="xl:col-span-5">
            {(() => {
              const activeAgent = displayAgents.find((a) => a.slug === selectedAgentSlug) || displayAgents[0];
              if (!activeAgent || !agentDraft) return null;
              return (
                <div className="rounded-xl bg-[#080B13] border border-slate-800/90 p-5 space-y-4 sticky top-4">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2.5">
                      {getAgentIcon(activeAgent.slug, 18)}
                      <div>
                        <h3 className="text-sm font-semibold text-slate-100">{activeAgent.name}</h3>
                        <div className="text-[11px] font-mono text-slate-400">{activeAgent.codeName}</div>
                      </div>
                    </div>
                    <Sliders size={15} className="text-slate-400" />
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed">{activeAgent.description}</p>

                  {!user ? (
                    <div className="rounded-lg bg-[#05070C] border border-slate-800 p-3 text-xs text-slate-400">
                      Sign in with Google to customize and persist per-agent runtime limits, tools, and custom directives.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <label className="flex items-center justify-between rounded-lg bg-[#05070C] border border-slate-800 px-3 py-2.5 cursor-pointer">
                        <span className="text-xs font-medium text-slate-200">Agent Enabled</span>
                        <input
                          type="checkbox"
                          checked={agentDraft.enabled}
                          onChange={(e) => setAgentDraft({ ...agentDraft, enabled: e.target.checked })}
                          className="accent-cyan-400 w-4 h-4"
                        />
                      </label>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <label className="text-[10px] font-mono text-slate-400 block mb-1">Default Mode</label>
                          <select
                            value={agentDraft.permissionMode}
                            onChange={(e) =>
                              setAgentDraft({
                                ...agentDraft,
                                permissionMode: e.target.value as OrchestratorExecutionMode,
                              })
                            }
                            className="w-full rounded-lg bg-[#05070C] border border-slate-800 px-2 py-1.5 text-xs text-slate-100"
                          >
                            <option value="observe">observe</option>
                            <option value="approval">approval</option>
                            <option value="autonomous">autonomous</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-mono text-slate-400 block mb-1">Max Steps</label>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={agentDraft.maxSteps}
                            onChange={(e) =>
                              setAgentDraft({ ...agentDraft, maxSteps: Number(e.target.value) || 6 })
                            }
                            className="w-full rounded-lg bg-[#05070C] border border-slate-800 px-2.5 py-1.5 text-xs text-slate-100 tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-mono text-slate-400 block mb-1">Timeout (ms)</label>
                          <input
                            type="number"
                            min={5000}
                            max={60000}
                            step={1000}
                            value={agentDraft.timeoutMs}
                            onChange={(e) =>
                              setAgentDraft({ ...agentDraft, timeoutMs: Number(e.target.value) || 30000 })
                            }
                            className="w-full rounded-lg bg-[#05070C] border border-slate-800 px-2.5 py-1.5 text-xs text-slate-100 tabular-nums"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-slate-400 block">Allowed Server Tools</label>
                        <div className="max-h-44 overflow-y-auto rounded-lg bg-[#05070C] border border-slate-800 p-2.5 space-y-1.5">
                          {displayTools.map((t) => {
                            const checked = agentDraft.allowedTools.includes(t.name);
                            return (
                              <label key={t.name} className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                                <span className="font-mono text-slate-300 truncate">{t.name}</span>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const next = e.target.checked
                                      ? [...agentDraft.allowedTools, t.name]
                                      : agentDraft.allowedTools.filter((x) => x !== t.name);
                                    setAgentDraft({ ...agentDraft, allowedTools: next });
                                  }}
                                  className="accent-cyan-400"
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] font-mono text-slate-400 block mb-1">
                          Custom System Directives
                        </label>
                        <textarea
                          rows={3}
                          value={agentDraft.customInstructions}
                          onChange={(e) =>
                            setAgentDraft({ ...agentDraft, customInstructions: e.target.value })
                          }
                          placeholder="Optional domain preferences or output formatting constraints..."
                          className="w-full rounded-lg bg-[#05070C] border border-slate-800 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={handleSaveAgentConfig}
                        disabled={savingAgent}
                        className="w-full py-2.5 px-4 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2"
                      >
                        <Save size={14} />
                        <span>{savingAgent ? 'Saving Configuration...' : 'Save Agent Policy'}</span>
                      </button>

                      {/* Per-Agent Execution History */}
                      <div className="pt-3 border-t border-slate-800/80 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-mono text-slate-400">Agent Execution History</span>
                          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {
                              (workspace?.recentToolExecutions || []).filter(
                                (ex) => ex.agentSlug === activeAgent.slug
                              ).length
                            }{' '}
                            recent
                          </span>
                        </div>
                        {(() => {
                          const history = (workspace?.recentToolExecutions || [])
                            .filter((ex) => ex.agentSlug === activeAgent.slug)
                            .slice(0, 6);
                          if (history.length === 0) {
                            return (
                              <div className="rounded-lg bg-[#05070C] border border-slate-800 p-3 text-[11px] text-slate-500">
                                No recorded tool executions for {activeAgent.name} yet.
                              </div>
                            );
                          }
                          return (
                            <div className="rounded-lg bg-[#05070C] border border-slate-800 divide-y divide-slate-800/70 max-h-48 overflow-y-auto">
                              {history.map((ex) => (
                                <div
                                  key={ex.id}
                                  className="px-3 py-2 text-[11px] font-mono tabular-nums flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="text-cyan-300 truncate">{ex.toolName}</div>
                                    <div className="text-[10px] text-slate-500">
                                      Task #{ex.taskId} · {formatShortTime(ex.createdAt)}
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <div className={getStatusTextClass(ex.status)}>{ex.status}</div>
                                    <div className="text-[10px] text-slate-500">{ex.durationMs} ms</div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
        </div>
      )}

      {/* ================= TAB 4: TOOL REGISTRY & EXECUTION AUDIT ================= */}
      {activeTab === 'tools' && (
        <div className="space-y-6">
          <div className="rounded-xl bg-[#080B13] border border-slate-800/90 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Registered Server-Side Tools</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Strict argument validation, timeout enforcement, SSRF protection, and mandatory approval gating for consequential actions.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-400 tabular-nums">{displayTools.length} registered</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400 bg-[#05070C]">
                    <th className="py-2.5 px-4">Tool Name</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Permission Level</th>
                    <th className="py-2.5 px-4">Timeout</th>
                    <th className="py-2.5 px-4">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {displayTools.map((tool) => (
                    <tr key={tool.name} className="hover:bg-slate-900/30">
                      <td className="py-3 px-4 font-mono text-cyan-300 whitespace-nowrap">{tool.name}</td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{tool.category}</td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <span
                          className={
                            tool.permissionLevel === 'consequential'
                              ? 'text-rose-400'
                              : tool.permissionLevel === 'low_risk_write'
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                          }
                        >
                          {tool.permissionLevel}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                        {tool.timeoutMs} ms
                      </td>
                      <td className="py-3 px-4 text-slate-300 max-w-md">{tool.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Audit Log */}
          {user && workspace && (
            <div className="rounded-xl bg-[#080B13] border border-slate-800/90 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">Recent Tool Execution Audit</h3>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {workspace.recentToolExecutions.length} recent calls
                </span>
              </div>
              {workspace.recentToolExecutions.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No tool invocations recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400 bg-[#05070C]">
                        <th className="py-2.5 px-4">Time</th>
                        <th className="py-2.5 px-4">Task</th>
                        <th className="py-2.5 px-4">Agent</th>
                        <th className="py-2.5 px-4">Tool</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4">Duration</th>
                        <th className="py-2.5 px-4">Idempotency Key</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 font-mono text-[11px] tabular-nums">
                      {workspace.recentToolExecutions.map((ex) => (
                        <tr key={ex.id} className="hover:bg-slate-900/30">
                          <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap">{formatShortTime(ex.createdAt)}</td>
                          <td className="py-2.5 px-4 text-slate-300">#{ex.taskId}</td>
                          <td className="py-2.5 px-4 text-slate-300">{ex.agentSlug}</td>
                          <td className="py-2.5 px-4 text-cyan-300">{ex.toolName}</td>
                          <td className={`py-2.5 px-4 ${getStatusTextClass(ex.status)}`}>{ex.status}</td>
                          <td className="py-2.5 px-4 text-slate-400">{ex.durationMs} ms</td>
                          <td className="py-2.5 px-4 text-slate-500 max-w-xs truncate">{ex.idempotencyKey}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

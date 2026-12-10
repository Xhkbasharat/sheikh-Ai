import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Send,
  Mic,
  Image as ImageIcon,
  Bot,
  Database,
  Zap,
  ArrowRight,
  Sparkles,
  Cloud,
  Terminal,
  Activity,
  Search,
  Loader2,
  Globe,
  BookOpen,
  Compass,
  CheckCircle2,
  ExternalLink,
  Volume2,
  X,
  Target,
  CalendarClock,
  Home,
  Monitor,
  Code2,
  RefreshCw,
  Pencil,
  Trash2,
  Youtube,
  Share2,
  Mail,
  Calendar,
  WifiOff,
  Check,
  Download,
  ShieldAlert,
  FileText,
  Clock,
  CheckCheck,
  AlertTriangle,
  Undo2,
  CloudSun,
  Wallet,
  HeartPulse,
  Sliders,
  Bell,
  Box,
  Hand,
  Eye,
  Play,
  Layers,
  Brain,
} from 'lucide-react';
import { AIOrb } from '../components/AIOrb';
import { VoiceWaveformVisualizer } from '../components/VoiceWaveformVisualizer';
import { VisualResponseRenderer } from '../components/VisualResponseRenderer';
import {
  AIExpressionMood,
  AIOrbState,
  AIAgent,
  AutomationRoutine,
  CustomAgentRecord,
  DigitalTwinProfile,
  ExtendedPlatformStatus,
  HabitItem,
  KnowledgeDoc,
  LiveIntelResponse,
  MasterControlCommandResponse,
  MasterControlProposal,
  MasterControlState,
  MemoryItem,
  NavigationTab,
  OrchestratorTask,
  ProjectMission,
  ResearchDossier,
  SmartHomeStatus,
  SpecialistAgentSummary,
  SubsystemState,
  SystemNotification,
  SystemStatusReport,
  TaskItem,
  UnifiedCommandResponse,
  UserConfig,
  VaultMemoryItem,
  VisualResponsePayload,
} from '../types/database';
import { audioService } from '../services/audio';
import { getMoodMeta } from '../config/themes';
import { useTheme } from '../contexts/ThemeContext';
import { intelligenceApi } from '../services/intelligenceApi';
import { evolutionApi } from '../services/evolutionApi';
import { osModulesApi } from '../services/osModulesApi';
import { orchestratorApi } from '../services/orchestratorApi';
import { studioApi } from '../services/studioApi';
import { masterControlApi } from '../services/masterControlApi';
import { SHEIKH_WELCOME_GREETING } from '../services/storage';
import { badgeStyleClass, mapSubsystemToBadge, RealConnectionBadgeState } from '../components/HeaderHUD';

interface CommandCenterViewProps {
  userConfig: UserConfig;
  aiMood?: AIExpressionMood;
  orbState: AIOrbState;
  setOrbState: (state: AIOrbState) => void;
  audioLevel?: number;
  frequencyData?: Uint8Array | null;
  isListening: boolean;
  onToggleVoice: () => void;
  tasks: TaskItem[];
  agents: AIAgent[];
  memories?: MemoryItem[];
  vaultMemories?: VaultMemoryItem[];
  vaultApprovedCount?: number;
  vaultPendingCount?: number;
  knowledgeDocs?: KnowledgeDoc[];
  isAuthenticated?: boolean;
  getIdToken?: () => Promise<string | null>;
  routines?: AutomationRoutine[];
  researchDossiers?: ResearchDossier[];
  notifications?: SystemNotification[];
  workspaceAuthorized?: boolean;
  workspaceAccessToken?: string | null;
  systemStatus?: SystemStatusReport | null;
  systemStatusLoading?: boolean;
  systemStatusError?: boolean;
  onRefreshSystemStatus?: () => void;
  onNavigate: (tab: NavigationTab) => void;
  onOpenNotifications?: () => void;
  onSendExecutivePrompt: (prompt: string) => void;
  onTriggerRoutine: (routineName: string) => void;
  onLaunchUniversalSearch?: (query: string) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
  onConfigPatch?: (patch: Partial<UserConfig>) => void;
  onSaveLocalKnowledgeDoc?: (doc: KnowledgeDoc) => void;
  onUpdateLocalMemory?: (item: MemoryItem) => void;
  onDeleteLocalMemory?: (id: string) => void;
  onUpdateVaultMemory?: (id: number, updates: { title?: string; content?: string }) => Promise<void>;
  onDeleteVaultMemory?: (id: number) => Promise<void>;
  masterControlState?: MasterControlState;
  customAgents?: CustomAgentRecord[];
  onMasterControlUpdated?: () => Promise<void> | void;
}

const COMMAND_SUGGESTIONS = [
  'Create a futuristic titanium AI emblem artwork',
  'Chart quarterly global AI adoption & productivity growth',
  'Map route from Dubai to Abu Dhabi',
  'Research latest robotics & AI breakthroughs with sources',
  'Build an interactive dark-mode ROI calculator widget',
];

export const CommandCenterView: React.FC<CommandCenterViewProps> = ({
  userConfig,
  aiMood = 'confident',
  orbState,
  setOrbState,
  audioLevel = 0,
  frequencyData = null,
  isListening,
  onToggleVoice,
  tasks,
  memories = [],
  vaultMemories = [],
  vaultApprovedCount = 0,
  vaultPendingCount = 0,
  knowledgeDocs = [],
  isAuthenticated = false,
  getIdToken,
  routines = [],
  researchDossiers = [],
  notifications = [],
  workspaceAuthorized = false,
  workspaceAccessToken = null,
  systemStatus = null,
  systemStatusLoading = false,
  systemStatusError = false,
  onRefreshSystemStatus,
  onNavigate,
  onOpenNotifications,
  onSendExecutivePrompt,
  onLaunchUniversalSearch,
  onNotify,
  onConfigPatch,
  onSaveLocalKnowledgeDoc,
  onUpdateLocalMemory,
  onDeleteLocalMemory,
  onUpdateVaultMemory,
  onDeleteVaultMemory,
  masterControlState,
  customAgents = [],
  onMasterControlUpdated,
}) => {
  const [promptText, setPromptText] = useState('');
  const [commandMode, setCommandMode] = useState<'visual' | 'unified' | 'chat'>('visual');
  const [executingUnified, setExecutingUnified] = useState(false);
  const [executionStage, setExecutionStage] = useState('');
  const [visualResult, setVisualResult] = useState<VisualResponsePayload | null>(null);
  const [waveTrigger, setWaveTrigger] = useState(0);
  const [reducedMotion, setReducedMotion] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'true'
  );
  const [unifiedResult, setUnifiedResult] = useState<UnifiedCommandResponse | null>(null);
  const [masterResult, setMasterResult] = useState<MasterControlCommandResponse | null>(null);
  const [pendingProposal, setPendingProposal] = useState<MasterControlProposal | null>(null);
  const [approvingProposal, setApprovingProposal] = useState(false);
  const [localSavedTitle, setLocalSavedTitle] = useState<string | null>(null);
  const [followUpText, setFollowUpText] = useState('');
  const [confirmingAction, setConfirmingAction] = useState(false);
  const [actionOutcomeMsg, setActionOutcomeMsg] = useState<string | null>(null);

  // Image attachment state for Global Command Bar
  const [stagedImage, setStagedImage] = useState<{ file: File; previewUrl: string } | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Live backend panel states
  const [missions, setMissions] = useState<ProjectMission[]>([]);
  const [missionsLoading, setMissionsLoading] = useState(true);
  const [missionsError, setMissionsError] = useState<string | null>(null);

  const [catalogAgents, setCatalogAgents] = useState<SpecialistAgentSummary[]>([]);
  const [orchestratorTasks, setOrchestratorTasks] = useState<OrchestratorTask[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsError, setAgentsError] = useState<string | null>(null);

  const [calendarEvents, setCalendarEvents] = useState<Array<{ id: string; summary: string; start: string; end: string }>>([]);
  const [habits, setHabits] = useState<HabitItem[]>([]);
  const [lifeLoading, setLifeLoading] = useState(true);

  const [liveIntel, setLiveIntel] = useState<LiveIntelResponse | null>(null);
  const [liveIntelLoading, setLiveIntelLoading] = useState(true);
  const [liveIntelTopic, setLiveIntelTopic] = useState('');
  const [topicResults, setTopicResults] = useState<Array<{ title: string; url: string; source: string; date?: string | null; thumb?: string | null }> | null>(null);
  const [topicLoading, setTopicLoading] = useState(false);

  const [twinProfile, setTwinProfile] = useState<DigitalTwinProfile | null>(null);
  const [platformStatus, setPlatformStatus] = useState<ExtendedPlatformStatus | null>(null);
  const [smartHomeStatus, setSmartHomeStatus] = useState<SmartHomeStatus | null>(null);

  // Inline Memory Edit State
  const [editingMemoryId, setEditingMemoryId] = useState<string | number | null>(null);
  const [editMemoryTitle, setEditMemoryTitle] = useState('');
  const [editMemoryContent, setEditMemoryContent] = useState('');
  const [memoryBusy, setMemoryBusy] = useState(false);

  const { setThemePreset, setThemeMode, applyVoiceAppearanceDirective } = useTheme();
  const moodMeta = getMoodMeta(aiMood);

  // Clean up object URLs
  useEffect(() => {
    return () => {
      if (stagedImage?.previewUrl) {
        URL.revokeObjectURL(stagedImage.previewUrl);
      }
    };
  }, [stagedImage?.previewUrl]);

  // Fetch live operational data for dashboard panels
  const loadDashboardTelemetry = async () => {
    setMissionsLoading(true);
    setAgentsLoading(true);
    setLifeLoading(true);
    setLiveIntelLoading(true);

    const missionsPromise = osModulesApi
      .listMissions()
      .then((res) => {
        setMissions(res.missions || []);
        setMissionsError(null);
      })
      .catch((err) => setMissionsError(err?.message || 'Unable to load missions'))
      .finally(() => setMissionsLoading(false));

    const catalogPromise = orchestratorApi
      .getCatalog()
      .then((res) => {
        setCatalogAgents(res.agents || []);
        setAgentsError(null);
      })
      .catch((err) => setAgentsError(err?.message || 'Unable to load agent catalog'));

    const workspacePromise =
      isAuthenticated && getIdToken
        ? getIdToken()
            .then((tok) => (tok ? orchestratorApi.getWorkspace(tok) : null))
            .then((ws) => {
              if (ws?.tasks) setOrchestratorTasks(ws.tasks);
            })
            .catch(() => {})
        : Promise.resolve();

    Promise.all([catalogPromise, workspacePromise]).finally(() => setAgentsLoading(false));

    const lifePromise = osModulesApi
      .getLifeOverview(workspaceAccessToken)
      .then((res) => {
        setCalendarEvents(res.calendarEvents || []);
        setHabits(res.habits || []);
      })
      .catch(() => {})
      .finally(() => setLifeLoading(false));

    const intelPromise = osModulesApi
      .getLiveIntelligence('London')
      .then((res) => setLiveIntel(res))
      .catch(() => {})
      .finally(() => setLiveIntelLoading(false));

    const twinPromise = osModulesApi
      .getTwin()
      .then((res) => setTwinProfile(res.profile))
      .catch(() => {});

    const platformsPromise = intelligenceApi
      .getExtendedPlatformStatus(workspaceAccessToken)
      .then((res) => setPlatformStatus(res))
      .catch(() => {});

    const smartHomePromise = osModulesApi
      .getSmartHomeStatus()
      .then((res) => setSmartHomeStatus(res))
      .catch(() => {});

    await Promise.allSettled([
      missionsPromise,
      lifePromise,
      intelPromise,
      twinPromise,
      platformsPromise,
      smartHomePromise,
    ]);
  };

  useEffect(() => {
    loadDashboardTelemetry();
  }, [isAuthenticated, workspaceAccessToken]);

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (stagedImage?.previewUrl) URL.revokeObjectURL(stagedImage.previewUrl);
    setStagedImage({ file, previewUrl: URL.createObjectURL(file) });
    audioService.playClick();
  };

  const clearStagedImage = () => {
    if (stagedImage?.previewUrl) URL.revokeObjectURL(stagedImage.previewUrl);
    setStagedImage(null);
    if (imageInputRef.current) imageInputRef.current.value = '';
  };

  const handlePromptSubmit = async (
    e?: React.FormEvent,
    overridePrompt?: string,
    explicitPreviousContext?: string
  ) => {
    if (e) e.preventDefault();
    const rawText = (overridePrompt !== undefined ? overridePrompt : promptText).trim();
    if (!rawText && !stagedImage) return;
    audioService.playClick();

    // Handle staged image upload via real Multimodal Vision API
    if (stagedImage) {
      setExecutingUnified(true);
      setLocalSavedTitle(null);
      setActionOutcomeMsg(null);
      setExecutionStage(`Inspecting attached image (${stagedImage.file.name}) with Gemini Vision...`);
      setOrbState('executing');
      try {
        const visionPrompt = rawText || 'Analyze this image thoroughly, extract key facts, text, and actionable insights.';
        const visionRes = await studioApi.analyzeMultimodal({
          taskType: 'visual_qa',
          prompt: visionPrompt,
          files: [stagedImage.file],
        });

        setUnifiedResult({
          intent: 'unified_research_workflow',
          topic: stagedImage.file.name,
          summaryMarkdown: visionRes.answerMarkdown,
          verificationPassed: true,
          agentsInvolved: [{ slug: 'vision', name: 'Vision Agent', role: 'Visual & UI Understanding' }],
          steps: [
            {
              id: 'vision',
              label: 'Multimodal Image Inspection',
              status: 'completed',
              agentSlug: 'vision',
              riskTier: 'LOW RISK',
              detail: `${visionRes.modelUsed} analyzed ${stagedImage.file.name} in ${visionRes.latencyMs}ms.`,
            },
          ],
          recommendedTab: 'multimodal',
        });
        clearStagedImage();
        if (overridePrompt === undefined) setPromptText('');
        audioService.playSuccess();
        onNotify?.('Vision Analysis Complete', `Analyzed ${stagedImage.file.name}`, 'success');
      } catch (err: any) {
        onNotify?.('Vision Analysis Error', err?.message || 'Unable to analyze attached image.', 'alert');
      } finally {
        setExecutingUnified(false);
        setExecutionStage('');
        setOrbState('idle');
      }
      return;
    }

    // Check Master Control Natural-Language Customization / Control Engine first
    try {
      const mcRes = await masterControlApi.executeCommand(rawText);
      if (mcRes.matched) {
        if (overridePrompt === undefined) setPromptText('');
        setUnifiedResult(null);
        setMasterResult(mcRes);
        setPendingProposal(mcRes.pendingProposal || null);
        if (mcRes.userConfigPatch && onConfigPatch) {
          onConfigPatch(mcRes.userConfigPatch);
        }
        await onMasterControlUpdated?.();
        audioService.playSuccess();
        onNotify?.(
          mcRes.requiresApproval ? 'Redesign Preview Ready' : 'Master Control Applied',
          mcRes.summary,
          'success'
        );
        return;
      }
    } catch {
      // Fall through cleanly to normal appearance / unified command handler
    }

    // Fallback check for lightweight client appearance directives
    const appearanceMatch = applyVoiceAppearanceDirective(rawText, onConfigPatch);
    if (appearanceMatch.matched) {
      audioService.playSuccess();
      setMasterResult(null);
      setPendingProposal(null);
      setLocalSavedTitle(null);
      setActionOutcomeMsg(null);
      setUnifiedResult({
        intent: 'appearance_control',
        summaryMarkdown: appearanceMatch.summary || 'Interface appearance updated.',
        appearanceAction: appearanceMatch,
        verificationPassed: true,
        agentsInvolved: [{ slug: 'executive', name: 'Executive Coordinator', role: 'Orchestration' }],
        steps: [
          {
            id: 'appearance',
            label: 'Appearance Directive',
            status: 'completed',
            agentSlug: 'executive',
            riskTier: 'LOW RISK',
            detail: appearanceMatch.summary || 'Theme settings applied.',
          },
        ],
      });
      onNotify?.('Appearance Updated', appearanceMatch.summary || 'Theme applied.', 'success');
      if (overridePrompt === undefined) setPromptText('');
      return;
    }

    if (commandMode === 'visual' && !explicitPreviousContext) {
      setExecutingUnified(true);
      setUnifiedResult(null);
      setMasterResult(null);
      setLocalSavedTitle(null);
      setActionOutcomeMsg(null);
      setExecutionStage('Routing directive through Visual AI Engine (Artwork, Charts, Maps, Search & Code)...');
      setOrbState('thinking');
      try {
        const { visual: res } = await evolutionApi.generateVisualResponse(rawText);
        setVisualResult(res);
        setWaveTrigger((n) => n + 1);
        audioService.playSuccess();
        onNotify?.('Visual Output Ready', res.headline || 'Interactive response rendered.', 'success');
        if (overridePrompt === undefined) setPromptText('');
      } catch (err: any) {
        onNotify?.('Visual AI Error', err?.message || 'Falling back to Unified Intelligence.', 'alert');
        onSendExecutivePrompt(rawText);
      } finally {
        setExecutingUnified(false);
        setExecutionStage('');
        setOrbState('idle');
      }
      return;
    }

    if (commandMode === 'unified') {
      setExecutingUnified(true);
      setVisualResult(null);
      setLocalSavedTitle(null);
      setActionOutcomeMsg(null);
      setExecutionStage('Coordinating specialist agents, search grounding, & safety gates...');
      setOrbState('executing');
      try {
        const res = await intelligenceApi.executeUnifiedCommand({
          command: rawText,
          previousContext: explicitPreviousContext,
          source: 'text',
          googleAccessToken: workspaceAccessToken,
        });
        setUnifiedResult(res);
        setFollowUpText('');

        if (userConfig.autoDetectMood !== false && res.mood?.mood) {
          onConfigPatch?.({ aiMood: res.mood.mood });
        }

        if (res.intent === 'appearance_control') {
          if (res.appearanceAction?.themePreset) setThemePreset(res.appearanceAction.themePreset);
          if (res.appearanceAction?.mode) setThemeMode(res.appearanceAction.mode);
          onNotify?.('Appearance Updated', res.summaryMarkdown || 'Theme updated.', 'success');
        } else if (res.wantsSaveToVault && !res.savedDocument && onSaveLocalKnowledgeDoc) {
          const docTitle = `Brief: ${(res.topic || rawText).slice(0, 72)}`;
          const citationsBlock = (res.searchResponse?.results || [])
            .slice(0, 10)
            .map((r, idx) => `${idx + 1}. [${r.title}](${r.url}) — ${r.platformLabel}`)
            .join('\n');
          const fullContent = [
            res.summaryMarkdown || res.searchResponse?.aiSynthesisMarkdown || '',
            res.comparison?.summaryMarkdown ? `\n\n### Source Comparison\n${res.comparison.summaryMarkdown}` : '',
            citationsBlock ? `\n\n### Citations\n${citationsBlock}` : '',
          ]
            .filter(Boolean)
            .join('');

          onSaveLocalKnowledgeDoc({
            id: `kb_${Date.now()}`,
            title: docTitle,
            category: 'Intelligence',
            snippet: (res.summaryMarkdown || '').slice(0, 160),
            content: fullContent,
            fileSize: `${Math.max(1, Math.round(fullContent.length / 1024))} KB`,
            updatedAt: new Date().toISOString().split('T')[0],
            tags: res.searchResponse?.platformsRequested || ['unified'],
          });
          setLocalSavedTitle(docTitle);
          onNotify?.('Saved to Knowledge Vault', `"${docTitle}" archived in Knowledge Vault.`, 'success');
        } else if (res.mission) {
          osModulesApi.listMissions().then((m) => setMissions(m.missions || [])).catch(() => {});
          onNotify?.('Mission Created', res.mission.title, 'success');
        } else if (res.createdReminder) {
          onNotify?.('Reminder Scheduled', res.createdReminder.title, 'success');
        } else if (res.generatedFiles && res.generatedFiles.length > 0) {
          onNotify?.('Deliverable Ready', `Generated ${res.generatedFiles[0].fileName}`, 'success');
        } else if (res.pendingApproval) {
          onNotify?.('Approval Required', res.pendingApproval.summary, 'info');
        }

        audioService.playSuccess();
        if (overridePrompt === undefined && !explicitPreviousContext) setPromptText('');
      } catch {
        onSendExecutivePrompt(rawText);
        if (overridePrompt === undefined) setPromptText('');
      } finally {
        setExecutingUnified(false);
        setExecutionStage('');
        setOrbState('idle');
      }
      return;
    }

    onSendExecutivePrompt(rawText);
    if (overridePrompt === undefined) setPromptText('');
  };

  const handleApprovePendingAction = async () => {
    if (!unifiedResult?.pendingApproval || confirmingAction) return;
    setConfirmingAction(true);
    setOrbState('executing');
    try {
      const { result } = await intelligenceApi.confirmUnifiedCommandAction({
        toolName: unifiedResult.pendingApproval.toolName,
        proposedArgs: unifiedResult.pendingApproval.proposedArgs,
        googleAccessToken: workspaceAccessToken,
      });
      setActionOutcomeMsg(
        result.summary || (result.success ? 'Action completed successfully.' : result.error || 'Action could not complete.')
      );
      setUnifiedResult((prev) => (prev ? { ...prev, pendingApproval: undefined } : prev));
      if (result.success) {
        audioService.playSuccess();
        onNotify?.('Confirmed Action Executed', result.summary, 'success');
      } else {
        onNotify?.('Action Notice', result.summary || result.error || 'Action blocked by missing credentials.', 'alert');
      }
    } catch (err: any) {
      setActionOutcomeMsg(err?.message || 'Failed to execute confirmed action.');
      onNotify?.('Execution Error', err?.message || 'Action execution failed.', 'alert');
    } finally {
      setConfirmingAction(false);
      setOrbState('idle');
    }
  };

  const handleRejectPendingAction = () => {
    setActionOutcomeMsg('External action cancelled — zero changes were executed.');
    setUnifiedResult((prev) => (prev ? { ...prev, pendingApproval: undefined } : prev));
    onNotify?.('Action Cancelled', 'Rejected proposed external write action.', 'info');
  };

  const handleTopicSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = liveIntelTopic.trim();
    if (!q) {
      setTopicResults(null);
      return;
    }
    setTopicLoading(true);
    try {
      const res = await intelligenceApi.runUniversalSearch({
        query: q,
        platforms: ['news', 'google', 'reddit', 'wikipedia'],
        limitPerPlatform: 2,
      });
      setTopicResults(
        (res.results || []).slice(0, 5).map((r) => ({
          title: r.title,
          url: r.url,
          source: r.platformLabel || r.sourceName,
          date: r.publishedAt || null,
          thumb: r.thumbnailUrl || null,
        }))
      );
    } catch {
      onNotify?.('Live Search Unavailable', 'Unable to fetch live topic feed right now.', 'alert');
    } finally {
      setTopicLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // System Status & Health Calculations (Zero fabricated telemetry)
  // ---------------------------------------------------------------------------
  const subsystemOrder: Array<{ id: string; label: string }> = [
    { id: 'gemini_core', label: 'Gemini AI Core' },
    { id: 'vector_memory', label: 'Memory System' },
    { id: 'agent_engine', label: 'Agent Framework' },
    { id: 'cloud_firestore', label: 'Database' },
    { id: 'gemini_live_voice', label: 'Voice Interface' },
    { id: 'automation_scheduler', label: 'Automation Engine' },
  ];

  const systemRows = subsystemOrder.map((spec) => {
    const found = systemStatus?.subsystems.find((s) => s.id === spec.id);
    const badge: RealConnectionBadgeState = mapSubsystemToBadge(
      found?.status as SubsystemState | undefined,
      systemStatusLoading,
      systemStatusError
    );
    return {
      ...spec,
      badge,
      detail: found?.detail || (systemStatusLoading ? 'Probing subsystem...' : 'Awaiting diagnostic telemetry'),
      latencyMs: found?.latencyMs,
    };
  });

  const monitoredTotal = systemStatus?.subsystems.length || 0;
  const monitoredOnline = systemStatus?.subsystems.filter((s) => s.status === 'online').length || 0;
  const healthPercent =
    systemStatus && monitoredTotal > 0 ? Math.round((monitoredOnline / monitoredTotal) * 100) : null;

  // Quick Insights metrics from real sources
  const activeProjectsCount = missions.filter((m) =>
    ['running', 'planned', 'paused', 'awaiting_approval'].includes(m.status)
  ).length;
  const runningAgentsCount = orchestratorTasks.filter((t) =>
    ['running', 'planned', 'awaiting_approval'].includes(t.status)
  ).length;
  const activeRoutinesCount = routines.filter((r) => r.enabled).length;

  // Current active or most recent mission
  const currentMission = useMemo(() => {
    if (missions.length === 0) return null;
    return (
      missions.find((m) => ['running', 'awaiting_approval', 'planned'].includes(m.status)) ||
      missions[0]
    );
  }, [missions]);

  // Memory cards to inspect/edit/delete
  const displayedMemories = isAuthenticated
    ? vaultMemories.slice(0, 4).map((m) => ({
        key: `v_${m.id}`,
        id: m.id,
        isVault: true as const,
        title: m.title,
        content: m.content,
        category: m.category,
      }))
    : memories.slice(0, 4).map((m) => ({
        key: `l_${m.id}`,
        id: m.id,
        isVault: false as const,
        title: m.title,
        content: m.content,
        category: m.category,
      }));

  const saveMemoryEdit = async (item: (typeof displayedMemories)[number]) => {
    if (!editMemoryTitle.trim() || !editMemoryContent.trim()) return;
    setMemoryBusy(true);
    try {
      if (item.isVault && onUpdateVaultMemory) {
        await onUpdateVaultMemory(item.id, {
          title: editMemoryTitle.trim(),
          content: editMemoryContent.trim(),
        });
      } else if (!item.isVault && onUpdateLocalMemory) {
        const existing = memories.find((m) => m.id === item.id);
        if (existing) {
          onUpdateLocalMemory({
            ...existing,
            title: editMemoryTitle.trim(),
            content: editMemoryContent.trim(),
            lastAccessed: 'Just now',
          });
        }
      }
      setEditingMemoryId(null);
      audioService.playSuccess();
      onNotify?.('Memory Updated', 'Personalization record updated.', 'success');
    } catch (err: any) {
      onNotify?.('Update Failed', err?.message || 'Unable to update memory.', 'alert');
    } finally {
      setMemoryBusy(false);
    }
  };

  const removeMemoryItem = async (item: (typeof displayedMemories)[number]) => {
    setMemoryBusy(true);
    try {
      if (item.isVault && onDeleteVaultMemory) {
        await onDeleteVaultMemory(item.id);
      } else if (!item.isVault && onDeleteLocalMemory) {
        onDeleteLocalMemory(item.id);
      }
      audioService.playClick();
    } catch (err: any) {
      onNotify?.('Delete Failed', err?.message || 'Unable to delete memory.', 'alert');
    } finally {
      setMemoryBusy(false);
    }
  };

  const welcomeLines = (userConfig.welcomeGreeting || SHEIKH_WELCOME_GREETING)
    .split('\n')
    .filter((l) => l.trim().length > 0);

  // Quick Action Cards (7 operational pillars)
  const quickActionModules: Array<{
    tab: NavigationTab;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
  }> = [
    { tab: 'research', title: 'Research & Analyze', subtitle: 'Deep Web Dossiers', icon: <Compass size={17} /> },
    { tab: 'multimodal', title: 'Create Content', subtitle: 'SVG, Slides & Copy', icon: <Sparkles size={17} /> },
    { tab: 'coding', title: 'Build & Code', subtitle: 'Architecture & Debug', icon: <Code2 size={17} /> },
    { tab: 'automation', title: 'Automate Tasks', subtitle: 'Schedules & Workflows', icon: <Zap size={17} /> },
    { tab: 'life', title: 'Manage My Day', subtitle: 'Schedule & Habits', icon: <CalendarClock size={17} /> },
    { tab: 'computer', title: 'Control Computer', subtitle: 'Browser Automation', icon: <Monitor size={17} /> },
    { tab: 'smarthome', title: 'Smart Home', subtitle: 'Home Assistant IoT', icon: <Home size={17} /> },
  ];

  // Connected Platforms (Verified real backend states)
  const gmailSub = systemStatus?.subsystems.find((s) => s.id === 'gmail_oauth');
  const calendarSub = systemStatus?.subsystems.find((s) => s.id === 'calendar_oauth');
  const igBusinessConnected = Boolean(
    platformStatus?.meta.connected && platformStatus.meta.pages?.some((p) => p.instagramBusinessId)
  );

  const platformCards: Array<{
    name: string;
    status: string;
    ok: boolean;
    tab: NavigationTab;
    icon: React.ReactNode;
  }> = [
    {
      name: 'Google Search',
      status: platformStatus?.googleSearchGrounding.available ? 'ONLINE' : 'UNCONFIGURED',
      ok: Boolean(platformStatus?.googleSearchGrounding.available),
      tab: 'search',
      icon: <Search size={16} className="text-[var(--sheikh-accent)]" />,
    },
    {
      name: 'YouTube',
      status: platformStatus?.youtube.apiKeyConfigured
        ? 'API v3 CONNECTED'
        : platformStatus
        ? 'OEMBED READY'
        : 'CHECKING',
      ok: Boolean(platformStatus),
      tab: 'youtube',
      icon: <Youtube size={16} className="text-rose-400" />,
    },
    {
      name: 'Facebook',
      status: platformStatus?.meta.connected ? 'CONNECTED' : 'AUTH REQUIRED',
      ok: Boolean(platformStatus?.meta.connected),
      tab: 'social',
      icon: <Share2 size={16} className={platformStatus?.meta.connected ? 'text-blue-400' : 'text-amber-400'} />,
    },
    {
      name: 'Instagram',
      status: igBusinessConnected ? 'CONNECTED' : 'AUTH REQUIRED',
      ok: igBusinessConnected,
      tab: 'social',
      icon: <Share2 size={16} className={igBusinessConnected ? 'text-pink-400' : 'text-amber-400'} />,
    },
    {
      name: 'Gmail',
      status: gmailSub?.status === 'online' || workspaceAuthorized ? 'CONNECTED' : 'NOT CONNECTED',
      ok: gmailSub?.status === 'online' || workspaceAuthorized,
      tab: 'connections',
      icon: <Mail size={16} className={gmailSub?.status === 'online' || workspaceAuthorized ? 'text-emerald-400' : 'text-amber-400'} />,
    },
    {
      name: 'Google Calendar',
      status: calendarSub?.status === 'online' || workspaceAuthorized ? 'CONNECTED' : 'NOT CONNECTED',
      ok: calendarSub?.status === 'online' || workspaceAuthorized,
      tab: 'connections',
      icon: <Calendar size={16} className={calendarSub?.status === 'online' || workspaceAuthorized ? 'text-emerald-400' : 'text-amber-400'} />,
    },
    {
      name: 'Home Assistant',
      status: smartHomeStatus?.connected ? 'CONNECTED' : smartHomeStatus?.configured ? 'OFFLINE' : 'UNCONFIGURED',
      ok: Boolean(smartHomeStatus?.connected),
      tab: 'smarthome',
      icon: <Home size={16} className={smartHomeStatus?.connected ? 'text-emerald-400' : 'text-amber-400'} />,
    },
  ];

  // Circle SVG parameters for System Health Gauge
  const circleRadius = 42;
  const circleCircumference = 2 * Math.PI * circleRadius;
  const strokeDashoffset =
    healthPercent !== null ? circleCircumference * (1 - healthPercent / 100) : circleCircumference;

  const isCenteredLayout = masterControlState?.visual.layoutPreset === 'centered_avatar';
  const assistantDisplayName = masterControlState?.personalization.assistantName || 'SHEIKH AI';
  const enabledWidgetIds = new Set(
    (masterControlState?.visual.widgets || [])
      .filter((w) => w.enabled)
      .map((w) => w.id)
  );
  const disabledModuleSet = new Set(masterControlState?.visual.disabledModules || []);
  const showFinanceWidget = enabledWidgetIds.has('finance') && !disabledModuleSet.has('finance');
  const showWeatherWidget = enabledWidgetIds.has('weather');
  const showHabitsWidget = enabledWidgetIds.has('habits');
  const showResearchWidget = enabledWidgetIds.has('research');
  const showLiveIntelPanel = !masterControlState || enabledWidgetIds.has('live_intel');
  const showMemoryPanel = !masterControlState || enabledWidgetIds.has('memory');
  const showQuickActions = !masterControlState || enabledWidgetIds.has('quick_actions');

  return (
    <div className="space-y-6 pb-20 lg:pb-12">
      {/* Authority Kill-Switch Notice Banner */}
      {(masterControlState?.authority.globalPaused ||
        masterControlState?.authority.automationsDisabled ||
        masterControlState?.authority.agentsPaused) && (
        <div className="p-3.5 rounded-xl bg-rose-950/35 border border-rose-500/45 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-rose-200">
            <ShieldAlert size={16} className="text-rose-400 shrink-0" />
            <span>
              <strong>Authority Safety Override Active:</strong>{' '}
              {[
                masterControlState.authority.globalPaused && 'Global Pause',
                masterControlState.authority.automationsDisabled && 'All Automations Disabled',
                masterControlState.authority.agentsPaused && 'All Agents Paused',
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('master_control')}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-100 font-mono hover:bg-rose-500/30 flex items-center gap-1.5"
          >
            <Sliders size={12} />
            <span>Manage in Master Control</span>
          </button>
        </div>
      )}

      {/* 1. CINEMATIC 3-COLUMN HOLOGRAPHIC COMMAND ROOM */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* LEFT FLOATING HOLOGRAPHIC HUD: ACTIVE TASKS, MISSIONS & AGENT ACTIVITY */}
        {!isCenteredLayout && (
          <div className="xl:col-span-3 titanium-panel p-4 rounded-2xl flex flex-col justify-between space-y-4 border-sky-400/20 relative overflow-hidden">
            <div className="absolute -top-10 -left-10 w-36 h-36 rounded-full bg-sky-500/10 blur-2xl pointer-events-none" />
            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--sheikh-border)] pb-2.5">
                <div className="flex items-center gap-2">
                  <Target size={15} className="text-[var(--sheikh-accent)]" />
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--sheikh-text-strong)]">
                      Live Operations HUD
                    </h3>
                    <p className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                      Missions · Tasks · Agents
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('missions')}
                  className="text-[10px] font-mono text-[var(--sheikh-accent)] hover:underline"
                >
                  Open →
                </button>
              </div>

              {/* Active Tasks Snapshot */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--sheikh-text-muted)]">
                  <span>Active Tasks ({tasks.filter((t) => t.status !== 'completed').length})</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="text-[var(--sheikh-accent)] hover:underline"
                  >
                    Manage
                  </button>
                </div>
                {tasks.filter((t) => t.status !== 'completed').length === 0 ? (
                  <div className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[11px] text-[var(--sheikh-text-muted)]">
                    No open tasks queued. Create one via command bar or Tasks.
                  </div>
                ) : (
                  tasks
                    .filter((t) => t.status !== 'completed')
                    .slice(0, 3)
                    .map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onNavigate('tasks')}
                        className="w-full text-left p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/45 transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[var(--sheikh-text-strong)] truncate">
                            {t.title}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                            {t.priority} · {t.status}
                          </div>
                        </div>
                        <ArrowRight size={12} className="text-[var(--sheikh-accent)] shrink-0" />
                      </button>
                    ))
                )}
              </div>

              {/* Active Mission Spotlight */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--sheikh-text-muted)]">
                  <span>Mission Autopilot</span>
                  <span className="tabular-nums text-[var(--sheikh-accent)]">{missions.length} total</span>
                </div>
                {currentMission ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('missions')}
                    className="w-full text-left p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/30 hover:border-[var(--sheikh-accent)]/60 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate">
                        {currentMission.title}
                      </span>
                      <span className="text-[9px] font-mono uppercase text-amber-300 shrink-0">
                        {currentMission.status}
                      </span>
                    </div>
                    <div className="text-[10px] text-[var(--sheikh-text-muted)] line-clamp-2">
                      {currentMission.objective}
                    </div>
                  </button>
                ) : (
                  <div className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[11px] text-[var(--sheikh-text-muted)]">
                    No active missions yet. Launch one in Mission Autopilot.
                  </div>
                )}
              </div>

              {/* Specialist Agent Activity */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--sheikh-text-muted)]">
                  <span>Agent Workspaces</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('intelligence_hub')}
                    className="text-[var(--sheikh-accent)] hover:underline"
                  >
                    All 22 Modules
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { label: 'Research', tab: 'intelligence_hub' as NavigationTab, count: researchDossiers.length },
                    { label: 'Creative', tab: 'multimodal' as NavigationTab, count: 'Studio' },
                    { label: '3D Room', tab: 'spatial_command' as NavigationTab, count: 'WebGL' },
                    { label: 'Coding Lab', tab: 'coding' as NavigationTab, count: 'Live' },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        audioService.playClick();
                        onNavigate(item.tab);
                      }}
                      className="p-2 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/50 text-left transition-colors"
                    >
                      <div className="text-[11px] font-semibold text-[var(--sheikh-text-strong)] truncate">
                        {item.label}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--sheikh-accent)]">{item.count}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('intelligence_hub')}
              className="relative z-10 w-full py-2 px-3 rounded-xl bg-[var(--sheikh-accent)]/12 border border-[var(--sheikh-accent)]/35 hover:bg-[var(--sheikh-accent)]/20 text-xs font-mono text-[var(--sheikh-accent)] flex items-center justify-center gap-1.5 transition-colors"
            >
              <Layers size={13} />
              <span>Open 22 Intelligence Modules</span>
            </button>
          </div>
        )}

        {/* CENTER HOLOGRAPHIC 3D ROBOT STAGE + VOICE WAVEFORM + VISUAL COMMAND BAR */}
        <div className={`${isCenteredLayout ? 'xl:col-span-12' : 'xl:col-span-6'} relative rounded-2xl holo-stage p-5 md:p-6 overflow-hidden flex flex-col justify-between`}>
          <div className="absolute inset-0 tech-grid opacity-30 pointer-events-none" />
          <div
            className="absolute -top-12 right-8 w-80 h-80 rounded-full blur-3xl pointer-events-none"
            style={{ background: 'radial-gradient(circle, rgba(var(--sheikh-accent-rgb), 0.18), transparent 70%)' }}
          />
          <div
            className="absolute -bottom-16 left-8 w-64 h-64 rounded-full blur-3xl pointer-events-none"
            style={{ background: 'radial-gradient(circle, rgba(212, 175, 55, 0.10), transparent 70%)' }}
          />

          <div className="relative z-10 flex flex-col items-center text-center">
            {/* Brand & Mood Strip */}
            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono text-[var(--sheikh-accent)] mb-1">
              <span className="font-semibold tracking-[0.16em]">{assistantDisplayName}</span>
              <span className="text-[var(--sheikh-text-muted)]">·</span>
              <span className="tracking-wider uppercase text-amber-300/90">
                Beyond Assistance. Into Intelligence.
              </span>
              <span className="text-[var(--sheikh-text-muted)]">·</span>
              <button
                type="button"
                onClick={() => onNavigate('personality')}
                className="hover:underline"
              >
                {moodMeta.label}
              </button>
            </div>

            {/* Central Living 3D Cartoon AI Robot Inside Holographic Orb */}
            <div className="my-1 flex justify-center">
              <AIOrb
                state={masterControlState?.avatar.forcedState || orbState}
                mood={aiMood}
                avatarConfig={masterControlState?.avatar}
                audioLevel={audioLevel}
                frequencyData={frequencyData}
                size={isCenteredLayout ? 330 : 295}
                waveTrigger={waveTrigger}
                onOrbClick={() => {
                  setWaveTrigger((n) => n + 1);
                  onToggleVoice();
                }}
                showStatusLabel
              />
            </div>

            {/* Interactive Robot Gesture, Expression & 3D Room Control Bar */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 mt-1 mb-2">
              <button
                type="button"
                onClick={() => {
                  audioService.playClick();
                  setWaveTrigger((n) => n + 1);
                }}
                className="px-2.5 py-1 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/60 text-[10px] font-mono text-[var(--sheikh-text)] hover:text-[var(--sheikh-accent)] inline-flex items-center gap-1 transition-colors"
                title="Trigger robot wave greeting"
              >
                <Hand size={11} />
                Wave
              </button>
              {(
                [
                  { label: 'Focus', mood: 'focused' as AIExpressionMood, state: 'thinking' as AIOrbState },
                  { label: 'Happy', mood: 'warm' as AIExpressionMood, state: 'celebrating' as AIOrbState },
                  { label: 'Alert', mood: 'analytical' as AIExpressionMood, state: 'alert' as AIOrbState },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    audioService.playClick();
                    onConfigPatch?.({ aiMood: preset.mood });
                    setOrbState(preset.state);
                    window.setTimeout(() => setOrbState('idle'), 2800);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/60 text-[10px] font-mono text-[var(--sheikh-text)] hover:text-[var(--sheikh-accent)] transition-colors"
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onNavigate('spatial_command')}
                className="px-2.5 py-1 rounded-lg bg-[var(--sheikh-accent)]/12 border border-[var(--sheikh-accent)]/40 hover:bg-[var(--sheikh-accent)]/20 text-[10px] font-mono text-[var(--sheikh-accent)] inline-flex items-center gap-1 transition-colors"
              >
                <Box size={11} />
                3D Room
              </button>
              <button
                type="button"
                onClick={() => onNavigate('global_intelligence')}
                className="px-2.5 py-1 rounded-lg bg-indigo-500/12 border border-indigo-400/35 hover:bg-indigo-500/20 text-[10px] font-mono text-indigo-200 inline-flex items-center gap-1 transition-colors"
              >
                <Globe size={11} />
                3D Globe
              </button>
              <button
                type="button"
                onClick={() => onNavigate('knowledge_brain')}
                className="px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-400/35 hover:bg-amber-500/20 text-[10px] font-mono text-amber-200 inline-flex items-center gap-1 transition-colors"
              >
                <Brain size={11} />
                3D Brain
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !reducedMotion;
                  setReducedMotion(next);
                  document.documentElement.dataset.reducedMotion = next ? 'true' : 'false';
                }}
                className={`px-2 py-1 rounded-lg border text-[10px] font-mono inline-flex items-center gap-1 transition-colors ${
                  reducedMotion
                    ? 'bg-amber-500/15 border-amber-400/45 text-amber-300'
                    : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)]'
                }`}
                title="Toggle reduced motion accessibility mode"
              >
                <Eye size={11} />
                {reducedMotion ? 'Motion: Reduced' : 'Motion: Full'}
              </button>
            </div>

            {/* Live Reactive Voice Waveform Bar */}
            <div className="w-full max-w-md mb-2 px-3 py-1.5 rounded-xl bg-[var(--sheikh-surface-solid)]/80 border border-[var(--sheikh-border)] flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  audioService.playClick();
                  onToggleVoice();
                }}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-semibold inline-flex items-center gap-1 shrink-0 transition-colors ${
                  isListening
                    ? 'bg-[var(--sheikh-accent)] text-slate-950'
                    : 'bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/25'
                }`}
              >
                <Mic size={11} />
                {isListening ? 'Listening' : 'Voice Live'}
              </button>
              <div className="flex-1 min-w-0">
                <VoiceWaveformVisualizer
                  active={
                    isListening ||
                    orbState === 'speaking' ||
                    orbState === 'thinking' ||
                    orbState === 'executing'
                  }
                  audioLevel={audioLevel}
                  frequencyData={frequencyData}
                  mode={
                    isListening
                      ? 'listening'
                      : orbState === 'speaking'
                      ? 'speaking'
                      : orbState === 'thinking' || orbState === 'executing'
                      ? 'thinking'
                      : 'idle'
                  }
                  height={24}
                />
              </div>
            </div>

            {/* Configurable Personalized Greeting */}
            <div className="max-w-xl mt-1 mb-3 space-y-0.5">
              <h2 className="text-lg md:text-xl font-bold tracking-tight text-[var(--sheikh-text-strong)]">
                {welcomeLines[0] || `Welcome, ${userConfig.name}.`}
              </h2>
              {welcomeLines.slice(1, 2).map((line, i) => (
                <p key={i} className="text-xs text-[var(--sheikh-text-muted)] leading-relaxed">
                  {line}
                </p>
              ))}
            </div>

            {/* Global Visual Command Bar */}
            <form onSubmit={(e) => handlePromptSubmit(e)} className="w-full max-w-2xl space-y-2.5 text-left">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--sheikh-text-muted)] px-1">
                <span>Universal Command Bar</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCommandMode('visual')}
                    className={commandMode === 'visual' ? 'text-[var(--sheikh-accent)] font-semibold' : 'hover:text-[var(--sheikh-text)]'}
                  >
                    Visual AI
                  </button>
                  <span>/</span>
                  <button
                    type="button"
                    onClick={() => setCommandMode('unified')}
                    className={commandMode === 'unified' ? 'text-[var(--sheikh-accent)] font-semibold' : 'hover:text-[var(--sheikh-text)]'}
                  >
                    Unified OS
                  </button>
                  <span>/</span>
                  <button
                    type="button"
                    onClick={() => setCommandMode('chat')}
                    className={commandMode === 'chat' ? 'text-[var(--sheikh-accent)] font-semibold' : 'hover:text-[var(--sheikh-text)]'}
                  >
                    AI Chat
                  </button>
                </div>
              </div>

              {stagedImage && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/40 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={stagedImage.previewUrl}
                      alt={stagedImage.file.name}
                      className="w-8 h-8 rounded object-cover border border-[var(--sheikh-border)]"
                    />
                    <div className="min-w-0">
                      <div className="text-[var(--sheikh-text-strong)] font-medium truncate">
                        {stagedImage.file.name}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--sheikh-accent)]">
                        Ready for Gemini Vision Inspection
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearStagedImage}
                    className="p-1 text-[var(--sheikh-text-muted)] hover:text-rose-400"
                    aria-label="Remove attached image"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <div className="relative flex items-center">
                <Terminal size={16} className="absolute left-3.5 text-[var(--sheikh-accent)] pointer-events-none" />
                <input
                  type="text"
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  placeholder="Ask SHEIKH AI anything..."
                  className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/40 focus:border-[var(--sheikh-accent)] rounded-xl px-4 py-3.5 pl-10 pr-32 text-sm text-[var(--sheikh-text-strong)] placeholder:text-[var(--sheikh-text-muted)] shadow-lg outline-hidden transition-all"
                />
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImagePick}
                  className="hidden"
                />

                <div className="absolute right-2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="p-2 rounded-lg text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/10 transition-colors"
                    title="Upload Image for Vision Analysis"
                    aria-label="Upload Image"
                  >
                    <ImageIcon size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioService.playClick();
                      onToggleVoice();
                    }}
                    className={`p-2 rounded-lg transition-colors ${
                      isListening
                        ? 'bg-[var(--sheikh-accent)] text-slate-950 shadow-[0_0_16px_var(--sheikh-glow)]'
                        : 'text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/10'
                    }`}
                    title={isListening ? 'Stop Voice' : 'Start Voice Assistant'}
                    aria-label="Microphone toggle"
                  >
                    <Mic size={16} />
                  </button>
                  <button
                    type="submit"
                    disabled={(!promptText.trim() && !stagedImage) || executingUnified}
                    className="p-2 bg-[var(--sheikh-accent)] hover:opacity-90 disabled:opacity-40 text-slate-950 rounded-lg transition-all shadow-md"
                    title="Send Directive"
                    aria-label="Send Directive"
                  >
                    {executingUnified ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                  </button>
                </div>
              </div>
            </form>

            {/* Clickable Command Suggestions */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 mt-3 max-w-2xl">
              {COMMAND_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={(e) => handlePromptSubmit(e, suggestion)}
                  className="text-[11px] px-2.5 py-1 rounded-md bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[var(--sheikh-text)] hover:border-[var(--sheikh-accent)]/50 hover:text-[var(--sheikh-accent)] transition-colors text-left"
                >
                  {suggestion}
                </button>
              ))}
            </div>

            {/* Live Multi-Step Execution Indicator */}
            {executingUnified && (
              <div className="w-full max-w-2xl mt-3 p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 text-left space-y-2 text-xs">
                <div className="flex items-center gap-3">
                  <Loader2 className="w-4 h-4 text-[var(--sheikh-accent)] animate-spin shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-[var(--sheikh-text-strong)]">
                      Processing Executive Directive
                    </div>
                    <div className="text-[var(--sheikh-text-muted)] mt-0.5 truncate">
                      {executionStage || 'Orchestrating tools & grounded search...'}
                    </div>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div className="h-full w-2/3 bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-300 rounded-full transition-all duration-300" />
                </div>
              </div>
            )}

            {/* Universal Visual AI Output Stage */}
            {visualResult && !executingUnified && (
              <div className="w-full mt-4 text-left relative">
                <div className="flex items-center justify-between mb-1.5 px-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--sheikh-accent)] flex items-center gap-1.5">
                    <Sparkles size={12} />
                    Visual AI Output Stage
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisualResult(null)}
                    className="text-[10px] font-mono text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)] inline-flex items-center gap-1"
                  >
                    <X size={12} />
                    Close
                  </button>
                </div>
                <VisualResponseRenderer
                  payload={visualResult}
                  onNavigate={onNavigate}
                  onSaveToKnowledgeVault={onSaveLocalKnowledgeDoc}
                  onNotify={onNotify}
                />
              </div>
            )}

            {/* Master Control Response / Redesign Preview Card */}
            {masterResult && !executingUnified && (
              <div className="w-full max-w-2xl mt-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/45 p-4 text-left space-y-3 shadow-xl">
                <div className="flex items-start justify-between gap-2 border-b border-[var(--sheikh-border)] pb-2">
                  <div>
                    <div className="text-[11px] font-mono uppercase text-[var(--sheikh-accent)] flex items-center gap-1.5">
                      <Sliders size={12} />
                      <span>
                        {pendingProposal ? 'Dashboard Redesign Preview' : `Master Control · ${masterResult.actionType.replace('_', ' ')}`}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-[var(--sheikh-text-strong)] mt-1">
                      {masterResult.summary}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMasterResult(null);
                      setPendingProposal(null);
                    }}
                    className="p-1 text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {pendingProposal && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {pendingProposal.changes.map((c, idx) => (
                        <div key={idx} className="p-2 rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] text-[11px]">
                          <div className="font-mono text-[10px] uppercase text-[var(--sheikh-accent)]">{c.area} · {c.field}</div>
                          <div className="text-[var(--sheikh-text-muted)] line-through truncate">{c.before}</div>
                          <div className="text-emerald-400 font-mono truncate">→ {c.after}</div>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={approvingProposal}
                        onClick={async () => {
                          setApprovingProposal(true);
                          try {
                            const approved = await masterControlApi.approveProposal(pendingProposal.id);
                            setMasterResult(approved);
                            setPendingProposal(null);
                            if (approved.userConfigPatch && onConfigPatch) onConfigPatch(approved.userConfigPatch);
                            await onMasterControlUpdated?.();
                            audioService.playSuccess();
                            onNotify?.('Redesign Applied', approved.summary, 'success');
                          } finally {
                            setApprovingProposal(false);
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
                      >
                        <Check size={13} />
                        <span>{approvingProposal ? 'Applying...' : 'Approve & Apply Redesign'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingProposal(null);
                          setMasterResult(null);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-[var(--sheikh-border)] text-xs text-[var(--sheikh-text-muted)]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {!pendingProposal && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      {masterResult.applied && (
                        <button
                          type="button"
                          onClick={async () => {
                            const undone = await masterControlApi.undo();
                            setMasterResult({
                              ...masterResult,
                              summary: undone.summary,
                              state: undone.state,
                            });
                            if (undone.userConfigPatch && onConfigPatch) onConfigPatch(undone.userConfigPatch);
                            await onMasterControlUpdated?.();
                            onNotify?.('Change Undone', undone.summary, 'info');
                          }}
                          className="px-2.5 py-1 rounded-lg border border-[var(--sheikh-border)] text-[11px] font-mono text-[var(--sheikh-text)] hover:border-[var(--sheikh-accent)] flex items-center gap-1"
                        >
                          <Undo2 size={12} />
                          <span>Undo</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigate('master_control')}
                        className="px-2.5 py-1 rounded-lg border border-[var(--sheikh-accent)]/40 text-[11px] font-mono text-[var(--sheikh-accent)]"
                      >
                        Open Master Control
                      </button>
                    </div>
                    {masterResult.navigateTo && (
                      <button
                        type="button"
                        onClick={() => onNavigate(masterResult.navigateTo!)}
                        className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs"
                      >
                        Open {masterResult.createdPage?.title || 'Module'} →
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Unified Command Output Card */}
            {unifiedResult && !executingUnified && (
              <div className="w-full max-w-2xl mt-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/40 p-4 text-left space-y-3 shadow-xl">
                <div className="flex items-start justify-between gap-2 border-b border-[var(--sheikh-border)] pb-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      <span className="text-[11px] font-mono text-[var(--sheikh-accent)] uppercase">
                        {unifiedResult.intent === 'appearance_control'
                          ? 'Appearance Directive Applied'
                          : unifiedResult.needsClarification
                          ? 'Clarification Needed'
                          : `Intelligence Briefing${unifiedResult.topic ? ` · ${unifiedResult.topic}` : ''}`}
                      </span>
                      {unifiedResult.verificationPassed && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono text-emerald-400">
                          <CheckCheck size={10} />
                          QA Verified
                        </span>
                      )}
                    </div>
                    {unifiedResult.searchResponse && (
                      <div className="text-[11px] text-[var(--sheikh-text-muted)] tabular-nums mt-0.5">
                        {unifiedResult.searchResponse.results.length} sources ·{' '}
                        {unifiedResult.searchResponse.latencyMs}ms
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUnifiedResult(null);
                      setLocalSavedTitle(null);
                      setActionOutcomeMsg(null);
                    }}
                    className="p-1 rounded-md text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Specialist Agents Involved */}
                {unifiedResult.agentsInvolved && unifiedResult.agentsInvolved.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-mono text-[var(--sheikh-text-muted)] uppercase mr-1">
                      Agents:
                    </span>
                    {unifiedResult.agentsInvolved.map((ag) => (
                      <span
                        key={ag.slug}
                        className="px-2 py-0.5 rounded border border-[var(--sheikh-accent)]/30 bg-[var(--sheikh-accent)]/10 text-[10px] font-mono text-[var(--sheikh-accent)]"
                        title={ag.role}
                      >
                        {ag.name}
                      </span>
                    ))}
                  </div>
                )}

                {/* Honest Missing Requirements Banner */}
                {unifiedResult.missingRequirements && unifiedResult.missingRequirements.length > 0 && (
                  <div className="p-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-xs text-amber-300 space-y-1">
                    <div className="font-semibold flex items-center gap-1.5 text-[11px] uppercase font-mono">
                      <AlertTriangle size={13} />
                      Honest Runtime & Authorization Notice
                    </div>
                    {unifiedResult.missingRequirements.map((reqItem, idx) => (
                      <div key={idx} className="text-[11px] leading-snug">
                        <span className="font-mono text-amber-200">{reqItem.capability}:</span> {reqItem.reason}
                      </div>
                    ))}
                  </div>
                )}

                {/* Action Outcome Notice (Approve/Reject Result) */}
                {actionOutcomeMsg && (
                  <div className="p-2.5 rounded-lg border border-[var(--sheikh-accent)]/40 bg-[var(--sheikh-accent)]/10 text-xs text-[var(--sheikh-text-strong)]">
                    {actionOutcomeMsg}
                  </div>
                )}

                {/* HIGH RISK Human-in-the-Loop Confirmation Gate */}
                {unifiedResult.pendingApproval && (
                  <div className="p-3 rounded-lg border border-amber-500/50 bg-amber-500/10 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="text-[11px] font-mono uppercase font-semibold text-amber-300">
                            {unifiedResult.pendingApproval.riskTier} · Explicit Approval Required
                          </div>
                          <div className="text-xs font-medium text-[var(--sheikh-text-strong)] mt-0.5">
                            {unifiedResult.pendingApproval.summary}
                          </div>
                        </div>
                      </div>
                    </div>
                    <pre className="text-[10px] font-mono bg-black/35 border border-white/10 rounded p-2 overflow-x-auto text-[var(--sheikh-text-muted)]">
                      {JSON.stringify(unifiedResult.pendingApproval.proposedArgs, null, 2)}
                    </pre>
                    <div className="flex flex-wrap items-center gap-2">
                      {unifiedResult.pendingApproval.requiresAuthOrOAuth && !workspaceAccessToken && (
                        <button
                          type="button"
                          onClick={() => onNavigate('connections')}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-amber-400/50 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25"
                        >
                          Connect Google Workspace OAuth →
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={confirmingAction}
                        onClick={handleApprovePendingAction}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50"
                      >
                        {confirmingAction ? 'Executing...' : 'Approve & Execute'}
                      </button>
                      <button
                        type="button"
                        disabled={confirmingAction}
                        onClick={handleRejectPendingAction}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/15 border border-rose-500/40 text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                )}

                {/* Downloadable Deliverable Files */}
                {unifiedResult.generatedFiles && unifiedResult.generatedFiles.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">
                      Generated Deliverables
                    </div>
                    {unifiedResult.generatedFiles.map((file) => (
                      <div
                        key={file.id}
                        className="p-2.5 rounded-lg border border-[var(--sheikh-accent)]/35 bg-[var(--sheikh-accent)]/10 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText size={15} className="text-[var(--sheikh-accent)] shrink-0" />
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--sheikh-text-strong)] truncate">
                              {file.fileName}
                            </div>
                            <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                              {file.format.toUpperCase()} · {Math.max(1, Math.round(file.sizeBytes / 1024))} KB · Agent: {file.createdByAgent}
                            </div>
                          </div>
                        </div>
                        <a
                          href={file.downloadUrl}
                          download={file.fileName}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--sheikh-accent)]/20 border border-[var(--sheikh-accent)]/45 text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/30 inline-flex items-center gap-1.5 shrink-0"
                        >
                          <Download size={12} />
                          <span>Download</span>
                        </a>
                      </div>
                    ))}
                  </div>
                )}

                {/* Created Reminder Badge */}
                {unifiedResult.createdReminder && (
                  <div className="p-2.5 rounded-lg border border-sky-500/35 bg-sky-500/10 text-xs text-sky-300 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Clock size={14} className="shrink-0" />
                      <span className="truncate">
                        Reminder scheduled: <strong>{unifiedResult.createdReminder.title}</strong> ({unifiedResult.createdReminder.scheduleLabel || unifiedResult.createdReminder.nextTriggerAt || 'Scheduled'})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('automation')}
                      className="underline font-medium shrink-0"
                    >
                      View
                    </button>
                  </div>
                )}

                {(unifiedResult.savedDocument || localSavedTitle) && (
                  <div className="p-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-400 flex items-center justify-between gap-2">
                    <span>
                      {unifiedResult.savedDocument
                        ? `Archived "${unifiedResult.savedDocument.title}" (${unifiedResult.savedDocument.chunkCount} chunks) in Cloud Knowledge Vault.`
                        : `Archived "${localSavedTitle}" in Knowledge Vault.`}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('knowledge')}
                      className="underline font-medium shrink-0"
                    >
                      Open Vault
                    </button>
                  </div>
                )}

                {unifiedResult.summaryMarkdown && (
                  <div className="prose prose-sm dark:prose-invert max-w-none text-xs leading-relaxed">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{unifiedResult.summaryMarkdown}</ReactMarkdown>
                  </div>
                )}

                {/* Clarifying Question Follow-up Box */}
                {unifiedResult.needsClarification && unifiedResult.clarifyingQuestion && (
                  <form
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      if (!followUpText.trim()) return;
                      handlePromptSubmit(undefined, followUpText.trim(), unifiedResult.summaryMarkdown);
                    }}
                    className="flex items-center gap-2 pt-1"
                  >
                    <input
                      type="text"
                      value={followUpText}
                      onChange={(e) => setFollowUpText(e.target.value)}
                      placeholder={unifiedResult.clarifyingQuestion}
                      className="flex-1 bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--sheikh-text-strong)] focus:outline-none focus:border-[var(--sheikh-accent)]"
                    />
                    <button
                      type="submit"
                      disabled={!followUpText.trim()}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--sheikh-accent)]/20 border border-[var(--sheikh-accent)]/45 text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/30 disabled:opacity-40"
                    >
                      Continue
                    </button>
                  </form>
                )}

                {unifiedResult.searchResponse && unifiedResult.searchResponse.results.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {unifiedResult.searchResponse.results.slice(0, 4).map((item) => (
                      <a
                        key={item.id}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 rounded-lg border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/50 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[10px] font-mono text-[var(--sheikh-accent)] truncate">
                            {item.platformLabel} · {item.sourceName}
                          </div>
                          <div className="text-xs font-medium text-[var(--sheikh-text-strong)] line-clamp-1">
                            {item.title}
                          </div>
                        </div>
                        <ExternalLink size={12} className="text-[var(--sheikh-text-muted)] shrink-0 mt-0.5" />
                      </a>
                    ))}
                  </div>
                )}

                {/* Execution Step Trace */}
                {unifiedResult.steps && unifiedResult.steps.length > 0 && (
                  <details className="pt-1 border-t border-[var(--sheikh-border)]">
                    <summary className="text-[11px] font-mono text-[var(--sheikh-text-muted)] cursor-pointer hover:text-[var(--sheikh-accent)]">
                      Execution Trace ({unifiedResult.steps.length} step{unifiedResult.steps.length === 1 ? '' : 's'})
                    </summary>
                    <div className="mt-2 space-y-1.5">
                      {unifiedResult.steps.map((s) => (
                        <div
                          key={s.id}
                          className="p-2 rounded border border-[var(--sheikh-border)] bg-[var(--sheikh-bg)]/40 text-[11px] flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--sheikh-text-strong)]">
                              {s.label}
                            </div>
                            <div className="text-[var(--sheikh-text-muted)]">{s.detail}</div>
                          </div>
                          <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)] shrink-0">
                            {s.riskTier || s.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--sheikh-border)]">
                  <button
                    type="button"
                    onClick={() =>
                      audioService.speakWithGeminiTTS({ text: unifiedResult.summaryMarkdown, mood: aiMood })
                    }
                    className="px-2.5 py-1.5 rounded-lg text-xs border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-text)] flex items-center gap-1.5"
                  >
                    <Volume2 size={13} />
                    <span>Speak Briefing</span>
                  </button>
                  {unifiedResult.recommendedTab && (
                    <button
                      type="button"
                      onClick={() => onNavigate(unifiedResult.recommendedTab!)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/25"
                    >
                      Open Module →
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT FLOATING HOLOGRAPHIC HUD: SYSTEM HEALTH, CONNECTED SERVICES & NOTIFICATIONS */}
        <div className={`${isCenteredLayout ? 'xl:col-span-12' : 'xl:col-span-3'} titanium-panel p-4 rounded-2xl flex flex-col justify-between space-y-4 border-sky-400/20`}>
          <div className="flex items-center justify-between border-b border-[var(--sheikh-border)] pb-3">
            <div className="flex items-center gap-2">
              <Activity size={16} className="text-[var(--sheikh-accent)]" />
              <div>
                <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">System Status & Health</h3>
                <p className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                  Real Telemetry Probe
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onRefreshSystemStatus?.()}
              className="p-1.5 rounded-lg border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-accent)] transition-colors"
              title="Refresh live diagnostics"
              aria-label="Refresh system status"
            >
              <RefreshCw size={13} className={systemStatusLoading ? 'animate-spin' : ''} />
            </button>
          </div>

          {/* Circular System Health SVG Gauge */}
          <div className="flex items-center gap-4 p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
            <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
              <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r={circleRadius}
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.16)"
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={circleRadius}
                  fill="none"
                  stroke={healthPercent === null ? 'rgba(245, 158, 11, 0.5)' : 'var(--sheikh-accent)'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circleCircumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-base font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
                  {healthPercent !== null ? `${healthPercent}%` : 'UNKNOWN'}
                </span>
                <span className="text-[9px] font-mono uppercase text-[var(--sheikh-text-muted)]">Health</span>
              </div>
            </div>

            <div className="min-w-0 space-y-1 text-xs">
              <div className="font-semibold text-[var(--sheikh-text-strong)]">
                {healthPercent === null
                  ? systemStatusLoading
                    ? 'Probing Subsystems...'
                    : 'Telemetry Unavailable'
                  : `${monitoredOnline}/${monitoredTotal} Subsystems Online`}
              </div>
              <div className="text-[11px] text-[var(--sheikh-text-muted)] leading-snug">
                {healthPercent === null
                  ? 'Exact health ratio requires an active server diagnostic response.'
                  : systemStatus?.overallStatus === 'operational'
                  ? 'All monitored AI core & persistence services verified healthy.'
                  : 'Partial subsystem availability detected. Inspect offline items below.'}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('status')}
                className="text-[11px] font-mono text-[var(--sheikh-accent)] hover:underline inline-flex items-center gap-1 pt-0.5"
              >
                Full Diagnostics <ArrowRight size={11} />
              </button>
            </div>
          </div>

          {/* 6 Real Subsystem Rows */}
          <div className="space-y-1.5">
            {systemRows.map((sub) => (
              <div
                key={sub.id}
                onClick={() => onNavigate('status')}
                className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/40 cursor-pointer flex items-center justify-between gap-2 transition-colors"
                title={sub.detail}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--sheikh-text-strong)] truncate">
                    {sub.label}
                  </div>
                  <div className="text-[10px] text-[var(--sheikh-text-muted)] truncate">{sub.detail}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-mono font-semibold whitespace-nowrap shrink-0 ${badgeStyleClass(
                    sub.badge
                  )}`}
                >
                  {sub.badge}
                </span>
              </div>
            ))}
          </div>
          {/* Live Notifications HUD Feed */}
          <div className="pt-2 border-t border-[var(--sheikh-border)] space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--sheikh-text-muted)]">
              <span className="inline-flex items-center gap-1">
                <Bell size={11} className="text-amber-300" />
                Live Notifications ({notifications.filter((n) => !n.read).length})
              </span>
              <button
                type="button"
                onClick={() => (onOpenNotifications ? onOpenNotifications() : onNavigate('os_workbench'))}
                className="text-[var(--sheikh-accent)] hover:underline"
              >
                View All
              </button>
            </div>
            {notifications.length === 0 ? (
              <div className="p-2 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[11px] text-[var(--sheikh-text-muted)]">
                No recent system alerts.
              </div>
            ) : (
              notifications.slice(0, 2).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => (onOpenNotifications ? onOpenNotifications() : onNavigate('os_workbench'))}
                  className="w-full text-left p-2 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/40 transition-colors"
                >
                  <div className="text-[11px] font-medium text-[var(--sheikh-text-strong)] truncate">{n.title}</div>
                  <div className="text-[10px] text-[var(--sheikh-text-muted)] truncate">{n.message}</div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 1B. IMMERSIVE 3D & HOLOGRAPHIC WORLD PORTALS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {[
          {
            tab: 'spatial_command' as NavigationTab,
            kicker: 'Interactive WebGL',
            title: '3D Command Room',
            desc: 'Navigate SHEIKH AI’s spatial chamber with living 3D robot, orbit camera & holographic displays.',
            accent: 'border-cyan-400/25 hover:border-cyan-400/60',
            icon: <Box size={18} className="text-cyan-300" />,
          },
          {
            tab: 'global_intelligence' as NavigationTab,
            kicker: 'Planetary 3D Globe',
            title: 'Global Intelligence',
            desc: 'Real-time geocoded global headlines, OpenStreetMap regions, and orbital beacon inspection.',
            accent: 'border-indigo-400/25 hover:border-indigo-400/60',
            icon: <Globe size={18} className="text-indigo-300" />,
          },
          {
            tab: 'knowledge_brain' as NavigationTab,
            kicker: '3D Neural Cortex',
            title: 'Knowledge Brain',
            desc: 'Explore your memories, documents, tasks & concept graph as an interactive 3D neural network.',
            accent: 'border-amber-400/25 hover:border-amber-400/60',
            icon: <Brain size={18} className="text-amber-300" />,
          },
        ].map((portal) => (
          <button
            key={portal.tab}
            type="button"
            onClick={() => {
              audioService.playClick();
              onNavigate(portal.tab);
            }}
            className={`group text-left p-5 rounded-2xl holo-stage border ${portal.accent} transition-all duration-200 hover:-translate-y-0.5 flex flex-col justify-between gap-3`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono text-slate-400">{portal.kicker}</span>
              <span className="p-2 rounded-xl bg-white/[0.04] group-hover:scale-105 transition-transform">
                {portal.icon}
              </span>
            </div>
            <div>
              <div className="text-base font-semibold text-white group-hover:text-cyan-200 transition-colors flex items-center justify-between">
                <span>{portal.title}</span>
                <ArrowRight size={15} className="text-slate-500 group-hover:text-cyan-300 group-hover:translate-x-0.5 transition-all" />
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">{portal.desc}</p>
            </div>
          </button>
        ))}
      </div>

      {/* 2. QUICK INSIGHTS — 4 COMPACT STAT CARDS (REAL BACKEND/DB COUNTS ONLY) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div
          onClick={() => onNavigate('missions')}
          className="titanium-panel p-4 rounded-xl cursor-pointer hover:border-[var(--sheikh-accent)]/45 transition-all group"
        >
          <div className="flex items-center justify-between text-[var(--sheikh-text-muted)] mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider">Active Projects</span>
            <Target size={16} className="text-[var(--sheikh-accent)] group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
            {missionsLoading ? '—' : activeProjectsCount}
          </div>
          <div className="text-[11px] text-[var(--sheikh-text-muted)] mt-1 tabular-nums">
            {missions.length} total mission(s)
          </div>
        </div>

        <div
          onClick={() => onNavigate('agents')}
          className="titanium-panel p-4 rounded-xl cursor-pointer hover:border-[var(--sheikh-accent)]/45 transition-all group"
        >
          <div className="flex items-center justify-between text-[var(--sheikh-text-muted)] mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider">Running Agents</span>
            <Bot size={16} className="text-[var(--sheikh-accent)] group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
            {agentsLoading ? '—' : runningAgentsCount}
          </div>
          <div className="text-[11px] text-[var(--sheikh-text-muted)] mt-1 tabular-nums">
            {(catalogAgents.length || systemStatus?.agents.specialistCount || 20) + customAgents.length} registered specialists
          </div>
        </div>

        <div
          onClick={() => onNavigate('knowledge')}
          className="titanium-panel p-4 rounded-xl cursor-pointer hover:border-[var(--sheikh-accent)]/45 transition-all group"
        >
          <div className="flex items-center justify-between text-[var(--sheikh-text-muted)] mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider">Knowledge Items</span>
            <BookOpen size={16} className="text-[var(--sheikh-accent)] group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
            {knowledgeDocs.length}
          </div>
          <div className="text-[11px] text-[var(--sheikh-text-muted)] mt-1 tabular-nums">
            {isAuthenticated ? vaultApprovedCount : memories.length} indexed memories
          </div>
        </div>

        <div
          onClick={() => onNavigate('automation')}
          className="titanium-panel p-4 rounded-xl cursor-pointer hover:border-[var(--sheikh-accent)]/45 transition-all group"
        >
          <div className="flex items-center justify-between text-[var(--sheikh-text-muted)] mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider">Automations</span>
            <Zap size={16} className="text-[var(--sheikh-accent)] group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
            {activeRoutinesCount}
          </div>
          <div className="text-[11px] text-[var(--sheikh-text-muted)] mt-1 tabular-nums">
            {routines.length} configured routine(s)
          </div>
        </div>
      </div>

      {/* DYNAMIC USER-CONFIGURABLE WIDGETS (WEATHER, FINANCE, HABITS, RESEARCH) */}
      {(showWeatherWidget || showFinanceWidget || showHabitsWidget || showResearchWidget) && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4" data-testid="dynamic-dashboard-widgets">
          {showWeatherWidget && (
            <div className="titanium-panel p-4 rounded-xl space-y-2 border-[var(--sheikh-accent)]/35" data-widget-id="weather">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase text-[var(--sheikh-accent)]">Weather Telemetry</span>
                <CloudSun size={16} className="text-[var(--sheikh-accent)]" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
                {liveIntel?.weather?.temperatureC !== undefined ? `${liveIntel.weather.temperatureC}°C` : 'Live'}
              </div>
              <div className="text-[11px] text-[var(--sheikh-text-muted)] truncate">
                {liveIntel?.weather?.locationLabel || 'London'} · {liveIntel?.weather?.condition || 'Atmospheric feed synced'}
              </div>
            </div>
          )}

          {showFinanceWidget && (
            <div
              onClick={() => onNavigate('finance')}
              className="titanium-panel p-4 rounded-xl space-y-2 cursor-pointer hover:border-[var(--sheikh-accent)]/45"
              data-widget-id="finance"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase text-[var(--sheikh-accent)]">Finance Intelligence</span>
                <Wallet size={16} className="text-[var(--sheikh-accent)]" />
              </div>
              <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Budgets &amp; Ledger</div>
              <div className="text-[11px] text-[var(--sheikh-text-muted)]">Open Finance Intelligence →</div>
            </div>
          )}

          {showHabitsWidget && (
            <div
              onClick={() => onNavigate('life')}
              className="titanium-panel p-4 rounded-xl space-y-2 cursor-pointer hover:border-[var(--sheikh-accent)]/45"
              data-widget-id="habits"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase text-[var(--sheikh-accent)]">Daily Habits</span>
                <HeartPulse size={16} className="text-[var(--sheikh-accent)]" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
                {habits.length}
              </div>
              <div className="text-[11px] text-[var(--sheikh-text-muted)]">Active habit tracker(s)</div>
            </div>
          )}

          {showResearchWidget && (
            <div
              onClick={() => onNavigate('research')}
              className="titanium-panel p-4 rounded-xl space-y-2 cursor-pointer hover:border-[var(--sheikh-accent)]/45"
              data-widget-id="research"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase text-[var(--sheikh-accent)]">Research Lab</span>
                <Compass size={16} className="text-[var(--sheikh-accent)]" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
                {researchDossiers.length}
              </div>
              <div className="text-[11px] text-[var(--sheikh-text-muted)]">Saved dossiers</div>
            </div>
          )}
        </div>
      )}

      {/* 3. QUICK ACTION PANELS (7 FUNCTIONAL MODULES) */}
      {showQuickActions && (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-mono uppercase tracking-[0.18em] text-[var(--sheikh-text-muted)]">
            Quick Action Launchpad
          </h3>
          <span className="text-[11px] font-mono text-[var(--sheikh-text-muted)]">7 Core Capabilities</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2.5">
          {quickActionModules.map((mod) => (
            <button
              key={mod.tab}
              type="button"
              onClick={() => {
                audioService.playClick();
                onNavigate(mod.tab);
              }}
              className="titanium-panel p-3.5 rounded-xl text-left hover:border-[var(--sheikh-accent)]/60 hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-2.5 group"
            >
              <span className="w-8 h-8 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] group-hover:border-[var(--sheikh-accent)]/50 text-[var(--sheikh-accent)] flex items-center justify-center transition-colors">
                {mod.icon}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate">{mod.title}</div>
                <div className="text-[10px] text-[var(--sheikh-text-muted)] truncate mt-0.5">{mod.subtitle}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
      )}

      {/* 4. OPERATIONAL COMMAND ROW: ACTIVE AI AGENTS + CURRENT MISSION + TODAY'S PLAN */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Active AI Agents Panel */}
        <div className="titanium-panel p-5 rounded-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--sheikh-border)]">
            <div className="flex items-center gap-2">
              <Bot size={16} className="text-[var(--sheikh-accent)]" />
              <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Active AI Agents</h3>
            </div>
            <button
              onClick={() => onNavigate('agents')}
              className="text-xs text-[var(--sheikh-accent)] flex items-center gap-1 font-mono"
            >
              Orchestrator <ArrowRight size={12} />
            </button>
          </div>

          {agentsLoading ? (
            <div className="py-6 text-xs text-[var(--sheikh-text-muted)] flex items-center gap-2">
              <Loader2 size={14} className="animate-spin text-[var(--sheikh-accent)]" />
              Loading live agent roster...
            </div>
          ) : agentsError ? (
            <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/40 text-xs text-rose-300">
              {agentsError}
            </div>
          ) : orchestratorTasks.length > 0 ? (
            <div className="space-y-2.5">
              {orchestratorTasks.slice(0, 3).map((task) => {
                const leadSlug = task.assignedAgentSlugs[0] || 'orchestrator';
                const agentMeta = catalogAgents.find((a) => a.slug === leadSlug);
                return (
                  <div
                    key={task.id}
                    onClick={() => onNavigate('agents')}
                    className="p-3 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/40 cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate">
                        {agentMeta?.name || leadSlug}
                      </span>
                      <span
                        className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${
                          task.status === 'failed'
                            ? 'text-rose-400 border-rose-500/40 bg-rose-500/10'
                            : task.status === 'completed'
                            ? 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10'
                            : 'text-[var(--sheikh-accent)] border-[var(--sheikh-accent)]/35 bg-[var(--sheikh-accent)]/10'
                        }`}
                      >
                        {task.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--sheikh-text)] line-clamp-1">{task.title}</div>
                    <div className="flex items-center justify-between text-[10px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                      <span>Progress {task.progressPercent}%</span>
                      <span>{new Date(task.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    {task.errorMessage && (
                      <div className="text-[10px] text-rose-400 truncate">{task.errorMessage}</div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              {catalogAgents.slice(0, 3).map((agent) => (
                <div
                  key={agent.slug}
                  onClick={() => onNavigate('agents')}
                  className="p-3 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/40 transition-all cursor-pointer flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate">{agent.name}</span>
                      <span className="text-[10px] text-[var(--sheikh-accent)] font-mono shrink-0">[{agent.codeName}]</span>
                    </div>
                    <div className="text-[11px] text-[var(--sheikh-text-muted)] mt-0.5 line-clamp-1">
                      {agent.role}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)] shrink-0">
                    STANDBY
                  </span>
                </div>
              ))}
              <div className="text-[11px] text-[var(--sheikh-text-muted)] pt-1">
                {isAuthenticated
                  ? 'No active tasks queued. Open AI Agents to dispatch an execution plan.'
                  : '16 specialists ready in standby. Sign in and open AI Agents to run tasks.'}
              </div>
            </div>
          )}
        </div>

        {/* Current Mission Panel */}
        <div className="titanium-panel p-5 rounded-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--sheikh-border)]">
            <div className="flex items-center gap-2">
              <Target size={16} className="text-[var(--sheikh-accent)]" />
              <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Current Mission</h3>
            </div>
            <button
              onClick={() => onNavigate('missions')}
              className="text-xs text-[var(--sheikh-accent)] flex items-center gap-1 font-mono"
            >
              View Details <ArrowRight size={12} />
            </button>
          </div>

          {missionsLoading ? (
            <div className="py-6 text-xs text-[var(--sheikh-text-muted)] flex items-center gap-2">
              <Loader2 size={14} className="animate-spin text-[var(--sheikh-accent)]" />
              Loading Mission Control...
            </div>
          ) : missionsError ? (
            <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/40 text-xs text-rose-300">
              {missionsError}
            </div>
          ) : !currentMission ? (
            <div className="py-4 space-y-3 text-xs">
              <div className="text-[var(--sheikh-text-muted)] leading-relaxed">
                No active missions in Mission Control. Create a project objective to decompose milestones and assign autonomous specialist agents.
              </div>
              <button
                type="button"
                onClick={() => onNavigate('missions')}
                className="px-3.5 py-2 rounded-lg bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] font-mono font-semibold hover:bg-[var(--sheikh-accent)]/25 transition-colors"
              >
                Launch First Mission →
              </button>
            </div>
          ) : (
            (() => {
              const completedMs = currentMission.milestones.filter((m) => m.status === 'completed').length;
              const pendingMs = currentMission.milestones.length - completedMs;
              const assignedAgents = Array.from(
                new Set(currentMission.milestones.map((m) => m.assignedAgent).filter(Boolean))
              );
              return (
                <div className="space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--sheikh-text-strong)] line-clamp-1">
                        {currentMission.title}
                      </div>
                      <div className="text-[11px] text-[var(--sheikh-text-muted)] line-clamp-2 mt-0.5">
                        {currentMission.objective}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded border border-[var(--sheikh-accent)]/35 bg-[var(--sheikh-accent)]/10 text-[10px] font-mono uppercase text-[var(--sheikh-accent)] shrink-0">
                      {currentMission.status}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                      <span>
                        {completedMs} completed · {pendingMs} remaining
                      </span>
                      <span className="text-[var(--sheikh-accent)] font-semibold">
                        {currentMission.progressPercent}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--sheikh-accent)] transition-all duration-300"
                        style={{ width: `${currentMission.progressPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                    <span className="truncate">
                      Agents: {assignedAgents.length > 0 ? assignedAgents.slice(0, 3).join(', ') : 'None assigned'}
                    </span>
                    <span className="shrink-0">
                      Updated {new Date(currentMission.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              );
            })()
          )}
        </div>

        {/* Today's Plan Panel */}
        <div className="titanium-panel p-5 rounded-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--sheikh-border)]">
            <div className="flex items-center gap-2">
              <CalendarClock size={16} className="text-[var(--sheikh-accent)]" />
              <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Today&apos;s Plan</h3>
            </div>
            <button
              onClick={() => onNavigate(workspaceAuthorized ? 'life' : 'connections')}
              className="text-xs text-[var(--sheikh-accent)] flex items-center gap-1 font-mono"
            >
              View Calendar <ArrowRight size={12} />
            </button>
          </div>

          {lifeLoading ? (
            <div className="py-6 text-xs text-[var(--sheikh-text-muted)] flex items-center gap-2">
              <Loader2 size={14} className="animate-spin text-[var(--sheikh-accent)]" />
              Loading daily schedule...
            </div>
          ) : (
            <div className="space-y-2.5 text-xs">
              {calendarEvents.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)]">
                    Google Calendar Events
                  </div>
                  {calendarEvents.slice(0, 2).map((ev) => (
                    <div
                      key={ev.id}
                      className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-center justify-between gap-2"
                    >
                      <span className="font-medium text-[var(--sheikh-text-strong)] truncate">{ev.summary}</span>
                      <span className="text-[10px] font-mono text-[var(--sheikh-text-muted)] shrink-0 tabular-nums">
                        {new Date(ev.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">
                  <span>Priority Tasks ({tasks.filter((t) => t.status !== 'completed').length} open)</span>
                  <button onClick={() => onNavigate('tasks')} className="text-[var(--sheikh-accent)] hover:underline">
                    Board →
                  </button>
                </div>
                {tasks.slice(0, 3).map((t) => (
                  <div
                    key={t.id}
                    className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-medium truncate ${
                          t.status === 'completed'
                            ? 'line-through text-[var(--sheikh-text-muted)]'
                            : 'text-[var(--sheikh-text-strong)]'
                        }`}
                      >
                        {t.title}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                        {t.category} · Due {t.dueDate}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)] shrink-0">
                      {t.status === 'completed' ? 'DONE' : t.priority}
                    </span>
                  </div>
                ))}
              </div>

              {habits.length > 0 && (
                <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)] pt-1">
                  Tracking {habits.length} daily/weekly habit(s) in Life Manager.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 5. LIVE INTELLIGENCE + MEMORY & PERSONALIZATION */}
      {(showLiveIntelPanel || showMemoryPanel) && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Live Intelligence Panel */}
        {showLiveIntelPanel && (
        <div className={`${showMemoryPanel ? 'lg:col-span-7' : 'lg:col-span-12'} titanium-panel p-5 rounded-xl space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--sheikh-border)]">
            <div className="flex items-center gap-2">
              <Globe size={16} className="text-[var(--sheikh-accent)]" />
              <div>
                <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Live Intelligence</h3>
                <p className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                  Real external feeds · Never fabricated headlines
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {liveIntel?.weather && (
                <span className="px-2 py-1 rounded-md bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[11px] font-mono tabular-nums text-[var(--sheikh-text)]">
                  {liveIntel.weather.status === 'LIVE' && liveIntel.weather.temperatureC !== undefined
                    ? `${liveIntel.weather.locationLabel}: ${liveIntel.weather.temperatureC}°C`
                    : `Weather: ${liveIntel.weather.status}`}
                </span>
              )}
              <button
                onClick={() => onNavigate('liveintel')}
                className="text-xs text-[var(--sheikh-accent)] flex items-center gap-1 font-mono"
              >
                Open Feed <ArrowRight size={12} />
              </button>
            </div>
          </div>

          <form onSubmit={handleTopicSearch} className="flex items-center gap-2">
            <input
              type="text"
              value={liveIntelTopic}
              onChange={(e) => setLiveIntelTopic(e.target.value)}
              placeholder="Filter or query live topic (e.g. AI chips, cybersecurity, quantum)..."
              className="flex-1 bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-lg px-3 py-1.5 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
            />
            <button
              type="submit"
              disabled={topicLoading}
              className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-xs font-mono text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/25 shrink-0"
            >
              {topicLoading ? 'Fetching...' : 'Search Live'}
            </button>
            {topicResults && (
              <button
                type="button"
                onClick={() => {
                  setTopicResults(null);
                  setLiveIntelTopic('');
                }}
                className="p-1.5 text-xs text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)]"
                title="Reset to default live intelligence feed"
              >
                <X size={14} />
              </button>
            )}
          </form>

          {liveIntelLoading && !liveIntel ? (
            <div className="py-8 text-xs text-[var(--sheikh-text-muted)] flex items-center gap-2">
              <Loader2 size={14} className="animate-spin text-[var(--sheikh-accent)]" />
              Synchronizing verified external news & reference feeds...
            </div>
          ) : topicResults ? (
            <div className="space-y-2">
              {topicResults.length === 0 ? (
                <div className="text-xs text-[var(--sheikh-text-muted)] py-4">
                  No verified external items found for &ldquo;{liveIntelTopic}&rdquo;.
                </div>
              ) : (
                topicResults.map((item, idx) => (
                  <a
                    key={idx}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/45 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {item.thumb ? (
                        <img
                          src={item.thumb}
                          alt={item.title}
                          className="w-12 h-9 rounded object-cover shrink-0 border border-[var(--sheikh-border)]"
                        />
                      ) : (
                        <div className="w-12 h-9 rounded bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] flex items-center justify-center shrink-0">
                          <Globe size={14} className="text-[var(--sheikh-accent)]" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--sheikh-text-strong)] line-clamp-1">
                          {item.title}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                          {item.source}
                          {item.date ? ` · ${new Date(item.date).toLocaleDateString()}` : ''}
                        </div>
                      </div>
                    </div>
                    <ExternalLink size={13} className="text-[var(--sheikh-text-muted)] shrink-0" />
                  </a>
                ))
              )}
            </div>
          ) : !liveIntel || liveIntel.items.length === 0 ? (
            <div className="py-6 text-xs text-[var(--sheikh-text-muted)] flex items-center gap-2">
              <WifiOff size={14} />
              Live external intelligence feeds currently unavailable. Try again shortly or open Universal Search.
            </div>
          ) : (
            <div className="space-y-2">
              {liveIntel.items.slice(0, 4).map((item) => (
                <a
                  key={item.id}
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/45 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${
                          item.status === 'LIVE'
                            ? 'text-emerald-400 border-emerald-500/35 bg-emerald-500/10'
                            : 'text-amber-400 border-amber-500/35 bg-amber-500/10'
                        }`}
                      >
                        {item.status}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--sheikh-accent)]">{item.sourceName}</span>
                      <span className="text-[10px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                        {item.publishedAt}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-[var(--sheikh-text-strong)] line-clamp-1 mt-1">
                      {item.title}
                    </div>
                  </div>
                  <ExternalLink size={13} className="text-[var(--sheikh-text-muted)] shrink-0" />
                </a>
              ))}
            </div>
          )}
        </div>
        )}

        {/* Memory & Personalization Card with Direct Inspect / Edit / Delete */}
        {showMemoryPanel && (
        <div className={`${showLiveIntelPanel ? 'lg:col-span-5' : 'lg:col-span-12'} titanium-panel p-5 rounded-xl space-y-4`}>
          <div className="flex items-center justify-between pb-3 border-b border-[var(--sheikh-border)]">
            <div className="flex items-center gap-2">
              <Database size={16} className="text-[var(--sheikh-accent)]" />
              <div>
                <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                  Memory & Personalization
                </h3>
                <p className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                  {isAuthenticated ? 'Cloud Firestore Vault' : 'Local Browser Vault'} · Twin Learning:{' '}
                  {twinProfile?.learningEnabled ? 'Active' : 'Controlled'}
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('memory')}
              className="text-xs text-[var(--sheikh-accent)] flex items-center gap-1 font-mono"
            >
              Memory Vault <ArrowRight size={12} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
              <div className="text-[10px] text-[var(--sheikh-text-muted)]">Memories</div>
              <div className="text-base font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
                {isAuthenticated ? vaultApprovedCount : memories.length}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
              <div className="text-[10px] text-[var(--sheikh-text-muted)]">Twin Prefs</div>
              <div className="text-base font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
                {twinProfile ? twinProfile.approvedPreferences.length + twinProfile.longTermProjects.length : '—'}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
              <div className="text-[10px] text-[var(--sheikh-text-muted)]">Pending</div>
              <div className={`text-base font-bold font-mono tabular-nums ${vaultPendingCount > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                {vaultPendingCount}
              </div>
            </div>
          </div>

          {/* Inline Saved Memories Inspector */}
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {displayedMemories.length === 0 ? (
              <div className="text-xs text-[var(--sheikh-text-muted)] py-3">
                No memories recorded yet. Open Memory Vault or AI Digital Twin to configure preferences.
              </div>
            ) : (
              displayedMemories.map((item) => {
                const isEditing = editingMemoryId === item.key;
                return (
                  <div
                    key={item.key}
                    className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs space-y-1.5"
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editMemoryTitle}
                          onChange={(e) => setEditMemoryTitle(e.target.value)}
                          className="w-full bg-[var(--sheikh-bg)] border border-[var(--sheikh-accent)]/40 rounded px-2 py-1 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
                        />
                        <textarea
                          rows={2}
                          value={editMemoryContent}
                          onChange={(e) => setEditMemoryContent(e.target.value)}
                          className="w-full bg-[var(--sheikh-bg)] border border-[var(--sheikh-accent)]/40 rounded px-2 py-1 text-xs text-[var(--sheikh-text)] outline-hidden"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingMemoryId(null)}
                            className="px-2 py-1 rounded text-[11px] font-mono text-[var(--sheikh-text-muted)]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={memoryBusy}
                            onClick={() => saveMemoryEdit(item)}
                            className="px-2.5 py-1 rounded bg-[var(--sheikh-accent)] text-slate-950 font-mono font-semibold text-[11px] flex items-center gap-1"
                          >
                            <Check size={11} />
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[var(--sheikh-text-strong)] truncate">{item.title}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMemoryId(item.key);
                                setEditMemoryTitle(item.title);
                                setEditMemoryContent(item.content);
                              }}
                              className="p-1 rounded text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-accent)]"
                              title="Edit memory"
                              aria-label="Edit memory"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={memoryBusy}
                              onClick={() => removeMemoryItem(item)}
                              className="p-1 rounded text-[var(--sheikh-text-muted)] hover:text-rose-400"
                              title="Delete memory"
                              aria-label="Delete memory"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                        <div className="text-[11px] text-[var(--sheikh-text-muted)] line-clamp-2">{item.content}</div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
        )}
      </div>
      )}

      {/* 6. CONNECTED PLATFORMS PANEL (7 INTEGRATIONS WITH TRUE VERIFIED STATES) */}
      <div className="titanium-panel p-5 rounded-xl">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--sheikh-border)] mb-4">
          <div className="flex items-center gap-2">
            <Cloud size={16} className="text-[var(--sheikh-accent)]" />
            <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Connected Platforms</h3>
          </div>
          <button
            onClick={() => onNavigate('connections')}
            className="text-xs font-mono text-[var(--sheikh-accent)] flex items-center gap-1"
          >
            <span>Manage Integrations</span>
            <ArrowRight size={12} />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
          {platformCards.map((plat) => (
            <div
              key={plat.name}
              onClick={() => {
                audioService.playClick();
                onNavigate(plat.tab);
              }}
              className="p-3 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/50 cursor-pointer flex flex-col justify-between gap-2 transition-colors"
            >
              <div className="flex items-center justify-between">
                {plat.icon}
                <CheckCircle2
                  size={12}
                  className={plat.ok ? 'text-emerald-400' : 'text-[var(--sheikh-text-muted)] opacity-50'}
                />
              </div>
              <div>
                <div className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate">{plat.name}</div>
                <div className={`text-[10px] font-mono mt-0.5 truncate ${plat.ok ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {plat.status}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  Brain,
  Compass,
  GitBranch,
  History,
  Loader2,
  Network,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Users,
  ArrowUpRight,
  BookmarkCheck,
  Bot,
  Layers,
  Terminal,
  Sliders,
  Power,
  Send,
  Film,
  CheckCircle2,
  X,
  ShieldCheck,
  Radar,
  Mic,
  Scale,
  ListTodo,
  AlertTriangle,
} from 'lucide-react';
import { evolutionApi } from '../services/evolutionApi';
import { masterControlApi } from '../services/masterControlApi';
import { getDefaultMasterControlState } from '../config/themes';
import { VisualResponseRenderer } from '../components/VisualResponseRenderer';
import { VisualAgentWorkspaces } from '../components/VisualAgentWorkspaces';
import { VisualTaskReplayPanel } from '../components/VisualTaskReplayPanel';
import type {
  AgentCollaborationSession,
  ConversationActionResult,
  DeepReasoningPlan,
  ExpertiseSynthesis,
  KnowledgeDoc,
  KnowledgeGraphEdge,
  KnowledgeGraphNode,
  MasterControlState,
  MemoryItem,
  NavigationTab,
  OpportunityRadarReport,
  ParallelDecisionReport,
  PredictiveSignal,
  ProjectContinuityCheckpoint,
  RealityCheckResult,
  SystemStatusReport,
  TaskItem,
  UniversalWorkspaceLaunch,
  VisualResponsePayload,
  VoiceMacroRecord,
} from '../types/database';

interface IntelligenceHubViewProps {
  tasks: TaskItem[];
  memories: MemoryItem[];
  masterControlState?: MasterControlState;
  systemStatus?: SystemStatusReport | null;
  launchRequest?: UniversalWorkspaceLaunch | null;
  onAddTask?: (task: TaskItem) => void;
  onExecuteMacro?: (steps: string[], macroName: string) => void;
  onRefreshMasterControl?: () => Promise<void> | void;
  onSaveLocalKnowledgeDoc?: (doc: KnowledgeDoc) => void;
  onReplayCommand?: (command: string) => void;
  onNavigate: (tab: NavigationTab) => void;
  onNotify: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

type HubTab =
  | 'modules'
  | 'macros_verify'
  | 'expertise_radar'
  | 'universal_command'
  | 'agent_centre'
  | 'task_replay'
  | 'planner'
  | 'predictive'
  | 'collab'
  | 'graph'
  | 'continuity';

interface AdvancedModuleDef {
  id: string;
  number: number;
  name: string;
  category: 'Core Command' | 'Intelligence' | 'Creative & Spatial' | 'Personal & Life' | 'Operations & Security';
  summary: string;
  targetTab?: NavigationTab;
  hubTab?: HubTab;
  moduleKey: string;
  honestStatus: 'ACTIVE' | 'CONFIGURABLE' | 'LOCAL / OFFLINE';
  configHint: string;
}

const ADVANCED_22_MODULES: AdvancedModuleDef[] = [
  { id: 'multi_agent_command', number: 1, name: 'Multi-Agent Command Centre', category: 'Core Command', summary: '10 dedicated visual specialist workspaces for research, coding, data, creative, video & security.', hubTab: 'agent_centre', moduleKey: 'agents', honestStatus: 'ACTIVE', configHint: 'Configure default specialist routing and concurrent agent permissions in Master Control.' },
  { id: 'universal_command', number: 2, name: 'Universal Command', category: 'Core Command', summary: 'Visual multimodal directive console rendering artwork, charts, maps, runnable code & research cards.', hubTab: 'universal_command', moduleKey: 'command', honestStatus: 'ACTIVE', configHint: 'Runs visual + unified orchestration with explicit safety gates for external writes.' },
  { id: 'mission_autopilot', number: 3, name: 'Mission Autopilot', category: 'Core Command', summary: 'Autonomous multi-step mission planning, tracking, approval checkpoints, and completion logs.', targetTab: 'missions', moduleKey: 'missions', honestStatus: 'ACTIVE', configHint: 'Adjust autonomy approval level (Ask First vs Supervised) in Master Control.' },
  { id: 'computer_control', number: 4, name: 'Computer Control', category: 'Operations & Security', summary: 'Safe browser automation, DOM inspection, and web reconnaissance sessions.', targetTab: 'computer', moduleKey: 'computer', honestStatus: 'ACTIVE', configHint: 'High-risk browser actions require explicit user confirmation before execution.' },
  { id: 'ai_creative_studio', number: 5, name: 'AI Creative Studio', category: 'Creative & Spatial', summary: 'Multimodal vision inspector, SVG studio, HTML5 image editor, slide/doc creator & media lab.', targetTab: 'multimodal', moduleKey: 'multimodal', honestStatus: 'ACTIVE', configHint: 'SVG/PNG export & Canvas Image Editor run immediately; photorealistic raster models require a paid key.' },
  { id: 'memory_vault', number: 6, name: 'Memory Vault', category: 'Intelligence', summary: 'Persistent long-term personal memory with semantic recall, approval queue, and Cloud Firestore sync.', targetTab: 'memory', moduleKey: 'memory', honestStatus: 'ACTIVE', configHint: 'Inspect, edit, approve, or delete stored preferences and personal knowledge.' },
  { id: 'live_intelligence', number: 7, name: 'Live Intelligence', category: 'Intelligence', summary: 'Real-time news briefings, live atmospheric telemetry, and grounded multi-source web intelligence.', targetTab: 'search', moduleKey: 'search', honestStatus: 'ACTIVE', configHint: 'Backed by live RSS, Wikipedia, YouTube oEmbed, and Gemini Google Search grounding.' },
  { id: 'personal_life_manager', number: 8, name: 'Personal Life Manager', category: 'Personal & Life', summary: 'Daily agenda, habit streaks, wellness check-ins, and Google Calendar synchronization.', targetTab: 'life', moduleKey: 'life', honestStatus: 'ACTIVE', configHint: 'Connect Google Workspace OAuth in Connections to unlock live Google Calendar events.' },
  { id: 'security_guardian', number: 9, name: 'Security Guardian', category: 'Operations & Security', summary: 'Live self-diagnostics, risk-tier approval guardrails, sandboxed code validation & kill-switch.', targetTab: 'diagnostics_engine', moduleKey: 'diagnostics_engine', honestStatus: 'ACTIVE', configHint: 'Monitors AI core latency, persistence health, and blocks unsafe code proposals.' },
  { id: 'smart_home', number: 10, name: 'Smart Home', category: 'Personal & Life', summary: 'Real Home Assistant IoT device bridge for lights, climate, and secure scene controls.', targetTab: 'smarthome', moduleKey: 'smarthome', honestStatus: 'CONFIGURABLE', configHint: 'Requires HOME_ASSISTANT_URL and HOME_ASSISTANT_TOKEN environment variables for live devices.' },
  { id: 'business_intelligence', number: 11, name: 'Business Intelligence', category: 'Intelligence', summary: 'Budgets, financial ledger analytics, interactive Recharts KPIs, and strategic forecasting.', targetTab: 'finance', moduleKey: 'finance', honestStatus: 'ACTIVE', configHint: 'Combine with Data Analysis Agent to generate interactive KPI charts and CSV tables.' },
  { id: 'meeting_intelligence', number: 12, name: 'Meeting Intelligence', category: 'Personal & Life', summary: 'Voice-synced meeting briefings, action-item extraction, and calendar follow-up drafting.', targetTab: 'voice', moduleKey: 'voice', honestStatus: 'ACTIVE', configHint: 'Uses live audio streaming and Gemini transcription/synthesis for real-time capture.' },
  { id: 'translation', number: 13, name: 'Translation', category: 'Intelligence', summary: 'Real-time multilingual text & speech translation across global languages.', targetTab: 'chat', moduleKey: 'chat', honestStatus: 'ACTIVE', configHint: 'Supports multilingual directives seamlessly inside Chat, Voice, and Universal Command.' },
  { id: 'document_intelligence', number: 14, name: 'Document Intelligence', category: 'Intelligence', summary: 'Knowledge Base indexing, document Q&A, citation synthesis, and downloadable executive reports.', targetTab: 'knowledge', moduleKey: 'knowledge', honestStatus: 'ACTIVE', configHint: 'Save research cards or upload documents for grounded Q&A and Markdown export.' },
  { id: 'coding_lab', number: 15, name: 'Coding Lab', category: 'Operations & Security', summary: 'Software architecture, debugging, code review, and live sandboxed HTML/CSS/JS execution.', targetTab: 'coding', moduleKey: 'coding', honestStatus: 'ACTIVE', configHint: 'Includes instant live HTML/CSS/JS sandbox preview inside Visual AI responses.' },
  { id: 'workflow_automation', number: 16, name: 'Workflow Automation', category: 'Operations & Security', summary: 'Visual node-based workflow designer, scheduled routines, and multi-step trigger execution.', targetTab: 'os_workbench', moduleKey: 'automation', honestStatus: 'ACTIVE', configHint: 'Create visual trigger→agent→output graphs in OS Workbench or Automation.' },
  { id: 'visual_search', number: 17, name: 'Visual Search', category: 'Creative & Spatial', summary: 'Upload any image or screenshot for live Gemini multimodal inspection and visual source lookup.', targetTab: 'multimodal', moduleKey: 'multimodal', honestStatus: 'ACTIVE', configHint: 'Attach an image directly in the Global Command Bar or Creative Studio.' },
  { id: 'personal_ai_twin', number: 18, name: 'Personal AI Twin', category: 'Personal & Life', summary: 'Adaptive personality model, communication style calibration, and digital twin profile.', targetTab: 'personality', moduleKey: 'personality', honestStatus: 'ACTIVE', configHint: 'Customize tone, voice persona, and avatar mood in Personality & Master Control.' },
  { id: '3d_command_room', number: 19, name: '3D Command Room', category: 'Creative & Spatial', summary: 'Interactive Three.js WebGL spatial environment with living 3D robot, orbit controls & 3D data bars.', targetTab: 'spatial_command', moduleKey: 'spatial_command', honestStatus: 'ACTIVE', configHint: 'Switch lighting themes, camera presets, and quality settings inside Spatial Command.' },
  { id: 'app_builder', number: 20, name: 'App Builder', category: 'Creative & Spatial', summary: 'Conversational workspace & custom page builder with live preview and version rollback.', targetTab: 'master_control', moduleKey: 'master_control', honestStatus: 'ACTIVE', configHint: 'Ask SHEIKH AI to create custom workspace pages or redesign dashboard layouts.' },
  { id: 'offline_assistant', number: 21, name: 'Offline Assistant', category: 'Operations & Security', summary: 'Local resilience engine querying cached tasks, memories, and documents when connectivity drops.', targetTab: 'os_workbench', moduleKey: 'os_workbench', honestStatus: 'LOCAL / OFFLINE', configHint: 'Operates directly on local browser & workspace cache inside OS Workbench.' },
  { id: 'visual_task_replay', number: 22, name: 'Visual Task Replay', category: 'Core Command', summary: 'Interactive animated timeline scrubber replaying real executed commands, missions & workflows.', hubTab: 'task_replay', moduleKey: 'os_workbench', honestStatus: 'ACTIVE', configHint: 'Inspect step-by-step latency, outputs, and re-run any recorded directive in one click.' },
];

const SPECIALIST_CHOICES = [
  { slug: 'research', label: 'Research Intel' },
  { slug: 'strategy', label: 'Executive Strategy' },
  { slug: 'coding', label: 'Systems Engineer' },
  { slug: 'security', label: 'Security Guardian' },
  { slug: 'finance', label: 'Finance Analyst' },
  { slug: 'data', label: 'Data Scientist' },
];

export const IntelligenceHubView: React.FC<IntelligenceHubViewProps> = ({
  tasks,
  memories,
  masterControlState,
  launchRequest,
  onAddTask,
  onExecuteMacro,
  onRefreshMasterControl,
  onSaveLocalKnowledgeDoc,
  onReplayCommand,
  onNavigate,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<HubTab>('modules');
  const [loading, setLoading] = useState(false);

  // 22-Module Console State
  const [moduleCategoryFilter, setModuleCategoryFilter] = useState<string>('ALL');
  const [configuringModuleId, setConfiguringModuleId] = useState<string | null>(null);
  const [togglingModuleKey, setTogglingModuleKey] = useState<string | null>(null);

  // Universal Visual Command Tab State
  const [uCmdInput, setUCmdInput] = useState('');
  const [uCmdRunning, setUCmdRunning] = useState(false);
  const [uCmdResult, setUCmdResult] = useState<VisualResponsePayload | null>(null);

  // State from backend bundle
  const [plans, setPlans] = useState<DeepReasoningPlan[]>([]);
  const [collaborations, setCollaborations] = useState<AgentCollaborationSession[]>([]);
  const [nodes, setNodes] = useState<KnowledgeGraphNode[]>([]);
  const [edges, setEdges] = useState<KnowledgeGraphEdge[]>([]);
  const [checkpoints, setCheckpoints] = useState<ProjectContinuityCheckpoint[]>([]);
  const [signals, setSignals] = useState<PredictiveSignal[]>([]);
  const [predictModel, setPredictModel] = useState('');

  // Batch 3 Module States (#2 Parallel Decision, #3 Reality Check, #8 Voice Macros, #12 Expertise, #13 Radar, #14 Conversation-to-Action)
  const [macros, setMacros] = useState<VoiceMacroRecord[]>([]);
  const [macroNameInput, setMacroNameInput] = useState('');
  const [macroStepsInput, setMacroStepsInput] = useState('');
  const [decisionQuestion, setDecisionQuestion] = useState('');
  const [decisionOptionsInput, setDecisionOptionsInput] = useState('');
  const [decisionReport, setDecisionReport] = useState<ParallelDecisionReport | null>(null);
  const [realityPrompt, setRealityPrompt] = useState('');
  const [realityResult, setRealityResult] = useState<RealityCheckResult | null>(null);
  const [expertiseDomain, setExpertiseDomain] = useState('');
  const [expertiseResult, setExpertiseResult] = useState<ExpertiseSynthesis | null>(null);
  const [radarTopic, setRadarTopic] = useState('');
  const [radarExternalNotes, setRadarExternalNotes] = useState('');
  const [radarReport, setRadarReport] = useState<OpportunityRadarReport | null>(null);
  const [c2aTranscript, setC2aTranscript] = useState('');
  const [c2aTopic, setC2aTopic] = useState('');
  const [c2aResult, setC2aResult] = useState<ConversationActionResult | null>(null);
  const [approvedActionIds, setApprovedActionIds] = useState<Record<string, boolean>>({});

  // Form states
  const [objective, setObjective] = useState('');
  const [planContext, setPlanContext] = useState('');
  const [depth, setDepth] = useState<'HIGH' | 'XHIGH'>('XHIGH');

  const [collabTopic, setCollabTopic] = useState('');
  const [selectedAgents, setSelectedAgents] = useState<string[]>(['research', 'strategy', 'coding', 'security']);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [newNodeLabel, setNewNodeLabel] = useState('');
  const [newNodeKind, setNewNodeKind] = useState<KnowledgeGraphNode['kind']>('project');
  const [newNodeSummary, setNewNodeSummary] = useState('');
  const [connectToId, setConnectToId] = useState('');
  const [relationLabel, setRelationLabel] = useState('relates_to');
  const [extractText, setExtractText] = useState('');

  const [chkName, setChkName] = useState('');
  const [chkTab, setChkTab] = useState<NavigationTab>('missions');
  const [chkSummary, setChkSummary] = useState('');
  const [chkNextStep, setChkNextStep] = useState('');

  const loadBundle = async () => {
    try {
      const [b, macroRes] = await Promise.all([
        evolutionApi.getIntelligenceBundle(),
        evolutionApi.listVoiceMacros().catch(() => ({ macros: [] as VoiceMacroRecord[] })),
      ]);
      setPlans(b.plans || []);
      setCollaborations(b.collaborations || []);
      setNodes(b.nodes || []);
      setEdges(b.edges || []);
      setCheckpoints(b.checkpoints || []);
      setMacros(macroRes.macros || []);
      if (!selectedNodeId && b.nodes?.[0]) setSelectedNodeId(b.nodes[0].id);
    } catch (err: any) {
      onNotify('Intelligence Hub', err?.message || 'Failed to load intelligence state.', 'alert');
    }
  };

  useEffect(() => {
    loadBundle();
  }, []);

  useEffect(() => {
    const sub = launchRequest?.subMode;
    if (
      sub &&
      [
        'modules',
        'macros_verify',
        'expertise_radar',
        'universal_command',
        'agent_centre',
        'task_replay',
        'planner',
        'predictive',
        'collab',
        'graph',
        'continuity',
      ].includes(sub)
    ) {
      setActiveTab(sub as HubTab);
    }
  }, [launchRequest?.id]);

  const handleSaveMacro = async (e: React.FormEvent) => {
    e.preventDefault();
    const steps = macroStepsInput
      .split(/\n|,|->/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!macroNameInput.trim() || steps.length === 0) return;
    setLoading(true);
    try {
      const res = await evolutionApi.saveVoiceMacro({
        name: macroNameInput.trim(),
        steps,
      });
      setMacros(res.macros);
      setMacroNameInput('');
      setMacroStepsInput('');
      onNotify('Voice Macro Saved', `Say "Run macro ${res.macro.name}" anytime.`, 'success');
    } catch (err: any) {
      onNotify('Macro Error', err?.message || 'Failed to save macro.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  const handleRunMacro = async (macro: VoiceMacroRecord) => {
    setLoading(true);
    try {
      const res = await evolutionApi.runVoiceMacroRecord(macro.id);
      setMacros(res.macros);
      if (onExecuteMacro) {
        onExecuteMacro(macro.steps, macro.name);
      } else {
        onNotify('Macro Recorded', `Executed "${macro.name}" (${macro.steps.length} step(s)).`, 'success');
      }
    } catch (err: any) {
      onNotify('Macro Execution Error', err?.message || 'Failed to run macro.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  const handleRunParallelDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionQuestion.trim()) return;
    setLoading(true);
    try {
      const options = decisionOptionsInput
        .split(/[,;\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await evolutionApi.runParallelDecision({
        question: decisionQuestion.trim(),
        options: options.length > 0 ? options : undefined,
      });
      setDecisionReport(res.report);
      onNotify('Decision Matrix Ready', `Evaluated ${res.report.options.length} parallel branches.`, 'success');
    } catch (err: any) {
      onNotify('Parallel Decision Error', err?.message || 'Evaluation failed.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  const handleRunRealityCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!realityPrompt.trim()) return;
    setLoading(true);
    try {
      const res = await evolutionApi.runRealityCheck(realityPrompt.trim());
      setRealityResult(res.result);
      onNotify('Reality Check Complete', `Audit finished (${res.result.modelsUsed.join(' + ')}).`, 'success');
    } catch (err: any) {
      onNotify('Reality Check Error', err?.message || 'Verification failed.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  const handleRunExpertise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expertiseDomain.trim()) return;
    setLoading(true);
    try {
      const res = await evolutionApi.synthesizeExpertise({
        domain: expertiseDomain.trim(),
        memories: memories.map((m) => ({ title: m.title, content: m.content, category: m.category })),
        tasks: tasks.map((t) => ({ title: t.title, status: t.status, priority: t.priority })),
      });
      setExpertiseResult(res.expertise);
      onNotify('Expertise Profile Ready', `Synthesized grounded insights for "${res.expertise.domain}".`, 'success');
    } catch (err: any) {
      onNotify('Expertise Engine Error', err?.message || 'Synthesis failed.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  const handleScanRadar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!radarTopic.trim()) return;
    setLoading(true);
    try {
      const res = await evolutionApi.scanOpportunityRadar({
        focusTopic: radarTopic.trim(),
        externalNotes: radarExternalNotes.trim() || undefined,
        recentTopics: tasks.slice(0, 6).map((t) => t.title),
      });
      setRadarReport(res.report);
      onNotify('Opportunity Radar Complete', `Found ${res.report.items.length} structured signals.`, 'success');
    } catch (err: any) {
      onNotify('Radar Error', err?.message || 'Opportunity scan failed.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  const handleExtractC2A = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!c2aTranscript.trim()) return;
    setLoading(true);
    try {
      const res = await evolutionApi.extractConversationActions({
        transcript: c2aTranscript.trim(),
        contextTopic: c2aTopic.trim() || undefined,
      });
      setC2aResult(res.result);
      setApprovedActionIds({});
      onNotify('Actions Extracted', `${res.result.actions.length} item(s) awaiting your approval.`, 'info');
    } catch (err: any) {
      onNotify('Extraction Error', err?.message || 'Failed to extract actions.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objective.trim()) return;
    setLoading(true);
    try {
      const res = await evolutionApi.createReasoningPlan({ objective, context: planContext, depth });
      setPlans((prev) => [res.plan, ...prev]);
      setObjective('');
      setPlanContext('');
      onNotify('Deep Plan Ready', `Generated ${res.plan.steps.length}-step plan via ${res.plan.modelUsed}.`, 'success');
    } catch (err: any) {
      onNotify('Planner Error', err?.message || 'Unable to generate plan.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  const handleRunPredictive = async () => {
    setLoading(true);
    try {
      const res = await evolutionApi.runPredictiveIntelligence({
        tasks: tasks.map((t) => ({ title: t.title, status: t.status, priority: t.priority, dueDate: t.dueDate })),
        memories: memories.map((m) => ({ content: m.content, category: m.category })),
      });
      setSignals(res.signals || []);
      setPredictModel(res.modelUsed);
      onNotify('Predictive Scan Complete', `Identified ${res.signals.length} actionable workspace signals.`, 'success');
    } catch (err: any) {
      onNotify('Predictive Error', err?.message || 'Unable to run predictive scan.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  const handleRunCollab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collabTopic.trim() || selectedAgents.length < 2) return;
    setLoading(true);
    try {
      const res = await evolutionApi.runAgentCollaboration({ topic: collabTopic, agentSlugs: selectedAgents, rounds: 2 });
      setCollaborations((prev) => [res.session, ...prev]);
      setCollabTopic('');
      onNotify('Agent Consensus Reached', `${res.session.participants.length} agents synthesized a decision.`, 'success');
    } catch (err: any) {
      onNotify('Collaboration Error', err?.message || 'Agent collaboration failed.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  const handleAddNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNodeLabel.trim()) return;
    setLoading(true);
    try {
      const res = await evolutionApi.addGraphNode({
        label: newNodeLabel,
        kind: newNodeKind,
        summary: newNodeSummary || `${newNodeKind} entity in personal knowledge graph`,
        connectToNodeId: connectToId || undefined,
        relation: relationLabel,
      });
      setNodes(res.nodes);
      setEdges(res.edges);
      setSelectedNodeId(res.node.id);
      setNewNodeLabel('');
      setNewNodeSummary('');
      onNotify('Knowledge Graph Updated', `Added entity "${res.node.label}".`, 'success');
    } catch (err: any) {
      onNotify('Graph Error', err?.message || 'Failed to add node.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  const handleExtractGraph = async () => {
    if (!extractText.trim()) return;
    setLoading(true);
    try {
      const res = await evolutionApi.extractGraphFromText(extractText);
      setNodes(res.nodes);
      setEdges(res.edges);
      setExtractText('');
      onNotify('Entities Extracted', `Added ${res.addedNodes.length} nodes & ${res.addedEdges.length} links.`, 'success');
    } catch (err: any) {
      onNotify('Extraction Error', err?.message || 'Failed to extract entities.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCheckpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chkName.trim()) return;
    setLoading(true);
    try {
      const res = await evolutionApi.saveCheckpoint({
        projectName: chkName,
        tab: chkTab,
        summary: chkSummary || 'Active project state captured for seamless resumption.',
        nextStep: chkNextStep || 'Resume work on primary deliverable.',
      });
      setCheckpoints(res.checkpoints);
      setChkName('');
      setChkSummary('');
      setChkNextStep('');
      onNotify('Checkpoint Saved', `Saved continuity state for "${res.checkpoint.projectName}".`, 'success');
    } catch (err: any) {
      onNotify('Checkpoint Error', err?.message || 'Failed to save checkpoint.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  // Compute radial coordinates for Knowledge Graph SVG
  const graphLayout = useMemo(() => {
    const cx = 300;
    const cy = 190;
    const coords = new Map<string, { x: number; y: number }>();
    nodes.forEach((n, idx) => {
      if (idx === 0) {
        coords.set(n.id, { x: cx, y: cy });
      } else {
        const ring = idx <= 7 ? 120 : 165;
        const countInRing = Math.max(1, Math.min(7, nodes.length - 1));
        const angle = ((idx - 1) / countInRing) * Math.PI * 2 - Math.PI / 2;
        coords.set(n.id, {
          x: cx + Math.cos(angle) * ring,
          y: cy + Math.sin(angle) * (ring * 0.72),
        });
      }
    });
    return coords;
  }, [nodes]);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;
  const disabledModules = masterControlState?.visual.disabledModules || [];

  const handleToggleModule = async (mod: AdvancedModuleDef) => {
    setTogglingModuleKey(mod.id);
    try {
      const currentlyDisabled = disabledModules.includes(mod.id) || disabledModules.includes(mod.moduleKey);
      const nextDisabled = currentlyDisabled
        ? disabledModules.filter((k) => k !== mod.id && k !== mod.moduleKey)
        : Array.from(new Set([...disabledModules, mod.id]));

      await masterControlApi.applyPatch(
        {
          visual: {
            ...(masterControlState?.visual || getDefaultMasterControlState().visual),
            disabledModules: nextDisabled,
          },
        },
        `${currentlyDisabled ? 'Enabled' : 'Disabled'} module: ${mod.name}`
      );
      await onRefreshMasterControl?.();
      onNotify(
        currentlyDisabled ? 'Module Enabled' : 'Module Disabled',
        `${mod.name} is now ${currentlyDisabled ? 'enabled' : 'disabled'}.`,
        'info'
      );
    } catch (err: any) {
      onNotify('Module Toggle Failed', err?.message || 'Unable to save module state.', 'alert');
    } finally {
      setTogglingModuleKey(null);
    }
  };

  const handleRunUniversalVisualCommand = async (e?: React.FormEvent, overridePrompt?: string) => {
    if (e) e.preventDefault();
    const q = (overridePrompt ?? uCmdInput).trim();
    if (!q || uCmdRunning) return;
    setUCmdRunning(true);
    try {
      const { visual: res } = await evolutionApi.generateVisualResponse(q);
      setUCmdResult(res);
      if (!overridePrompt) setUCmdInput('');
      onNotify('Visual Command Executed', res.headline, 'success');
    } catch (err: any) {
      onNotify('Universal Command Error', err?.message || 'Execution failed.', 'alert');
    } finally {
      setUCmdRunning(false);
    }
  };

  const filteredModules = useMemo(() => {
    if (moduleCategoryFilter === 'ALL') return ADVANCED_22_MODULES;
    return ADVANCED_22_MODULES.filter((m) => m.category === moduleCategoryFilter);
  }, [moduleCategoryFilter]);

  const configuringModule = ADVANCED_22_MODULES.find((m) => m.id === configuringModuleId) || null;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-14">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--sheikh-border)] pb-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-[var(--sheikh-accent)]">
            SHEIKH AI · Advanced Intelligence Operating Suite
          </div>
          <h1 className="text-2xl font-bold text-[var(--sheikh-text-strong)] tracking-tight mt-0.5">
            Advanced Intelligence Modules &amp; Command Hub
          </h1>
          <p className="text-xs text-[var(--sheikh-text-muted)] mt-1">
            Launch, enable/disable, and configure all 22 SHEIKH AI intelligence modules, plus run Universal Visual Command, 10-Agent Workspaces, Visual Task Replay, and Deep Reasoning.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('spatial_command')}
          className="px-3.5 py-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/40 text-xs font-medium text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/10 flex items-center gap-2 shrink-0 self-start"
        >
          <Compass size={14} />
          <span>Inspect in 3D Command Room</span>
        </button>
      </div>

      {/* Tab Strip */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'modules' as HubTab, label: 'All 22 Modules', icon: <Layers size={14} /> },
          { id: 'macros_verify' as HubTab, label: `Macros & Verify (${macros.length})`, icon: <Scale size={14} /> },
          { id: 'expertise_radar' as HubTab, label: 'Expertise & Radar', icon: <Radar size={14} /> },
          { id: 'universal_command' as HubTab, label: 'Universal Command', icon: <Terminal size={14} /> },
          { id: 'agent_centre' as HubTab, label: 'Multi-Agent Centre (10)', icon: <Bot size={14} /> },
          { id: 'task_replay' as HubTab, label: 'Visual Task Replay', icon: <Film size={14} /> },
          { id: 'planner' as HubTab, label: 'Deep Planner', icon: <Brain size={14} /> },
          { id: 'predictive' as HubTab, label: 'Predictive Intel', icon: <Sparkles size={14} /> },
          { id: 'collab' as HubTab, label: 'Agent Collab', icon: <Users size={14} /> },
          { id: 'graph' as HubTab, label: `Knowledge Graph (${nodes.length})`, icon: <Network size={14} /> },
          { id: 'continuity' as HubTab, label: `Continuity (${checkpoints.length})`, icon: <History size={14} /> },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-colors ${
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

      {/* TAB 0: 22 ADVANCED INTELLIGENCE MODULES SUITE */}
      {activeTab === 'modules' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {['ALL', 'Core Command', 'Intelligence', 'Creative & Spatial', 'Personal & Life', 'Operations & Security'].map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setModuleCategoryFilter(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors ${
                      moduleCategoryFilter === cat
                        ? 'bg-[var(--sheikh-accent)]/18 border-[var(--sheikh-accent)] text-[var(--sheikh-accent)] font-semibold'
                        : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)]'
                    }`}
                  >
                    {cat}
                  </button>
                )
              )}
            </div>
            <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
              {ADVANCED_22_MODULES.filter((m) => !disabledModules.includes(m.id)).length} / 22 Enabled
            </div>
          </div>

          {configuringModule && (
            <div className="p-4 rounded-2xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/45 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)]">
                    Module #{configuringModule.number} Configuration · {configuringModule.category}
                  </div>
                  <h3 className="text-sm font-bold text-[var(--sheikh-text-strong)]">{configuringModule.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setConfiguringModuleId(null)}
                  className="p-1 text-[var(--sheikh-text-muted)] hover:text-white"
                >
                  <X size={15} />
                </button>
              </div>
              <p className="text-xs text-[var(--sheikh-text-muted)]">{configuringModule.configHint}</p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (configuringModule.hubTab) setActiveTab(configuringModule.hubTab);
                    else if (configuringModule.targetTab) onNavigate(configuringModule.targetTab);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs"
                >
                  Launch {configuringModule.name}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('master_control')}
                  className="px-3 py-1.5 rounded-lg border border-[var(--sheikh-border)] text-xs text-[var(--sheikh-text)] hover:border-[var(--sheikh-accent)]"
                >
                  Open Master Control Rules
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredModules.map((mod) => {
              const isDisabled = disabledModules.includes(mod.id) || disabledModules.includes(mod.moduleKey);
              const isBusy = togglingModuleKey === mod.id;
              return (
                <div
                  key={mod.id}
                  className={`titanium-panel p-4 rounded-2xl border flex flex-col justify-between gap-3 transition-all ${
                    isDisabled ? 'opacity-55 border-[var(--sheikh-border)]' : 'border-sky-400/20 hover:border-[var(--sheikh-accent)]/50'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)]">
                        #{String(mod.number).padStart(2, '0')} · {mod.category}
                      </span>
                      <span
                        className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border ${
                          isDisabled
                            ? 'bg-slate-800 border-slate-600 text-slate-400'
                            : mod.honestStatus === 'CONFIGURABLE'
                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                            : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                        }`}
                      >
                        {isDisabled ? 'DISABLED' : mod.honestStatus}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[var(--sheikh-text-strong)]">{mod.name}</h3>
                    <p className="text-xs text-[var(--sheikh-text-muted)] leading-relaxed">{mod.summary}</p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--sheikh-border)]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleModule(mod)}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-mono inline-flex items-center gap-1 transition-colors ${
                          isDisabled
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                            : 'border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] text-[var(--sheikh-text-muted)] hover:text-rose-300 hover:border-rose-400/40'
                        }`}
                        title={isDisabled ? 'Enable module' : 'Disable module'}
                      >
                        {isBusy ? <Loader2 size={10} className="animate-spin" /> : <Power size={10} />}
                        <span>{isDisabled ? 'Enable' : 'Disable'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfiguringModuleId(configuringModuleId === mod.id ? null : mod.id)}
                        className="px-2 py-1 rounded-lg border border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] text-[10px] font-mono text-[var(--sheikh-text)] hover:border-[var(--sheikh-accent)] inline-flex items-center gap-1"
                      >
                        <Sliders size={10} />
                        <span>Config</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={isDisabled}
                      onClick={() => {
                        if (mod.hubTab) setActiveTab(mod.hubTab);
                        else if (mod.targetTab) onNavigate(mod.targetTab);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[11px] font-mono text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/25 disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <span>Launch</span>
                      <ArrowUpRight size={11} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB: UNIVERSAL COMMAND VISUAL STUDIO */}
      {activeTab === 'universal_command' && (
        <div className="space-y-4">
          <div className="titanium-panel-glow rounded-2xl p-5 space-y-4">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--sheikh-accent)]">
                Module #02 · Universal Command Intelligence
              </div>
              <h2 className="text-base font-bold text-[var(--sheikh-text-strong)] mt-0.5">
                Multimodal Visual Execution Console
              </h2>
              <p className="text-xs text-[var(--sheikh-text-muted)]">
                Issue any natural-language instruction to generate exportable artwork, interactive Recharts dashboards, live OpenStreetMap maps, verified research cards, runnable code widgets, or downloadable reports.
              </p>
            </div>
            <form onSubmit={(e) => handleRunUniversalVisualCommand(e)} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={uCmdInput}
                onChange={(e) => setUCmdInput(e.target.value)}
                placeholder="e.g., Chart quarterly cloud AI adoption, map Dubai to Riyadh, or create a titanium AI emblem..."
                className="flex-1 bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/40 focus:border-[var(--sheikh-accent)] rounded-xl px-4 py-3 text-sm text-[var(--sheikh-text-strong)] outline-hidden"
              />
              <button
                type="submit"
                disabled={uCmdRunning || !uCmdInput.trim()}
                className="px-5 py-3 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50"
              >
                {uCmdRunning ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                <span>{uCmdRunning ? 'Executing...' : 'Execute Visual Command'}</span>
              </button>
            </form>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Create a futuristic holographic shield emblem',
                'Chart top 6 AI benchmarks with KPI summary',
                'Map route from London to Oxford',
                'Research recent SpaceX Starship milestones with sources',
                'Build an interactive dark-mode currency & tip calculator',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => handleRunUniversalVisualCommand(undefined, sample)}
                  className="text-[11px] px-2.5 py-1 rounded-md bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/50 text-[var(--sheikh-text)] hover:text-[var(--sheikh-accent)]"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          {uCmdRunning && (
            <div className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 flex items-center gap-3 text-xs">
              <Loader2 size={16} className="animate-spin text-[var(--sheikh-accent)]" />
              <span>Coordinating Visual AI pipeline and real external sources...</span>
            </div>
          )}

          {uCmdResult && !uCmdRunning && (
            <VisualResponseRenderer
              payload={uCmdResult}
              onNavigate={onNavigate}
              onSaveToKnowledgeVault={onSaveLocalKnowledgeDoc}
              onNotify={onNotify}
            />
          )}
        </div>
      )}

      {/* TAB: MULTI-AGENT COMMAND CENTRE (10 DEDICATED VISUAL WORKSPACES) */}
      {activeTab === 'agent_centre' && (
        <VisualAgentWorkspaces
          onNavigate={onNavigate}
          onNotify={onNotify}
          onSaveToKnowledgeVault={onSaveLocalKnowledgeDoc}
        />
      )}

      {/* TAB: VISUAL TASK REPLAY */}
      {activeTab === 'task_replay' && (
        <VisualTaskReplayPanel
          onReplayCommand={onReplayCommand}
          onNotify={onNotify}
        />
      )}

      {/* TAB 1: DEEP REASONING & TASK PLANNER */}
      {activeTab === 'planner' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreatePlan} className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Deep Multi-Step Task Planner</div>
            <div className="space-y-1.5">
              <label className="text-xs text-[var(--sheikh-text-muted)]">Objective</label>
              <textarea
                rows={3}
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="e.g., Launch a Q3 product research dossier, prototype a landing page, and prepare an executive briefing"
                className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)] focus:outline-none focus:border-[var(--sheikh-accent)]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-[var(--sheikh-text-muted)]">Additional Context / Constraints</label>
              <input
                value={planContext}
                onChange={(e) => setPlanContext(e.target.value)}
                placeholder="Deadlines, budget limits, required approvals..."
                className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)] focus:outline-none focus:border-[var(--sheikh-accent)]"
              />
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--sheikh-text-muted)]">Gemini Thinking Depth</span>
              <div className="flex gap-1.5">
                {(['HIGH', 'XHIGH'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDepth(d)}
                    className={`px-2.5 py-1 rounded-lg font-mono text-[11px] border ${
                      depth === d
                        ? 'bg-[var(--sheikh-accent)]/20 border-[var(--sheikh-accent)] text-[var(--sheikh-accent)]'
                        : 'border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="submit"
              disabled={loading || !objective.trim()}
              className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Brain size={14} />}
              <span>Generate Deep Reasoning Plan</span>
            </button>
          </form>

          <div className="lg:col-span-2 space-y-4">
            {plans.length === 0 ? (
              <div className="titanium-panel p-8 rounded-2xl border border-[var(--sheikh-border)] text-center text-xs text-[var(--sheikh-text-muted)]">
                Enter an objective on the left to decompose it into dependency-aware agent steps with verification criteria.
              </div>
            ) : (
              plans.map((p) => (
                <div key={p.id} className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">{p.objective}</h3>
                      <p className="text-xs text-[var(--sheikh-text-muted)] mt-1">{p.executiveStrategy}</p>
                    </div>
                    <div className="text-right font-mono text-[11px] shrink-0">
                      <div className="text-[var(--sheikh-accent)] tabular-nums">{p.confidenceScore}% confidence</div>
                      <div className="text-[var(--sheikh-text-muted)]">{p.riskLevel} RISK · {p.modelUsed}</div>
                    </div>
                  </div>
                  <div className="text-xs px-3 py-2 rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] text-[var(--sheikh-text)]">
                    <span className="font-mono text-[var(--sheikh-accent)]">Reasoning Trace: </span>
                    {p.thinkingSummary}
                  </div>
                  <div className="divide-y divide-[var(--sheikh-border)] border border-[var(--sheikh-border)] rounded-xl overflow-hidden">
                    {p.steps.map((st) => (
                      <div key={st.id} className="p-3 bg-[var(--sheikh-bg)]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">
                            <span className="font-mono text-[var(--sheikh-accent)] mr-2">0{st.order}</span>
                            {st.title}
                          </div>
                          <div className="text-[11px] text-[var(--sheikh-text-muted)] mt-0.5">{st.rationale}</div>
                          <div className="text-[10px] font-mono text-emerald-400 mt-1">
                            Verify: {st.verificationCriteria}
                          </div>
                        </div>
                        <div className="text-right font-mono text-[10px] text-[var(--sheikh-text-muted)] shrink-0">
                          <div className="text-[var(--sheikh-accent)]">agent:{st.agentSlug}</div>
                          <div className="tabular-nums">~{st.estimatedMinutes}m</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PREDICTIVE INTELLIGENCE */}
      {activeTab === 'predictive' && (
        <div className="space-y-4">
          <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Workspace Predictive Signal Engine</h2>
              <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
                Analyzes your live tasks ({tasks.length}), memories ({memories.length}), knowledge graph ({nodes.length} entities), and project checkpoints ({checkpoints.length}) to surface proactive next actions.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunPredictive}
              disabled={loading}
              className="px-4 py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center gap-2 shrink-0"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              <span>Run Predictive Scan</span>
            </button>
          </div>

          {signals.length === 0 ? (
            <div className="titanium-panel p-8 rounded-2xl border border-[var(--sheikh-border)] text-center text-xs text-[var(--sheikh-text-muted)]">
              Click &ldquo;Run Predictive Scan&rdquo; to inspect real workspace priorities, bottlenecks, and recommended next steps.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {signals.map((sig) => (
                <div key={sig.id} className="titanium-panel p-4 rounded-xl border border-[var(--sheikh-border)] space-y-2">
                  <div className="flex items-center justify-between text-[10px] font-mono uppercase">
                    <span className="text-[var(--sheikh-accent)]">{sig.category}</span>
                    <span className={sig.urgency === 'high' ? 'text-amber-400' : 'text-[var(--sheikh-text-muted)]'}>
                      {sig.urgency} urgency · {Math.round(sig.confidence * 100)}% · {predictModel}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">{sig.title}</div>
                  <p className="text-xs text-[var(--sheikh-text-muted)]">{sig.rationale}</p>
                  <div className="text-xs text-[var(--sheikh-text)] pt-1 border-t border-[var(--sheikh-border)] flex items-center justify-between gap-2">
                    <span>{sig.recommendedAction}</span>
                    {sig.suggestedTab && (
                      <button
                        type="button"
                        onClick={() => onNavigate(sig.suggestedTab!)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--sheikh-accent)]/15 text-[var(--sheikh-accent)] font-mono text-[11px] flex items-center gap-1 shrink-0"
                      >
                        <span>Go</span>
                        <ArrowUpRight size={12} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AGENT-TO-AGENT COLLABORATION */}
      {activeTab === 'collab' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleRunCollab} className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Multi-Agent Collaboration Room</div>
            <div className="space-y-1.5">
              <label className="text-xs text-[var(--sheikh-text-muted)]">Problem or Decision Topic</label>
              <textarea
                rows={3}
                value={collabTopic}
                onChange={(e) => setCollabTopic(e.target.value)}
                placeholder="e.g., Architecture and go-to-market plan for a privacy-first AI mobile companion"
                className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-[var(--sheikh-text-muted)]">Select 2–4 Specialist Agents</label>
              <div className="grid grid-cols-2 gap-1.5">
                {SPECIALIST_CHOICES.map((ag) => {
                  const active = selectedAgents.includes(ag.slug);
                  return (
                    <button
                      key={ag.slug}
                      type="button"
                      onClick={() =>
                        setSelectedAgents((prev) =>
                          prev.includes(ag.slug)
                            ? prev.filter((s) => s !== ag.slug)
                            : prev.length < 4
                            ? [...prev, ag.slug]
                            : prev
                        )
                      }
                      className={`px-2.5 py-1.5 rounded-lg border text-xs text-left ${
                        active
                          ? 'bg-[var(--sheikh-accent)]/20 border-[var(--sheikh-accent)] text-[var(--sheikh-accent)] font-medium'
                          : 'border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)]'
                      }`}
                    >
                      {ag.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="submit"
              disabled={loading || !collabTopic.trim() || selectedAgents.length < 2}
              className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Users size={14} />}
              <span>Launch Agent Collaboration</span>
            </button>
          </form>

          <div className="lg:col-span-2 space-y-4">
            {collaborations.length === 0 ? (
              <div className="titanium-panel p-8 rounded-2xl border border-[var(--sheikh-border)] text-center text-xs text-[var(--sheikh-text-muted)]">
                Select specialist agents and submit a topic to observe multi-round handoffs and a synthesized executive decision.
              </div>
            ) : (
              collaborations.map((c) => (
                <div key={c.id} className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">{c.topic}</h3>
                    <span className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">{c.modelUsed}</span>
                  </div>
                  <div className="space-y-2.5">
                    {c.turns.map((turn) => (
                      <div key={turn.id} className="p-3 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)]">
                        <div className="flex items-center justify-between text-[11px] font-mono">
                          <span className="text-[var(--sheikh-accent)] font-semibold">
                            R{turn.round} · {turn.agentName} ({turn.role})
                          </span>
                          {turn.handoffTo && (
                            <span className="text-amber-400">→ handoff: {turn.handoffTo}</span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--sheikh-text)] mt-1.5 leading-relaxed">{turn.message}</p>
                      </div>
                    ))}
                  </div>
                  <div className="p-3.5 rounded-xl bg-[var(--sheikh-accent)]/10 border border-[var(--sheikh-accent)]/30 space-y-1.5">
                    <div className="text-[11px] font-mono uppercase text-[var(--sheikh-accent)]">Synthesized Consensus</div>
                    <p className="text-xs text-[var(--sheikh-text-strong)]">{c.synthesizedDecision}</p>
                    {c.actionItems.length > 0 && (
                      <ul className="list-disc pl-4 text-xs text-[var(--sheikh-text-muted)] space-y-0.5 pt-1">
                        {c.actionItems.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: PERSONAL KNOWLEDGE GRAPH */}
      {activeTab === 'graph' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 titanium-panel p-4 rounded-2xl border border-[var(--sheikh-border)] space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">
                Interactive Personal Knowledge Graph ({nodes.length} nodes · {edges.length} edges)
              </div>
              {selectedNode && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await evolutionApi.deleteGraphNode(selectedNode.id);
                    setNodes(res.nodes);
                    setEdges(res.edges);
                    setSelectedNodeId(res.nodes[0]?.id || null);
                  }}
                  className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1"
                >
                  <Trash2 size={12} />
                  <span>Delete Selected</span>
                </button>
              )}
            </div>

            <div className="rounded-xl bg-[#050912] border border-slate-800 overflow-hidden">
              <svg viewBox="0 0 600 380" className="w-full h-[360px]">
                {edges.map((e) => {
                  const a = graphLayout.get(e.sourceId);
                  const b = graphLayout.get(e.targetId);
                  if (!a || !b) return null;
                  const mx = (a.x + b.x) / 2;
                  const my = (a.y + b.y) / 2;
                  return (
                    <g key={e.id}>
                      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#0ea5e9" strokeOpacity={0.45} strokeWidth={1.5} />
                      <text x={mx} y={my - 4} textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">
                        {e.relation}
                      </text>
                    </g>
                  );
                })}
                {nodes.map((n) => {
                  const pos = graphLayout.get(n.id);
                  if (!pos) return null;
                  const isSel = n.id === selectedNodeId;
                  const color =
                    n.kind === 'project'
                      ? '#00d4ff'
                      : n.kind === 'agent'
                      ? '#eab308'
                      : n.kind === 'person'
                      ? '#34d399'
                      : '#818cf8';
                  return (
                    <g key={n.id} onClick={() => setSelectedNodeId(n.id)} style={{ cursor: 'pointer' }}>
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={isSel ? 22 : 17}
                        fill="#0f172a"
                        stroke={color}
                        strokeWidth={isSel ? 3 : 1.8}
                      />
                      <text x={pos.x} y={pos.y + 32} textAnchor="middle" fill="#e2e8f0" fontSize="10" fontWeight="600">
                        {n.label.slice(0, 22)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {selectedNode && (
              <div className="p-3.5 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[var(--sheikh-text-strong)]">{selectedNode.label}</span>
                  <span className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)]">
                    {selectedNode.kind} · {selectedNode.sourceType}
                  </span>
                </div>
                <p className="text-xs text-[var(--sheikh-text-muted)]">{selectedNode.summary}</p>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <form onSubmit={handleAddNode} className="titanium-panel p-4 rounded-2xl border border-[var(--sheikh-border)] space-y-3">
              <div className="text-xs font-semibold text-[var(--sheikh-text-strong)] flex items-center gap-1.5">
                <Plus size={14} className="text-[var(--sheikh-accent)]" />
                <span>Add Knowledge Entity</span>
              </div>
              <input
                value={newNodeLabel}
                onChange={(e) => setNewNodeLabel(e.target.value)}
                placeholder="Entity label (e.g., Apollo Launch)"
                className="w-full rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-1.5 text-xs"
              />
              <select
                value={newNodeKind}
                onChange={(e) => setNewNodeKind(e.target.value as KnowledgeGraphNode['kind'])}
                className="w-full rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-1.5 text-xs"
              >
                <option value="project">Project</option>
                <option value="person">Person</option>
                <option value="concept">Concept</option>
                <option value="goal">Goal</option>
                <option value="document">Document</option>
                <option value="agent">Agent</option>
                <option value="tool">Tool</option>
              </select>
              <input
                value={newNodeSummary}
                onChange={(e) => setNewNodeSummary(e.target.value)}
                placeholder="Brief summary"
                className="w-full rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-1.5 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={connectToId}
                  onChange={(e) => setConnectToId(e.target.value)}
                  className="rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-2 py-1.5 text-xs"
                >
                  <option value="">Link to node...</option>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>{n.label}</option>
                  ))}
                </select>
                <input
                  value={relationLabel}
                  onChange={(e) => setRelationLabel(e.target.value)}
                  placeholder="Relation"
                  className="rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-2 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !newNodeLabel.trim()}
                className="w-full py-2 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs"
              >
                Add to Graph
              </button>
            </form>

            <div className="titanium-panel p-4 rounded-2xl border border-[var(--sheikh-border)] space-y-2.5">
              <div className="text-xs font-semibold text-[var(--sheikh-text-strong)] flex items-center gap-1.5">
                <GitBranch size={14} className="text-[var(--sheikh-accent)]" />
                <span>AI Entity &amp; Link Extractor</span>
              </div>
              <textarea
                rows={3}
                value={extractText}
                onChange={(e) => setExtractText(e.target.value)}
                placeholder="Paste project notes, meeting highlights, or research text to extract nodes and relationships automatically..."
                className="w-full rounded-lg bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={handleExtractGraph}
                disabled={loading || !extractText.trim()}
                className="w-full py-2 rounded-lg border border-[var(--sheikh-accent)] text-[var(--sheikh-accent)] hover:bg-[var(--sheikh-accent)]/10 text-xs font-medium"
              >
                Extract into Knowledge Graph
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PROJECT CONTINUITY & CONTEXT-AWARE TASK RESUMPTION */}
      {activeTab === 'continuity' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleSaveCheckpoint} className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-3">
            <div className="text-sm font-semibold text-[var(--sheikh-text-strong)] flex items-center gap-2">
              <BookmarkCheck size={15} className="text-[var(--sheikh-accent)]" />
              <span>Save Project Checkpoint</span>
            </div>
            <input
              value={chkName}
              onChange={(e) => setChkName(e.target.value)}
              placeholder="Project or initiative name"
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            />
            <select
              value={chkTab}
              onChange={(e) => setChkTab(e.target.value as NavigationTab)}
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            >
              <option value="missions">Mission Control</option>
              <option value="research">Research Lab</option>
              <option value="creative_lab">Creative Intelligence Lab</option>
              <option value="os_workbench">OS Workbench</option>
              <option value="coding">Coding Studio</option>
              <option value="spatial_command">3D Command Room</option>
            </select>
            <textarea
              rows={2}
              value={chkSummary}
              onChange={(e) => setChkSummary(e.target.value)}
              placeholder="Where you left off..."
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            />
            <input
              value={chkNextStep}
              onChange={(e) => setChkNextStep(e.target.value)}
              placeholder="Exact next step on resume"
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={loading || !chkName.trim()}
              className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs"
            >
              Save Continuity Checkpoint
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {checkpoints.length === 0 ? (
              <div className="titanium-panel p-8 rounded-2xl border border-[var(--sheikh-border)] text-center text-xs text-[var(--sheikh-text-muted)]">
                Save a project checkpoint to preserve exact context and resume multi-day initiatives in one click.
              </div>
            ) : (
              checkpoints.map((cp) => (
                <div key={cp.id} className="titanium-panel p-4 rounded-xl border border-[var(--sheikh-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">{cp.projectName}</div>
                    <p className="text-xs text-[var(--sheikh-text-muted)]">{cp.summary}</p>
                    <div className="text-xs text-[var(--sheikh-accent)] font-mono">Next: {cp.nextStep}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onNotify('Context Resumed', `Resuming "${cp.projectName}" → ${cp.nextStep}`, 'success');
                        onNavigate(cp.tab);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center gap-1"
                    >
                      <Play size={12} />
                      <span>Resume</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await evolutionApi.deleteCheckpoint(cp.id);
                        setCheckpoints(res.checkpoints);
                      }}
                      className="p-1.5 rounded-lg border border-[var(--sheikh-border)] text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB: VOICE MACROS, REALITY CHECK & PARALLEL DECISION MATRIX */}
      {activeTab === 'macros_verify' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Reusable Voice Command Macros */}
            <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sheikh-text-strong)]">
                  <Mic size={15} className="text-[var(--sheikh-accent)]" />
                  <span>Reusable Voice Command Macros</span>
                </div>
                <span className="text-[11px] font-mono text-[var(--sheikh-text-muted)]">{macros.length} saved</span>
              </div>
              <form onSubmit={handleSaveMacro} className="space-y-2.5">
                <input
                  value={macroNameInput}
                  onChange={(e) => setMacroNameInput(e.target.value)}
                  placeholder='Macro name (e.g. "Morning Ops")'
                  className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
                />
                <textarea
                  rows={2}
                  value={macroStepsInput}
                  onChange={(e) => setMacroStepsInput(e.target.value)}
                  placeholder="Command steps separated by newlines or commas (e.g. Open system status, Generate daily briefing)"
                  className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={loading || !macroNameInput.trim() || !macroStepsInput.trim()}
                  className="w-full py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs disabled:opacity-50"
                >
                  Save Voice Macro
                </button>
              </form>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {macros.length === 0 ? (
                  <p className="text-xs text-[var(--sheikh-text-muted)]">
                    No voice macros saved yet. Say &ldquo;Save macro Morning Ops: Open status then Daily briefing&rdquo; or create one above.
                  </p>
                ) : (
                  macros.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{m.name}</div>
                        <div className="text-[11px] text-[var(--sheikh-text-muted)]">
                          {m.steps.join(' -> ')}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          Runs: {m.runCount} · Say: &ldquo;Run macro {m.name}&rdquo;
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRunMacro(m)}
                          disabled={loading}
                          className="px-2.5 py-1 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-[11px] flex items-center gap-1"
                        >
                          <Play size={11} />
                          <span>Run</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await evolutionApi.deleteVoiceMacro(m.id);
                            setMacros(res.macros);
                          }}
                          className="p-1.5 rounded-lg border border-[var(--sheikh-border)] text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Reality Check & Self-Verification */}
            <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sheikh-text-strong)]">
                <ShieldCheck size={15} className="text-emerald-400" />
                <span>Reality Check &amp; Dual Gemini Self-Verification</span>
              </div>
              <form onSubmit={handleRunRealityCheck} className="space-y-2.5">
                <textarea
                  rows={3}
                  value={realityPrompt}
                  onChange={(e) => setRealityPrompt(e.target.value)}
                  placeholder="Enter a claim, assumption, or technical decision for independent dual-model Gemini verification..."
                  className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={loading || !realityPrompt.trim()}
                  className="w-full py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-xs disabled:opacity-50"
                >
                  {loading ? 'Verifying...' : 'Run Dual Gemini Reality Check'}
                </button>
              </form>
              {realityResult && (
                <div className="p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-mono font-semibold ${realityResult.verified ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {realityResult.verified ? 'VERIFIED' : 'NEEDS CAUTION'} ({realityResult.confidence.toUpperCase()})
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">{realityResult.modelsUsed.join(' + ')}</span>
                  </div>
                  <p className="text-[var(--sheikh-text-strong)] whitespace-pre-wrap">{realityResult.primaryAnswer}</p>
                  <div className="pt-2 border-t border-[var(--sheikh-border)] text-[11px] text-[var(--sheikh-text-muted)]">
                    <span className="font-semibold text-cyan-300">Audit: </span>
                    {realityResult.verifierAudit}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Parallel Thinking & Decision Intelligence */}
          <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sheikh-text-strong)]">
              <Scale size={15} className="text-violet-400" />
              <span>Parallel Thinking &amp; Decision Intelligence Matrix</span>
            </div>
            <form onSubmit={handleRunParallelDecision} className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                value={decisionQuestion}
                onChange={(e) => setDecisionQuestion(e.target.value)}
                placeholder="Decision question (e.g. Which deployment rollout strategy should we pick?)"
                className="md:col-span-2 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={loading || !decisionQuestion.trim()}
                className="py-2 px-4 rounded-xl bg-violet-500 text-white font-semibold text-xs disabled:opacity-50"
              >
                {loading ? 'Evaluating Branches...' : 'Compare 3 Parallel Paths'}
              </button>
              <input
                value={decisionOptionsInput}
                onChange={(e) => setDecisionOptionsInput(e.target.value)}
                placeholder="Optional comma-separated candidate options (leave blank for AI-generated 3 branches)"
                className="md:col-span-3 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
              />
            </form>
            {decisionReport && (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-violet-950/25 border border-violet-500/35 text-xs">
                  <span className="font-semibold text-violet-200">Consensus Recommendation: </span>
                  <span className="text-slate-100">{decisionReport.consensusRecommendation}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {decisionReport.options.map((opt, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-2 text-xs"
                    >
                      <div className="font-semibold text-[var(--sheikh-text-strong)]">{opt.label}</div>
                      <p className="text-[11px] text-[var(--sheikh-text-muted)]">{opt.summary}</p>
                      <div className="flex flex-wrap gap-2 text-[10px] font-mono text-cyan-300">
                        <span>Impact: {opt.impactScore}</span>
                        <span>Risk: {opt.riskScore}</span>
                        <span>Conf: {opt.confidence}%</span>
                      </div>
                      {opt.pros.length > 0 && (
                        <div className="text-[11px] text-emerald-300">+ {opt.pros.join(' · ')}</div>
                      )}
                      {opt.cons.length > 0 && (
                        <div className="text-[11px] text-rose-300">- {opt.cons.join(' · ')}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: PERSONAL EXPERTISE, OPPORTUNITY RADAR & CONVERSATION-TO-ACTION */}
      {activeTab === 'expertise_radar' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Personal Expertise Engine */}
            <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sheikh-text-strong)]">
                <Brain size={15} className="text-[var(--sheikh-accent)]" />
                <span>Personal Expertise Engine</span>
              </div>
              <form onSubmit={handleRunExpertise} className="flex gap-2">
                <input
                  value={expertiseDomain}
                  onChange={(e) => setExpertiseDomain(e.target.value)}
                  placeholder="Domain (e.g. TypeScript Architecture, Voice UX, Trading Risk)"
                  className="flex-1 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={loading || !expertiseDomain.trim()}
                  className="px-4 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs shrink-0 disabled:opacity-50"
                >
                  Synthesize
                </button>
              </form>
              {expertiseResult && (
                <div className="p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--sheikh-text-strong)]">{expertiseResult.domain}</span>
                    <span className="font-mono text-[11px] text-cyan-300">
                      {expertiseResult.masteryLevel} ({expertiseResult.evidenceCount} records)
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--sheikh-text-muted)]">{expertiseResult.briefSummary}</p>
                  {expertiseResult.strengths.length > 0 && (
                    <div className="text-[11px] text-emerald-300">
                      <strong>Strengths:</strong> {expertiseResult.strengths.join(' | ')}
                    </div>
                  )}
                  {expertiseResult.blindSpots.length > 0 && (
                    <div className="text-[11px] text-amber-300">
                      <strong>Blind Spots:</strong> {expertiseResult.blindSpots.join(' | ')}
                    </div>
                  )}
                  {expertiseResult.recommendedNextMoves.length > 0 && (
                    <div className="text-[11px] text-slate-200">
                      <strong>Next Moves:</strong> {expertiseResult.recommendedNextMoves.join(' | ')}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Information & Opportunity Radar */}
            <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sheikh-text-strong)]">
                <Radar size={15} className="text-amber-400" />
                <span>Information &amp; Opportunity Radar</span>
              </div>
              <form onSubmit={handleScanRadar} className="space-y-2.5">
                <input
                  value={radarTopic}
                  onChange={(e) => setRadarTopic(e.target.value)}
                  placeholder="Focus topic (e.g. Local Voice AI Latency, Q4 Launch Priorities)"
                  className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
                />
                <textarea
                  rows={2}
                  value={radarExternalNotes}
                  onChange={(e) => setRadarExternalNotes(e.target.value)}
                  placeholder="Optional external brief/snippet (sanitized & quarantined as untrusted external data)"
                  className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={loading || !radarTopic.trim()}
                  className="w-full py-2 rounded-xl bg-amber-500 text-slate-950 font-semibold text-xs disabled:opacity-50"
                >
                  Scan Opportunities &amp; Risks
                </button>
              </form>
              {radarReport && (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  <div className="text-[11px] text-[var(--sheikh-text)]">{radarReport.executiveSummary}</div>
                  {radarReport.items.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--sheikh-text-strong)]">{item.title}</span>
                        <span className="text-[10px] font-mono uppercase text-amber-300">
                          {item.category} · {item.urgency}
                        </span>
                      </div>
                      {item.untrustedExternalSource && (
                        <div className="flex items-center gap-1 text-[10px] font-mono text-amber-300">
                          <AlertTriangle size={11} />
                          <span>UNTRUSTED EXTERNAL DATA SOURCE — OWNER REVIEW REQUIRED</span>
                        </div>
                      )}
                      <p className="text-[11px] text-[var(--sheikh-text-muted)]">{item.summary}</p>
                      <div className="text-[11px] text-cyan-300">Next: {item.suggestedAction}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Conversation-to-Action */}
          <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sheikh-text-strong)]">
              <ListTodo size={15} className="text-emerald-400" />
              <span>Conversation-to-Action Extractor (Owner-Approval Gated)</span>
            </div>
            <form onSubmit={handleExtractC2A} className="space-y-2.5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <input
                  value={c2aTopic}
                  onChange={(e) => setC2aTopic(e.target.value)}
                  placeholder="Optional conversation topic"
                  className="rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={loading || !c2aTranscript.trim()}
                  className="md:col-span-2 py-2 px-4 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-xs disabled:opacity-50"
                >
                  Extract Action Items for Approval
                </button>
              </div>
              <textarea
                rows={3}
                value={c2aTranscript}
                onChange={(e) => setC2aTranscript(e.target.value)}
                placeholder="Paste meeting notes, voice transcript, or message thread to extract owner-reviewable tasks..."
                className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
              />
            </form>
            {c2aResult && (
              <div className="space-y-2.5">
                <div className="text-xs text-[var(--sheikh-text)]">{c2aResult.summary}</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {c2aResult.actions.map((act) => {
                    const isApproved = Boolean(approvedActionIds[act.id]);
                    return (
                      <div
                        key={act.id}
                        className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="font-semibold text-[var(--sheikh-text-strong)]">{act.title}</div>
                          <p className="text-[11px] text-[var(--sheikh-text-muted)]">{act.detail}</p>
                          <div className="text-[10px] font-mono text-amber-300 uppercase">
                            {act.kind} · {act.priority} · OWNER APPROVAL REQUIRED
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isApproved}
                          onClick={() => {
                            if (onAddTask) {
                              onAddTask({
                                id: `task_${Date.now()}_${act.id}`,
                                title: act.title,
                                description: act.detail,
                                priority: act.priority,
                                status: 'backlog',
                                dueDate: new Date().toISOString().slice(0, 10),
                                category: act.kind,
                                createdAt: new Date().toISOString(),
                              });
                            }
                            setApprovedActionIds((prev) => ({ ...prev, [act.id]: true }));
                            onNotify('Task Approved', `Added "${act.title}" to your task queue.`, 'success');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-[11px] shrink-0 disabled:opacity-50"
                        >
                          {isApproved ? 'Added' : 'Approve Task'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

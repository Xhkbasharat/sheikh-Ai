import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Activity,
  AlertTriangle,
  AudioLines,
  BookOpen,
  BookmarkPlus,
  Bot,
  Brain,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  Circle,
  Compass,
  Copy,
  Cpu,
  Download,
  Eye,
  FileText,
  Film,
  Globe,
  Hand,
  History,
  Laptop,
  Layers,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  Minimize2,
  Moon,
  Play,
  Power,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sun,
  Video,
  Volume2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import {
  JarvisRoboticCore3D,
  type CoreCameraPreset,
  type EarthBeaconMarker,
  type EarthFocusTarget,
  type EarthSatellitePin,
} from '../components/three/JarvisRoboticCore3D';
import {
  LivingEarthPanel,
  earthTabToLayerMode,
  type LivingEarthTab,
} from '../components/LivingEarthPanel';
import type {
  EarthConditionsBundle,
  EarthLocationIntel,
  GlobalAnalyticsBundle,
  GlobalNewsBundle,
  SatelliteExplorerBundle,
} from '../services/livingEarthApi';
import type { SpeechDiagnostic } from '../services/audio';
import type { MicPermissionState, VoiceInputMode } from '../services/browserVoiceInput';
import type { CommandHealthReport, StreamCommandMetrics } from '../services/universalCommandApi';
import type { VisionSettings, VisionSnapshot } from '../services/visionControl';
import { runLiveDeviceDiagnostics, type FullDeviceDiagnosticsReport, type DeviceConnectionStatus } from '../services/deviceDiagnostics';
import type {
  AIExpressionMood,
  AIOrbState,
  ConnectivityCategory,
  ConnectivityState,
  LiveVoiceName,
  NavigationTab,
  SystemStatusReport,
  TaskItem,
  UniversalAgentStep,
  UniversalConnectivityOverview,
  UniversalRoutePlan,
  UserConfig,
  VoicePipelineState,
} from '../types/database';

interface CommandHistoryItem {
  id: string;
  command: string;
  workspaceLabel: string | null;
  timestamp: string;
}

const GEMINI_VOICE_OPTIONS: Array<{ id: LiveVoiceName; label: string }> = [
  { id: 'Charon', label: 'Charon (Executive)' },
  { id: 'Fenrir', label: 'Fenrir (Deep)' },
  { id: 'Zephyr', label: 'Zephyr (Crisp)' },
  { id: 'Puck', label: 'Puck (Expressive)' },
  { id: 'Kore', label: 'Kore (Clear)' },
];

const CORE_CAMERA_OPTIONS: Array<{ id: CoreCameraPreset; label: string; keyHint: string }> = [
  { id: 'command', label: 'Hero', keyHint: '1' },
  { id: 'orbital', label: 'Orbital', keyHint: '2' },
  { id: 'closeup', label: 'Reactor', keyHint: '3' },
  { id: 'zenith', label: 'Tactical', keyHint: '4' },
];

interface BridgeSideModule {
  id: string;
  label: string;
  tab: NavigationTab;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const LEFT_BRIDGE_MODULES: BridgeSideModule[] = [
  { id: 'intelligence', label: 'Intelligence', tab: 'intelligence_hub', icon: Brain },
  { id: 'research', label: 'Research', tab: 'research', icon: Search },
  { id: 'projects', label: 'Projects', tab: 'missions', icon: Layers },
  { id: 'documents', label: 'Documents', tab: 'documents', icon: FileText },
  { id: 'creative_studio', label: 'Creative Studio', tab: 'creative_lab', icon: Video },
  { id: 'knowledge', label: 'Knowledge', tab: 'knowledge', icon: BookOpen },
  { id: 'tasks', label: 'Tasks', tab: 'tasks', icon: CheckCircle2 },
];

const RIGHT_BRIDGE_MODULES: BridgeSideModule[] = [
  { id: 'camera_vision', label: 'Camera & Vision', tab: 'camera_vision', icon: Camera },
  { id: 'phone_connect', label: 'Phone Connect', tab: 'phone_companion', icon: Smartphone },
  { id: 'devices', label: 'Connectivity', tab: 'connections', icon: Cpu },
  { id: 'automations', label: 'Automations', tab: 'automation', icon: Zap },
  { id: 'system_health', label: 'System Health', tab: 'status', icon: Activity },
  { id: 'settings', label: 'Settings', tab: 'settings', icon: Settings },
];

interface UniversalCommandHubProps {
  userConfig: UserConfig;
  orbState: AIOrbState;
  aiMood: AIExpressionMood;
  audioLevel: number;
  frequencyData: Uint8Array | null;
  isListening: boolean;
  isProcessing: boolean;
  assistantAnnouncement: string | null;
  directAnswer: string | null;
  onDismissDirectAnswer: () => void;
  onSpeakText: (text: string) => void;
  activeAgentSteps: UniversalAgentStep[];
  pendingConfirmation: UniversalRoutePlan | null;
  onConfirmAction: (plan: UniversalRoutePlan) => void;
  onCancelConfirmation: () => void;
  onQuickPrompt: (prompt: string) => void;
  systemStatus?: SystemStatusReport | null;
  tasks?: TaskItem[];
  onToggleTask?: (taskId: string) => void;
  commandHistory?: CommandHistoryItem[];
  onNavigateWorkspace?: (tab: NavigationTab) => void;
  onSaveAnswerToMemory?: (text: string) => Promise<void> | void;
  customAgentsCount?: number;
  memoryCount?: number;
  completionPulseKey?: number;
  onCoreInteract?: () => void;
  voiceMuted?: boolean;
  voicePaused?: boolean;
  voiceVolume?: number;
  voiceSpeed?: number;
  autoListenAfterSpeech?: boolean;
  onToggleVoiceOutput?: () => void;
  onToggleMute?: () => void;
  onToggleAutoListen?: () => void;
  onPauseSpeaking?: () => void;
  onResumeSpeaking?: () => void;
  onVolumeChange?: (volume: number) => void;
  onSpeedChange?: (speed: number) => void;
  onVoiceSelect?: (voiceName: LiveVoiceName, browserVoiceUri?: string) => void;
  availableBrowserVoices?: SpeechSynthesisVoice[];
  onStopSpeaking?: () => void;
  speechDiagnostic?: SpeechDiagnostic | null;
  commandHealth?: CommandHealthReport | null;
  onReplaySpeech?: () => void;
  onDismissSpeechDiagnostic?: () => void;
  themeAccentHex?: string;
  animationIntensity?: number;
  reducedMotion?: boolean;
  interimTranscript?: string;
  voiceErrorMessage?: string | null;
  onDismissVoiceError?: () => void;
  // Always-Ready Voice Automation & Latency
  voiceMode?: VoiceInputMode;
  micPermission?: MicPermissionState;
  wakeWordWaiting?: boolean;
  wakePhrase?: string;
  lastLatencyMetrics?: StreamCommandMetrics | null;
  onEnableAlwaysReadyVoice?: () => void;
  onStopListening?: () => void;
  onPushToTalkStart?: () => void;
  onPushToTalkEnd?: () => void;
  // Local Webcam Hand Gesture & Experimental Gaze Tracking
  visionSnapshot?: VisionSnapshot | null;
  visionSettings?: VisionSettings | null;
  onOpenVisionControls?: () => void;
  onStopCameraInstant?: () => void;
  // Multilingual, 3D Core Performance & Transcript Controls
  activeLanguage?: 'auto' | 'en' | 'hi' | 'ur' | 'ks';
  onChangeLanguage?: (lang: 'auto' | 'en' | 'hi' | 'ur' | 'ks') => void;
  corePerformanceMode?: 'high' | 'balanced' | 'eco';
  onChangeCorePerformance?: (mode: 'high' | 'balanced' | 'eco') => void;
  showWrittenTranscript?: boolean;
  onToggleWrittenTranscript?: () => void;
  pairedPhoneCount?: number;
  cinemaMode?: boolean;
  onToggleCinemaMode?: (enabled: boolean) => void;
  coreBrightness?: number;
  onCoreBrightnessChange?: (brightness: number) => void;
  voicePipelineState?: VoicePipelineState;
  onInterruptProcessing?: () => void;
  // Living Earth Intelligence Core
  earthPanelOpen?: boolean;
  earthActiveTab?: LivingEarthTab;
  earthFocus?: EarthFocusTarget | null;
  earthMarkers?: EarthBeaconMarker[];
  earthSatellites?: EarthSatellitePin[];
  earthLoading?: boolean;
  earthError?: string | null;
  earthLocationIntel?: EarthLocationIntel | null;
  earthConditions?: EarthConditionsBundle | null;
  earthSatelliteData?: SatelliteExplorerBundle | null;
  earthNews?: GlobalNewsBundle | null;
  earthAnalytics?: GlobalAnalyticsBundle | null;
  selectedAnalyticsCountries?: string[];
  newsRegionFilter?: string;
  onOpenEarthLayer?: (tab: LivingEarthTab) => void;
  onCloseEarthPanel?: () => void;
  onReturnEarthGlobalView?: () => void;
  onExploreEarthPlace?: (query: string) => void;
  onFlyEarthToCoords?: (lat: number, lon: number, label: string, zoomDist?: number) => void;
  onRefreshEarthTab?: () => void;
  onChangeEarthNewsRegion?: (region: string) => void;
  onToggleEarthAnalyticsCountry?: (iso3: string) => void;
  onGlobeSurfaceClick?: (lat: number, lon: number) => void;
  onGlobeMarkerClick?: (marker: EarthBeaconMarker) => void;
  onSatellitePinClick?: (sat: EarthSatellitePin) => void;
  // Universal Device & Account Connectivity HUD
  ecosystemOverview?: UniversalConnectivityOverview | null;
  wsRelayConnected?: boolean;
  onNavigateConnectionsCategory?: (category: ConnectivityCategory) => void;
}

const EXAMPLE_COMMANDS = [
  'Show me Kashmir',
  'Open my camera',
  'Show my phone battery',
  'Show my messages',
  'Play music',
  'Show the weather',
  'Research AI',
  'Create a video',
  'Open my security center',
];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function getStatusTextClass(status: DeviceConnectionStatus): string {
  switch (status) {
    case 'Connected':
      return 'text-emerald-300';
    case 'Available':
      return 'text-cyan-300';
    case 'Permission required':
      return 'text-amber-300';
    case 'Error':
      return 'text-rose-300';
    case 'Disconnected':
    default:
      return 'text-slate-400';
  }
}

function getStateLabel(
  orbState: AIOrbState,
  isListening: boolean,
  isProcessing: boolean,
  isAgentWorking: boolean
): string {
  if (orbState === 'disconnected') return 'Disconnected';
  if (orbState === 'error') return 'Error';
  if (orbState === 'speaking') return 'Speaking';
  if (isListening || orbState === 'listening') return 'Listening';
  if (isAgentWorking || orbState === 'executing' || orbState === 'working') return 'Executing';
  if (isProcessing || orbState === 'thinking' || orbState === 'high_compute') return 'Thinking';
  if (orbState === 'celebrating') return 'Success';
  return 'Idle';
}

export const UniversalCommandHub: React.FC<UniversalCommandHubProps> = ({
  userConfig,
  orbState,
  aiMood,
  audioLevel,
  frequencyData,
  isListening,
  isProcessing,
  assistantAnnouncement,
  directAnswer,
  onDismissDirectAnswer,
  onSpeakText,
  activeAgentSteps,
  pendingConfirmation,
  onConfirmAction,
  onCancelConfirmation,
  onQuickPrompt,
  systemStatus = null,
  tasks = [],
  onToggleTask,
  commandHistory = [],
  onNavigateWorkspace,
  onSaveAnswerToMemory,
  customAgentsCount = 0,
  memoryCount = 0,
  completionPulseKey = 0,
  onCoreInteract,
  voiceMuted = false,
  voicePaused = false,
  voiceVolume = 0.9,
  voiceSpeed = 1.0,
  autoListenAfterSpeech = true,
  onToggleVoiceOutput,
  onToggleMute,
  onToggleAutoListen,
  onPauseSpeaking,
  onResumeSpeaking,
  onVolumeChange,
  onSpeedChange,
  onVoiceSelect,
  availableBrowserVoices = [],
  onStopSpeaking,
  speechDiagnostic = null,
  commandHealth = null,
  onReplaySpeech,
  onDismissSpeechDiagnostic,
  themeAccentHex = '#22d3ee',
  animationIntensity = 1.0,
  reducedMotion = false,
  interimTranscript = '',
  voiceErrorMessage = null,
  onDismissVoiceError,
  voiceMode = 'auto_listen',
  micPermission = 'unknown',
  wakeWordWaiting = false,
  wakePhrase = 'Hey Sheikh',
  lastLatencyMetrics = null,
  onEnableAlwaysReadyVoice,
  onStopListening,
  onPushToTalkStart,
  onPushToTalkEnd,
  visionSnapshot = null,
  visionSettings = null,
  onOpenVisionControls,
  onStopCameraInstant,
  activeLanguage = 'auto',
  onChangeLanguage,
  corePerformanceMode = 'high',
  onChangeCorePerformance,
  showWrittenTranscript = false,
  onToggleWrittenTranscript,
  pairedPhoneCount = 0,
  cinemaMode: cinemaModeProp,
  onToggleCinemaMode,
  coreBrightness = 1.0,
  onCoreBrightnessChange,
  voicePipelineState,
  onInterruptProcessing,
  earthPanelOpen = false,
  earthActiveTab = 'location',
  earthFocus = null,
  earthMarkers = [],
  earthSatellites = [],
  earthLoading = false,
  earthError = null,
  earthLocationIntel = null,
  earthConditions = null,
  earthSatelliteData = null,
  earthNews = null,
  earthAnalytics = null,
  selectedAnalyticsCountries = ['IND', 'JPN', 'USA', 'ARE'],
  newsRegionFilter = 'All',
  onOpenEarthLayer,
  onCloseEarthPanel,
  onReturnEarthGlobalView,
  onExploreEarthPlace,
  onFlyEarthToCoords,
  onRefreshEarthTab,
  onChangeEarthNewsRegion,
  onToggleEarthAnalyticsCountry,
  onGlobeSurfaceClick,
  onGlobeMarkerClick,
  onSatellitePinClick,
  ecosystemOverview = null,
  wsRelayConnected = false,
  onNavigateConnectionsCategory,
}) => {
  const [copied, setCopied] = useState(false);
  const [savedMemory, setSavedMemory] = useState(false);
  const [activityDrawerOpen, setActivityDrawerOpen] = useState(false);
  const [studioPopoverOpen, setStudioPopoverOpen] = useState(false);
  const [connPopoverOpen, setConnPopoverOpen] = useState(false);
  const [liveDiagReport, setLiveDiagReport] = useState<FullDeviceDiagnosticsReport | null>(null);
  const [liveDiagLoading, setLiveDiagLoading] = useState(false);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CoreCameraPreset>('command');
  const [explodedAmount, setExplodedAmount] = useState(0);
  const [localCinemaMode, setLocalCinemaMode] = useState(false);
  const cinemaMode = cinemaModeProp !== undefined ? cinemaModeProp : localCinemaMode;
  const setCinemaMode = (updater: boolean | ((prev: boolean) => boolean)) => {
    const nextVal = typeof updater === 'function' ? updater(cinemaMode) : updater;
    if (onToggleCinemaMode) {
      onToggleCinemaMode(nextVal);
    } else {
      setLocalCinemaMode(nextVal);
    }
  };
  const studioContainerRef = useRef<HTMLDivElement | null>(null);
  const connContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onFsChange = () => setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleOpenConnectionsPopover = async () => {
    const next = !connPopoverOpen;
    setConnPopoverOpen(next);
    setStudioPopoverOpen(false);
    if (next) {
      setLiveDiagLoading(true);
      try {
        const rep = await runLiveDeviceDiagnostics(false);
        setLiveDiagReport(rep);
      } finally {
        setLiveDiagLoading(false);
      }
    }
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Blocked silently by sandbox policy
    }
  };

  // Close Spatial & Audio Studio and Connections popovers on outside pointerdown or Escape
  useEffect(() => {
    if (!studioPopoverOpen && !connPopoverOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (studioPopoverOpen && studioContainerRef.current && !studioContainerRef.current.contains(e.target as Node)) {
        setStudioPopoverOpen(false);
      }
      if (connPopoverOpen && connContainerRef.current && !connContainerRef.current.contains(e.target as Node)) {
        setConnPopoverOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStudioPopoverOpen(false);
        setConnPopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [studioPopoverOpen, connPopoverOpen]);

  // Tactile spatial keyboard shortcuts (never fire when typing inside inputs/textareas/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'h') {
        e.preventDefault();
        setCinemaMode((prev) => !prev);
        setStudioPopoverOpen(false);
        setConnPopoverOpen(false);
      } else if (key === 'e') {
        e.preventDefault();
        setExplodedAmount((prev) => (prev > 0.1 ? 0 : 1));
      } else if (key === '1') {
        setCameraPreset('command');
      } else if (key === '2') {
        setCameraPreset('orbital');
      } else if (key === '3') {
        setCameraPreset('closeup');
      } else if (key === '4') {
        setCameraPreset('zenith');
      } else if (key === 'escape' && cinemaMode) {
        setCinemaMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cinemaMode]);

  const handleCopy = () => {
    if (!directAnswer) return;
    navigator.clipboard.writeText(directAnswer).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadAnswer = () => {
    if (!directAnswer) return;
    const blob = new Blob([directAnswer], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sheikh-ai-brief-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSaveMemory = async () => {
    if (!directAnswer || !onSaveAnswerToMemory) return;
    await onSaveAnswerToMemory(directAnswer);
    setSavedMemory(true);
    setTimeout(() => setSavedMemory(false), 2200);
  };

  const isAgentWorking = useMemo(
    () => activeAgentSteps.some((s) => s.status === 'running'),
    [activeAgentSteps]
  );
  const stateLabel = voicePipelineState || getStateLabel(orbState, isListening, isProcessing, isAgentWorking);
  const isVoiceActive =
    isListening ||
    orbState === 'speaking' ||
    voicePipelineState === 'SPEECH_DETECTED' ||
    voicePipelineState === 'TRANSCRIBING' ||
    voicePipelineState === 'PROCESSING' ||
    voicePipelineState === 'SPEAKING';

  const coreSubtitle = useMemo(() => {
    if (voicePipelineState === 'ERROR') {
      return 'SHEIKH AI Core — Attention Required';
    }
    if (voicePipelineState === 'SPEAKING' || orbState === 'speaking') {
      return 'SHEIKH AI Core — Speaking';
    }
    if (voicePipelineState === 'PROCESSING' || isProcessing) {
      return 'SHEIKH AI Core — Processing with Gemini';
    }
    if (voicePipelineState === 'TRANSCRIBING') {
      return 'SHEIKH AI Core — Transcribing Speech';
    }
    if (voicePipelineState === 'SPEECH_DETECTED') {
      return 'SHEIKH AI Core — Speech Detected';
    }
    if (voicePipelineState === 'LISTENING' || isListening) {
      return 'SHEIKH AI Core — Listening';
    }
    if (commandHealth && !commandHealth.gemini.configured) {
      return 'SHEIKH AI Core — Gemini Key Missing';
    }
    return 'SHEIKH AI Core — Online and Ready';
  }, [voicePipelineState, orbState, isProcessing, isListening, commandHealth]);

  const activeStageKey: 'idle' | 'listening' | 'processing' | 'speaking' | 'standby' = (() => {
    if (cinemaMode || voicePaused) return 'standby';
    if (voicePipelineState === 'SPEAKING' || orbState === 'speaking') return 'speaking';
    if (voicePipelineState === 'PROCESSING' || isProcessing || isAgentWorking) return 'processing';
    if (
      voicePipelineState === 'LISTENING' ||
      voicePipelineState === 'SPEECH_DETECTED' ||
      voicePipelineState === 'TRANSCRIBING' ||
      isListening
    ) {
      return 'listening';
    }
    return 'idle';
  })();
  const hasOverlayPanel = Boolean(directAnswer || pendingConfirmation || activeAgentSteps.length > 0);
  const pendingTasks = useMemo(() => tasks.filter((t) => t.status !== 'completed'), [tasks]);
  const totalAgents = 20 + customAgentsCount;

  // Honest real subsystem readiness line (strictly distinguishes Command Router vs Gemini vs Voice)
  const readinessParts = useMemo(() => {
    const items: string[] = [];
    if (commandHealth) {
      items.push(commandHealth.commandRouter.connected ? 'Router Ready' : 'Router Disconnected');
      items.push(commandHealth.gemini.configured ? 'Gemini Configured' : 'Gemini Key Missing');
    } else {
      const geminiSub = systemStatus?.subsystems?.find((s) => /gemini/i.test(s.id) || /gemini/i.test(s.name));
      if (geminiSub) {
        items.push(geminiSub.status === 'online' ? 'Gemini Core Online' : `Gemini ${geminiSub.status}`);
      }
    }
    if (lastLatencyMetrics) {
      items.push(`${lastLatencyMetrics.firstTokenMs ?? lastLatencyMetrics.totalMs}ms`);
    }
    if (pendingTasks.length > 0) {
      items.push(`${pendingTasks.length} Active ${pendingTasks.length === 1 ? 'Task' : 'Tasks'}`);
    }
    items.push(`${totalAgents} Agents`);
    return items;
  }, [commandHealth, systemStatus, pendingTasks.length, totalAgents, lastLatencyMetrics]);

  const gazeCoreOffset = useMemo(() => {
    if (!visionSnapshot?.cameraActive || !visionSettings?.gazeEnabled || !visionSnapshot.gazePoint) {
      return null;
    }
    return {
      x: (visionSnapshot.gazePoint.x - 0.5) * 2,
      y: -(visionSnapshot.gazePoint.y - 0.5) * 2,
    };
  }, [visionSnapshot?.cameraActive, visionSettings?.gazeEnabled, visionSnapshot?.gazePoint]);

  const activeEarthLayerMode = earthPanelOpen ? earthTabToLayerMode(earthActiveTab) : 'overview';

  const coreTelemetrySnapshot = useMemo(
    () => ({
      geminiOnline: Boolean(commandHealth?.gemini?.configured),
      routerOnline: Boolean(commandHealth?.commandRouter?.connected),
      latencyMs: lastLatencyMetrics?.firstTokenMs ?? lastLatencyMetrics?.totalMs ?? null,
      modelName: lastLatencyMetrics?.modelUsed ?? null,
      activeTasksCount: pendingTasks.length,
      totalTasksCount: tasks.length,
      agentsCount: totalAgents,
      memoryCount,
      pairedPhones: pairedPhoneCount,
      micPermission,
      cameraActive: Boolean(visionSnapshot?.cameraActive),
      commandCount: commandHistory.length,
      language: activeLanguage,
      voiceStateLabel: stateLabel,
      earthTargetLabel: earthFocus?.label || null,
      earthTargetCoords: earthFocus
        ? `${earthFocus.lat.toFixed(2)}°, ${earthFocus.lon.toFixed(2)}°`
        : null,
      earthTargetWeather: earthFocus?.weatherStr || null,
      earthLayerMode: activeEarthLayerMode,
    }),
    [
      commandHealth?.gemini?.configured,
      commandHealth?.commandRouter?.connected,
      lastLatencyMetrics?.firstTokenMs,
      lastLatencyMetrics?.totalMs,
      lastLatencyMetrics?.modelUsed,
      pendingTasks.length,
      tasks.length,
      totalAgents,
      memoryCount,
      pairedPhoneCount,
      micPermission,
      visionSnapshot?.cameraActive,
      commandHistory.length,
      activeLanguage,
      stateLabel,
      earthFocus?.label,
      earthFocus?.lat,
      earthFocus?.lon,
      earthFocus?.weatherStr,
      activeEarthLayerMode,
    ]
  );

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-between overflow-hidden bg-[radial-gradient(ellipse_at_50%_42%,rgba(16,24,36,0.45)_0%,rgba(6,8,12,0.96)_54%,#030407_100%)]">
      {/* Full-Bleed Edge-to-Edge 3D Spaceship Bridge & Living Earth Intelligence Core Canvas */}
      <div className="absolute inset-0 z-0">
        <JarvisRoboticCore3D
          orbState={orbState}
          aiMood={aiMood}
          voicePipelineState={voicePipelineState}
          audioLevel={audioLevel}
          frequencyData={frequencyData}
          isListening={isListening}
          isAgentWorking={isAgentWorking}
          standby={activeStageKey === 'standby'}
          completionPulseKey={completionPulseKey}
          themeAccentHex={themeAccentHex}
          animationIntensity={animationIntensity}
          reducedMotion={reducedMotion}
          performanceMode={corePerformanceMode}
          cameraPreset={cameraPreset}
          explodedAmount={explodedAmount}
          cinemaMode={cinemaMode}
          coreBrightness={coreBrightness}
          gazeOffset={gazeCoreOffset}
          telemetrySnapshot={coreTelemetrySnapshot}
          onCoreInteract={onCoreInteract}
          hideStatusCaption={!cinemaMode}
          earthFocus={earthFocus}
          earthLayerMode={activeEarthLayerMode}
          earthMarkers={earthMarkers}
          earthSatellites={earthSatellites}
          onGlobeLocationClick={onGlobeSurfaceClick}
          onGlobeMarkerClick={onGlobeMarkerClick}
          onSatellitePinClick={onSatellitePinClick}
        />
      </div>

      {/* Subtle Ambient Obsidian Horizon Vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-500"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 54%, rgba(var(--sheikh-accent-rgb), 0.045) 0%, rgba(15, 23, 42, 0.08) 38%, transparent 74%)',
        }}
      />

      {/* Top Spatial Greeting + Symmetrical Flanking Utility Controls */}
      {cinemaMode ? (
        <div className="relative z-20 w-full max-w-6xl mx-auto px-4 sm:px-7 pt-2.5 flex items-center justify-end opacity-75 hover:opacity-100 transition-opacity shrink-0">
          <button
            type="button"
            onClick={() => setCinemaMode(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0a0d14]/94 hover:bg-[#141a24] border border-slate-400/25 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
            title="Show Spaceship Bridge Panels (H / Esc)"
          >
            <Minimize2 size={13} className="text-cyan-300" />
            <span>Show Panels</span>
            <span className="text-[10px] font-mono text-slate-400 ml-0.5">H</span>
          </button>
        </div>
      ) : (
        <div className="relative z-20 w-full max-w-[1440px] mx-auto px-3 sm:px-6 pt-1 sm:pt-1.5 flex flex-col items-center shrink-0 pointer-events-none">
          {/* Centered Greeting & Subtle Cyan-Steel Equalizer Emblem */}
          <div className="text-center max-w-md mx-auto select-none">
            <div className="flex items-center justify-center gap-[3px] h-3.5 sm:h-4 mb-0.5" aria-hidden="true">
              {[0.32, 0.55, 0.82, 0.48, 0.96, 0.68, 1.0, 0.72, 0.92, 0.52, 0.78, 0.42].map((amp, i) => {
                const liveBoost = isVoiceActive ? Math.max(0.25, Math.min(1, audioLevel * 1.8 + 0.3)) : 0.72;
                const h = Math.max(20, Math.round(amp * liveBoost * 100));
                return (
                  <span
                    key={i}
                    className={`w-[2px] rounded-full transition-all duration-100 ${
                      i === 5 || i === 6 ? 'bg-[#d4b26a]/85' : 'bg-cyan-300/80'
                    }`}
                    style={{ height: `${h}%` }}
                  />
                );
              })}
            </div>
            <h1 className="text-lg sm:text-xl lg:text-[22px] font-semibold tracking-tight text-[#f3f6fa] leading-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              {getTimeGreeting()}, {(!userConfig.name || userConfig.name === 'Sheikh') ? 'Sir' : userConfig.name}
            </h1>
            <p
              className="text-[11px] sm:text-xs text-slate-300/90 mt-0.5 truncate drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]"
              data-voice-state={stateLabel}
            >
              {assistantAnnouncement && !hasOverlayPanel ? assistantAnnouncement : coreSubtitle}
            </p>
          </div>

          {/* Left Top Compact Language Selector */}
          {onChangeLanguage && (
            <div className="mt-1 lg:mt-0 lg:absolute lg:left-6 lg:top-2 flex items-center shrink-0 pointer-events-auto">
              <select
                value={activeLanguage}
                onChange={(e) => onChangeLanguage(e.target.value as 'auto' | 'en' | 'hi' | 'ur' | 'ks')}
                aria-label="Voice & Response Language"
                title="Switch conversation language without restarting"
                className="bg-[#0a0d13]/92 border border-slate-400/20 hover:border-slate-300/40 rounded-xl px-2.5 py-1 text-[11px] text-slate-200 outline-hidden cursor-pointer"
              >
                <option value="auto">Lang: Auto</option>
                <option value="en">English</option>
                <option value="hi">हिन्दी</option>
                <option value="ur">اردو</option>
                <option value="ks">کٲشُر</option>
              </select>
            </div>
          )}

          {/* Right Top Spatial Studio, Status, Activity & Pure Core Controls */}
          <div className="mt-1 lg:mt-0 lg:absolute lg:right-6 lg:top-2 flex items-center flex-wrap justify-center gap-1.5 shrink-0 pointer-events-auto">
            <div ref={studioContainerRef} className="relative">
              <button
                type="button"
                onClick={() => setStudioPopoverOpen((prev) => !prev)}
                data-gaze-target="open_controls"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  studioPopoverOpen || visionSnapshot?.cameraActive
                    ? 'bg-cyan-500/14 border-cyan-400/45 text-cyan-100'
                    : visionSnapshot?.gazeTargetId === 'open_controls'
                    ? 'bg-cyan-500/14 border-cyan-300/50 text-cyan-100'
                    : 'bg-[#0a0d13]/94 hover:bg-[#131822] border-slate-400/20 hover:border-slate-300/40 text-slate-200 hover:text-white'
                }`}
                aria-expanded={studioPopoverOpen}
                title="3D Core, Audio, Voice & Vision Studio"
              >
                {visionSnapshot?.cameraActive ? (
                  <Camera size={13} className="text-[#d4b26a]" />
                ) : (
                  <Sliders size={13} className="text-cyan-300" />
                )}
                <span>Studio</span>
              </button>

              {studioPopoverOpen && (
                <div
                  role="dialog"
                  aria-label="Spatial and Audio Studio Controls"
                  className="absolute right-0 mt-2 w-[300px] sm:w-[344px] max-w-[calc(100vw-2rem)] max-h-[70dvh] overflow-y-auto rounded-2xl bg-[#080b10]/98 border border-slate-400/22 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.96)] p-4 z-50 space-y-4"
                >
                  {/* Section 1: 3D Holographic Core Controls */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                        <Compass size={12} />
                        <span>3D Command Core</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">Drag · Scroll · 1-4</span>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {CORE_CAMERA_OPTIONS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setCameraPreset(preset.id)}
                          className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                            cameraPreset === preset.id
                              ? 'bg-cyan-500/18 border-cyan-400/50 text-cyan-100'
                              : 'bg-[#0d1119] hover:bg-[#151c28] border-slate-400/18 text-slate-300'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    {/* Exploded Core Schematic Inspection Slider */}
                    <div className="pt-1 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-300 flex items-center gap-1.5">
                          <Layers size={12} className="text-[#d4b26a]" />
                          <span>Exploded Core View</span>
                        </span>
                        <span className="font-mono text-cyan-300 tabular-nums">
                          {Math.round(explodedAmount * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={explodedAmount}
                        onChange={(e) => setExplodedAmount(Number(e.target.value))}
                        aria-label="Exploded 3D Core Inspection"
                        className="w-full accent-cyan-400 cursor-pointer"
                      />
                    </div>

                    {/* AI Core Luminosity Slider */}
                    {onCoreBrightnessChange && (
                      <div className="pt-1 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-300 flex items-center gap-1.5">
                            <Sun size={12} className="text-[#d4b26a]" />
                            <span>AI Core Luminosity</span>
                          </span>
                          <span className="font-mono text-cyan-300 tabular-nums">
                            {Math.round(coreBrightness * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={2.0}
                          step={0.05}
                          value={coreBrightness}
                          onChange={(e) => onCoreBrightnessChange(Number(e.target.value))}
                          aria-label="AI Core Luminosity"
                          className="w-full accent-cyan-400 cursor-pointer"
                        />
                      </div>
                    )}

                    {onChangeCorePerformance && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-xs text-slate-300">WebGL Quality</span>
                        <div className="flex items-center gap-1">
                          {(['high', 'balanced', 'eco'] as const).map((mode) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => onChangeCorePerformance(mode)}
                              className={`px-2 py-1 rounded-md border text-[11px] capitalize transition-colors ${
                                corePerformanceMode === mode
                                  ? 'bg-cyan-500/18 border-cyan-400/50 text-cyan-100'
                                  : 'bg-[#0d1119] border-slate-400/18 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {mode}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Section 2: Voice & Audio Engine */}
                  <div className="pt-3 border-t border-slate-400/16 space-y-2.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300 block">
                      Voice &amp; Audio Engine
                    </span>

                    <div className="flex items-center justify-between gap-2">
                      {onToggleAutoListen && (
                        <button
                          type="button"
                          onClick={onToggleAutoListen}
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                            autoListenAfterSpeech
                              ? 'bg-[#d4b26a]/15 border-[#d4b26a]/45 text-[#ebd29a]'
                              : 'bg-[#0d1119] border-slate-400/18 text-slate-300 hover:text-white'
                          }`}
                        >
                          <Mic size={12} />
                          <span>Auto-Listen: {autoListenAfterSpeech ? 'ON' : 'OFF'}</span>
                        </button>
                      )}
                      {onToggleWrittenTranscript && (
                        <button
                          type="button"
                          onClick={onToggleWrittenTranscript}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                            showWrittenTranscript
                              ? 'bg-cyan-500/16 border-cyan-400/45 text-cyan-100'
                              : 'bg-[#0d1119] border-slate-400/18 text-slate-300 hover:text-white'
                          }`}
                        >
                          <MessageSquare size={12} />
                          <span>{showWrittenTranscript ? 'Full Text' : 'Compact'}</span>
                        </button>
                      )}
                    </div>

                    {onVolumeChange && (
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-slate-300 shrink-0">Volume</span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={voiceMuted ? 0 : voiceVolume}
                          onChange={(e) => onVolumeChange(Number(e.target.value))}
                          aria-label="Voice output volume"
                          className="flex-1 accent-cyan-400 cursor-pointer"
                        />
                        <span className="font-mono text-[11px] text-slate-400 w-8 text-right tabular-nums">
                          {Math.round((voiceMuted ? 0 : voiceVolume) * 100)}%
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      {onSpeedChange && (
                        <select
                          aria-label="Voice speed"
                          value={String(Number(voiceSpeed.toFixed(2)))}
                          onChange={(e) => onSpeedChange(Number(e.target.value))}
                          className="bg-[#0d1119] text-xs font-mono text-slate-200 border border-slate-400/20 rounded-lg px-2 py-1.5 focus:outline-none focus:border-cyan-400/50"
                        >
                          <option value="0.75">Speed: 0.75x</option>
                          <option value="0.9">Speed: 0.9x</option>
                          <option value="1">Speed: 1.0x</option>
                          <option value="1.15">Speed: 1.15x</option>
                          <option value="1.3">Speed: 1.3x</option>
                          <option value="1.5">Speed: 1.5x</option>
                        </select>
                      )}

                      {onVoiceSelect && (
                        <select
                          aria-label="Select SHEIKH AI voice"
                          value={
                            userConfig.selectedVoiceUri
                              ? `browser:${userConfig.selectedVoiceUri}`
                              : `gemini:${userConfig.liveVoiceName || 'Charon'}`
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val.startsWith('browser:')) {
                              onVoiceSelect(userConfig.liveVoiceName || 'Charon', val.slice(8));
                            } else {
                              onVoiceSelect(val.slice(7) as LiveVoiceName, '');
                            }
                          }}
                          className="bg-[#0d1119] text-xs text-slate-200 border border-slate-400/20 rounded-lg px-2 py-1.5 focus:outline-none focus:border-cyan-400/50"
                        >
                          <optgroup label="Gemini Neural Voices">
                            {GEMINI_VOICE_OPTIONS.map((v) => (
                              <option key={v.id} value={`gemini:${v.id}`}>
                                {v.label}
                              </option>
                            ))}
                          </optgroup>
                          {availableBrowserVoices.length > 0 && (
                            <optgroup label="Browser Voices">
                              {availableBrowserVoices.slice(0, 12).map((bv) => (
                                <option key={bv.voiceURI} value={`browser:${bv.voiceURI}`}>
                                  {bv.name}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      )}
                    </div>
                  </div>

                  {/* Section 3: Living Earth Quick Layers */}
                  {onOpenEarthLayer && (
                    <div className="pt-3 border-t border-slate-400/16 space-y-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300 block">
                        Living Earth Layers
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            ['location', 'Explorer'],
                            ['weather', 'Weather'],
                            ['earthquakes', 'Quakes'],
                            ['satellites', 'Satellites'],
                            ['news', 'News'],
                            ['analytics', 'Analytics'],
                            ['timespace', 'Time & Space'],
                          ] as Array<[LivingEarthTab, string]>
                        ).map(([tabKey, label]) => (
                          <button
                            key={tabKey}
                            type="button"
                            onClick={() => {
                              setStudioPopoverOpen(false);
                              onOpenEarthLayer(tabKey);
                            }}
                            className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors truncate ${
                              earthPanelOpen && earthActiveTab === tabKey
                                ? 'bg-cyan-500/18 border-cyan-400/50 text-cyan-100'
                                : 'bg-[#0d1119] hover:bg-[#151c28] border-slate-400/18 text-slate-300'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Section 4: Vision, Gestures & Spatial Launchers */}
                  <div className="pt-3 border-t border-slate-400/16 flex flex-wrap gap-1.5">
                    {onOpenVisionControls && (
                      <button
                        type="button"
                        onClick={() => {
                          setStudioPopoverOpen(false);
                          onOpenVisionControls();
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0d1119] hover:bg-[#151c28] border border-[#d4b26a]/30 text-xs text-[#ebd29a] transition-colors"
                      >
                        <Camera size={12} />
                        <span>Gestures &amp; Gaze</span>
                      </button>
                    )}
                    {onNavigateWorkspace && (
                      <button
                        type="button"
                        onClick={() => {
                          setStudioPopoverOpen(false);
                          onNavigateWorkspace('phone_companion');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0d1119] hover:bg-[#151c28] border border-slate-400/20 text-xs text-slate-200 transition-colors"
                      >
                        <Globe size={12} className="text-cyan-300" />
                        <span>Phone{pairedPhoneCount > 0 ? ` (${pairedPhoneCount})` : ''}</span>
                      </button>
                    )}
                    {onNavigateWorkspace && (
                      <button
                        type="button"
                        onClick={() => {
                          setStudioPopoverOpen(false);
                          onNavigateWorkspace('media_hub');
                        }}
                        data-gaze-target="nav_media_hub"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0d1119] hover:bg-[#151c28] border border-slate-400/20 text-xs text-slate-200 transition-colors"
                      >
                        <Film size={12} className="text-cyan-300" />
                        <span>Media</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {onOpenEarthLayer && (
              <button
                type="button"
                onClick={() => (earthPanelOpen ? onCloseEarthPanel?.() : onOpenEarthLayer('location'))}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  earthPanelOpen
                    ? 'bg-cyan-500/16 border-cyan-400/50 text-cyan-100'
                    : 'bg-[#0a0d13]/94 hover:bg-[#131822] border-slate-400/20 hover:border-slate-300/40 text-slate-200 hover:text-white'
                }`}
                aria-expanded={earthPanelOpen}
                title="Open Living Earth Intelligence Panel"
              >
                <Globe size={13} className={earthPanelOpen ? 'text-cyan-300' : 'text-[#d4b26a]'} />
                <span>Earth</span>
              </button>
            )}

            {/* Real-Time Connection Status Popover */}
            <div ref={connContainerRef} className="relative">
              <button
                type="button"
                onClick={handleOpenConnectionsPopover}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  connPopoverOpen
                    ? 'bg-cyan-500/14 border-cyan-400/45 text-cyan-100'
                    : 'bg-[#0a0d13]/94 hover:bg-[#131822] border-slate-400/20 hover:border-slate-300/40 text-slate-200 hover:text-white'
                }`}
                aria-expanded={connPopoverOpen}
                title="Live Gemini, Voice, Camera & Connected Devices Status"
              >
                <Wifi size={13} className="text-cyan-300" />
                <span className="hidden md:inline">Status</span>
              </button>

              {connPopoverOpen && (
                <div
                  role="dialog"
                  aria-label="Live System and Device Connections"
                  className="absolute right-0 mt-2 w-[290px] sm:w-[340px] max-w-[calc(100vw-2rem)] max-h-[70dvh] overflow-y-auto rounded-2xl bg-[#080b10]/98 border border-slate-400/22 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.96)] p-4 z-50 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-100">
                      Real-Time Connections
                    </span>
                    {onNavigateWorkspace && (
                      <button
                        type="button"
                        onClick={() => {
                          setConnPopoverOpen(false);
                          onNavigateWorkspace('status');
                        }}
                        className="text-[11px] font-medium text-cyan-300 hover:underline"
                      >
                        Full Diagnostics
                      </button>
                    )}
                  </div>

                  {liveDiagLoading && !liveDiagReport ? (
                    <div className="flex items-center gap-2 text-xs text-slate-400 py-3">
                      <Loader2 size={13} className="animate-spin text-cyan-300" />
                      <span>Probing hardware &amp; Gemini connectivity...</span>
                    </div>
                  ) : liveDiagReport ? (
                    <div className="space-y-2">
                      {liveDiagReport.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-start justify-between gap-2 text-xs border-b border-slate-400/12 pb-1.5 last:border-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <div className="text-slate-200 font-medium truncate">{item.name}</div>
                            <div className="text-[11px] text-slate-400 truncate">{item.detail}</div>
                          </div>
                          <span className={`text-[11px] font-mono shrink-0 ${getStatusTextClass(item.status)}`}>
                            {item.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {onNavigateWorkspace && (
                    <div className="pt-2 border-t border-slate-400/16 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setConnPopoverOpen(false);
                          onNavigateWorkspace('camera_vision');
                        }}
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0d1119] hover:bg-[#151c28] border border-slate-400/20 text-xs text-slate-200 text-center whitespace-nowrap"
                      >
                        Camera
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConnPopoverOpen(false);
                          onNavigateWorkspace('phone_companion');
                        }}
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0d1119] hover:bg-[#151c28] border border-slate-400/20 text-xs text-slate-200 text-center whitespace-nowrap"
                      >
                        Phone{pairedPhoneCount > 0 ? ` (${pairedPhoneCount})` : ''}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConnPopoverOpen(false);
                          onNavigateWorkspace('settings');
                        }}
                        className="p-1.5 rounded-lg bg-[#0d1119] hover:bg-[#151c28] border border-slate-400/20 text-slate-300"
                        title="Open System Settings"
                        aria-label="Open System Settings"
                      >
                        <Settings size={13} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActivityDrawerOpen((prev) => !prev)}
              data-gaze-target="toggle_activity"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activityDrawerOpen || visionSnapshot?.gazeTargetId === 'toggle_activity'
                  ? 'bg-cyan-500/14 border-cyan-400/45 text-cyan-100'
                  : 'bg-[#0a0d13]/94 hover:bg-[#131822] border-slate-400/20 hover:border-slate-300/40 text-slate-200 hover:text-white'
              }`}
              aria-expanded={activityDrawerOpen}
              aria-label="Toggle Mission Activity panel"
            >
              <Activity size={13} className="text-cyan-300" />
              <span>Activity</span>
              {(pendingTasks.length > 0 || activeAgentSteps.length > 0) && (
                <span className="text-[11px] font-mono text-[#d4b26a] tabular-nums">
                  ({activeAgentSteps.length || pendingTasks.length})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setCinemaMode(true);
                setStudioPopoverOpen(false);
                setConnPopoverOpen(false);
              }}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border bg-[#0a0d13]/94 hover:bg-[#131822] border-slate-400/20 hover:border-slate-300/40 text-slate-300 hover:text-white text-xs transition-colors whitespace-nowrap shrink-0"
              title="Pure AI Core Mode — Hide all panels (Press H)"
              aria-label="Hide all panels and show only the AI core"
            >
              <Eye size={13} />
              <span className="hidden lg:inline">Pure Core</span>
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border bg-[#0a0d13]/94 hover:bg-[#131822] border-slate-400/20 hover:border-slate-300/40 text-slate-300 hover:text-white text-xs transition-colors shrink-0"
              title={isBrowserFullscreen ? 'Exit Full-Screen' : 'Enter Full-Screen Spaceship Bridge'}
              aria-label={isBrowserFullscreen ? 'Exit Full-Screen' : 'Enter Full-Screen'}
            >
              {isBrowserFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          </div>
        </div>
      )}

      {/* Privacy Hardware Indicator (Strictly shown ONLY when Camera is actively streaming locally) */}
      {(visionSnapshot?.cameraActive || (voiceMode === 'push_to_talk' && onPushToTalkStart && onPushToTalkEnd)) && (
        <div className="relative z-20 w-full max-w-6xl mx-auto px-4 sm:px-7 pt-1 flex flex-wrap items-center justify-center gap-2 text-xs">
          {visionSnapshot?.cameraActive && (
            <div className="inline-flex items-center gap-2.5 px-3 py-1 rounded-full bg-[#0a0d13]/95 border border-[#d4b26a]/40 text-slate-100">
              <Camera size={13} className="text-[#d4b26a]" />
              <span className="font-medium">Camera Active (Local Only)</span>
              {visionSettings?.gesturesEnabled && (
                <span className="text-slate-300">
                  · {visionSnapshot.detectedGestureLabel ? `Gesture: ${visionSnapshot.detectedGestureLabel}` : `${visionSnapshot.handCount} hand(s)`}
                </span>
              )}
              {onStopCameraInstant && (
                <button
                  type="button"
                  onClick={onStopCameraInstant}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-[11px] font-medium text-rose-100"
                >
                  <CameraOff size={11} />
                  <span>Turn Off</span>
                </button>
              )}
            </div>
          )}
          {voiceMode === 'push_to_talk' && onPushToTalkStart && onPushToTalkEnd && (
            <button
              type="button"
              onPointerDown={onPushToTalkStart}
              onPointerUp={onPushToTalkEnd}
              onPointerLeave={onPushToTalkEnd}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/16 hover:bg-cyan-500/26 border border-cyan-400/45 text-xs font-medium text-cyan-100 select-none"
            >
              <Mic size={12} />
              <span>Hold to Speak</span>
            </button>
          )}
        </div>
      )}

      {/* Subtle Approximate Gaze Focus Indicator (strictly when experimental Gaze is active) */}
      {visionSnapshot?.cameraActive &&
        visionSettings?.gazeEnabled &&
        visionSnapshot.gazePoint && (
          <div
            className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 transition-transform duration-100"
            style={{
              left: `${Math.round(visionSnapshot.gazePoint.x * 100)}%`,
              top: `${Math.round(visionSnapshot.gazePoint.y * 100)}%`,
            }}
            aria-hidden="true"
          >
            <div className="relative w-9 h-9 rounded-full border border-[#d4b26a]/60 bg-[#d4b26a]/10 flex items-center justify-center">
              <Eye size={12} className="text-cyan-300/80" />
              {visionSnapshot.gazeDwellProgress > 0.05 && (
                <svg className="absolute inset-0 w-9 h-9 -rotate-90" viewBox="0 0 36 36">
                  <circle
                    cx="18"
                    cy="18"
                    r="16"
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="2.5"
                    strokeDasharray={100.5}
                    strokeDashoffset={100.5 * (1 - visionSnapshot.gazeDwellProgress)}
                  />
                </svg>
              )}
            </div>
          </div>
        )}

      {/* Central Stage Overlay Container (Floating Wing Docks + Overlays over full-bleed 3D Bridge) */}
      <div className="relative z-10 flex-1 w-full max-w-[1440px] mx-auto min-h-[140px] flex items-center justify-center pointer-events-none">

        {/* Left 7 Angled Dark-Gunmetal Architectural Wing Panels */}
        {!cinemaMode && onNavigateWorkspace && (
          <div
            data-bridge-nav="left"
            className="pointer-events-auto hidden lg:flex flex-col gap-1.5 absolute left-4 xl:left-7 top-1/2 -translate-y-1/2 z-20 w-[172px] xl:w-[196px]"
            aria-label="Primary AI & Knowledge Workspaces"
          >
            {LEFT_BRIDGE_MODULES.map((mod, idx) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onNavigateWorkspace(mod.tab)}
                  style={{
                    transform: `perspective(720px) rotateY(7deg) translateX(${Math.round(Math.abs(idx - 3) * 2)}px)`,
                  }}
                  className="group flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-[#090c12]/88 hover:bg-[#121722]/96 border border-slate-400/18 hover:border-cyan-400/45 shadow-[0_10px_28px_-12px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.06)] text-left transition-all duration-150"
                >
                  <span className="w-6 h-6 rounded-lg bg-[#111620] border border-slate-400/22 flex items-center justify-center shrink-0 group-hover:bg-[#171f2e] group-hover:border-[#d4b26a]/45 transition-colors">
                    <Icon size={13} className="text-slate-200 group-hover:text-cyan-300 transition-colors" />
                  </span>
                  <span className="text-xs xl:text-[13px] font-medium text-slate-200 group-hover:text-white truncate">
                    {mod.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Right 6 Angled Dark-Gunmetal Architectural Wing Panels (auto-hidden while LivingEarthPanel occupies right rail) */}
        {!cinemaMode && !earthPanelOpen && onNavigateWorkspace && (
          <div
            data-bridge-nav="right"
            className="pointer-events-auto hidden lg:flex flex-col gap-1.5 absolute right-4 xl:right-7 top-1/2 -translate-y-1/2 z-20 w-[172px] xl:w-[196px]"
            aria-label="Hardware, Automations & System Workspaces"
          >
            {RIGHT_BRIDGE_MODULES.map((mod, idx) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onNavigateWorkspace(mod.tab)}
                  style={{
                    transform: `perspective(720px) rotateY(-7deg) translateX(-${Math.round(Math.abs(idx - 2.5) * 2)}px)`,
                  }}
                  className="group flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-[#090c12]/88 hover:bg-[#121722]/96 border border-slate-400/18 hover:border-cyan-400/45 shadow-[0_10px_28px_-12px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.06)] text-left transition-all duration-150"
                >
                  <span className="w-6 h-6 rounded-lg bg-[#111620] border border-slate-400/22 flex items-center justify-center shrink-0 group-hover:bg-[#171f2e] group-hover:border-[#d4b26a]/45 transition-colors">
                    <Icon size={13} className="text-slate-200 group-hover:text-cyan-300 transition-colors" />
                  </span>
                  <span className="text-xs xl:text-[13px] font-medium text-slate-200 group-hover:text-white truncate">
                    {mod.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Low-Profile Corner 3D Spatial Camera & Explode Dock */}
        {!cinemaMode && !hasOverlayPanel && (
          <div className="pointer-events-auto hidden xl:flex items-center gap-1 absolute bottom-2 left-7 z-10 px-2 py-1 rounded-xl bg-[#090c12]/90 border border-slate-400/18">
            {CORE_CAMERA_OPTIONS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setCameraPreset(preset.id)}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-medium transition-colors ${
                  cameraPreset === preset.id
                    ? 'bg-cyan-400/16 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title={`${preset.label} camera view (Press ${preset.keyHint})`}
              >
                {preset.label}
              </button>
            ))}
            <span className="w-px h-3 bg-slate-400/18 mx-0.5" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setExplodedAmount((prev) => (prev > 0.1 ? 0 : 1))}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-medium transition-colors ${
                explodedAmount > 0.1
                  ? 'bg-[#d4b26a]/20 text-[#ebd29a]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Toggle Exploded 3D Core Inspection (Press E)"
            >
              <Layers size={10} />
              <span>Explode</span>
            </button>
          </div>
        )}

        {/* Live Hand Gesture Visual Confirmation Badge (strictly when real gesture is detected) */}
        {visionSnapshot?.cameraActive &&
          visionSettings?.gesturesEnabled &&
          visionSnapshot.detectedGestureLabel && (
            <div className="pointer-events-none absolute top-3 right-4 z-30 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#050d20]/95 border border-cyan-400/45 text-xs text-cyan-100 shadow-lg">
              <Hand size={14} className="text-cyan-300" />
              <span className="font-medium">{visionSnapshot.detectedGestureLabel}</span>
            </div>
          )}

        {/* Explicit Speech Output Diagnostics Banner (never silently fail when audio is blocked or unavailable) */}
        {speechDiagnostic && (speechDiagnostic.status === 'blocked' || speechDiagnostic.status === 'error') && speechDiagnostic.message && (
          <div
            role="alert"
            className="pointer-events-auto absolute top-3 left-1/2 -translate-x-1/2 z-30 max-w-lg w-[94%] flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-950/95 border border-amber-400/40 text-xs text-amber-100 shadow-lg"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle size={15} className="text-amber-300 shrink-0" />
              <span className="leading-snug">{speechDiagnostic.message}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {speechDiagnostic.canReplay && onReplaySpeech && (
                <button
                  type="button"
                  onClick={onReplaySpeech}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-[11px] whitespace-nowrap"
                >
                  <Play size={11} />
                  <span>Enable Audio</span>
                </button>
              )}
              {onDismissSpeechDiagnostic && (
                <button
                  type="button"
                  onClick={onDismissSpeechDiagnostic}
                  className="p-1 rounded-lg hover:bg-white/10 text-amber-200"
                  aria-label="Dismiss speech notice"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Honest Microphone / Voice Error Notice (permission denied, cancelled, disconnected) */}
        {voiceErrorMessage && (
          <div className="pointer-events-auto absolute top-16 left-1/2 -translate-x-1/2 z-20 max-w-md w-[92%] flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-rose-950/90 border border-rose-400/35 text-xs text-rose-100 shadow-lg">
            <span>{voiceErrorMessage}</span>
            {onDismissVoiceError && (
              <button
                type="button"
                onClick={onDismissVoiceError}
                className="p-1 rounded-lg hover:bg-white/10 text-rose-200 shrink-0"
                aria-label="Dismiss voice notice"
              >
                <X size={13} />
              </button>
            )}
          </div>
        )}

        {/* Live Interim Speech Transcript Caption */}
        {isListening && interimTranscript && !hasOverlayPanel && (
          <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20 px-4 py-1 rounded-full bg-[#090c12]/94 border border-cyan-400/35 text-xs text-slate-100 max-w-[min(420px,90vw)] truncate">
            &ldquo;{interimTranscript}&rdquo;
          </div>
        )}

        {/* Context-Sensitive Floating Task / Multi-Agent / Confirmation / Result Surface */}
        {hasOverlayPanel && (
          <div
            className={`pointer-events-auto absolute bottom-2.5 z-20 space-y-2.5 animate-in fade-in slide-in-from-bottom-3 duration-200 ${
              earthPanelOpen
                ? 'inset-x-3 lg:left-[208px] lg:right-[448px]'
                : 'inset-x-3 sm:inset-x-8 max-w-2xl mx-auto'
            }`}
          >
            {/* Real-Time Multi-Agent Execution Progress */}
            {activeAgentSteps.length > 0 && (
              <div className="rounded-2xl bg-[#090d14]/96 border border-slate-400/22 p-4 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.94)]">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-slate-100">
                    Active Specialist Coordination
                  </span>
                  <span className="text-[11px] font-mono text-[#d4b26a] tabular-nums">
                    {activeAgentSteps.filter((s) => s.status === 'completed').length}/{activeAgentSteps.length} complete
                  </span>
                </div>
                <div className="space-y-2">
                  {activeAgentSteps.map((step) => (
                    <div
                      key={step.id}
                      className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-[#0f141e] border border-slate-400/14"
                    >
                      <div className="mt-0.5 shrink-0">
                        {step.status === 'completed' ? (
                          <CheckCircle2 size={15} className="text-cyan-300" />
                        ) : step.status === 'running' ? (
                          <Loader2 size={15} className="text-[#d4b26a] animate-spin" />
                        ) : (
                          <ShieldAlert size={15} className="text-rose-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-100">{step.agentName}</span>
                          <span className="text-slate-500" aria-hidden="true">·</span>
                          <span className="text-slate-400 truncate">{step.role}</span>
                        </div>
                        <p className="text-xs text-slate-300 mt-0.5">{step.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Confirmation Prompt for Continuous Monitoring / High-Impact Actions */}
            {pendingConfirmation && (
              <div className="rounded-2xl bg-[#090d14]/96 border border-[#d4b26a]/30 p-4 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.95)]">
                <div className="text-xs font-semibold text-[#d4b26a] mb-1.5">
                  Confirmation Required
                </div>
                <div className="text-sm text-slate-100 leading-relaxed prose prose-invert prose-sm max-w-none">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {pendingConfirmation.confirmationPrompt || pendingConfirmation.assistantAnnouncement}
                  </ReactMarkdown>
                </div>
                <div className="flex items-center gap-2 mt-3.5">
                  <button
                    type="button"
                    onClick={() => onConfirmAction(pendingConfirmation)}
                    className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    Confirm &amp; Activate
                  </button>
                  <button
                    type="button"
                    onClick={onCancelConfirmation}
                    className="px-4 py-2 rounded-xl bg-[#111620] hover:bg-[#1a2232] border border-slate-400/22 text-xs text-slate-200 transition-colors whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Compact vs Full Written Transcript Result Surface */}
            {directAnswer && !pendingConfirmation && (
              showWrittenTranscript ? (
                <div className="rounded-2xl bg-[#090d14]/96 border border-slate-400/22 p-4 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.95)] max-h-[32vh] overflow-y-auto">
                  <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-400/14">
                    <span className="text-xs font-semibold text-[#d4b26a]">
                      SHEIKH AI Response
                    </span>
                    <div className="flex items-center gap-1">
                      {onToggleWrittenTranscript && (
                        <button
                          type="button"
                          onClick={onToggleWrittenTranscript}
                          className="px-2 py-1 rounded-lg text-[11px] text-slate-300 hover:text-white hover:bg-white/6 transition-colors"
                          title="Collapse to compact mode"
                        >
                          Compact
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSpeakText(directAnswer)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/6 transition-colors"
                        title="Speak response"
                        aria-label="Speak response"
                      >
                        <Volume2 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/6 transition-colors"
                        title="Copy response"
                        aria-label="Copy response"
                      >
                        {copied ? <Check size={14} className="text-cyan-300" /> : <Copy size={14} />}
                      </button>
                      {onSaveAnswerToMemory && (
                        <button
                          type="button"
                          onClick={handleSaveMemory}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/6 transition-colors"
                          title="Save to Memory Vault"
                          aria-label="Save to Memory Vault"
                        >
                          {savedMemory ? <Check size={14} className="text-cyan-300" /> : <BookmarkPlus size={14} />}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleDownloadAnswer}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/6 transition-colors"
                        title="Download brief"
                        aria-label="Download brief"
                      >
                        <Download size={14} />
                      </button>
                      {onNavigateWorkspace && (
                        <button
                          type="button"
                          onClick={() => onNavigateWorkspace('chat')}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/6 transition-colors"
                          title="Continue in AI Chat"
                          aria-label="Continue in AI Chat"
                        >
                          <MessageSquare size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onDismissDirectAnswer}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/10 transition-colors"
                        title="Close"
                        aria-label="Close response"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="text-sm text-slate-100 leading-relaxed prose prose-invert prose-sm max-w-none">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{directAnswer}</ReactMarkdown>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-[#090d14]/95 border border-slate-400/22 px-3.5 py-2.5 shadow-[0_16px_42px_-12px_rgba(0,0,0,0.92)] flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 flex items-center gap-2.5">
                    <span className="text-[11px] font-semibold text-[#d4b26a] uppercase tracking-wider shrink-0">
                      SHEIKH AI
                    </span>
                    <p className="text-xs text-slate-100 truncate">
                      {directAnswer.replace(/[#*_`>]/g, '').replace(/\s+/g, ' ').trim()}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {onToggleWrittenTranscript && (
                      <button
                        type="button"
                        onClick={onToggleWrittenTranscript}
                        className="px-2 py-1 rounded-lg bg-[#121722] hover:bg-[#1a2232] border border-slate-400/22 text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap"
                        title="Expand full written transcript"
                      >
                        Read Full
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSpeakText(directAnswer)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/6 transition-colors"
                      title="Speak response"
                      aria-label="Speak response"
                    >
                      <Volume2 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/6 transition-colors"
                      title="Copy response"
                      aria-label="Copy response"
                    >
                      {copied ? <Check size={14} className="text-cyan-300" /> : <Copy size={14} />}
                    </button>
                    <button
                      type="button"
                      onClick={onDismissDirectAnswer}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/10 transition-colors"
                      title="Close"
                      aria-label="Close response"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* Contextual Living Earth Intelligence Panel (shown strictly when activated or focused) */}
        {!cinemaMode && earthPanelOpen && onOpenEarthLayer && onCloseEarthPanel && onReturnEarthGlobalView && (
          <LivingEarthPanel
            isOpen={earthPanelOpen}
            activeTab={earthActiveTab}
            onSelectTab={onOpenEarthLayer}
            onClose={onCloseEarthPanel}
            onReturnGlobalView={onReturnEarthGlobalView}
            loading={earthLoading}
            error={earthError}
            locationIntel={earthLocationIntel}
            conditions={earthConditions}
            satellites={earthSatelliteData}
            news={earthNews}
            analytics={earthAnalytics}
            selectedAnalyticsCountries={selectedAnalyticsCountries}
            newsRegionFilter={newsRegionFilter}
            onExplorePlace={(q) => onExploreEarthPlace?.(q)}
            onFlyToCoords={(lat, lon, label, zoomDist) =>
              onFlyEarthToCoords?.(lat, lon, label, zoomDist)
            }
            onRefreshCurrentTab={() => onRefreshEarthTab?.()}
            onChangeNewsRegion={(region) => onChangeEarthNewsRegion?.(region)}
            onToggleAnalyticsCountry={(iso3) => onToggleEarthAnalyticsCountry?.(iso3)}
            onOpenMapsExplorer={
              onNavigateWorkspace ? () => onNavigateWorkspace('maps_explorer') : undefined
            }
          />
        )}
      </div>

      {/* Mobile & Tablet Horizontal Quick-Access Wing Strip (< lg) */}
      {!cinemaMode && onNavigateWorkspace && (
        <div className="relative z-20 flex lg:hidden items-center gap-1.5 w-full max-w-full px-3 pb-1 overflow-x-auto no-scrollbar shrink-0">
          {[...LEFT_BRIDGE_MODULES, ...RIGHT_BRIDGE_MODULES].map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={`mob-${mod.id}`}
                type="button"
                onClick={() => onNavigateWorkspace(mod.tab)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#0a0d13]/92 border border-slate-400/20 text-[11px] font-medium text-slate-200 whitespace-nowrap shrink-0"
              >
                <Icon size={12} className="text-cyan-300" />
                <span>{mod.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Lower Center Core Plaque + 5 Live State Indicators (Idle / Listening / Processing / Speaking / Standby) */}
      {!cinemaMode && (() => {
        const phoneDevices = ecosystemOverview?.devices?.filter((d) => d.kind === 'android') || [];
        const laptopDevices = ecosystemOverview?.devices?.filter((d) => d.kind === 'windows_laptop') || [];
        const phoneState: ConnectivityState = phoneDevices.some((d) => d.state === 'CONNECTED')
          ? 'CONNECTED'
          : phoneDevices.some((d) => d.state === 'OFFLINE')
          ? 'OFFLINE'
          : 'NOT CONFIGURED';
        const laptopState: ConnectivityState = laptopDevices.some((d) => d.state === 'CONNECTED')
          ? 'CONNECTED'
          : laptopDevices.some((d) => d.state === 'OFFLINE')
          ? 'OFFLINE'
          : 'NOT CONFIGURED';
        const googleConnectedCount = ecosystemOverview?.summaryCounts?.connectedGoogleServices ?? 0;
        const googleStateLabel = googleConnectedCount > 0 ? `CONNECTED (${googleConnectedCount}/6)` : 'AUTHORIZATION REQUIRED';
        const wsRelayLabel = wsRelayConnected
          ? 'CONNECTED'
          : ecosystemOverview?.wsRelayReady
          ? 'READY'
          : 'OFFLINE';
        const readyAgents = ecosystemOverview?.summaryCounts?.readyAgents ?? 20;
        const totalAgents = ecosystemOverview?.summaryCounts?.totalAgents ?? 20;
        const pendingApprovals = ecosystemOverview?.summaryCounts?.pendingApprovals ?? 0;

        const openCat = (cat: ConnectivityCategory) => {
          if (onNavigateConnectionsCategory) {
            onNavigateConnectionsCategory(cat);
          } else {
            onNavigateWorkspace?.('connections');
          }
        };

        const dotClass = (st: ConnectivityState | 'READY') => {
          if (st === 'CONNECTED') return 'bg-emerald-400';
          if (st === 'READY') return 'bg-cyan-400';
          if (st === 'AUTHORIZATION REQUIRED') return 'bg-amber-400';
          if (st === 'ERROR') return 'bg-rose-400';
          return 'bg-slate-500';
        };

        return (
        <div
          data-core-command-dock="true"
          className="relative z-20 w-full flex flex-col items-center gap-1 pb-0.5 px-3 shrink-0"
        >
          {/* Connected Ecosystem HUD Strip (Strictly honest connection telemetry) */}
          <div
            data-ecosystem-hud="true"
            className="flex items-center justify-center flex-wrap gap-1.5 sm:gap-2 px-2.5 py-1 rounded-xl bg-[#070a10]/90 border border-slate-400/20 backdrop-blur-md max-w-full shadow-[0_6px_24px_-10px_rgba(0,0,0,0.95)]"
            aria-label="Universal Ecosystem Telemetry"
          >
            <button
              type="button"
              onClick={() => openCat('phone_connect')}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#0b1018]/90 hover:bg-slate-800/70 border border-slate-400/15 text-[10px] font-mono text-slate-200 transition-colors"
              title="Inspect Android Phone Companion status"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${dotClass(phoneState)}`} />
              <Smartphone size={11} className="text-slate-300" />
              <span className="text-slate-400">Phone:</span>
              <span className={phoneState === 'CONNECTED' ? 'text-emerald-300' : 'text-slate-300'}>
                {phoneState}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openCat('laptop_connect')}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#0b1018]/90 hover:bg-slate-800/70 border border-slate-400/15 text-[10px] font-mono text-slate-200 transition-colors"
              title="Inspect Windows Laptop Companion status"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${dotClass(laptopState)}`} />
              <Laptop size={11} className="text-slate-300" />
              <span className="text-slate-400">Laptop:</span>
              <span className={laptopState === 'CONNECTED' ? 'text-emerald-300' : 'text-slate-300'}>
                {laptopState}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openCat('google_workspace')}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#0b1018]/90 hover:bg-slate-800/70 border border-slate-400/15 text-[10px] font-mono text-slate-200 transition-colors"
              title="Inspect Google Workspace & YouTube authorization status"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${dotClass(googleConnectedCount > 0 ? 'CONNECTED' : 'AUTHORIZATION REQUIRED')}`} />
              <Globe size={11} className="text-slate-300" />
              <span className="text-slate-400">Google/YT:</span>
              <span className={googleConnectedCount > 0 ? 'text-emerald-300' : 'text-amber-300'}>
                {googleStateLabel}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openCat('my_devices')}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#0b1018]/90 hover:bg-slate-800/70 border border-slate-400/15 text-[10px] font-mono text-slate-200 transition-colors"
              title="Inspect live WebSocket Device Relay"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${dotClass(wsRelayConnected ? 'CONNECTED' : ecosystemOverview?.wsRelayReady ? 'READY' : 'OFFLINE')}`} />
              <Wifi size={11} className="text-slate-300" />
              <span className="text-slate-400">WS Relay:</span>
              <span className={wsRelayConnected ? 'text-emerald-300' : ecosystemOverview?.wsRelayReady ? 'text-cyan-300' : 'text-slate-400'}>
                {wsRelayLabel}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateWorkspace?.('agents')}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#0b1018]/90 hover:bg-slate-800/70 border border-slate-400/15 text-[10px] font-mono text-slate-200 transition-colors"
              title="Open Multi-Agent Network"
            >
              <Bot size={11} className="text-[#d4b26a]" />
              <span className="text-slate-400">Agents:</span>
              <span className="text-[#ebd29a]">
                {readyAgents}/{totalAgents}
                {pendingApprovals > 0 ? ` · ${pendingApprovals} Pending` : ''}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="px-4 py-0.5 rounded-full bg-[#080b10]/95 border border-slate-400/24 shadow-[0_8px_22px_-8px_rgba(0,0,0,0.92)] text-[10px] sm:text-[11px] font-mono font-semibold tracking-[0.22em] text-slate-200 uppercase">
              AI CORE COMMAND
            </div>
            {(voicePipelineState === 'SPEECH_DETECTED' ||
              voicePipelineState === 'TRANSCRIBING' ||
              voicePipelineState === 'ERROR') && (
              <span
                className={`px-2.5 py-0.5 rounded-full border text-[10px] font-mono uppercase tracking-wider ${
                  voicePipelineState === 'ERROR'
                    ? 'bg-amber-500/14 border-amber-400/40 text-amber-200'
                    : 'bg-cyan-500/14 border-cyan-400/40 text-cyan-200'
                }`}
              >
                {voicePipelineState === 'SPEECH_DETECTED'
                  ? 'Speech Detected'
                  : voicePipelineState === 'TRANSCRIBING'
                  ? 'Transcribing'
                  : 'Attention'}
              </span>
            )}
          </div>

          <div
            className="flex items-center justify-center gap-2.5 sm:gap-5 px-3.5 py-1 rounded-2xl bg-[#06090f]/75 border border-slate-400/14 backdrop-blur-sm max-w-full overflow-x-auto no-scrollbar"
            aria-label="AI Core Pipeline States"
          >
            {(
              [
                { key: 'idle', label: 'Idle', icon: Power },
                { key: 'listening', label: 'Listening', icon: Mic },
                { key: 'processing', label: 'Processing', icon: Cpu },
                { key: 'speaking', label: 'Speaking', icon: AudioLines },
                { key: 'standby', label: 'Standby', icon: Moon },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive = activeStageKey === item.key;
              return (
                <div
                  key={item.key}
                  aria-current={isActive ? 'step' : undefined}
                  className="flex flex-col items-center gap-0.5 shrink-0 select-none"
                >
                  <span
                    className={`w-11 sm:w-13 h-6 rounded-full flex items-center justify-center border transition-all ${
                      isActive
                        ? item.key === 'processing'
                          ? 'bg-[#d4b26a]/16 border-[#d4b26a]/65 text-[#ebd29a]'
                          : 'bg-cyan-400/14 border-cyan-400/60 text-cyan-200'
                        : 'bg-[#0b0f17]/95 border-slate-400/22 text-slate-300'
                    }`}
                  >
                    <Icon size={13} />
                  </span>
                  <span
                    className={`text-[10px] font-medium tracking-wide transition-colors ${
                      isActive
                        ? item.key === 'processing'
                          ? 'text-[#ebd29a]'
                          : 'text-cyan-200'
                        : 'text-slate-300'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        );
      })()}

      {/* Expandable Mission Activity & Spatial Modules Drawer (Hidden by default; full-screen sheet on mobile) */}
      {activityDrawerOpen && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setActivityDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            className="relative z-10 w-full sm:w-[400px] h-full bg-[#080b10]/98 border-l border-slate-400/20 flex flex-col shadow-[0_0_80px_rgba(0,0,0,0.95)] animate-in slide-in-from-right duration-200"
            aria-label="Mission Activity and System Overview"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-400/14">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">Mission Activity</h2>
                <p className="text-xs text-slate-400 mt-0.5">Live tasks, history &amp; spatial workspaces</p>
              </div>
              <button
                type="button"
                onClick={() => setActivityDrawerOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Close Mission Activity"
              >
                <X size={17} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
              {/* Direct Spatial Intelligence Launchers */}
              {onNavigateWorkspace && (
                <section>
                  <h3 className="text-xs font-semibold text-slate-200 mb-2.5">Spatial Workspaces</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActivityDrawerOpen(false);
                        onNavigateWorkspace('media_hub');
                      }}
                      className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#0e131b] hover:bg-[#161e2b] border border-slate-400/18 hover:border-cyan-400/40 text-left transition-colors"
                    >
                      <Film size={16} className="text-cyan-300 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">Media Hub</div>
                        <div className="text-[11px] text-slate-400 truncate">Images, video, audio</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActivityDrawerOpen(false);
                        onNavigateWorkspace('global_intelligence');
                      }}
                      className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#0e131b] hover:bg-[#161e2b] border border-slate-400/18 hover:border-cyan-400/40 text-left transition-colors"
                    >
                      <Globe size={16} className="text-cyan-300 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">Global Globe</div>
                        <div className="text-[11px] text-slate-400 truncate">World events</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActivityDrawerOpen(false);
                        onNavigateWorkspace('agents');
                      }}
                      className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#0e131b] hover:bg-[#161e2b] border border-slate-400/18 hover:border-cyan-400/40 text-left transition-colors"
                    >
                      <Bot size={16} className="text-[#d4b26a] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">AI Agents</div>
                        <div className="text-[11px] text-slate-400 truncate tabular-nums">{totalAgents} registered</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActivityDrawerOpen(false);
                        onNavigateWorkspace('knowledge_brain');
                      }}
                      className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#0e131b] hover:bg-[#161e2b] border border-slate-400/18 hover:border-cyan-400/40 text-left transition-colors"
                    >
                      <Brain size={16} className="text-cyan-300 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">Knowledge Web</div>
                        <div className="text-[11px] text-slate-400 truncate tabular-nums">{memoryCount} memories</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActivityDrawerOpen(false);
                        onNavigateWorkspace('security');
                      }}
                      className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#0e131b] hover:bg-[#161e2b] border border-slate-400/18 hover:border-cyan-400/40 text-left transition-colors"
                    >
                      <ShieldCheck size={16} className="text-[#d4b26a] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">Cybersecurity</div>
                        <div className="text-[11px] text-slate-400 truncate">Live posture</div>
                      </div>
                    </button>
                  </div>
                </section>
              )}

              {/* Real System Readiness Summary */}
              {Array.isArray(systemStatus?.subsystems) && systemStatus.subsystems.length > 0 && (
                <section className="pt-4 border-t border-slate-400/14">
                  <h3 className="text-xs font-semibold text-slate-200 mb-2.5">System Status</h3>
                  <div className="space-y-1.5 text-xs">
                    {systemStatus.subsystems.slice(0, 6).map((sub) => (
                      <div key={sub.id} className="flex items-center justify-between gap-2 py-1">
                        <span className="text-slate-300 truncate">{sub.name}</span>
                        <span
                          className={`font-mono text-[11px] shrink-0 ${
                            sub.status === 'online'
                              ? 'text-cyan-300'
                              : sub.status === 'degraded'
                              ? 'text-amber-300'
                              : 'text-slate-500'
                          }`}
                        >
                          {sub.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Real Active Tasks */}
              <section className="pt-4 border-t border-slate-400/14">
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-xs font-semibold text-slate-200">Active Tasks</h3>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {pendingTasks.length} pending
                  </span>
                </div>
                {tasks.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No active tasks yet. Ask SHEIKH AI to plan your week or create a task.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {tasks.slice(0, 6).map((task) => {
                      const isDone = task.status === 'completed';
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => onToggleTask?.(task.id)}
                          className="w-full flex items-start gap-2.5 px-3 py-2 rounded-xl bg-[#0e131b] hover:bg-[#161e2b] border border-slate-400/14 text-left transition-colors"
                        >
                          {isDone ? (
                            <CheckCircle2 size={15} className="text-cyan-300 mt-0.5 shrink-0" />
                          ) : (
                            <Circle size={15} className="text-slate-500 mt-0.5 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-xs ${
                                isDone ? 'line-through text-slate-500' : 'text-slate-200'
                              }`}
                            >
                              {task.title}
                            </div>
                            {task.dueDate && (
                              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{task.dueDate}</div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Real Recent Command History & One-Click Replay */}
              <section className="pt-4 border-t border-slate-400/14">
                <div className="flex items-center gap-1.5 mb-2.5">
                  <History size={13} className="text-[#d4b26a]" />
                  <h3 className="text-xs font-semibold text-slate-200">Recent Commands</h3>
                </div>
                {commandHistory.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Commands you issue from the Universal Command Bar will appear here for instant replay.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {commandHistory.slice(0, 8).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#0e131b] border border-slate-400/14"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-slate-200 truncate">{item.command}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {item.workspaceLabel || 'Direct Response'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActivityDrawerOpen(false);
                            onQuickPrompt(item.command);
                          }}
                          className="p-1.5 rounded-lg text-cyan-300 hover:bg-white/6 transition-colors shrink-0"
                          title="Replay command"
                          aria-label={`Replay ${item.command}`}
                        >
                          <RotateCcw size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              {/* Voice & Quick Commands */}
              <section className="pt-4 border-t border-slate-400/14">
                <h3 className="text-xs font-semibold text-slate-200 mb-2.5">Quick Voice Commands</h3>
                <div className="flex flex-wrap gap-1.5">
                  {EXAMPLE_COMMANDS.map((example) => (
                    <button
                      key={example}
                      type="button"
                      disabled={isProcessing}
                      onClick={() => {
                        setActivityDrawerOpen(false);
                        onQuickPrompt(example);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0e131b] hover:bg-[#161e2b] border border-slate-400/18 text-xs text-slate-200 transition-colors whitespace-nowrap"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </section>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

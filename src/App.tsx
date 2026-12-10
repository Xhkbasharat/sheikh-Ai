import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import {
  AlertTriangle,
  Pause,
  Play,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  NavigationTab,
  AIOrbState,
  LiveVoiceName,
  UserConfig,
  Conversation,
  ChatMessage,
  TaskItem,
  MemoryItem,
  KnowledgeDoc,
  AIAgent,
  AutomationRoutine,
  SecurityEvent,
  SystemNotification,
  ResearchDossier,
  AttachedDocument,
  VaultMemoryItem,
  ConversationSummaryItem,
  MemoryTaskItem,
  MemoryAuditLogItem,
  MemorySettings,
  UserNotificationItem,
  SyncSnapshot,
  AIExpressionMood,
  SystemStatusReport,
  MasterControlState,
  MasterControlVersionEntry,
  CustomAgentRecord,
  MasterControlProposal,
  UniversalAgentStep,
  UniversalCommandAttachment,
  UniversalRoutePlan,
  UniversalTaskContext,
  UniversalWorkspaceLaunch,
  VoiceLanguageCode,
  VoicePipelineState,
  ConnectivityCategory,
  UniversalConnectivityOverview,
} from './types/database';
import { db, SHEIKH_DEFAULT_GREETING } from './services/storage';
import { getDefaultMasterControlState } from './config/themes';
import { masterControlApi, getCachedMasterControlState, getCachedCustomAgents } from './services/masterControlApi';
import { universalCommandApi, CommandHealthReport, StreamCommandMetrics } from './services/universalCommandApi';
import { audioService, SpeechDiagnostic } from './services/audio';
import {
  browserVoiceInput,
  BrowserVoiceSnapshot,
  createVoiceCommandId,
  VoiceInputMode,
} from './services/browserVoiceInput';
import { voiceDiagnosticsStore } from './services/voiceDiagnosticsStore';
import { liveAudioService, LiveAudioState } from './services/liveAudio';
import { wakeWordService, WakeWordState } from './services/wakeWord';
import {
  visionControlService,
  VisionSettings,
  VisionSnapshot,
  GestureActionId,
} from './services/visionControl';
import { useAuth } from './contexts/AuthContext';
import { useTheme } from './contexts/ThemeContext';
import { WALLPAPER_PRESETS } from './config/themes';
import { intelligenceApi } from './services/intelligenceApi';
import { memoryApi } from './services/memoryApi';
import { proactiveApi } from './services/proactiveApi';
import { syncClient } from './services/syncClient';
import { evolutionApi } from './services/evolutionApi';
import { OfflineIndicatorBanner } from './hooks/usePWAInstall';

import { HeaderHUD } from './components/HeaderHUD';
import { Sidebar } from './components/Sidebar';
import { NotificationsModal } from './components/NotificationsModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { UniversalCommandBar } from './components/UniversalCommandBar';
import { VisionControlPanel } from './components/VisionControlPanel';
import { CinematicStartupOverlay, DEVICE_SETUP_STORAGE_KEY } from './components/CinematicStartupOverlay';
import { MobileCompanionBridge } from './components/MobileCompanionBridge';
import { phoneCompanionApi } from './services/phoneCompanionApi';
import { deviceEcosystemApi } from './services/deviceEcosystemApi';
import { authorityApi, AuthorityStatusPayload } from './services/authorityApi';
import { OwnerLockOverlay } from './components/OwnerLockOverlay';
import { matchUniversalVoiceCommand } from './services/voiceCommandRegistry';
import { runLiveDeviceDiagnostics } from './services/deviceDiagnostics';
import { expansionApi } from './services/expansionApi';
import {
  livingEarthApi,
  type EarthConditionsBundle,
  type EarthLocationIntel,
  type GlobalAnalyticsBundle,
  type GlobalNewsBundle,
  type SatelliteExplorerBundle,
} from './services/livingEarthApi';
import type { LivingEarthTab } from './components/LivingEarthPanel';
import type {
  EarthBeaconMarker,
  EarthFocusTarget,
  EarthSatellitePin,
} from './components/three/JarvisRoboticCore3D';

import { UniversalCommandHub } from './views/UniversalCommandHub';
import { ChatView, ConversationStreamPhase } from './views/ChatView';

const VoiceStudioView = lazy(() => import('./views/VoiceStudioView').then((m) => ({ default: m.VoiceStudioView })));
const UniversalSearchView = lazy(() => import('./views/UniversalSearchView').then((m) => ({ default: m.UniversalSearchView })));
const YouTubeIntelligenceView = lazy(() => import('./views/YouTubeIntelligenceView').then((m) => ({ default: m.YouTubeIntelligenceView })));
const SocialIntelligenceView = lazy(() => import('./views/SocialIntelligenceView').then((m) => ({ default: m.SocialIntelligenceView })));
const PersonalityStudioView = lazy(() => import('./views/PersonalityStudioView').then((m) => ({ default: m.PersonalityStudioView })));
const AppearanceStudioView = lazy(() => import('./views/AppearanceStudioView').then((m) => ({ default: m.AppearanceStudioView })));
const AgentsView = lazy(() => import('./views/AgentsView').then((m) => ({ default: m.AgentsView })));
const ComputerControlView = lazy(() => import('./views/ComputerControlView').then((m) => ({ default: m.ComputerControlView })));
const ConnectedAppsView = lazy(() => import('./views/ConnectedAppsView').then((m) => ({ default: m.ConnectedAppsView })));
const TasksView = lazy(() => import('./views/TasksView').then((m) => ({ default: m.TasksView })));
const AutomationView = lazy(() => import('./views/AutomationView').then((m) => ({ default: m.AutomationView })));
const MemoryVaultView = lazy(() => import('./views/MemoryVaultView').then((m) => ({ default: m.MemoryVaultView })));
const KnowledgeVaultView = lazy(() => import('./views/KnowledgeVaultView').then((m) => ({ default: m.KnowledgeVaultView })));
const ResearchView = lazy(() => import('./views/ResearchView').then((m) => ({ default: m.ResearchView })));
const SystemStatusView = lazy(() => import('./views/SystemStatusView').then((m) => ({ default: m.SystemStatusView })));
const SecurityCenterView = lazy(() => import('./views/SecurityCenterView').then((m) => ({ default: m.SecurityCenterView })));
const SettingsView = lazy(() => import('./views/SettingsView').then((m) => ({ default: m.SettingsView })));
const MultimodalStudioView = lazy(() => import('./views/MultimodalStudioView').then((m) => ({ default: m.MultimodalStudioView })));
const DocumentStudioView = lazy(() => import('./views/DocumentStudioView').then((m) => ({ default: m.DocumentStudioView })));
const CodingStudioView = lazy(() => import('./views/CodingStudioView').then((m) => ({ default: m.CodingStudioView })));
const DataAnalysisView = lazy(() => import('./views/DataAnalysisView').then((m) => ({ default: m.DataAnalysisView })));
const DigitalTwinView = lazy(() => import('./views/DigitalTwinView').then((m) => ({ default: m.DigitalTwinView })));
const MissionControlView = lazy(() => import('./views/MissionControlView').then((m) => ({ default: m.MissionControlView })));
const LiveIntelligenceView = lazy(() => import('./views/LiveIntelligenceView').then((m) => ({ default: m.LiveIntelligenceView })));
const MeetingIntelligenceView = lazy(() => import('./views/MeetingIntelligenceView').then((m) => ({ default: m.MeetingIntelligenceView })));
const TranslatorView = lazy(() => import('./views/TranslatorView').then((m) => ({ default: m.TranslatorView })));
const SmartHomeView = lazy(() => import('./views/SmartHomeView').then((m) => ({ default: m.SmartHomeView })));
const LifeManagerView = lazy(() => import('./views/LifeManagerView').then((m) => ({ default: m.LifeManagerView })));
const FinanceView = lazy(() => import('./views/FinanceView').then((m) => ({ default: m.FinanceView })));
const BusinessIntelligenceView = lazy(() => import('./views/BusinessIntelligenceView').then((m) => ({ default: m.BusinessIntelligenceView })));
const MasterControlView = lazy(() => import('./views/MasterControlView').then((m) => ({ default: m.MasterControlView })));
const CustomWorkspaceView = lazy(() => import('./views/CustomWorkspaceView').then((m) => ({ default: m.CustomWorkspaceView })));
const IntelligenceHubView = lazy(() => import('./views/IntelligenceHubView').then((m) => ({ default: m.IntelligenceHubView })));
const SpatialCommandView = lazy(() => import('./views/SpatialCommandView').then((m) => ({ default: m.SpatialCommandView })));
const GlobalIntelligenceView = lazy(() => import('./views/GlobalIntelligenceView').then((m) => ({ default: m.GlobalIntelligenceView })));
const KnowledgeBrainView = lazy(() => import('./views/KnowledgeBrainView').then((m) => ({ default: m.KnowledgeBrainView })));
const OSWorkbenchView = lazy(() => import('./views/OSWorkbenchView').then((m) => ({ default: m.OSWorkbenchView })));
const CreativeLabView = lazy(() => import('./views/CreativeLabView').then((m) => ({ default: m.CreativeLabView })));
const DiagnosticsAndChangeView = lazy(() => import('./views/DiagnosticsAndChangeView').then((m) => ({ default: m.DiagnosticsAndChangeView })));
const GoogleMapsExplorerView = lazy(() => import('./views/GoogleMapsExplorerView').then((m) => ({ default: m.GoogleMapsExplorerView })));
const GameArenaView = lazy(() => import('./views/GameArenaView').then((m) => ({ default: m.GameArenaView })));
const MediaCommandView = lazy(() => import('./views/MediaCommandView').then((m) => ({ default: m.MediaCommandView })));
const CameraVisionView = lazy(() => import('./views/CameraVisionView').then((m) => ({ default: m.CameraVisionView })));
const PhoneCompanionView = lazy(() => import('./views/PhoneCompanionView').then((m) => ({ default: m.PhoneCompanionView })));

export default function App() {
  const isCompanionBridge =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('companion') === '1';

  if (isCompanionBridge) {
    return <MobileCompanionBridge />;
  }
  return <MainSheikhApp />;
}

function MainSheikhApp() {
  const {
    user,
    loading: authLoading,
    authError,
    signInWithGoogle,
    signOutUser,
    getIdToken,
    workspaceAccessToken,
    workspaceConnectedEmail,
    workspaceConnecting,
    connectGoogleWorkspace,
    disconnectGoogleWorkspace,
    clearWorkspaceAccessToken,
  } = useAuth();

  // Navigation & Desktop Command State
  const [currentTab, setCurrentTab] = useState<NavigationTab>(() => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('tab');
      if (param) return param as NavigationTab;
    }
    return 'command';
  });
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [syncVersion, setSyncVersion] = useState<number>(0);
  const [queuedSyncCount, setQueuedSyncCount] = useState<number>(() => syncClient.getOfflineQueueCount());
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Persistent System Data States
  const [userConfig, setUserConfig] = useState<UserConfig>(() => db.getUserConfig());
  const [conversations, setConversations] = useState<Conversation[]>(() => db.getConversations());
  const [activeConversationId, setActiveConversationId] = useState<string>(() => {
    const list = db.getConversations();
    return list[0]?.id || 'conv_alpha_01';
  });
  const [allMessages, setAllMessages] = useState<Record<string, ChatMessage[]>>(() => db.getAllMessages());
  const [tasks, setTasks] = useState<TaskItem[]>(() => db.getTasks());
  const [memories, setMemories] = useState<MemoryItem[]>(() => db.getMemories());
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>(() => db.getKnowledgeDocs());
  const [agents, setAgents] = useState<AIAgent[]>(() => db.getAgents());
  const [routines, setRoutines] = useState<AutomationRoutine[]>(() => db.getRoutines());
  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>(() => db.getSecurityEvents());
  const [notifications, setNotifications] = useState<SystemNotification[]>(() => db.getNotifications());
  const [serverNotifications, setServerNotifications] = useState<UserNotificationItem[]>([]);
  const [researchDossiers, setResearchDossiers] = useState<ResearchDossier[]>(() => db.getResearchDossiers());

  // Persistent Cloud Memory Vault State (when signed in)
  const [vaultMemories, setVaultMemories] = useState<VaultMemoryItem[]>([]);
  const [vaultSummaries, setVaultSummaries] = useState<ConversationSummaryItem[]>([]);
  const [vaultTasks, setVaultTasks] = useState<MemoryTaskItem[]>([]);
  const [vaultAuditLogs, setVaultAuditLogs] = useState<MemoryAuditLogItem[]>([]);
  const [memorySettings, setMemorySettings] = useState<MemorySettings | null>(null);
  const [vaultLoading, setVaultLoading] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [isSummarizing, setIsSummarizing] = useState(false);

  const { appearance, applyVoiceAppearanceDirective, setThemePreset } = useTheme();

  // Streaming & Intelligence Engine States
  const [orbState, setOrbState] = useState<AIOrbState>('idle');
  const [aiMood, setAiMood] = useState<AIExpressionMood>(() => db.getUserConfig().aiMood || 'confident');
  const [ttsAudioLevel, setTtsAudioLevel] = useState(0);
  const [ttsFrequencyData, setTtsFrequencyData] = useState<Uint8Array | null>(null);
  const [universalSearchQuery, setUniversalSearchQuery] = useState('');
  const [youtubeInspectUrl, setYoutubeInspectUrl] = useState('');
  const [computerBrowserUrl, setComputerBrowserUrl] = useState<string | undefined>(undefined);
  const [liveState, setLiveState] = useState<LiveAudioState>(() => liveAudioService.getState());
  const [browserVoice, setBrowserVoice] = useState<BrowserVoiceSnapshot>(() => browserVoiceInput.getSnapshot());
  const [voiceMuted, setVoiceMuted] = useState<boolean>(() => audioService.isMuted());
  const [voicePaused, setVoicePaused] = useState<boolean>(() => audioService.isPaused());
  const [autoListenAfterSpeech, setAutoListenAfterSpeech] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sheikh_ai_auto_listen') !== 'false';
    } catch {
      return true;
    }
  });
  const [voiceMode, setVoiceMode] = useState<VoiceInputMode>(() => {
    try {
      const saved = localStorage.getItem('sheikh_ai_voice_mode') as VoiceInputMode | null;
      if (saved === 'auto_listen' || saved === 'push_to_talk' || saved === 'wake_word' || saved === 'manual') {
        return saved;
      }
    } catch {}
    return 'auto_listen';
  });
  const [visionSnapshot, setVisionSnapshot] = useState<VisionSnapshot>(() => visionControlService.getSnapshot());
  const [visionSettings, setVisionSettings] = useState<VisionSettings>(() => visionControlService.getSettings());
  const [visionPanelOpen, setVisionPanelOpen] = useState(false);
  const [showStartupOverlay, setShowStartupOverlay] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DEVICE_SETUP_STORAGE_KEY) !== 'completed';
    } catch {
      return true;
    }
  });
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Blocked silently by browser sandbox policy
    }
  };
  const [activeLanguage, setActiveLanguage] = useState<'auto' | VoiceLanguageCode>(() => {
    try {
      const saved = localStorage.getItem('sheikh_ai_lang_mode');
      if (saved === 'auto' || saved === 'en' || saved === 'hi' || saved === 'ur' || saved === 'ks') {
        return saved;
      }
    } catch {}
    return 'auto';
  });
  const activeLanguageRef = useRef<'auto' | VoiceLanguageCode>(activeLanguage);
  useEffect(() => {
    activeLanguageRef.current = activeLanguage;
  }, [activeLanguage]);

  const [corePerformanceMode, setCorePerformanceMode] = useState<'high' | 'balanced' | 'eco'>(() => {
    const saved = db.getUserConfig().corePerformanceMode;
    if (saved === 'high' || saved === 'balanced' || saved === 'eco') return saved;
    return 'high';
  });
  const [showWrittenTranscript, setShowWrittenTranscript] = useState<boolean>(() => {
    return Boolean(db.getUserConfig().showWrittenTranscript);
  });
  const [companionVoiceAlerts, setCompanionVoiceAlerts] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sheikh_ai_companion_voice_alerts') !== 'false';
    } catch {
      return true;
    }
  });
  const companionVoiceAlertsRef = useRef<boolean>(companionVoiceAlerts);
  useEffect(() => {
    companionVoiceAlertsRef.current = companionVoiceAlerts;
  }, [companionVoiceAlerts]);
  const [pairedPhoneCount, setPairedPhoneCount] = useState<number>(0);
  const [ecosystemOverview, setEcosystemOverview] = useState<UniversalConnectivityOverview | null>(null);
  const [wsRelayConnected, setWsRelayConnected] = useState<boolean>(false);
  const [cinemaMode, setCinemaMode] = useState<boolean>(false);
  const [coreBrightness, setCoreBrightness] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('sheikh_ai_core_brightness'));
      if (Number.isFinite(saved) && saved >= 0.5 && saved <= 2.0) return saved;
    } catch {}
    return 1.0;
  });

  const updateCoreBrightness = (nextVal: number) => {
    const clamped = Math.max(0.5, Math.min(2.0, Number(nextVal.toFixed(2))));
    setCoreBrightness(clamped);
    try {
      localStorage.setItem('sheikh_ai_core_brightness', String(clamped));
    } catch {}
    return clamped;
  };

  const [lastLatencyMetrics, setLastLatencyMetrics] = useState<StreamCommandMetrics | null>(null);
  const [commandHealth, setCommandHealth] = useState<CommandHealthReport | null>(null);
  const [speechDiagnostic, setSpeechDiagnostic] = useState<SpeechDiagnostic | null>(() => audioService.getDiagnostic());
  const [availableBrowserVoices, setAvailableBrowserVoices] = useState<SpeechSynthesisVoice[]>(() =>
    audioService.getVoices()
  );
  const [wakeState, setWakeState] = useState<WakeWordState>(() => wakeWordService.getState());
  const transientOrbTimerRef = useRef<number | null>(null);
  const autoListenTimerRef = useRef<number | null>(null);
  const autoListenRef = useRef<boolean>(autoListenAfterSpeech);
  const voiceModeRef = useRef<VoiceInputMode>(voiceMode);
  const lastCommandSourceRef = useRef<'voice' | 'text'>('text');
  const speechInterruptedManuallyRef = useRef<boolean>(false);
  const commandAbortRef = useRef<AbortController | null>(null);
  const lastSubmittedRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const currentTabRef = useRef<NavigationTab>(currentTab);
  const pendingConfirmationRef = useRef<UniversalRoutePlan | null>(null);
  useEffect(() => {
    autoListenRef.current = autoListenAfterSpeech;
  }, [autoListenAfterSpeech]);
  useEffect(() => {
    voiceModeRef.current = voiceMode;
  }, [voiceMode]);
  useEffect(() => {
    currentTabRef.current = currentTab;
  }, [currentTab]);
  const [streamPhase, setStreamPhase] = useState<ConversationStreamPhase>('idle');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatusReport | null>(null);
  const [systemStatusLoading, setSystemStatusLoading] = useState<boolean>(true);
  const [systemStatusError, setSystemStatusError] = useState<boolean>(false);

  // Master Control & 3D Evolution State
  const [masterControlState, setMasterControlState] = useState<MasterControlState>(() =>
    getCachedMasterControlState() || getDefaultMasterControlState()
  );
  const [masterControlVersions, setMasterControlVersions] = useState<MasterControlVersionEntry[]>([]);
  const [customAgents, setCustomAgents] = useState<CustomAgentRecord[]>(() => getCachedCustomAgents());
  const [pendingChatProposal, setPendingChatProposal] = useState<MasterControlProposal | null>(null);
  const [authorityStatus, setAuthorityStatus] = useState<AuthorityStatusPayload | null>(null);
  const authorityStatusRef = useRef<AuthorityStatusPayload | null>(null);
  useEffect(() => {
    authorityStatusRef.current = authorityStatus;
  }, [authorityStatus]);
  const [masterControlSubTab, setMasterControlSubTab] = useState<
    | 'owner_authority'
    | 'updates'
    | 'personalization'
    | 'visual'
    | 'voice'
    | 'intelligence'
    | 'authority'
    | 'history'
  >('owner_authority');
  const prevPairedPhoneCountRef = useRef<number | null>(null);

  // Universal AI Command Mode State (Intent Routing, Context Memory, Dynamic Workspace Auto-Launcher)
  const [isUniversalProcessing, setIsUniversalProcessing] = useState(false);
  const [isRespondingStream, setIsRespondingStream] = useState(false);
  const [voiceCommandStage, setVoiceCommandStage] = useState<'idle' | 'processing'>('idle');
  const activeCommandIdRef = useRef<string | null>(null);
  const lastProcessedCommandIdRef = useRef<string | null>(null);
  const [voicePipelineError, setVoicePipelineError] = useState<string | null>(null);
  const [isWorkspaceExpanded, setIsWorkspaceExpanded] = useState(false);
  const [assistantAnnouncement, setAssistantAnnouncement] = useState<string | null>(null);
  const [directAnswer, setDirectAnswer] = useState<string | null>(null);
  const [followUpSuggestions, setFollowUpSuggestions] = useState<string[]>([]);
  const [activeAgentSteps, setActiveAgentSteps] = useState<UniversalAgentStep[]>([]);
  const [pendingConfirmation, setPendingConfirmation] = useState<UniversalRoutePlan | null>(null);
  const [workspaceLaunch, setWorkspaceLaunch] = useState<UniversalWorkspaceLaunch | null>(null);
  const [completionPulseKey, setCompletionPulseKey] = useState<number>(0);
  const [universalCommandHistory, setUniversalCommandHistory] = useState<
    Array<{ id: string; command: string; workspaceLabel: string | null; timestamp: string }>
  >([]);
  const [taskContext, setTaskContext] = useState<UniversalTaskContext>({
    activeTopic: null,
    activeWorkspace: null,
    activeSubMode: null,
    lastSummary: null,
    lastArtifactTitle: null,
    lastArtifactKind: null,
    turns: [],
  });
  const taskContextRef = useRef<UniversalTaskContext>(taskContext);
  useEffect(() => {
    taskContextRef.current = taskContext;
  }, [taskContext]);

  // Living Earth Intelligence Core State (contextual right panel & 3D Earth focus/layers)
  const [earthPanelOpen, setEarthPanelOpen] = useState(false);
  const [earthActiveTab, setEarthActiveTab] = useState<LivingEarthTab>('location');
  const [earthFocus, setEarthFocus] = useState<EarthFocusTarget | null>(null);
  const [earthLoading, setEarthLoading] = useState(false);
  const [earthError, setEarthError] = useState<string | null>(null);
  const [earthLocationIntel, setEarthLocationIntel] = useState<EarthLocationIntel | null>(null);
  const [earthConditions, setEarthConditions] = useState<EarthConditionsBundle | null>(null);
  const [earthSatelliteData, setEarthSatelliteData] = useState<SatelliteExplorerBundle | null>(null);
  const [earthNews, setEarthNews] = useState<GlobalNewsBundle | null>(null);
  const [earthAnalytics, setEarthAnalytics] = useState<GlobalAnalyticsBundle | null>(null);
  const [selectedAnalyticsCountries, setSelectedAnalyticsCountries] = useState<string[]>(['IND', 'JPN', 'USA', 'ARE']);
  const [newsRegionFilter, setNewsRegionFilter] = useState<string>('All');
  const earthReqIdRef = useRef(0);

  const earthMarkers = useMemo<EarthBeaconMarker[]>(() => {
    if (!earthPanelOpen) return [];
    if (earthActiveTab === 'earthquakes') {
      const quakes: EarthBeaconMarker[] = (earthConditions?.earthquakes || []).slice(0, 18).map((q) => ({
        id: `eq_${q.id}`,
        lat: q.lat,
        lon: q.lon,
        label: `M${q.magnitude.toFixed(1)} ${q.place}`,
        kind: 'earthquake',
        magnitude: q.magnitude,
        url: q.url,
      }));
      const disasters: EarthBeaconMarker[] = (earthConditions?.disasters || []).slice(0, 14).map((d) => ({
        id: `dis_${d.id}`,
        lat: d.lat,
        lon: d.lon,
        label: `${d.category}: ${d.title}`,
        kind: 'disaster',
        url: d.url,
      }));
      return [...quakes, ...disasters];
    }
    if (earthActiveTab === 'weather') {
      const hubs: EarthBeaconMarker[] = (earthConditions?.globalWeatherHubs || []).map((w) => ({
        id: `wx_${w.name}`,
        lat: w.lat,
        lon: w.lon,
        label: `${w.name} (${w.temperatureC !== null ? `${Math.round(w.temperatureC)}°C` : w.conditionLabel})`,
        kind: 'weather',
      }));
      const alerts: EarthBeaconMarker[] = (earthConditions?.severeAlerts || [])
        .filter((a) => typeof a.lat === 'number' && typeof a.lon === 'number')
        .slice(0, 10)
        .map((a) => ({
          id: `alt_${a.id}`,
          lat: a.lat as number,
          lon: a.lon as number,
          label: `${a.area}: ${a.title}`,
          kind: 'disaster',
          severity: a.severity,
        }));
      return [...hubs, ...alerts];
    }
    if (earthActiveTab === 'news') {
      return (earthNews?.articles || []).slice(0, 22).map((n) => ({
        id: `news_${n.id}`,
        lat: n.lat,
        lon: n.lon,
        label: `${n.country || n.region}: ${n.title}`,
        kind: 'news',
        url: n.url,
      }));
    }
    if (earthActiveTab === 'analytics') {
      return (earthAnalytics?.countries || []).map((c) => ({
        id: `cty_${c.iso3}`,
        lat: c.lat,
        lon: c.lon,
        label: `${c.name} (${c.capital})`,
        kind: 'city',
      }));
    }
    if (earthActiveTab === 'location' && earthLocationIntel?.nearbyEarthquakes?.length) {
      return earthLocationIntel.nearbyEarthquakes.slice(0, 6).map((q) => ({
        id: `loc_eq_${q.id}`,
        lat: q.lat,
        lon: q.lon,
        label: `M${q.magnitude.toFixed(1)} ${q.place}`,
        kind: 'earthquake',
        magnitude: q.magnitude,
      }));
    }
    return [];
  }, [earthPanelOpen, earthActiveTab, earthConditions, earthNews, earthAnalytics, earthLocationIntel]);

  const earthSatellites = useMemo<EarthSatellitePin[]>(() => {
    if (!earthPanelOpen || earthActiveTab !== 'satellites' || !earthSatelliteData) return [];
    return earthSatelliteData.satellites.map((s) => ({
      noradId: s.noradId,
      name: s.name,
      lat: s.lat,
      lon: s.lon,
      altitudeKm: s.altitudeKm,
      isRealTelemetry: s.isRealTelemetry,
      groundTrack: s.groundTrack,
    }));
  }, [earthPanelOpen, earthActiveTab, earthSatelliteData]);

  const parseAnalyticsCountriesFromText = (text?: string): string[] | null => {
    if (!text) return null;
    const lower = text.toLowerCase();
    const map: Array<[RegExp, string]> = [
      [/\bindia\b/, 'IND'],
      [/\bjapan\b/, 'JPN'],
      [/\b(usa|u\.s\.a\.?|united\s+states|america)\b/, 'USA'],
      [/\bchina\b/, 'CHN'],
      [/\b(uk|united\s+kingdom|britain|england)\b/, 'GBR'],
      [/\bgermany\b/, 'DEU'],
      [/\bfrance\b/, 'FRA'],
      [/\b(uae|emirates|dubai)\b/, 'ARE'],
      [/\bsaudi\b/, 'SAU'],
      [/\bbrazil\b/, 'BRA'],
      [/\bcanada\b/, 'CAN'],
      [/\baustralia\b/, 'AUS'],
      [/\bsingapore\b/, 'SGP'],
      [/\bpakistan\b/, 'PAK'],
      [/\b(south\s+korea|korea)\b/, 'KOR'],
    ];
    const matched: string[] = [];
    for (const [rx, code] of map) {
      if (rx.test(lower) && !matched.includes(code)) matched.push(code);
    }
    return matched.length >= 2 ? matched : null;
  };

  const applyLocationIntelFocus = (intel: EarthLocationIntel) => {
    setEarthLocationIntel(intel);
    setEarthFocus({
      lat: intel.lat,
      lon: intel.lon,
      label: intel.name,
      zoomDistance: intel.zoomDistance,
      boundaryRings: intel.boundaryRings,
      localTimeStr: intel.localTime ? `${intel.localTime.formatted} (${intel.localTime.utcOffsetLabel})` : undefined,
      weatherStr: intel.weather ? `${Math.round(intel.weather.temperatureC)}°C · ${intel.weather.conditionLabel}` : undefined,
    });
  };

  const handleExploreEarthLocation = async (query: string, shouldSpeak = false): Promise<EarthLocationIntel | null> => {
    const clean = query.trim();
    if (!clean) return null;
    const reqId = ++earthReqIdRef.current;
    setCurrentTab('command');
    setCinemaMode(false);
    setIsWorkspaceExpanded(false);
    setEarthActiveTab('location');
    setEarthPanelOpen(true);
    setEarthLoading(true);
    setEarthError(null);
    setAssistantAnnouncement(`Locating ${clean} on the Living Earth core...`);
    try {
      const intel = await livingEarthApi.exploreLocation(clean);
      if (reqId !== earthReqIdRef.current) return null;
      applyLocationIntelFocus(intel);
      setDirectAnswer(intel.summaryText);
      setAssistantAnnouncement(`${intel.name} · ${intel.lat.toFixed(2)}°, ${intel.lon.toFixed(2)}°`);
      audioService.playActivate();
      if (shouldSpeak) {
        speakAssistantResponse(intel.summaryText);
      }
      return intel;
    } catch (err: any) {
      if (reqId !== earthReqIdRef.current) return null;
      const errMsg = err?.message || `Unable to locate "${clean}" on Earth telemetry right now.`;
      setEarthError(errMsg);
      setDirectAnswer(errMsg);
      setAssistantAnnouncement(errMsg);
      if (shouldSpeak) {
        speakAssistantResponse(errMsg);
      }
      return null;
    } finally {
      if (reqId === earthReqIdRef.current) setEarthLoading(false);
    }
  };

  const handleFlyEarthToCoords = async (lat: number, lon: number, label: string, zoomDist = 3.7) => {
    const reqId = ++earthReqIdRef.current;
    setCurrentTab('command');
    setCinemaMode(false);
    setEarthPanelOpen(true);
    setEarthFocus({ lat, lon, label, zoomDistance: zoomDist });
    audioService.playClick();
    // If on Location tab or clicking globe directly, also hydrate full location telemetry
    try {
      setEarthLoading(true);
      setEarthError(null);
      const intel = await livingEarthApi.exploreCoordinates(lat, lon);
      if (reqId !== earthReqIdRef.current) return;
      applyLocationIntelFocus(intel);
      setAssistantAnnouncement(`${intel.name} · ${intel.lat.toFixed(2)}°, ${intel.lon.toFixed(2)}°`);
    } catch (err: any) {
      if (reqId !== earthReqIdRef.current) return;
      setEarthError(err?.message || 'Unable to inspect coordinates.');
    } finally {
      if (reqId === earthReqIdRef.current) setEarthLoading(false);
    }
  };

  const loadEarthLayer = async (
    tab: LivingEarthTab,
    opts?: { force?: boolean; countries?: string[]; region?: string }
  ): Promise<{
    conditions?: EarthConditionsBundle | null;
    satellites?: SatelliteExplorerBundle | null;
    news?: GlobalNewsBundle | null;
    analytics?: GlobalAnalyticsBundle | null;
  }> => {
    const reqId = ++earthReqIdRef.current;
    setEarthError(null);
    if (tab === 'location') {
      return {};
    }
    setEarthLoading(true);
    try {
      if (tab === 'weather' || tab === 'earthquakes' || tab === 'timespace') {
        if (!earthConditions || opts?.force || (earthLocationIntel && earthConditions.focusedWeather?.locationName !== earthLocationIntel.name)) {
          const cond = await livingEarthApi.getConditions(
            earthLocationIntel
              ? { lat: earthLocationIntel.lat, lon: earthLocationIntel.lon, location: earthLocationIntel.name }
              : undefined
          );
          if (reqId === earthReqIdRef.current) setEarthConditions(cond);
          return { conditions: cond };
        }
        return { conditions: earthConditions };
      }
      if (tab === 'satellites') {
        if (!earthSatelliteData || opts?.force) {
          const sats = await livingEarthApi.getSatellites();
          if (reqId === earthReqIdRef.current) setEarthSatelliteData(sats);
          return { satellites: sats };
        }
        return { satellites: earthSatelliteData };
      }
      if (tab === 'news') {
        const reg = opts?.region ?? newsRegionFilter;
        if (!earthNews || opts?.force || (opts?.region && opts.region !== earthNews.regionFilter)) {
          const newsRes = await livingEarthApi.getNews({ region: reg });
          if (reqId === earthReqIdRef.current) setEarthNews(newsRes);
          return { news: newsRes };
        }
        return { news: earthNews };
      }
      if (tab === 'analytics') {
        const list = opts?.countries ?? selectedAnalyticsCountries;
        if (!earthAnalytics || opts?.force || opts?.countries) {
          const ana = await livingEarthApi.getAnalytics(list);
          if (reqId === earthReqIdRef.current) setEarthAnalytics(ana);
          return { analytics: ana };
        }
        return { analytics: earthAnalytics };
      }
      return {};
    } catch (err: any) {
      if (reqId === earthReqIdRef.current) {
        setEarthError(err?.message || 'Unable to reach live Earth telemetry.');
      }
      return {};
    } finally {
      if (reqId === earthReqIdRef.current) setEarthLoading(false);
    }
  };

  const handleOpenEarthLayer = (tab: LivingEarthTab) => {
    setCurrentTab('command');
    setCinemaMode(false);
    setEarthPanelOpen(true);
    setEarthActiveTab(tab);
    if (tab === 'earthquakes' || tab === 'satellites' || tab === 'news' || tab === 'analytics' || tab === 'timespace') {
      setEarthFocus(null);
    }
    loadEarthLayer(tab);
  };

  const handleReturnEarthGlobalView = () => {
    setEarthFocus(null);
    setAssistantAnnouncement('Returned to full global Earth view.');
    audioService.playClick();
  };

  const handleToggleEarthAnalyticsCountry = (iso3: string) => {
    setSelectedAnalyticsCountries((prev) => {
      const exists = prev.includes(iso3);
      if (exists && prev.length <= 1) return prev;
      const next = exists ? prev.filter((c) => c !== iso3) : [...prev, iso3].slice(0, 6);
      loadEarthLayer('analytics', { force: true, countries: next });
      return next;
    });
  };

  const handleChangeEarthNewsRegion = (region: string) => {
    setNewsRegionFilter(region);
    loadEarthLayer('news', { force: true, region });
  };

  const refreshMasterControl = async () => {
    try {
      const bundle = await masterControlApi.getState();
      if (bundle?.state) setMasterControlState(bundle.state);
      setMasterControlVersions(Array.isArray(bundle?.versions) ? bundle.versions : []);
      setCustomAgents(Array.isArray(bundle?.customAgents) ? bundle.customAgents : []);
      const freshCfg = db.getUserConfig();
      setUserConfig(freshCfg);
      if (freshCfg.aiMood) setAiMood(freshCfg.aiMood);
    } catch {
      // Keep cached fallback cleanly
    }
  };

  useEffect(() => {
    refreshMasterControl();
  }, [user?.uid]);

  useEffect(() => {
    const handleMcEvent = () => {
      setMasterControlState(getCachedMasterControlState() || getDefaultMasterControlState());
      const cachedAgents = getCachedCustomAgents();
      setCustomAgents(Array.isArray(cachedAgents) ? cachedAgents : []);
      const latestCfg = db.getUserConfig();
      setUserConfig(latestCfg);
      if (latestCfg.aiMood) setAiMood(latestCfg.aiMood);
    };
    window.addEventListener('sheikh-master-control-updated', handleMcEvent);
    return () => window.removeEventListener('sheikh-master-control-updated', handleMcEvent);
  }, []);

  const refreshAuthorityStatus = async () => {
    try {
      const next = await authorityApi.getStatus();
      setAuthorityStatus(next);
      return next;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    refreshAuthorityStatus();
    const onAuthorityEvent = (ev: Event) => {
      const custom = ev as CustomEvent<AuthorityStatusPayload>;
      if (custom?.detail) {
        setAuthorityStatus(custom.detail);
      } else {
        refreshAuthorityStatus();
      }
    };
    window.addEventListener('sheikh-authority-updated', onAuthorityEvent);
    return () => window.removeEventListener('sheikh-authority-updated', onAuthorityEvent);
  }, [user?.uid]);

  const refreshEcosystemOverview = async () => {
    try {
      const token = user ? await getIdToken().catch(() => null) : null;
      const ov = await deviceEcosystemApi.getOverview(token, workspaceTokenRef.current);
      setEcosystemOverview(ov);
      const activePhones = ov.devices.filter(
        (d) => d.kind === 'android' && d.state === 'CONNECTED'
      ).length;
      if (activePhones > 0) {
        setPairedPhoneCount(activePhones);
      }
      return ov;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    let active = true;
    let cleanupWs: (() => void) | null = null;
    refreshEcosystemOverview();

    const timer = window.setInterval(() => {
      if (active) refreshEcosystemOverview();
    }, 30000);

    if (user?.uid) {
      getIdToken()
        .then(async (token) => {
          if (!active || !token) return;
          cleanupWs = await deviceEcosystemApi.connectDashboardWebSocket(
            token,
            (ev) => {
              if (!active) return;
              if (
                ev?.type === 'device:paired' ||
                ev?.type === 'device:telemetry' ||
                ev?.type === 'device:disconnected' ||
                ev?.type === 'device:unpaired' ||
                ev?.type === 'device:emergency_disconnect' ||
                ev?.type === 'action:updated'
              ) {
                refreshEcosystemOverview();
              }
            },
            (connected) => {
              if (active) setWsRelayConnected(connected);
            }
          );
        })
        .catch(() => {});
    } else {
      setWsRelayConnected(false);
    }

    return () => {
      active = false;
      window.clearInterval(timer);
      cleanupWs?.();
    };
  }, [user?.uid, workspaceAccessToken]);

  // Forward unexpected frontend runtime errors to Self-Diagnostics telemetry buffer
  useEffect(() => {
    const onWindowError = (event: ErrorEvent) => {
      if (!event?.message) return;
      evolutionApi
        .reportFrontendError({
          message: String(event.message).slice(0, 400),
          source: event.filename ? `${event.filename}:${event.lineno || 0}` : 'window.error',
          stack: event.error?.stack ? String(event.error.stack).slice(0, 800) : undefined,
        })
        .catch(() => {});
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event?.reason;
      const msg = reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : 'Unhandled promise rejection';
      evolutionApi
        .reportFrontendError({
          message: String(msg).slice(0, 400),
          source: 'unhandledrejection',
          stack: reason instanceof Error && reason.stack ? String(reason.stack).slice(0, 800) : undefined,
        })
        .catch(() => {});
    };
    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  const abortControllerRef = useRef<AbortController | null>(null);
  const lastStreamOptionsRef = useRef<{ attachedDocs?: AttachedDocument[]; injectMemories?: boolean; useGoogleSearch?: boolean }>({
    injectMemories: true,
    useGoogleSearch: false,
  });

  // Refs for fresh state inside long-lived Live/Wake/Async callbacks
  const activeConvRef = useRef(activeConversationId);
  const userConfigRef = useRef(userConfig);
  const memoriesRef = useRef(memories);
  const memorySettingsRef = useRef(memorySettings);
  const workspaceTokenRef = useRef<string | null>(workspaceAccessToken);
  useEffect(() => { activeConvRef.current = activeConversationId; }, [activeConversationId]);
  useEffect(() => { userConfigRef.current = userConfig; }, [userConfig]);
  useEffect(() => { memoriesRef.current = memories; }, [memories]);
  useEffect(() => { memorySettingsRef.current = memorySettings; }, [memorySettings]);
  useEffect(() => { workspaceTokenRef.current = workspaceAccessToken; }, [workspaceAccessToken]);

  const messages = Array.isArray(allMessages?.[activeConversationId]) ? allMessages[activeConversationId] : [];
  const safeVaultMemories = Array.isArray(vaultMemories) ? vaultMemories : [];
  const pendingVaultMemories = safeVaultMemories.filter((m) => m?.consentStatus === 'pending');
  const approvedVaultMemories = safeVaultMemories.filter((m) => m?.consentStatus === 'approved');

  const isBrowserMicCapturing =
    (browserVoice.status === 'listening' || browserVoice.status === 'speech_detected') &&
    browserVoice.hasLiveMicTrack;

  const isListening =
    isBrowserMicCapturing ||
    liveState.status === 'listening' ||
    liveState.status === 'speaking' ||
    liveState.status === 'thinking' ||
    liveState.status === 'connecting' ||
    liveState.status === 'reconnecting' ||
    liveState.status === 'connected';

  const voicePipelineState: VoicePipelineState = (() => {
    if (
      orbState === 'error' ||
      orbState === 'disconnected' ||
      browserVoice.status === 'error' ||
      browserVoice.status === 'permission_denied' ||
      browserVoice.status === 'unsupported' ||
      speechDiagnostic?.status === 'error' ||
      Boolean(voicePipelineError)
    ) {
      return 'ERROR';
    }
    if (
      orbState === 'speaking' ||
      audioService.getSpeaking() ||
      liveState.status === 'speaking'
    ) {
      return 'SPEAKING';
    }
    if (
      voiceCommandStage === 'processing' ||
      isRespondingStream ||
      speechDiagnostic?.status === 'synthesizing' ||
      isUniversalProcessing ||
      orbState === 'thinking' ||
      orbState === 'executing' ||
      liveState.status === 'thinking'
    ) {
      return 'PROCESSING';
    }
    if (browserVoice.status === 'transcribing') {
      return 'TRANSCRIBING';
    }
    if (
      (browserVoice.status === 'speech_detected' || browserVoice.speechDetected) &&
      isBrowserMicCapturing
    ) {
      return 'SPEECH_DETECTED';
    }
    if (isListening) {
      return 'LISTENING';
    }
    return 'IDLE';
  })();

  useEffect(() => {
    voiceDiagnosticsStore.setStage(voicePipelineState, undefined, activeCommandIdRef.current);
  }, [voicePipelineState]);

  const activeOrbAudioLevel =
    isBrowserMicCapturing
      ? browserVoice.inputLevel
      : liveState.status === 'speaking'
      ? liveState.outputLevel
      : liveState.status === 'listening'
      ? liveState.inputLevel
      : ttsAudioLevel;

  const activeOrbFrequencyData =
    isBrowserMicCapturing
      ? browserVoice.frequencyData
      : liveState.status === 'speaking' || liveState.status === 'listening'
      ? liveState.frequencyData
      : ttsFrequencyData;

  const updateConversationMessages = (convId: string, msgs: ChatMessage[]) => {
    db.setMessages(convId, msgs);
    const updatedConvs = db.getConversations();
    setAllMessages(db.getAllMessages());
    setConversations(updatedConvs);
    if (user) {
      getIdToken()
        .then((token) =>
          syncClient.pushDelta(token, {
            conversations: updatedConvs as unknown as Array<Record<string, unknown>>,
            messagesByConv: {
              [convId]: msgs as unknown as Array<Record<string, unknown>>,
            },
          })
        )
        .then((res) => {
          setQueuedSyncCount(syncClient.getOfflineQueueCount());
          if (res?.snapshot) setSyncVersion(res.snapshot.syncVersion || 0);
        })
        .catch(() => {});
    }
  };

  const pushNotification = (title: string, message: string, type: SystemNotification['type']) => {
    const item: SystemNotification = {
      id: `notif_${Date.now()}`,
      title,
      message,
      type,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      read: false,
    };
    setNotifications((prev) => [item, ...prev.slice(0, 29)]);
  };

  const refreshVault = async () => {
    const token = await getIdToken();
    if (!token) {
      setVaultMemories([]);
      setVaultSummaries([]);
      setVaultTasks([]);
      setVaultAuditLogs([]);
      setMemorySettings(null);
      return;
    }
    setVaultLoading(true);
    setVaultError(null);
    try {
      const [settingsData, vaultData] = await Promise.all([
        memoryApi.getSettings(token),
        memoryApi.getVault(token),
      ]);
      setMemorySettings(settingsData || null);
      setVaultMemories(Array.isArray(vaultData?.memories) ? vaultData.memories : []);
      setVaultSummaries(Array.isArray(vaultData?.summaries) ? vaultData.summaries : []);
      setVaultTasks(Array.isArray(vaultData?.tasks) ? vaultData.tasks : []);
      setVaultAuditLogs(Array.isArray(vaultData?.auditLogs) ? vaultData.auditLogs : []);
    } catch (err: any) {
      setVaultError(err?.message || 'Unable to sync personal Memory Vault.');
    } finally {
      setVaultLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      refreshVault();
    } else {
      setVaultMemories([]);
      setVaultSummaries([]);
      setVaultTasks([]);
      setVaultAuditLogs([]);
      setMemorySettings(null);
      setVaultError(null);
    }
  }, [user?.uid]);

  // Live server telemetry probe for HeaderHUD & CommandCenter System Health
  const refreshSystemStatus = async () => {
    setSystemStatusLoading(true);
    setSystemStatusError(false);
    try {
      const token = user ? await getIdToken().catch(() => null) : null;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (workspaceAccessToken) headers['x-google-access-token'] = workspaceAccessToken;
      const res = await fetch('/api/system/status', { headers });
      if (!res.ok) throw new Error('System status probe failed');
      const data = (await res.json()) as SystemStatusReport;
      setSystemStatus(data);
      setSystemStatusError(false);
    } catch {
      setSystemStatusError(true);
    } finally {
      setSystemStatusLoading(false);
    }
  };

  useEffect(() => {
    refreshSystemStatus();
    const timer = setInterval(refreshSystemStatus, 30000);
    return () => clearInterval(timer);
  }, [user?.uid, workspaceAccessToken]);

  // Subscribe to persistent server proactive notifications & live SSE push stream
  useEffect(() => {
    if (!user) {
      setServerNotifications([]);
      return;
    }

    const controller = new AbortController();
    let mounted = true;

    (async () => {
      const token = await getIdToken();
      if (!token || !mounted) return;

      proactiveApi
        .listNotifications(token)
        .then((list) => {
          if (mounted) setServerNotifications(Array.isArray(list) ? list : []);
        })
        .catch(() => {});

      proactiveApi.streamNotifications(
        token,
        (incoming) => {
          if (!mounted) return;
          setServerNotifications((prev) => {
            if (prev.some((p) => p.id === incoming.id)) return prev;
            return [incoming, ...prev.slice(0, 49)];
          });
          const perms = authorityStatusRef.current?.permissions;
          const allowNotify = perms ? perms.notifications : true;
          const allowVoiceNotify = perms ? perms.voiceNotifications : true;
          const isCritical = incoming.severity === 'error';
          if (allowNotify || isCritical) {
            audioService.playClick();
            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
              try {
                new Notification(incoming.title, { body: incoming.message });
              } catch {
                // Ignore browser restriction
              }
            }
          }
          const wantsSpeak =
            allowVoiceNotify &&
            (Boolean(incoming.metadataJson?.speakAloud) || incoming.severity === 'error' || incoming.severity === 'warning');
          if (wantsSpeak && !authorityStatusRef.current?.isLocked) {
            const voiceText =
              typeof incoming.metadataJson?.voiceAnnouncement === 'string' && incoming.metadataJson.voiceAnnouncement.trim()
                ? incoming.metadataJson.voiceAnnouncement
                : `Sir, ${incoming.title}. ${incoming.message}`;
            speakAssistantResponseRef.current?.(voiceText);
          }
        },
        controller.signal
      );
    })();

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [user?.uid]);

  // Apply remote Cross-Device Sync snapshot into local state (non-destructive merge)
  const applyRemoteSyncSnapshot = (snapshot: SyncSnapshot | null) => {
    if (!snapshot) return;
    setSyncVersion(snapshot.syncVersion || 0);
    if (snapshot.preferences && Object.keys(snapshot.preferences).length > 0) {
      const merged = db.setUserConfig(snapshot.preferences as Partial<UserConfig>);
      setUserConfig(merged);
    }
    if (Array.isArray(snapshot.conversations) && snapshot.conversations.length > 0) {
      const localConvs = db.getConversations();
      const map = new Map<string, Conversation>();
      for (const c of localConvs) map.set(c.id, c);
      for (const rc of snapshot.conversations as unknown as Conversation[]) {
        if (rc?.id) {
          const cur = map.get(rc.id);
          if (!cur || new Date(rc.updatedAt || 0).getTime() > new Date(cur.updatedAt || 0).getTime()) {
            map.set(rc.id, rc);
          }
        }
      }
      localStorage.setItem('sheikh_ai_conversations', JSON.stringify(Array.from(map.values())));
      setConversations(db.getConversations());
    }
    if (snapshot.messagesByConv && typeof snapshot.messagesByConv === 'object') {
      for (const [convId, remoteMsgs] of Object.entries(snapshot.messagesByConv)) {
        if (!Array.isArray(remoteMsgs) || remoteMsgs.length === 0) continue;
        const localMsgs = db.getMessages(convId);
        const msgMap = new Map<string, ChatMessage>();
        for (const lm of localMsgs) msgMap.set(lm.id, lm);
        for (const rm of remoteMsgs as unknown as ChatMessage[]) {
          if (rm?.id && !msgMap.has(rm.id)) msgMap.set(rm.id, rm);
        }
        const combined = Array.from(msgMap.values()).sort(
          (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        );
        db.setMessages(convId, combined);
      }
      setAllMessages(db.getAllMessages());
    }
    if (Array.isArray(snapshot.tasks) && snapshot.tasks.length > 0) {
      const localTasks = db.getTasks();
      const tMap = new Map<string, TaskItem>();
      for (const lt of localTasks) tMap.set(lt.id, lt);
      for (const rt of snapshot.tasks as unknown as TaskItem[]) {
        if (rt?.id) tMap.set(rt.id, rt);
      }
      localStorage.setItem('sheikh_ai_tasks', JSON.stringify(Array.from(tMap.values())));
      setTasks(db.getTasks());
    }
  };

  // Helper to push local delta or queue offline
  const pushCrossDeviceDelta = async (delta: Parameters<typeof syncClient.pushDelta>[1]) => {
    const token = user ? await getIdToken() : null;
    const result = await syncClient.pushDelta(token, delta);
    setQueuedSyncCount(syncClient.getOfflineQueueCount());
    if (result.snapshot) {
      setSyncVersion(result.snapshot.syncVersion || 0);
    }
  };

  // Cross-Device Synchronization (Device registration + pull + SSE updates + offline reconnect flush)
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    let active = true;

    const runSyncBootstrap = async () => {
      const token = await getIdToken();
      if (!token || !active) return;
      setIsSyncingNow(true);
      try {
        await syncClient.registerDevice(token).catch(() => null);
        const flushed = await syncClient.flushOfflineQueue(token).catch(() => null);
        setQueuedSyncCount(syncClient.getOfflineQueueCount());
        if (flushed) {
          applyRemoteSyncSnapshot(flushed);
        } else {
          const snap = await syncClient.pullSnapshot(token).catch(() => null);
          if (active && snap) applyRemoteSyncSnapshot(snap);
        }
        if (active) {
          syncClient.subscribeToSyncStream(
            token,
            async () => {
              const latestToken = await getIdToken();
              if (!latestToken || !active) return;
              const snap = await syncClient.pullSnapshot(latestToken).catch(() => null);
              if (active && snap) applyRemoteSyncSnapshot(snap);
            },
            controller.signal
          );
        }
      } finally {
        if (active) setIsSyncingNow(false);
      }
    };

    runSyncBootstrap();

    const onReconnect = () => {
      runSyncBootstrap();
    };
    window.addEventListener('online', onReconnect);

    return () => {
      active = false;
      controller.abort();
      window.removeEventListener('online', onReconnect);
    };
  }, [user?.uid]);

  // Global Desktop Keyboard Shortcuts (Cmd/Ctrl+K, Cmd/Ctrl+Shift+V, Alt+1..9)
  useEffect(() => {
    const altTabMap: Record<string, NavigationTab> = {
      '1': 'command',
      '2': 'chat',
      '3': 'voice',
      '4': 'multimodal',
      '5': 'documents',
      '6': 'coding',
      '7': 'data',
      '8': 'agents',
      '9': 'status',
    };

    const handleGlobalKeys = (e: KeyboardEvent) => {
      const isMod = e.metaKey || e.ctrlKey;
      if (isMod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }
      if (isMod && e.shiftKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        handleToggleVoice();
        return;
      }
      if (e.altKey && altTabMap[e.key]) {
        e.preventDefault();
        setCurrentTab(altTabMap[e.key]);
      }
    };

    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, [liveState.status]);

  const handleStartLiveVoice = async (overrideConfig?: Partial<UserConfig>) => {
    const cfg = { ...userConfigRef.current, ...overrideConfig };
    const convId = activeConvRef.current;
    const historyMsgs = db.getMessages(convId).slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));
    const token = await getIdToken();

    wakeWordService.setLiveSessionActive(true);
    audioService.stopSpeaking();
    audioService.playActivate();

    await liveAudioService.startSession({
      voiceName: cfg.liveVoiceName || 'Charon',
      language: cfg.voiceLanguage || 'en',
      userName: cfg.name || 'Sheikh',
      tone: cfg.tone || 'jarvis',
      memories: memoriesRef.current,
      history: historyMsgs,
      playbackRate: cfg.voiceRate ?? 1.0,
      outputVolume: cfg.voiceOutputVolume ?? 0.9,
      authToken: token,
    });
  };

  const handleEndLiveVoice = async () => {
    await liveAudioService.endSession();
    wakeWordService.setLiveSessionActive(false);
    setOrbState('idle');
  };

  // Subscribe to Gemini Live Audio state & map to real AIOrbState
  useEffect(() => {
    const unsubLive = liveAudioService.subscribe((next) => {
      setLiveState(next);

      const isActive = next.status !== 'disconnected' && next.status !== 'error';
      wakeWordService.setLiveSessionActive(isActive);

      if (next.status === 'listening') {
        setOrbState('listening');
      } else if (next.status === 'speaking') {
        setOrbState('speaking');
      } else if (next.status === 'thinking' || next.status === 'connecting' || next.status === 'reconnecting') {
        setOrbState('thinking');
      } else if (next.status === 'error') {
        setOrbState('disconnected');
      } else if (next.status === 'disconnected' || next.status === 'paused' || next.status === 'connected') {
        setOrbState((prev) =>
          prev === 'listening' || prev === 'speaking' || prev === 'thinking' || prev === 'disconnected'
            ? 'idle'
            : prev
        );
      }
    });

    // Sync completed Live Voice turns directly into active Chat History
    const unsubTurns = liveAudioService.onTurnCompleted((userText, assistantText) => {
      const convId = activeConvRef.current;
      const current = db.getMessages(convId);
      const additions: ChatMessage[] = [];
      const lastStored = current[current.length - 1];

      if (userText && (!lastStored || lastStored.text !== userText || lastStored.role !== 'user')) {
        additions.push({
          id: `msg_v_u_${Date.now()}`,
          conversationId: convId,
          role: 'user',
          text: userText,
          timestamp: new Date().toISOString(),
        });
      }

      if (assistantText) {
        additions.push({
          id: `msg_v_a_${Date.now() + 1}`,
          conversationId: convId,
          role: 'assistant',
          text: assistantText,
          timestamp: new Date().toISOString(),
          model: 'gemini-3.8-live',
          status: 'complete',
        });
      }

      if (additions.length > 0) {
        updateConversationMessages(convId, [...current, ...additions]);
      }

      // Connect spoken operational & visual media commands directly to Universal Command Mode
      const spokenCmd = (userText || '').trim();
      const isOperationalVoiceCommand =
        spokenCmd.length >= 6 &&
        /\b(show\s+me|let\s+me\s+see|looks?\s+like|images?|pictures?|photos?|wallpapers?|open\s+the\s+.*\s+(image|photo|picture)|download\s+(this|the)\s+(image|photo|picture)|show\s+me\s+more|play\s+.*\s+(music|sounds?|audio|videos?)|research|search|youtube|report|pdf|remind\s+me|schedule|calendar|email|build\s+(me\s+)?a|create\s+(a\s+|an\s+)?(video|image|logo|presentation|report|mission|project|website|app)|plan\s+my\s+(day|week)|world\s+situation|today'?s\s+news|business\s+performance|check\s+(my\s+)?security|find\s+my\s+files|map|directions|play\s+(a\s+)?game|switch\s+to|dark\s+mode|light\s+mode)\b/i.test(
          spokenCmd
        );

      if (isOperationalVoiceCommand) {
        universalCommandHandlerRef.current?.(spokenCmd, []);
      }
    });

    // Subscribe to real Browser Microphone + SpeechRecognition voice command capture
    const unsubBrowserVoice = browserVoiceInput.subscribe((snap) => {
      setBrowserVoice(snap);
      if (snap.status === 'listening' || snap.status === 'speech_detected') {
        setVoicePipelineError(null);
        setOrbState('listening');
      } else if (snap.status === 'transcribing') {
        setVoicePipelineError(null);
        setOrbState('thinking');
      } else if (snap.status === 'error' || snap.status === 'permission_denied' || snap.status === 'unsupported') {
        setVoicePipelineError(snap.errorMessage || 'Microphone error.');
        setOrbState('error');
      } else if (snap.status === 'idle') {
        setOrbState((prev) => (prev === 'listening' ? 'idle' : prev));
      }
    });

    const unsubBrowserTranscript = browserVoiceInput.onFinalTranscript((spokenText, commandId) => {
      const clean = spokenText.trim();
      if (!clean) return;
      if (commandId && lastProcessedCommandIdRef.current === commandId) return;
      if (commandId) {
        lastProcessedCommandIdRef.current = commandId;
        activeCommandIdRef.current = commandId;
        voiceDiagnosticsStore.setActiveCommandId(commandId);
      }
      lastCommandSourceRef.current = 'voice';
      speechInterruptedManuallyRef.current = false;
      setVoiceCommandStage('processing');
      universalCommandHandlerRef.current?.(clean, [], 'voice', commandId);
    });

    // Barge-in interrupt: when user begins speaking while SHEIKH AI is speaking, cut speech cleanly and listen
    const unsubBargeIn = browserVoiceInput.onBargeIn(() => {
      if (audioService.getSpeaking() || audioService.isPaused()) {
        speechInterruptedManuallyRef.current = false;
        audioService.stopSpeaking();
      }
      startListeningWithModeRef.current?.();
    });

    // Real local webcam Hand Gesture & Experimental Gaze subscriptions (zero recording)
    const unsubVision = visionControlService.subscribe((snap) => {
      setVisionSnapshot(snap);
    });

    const WORKSPACE_CYCLE: NavigationTab[] = [
      'command',
      'media_hub',
      'research',
      'creative_lab',
      'agents',
      'documents',
      'security',
    ];

    const handleSafeTargetTrigger = (targetId: string) => {
      if (!targetId) return;
      if (targetId === 'nav_media_hub') {
        setCurrentTab('media_hub');
        setAssistantAnnouncement('Opened Media Hub.');
      } else if (targetId === 'open_controls') {
        setVisionPanelOpen(true);
      } else if (targetId === 'toggle_activity') {
        setAssistantAnnouncement('Toggled activity feed.');
      } else if (targetId.startsWith('prompt:')) {
        const promptText = targetId.slice('prompt:'.length).trim();
        if (promptText) {
          universalCommandHandlerRef.current?.(promptText, [], 'text');
        }
      }
    };

    const unsubVisionGesture = visionControlService.onGestureTrigger((_gesture, action: GestureActionId) => {
      if (action === 'none') return;
      audioService.unlock();
      switch (action) {
        case 'pause_resume': {
          if (audioService.getSpeaking()) {
            speechInterruptedManuallyRef.current = true;
            audioService.pauseSpeaking();
            setAssistantAnnouncement('Paused voice output (hand gesture).');
          } else if (audioService.isPaused()) {
            audioService.resumeSpeaking();
            setAssistantAnnouncement('Resumed voice output (hand gesture).');
          } else if (
            browserVoiceInput.getSnapshot().status === 'listening' ||
            browserVoiceInput.getSnapshot().status === 'speech_detected'
          ) {
            speechInterruptedManuallyRef.current = true;
            browserVoiceInput.stop(false);
            setAssistantAnnouncement('Paused listening (hand gesture).');
          } else {
            startListeningWithModeRef.current?.();
            setAssistantAnnouncement('Listening activated (hand gesture).');
          }
          break;
        }
        case 'stop_interaction': {
          speechInterruptedManuallyRef.current = true;
          commandAbortRef.current?.abort();
          audioService.stopSpeaking();
          browserVoiceInput.stop(false);
          setOrbState('idle');
          setAssistantAnnouncement('Stopped active interaction (hand gesture).');
          break;
        }
        case 'prev_workspace': {
          const idx = WORKSPACE_CYCLE.indexOf(currentTabRef.current);
          const prevTab = WORKSPACE_CYCLE[(idx <= 0 ? WORKSPACE_CYCLE.length - 1 : idx - 1)];
          setCurrentTab(prevTab);
          audioService.playClick();
          break;
        }
        case 'next_workspace': {
          const idx = WORKSPACE_CYCLE.indexOf(currentTabRef.current);
          const nextTab = WORKSPACE_CYCLE[(idx < 0 ? 1 : (idx + 1) % WORKSPACE_CYCLE.length)];
          setCurrentTab(nextTab);
          audioService.playClick();
          break;
        }
        case 'confirm_action': {
          // Safety gate: ONLY confirms an already displayed, explicit proposal card
          const pending = pendingConfirmationRef.current;
          if (pending) {
            handleConfirmUniversalActionRef.current?.(pending);
            audioService.playSuccess();
          } else {
            setAssistantAnnouncement('No pending confirmation to approve.');
          }
          break;
        }
        case 'select_focused': {
          const focused = visionControlService.getSnapshot().gazeTargetId;
          if (focused) {
            handleSafeTargetTrigger(focused);
            audioService.playClick();
          }
          break;
        }
        case 'cycle_panel': {
          setVisionPanelOpen((v) => !v);
          audioService.playClick();
          break;
        }
        case 'toggle_gesture_mode': {
          const cur = visionControlService.getSettings();
          const next = !cur.gesturesEnabled;
          visionControlService.updateSettings({ gesturesEnabled: next });
          setVisionSettings(visionControlService.getSettings());
          setAssistantAnnouncement(next ? 'Hand gestures enabled.' : 'Hand gestures paused.');
          break;
        }
        case 'activate_focus_mode': {
          setCurrentTab('command');
          setCinemaMode((prev) => {
            const next = !prev;
            setAssistantAnnouncement(
              next
                ? 'Focus Mode active — showing pure AI Core.'
                : 'Focus Mode deactivated — Spaceship Bridge controls restored.'
            );
            return next;
          });
          audioService.playClick();
          break;
        }
        case 'open_command_center': {
          setCurrentTab('command');
          setIsWorkspaceExpanded(false);
          setCinemaMode(false);
          setAssistantAnnouncement('Returned to Spaceship Bridge Command Center.');
          audioService.playClick();
          break;
        }
      }
    });

    const unsubGazeDwell = visionControlService.onGazeDwellSelect((targetId) => {
      // Experimental gaze only triggers safe, non-destructive navigation/prompt targets
      handleSafeTargetTrigger(targetId);
    });

    // Independent Command Router & Gemini health diagnostic check on startup
    universalCommandApi
      .checkCommandHealth(false)
      .then((report) => setCommandHealth(report))
      .catch(() => {
        setCommandHealth({
          checkedAt: new Date().toISOString(),
          commandRouter: {
            connected: false,
            endpoint: '/api/command/route',
            resolvedHost: 'unreachable',
            csrfPolicy: 'unknown',
          },
          gemini: {
            configured: false,
            reachable: false,
            latencyMs: null,
            model: 'gemini-3.1-flash-lite',
            error: 'Unable to reach backend diagnostics endpoint.',
          },
          voiceTts: {
            geminiTtsConfigured: false,
            endpoint: '/api/voice/tts',
            browserFallbackSupported: typeof window !== 'undefined' && 'speechSynthesis' in window,
          },
        });
      });

    // Real network disconnect / reconnect state synchronization
    const onOffline = () => setOrbState('disconnected');
    const onOnline = () => setOrbState((prev) => (prev === 'disconnected' ? 'idle' : prev));
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);

    // Subscribe to optional foreground wake word
    const unsubWake = wakeWordService.subscribe((nextWake) => {
      setWakeState(nextWake);
    });

    const unsubWakeTrigger = wakeWordService.onWakeDetected(() => {
      setCurrentTab('voice');
      handleStartLiveVoice();
    });

    // Restore wake-word preference if explicitly enabled by user
    if (userConfigRef.current.wakeWordEnabled) {
      wakeWordService.setEnabled(true, userConfigRef.current.wakeWordPhrase || 'Hey Sheikh');
    }

    // Sync initial persisted output volume and playback rate to AudioManager
    audioService.setOutputVolume(userConfigRef.current.voiceOutputVolume ?? 0.9);
    audioService.setPlaybackRate(userConfigRef.current.voiceRate ?? 1.0);

    // Expressive Gemini TTS & Web Speech audio telemetry listener (NEVER displays SPEAKING unless audio is genuinely playing)
    const unsubAudio = audioService.onSpeakingChange((speaking) => {
      if (liveAudioService.getState().status === 'disconnected') {
        if (speaking) {
          if (transientOrbTimerRef.current !== null) {
            window.clearTimeout(transientOrbTimerRef.current);
            transientOrbTimerRef.current = null;
          }
          if (autoListenTimerRef.current !== null) {
            window.clearTimeout(autoListenTimerRef.current);
            autoListenTimerRef.current = null;
          }
          setOrbState('speaking');
          // Enable real acoustic barge-in detection while assistant is speaking in Auto-Listen mode
          if (
            autoListenRef.current &&
            voiceModeRef.current === 'auto_listen' &&
            browserVoiceInput.getSnapshot().permissionState === 'granted'
          ) {
            browserVoiceInput.startBargeInWatch().catch(() => {});
          }
        } else {
          browserVoiceInput.stopBargeInWatch();
          setOrbState((prev) => (prev === 'speaking' ? 'idle' : prev));
          // Continuous Always-Ready Voice Loop: automatically return to LISTENING after spoken reply finishes
          const shouldAutoResume =
            autoListenRef.current &&
            (voiceModeRef.current === 'auto_listen' || voiceModeRef.current === 'wake_word') &&
            (lastCommandSourceRef.current === 'voice' || browserVoiceInput.getSnapshot().permissionState === 'granted') &&
            userConfigRef.current.autoSpeakResponse &&
            !audioService.isMuted() &&
            !audioService.isPaused() &&
            !speechInterruptedManuallyRef.current &&
            browserVoiceInput.getSnapshot().status === 'idle';

          if (shouldAutoResume) {
            if (autoListenTimerRef.current !== null) {
              window.clearTimeout(autoListenTimerRef.current);
            }
            autoListenTimerRef.current = window.setTimeout(() => {
              autoListenTimerRef.current = null;
              if (
                !audioService.getSpeaking() &&
                !audioService.isPaused() &&
                !speechInterruptedManuallyRef.current &&
                autoListenRef.current &&
                (voiceModeRef.current === 'auto_listen' || voiceModeRef.current === 'wake_word') &&
                browserVoiceInput.getSnapshot().status === 'idle' &&
                liveAudioService.getState().status === 'disconnected'
              ) {
                startListeningWithModeRef.current?.();
              }
            }, 420);
          }
        }
      }
    });

    const unsubPaused = audioService.onPausedChange((paused) => {
      setVoicePaused(paused);
    });

    const unsubTelemetry = audioService.onAudioTelemetry((level, freq) => {
      setTtsAudioLevel(level);
      setTtsFrequencyData(freq);
    });

    const unsubDiag = audioService.onDiagnosticChange((diag) => {
      setSpeechDiagnostic(diag);
      if (diag.status === 'blocked' || diag.status === 'error') {
        setOrbState((prev) => (prev === 'thinking' || prev === 'speaking' ? 'idle' : prev));
        // If TTS failed/blocked while awaiting resumption in continuous voice mode, still resume LISTENING
        if (
          autoListenRef.current &&
          (voiceModeRef.current === 'auto_listen' || voiceModeRef.current === 'wake_word') &&
          lastCommandSourceRef.current === 'voice' &&
          !speechInterruptedManuallyRef.current &&
          browserVoiceInput.getSnapshot().status === 'idle' &&
          liveAudioService.getState().status === 'disconnected'
        ) {
          if (autoListenTimerRef.current !== null) {
            window.clearTimeout(autoListenTimerRef.current);
          }
          autoListenTimerRef.current = window.setTimeout(() => {
            autoListenTimerRef.current = null;
            if (
              !audioService.getSpeaking() &&
              !speechInterruptedManuallyRef.current &&
              autoListenRef.current &&
              browserVoiceInput.getSnapshot().status === 'idle'
            ) {
              startListeningWithModeRef.current?.();
            }
          }, 550);
        }
      }
    });

    const refreshBrowserVoices = () => {
      const voices = audioService.getVoices();
      if (voices.length > 0) setAvailableBrowserVoices(voices);
    };
    refreshBrowserVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.addEventListener?.('voiceschanged', refreshBrowserVoices);
      } catch {}
    }

    // Real-time Android Phone Companion SSE listener (never fabricates phone alerts)
    const unsubCompanion = phoneCompanionApi.subscribeEvents({
      onSnapshot: (snap) => {
        const nextCount = snap.devices.length;
        const prevCount = prevPairedPhoneCountRef.current;
        prevPairedPhoneCountRef.current = nextCount;
        setPairedPhoneCount(nextCount);
        if (prevCount !== null && prevCount > 0 && nextCount === 0) {
          const perms = authorityStatusRef.current?.permissions;
          if (!perms || perms.notifications) {
            pushNotification('Phone Disconnected', 'Your paired Android device disconnected from SHEIKH AI.', 'alert');
          }
          if ((!perms || perms.voiceNotifications) && !authorityStatusRef.current?.isLocked) {
            speakAssistantResponseRef.current?.('Sir, your phone has disconnected.');
          }
        }
      },
      onNotification: (notif) => {
        const perms = authorityStatusRef.current?.permissions;
        if (!companionVoiceAlertsRef.current) return;
        if (perms && (!perms.notifications || !perms.voiceNotifications)) return;
        if (authorityStatusRef.current?.isLocked) return;
        const prefix =
          notif.kind === 'call'
            ? `Sir, incoming call from ${notif.sender || notif.title}`
            : notif.kind === 'message'
            ? `Sir, new message from ${notif.sender || notif.appName}`
            : `Sir, ${notif.appName} alert: ${notif.title}`;
        const bodySnippet = notif.body ? `. ${notif.body.slice(0, 110)}` : '';
        speakAssistantResponseRef.current?.(`${prefix}${bodySnippet}`);
      },
    });

    return () => {
      unsubCompanion();
      unsubLive();
      unsubTurns();
      unsubBrowserVoice();
      unsubBrowserTranscript();
      unsubBargeIn();
      unsubVision();
      unsubVisionGesture();
      unsubGazeDwell();
      visionControlService.stopCamera();
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      browserVoiceInput.stop(false);
      unsubWake();
      unsubWakeTrigger();
      unsubAudio();
      unsubPaused();
      unsubTelemetry();
      unsubDiag();
      if (transientOrbTimerRef.current !== null) {
        window.clearTimeout(transientOrbTimerRef.current);
        transientOrbTimerRef.current = null;
      }
      if (autoListenTimerRef.current !== null) {
        window.clearTimeout(autoListenTimerRef.current);
        autoListenTimerRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.removeEventListener?.('voiceschanged', refreshBrowserVoices);
        } catch {}
      }
      wakeWordService.setEnabled(false);
    };
  }, []);

  const resolveRecognitionBcp47 = (langChoice: 'auto' | VoiceLanguageCode): string => {
    if (langChoice === 'hi') return 'hi-IN';
    if (langChoice === 'ur') return 'ur-PK';
    if (langChoice === 'ks') return 'ks-IN';
    if (langChoice === 'en') return 'en-US';
    // Auto mode: en-IN recognizes English, Hinglish, Roman Urdu & South Asian accents reliably
    return 'en-IN';
  };

  const startListeningWithMode = async (overrideMode?: VoiceInputMode): Promise<boolean> => {
    const auth = authorityStatusRef.current;
    if (auth?.isLocked) {
      setAssistantAnnouncement('System is locked, Sir. Verify your owner passcode to continue.');
      return false;
    }
    if (auth?.permissions?.microphoneAccess === false) {
      setAssistantAnnouncement('Microphone access is disabled in Owner Permissions, Sir.');
      return false;
    }
    const mode = overrideMode || voiceModeRef.current;
    const bcp47 = resolveRecognitionBcp47(activeLanguageRef.current);
    const continuous = (mode === 'auto_listen' || mode === 'wake_word') && autoListenRef.current;
    return browserVoiceInput.start({
      lang: bcp47,
      mode,
      continuous,
      wakePhrase: userConfigRef.current.wakeWordPhrase || 'Hey Sheikh',
    });
  };

  const handleChangeLanguage = (nextLang: 'auto' | VoiceLanguageCode) => {
    setActiveLanguage(nextLang);
    activeLanguageRef.current = nextLang;
    try {
      localStorage.setItem('sheikh_ai_lang_mode', nextLang);
    } catch {}
    if (nextLang !== 'auto') {
      const updated = db.setUserConfig({ voiceLanguage: nextLang });
      setUserConfig(updated);
    }
    const labels: Record<'auto' | VoiceLanguageCode, string> = {
      auto: 'Auto-detect (English, Hindi, Urdu, Kashmiri)',
      en: 'English',
      hi: 'Hindi (हिन्दी)',
      ur: 'Urdu (اردو)',
      ks: 'Kashmiri (کٲشُر)',
    };
    setAssistantAnnouncement(`Conversation language switched to ${labels[nextLang]}.`);
    // Seamlessly switch live recognizer language without restarting the mic MediaStream
    const snapStatus = browserVoiceInput.getSnapshot().status;
    if (snapStatus === 'listening' || snapStatus === 'speech_detected') {
      browserVoiceInput.setLanguage(resolveRecognitionBcp47(nextLang));
    }
  };

  const startListeningWithModeRef = useRef<typeof startListeningWithMode | null>(null);
  useEffect(() => {
    startListeningWithModeRef.current = startListeningWithMode;
  });

  const handleEnableAlwaysReadyVoice = async () => {
    audioService.unlock();
    speechInterruptedManuallyRef.current = false;
    setAutoListenAfterSpeech(true);
    try {
      localStorage.setItem('sheikh_ai_auto_listen', 'true');
    } catch {}
    if (voiceModeRef.current === 'manual') {
      setVoiceMode('auto_listen');
      try {
        localStorage.setItem('sheikh_ai_voice_mode', 'auto_listen');
      } catch {}
    }
    audioService.playActivate();
    const ok = await startListeningWithMode(
      voiceModeRef.current === 'manual' ? 'auto_listen' : voiceModeRef.current
    );
    if (ok) {
      setAssistantAnnouncement('Always-Ready Voice active. Speak naturally whenever you are ready.');
    }
  };

  const handleStopListening = () => {
    speechInterruptedManuallyRef.current = true;
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    browserVoiceInput.stopBargeInWatch();
    browserVoiceInput.stop(false);
    audioService.playDeactivate();
    setOrbState((prev) => (prev === 'listening' ? 'idle' : prev));
    setAssistantAnnouncement('Microphone paused.');
  };

  const handlePushToTalkStart = () => {
    audioService.unlock();
    speechInterruptedManuallyRef.current = false;
    if (audioService.getSpeaking() || audioService.isPaused()) {
      audioService.stopSpeaking();
    }
    startListeningWithMode('push_to_talk').catch(() => {});
  };

  const handlePushToTalkEnd = () => {
    const snapStatus = browserVoiceInput.getSnapshot().status;
    if (snapStatus === 'listening' || snapStatus === 'speech_detected') {
      browserVoiceInput.stop(true);
    }
  };

  const handleChangeVoiceMode = (nextMode: VoiceInputMode) => {
    setVoiceMode(nextMode);
    try {
      localStorage.setItem('sheikh_ai_voice_mode', nextMode);
    } catch {}
    const snapStatus = browserVoiceInput.getSnapshot().status;
    if (nextMode === 'auto_listen' || nextMode === 'wake_word') {
      setAutoListenAfterSpeech(true);
      try {
        localStorage.setItem('sheikh_ai_auto_listen', 'true');
      } catch {}
      if (snapStatus === 'listening' || snapStatus === 'speech_detected') {
        browserVoiceInput.stop(false);
        window.setTimeout(() => {
          startListeningWithMode(nextMode).catch(() => {});
        }, 120);
      }
    } else if (nextMode === 'manual' || nextMode === 'push_to_talk') {
      if (snapStatus === 'listening' || snapStatus === 'speech_detected') {
        browserVoiceInput.stop(false);
      }
    }
  };

  const handleUpdateVisionSettings = (patch: Partial<VisionSettings>) => {
    visionControlService.updateSettings(patch);
    setVisionSettings(visionControlService.getSettings());
  };

  const handleToggleCamera = async (enable: boolean) => {
    if (!enable) {
      visionControlService.stopCamera();
      setVisionSettings(visionControlService.getSettings());
      setAssistantAnnouncement('Camera turned off, Sir.');
      return;
    }
    const auth = authorityStatusRef.current;
    if (auth?.isLocked) {
      setAssistantAnnouncement('System is locked, Sir. Unlock before enabling camera.');
      return;
    }
    if (auth?.permissions?.cameraAccess === false) {
      const deniedMsg = 'Camera access is disabled in Owner Permissions, Sir.';
      setAssistantAnnouncement(deniedMsg);
      setDirectAnswer(deniedMsg);
      speakAssistantResponseRef.current?.(deniedMsg);
      return;
    }
    const cur = visionControlService.getSettings();
    const ok = await visionControlService.startCamera({
      enableGestures: cur.gesturesEnabled || !cur.gazeEnabled,
      enableGaze: cur.gazeEnabled,
    });
    setVisionSettings(visionControlService.getSettings());
    if (ok) {
      setAssistantAnnouncement('Local camera tracking active. All processing stays strictly in your browser.');
    }
  };

  const handleRequestSetupMicPermission = async (): Promise<boolean> => {
    try {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        return false;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      await browserVoiceInput.checkPermission();
      return true;
    } catch {
      await browserVoiceInput.checkPermission();
      return false;
    }
  };

  const handleRequestSetupCameraPermission = async (): Promise<boolean> => {
    try {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        return false;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      // Immediately release camera tracks so camera stays OFF until explicitly activated
      stream.getTracks().forEach((track) => track.stop());
      await visionControlService.checkCameraPermission();
      return true;
    } catch {
      await visionControlService.checkCameraPermission();
      return false;
    }
  };

  const handleToggleVoice = async () => {
    audioService.unlock();
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    // 1. If speaking or synthesizing TTS (audio or live voice speaking), clicking interrupts speech cleanly so next click can resume listening
    if (
      audioService.getSpeaking() ||
      audioService.isPaused() ||
      audioService.getDiagnostic().status === 'synthesizing' ||
      liveState.status === 'speaking'
    ) {
      speechInterruptedManuallyRef.current = true;
      audioService.stopSpeaking();
      browserVoiceInput.stopBargeInWatch();
      if (liveState.status === 'speaking') {
        await handleEndLiveVoice();
      }
      setOrbState('idle');
      setAssistantAnnouncement('Speech interrupted, Sir. Click mic to speak again.');
      return;
    }
    // 2. If processing or streaming a Gemini response, clicking cancels cleanly back to IDLE
    if (isUniversalProcessing || isRespondingStream || voiceCommandStage === 'processing') {
      speechInterruptedManuallyRef.current = true;
      commandAbortRef.current?.abort();
      setVoiceCommandStage('idle');
      setIsRespondingStream(false);
      setIsUniversalProcessing(false);
      setOrbState('idle');
      setAssistantAnnouncement('Command cancelled, Sir.');
      return;
    }
    // 3. If currently listening, stop listening cleanly (and submit captured speech if any)
    const currentVoiceStatus = browserVoiceInput.getSnapshot().status;
    if (currentVoiceStatus === 'listening' || currentVoiceStatus === 'speech_detected') {
      speechInterruptedManuallyRef.current = true;
      audioService.playDeactivate();
      browserVoiceInput.stop(true);
      return;
    }
    // 4. If Gemini Live session is active on Voice Studio, disconnect it cleanly
    const liveActive =
      liveState.status !== 'disconnected' && liveState.status !== 'error';
    if (liveActive) {
      audioService.playDeactivate();
      await handleEndLiveVoice();
      return;
    }
    // 5. IDLE / ERROR -> Verify Owner Authority & start listening
    const auth = authorityStatusRef.current;
    if (auth?.isLocked) {
      setAssistantAnnouncement('System is locked, Sir. Verify your owner passcode to unlock.');
      return;
    }
    if (auth?.permissions?.microphoneAccess === false) {
      const deniedMsg = 'Microphone access is disabled in Owner Permissions, Sir.';
      setAssistantAnnouncement(deniedMsg);
      setDirectAnswer(deniedMsg);
      speakAssistantResponseRef.current?.(deniedMsg);
      return;
    }
    if (currentTab === 'voice') {
      await handleStartLiveVoice();
      return;
    }
    browserVoiceInput.clearError();
    setVoicePipelineError(null);
    speechInterruptedManuallyRef.current = false;
    audioService.playActivate();
    await startListeningWithMode();
  };

  const handleToggleWakeWord = (enabled: boolean, phrase?: string) => {
    const updated = db.setUserConfig({
      wakeWordEnabled: enabled,
      ...(phrase ? { wakeWordPhrase: phrase } : {}),
    });
    setUserConfig(updated);
    wakeWordService.setEnabled(enabled, phrase || updated.wakeWordPhrase);
  };

  // Auto-title conversation on first user prompt
  const maybeAutoTitleConversation = async (convId: string, firstUserText: string) => {
    const conv = db.getConversations().find((c) => c.id === convId);
    if (!conv) return;
    if (conv.title !== 'New Conversation' && conv.title !== 'Executive Command Session') return;

    try {
      const res = await fetch('/api/chat/title', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userMessage: firstUserText }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.title) {
          db.renameConversation(convId, data.title);
          setConversations(db.getConversations());
        }
      }
    } catch {
      // Fallback to truncated prompt if titling fails
      db.renameConversation(convId, firstUserText.slice(0, 42));
      setConversations(db.getConversations());
    }
  };

  // Core Streaming Gemini Inference Pipeline
  const streamAssistantReply = async (
    convId: string,
    historyUpToUser: ChatMessage[],
    options: { attachedDocs?: AttachedDocument[]; injectMemories?: boolean; useGoogleSearch?: boolean } = {}
  ) => {
    lastStreamOptionsRef.current = options;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setStreamError(null);
    setStreamPhase('thinking');
    setOrbState('thinking');

    const assistantMsgId = `msg_${Date.now() + 1}`;
    const startTime = Date.now();
    let accumulatedText = '';
    let activeModel: string = userConfig.selectedModel;
    let groundingCitations: Array<{ title: string; uri: string }> = [];

    const createAssistantMsg = (overrides: Partial<ChatMessage>): ChatMessage => ({
      id: assistantMsgId,
      conversationId: convId,
      role: 'assistant',
      text: accumulatedText,
      timestamp: new Date().toISOString(),
      model: activeModel,
      isStreaming: true,
      status: 'streaming',
      groundingCitations: groundingCitations.length > 0 ? groundingCitations : undefined,
      ...overrides,
    });

    try {
      const idToken = await getIdToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          messages: historyUpToUser.map((m) => ({ role: m.role, text: m.text })),
          model: userConfig.selectedModel,
          thinkingLevel: userConfig.thinkingLevel,
          persona: userConfig.tone,
          userName: userConfig.name,
          userTitle: userConfig.title,
          injectMemories: options.injectMemories !== false,
          useGoogleSearch: Boolean(options.useGoogleSearch),
          memories: options.injectMemories !== false && !idToken ? memories : [],
          attachedDocs: options.attachedDocs || [],
          tasksSummary: tasks,
        }),
      });

      if (!res.ok) {
        let errorMessage = `Server returned HTTP ${res.status}`;
        try {
          const errJson = await res.json();
          if (errJson?.error) errorMessage = errJson.error;
        } catch {}
        throw new Error(errorMessage);
      }

      if (!res.body) {
        throw new Error('Streaming response body unavailable.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamErrorReceived: string | null = null;
      let streamDone = false;

      while (!streamDone) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const rawEvent of events) {
          if (!rawEvent.trim()) continue;
          const lines = rawEvent.split('\n');
          let eventType = 'message';
          let dataStr = '';

          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataStr += line.slice(5).trim();
            }
          }

          if (!dataStr) continue;
          let payload: any = {};
          try {
            payload = JSON.parse(dataStr);
          } catch {
            continue;
          }

          if (eventType === 'status') {
            if (payload.model) activeModel = payload.model;
            if (payload.status === 'thinking') {
              setStreamPhase('thinking');
              setOrbState('thinking');
            } else if (payload.status === 'streaming') {
              setStreamPhase('streaming');
              setOrbState('executing');
            }
          } else if (eventType === 'chunk' && payload.text) {
            accumulatedText += payload.text;
            setStreamPhase('streaming');
            setOrbState('executing');

            const streamingMsg = createAssistantMsg({ text: accumulatedText, isStreaming: true, status: 'streaming' });
            setAllMessages((prev) => ({
              ...prev,
              [convId]: [...historyUpToUser, streamingMsg],
            }));
          } else if (eventType === 'grounding' && Array.isArray(payload.citations)) {
            groundingCitations = payload.citations;
            const streamingMsg = createAssistantMsg({
              text: accumulatedText,
              isStreaming: true,
              status: 'streaming',
              groundingCitations,
            });
            setAllMessages((prev) => ({
              ...prev,
              [convId]: [...historyUpToUser, streamingMsg],
            }));
          } else if (eventType === 'error') {
            streamErrorReceived = payload.error || 'Gemini API streaming error.';
            streamDone = true;
            break;
          } else if (eventType === 'done') {
            if (payload.model) activeModel = payload.model;
            if (Array.isArray(payload.groundingCitations) && payload.groundingCitations.length > 0) {
              groundingCitations = payload.groundingCitations;
            }
            streamDone = true;
            break;
          }
        }
      }

      if (streamErrorReceived) {
        throw new Error(streamErrorReceived);
      }

      const finalMsg = createAssistantMsg({
        text: accumulatedText || 'Directive acknowledged.',
        isStreaming: false,
        status: 'complete',
        latencyMs: Date.now() - startTime,
      });

      const updatedMessages = [...historyUpToUser, finalMsg];
      updateConversationMessages(convId, updatedMessages);
      setStreamPhase('idle');
      setOrbState('idle');

      // Consent-first memory extraction in background when authenticated & enabled
      if (
        idToken &&
        accumulatedText &&
        (memorySettingsRef.current?.memoryEnabled ?? true) &&
        (memorySettingsRef.current?.autoExtractEnabled ?? true)
      ) {
        memoryApi
          .extractCandidates(
            idToken,
            convId,
            updatedMessages.slice(-6).map((m) => ({ role: m.role, text: m.text }))
          )
          .then((extracted) => {
            if (extracted.candidates && extracted.candidates.length > 0) {
              refreshVault();
            }
          })
          .catch(() => {});
      }

      if (accumulatedText && userConfigRef.current.autoSpeakResponse && !audioService.isMuted()) {
        speakAssistantResponse(accumulatedText);
      } else {
        setOrbState('idle');
      }
    } catch (error: any) {
      if (error?.name === 'AbortError') {
        if (accumulatedText) {
          const stoppedMsg = createAssistantMsg({
            text: accumulatedText,
            isStreaming: false,
            status: 'stopped',
            latencyMs: Date.now() - startTime,
          });
          updateConversationMessages(convId, [...historyUpToUser, stoppedMsg]);
        } else {
          updateConversationMessages(convId, historyUpToUser);
        }
        setStreamPhase('stopped');
        setOrbState('idle');
        return;
      }

      const message = error?.message || 'Unable to reach SHEIKH AI Gemini Core.';
      console.error('Streaming Chat Error:', error);

      // Preserve any partial text if chunks had arrived, otherwise keep clean history
      if (accumulatedText) {
        const partialMsg = createAssistantMsg({
          text: accumulatedText,
          isStreaming: false,
          status: 'error',
          error: message,
        });
        updateConversationMessages(convId, [...historyUpToUser, partialMsg]);
      } else {
        updateConversationMessages(convId, historyUpToUser);
      }

      setStreamPhase('error');
      setStreamError(message);
      flashTransientOrbState('error', 3200);
      if (userConfigRef.current.autoDetectMood !== false) {
        setAiMood('concerned');
      }
      audioService.playAlert();
      pushNotification('Gemini Intelligence Error', message, 'alert');
    } finally {
      abortControllerRef.current = null;
    }
  };

  // Submit new user message
  const handleSendMessage = async (
    text: string,
    options: { attachedDocs?: AttachedDocument[]; injectMemories?: boolean; useGoogleSearch?: boolean } = { injectMemories: true }
  ) => {
    const convId = activeConversationId;
    const currentMsgs = db.getMessages(convId);
    const isFirstUserTurn = !currentMsgs.some((m) => m.role === 'user');

    const userMsg: ChatMessage = {
      id: `msg_${Date.now()}`,
      conversationId: convId,
      role: 'user',
      text,
      timestamp: new Date().toISOString(),
      attachedDocTitles: options.attachedDocs?.map((d) => d.title),
    };

    const nextHistory = [...currentMsgs, userMsg];
    updateConversationMessages(convId, nextHistory);

    if (isFirstUserTurn) {
      maybeAutoTitleConversation(convId, text);
    }

    // Intercept real visual image/media requests even when typed in ChatView so Gemini never replies "I cannot display images"
    const isDirectImageOrMediaCmd =
      /\b(show(\s+me)?|find|search(\s+for)?|display|get|fetch|let\s+me\s+see)\s+(me\s+)?(the\s+|an?\s+|some\s+|real\s+)?(images?|photos?|photographs?|pictures?|pics?|wallpapers?)\b/i.test(
        text
      ) || /\b(show(\s+me)?\s+what|let\s+me\s+see\s+what)\s+.+?\s+looks?\s+like\b/i.test(text);
    if (isDirectImageOrMediaCmd && !/\b(create|generate|draw|paint|design)\b/i.test(text)) {
      const routingMsg: ChatMessage = {
        id: `msg_${Date.now() + 1}`,
        conversationId: convId,
        role: 'assistant',
        text: `Opening the Visual Image Gallery to display real photography for **${text.trim()}**.`,
        timestamp: new Date().toISOString(),
        model: 'sheikh-media-router',
        status: 'complete',
      };
      updateConversationMessages(convId, [...nextHistory, routingMsg]);
      universalCommandHandlerRef.current?.(text, []);
      return;
    }

    // Intercept Master Control Natural-Language Customization / Control directives first
    try {
      const mcRes = await masterControlApi.executeCommand(text);
      if (mcRes.matched) {
        setMasterControlState(mcRes.state);
        setMasterControlVersions(mcRes.versions || []);
        setCustomAgents(mcRes.customAgents || []);
        const freshCfg = db.getUserConfig();
        setUserConfig(freshCfg);
        if (freshCfg.aiMood) setAiMood(freshCfg.aiMood);

        if (mcRes.pendingProposal) {
          setPendingChatProposal(mcRes.pendingProposal);
        } else {
          setPendingChatProposal(null);
        }

        const changesSummary = mcRes.pendingProposal
          ? `\n\n**Proposed Changes Preview:**\n${mcRes.pendingProposal.changes
              .map((c) => `- **${c.area} (${c.field}):** \`${c.before}\` → \`${c.after}\``)
              .join('\n')}\n\nClick **Approve & Apply Redesign** below to confirm.`
          : '';

        const confirmMsg: ChatMessage = {
          id: `msg_${Date.now() + 1}`,
          conversationId: convId,
          role: 'assistant',
          text: `${mcRes.pendingProposal ? '🛡️' : '✅'} **Master Control:** ${mcRes.summary}${changesSummary}`,
          timestamp: new Date().toISOString(),
          model: 'sheikh-master-control-engine',
          status: 'complete',
        };
        updateConversationMessages(convId, [...nextHistory, confirmMsg]);
        evolutionApi
          .recordCommandHistory({
            command: text,
            source: 'master_control',
            route: `/master-control/${mcRes.navigateTo || 'apply'}`,
            status: mcRes.pendingProposal ? 'pending_approval' : 'success',
            summary: mcRes.summary,
            latencyMs: 0,
          })
          .catch(() => {});
        if (mcRes.navigateTo) {
          setCurrentTab(mcRes.navigateTo);
        }
        audioService.playSuccess();
        speakAssistantResponse(mcRes.summary || 'Master Control configuration updated.');
        pushNotification(
          mcRes.pendingProposal ? 'Redesign Preview Ready' : 'Master Control Applied',
          mcRes.summary,
          'success'
        );
        return;
      }
    } catch {
      // Fall through cleanly to appearance directive / standard Gemini chat
    }

    evolutionApi
      .recordCommandHistory({
        command: text,
        source: 'chat',
        route: `/chat/${currentTab}`,
        status: 'success',
        summary: 'Dispatched to SHEIKH AI intelligence pipeline.',
        latencyMs: 0,
      })
      .catch(() => {});

    // Fallback check for lightweight appearance / theme / mood voice directives
    const directiveResult = applyVoiceAppearanceDirective(text, (patch) => {
      const updated = db.setUserConfig(patch);
      setUserConfig(updated);
      if (patch.aiMood) setAiMood(patch.aiMood);
    });
    if (directiveResult.matched) {
      const confirmMsg: ChatMessage = {
        id: `msg_${Date.now() + 1}`,
        conversationId: convId,
        role: 'assistant',
        text: directiveResult.summary || 'Interface appearance updated.',
        timestamp: new Date().toISOString(),
        model: 'sheikh-appearance-engine',
        status: 'complete',
      };
      updateConversationMessages(convId, [...nextHistory, confirmMsg]);
      audioService.playSuccess();
      speakAssistantResponse(confirmMsg.text);
      pushNotification('Appearance Updated', confirmMsg.text, 'success');
      return;
    }

    // Context-aware emotional mood calibration
    if (userConfigRef.current.autoDetectMood !== false) {
      intelligenceApi
        .analyzeMood({ text, useModel: false })
        .then((res) => {
          if (res?.mood) setAiMood(res.mood);
        })
        .catch(() => {});
    }

    await streamAssistantReply(convId, nextHistory, options);
  };

  const handleStopGeneration = () => {
    abortControllerRef.current?.abort();
  };

  const handleRegenerateMessage = async (
    assistantMessageId: string,
    options: { attachedDocs?: AttachedDocument[]; injectMemories?: boolean; useGoogleSearch?: boolean } = { injectMemories: true }
  ) => {
    const convId = activeConversationId;
    const currentMsgs = db.getMessages(convId);
    const targetIdx = currentMsgs.findIndex((m) => m.id === assistantMessageId);
    if (targetIdx <= 0) return;

    const truncatedHistory = currentMsgs.slice(0, targetIdx);
    updateConversationMessages(convId, truncatedHistory);
    await streamAssistantReply(convId, truncatedHistory, options);
  };

  const handleEditAndResend = async (
    userMessageId: string,
    newText: string,
    options: { attachedDocs?: AttachedDocument[]; injectMemories?: boolean; useGoogleSearch?: boolean } = { injectMemories: true }
  ) => {
    const convId = activeConversationId;
    const currentMsgs = db.getMessages(convId);
    const targetIdx = currentMsgs.findIndex((m) => m.id === userMessageId);
    if (targetIdx === -1) return;

    const editedMsg: ChatMessage = {
      ...currentMsgs[targetIdx],
      text: newText,
      editedAt: new Date().toISOString(),
    };

    const truncatedHistory = [...currentMsgs.slice(0, targetIdx), editedMsg];
    updateConversationMessages(convId, truncatedHistory);
    await streamAssistantReply(convId, truncatedHistory, options);
  };

  const handleRetryLast = async () => {
    const convId = activeConversationId;
    const currentMsgs = db.getMessages(convId);
    // Find last user message
    let lastUserIdx = -1;
    for (let i = currentMsgs.length - 1; i >= 0; i--) {
      if (currentMsgs[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx === -1) return;
    const historyUpToUser = currentMsgs.slice(0, lastUserIdx + 1);
    updateConversationMessages(convId, historyUpToUser);
    await streamAssistantReply(convId, historyUpToUser, lastStreamOptionsRef.current);
  };

  // Deep Research Dossier Synthesis
  const handleSynthesizeResearch = async (topic: string, focusAreas: string[]) => {
    setOrbState('thinking');
    try {
      const res = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, focusAreas, model: userConfig.selectedModel }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Research synthesis failed.');
      }
      const dossier: ResearchDossier = {
        id: `res_${Date.now()}`,
        topic,
        createdAt: new Date().toISOString().split('T')[0],
        executiveSummary: data.executiveSummary || '',
        keyFindings: data.keyFindings || [],
        strategicRecommendations: data.strategicRecommendations || [],
        riskAssessment: data.riskAssessment || [],
      };
      db.saveResearchDossier(dossier);
      setResearchDossiers(db.getResearchDossiers());
      return dossier;
    } finally {
      setOrbState('idle');
    }
  };

  // Autonomous Routine Trigger
  const handleTriggerRoutine = (name: string) => {
    setOrbState('thinking');
    audioService.speak(`Executing protocol: ${name}. Synchronizing nodes.`, {
      pitch: userConfig.voicePitch,
      rate: userConfig.voiceRate,
      voiceUri: userConfig.selectedVoiceUri,
    });
    setTimeout(() => {
      setOrbState('idle');
    }, 2000);
  };

  // Conversation Lifecycle Helpers
  const handleNewConversation = () => {
    const newId = `conv_${Date.now()}`;
    const newConv: Conversation = {
      id: newId,
      title: 'New Conversation',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      preview: SHEIKH_DEFAULT_GREETING,
    };
    const greetingMsg: ChatMessage = {
      id: `msg_${Date.now()}`,
      conversationId: newId,
      role: 'assistant',
      text: SHEIKH_DEFAULT_GREETING,
      timestamp: new Date().toISOString(),
      model: userConfig.selectedModel,
      status: 'complete',
    };
    db.saveConversation(newConv);
    db.setMessages(newId, [greetingMsg]);
    setConversations(db.getConversations());
    setAllMessages(db.getAllMessages());
    setActiveConversationId(newId);
    setStreamError(null);
    setStreamPhase('idle');
  };

  const handleRenameConversation = (id: string, title: string) => {
    db.renameConversation(id, title);
    setConversations(db.getConversations());
  };

  const handleDeleteConversation = (id: string) => {
    db.deleteConversation(id);
    const remaining = db.getConversations();
    if (remaining.length === 0) {
      handleNewConversation();
      return;
    }
    setConversations(remaining);
    setAllMessages(db.getAllMessages());
    if (activeConversationId === id) {
      setActiveConversationId(remaining[0].id);
      setStreamError(null);
      setStreamPhase('idle');
    }
  };

  const handleClearMessages = () => {
    const greetingMsg: ChatMessage = {
      id: `msg_${Date.now()}`,
      conversationId: activeConversationId,
      role: 'assistant',
      text: SHEIKH_DEFAULT_GREETING,
      timestamp: new Date().toISOString(),
      model: userConfig.selectedModel,
      status: 'complete',
    };
    updateConversationMessages(activeConversationId, [greetingMsg]);
    setStreamError(null);
    setStreamPhase('idle');
  };

  // Reset to default
  const handleResetData = () => {
    localStorage.clear();
    setUserConfig(db.getUserConfig());
    setConversations(db.getConversations());
    setActiveConversationId('conv_alpha_01');
    setAllMessages(db.getAllMessages());
    setTasks(db.getTasks());
    setMemories(db.getMemories());
    setKnowledgeDocs(db.getKnowledgeDocs());
    setAgents(db.getAgents());
    setRoutines(db.getRoutines());
    setSecurityEvents(db.getSecurityEvents());
    setNotifications(db.getNotifications());
    setResearchDossiers(db.getResearchDossiers());
    setStreamError(null);
    setStreamPhase('idle');
  };

  const activeWallpaperPreset = WALLPAPER_PRESETS.find((w) => w.id === appearance.wallpaperId);

  const mergedNotifications: SystemNotification[] = [
    ...serverNotifications.map((sn) => ({
      id: `srv_${sn.id}`,
      title: sn.title,
      message: sn.message,
      type: (
        sn.severity === 'error' || sn.severity === 'warning'
          ? 'alert'
          : sn.severity === 'success'
          ? 'success'
          : 'info'
      ) as SystemNotification['type'],
      timestamp: sn.createdAt,
      read: sn.isRead,
    })),
    ...notifications,
  ];

  const WORKSPACE_LABELS: Partial<Record<NavigationTab, string>> = {
    media_hub: 'Media & Live Search',
    camera_vision: 'Camera & Vision Studio',
    phone_companion: 'Android Phone Companion',
    research: 'Research Lab',
    creative_lab: 'Video & App Studio',
    multimodal: 'Visual & Presentation Studio',
    documents: 'Document Intelligence',
    coding: 'Coding Studio',
    data: 'Data Analysis Lab',
    global_intelligence: 'Global Intelligence',
    maps_explorer: 'Google Maps Explorer',
    business: 'Business Intelligence',
    life: 'Personal Life & Schedule',
    os_workbench: 'Files & Workflows',
    agents: 'AI Agents',
    security: 'Security Center',
    game_arena: '3D Game Arena',
    chat: 'AI Conversation',
    voice: 'Voice Studio',
    search: 'Universal Search',
    knowledge: 'Knowledge Vault',
    memory: 'Memory Vault',
    tasks: 'Tasks Board',
    automation: 'Proactive Automation',
    finance: 'Finance Intelligence',
    meetings: 'Meeting Intelligence',
    translator: 'Universal Translator',
    youtube: 'YouTube Intelligence',
    social: 'Social Intelligence',
    liveintel: 'Live Intelligence',
    smarthome: 'Smart Home',
    twin: 'AI Digital Twin',
    missions: 'Mission Control',
    intelligence_hub: 'Agent & Module Hub',
    spatial_command: '3D Command Room',
    knowledge_brain: 'Knowledge Brain 3D',
    computer: 'Computer Intelligence',
    connections: 'Connected Platforms',
    master_control: 'Master Control',
    personality: 'AI Personality',
    appearance: 'Appearance Studio',
    status: 'System Status',
    diagnostics_engine: 'Diagnostics & Change',
    settings: 'Settings',
  };

  const activeWorkspaceLabel =
    currentTab === 'command'
      ? null
      : WORKSPACE_LABELS[currentTab] || (typeof currentTab === 'string' && currentTab.startsWith('custom:') ? currentTab.slice(7) : 'Workspace');

  const flashTransientOrbState = (state: 'celebrating' | 'error', durationMs: number) => {
    if (transientOrbTimerRef.current !== null) {
      window.clearTimeout(transientOrbTimerRef.current);
      transientOrbTimerRef.current = null;
    }
    if (audioService.getSpeaking() || browserVoiceInput.getSnapshot().status === 'listening') {
      return;
    }
    setOrbState(state);
    transientOrbTimerRef.current = window.setTimeout(() => {
      transientOrbTimerRef.current = null;
      setOrbState((prev) => (prev === state ? 'idle' : prev));
    }, durationMs);
  };

  const speakAssistantResponse = (
    text: string,
    opts?: { force?: boolean; language?: VoiceLanguageCode }
  ): boolean => {
    const clean = String(text || '').trim();
    if (!clean) return false;
    const cfg = userConfigRef.current;
    if (!opts?.force && (!cfg.autoSpeakResponse || audioService.isMuted())) {
      return false;
    }
    if (opts?.force && audioService.isMuted()) {
      setVoiceMuted(false);
      audioService.setMuted(false);
    }
    const voiceSnap = browserVoiceInput.getSnapshot();
    if (voiceSnap.status === 'listening' || voiceSnap.status === 'speech_detected') {
      browserVoiceInput.stop(false);
    }
    const resolvedLang: VoiceLanguageCode =
      opts?.language ||
      (activeLanguageRef.current !== 'auto' ? activeLanguageRef.current : cfg.voiceLanguage || 'en');
    audioService
      .speakWithGeminiTTS({
        text: clean,
        voiceName: cfg.liveVoiceName || 'Charon',
        speakingStyle: cfg.voiceSpeakingStyle || 'professional',
        mood: aiMood,
        language: resolvedLang,
        rate: cfg.voiceRate ?? 1.0,
        pitch: cfg.voicePitch ?? 0.95,
        volume: cfg.voiceOutputVolume ?? 0.9,
        voiceUri: cfg.selectedVoiceUri || undefined,
        preferBrowserVoice: Boolean(cfg.selectedVoiceUri),
      })
      .finally(() => {
        if (!audioService.getSpeaking() && browserVoiceInput.getSnapshot().status !== 'listening') {
          setOrbState((prev) => (prev === 'thinking' || prev === 'speaking' ? 'idle' : prev));
        }
      });
    return true;
  };

  const speakAssistantResponseRef = useRef<typeof speakAssistantResponse | null>(null);
  useEffect(() => {
    speakAssistantResponseRef.current = speakAssistantResponse;
  });

  const handleVoiceSelect = (voiceName: LiveVoiceName, browserVoiceUri?: string) => {
    const updated = db.setUserConfig({
      liveVoiceName: voiceName,
      selectedVoiceUri: browserVoiceUri || '',
    });
    setUserConfig(updated);
    audioService.playClick();
    pushCrossDeviceDelta({ preferences: updated as unknown as Record<string, unknown> });
  };

  const handleReplaySpeech = () => {
    audioService.replayLastSpoken().then(() => {
      setVoiceMuted(audioService.isMuted());
    });
  };

  const updateContextWithResult = (summary: string, title?: string) => {
    setTaskContext((prev) => ({
      ...prev,
      activeTopic: title || prev.activeTopic,
      lastSummary: summary,
      lastArtifactTitle: title || prev.lastArtifactTitle,
    }));
  };

  const handleUniversalCommand = async (
    commandText: string,
    attachments: UniversalCommandAttachment[] = [],
    source: 'text' | 'voice' = 'text',
    incomingCommandId?: string
  ) => {
    const trimmed = commandText.trim();
    if (!trimmed && attachments.length === 0) return;
    const cmdEntryMs = performance.now();

    // Duplicate suppression for rapid repeated voice/button triggers within 1.6s
    const nowMs = Date.now();
    if (
      attachments.length === 0 &&
      lastSubmittedRef.current.text.toLowerCase() === trimmed.toLowerCase() &&
      nowMs - lastSubmittedRef.current.at < 1600
    ) {
      return;
    }
    lastSubmittedRef.current = { text: trimmed, at: nowMs };

    const cmdId = incomingCommandId || createVoiceCommandId();
    activeCommandIdRef.current = cmdId;
    voiceDiagnosticsStore.setActiveCommandId(cmdId);
    setVoiceCommandStage('processing');

    // Cancel any obsolete in-flight command stream immediately
    commandAbortRef.current?.abort();
    const controller = new AbortController();
    commandAbortRef.current = controller;

    lastCommandSourceRef.current = source;
    speechInterruptedManuallyRef.current = false;
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }

    audioService.unlock();

    try {
      // Hard lock gate: block all commands when System Lock is engaged
      if (authorityStatusRef.current?.isLocked) {
      const lockMsg = 'SHEIKH AI is locked, Sir. Please verify your owner passcode to proceed.';
      setAssistantAnnouncement(lockMsg);
      setDirectAnswer(lockMsg);
      speakAssistantResponse(lockMsg);
      return;
    }

    // Instant local Universal Voice & App Control Directives (<10ms, 100% deterministic)
    if (attachments.length === 0 && trimmed) {
      const voiceAction = matchUniversalVoiceCommand(trimmed);
      if (voiceAction) {
        const recordDirectHistory = (label: string) => {
          setUniversalCommandHistory((prev) => [
            {
              id: `uch_${Date.now()}`,
              command: trimmed,
              workspaceLabel: label,
              timestamp: new Date().toISOString(),
            },
            ...prev.filter((item) => item.command.toLowerCase() !== trimmed.toLowerCase()).slice(0, 15),
          ]);
          authorityApi
            .logCommand({
              title: trimmed,
              detail: label,
              target: 'command_router',
              outcome: 'completed',
            })
            .catch(() => {});
        };

        switch (voiceAction.type) {
          case 'stop_listening': {
            handleStopListening();
            setDirectAnswer('Microphone listening paused. Tap Voice whenever you want me to listen again.');
            return;
          }
          case 'mute_audio': {
            audioService.stopSpeaking();
            audioService.setMuted(true);
            setVoiceMuted(true);
            setAssistantAnnouncement('Voice output muted.');
            setDirectAnswer('Voice output muted. Say or click Unmute when you want spoken replies again.');
            return;
          }
          case 'unmute_audio': {
            audioService.setMuted(false);
            setVoiceMuted(false);
            setDirectAnswer('Voice output unmuted and ready.');
            speakAssistantResponse('Voice output is active and ready.');
            return;
          }
          case 'repeat_last': {
            handleReplaySpeech();
            return;
          }
          case 'switch_language': {
            handleChangeLanguage(voiceAction.language);
            const confirmations: Record<'auto' | VoiceLanguageCode, string> = {
              auto: 'Auto language detection is now active for English, Hindi, Urdu, and Kashmiri.',
              en: 'Switched to English. How can I help you?',
              hi: 'नमस्ते, अब मैं हिंदी में बात करूँगा। बताइए मैं आपकी क्या मदद कर सकता हूँ?',
              ur: 'السلام علیکم، اب میں اردو میں بات کروں گا۔ فرمائیے میں آپ کی کیا مدد کر سکتا ہوں؟',
              ks: 'اسلام علیکم، بہ کرہ ونہ کٲشُر منز کَتھ۔ تُہؠ کیاہ مدد یژھان چھیو؟',
            };
            const msg = confirmations[voiceAction.language];
            setDirectAnswer(msg);
            speakAssistantResponse(msg, { language: voiceAction.language === 'auto' ? 'en' : voiceAction.language });
            return;
          }
          case 'set_cinema_mode': {
            setCurrentTab('command');
            setIsWorkspaceExpanded(false);
            setCinemaMode(voiceAction.enabled);
            if (voiceAction.enabled) setDirectAnswer(null);
            else setDirectAnswer(voiceAction.announcement);
            setAssistantAnnouncement(voiceAction.announcement);
            audioService.playClick();
            speakAssistantResponse(voiceAction.announcement);
            recordDirectHistory(voiceAction.enabled ? 'Pure AI Core Mode' : 'Spaceship Bridge');
            return;
          }
          case 'set_fullscreen': {
            setCurrentTab('command');
            try {
              if (voiceAction.enabled) {
                if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
                  await document.documentElement.requestFullscreen();
                }
              } else {
                if (document.fullscreenElement && document.exitFullscreen) {
                  await document.exitFullscreen();
                }
              }
              setAssistantAnnouncement(voiceAction.announcement);
              setDirectAnswer(voiceAction.announcement);
              speakAssistantResponse(voiceAction.announcement);
            } catch {
              const fallbackMsg = 'Full-screen permission was blocked by the browser or embedded container.';
              setAssistantAnnouncement(fallbackMsg);
              setDirectAnswer(fallbackMsg);
              speakAssistantResponse(fallbackMsg);
            }
            recordDirectHistory('Display Mode');
            return;
          }
          case 'adjust_core_brightness': {
            const nextVal =
              voiceAction.absolute !== undefined
                ? updateCoreBrightness(voiceAction.absolute)
                : updateCoreBrightness(coreBrightness + (voiceAction.delta || 0));
            const pct = Math.round(nextVal * 100);
            const msg = `${voiceAction.announcement} Luminosity set to ${pct}%.`;
            setCurrentTab('command');
            setAssistantAnnouncement(msg);
            setDirectAnswer(msg);
            audioService.playSuccess();
            speakAssistantResponse(msg);
            recordDirectHistory('AI Core Luminosity');
            return;
          }
          case 'apply_appearance': {
            const appearanceHit = applyVoiceAppearanceDirective(voiceAction.directive, (patch) => {
              const updated = db.setUserConfig(patch);
              setUserConfig(updated);
              if (patch.aiMood) setAiMood(patch.aiMood);
            });
            if (appearanceHit.matched) {
              const msg = appearanceHit.summary || 'Theme appearance updated.';
              setCurrentTab('command');
              setDirectAnswer(msg);
              setAssistantAnnouncement(msg);
              setCompletionPulseKey((k) => k + 1);
              audioService.playSuccess();
              speakAssistantResponse(msg);
              recordDirectHistory('Appearance');
              return;
            }
            break;
          }
          case 'close_settings': {
            setCurrentTab('command');
            setIsWorkspaceExpanded(false);
            setCinemaMode(false);
            setAssistantAnnouncement(voiceAction.announcement);
            setDirectAnswer(voiceAction.announcement);
            audioService.playClick();
            speakAssistantResponse(voiceAction.announcement);
            recordDirectHistory('Command Center');
            return;
          }
          case 'open_device_controls': {
            setVisionPanelOpen(true);
            setAssistantAnnouncement(voiceAction.announcement);
            audioService.playClick();
            speakAssistantResponse(voiceAction.announcement);
            recordDirectHistory('Device Controls');
            return;
          }
          case 'navigate': {
            setCinemaMode(false);
            setIsWorkspaceExpanded(false);
            if (voiceAction.tab === 'command') {
              setCurrentTab('command');
              setDirectAnswer(voiceAction.announcement);
            } else {
              setDirectAnswer(null);
              setWorkspaceLaunch({
                id: `launch_${Date.now()}`,
                workspace: voiceAction.tab,
                subMode: voiceAction.subMode || null,
                prompt: voiceAction.prompt || trimmed,
                autoExecute: Boolean(voiceAction.autoExecute),
                attachments: [],
                createdAt: new Date().toISOString(),
              });
              setCurrentTab(voiceAction.tab);
            }
            setAssistantAnnouncement(voiceAction.announcement);
            audioService.playActivate();
            speakAssistantResponse(voiceAction.announcement);
            recordDirectHistory(WORKSPACE_LABELS[voiceAction.tab] || voiceAction.tab);
            return;
          }
          case 'open_camera': {
            setCinemaMode(false);
            setDirectAnswer(null);
            setWorkspaceLaunch({
              id: `launch_${Date.now()}`,
              workspace: 'camera_vision',
              subMode: 'live',
              prompt: voiceAction.prompt,
              autoExecute: true,
              attachments: [],
              createdAt: new Date().toISOString(),
            });
            setCurrentTab('camera_vision');
            setAssistantAnnouncement(voiceAction.announcement);
            audioService.playActivate();
            speakAssistantResponse(voiceAction.announcement);
            recordDirectHistory('Camera Studio');
            return;
          }
          case 'toggle_gestures': {
            visionControlService.updateSettings({ gesturesEnabled: voiceAction.enabled });
            setVisionSettings(visionControlService.getSettings());
            await handleToggleCamera(voiceAction.enabled);
            setAssistantAnnouncement(voiceAction.announcement);
            setDirectAnswer(voiceAction.announcement);
            speakAssistantResponse(voiceAction.announcement);
            recordDirectHistory('Hand Gestures');
            return;
          }
          case 'connect_phone': {
            setCinemaMode(false);
            setDirectAnswer(null);
            setWorkspaceLaunch({
              id: `launch_${Date.now()}`,
              workspace: 'phone_companion',
              subMode: 'pair',
              prompt: trimmed,
              autoExecute: true,
              attachments: [],
              createdAt: new Date().toISOString(),
            });
            setCurrentTab('phone_companion');
            setAssistantAnnouncement(voiceAction.announcement);
            audioService.playActivate();
            speakAssistantResponse(voiceAction.announcement);
            recordDirectHistory('Phone Companion');
            return;
          }
          case 'check_phone_battery': {
            setCinemaMode(false);
            try {
              const snap = await phoneCompanionApi.getSnapshot();
              const dev = snap.devices?.[0];
              if (dev && dev.connected && dev.telemetry?.batteryPercent !== null && dev.telemetry?.batteryPercent !== undefined) {
                const chargingLabel = dev.telemetry.isCharging ? 'charging' : 'on battery';
                const msg = `${dev.deviceName} is connected with ${dev.telemetry.batteryPercent}% battery (${chargingLabel}).`;
                setDirectAnswer(msg);
                setAssistantAnnouncement(msg);
                speakAssistantResponse(msg);
                recordDirectHistory('Phone Telemetry');
                return;
              }
              if (dev && !dev.connected) {
                const msg = `${dev.deviceName} was paired previously but is currently offline. Open Android Phone Companion to reconnect.`;
                setDirectAnswer(msg);
                setAssistantAnnouncement(msg);
                setCurrentTab('phone_companion');
                speakAssistantResponse(msg);
                recordDirectHistory('Phone Companion');
                return;
              }
            } catch {
              // Fall through to honest unpaired state below
            }
            const unpairedMsg = 'No Android phone is connected right now. Opening Phone Companion so you can scan the QR code.';
            setWorkspaceLaunch({
              id: `launch_${Date.now()}`,
              workspace: 'phone_companion',
              subMode: 'pair',
              prompt: trimmed,
              autoExecute: true,
              attachments: [],
              createdAt: new Date().toISOString(),
            });
            setCurrentTab('phone_companion');
            setAssistantAnnouncement(unpairedMsg);
            speakAssistantResponse(unpairedMsg);
            recordDirectHistory('Phone Companion');
            return;
          }
          case 'disconnect_phone': {
            try {
              const snap = await phoneCompanionApi.getSnapshot();
              const dev = snap.devices?.[0];
              if (!dev) {
                const msg = 'No Android phone is currently connected or paired.';
                setDirectAnswer(msg);
                setAssistantAnnouncement(msg);
                speakAssistantResponse(msg);
                return;
              }
              await phoneCompanionApi.unpairDevice(dev.id);
              setPairedPhoneCount(Math.max(0, snap.devices.length - 1));
              const msg = `Disconnected ${dev.deviceName} (${dev.deviceModel}) from SHEIKH AI.`;
              setDirectAnswer(msg);
              setAssistantAnnouncement(msg);
              audioService.playDeactivate();
              speakAssistantResponse(msg);
              recordDirectHistory('Phone Disconnected');
              return;
            } catch (err: any) {
              const errMsg = err?.message || 'Unable to disconnect paired phone right now.';
              setDirectAnswer(errMsg);
              speakAssistantResponse(errMsg);
              return;
            }
          }
          case 'find_phone': {
            try {
              const snap = await phoneCompanionApi.getSnapshot();
              const dev = snap.devices?.[0];
              if (!dev) {
                const msg = 'No Android phone is currently paired. Pair your phone first to ring or locate it.';
                setDirectAnswer(msg);
                setCurrentTab('phone_companion');
                speakAssistantResponse(msg);
                return;
              }
              if (!dev.permissions?.safeActions) {
                const msg = `${dev.deviceName} does not have safe actions enabled. Opening Phone Companion.`;
                setCurrentTab('phone_companion');
                setAssistantAnnouncement(msg);
                speakAssistantResponse(msg);
                return;
              }
              await phoneCompanionApi.queueSafeAction({
                deviceId: dev.id,
                actionType: 'find_phone',
                targetId: 'ring',
                label: 'Find My Phone Alert',
                approvedByUser: true,
              });
              const msg = `Sent a Find My Phone ring alert to ${dev.deviceName}.`;
              setDirectAnswer(msg);
              setAssistantAnnouncement(msg);
              audioService.playSuccess();
              speakAssistantResponse(msg);
              recordDirectHistory('Find My Phone');
              return;
            } catch (err: any) {
              const msg = err?.message || 'Could not reach Phone Companion bridge.';
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
              return;
            }
          }
          case 'show_connected_devices': {
            setCinemaMode(false);
            setDirectAnswer(null);
            setCurrentTab('status');
            recordDirectHistory('Connected Devices');
            runLiveDeviceDiagnostics(false)
              .then((report) => {
                const msg = `${report.summary.connectedOrAvailable} of ${report.summary.total} subsystems are connected or available right now.`;
                setAssistantAnnouncement(msg);
                speakAssistantResponse(msg);
              })
              .catch(() => {
                speakAssistantResponse('Opening real-time System Status and Connected Devices diagnostics.');
              });
            return;
          }
          case 'show_previous_task': {
            const prev = universalCommandHistory[0];
            const summary = prev
              ? `Your previous command was "${prev.command}"${prev.workspaceLabel ? ` (${prev.workspaceLabel})` : ''}, Sir.`
              : taskContext.lastSummary
              ? `Your last completed task summary: ${taskContext.lastSummary}`
              : 'You have not run any previous commands in this session yet, Sir.';
            setCurrentTab('command');
            setDirectAnswer(summary);
            setAssistantAnnouncement(summary);
            speakAssistantResponse(summary);
            return;
          }
          case 'open_owner_control': {
            setCinemaMode(false);
            setIsWorkspaceExpanded(false);
            setMasterControlSubTab('owner_authority');
            setCurrentTab('master_control');
            const msg = 'Opening Owner Control Mode, Sir.';
            setAssistantAnnouncement(msg);
            audioService.playActivate();
            speakAssistantResponse(msg);
            recordDirectHistory('Owner Control Mode');
            return;
          }
          case 'lock_system': {
            try {
              const res = await authorityApi.lock();
              setAuthorityStatus(res.status);
              browserVoiceInput.stop(false);
              visionControlService.stopCamera();
              audioService.playDeactivate();
              const msg = 'System locked, Sir.';
              setAssistantAnnouncement(msg);
              speakAssistantResponse(msg);
            } catch (err: any) {
              const msg = err?.message || 'Unable to lock system right now.';
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
            }
            return;
          }
          case 'restart_system': {
            try {
              const res = await authorityApi.restartRuntime();
              setAuthorityStatus(res.status);
              commandAbortRef.current?.abort();
              audioService.stopSpeaking();
              await Promise.all([refreshMasterControl(), refreshSystemStatus()]);
              setCurrentTab('command');
              const msg = 'SHEIKH AI systems restarted and ready, Sir.';
              setDirectAnswer(msg);
              setAssistantAnnouncement(msg);
              audioService.playSuccess();
              speakAssistantResponse(msg);
              recordDirectHistory('Soft Restart');
            } catch (err: any) {
              const msg = err?.message || 'Restart requires owner verification, Sir.';
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
            }
            return;
          }
          case 'emergency_stop': {
            commandAbortRef.current?.abort();
            abortControllerRef.current?.abort();
            audioService.stopSpeaking();
            browserVoiceInput.stop(false);
            visionControlService.stopCamera();
            setIsUniversalProcessing(false);
            setOrbState('idle');
            try {
              const res = await authorityApi.emergencyStop();
              setAuthorityStatus(res.status);
            } catch {}
            const msg = 'All active tasks halted, Sir.';
            setDirectAnswer(msg);
            setAssistantAnnouncement(msg);
            audioService.playDeactivate();
            speakAssistantResponse(msg);
            return;
          }
          case 'set_permission': {
            try {
              const res = await authorityApi.updatePermissions({
                [voiceAction.permission]: voiceAction.enabled,
              });
              setAuthorityStatus(res.status);
              if (voiceAction.permission === 'cameraAccess' && !voiceAction.enabled) {
                visionControlService.stopCamera();
                setVisionSettings(visionControlService.getSettings());
              }
              if (voiceAction.permission === 'microphoneAccess' && !voiceAction.enabled) {
                browserVoiceInput.stop(false);
              }
              setDirectAnswer(voiceAction.announcement);
              setAssistantAnnouncement(voiceAction.announcement);
              audioService.playSuccess();
              speakAssistantResponse(voiceAction.announcement);
              recordDirectHistory('Owner Permissions');
            } catch (err: any) {
              const msg = err?.message || 'Owner verification required to modify permissions, Sir.';
              setMasterControlSubTab('owner_authority');
              setCurrentTab('master_control');
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
            }
            return;
          }
          case 'open_update_center': {
            setCinemaMode(false);
            setMasterControlSubTab('updates');
            setCurrentTab('master_control');
            const pendingCount =
              authorityStatusRef.current?.updateProposals?.filter((p) => p.status === 'pending_approval').length || 0;
            const msg =
              pendingCount > 0
                ? `Opening Software Update Center, Sir. ${pendingCount} update ${pendingCount === 1 ? 'proposal is' : 'proposals are'} awaiting your approval.`
                : 'Opening Software Update Center, Sir. No pending updates require approval.';
            setAssistantAnnouncement(msg);
            audioService.playActivate();
            speakAssistantResponse(msg);
            recordDirectHistory('Software Update Center');
            return;
          }
          case 'propose_update': {
            setCinemaMode(false);
            setIsUniversalProcessing(true);
            setOrbState('thinking');
            try {
              const res = await authorityApi.proposeUpdate(voiceAction.requestText);
              setAuthorityStatus(res.status);
              setMasterControlSubTab('updates');
              setCurrentTab('master_control');
              const p = res.proposal;
              const msg = `Update prepared, Sir: ${p.title}. Risk tier: ${p.riskTier}. Please review and approve in the Update Center.`;
              setDirectAnswer(msg);
              setAssistantAnnouncement(msg);
              audioService.playSuccess();
              speakAssistantResponse(msg);
              recordDirectHistory('Update Proposal Staged');
            } catch (err: any) {
              const msg = err?.message || 'Unable to prepare update proposal, Sir.';
              setMasterControlSubTab('updates');
              setCurrentTab('master_control');
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
            } finally {
              setIsUniversalProcessing(false);
              setOrbState('idle');
            }
            return;
          }
          case 'apply_approved_update': {
            const proposals = authorityStatusRef.current?.updateProposals || [];
            const target = proposals.find((p) => p.status === 'pending_approval');
            if (!target) {
              const msg = 'No pending update proposal is currently awaiting approval, Sir.';
              setMasterControlSubTab('updates');
              setCurrentTab('master_control');
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
              return;
            }
            try {
              const res = await authorityApi.applyUpdate(target.id);
              setAuthorityStatus(res.status);
              setMasterControlSubTab('updates');
              setCurrentTab('master_control');
              const msg = `Update applied cleanly, Sir. Version ${res.status.currentVersion} is now active with backup ${res.proposal.backupId}.`;
              setDirectAnswer(msg);
              setAssistantAnnouncement(msg);
              audioService.playSuccess();
              speakAssistantResponse(msg);
              recordDirectHistory('Update Applied');
            } catch (err: any) {
              const msg = err?.message || 'Unable to apply update — owner verification may be required, Sir.';
              setMasterControlSubTab('updates');
              setCurrentTab('master_control');
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
            }
            return;
          }
          case 'undo_last_change': {
            const applied = (authorityStatusRef.current?.updateProposals || []).find(
              (p) => p.status === 'applied' && p.backupId
            );
            if (applied) {
              try {
                const res = await authorityApi.rollbackUpdate(applied.id);
                setAuthorityStatus(res.status);
                await refreshMasterControl();
                const msg = `Rolled back "${applied.title}" cleanly, Sir.`;
                setDirectAnswer(msg);
                setAssistantAnnouncement(msg);
                audioService.playSuccess();
                speakAssistantResponse(msg);
                recordDirectHistory('Rollback Complete');
                return;
              } catch (err: any) {
                const msg = err?.message || 'Rollback requires owner verification, Sir.';
                setDirectAnswer(msg);
                speakAssistantResponse(msg);
                return;
              }
            }
            try {
              await masterControlApi.undo();
              await refreshMasterControl();
              const msg = 'Reverted the last Master Control configuration change, Sir.';
              setDirectAnswer(msg);
              setAssistantAnnouncement(msg);
              audioService.playSuccess();
              speakAssistantResponse(msg);
              recordDirectHistory('Configuration Reverted');
            } catch {
              const msg = 'No applied update or reversible change found, Sir.';
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
            }
            return;
          }
          case 'show_system_activity': {
            setCinemaMode(false);
            setMasterControlSubTab('history');
            setCurrentTab('master_control');
            const msg = 'Opening recent system activity and audit ledger, Sir.';
            setAssistantAnnouncement(msg);
            audioService.playActivate();
            speakAssistantResponse(msg);
            recordDirectHistory('System Activity Ledger');
            return;
          }
          case 'authority_query': {
            try {
              const res = await authorityApi.queryAudit(voiceAction.query);
              setCurrentTab('command');
              setDirectAnswer(res.answer);
              setAssistantAnnouncement(res.answer);
              speakAssistantResponse(res.answer);
              recordDirectHistory('Authority Audit Query');
            } catch {
              const msg = 'Unable to read the authority ledger right now, Sir.';
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
            }
            return;
          }
          case 'change_personality': {
            const d = voiceAction.directive.toLowerCase();
            let nextTone: UserConfig['tone'] = userConfigRef.current.tone || 'executive';
            let nextMood: AIExpressionMood = aiMood;
            if (/\b(short|shorter|brief|concise|tactical)\b/.test(d)) nextTone = 'tactical';
            else if (/\b(creative|playful|expressive)\b/.test(d)) {
              nextTone = 'creative';
              nextMood = 'curious';
            } else if (/\b(executive|formal|professional)\b/.test(d)) {
              nextTone = 'executive';
              nextMood = 'confident';
            } else if (/\b(jarvis|detailed|thorough)\b/.test(d)) {
              nextTone = 'jarvis';
              nextMood = 'confident';
            } else if (/\b(calm|empathetic|warm)\b/.test(d)) nextMood = 'empathetic';
            else if (/\b(serious|focused)\b/.test(d)) nextMood = 'serious';
            const updated = db.setUserConfig({ tone: nextTone, aiMood: nextMood });
            setUserConfig(updated);
            setAiMood(nextMood);
            pushCrossDeviceDelta({ preferences: updated as unknown as Record<string, unknown> });
            const msg = `Personality tone set to ${nextTone} (${nextMood}), Sir.`;
            setDirectAnswer(msg);
            setAssistantAnnouncement(msg);
            audioService.playSuccess();
            speakAssistantResponse(msg);
            recordDirectHistory('AI Personality');
            return;
          }
          case 'change_voice_style': {
            const d = voiceAction.directive.toLowerCase();
            let speakingStyle: UserConfig['voiceSpeakingStyle'] = userConfigRef.current.voiceSpeakingStyle || 'professional';
            if (/\b(fast|faster|quick|quicker)\b/.test(d)) {
              const nextRate = Math.min(1.4, Number(((userConfigRef.current.voiceRate ?? 1.0) + 0.15).toFixed(2)));
              const updated = db.setUserConfig({ voiceRate: nextRate });
              setUserConfig(updated);
              const msg = `Voice pacing adjusted to ${nextRate}x, Sir.`;
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
              recordDirectHistory('Voice Speed');
              return;
            }
            if (/\b(slow|slower)\b/.test(d)) {
              const nextRate = Math.max(0.75, Number(((userConfigRef.current.voiceRate ?? 1.0) - 0.15).toFixed(2)));
              const updated = db.setUserConfig({ voiceRate: nextRate });
              setUserConfig(updated);
              const msg = `Voice pacing adjusted to ${nextRate}x, Sir.`;
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
              recordDirectHistory('Voice Speed');
              return;
            }
            if (/\b(warm|friendly|casual)\b/.test(d)) speakingStyle = 'casual';
            else if (/\b(calm|gentle|focused)\b/.test(d)) speakingStyle = 'focused';
            else if (/\b(crisp|executive|formal|professional)\b/.test(d)) speakingStyle = 'professional';
            const updated = db.setUserConfig({ voiceSpeakingStyle: speakingStyle });
            setUserConfig(updated);
            const msg = `Voice speaking style set to ${speakingStyle}, Sir.`;
            setDirectAnswer(msg);
            setAssistantAnnouncement(msg);
            speakAssistantResponse(msg);
            recordDirectHistory('Voice Style');
            return;
          }
          case 'memory_directive': {
            if (voiceAction.action === 'delete') {
              const current = db.getMemories();
              if (current.length > 0) {
                const target = current[0];
                db.deleteMemory(target.id);
                setMemories(db.getMemories());
                const msg = `Deleted your latest saved memory ("${target.title}"), Sir.`;
                setDirectAnswer(msg);
                setAssistantAnnouncement(msg);
                speakAssistantResponse(msg);
                recordDirectHistory('Memory Removed');
              } else {
                const msg = 'No local saved memories to remove, Sir.';
                setDirectAnswer(msg);
                speakAssistantResponse(msg);
              }
              return;
            }
            if (authorityStatusRef.current?.permissions?.memoryWrite === false) {
              const msg = 'Memory writing is disabled in Owner Permissions, Sir.';
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
              return;
            }
            const cleanMem = voiceAction.content.trim();
            if (cleanMem) {
              const nowIso = new Date().toISOString();
              db.saveMemory({
                id: `mem_${Date.now()}`,
                category: 'Preference',
                title: cleanMem.slice(0, 48),
                content: cleanMem,
                confidence: 1.0,
                createdAt: nowIso,
                lastAccessed: nowIso,
              });
              setMemories(db.getMemories());
              const msg = `Understood, Sir. I have saved that preference.`;
              setDirectAnswer(msg);
              setAssistantAnnouncement(msg);
              audioService.playSuccess();
              speakAssistantResponse(msg);
              recordDirectHistory('Preference Saved');
            }
            return;
          }
          case 'generate_daily_briefing': {
            setCinemaMode(false);
            setIsUniversalProcessing(true);
            setOrbState('thinking');
            setCurrentTab('automation');
            try {
              const res = await expansionApi.generateDailyBriefing();
              const msg = res.briefing.voiceSummary || res.briefing.headline;
              setDirectAnswer(res.briefing.markdown);
              setAssistantAnnouncement(res.briefing.headline);
              audioService.playSuccess();
              speakAssistantResponse(msg);
              recordDirectHistory('Daily Executive Briefing');
            } catch (err: any) {
              const errMsg = err?.message || 'Unable to generate Daily Executive Briefing right now, Sir.';
              setDirectAnswer(errMsg);
              speakAssistantResponse(errMsg);
            } finally {
              setIsUniversalProcessing(false);
              setOrbState('idle');
            }
            return;
          }
          case 'recall_query': {
            setCinemaMode(false);
            setIsUniversalProcessing(true);
            setOrbState('thinking');
            try {
              const res = await expansionApi.queryPerfectRecall(voiceAction.question);
              setCurrentTab('memory');
              setDirectAnswer(res.answer);
              setAssistantAnnouncement('Synthesized from Perfect Recall across your workspace.');
              audioService.playSuccess();
              speakAssistantResponse(res.answer);
              recordDirectHistory('Perfect Recall Query');
            } catch (err: any) {
              const errMsg = err?.message || 'Unable to query Perfect Recall right now, Sir.';
              setDirectAnswer(errMsg);
              speakAssistantResponse(errMsg);
            } finally {
              setIsUniversalProcessing(false);
              setOrbState('idle');
            }
            return;
          }
          case 'check_environment': {
            setCinemaMode(false);
            try {
              const env = await expansionApi.getEnvironmentContext({ city: voiceAction.city });
              const wxPart = env.weatherAvailable
                ? `In ${env.locationLabel}, it is ${env.weather.temperatureC}°C with ${env.weather.conditionLabel}.`
                : `Local bridge time is ${env.localTimeFormatted} (${env.timeOfDay}).`;
              const msg = `${wxPart} ${env.workload.activeContinuityTasks} background task(s) active and ${env.workload.pairedDevicesConnected} companion device(s) connected.`;
              setCurrentTab('smarthome');
              setDirectAnswer(msg);
              setAssistantAnnouncement(msg);
              audioService.playSuccess();
              speakAssistantResponse(msg);
              recordDirectHistory('Environment Intelligence');
            } catch {
              setCurrentTab('smarthome');
              const msg = 'Opening Environment Intelligence telemetry, Sir.';
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
            }
            return;
          }
          case 'apply_adaptive_environment': {
            setCinemaMode(false);
            try {
              const env = await expansionApi.getEnvironmentContext({ focusIntent: voiceAction.focusIntent });
              const rec = env.adaptiveRecommendation;
              setThemePreset(rec.suggestedThemePreset);
              setAiMood(rec.suggestedMood);
              updateCoreBrightness(rec.suggestedCoreBrightness);
              const updated = db.setUserConfig({ aiMood: rec.suggestedMood });
              setUserConfig(updated);
              const msg = `Adaptive Command Environment applied (${rec.suggestedThemePreset.replace(/_/g, ' ')}, ${rec.suggestedMood} core at ${Math.round(rec.suggestedCoreBrightness * 100)}%). ${rec.rationale}`;
              setDirectAnswer(msg);
              setAssistantAnnouncement(msg);
              setCompletionPulseKey((k) => k + 1);
              audioService.playSuccess();
              speakAssistantResponse(msg);
              recordDirectHistory('Adaptive Environment');
            } catch {
              const msg = 'Unable to apply Adaptive Command Environment right now, Sir.';
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
            }
            return;
          }
          case 'save_macro': {
            try {
              const res = await evolutionApi.saveVoiceMacro({
                name: voiceAction.name,
                steps: voiceAction.steps,
              });
              const msg = `Saved voice macro "${res.macro.name}" with ${res.macro.steps.length} step(s), Sir.`;
              setDirectAnswer(msg);
              setAssistantAnnouncement(msg);
              audioService.playSuccess();
              speakAssistantResponse(msg);
              recordDirectHistory(`Macro Saved: ${res.macro.name}`);
            } catch (err: any) {
              const msg = err?.message || 'Unable to save voice macro right now, Sir.';
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
            }
            return;
          }
          case 'run_macro': {
            try {
              const res = await evolutionApi.runVoiceMacroRecord(voiceAction.nameOrId);
              const msg = `Running voice macro "${res.macro.name}" (${res.macro.steps.length} step(s)), Sir.`;
              setDirectAnswer(msg);
              setAssistantAnnouncement(msg);
              audioService.playActivate();
              speakAssistantResponse(msg);
              recordDirectHistory(`Macro Run: ${res.macro.name}`);
              for (const step of res.macro.steps) {
                await universalCommandHandlerRef.current?.(step, [], 'voice');
              }
            } catch (err: any) {
              const msg = err?.message || `Voice macro "${voiceAction.nameOrId}" was not found, Sir.`;
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
            }
            return;
          }
          case 'reality_check': {
            setCinemaMode(false);
            setIsUniversalProcessing(true);
            setOrbState('thinking');
            try {
              const res = await evolutionApi.runRealityCheck(voiceAction.prompt);
              const r = res.result;
              const verdictText = `${r.verified ? 'Verified' : 'Needs caution'} (${r.confidence} confidence). ${r.primaryAnswer}\n\nIndependent Gemini Audit: ${r.verifierAudit}`;
              setDirectAnswer(verdictText);
              setAssistantAnnouncement(`Reality Check: ${r.verified ? 'Verified' : 'Needs caution'}`);
              audioService.playSuccess();
              speakAssistantResponse(`${r.verified ? 'Verified' : 'Needs caution'}, Sir. ${r.primaryAnswer}`);
              recordDirectHistory('Reality Check');
            } catch (err: any) {
              const msg = err?.message || 'Unable to run dual Gemini reality check right now, Sir.';
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
            } finally {
              setIsUniversalProcessing(false);
              setOrbState('idle');
            }
            return;
          }
          case 'earth_action': {
            if (voiceAction.action === 'reset_global') {
              setCurrentTab('command');
              setCinemaMode(false);
              handleReturnEarthGlobalView();
              const msg = 'Returned to full global Earth view, Sir.';
              setDirectAnswer(msg);
              speakAssistantResponse(msg);
              recordDirectHistory('Living Earth — Global View');
              return;
            }
            if (voiceAction.action === 'explore_location') {
              const targetQuery = voiceAction.query || trimmed;
              await handleExploreEarthLocation(targetQuery, true);
              recordDirectHistory(`Living Earth — ${targetQuery}`);
              return;
            }
            if (voiceAction.action === 'set_layer') {
              const targetLayer = voiceAction.layer || 'weather';
              const parsedCountries =
                targetLayer === 'analytics' ? parseAnalyticsCountriesFromText(voiceAction.query || trimmed) : null;
              if (parsedCountries) {
                setSelectedAnalyticsCountries(parsedCountries);
              }
              setCurrentTab('command');
              setCinemaMode(false);
              setIsWorkspaceExpanded(false);
              setEarthPanelOpen(true);
              setEarthActiveTab(targetLayer);
              if (targetLayer !== 'weather' && targetLayer !== 'location') {
                setEarthFocus(null);
              }
              const loaded = await loadEarthLayer(targetLayer, {
                force: Boolean(parsedCountries),
                countries: parsedCountries || undefined,
              });
              let spokenSummary = 'Living Earth intelligence layer active, Sir.';
              if (targetLayer === 'weather' && loaded.conditions) {
                const alertsCount = loaded.conditions.severeAlerts.length;
                const hubsCount = loaded.conditions.globalWeatherHubs.length;
                spokenSummary = `Displaying live global weather across ${hubsCount} hubs with ${alertsCount} active official alert${alertsCount === 1 ? '' : 's'}.`;
              } else if (targetLayer === 'earthquakes' && loaded.conditions) {
                spokenSummary = `Displaying ${loaded.conditions.earthquakes.length} recent USGS earthquakes and ${loaded.conditions.disasters.length} NASA EONET active events on Earth.`;
              } else if (targetLayer === 'satellites' && loaded.satellites) {
                spokenSummary = `Tracking ${loaded.satellites.satellites.length} public civilian satellites from WhereTheISS and CelesTrak in real time.`;
              } else if (targetLayer === 'news' && loaded.news) {
                spokenSummary = `Plotted ${loaded.news.articles.length} verified global news markers across Earth.`;
              } else if (targetLayer === 'analytics' && loaded.analytics) {
                const names = loaded.analytics.countries.map((c) => c.name).join(', ');
                spokenSummary = names
                  ? `Comparing official World Bank economic and population metrics for ${names}.`
                  : 'Global country analytics view open, Sir.';
              } else if (targetLayer === 'timespace') {
                spokenSummary = 'Time and Space telemetry active, showing real-time UTC solar subpoint and the astronomical day-night terminator.';
              }
              setDirectAnswer(spokenSummary);
              setAssistantAnnouncement(spokenSummary);
              audioService.playActivate();
              speakAssistantResponse(spokenSummary);
              recordDirectHistory(`Living Earth — ${targetLayer}`);
              return;
            }
            return;
          }
        }
      }
    }

    // Interrupt any ongoing TTS & stop microphone capture cleanly before PROCESSING
    if (audioService.getSpeaking() || audioService.isPaused()) {
      audioService.stopSpeaking();
    }
    browserVoiceInput.stopBargeInWatch();
    const snapVoiceStatus = browserVoiceInput.getSnapshot().status;
    if (snapVoiceStatus === 'listening' || snapVoiceStatus === 'speech_detected') {
      browserVoiceInput.stop(false);
    }

    // Immediate visual acknowledgement & Gemini processing stage
    setVoicePipelineError(null);
    setIsRespondingStream(false);
    setIsUniversalProcessing(true);
    setVoiceCommandStage('processing');
    setPendingConfirmation(null);
    setActiveAgentSteps([]);
    setOrbState('thinking');
    setAssistantAnnouncement(trimmed ? `Processing "${trimmed.slice(0, 68)}"...` : 'Analyzing attachment...');
    audioService.playClick();

    const userTurn = {
      id: `ut_${Date.now()}`,
      role: 'user' as const,
      text: trimmed || `Uploaded ${attachments.map((a) => a.name).join(', ')}`,
      timestamp: new Date().toISOString(),
      attachments: attachments.map((a) => ({ name: a.name, kind: a.kind })),
    };

    const executeResolvedPlan = async (plan: UniversalRoutePlan, authToken: string | null) => {
      if (plan.avatarMood) setAiMood(plan.avatarMood);
      setAssistantAnnouncement(plan.assistantAnnouncement || null);
      setFollowUpSuggestions(plan.followUpSuggestions || []);

      if (trimmed) {
        setUniversalCommandHistory((prev) => [
          {
            id: `uch_${Date.now()}`,
            command: trimmed,
            workspaceLabel: plan.workspaceTitle || null,
            timestamp: new Date().toISOString(),
          },
          ...prev.filter((item) => item.command.toLowerCase() !== trimmed.toLowerCase()).slice(0, 15),
        ]);
      }

      // 1. Confirmation-gated proactive / monitoring actions
      if (plan.needsConfirmation) {
        setPendingConfirmation(plan);
        setDirectAnswer(null);
        setCurrentTab('command');
        setTaskContext((prev) => ({
          ...prev,
          activeTopic: String(plan.extractedParams?.topic || prev.activeTopic || trimmed),
          turns: [
            ...prev.turns.slice(-10),
            userTurn,
            {
              id: `at_${Date.now()}`,
              role: 'assistant',
              text: plan.assistantAnnouncement,
              timestamp: new Date().toISOString(),
            },
          ],
        }));
        const willSpeak = speakAssistantResponse(plan.confirmationPrompt || plan.assistantAnnouncement || '');
        if (!willSpeak) setOrbState('idle');
        return;
      }

      // 2. Self-customization / Master Control directives (theme, cinematic mode, animation intensity, motion)
      if (plan.intentType === 'master_control') {
        const appearanceHit = applyVoiceAppearanceDirective(trimmed, (patch) => {
          const updated = db.setUserConfig(patch);
          setUserConfig(updated);
          if (patch.aiMood) setAiMood(patch.aiMood);
        });
        if (appearanceHit.matched) {
          const spokenSummary = appearanceHit.summary || 'Interface customization applied.';
          setDirectAnswer(`**Applied Customization:** ${spokenSummary}`);
          setCurrentTab('command');
          setCompletionPulseKey((k) => k + 1);
          audioService.playSuccess();
          const willSpeak = speakAssistantResponse(spokenSummary);
          if (!willSpeak) flashTransientOrbState('celebrating', 1500);
          return;
        }
        try {
          const mcRes = await masterControlApi.executeCommand(trimmed);
          await refreshMasterControl();
          const spokenSummary = mcRes.summary || 'Configuration updated.';
          if (mcRes.requiresApproval) {
            setCurrentTab('master_control');
            setDirectAnswer(`**Master Control Proposal:** ${spokenSummary}`);
          } else {
            setDirectAnswer(`**Master Control Applied:** ${spokenSummary}`);
            setCurrentTab(mcRes.navigateTo || 'command');
          }
          setCompletionPulseKey((k) => k + 1);
          audioService.playSuccess();
          const willSpeak = speakAssistantResponse(spokenSummary);
          if (!willSpeak) flashTransientOrbState('celebrating', 1500);
          return;
        } catch {
          setCurrentTab('master_control');
          const willSpeak = speakAssistantResponse('Opening Master Control Studio.');
          if (!willSpeak) setOrbState('idle');
          return;
        }
      }

      // 3. Direct inline answers (greetings, knowledge, briefings, weather, follow-ups) — speak full response aloud
      if (plan.intentType === 'direct_answer' || !plan.targetWorkspace) {
        const answerText = plan.directAnswer || plan.assistantAnnouncement || 'Done.';
        setDirectAnswer(answerText);
        setCurrentTab('command');
        setTaskContext((prev) => ({
          ...prev,
          lastSummary: answerText.slice(0, 360),
          turns: [
            ...prev.turns.slice(-10),
            userTurn,
            { id: `at_${Date.now()}`, role: 'assistant', text: answerText, timestamp: new Date().toISOString() },
          ],
        }));
        setCompletionPulseKey((k) => k + 1);
        const willSpeak = speakAssistantResponse(answerText);
        if (!willSpeak) {
          flashTransientOrbState('celebrating', 1300);
        }
        return;
      }

      // 4. Multi-Agent Orchestrated Workflows (real sequential Gemini agents streamed live)
      if (plan.intentType === 'multi_agent_workflow') {
        setDirectAnswer(null);
        setCurrentTab('command');
        setOrbState('executing');
        const workflowKind = String(plan.extractedParams?.workflowKind || 'research_to_presentation');
        const topic = String(plan.extractedParams?.topic || plan.resolvedPrompt || trimmed);

        await universalCommandApi.orchestrateStream(
          {
            prompt: plan.resolvedPrompt || trimmed,
            topic,
            workflowKind,
            authToken,
          },
          {
            onAgentStep: (step) => {
              setActiveAgentSteps((prev) => {
                const idx = prev.findIndex((s) => s.id === step.id);
                if (idx >= 0) {
                  const copy = [...prev];
                  copy[idx] = step;
                  return copy;
                }
                return [...prev, step];
              });
            },
            onResult: (result) => {
              const targetTab = (result.targetWorkspace || plan.targetWorkspace || 'research') as NavigationTab;
              setWorkspaceLaunch({
                id: `launch_${Date.now()}`,
                workspace: targetTab,
                subMode: result.workspaceSubMode || plan.workspaceSubMode || null,
                prompt: topic,
                autoExecute: false,
                attachments,
                preloadedDeck: result.presentationDeck || null,
                preloadedResearch: result.researchReport || null,
                extractedParams: plan.extractedParams,
                createdAt: new Date().toISOString(),
              });
              setTaskContext((prev) => ({
                ...prev,
                activeTopic: topic,
                activeWorkspace: targetTab,
                activeSubMode: result.workspaceSubMode || plan.workspaceSubMode || null,
                lastSummary: result.summary || prev.lastSummary,
                lastArtifactTitle: result.presentationDeck?.title || result.researchReport?.topic || topic,
                lastArtifactKind: result.presentationDeck ? 'presentation' : 'research',
                turns: [
                  ...prev.turns.slice(-10),
                  userTurn,
                  {
                    id: `at_${Date.now()}`,
                    role: 'assistant',
                    text: plan.assistantAnnouncement,
                    timestamp: new Date().toISOString(),
                    workspaceOpened: targetTab,
                  },
                ],
              }));
              setCurrentTab(targetTab);
              setCompletionPulseKey((k) => k + 1);
              audioService.playSuccess();
              const willSpeak = speakAssistantResponse(
                result.summary || plan.assistantAnnouncement || `Completed multi-agent workflow for ${topic}.`
              );
              if (!willSpeak) flashTransientOrbState('celebrating', 1500);
            },
            onError: (errMsg) => {
              const errNotice = `Multi-agent workflow encountered an issue: ${errMsg}`;
              setDirectAnswer(errNotice);
              audioService.playAlert();
              flashTransientOrbState('error', 3200);
              speakAssistantResponse(errNotice);
            },
            onDone: () => {
              if (!audioService.getSpeaking()) {
                setOrbState((prev) => (prev === 'executing' ? 'idle' : prev));
              }
            },
          }
        );
        return;
      }

      // 5. Dedicated Visual Workspace Auto-Launch (or return to main command center)
      const targetTab = plan.targetWorkspace as NavigationTab;
      if (targetTab === 'command') {
        const returnMsg = plan.assistantAnnouncement || 'Returned to the main SHEIKH AI command center.';
        setCurrentTab('command');
        setIsWorkspaceExpanded(false);
        setDirectAnswer(returnMsg);
        setCompletionPulseKey((k) => k + 1);
        audioService.playSuccess();
        const willSpeak = speakAssistantResponse(returnMsg);
        if (!willSpeak) flashTransientOrbState('celebrating', 1300);
        return;
      }

      setDirectAnswer(null);
      if (targetTab === 'search') {
        setUniversalSearchQuery(plan.resolvedPrompt || trimmed);
      }
      setWorkspaceLaunch({
        id: `launch_${Date.now()}`,
        workspace: targetTab,
        subMode: plan.workspaceSubMode || null,
        prompt: plan.resolvedPrompt || trimmed,
        autoExecute: plan.autoExecute !== false,
        attachments,
        extractedParams: plan.extractedParams,
        createdAt: new Date().toISOString(),
      });
      const resolvedTopic = String(
        plan.extractedParams?.query || plan.extractedParams?.topic || plan.resolvedPrompt || trimmed
      ).slice(0, 90);
      setTaskContext((prev) => ({
        ...prev,
        activeTopic:
          plan.extractedParams?.galleryAction && plan.extractedParams.galleryAction !== 'search'
            ? prev.activeTopic || resolvedTopic
            : resolvedTopic,
        activeWorkspace: targetTab,
        activeSubMode: plan.workspaceSubMode || null,
        lastArtifactKind:
          targetTab === 'media_hub' && plan.workspaceSubMode === 'images'
            ? 'image'
            : targetTab === 'media_hub' && plan.workspaceSubMode === 'videos'
            ? 'video'
            : prev.lastArtifactKind,
        turns: [
          ...prev.turns.slice(-10),
          userTurn,
          {
            id: `at_${Date.now()}`,
            role: 'assistant',
            text: plan.assistantAnnouncement,
            timestamp: new Date().toISOString(),
            workspaceOpened: targetTab,
          },
        ],
      }));
      setCurrentTab(targetTab);
      setCompletionPulseKey((k) => k + 1);
      audioService.playActivate();
      if (plan.assistantAnnouncement && plan.workspaceSubMode !== 'audio') {
        const willSpeak = speakAssistantResponse(plan.assistantAnnouncement);
        if (!willSpeak) flashTransientOrbState('celebrating', 1300);
      } else {
        flashTransientOrbState('celebrating', 1300);
      }
    };

    try {
      const authToken = user
        ? await Promise.race([
            getIdToken().catch(() => null),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 450)),
          ])
        : null;
      const clientInitMs = Math.max(0, Math.round(performance.now() - cmdEntryMs));
      let streamSpeechGenId: number | null = null;
      let receivedStreamedSentence = false;
      let firstChunkRenderMeasured = false;
      let resolvedPlan: UniversalRoutePlan | null = null;
      let detectedStreamLang: VoiceLanguageCode =
        activeLanguageRef.current !== 'auto'
          ? activeLanguageRef.current
          : userConfigRef.current.voiceLanguage || 'en';

      const ensureStreamSpeechStarted = (overrideLang?: VoiceLanguageCode) => {
        if (overrideLang) detectedStreamLang = overrideLang;
        if (streamSpeechGenId !== null) {
          if (overrideLang) {
            audioService.setStreamLanguage(streamSpeechGenId, overrideLang);
          }
          return streamSpeechGenId;
        }
        const cfg = userConfigRef.current;
        if (!cfg.autoSpeakResponse || audioService.isMuted()) return null;
        const voiceSnap = browserVoiceInput.getSnapshot();
        if (voiceSnap.status === 'listening' || voiceSnap.status === 'speech_detected') {
          browserVoiceInput.stop(false);
        }
        streamSpeechGenId = audioService.beginStreamSpeechSession({
          voiceName: cfg.liveVoiceName || 'Charon',
          speakingStyle: cfg.voiceSpeakingStyle || 'professional',
          mood: aiMood,
          language: detectedStreamLang,
          rate: cfg.voiceRate ?? 1.0,
          pitch: cfg.voicePitch ?? 0.95,
          volume: cfg.voiceOutputVolume ?? 0.9,
          voiceUri: cfg.selectedVoiceUri || undefined,
          preferBrowserVoice: Boolean(cfg.selectedVoiceUri),
        });
        return streamSpeechGenId;
      };

      await universalCommandApi.streamCommand(
        {
          command: trimmed,
          attachments,
          activeContext: taskContextRef.current,
          authToken,
          signal: controller.signal,
          commandId: cmdId,
          clientInitMs,
        },
        {
          onMeta: (meta) => {
            if (meta.detectedLanguage) {
              detectedStreamLang = meta.detectedLanguage;
              if (streamSpeechGenId !== null) {
                audioService.setStreamLanguage(streamSpeechGenId, meta.detectedLanguage);
              }
            }
          },
          onPlan: (plan, metrics) => {
            resolvedPlan = plan;
            setVoiceCommandStage('processing');
            setLastLatencyMetrics(metrics);
          },
          onChunk: (_delta, accumulated, firstTokenMs) => {
            const renderT0 = !firstChunkRenderMeasured ? performance.now() : 0;
            setIsRespondingStream(true);
            setVoiceCommandStage('processing');
            setDirectAnswer(accumulated);
            setCurrentTab('command');
            setAssistantAnnouncement(null);
            setLastLatencyMetrics({
              firstTokenMs,
              totalMs: firstTokenMs,
              mode: 'streamed_answer',
            });
            if (!firstChunkRenderMeasured) {
              firstChunkRenderMeasured = true;
              window.requestAnimationFrame(() => {
                voiceDiagnosticsStore.updateMetrics({
                  renderMs: Math.max(1, Math.round(performance.now() - renderT0)),
                });
              });
            }
            ensureStreamSpeechStarted();
          },
          onSentence: (sentence, _idx, sentenceLang) => {
            const genId = ensureStreamSpeechStarted(sentenceLang);
            if (genId !== null) {
              receivedStreamedSentence = true;
              audioService.enqueueStreamSegment(genId, sentence, sentenceLang || detectedStreamLang);
            }
          },
          onComplete: (fullText, metrics, followUps, finalLang) => {
            setIsRespondingStream(false);
            setVoiceCommandStage('idle');
            if (finalLang) detectedStreamLang = finalLang;
            const answerText = (fullText || '').trim();
            setLastLatencyMetrics(metrics);
            if (followUps.length > 0) setFollowUpSuggestions(followUps);
            if (answerText) {
              setDirectAnswer(answerText);
              setCurrentTab('command');
              setAssistantAnnouncement(null);
              if (trimmed) {
                setUniversalCommandHistory((prev) => [
                  {
                    id: `uch_${Date.now()}`,
                    command: trimmed,
                    workspaceLabel: 'Direct Answer',
                    timestamp: new Date().toISOString(),
                  },
                  ...prev.filter((item) => item.command.toLowerCase() !== trimmed.toLowerCase()).slice(0, 15),
                ]);
              }
              setTaskContext((prev) => ({
                ...prev,
                lastSummary: answerText.slice(0, 220),
                turns: [
                  ...prev.turns.slice(-6),
                  userTurn,
                  { id: `at_${Date.now()}`, role: 'assistant', text: answerText.slice(0, 260), timestamp: new Date().toISOString() },
                ],
              }));
              setCompletionPulseKey((k) => k + 1);
              if (streamSpeechGenId !== null && receivedStreamedSentence) {
                audioService.endStreamSpeechSession(streamSpeechGenId);
              } else {
                const willSpeak = speakAssistantResponse(answerText, { language: detectedStreamLang });
                if (!willSpeak) flashTransientOrbState('celebrating', 1300);
              }
            } else if (streamSpeechGenId !== null) {
              audioService.endStreamSpeechSession(streamSpeechGenId);
            }
          },
          onError: (errMsg) => {
            setIsRespondingStream(false);
            setVoicePipelineError(errMsg);
            throw new Error(errMsg);
          },
        }
      );

      if (resolvedPlan && !controller.signal.aborted) {
        await executeResolvedPlan(resolvedPlan, authToken);
      }
    } catch (err: any) {
      setIsRespondingStream(false);
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        return;
      }
      const errDetail = err?.message || 'Unexpected error';
      voiceDiagnosticsStore.record({
        event: 'error',
        stage: 'ERROR',
        commandId: cmdId,
        detail: errDetail,
        isError: true,
      });
      const errText = `I couldn't process that command right now: ${errDetail}.`;
      setVoicePipelineError(errDetail);
      setDirectAnswer(errText);
      setAssistantAnnouncement(null);
      audioService.playAlert();
      flashTransientOrbState('error', 3200);
      speakAssistantResponse(errText);
    } finally {
      if (commandAbortRef.current === controller) {
        commandAbortRef.current = null;
      }
      setVoiceCommandStage('idle');
      setIsRespondingStream(false);
      setIsUniversalProcessing(false);
      setOrbState((prev) => (prev === 'thinking' || prev === 'executing' ? 'idle' : prev));
    }
    } finally {
      setVoiceCommandStage('idle');
      setOrbState((prev) => (prev === 'thinking' || prev === 'executing' ? 'idle' : prev));
      if (commandAbortRef.current === controller) {
        commandAbortRef.current = null;
      }
      // Guarantee return to LISTENING after voice commands even if autoSpeakResponse is off, muted, or TTS did not engage
      if (
        source === 'voice' &&
        autoListenRef.current &&
        (voiceModeRef.current === 'auto_listen' || voiceModeRef.current === 'wake_word') &&
        !speechInterruptedManuallyRef.current
      ) {
        window.setTimeout(() => {
          const diagStatus = audioService.getDiagnostic().status;
          const isSpeakingOrSynthesizing =
            audioService.getSpeaking() || diagStatus === 'synthesizing' || diagStatus === 'speaking';
          if (
            !isSpeakingOrSynthesizing &&
            !audioService.isPaused() &&
            !speechInterruptedManuallyRef.current &&
            autoListenRef.current &&
            (voiceModeRef.current === 'auto_listen' || voiceModeRef.current === 'wake_word') &&
            browserVoiceInput.getSnapshot().status === 'idle' &&
            liveAudioService.getState().status === 'disconnected'
          ) {
            startListeningWithModeRef.current?.();
          }
        }, 500);
      }
    }
  };

  const universalCommandHandlerRef = useRef<typeof handleUniversalCommand | null>(null);
  useEffect(() => {
    universalCommandHandlerRef.current = handleUniversalCommand;
  });

  const handleConfirmUniversalAction = async (plan: UniversalRoutePlan) => {
    setPendingConfirmation(null);
    const action = plan.confirmationAction;
    const topic = action?.topic || taskContext.activeTopic || 'Active Topic';
    const targetTab = action?.targetWorkspace || 'automation';

    if (!action) {
      setCurrentTab(targetTab);
      return;
    }

    const token = user ? await getIdToken().catch(() => null) : null;
    if (!token) {
      const authMsg =
        'Persistent background automations, reminders, and monitors run on the server and require Google Sign-In. Opening Automation Studio so you can sign in and activate this securely.';
      pushNotification('Sign-In Required for Background Automation', authMsg, 'alert');
      setDirectAnswer(authMsg);
      speakAssistantResponse(authMsg);
      setCurrentTab('automation');
      return;
    }

    const userTimezone = (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      } catch {
        return 'UTC';
      }
    })();

    setIsUniversalProcessing(true);
    setOrbState('thinking');

    try {
      let summaryText = '';

      if (action.type === 'create_reminder') {
        const nl = action.naturalLanguage || plan.resolvedPrompt || topic;
        const created = await proactiveApi.createReminder(token, {
          naturalLanguage: nl,
          timezone: userTimezone,
        });
        const nextWhen = created.nextTriggerAt ? new Date(created.nextTriggerAt).toLocaleString() : 'scheduled';
        summaryText = `Reminder **${created.title}** is now active on the server (${created.scheduleLabel}; next alert: ${nextWhen}).`;
        pushNotification('Reminder Scheduled', `${created.title} (${created.scheduleLabel})`, 'success');
      } else if (action.type === 'create_monitor' && action.url) {
        const intervalMin = Math.max(5, Number(action.pollingIntervalMinutes) || 60);
        const monitor = await proactiveApi.addMonitor(token, {
          url: action.url,
          pollingEnabled: true,
          pollingIntervalMinutes: intervalMin,
          respectRobots: true,
        });
        summaryText = `Website monitor activated for **${monitor.url}** (polling every ${monitor.pollingIntervalMinutes} minutes with robots.txt safety checks).`;
        pushNotification('Website Monitor Active', `${monitor.url} (${monitor.pollingIntervalMinutes}m interval)`, 'success');
      } else if (action.type === 'create_workflow') {
        let spec = action.workflowSpec;
        if (!spec) {
          const compiled = await proactiveApi.compileWorkflow(token, plan.resolvedPrompt || topic);
          spec = compiled.blueprint;
        }
        const wf = await proactiveApi.createWorkflow(token, {
          name: spec.name,
          description: spec.description,
          triggerType: spec.triggerType,
          triggerConfig: spec.triggerConfig || {},
          conditionType: spec.conditionType,
          conditionConfig: spec.conditionConfig || {},
          actionType: spec.actionType,
          actionConfig: spec.actionConfig || {},
          requiresApproval: Boolean(spec.requiresApproval || spec.actionType === 'prepare_draft'),
          externalPermissionGranted: Boolean(spec.externalPermissionGranted || spec.actionType !== 'prepare_draft'),
        });
        summaryText = `Automation workflow **${wf.name}** is now active (${wf.triggerType} → ${wf.conditionType} → ${wf.actionType}).`;
        pushNotification('Workflow Activated', `${wf.name} (${wf.triggerType} → ${wf.actionType})`, 'success');
      } else if (action.type === 'pause_all_automations') {
        const counts = await proactiveApi.pauseAllAutomations(token);
        const total =
          counts.pausedJobs + counts.pausedReminders + counts.pausedWorkflows + counts.pausedMonitors;
        summaryText = `Paused **${total}** active automations (${counts.pausedJobs} jobs, ${counts.pausedReminders} reminders, ${counts.pausedWorkflows} workflows, ${counts.pausedMonitors} monitors).`;
        pushNotification('All Automations Paused', summaryText.replace(/\*\*/g, ''), 'info');
      } else if (action.type === 'resume_all_automations') {
        const counts = await proactiveApi.resumeAllAutomations(token);
        const total =
          counts.resumedJobs + counts.resumedReminders + counts.resumedWorkflows + counts.resumedMonitors;
        summaryText = `Resumed **${total}** paused automations (${counts.resumedJobs} jobs, ${counts.resumedReminders} reminders, ${counts.resumedWorkflows} workflows, ${counts.resumedMonitors} monitors).`;
        pushNotification('All Automations Resumed', summaryText.replace(/\*\*/g, ''), 'success');
      } else if (action.type === 'generate_briefing') {
        const bType = action.briefingType || 'morning';
        const briefing = await proactiveApi.generateBriefing(token, bType, {
          googleAccessToken: workspaceAccessToken,
          timezone: userTimezone,
        });
        const firstLine = (briefing.summaryMarkdown || '').split('\n').find((l) => l.trim().length > 0) || `${bType} briefing ready.`;
        summaryText = `Generated your **${bType} executive briefing**: ${firstLine.replace(/^#+\s*/, '')}`;
        pushNotification('Briefing Generated', `${bType.toUpperCase()} briefing saved on server.`, 'success');
      } else {
        // monitor_topic or schedule_job → persistent server background research/monitoring job
        const scheduleType = action.scheduleType || 'daily';
        const scheduleConfig =
          action.scheduleConfig ||
          (scheduleType === 'interval' ? { intervalMinutes: 360 } : { timeOfDay: '09:00' });
        const job = await proactiveApi.createJob(token, {
          title: `Monitor: ${topic}`,
          description: plan.resolvedPrompt || `Automated proactive research & updates on ${topic}`,
          jobType: 'research',
          scheduleType,
          scheduleConfig,
          timezone: userTimezone,
        });
        const nextRun = job.nextRunAt ? new Date(job.nextRunAt).toLocaleString() : 'scheduled';
        summaryText = `Background job **${job.title}** is now active on the server (${job.scheduleType}; next run: ${nextRun}).`;
        pushNotification('Background Job Activated', `${job.title} — next run ${nextRun}`, 'success');
      }

      audioService.playSuccess();
      setDirectAnswer(summaryText);
      speakAssistantResponse(summaryText.replace(/\*\*/g, ''));
      setCurrentTab(targetTab);
    } catch (err: any) {
      const errMsg = `Could not activate automation: ${err?.message || 'Server error'}.`;
      audioService.playAlert();
      pushNotification('Automation Failed', errMsg, 'alert');
      setDirectAnswer(errMsg);
      speakAssistantResponse(errMsg);
    } finally {
      setIsUniversalProcessing(false);
      setOrbState('idle');
    }
  };

  const handleConfirmUniversalActionRef = useRef<typeof handleConfirmUniversalAction | null>(null);
  useEffect(() => {
    handleConfirmUniversalActionRef.current = handleConfirmUniversalAction;
  });
  useEffect(() => {
    pendingConfirmationRef.current = pendingConfirmation;
  }, [pendingConfirmation]);

  const handleResetUniversalContext = () => {
    setTaskContext({
      activeTopic: null,
      activeWorkspace: null,
      activeSubMode: null,
      lastSummary: null,
      lastArtifactTitle: null,
      lastArtifactKind: null,
      turns: [],
    });
    setFollowUpSuggestions([]);
    setDirectAnswer(null);
    setActiveAgentSteps([]);
    setPendingConfirmation(null);
  };

  return (
    <div className="relative flex h-dvh w-screen bg-[#010207] text-[var(--sheikh-text)] overflow-hidden font-sans transition-colors duration-300">
      {/* Subtle Midnight Blue Atmospheric Backdrop */}
      <div
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          filter: `brightness(${appearance.brightness || 100}%)`,
          backgroundColor: 'var(--sheikh-bg)',
        }}
      >
        {appearance.customWallpaperUrl && (
          <div
            className="absolute inset-0 bg-cover bg-center opacity-20"
            style={{ backgroundImage: `url("${appearance.customWallpaperUrl}")` }}
          />
        )}
      </div>

      {/* Collapsible On-Demand Navigation Drawer (Closed by Default; Hidden in Pure Core Cinema Mode) */}
      {!(cinemaMode && currentTab === 'command') && (
        <Sidebar
          currentTab={currentTab}
          onSelectTab={(tab) => {
            setCurrentTab(tab);
            setIsWorkspaceExpanded(false);
          }}
          conversations={conversations}
          activeConversationId={activeConversationId}
          onSelectConversation={(id) => {
            setActiveConversationId(id);
            setStreamError(null);
            setStreamPhase('idle');
          }}
          onNewConversation={handleNewConversation}
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          masterControlState={masterControlState}
          customAgentsCount={customAgents.length}
        />
      )}

      {/* Foreground App Shell */}
      <div className="relative z-10 flex-1 flex flex-col h-dvh min-w-0 overflow-hidden">
        {/* Minimal Spaceship Bridge Top Bar (Hidden cleanly in Pure Core Cinema Mode) */}
        {!(cinemaMode && currentTab === 'command') && (
          <HeaderHUD
            userConfig={userConfig}
            aiMood={aiMood}
            notifications={mergedNotifications}
            onOpenNotifications={() => setIsNotificationsOpen(true)}
            isListening={isListening}
            onToggleVoice={handleToggleVoice}
            onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
            isMobileMenuOpen={isMobileMenuOpen}
            onNavigate={(tab) => {
              setCurrentTab(tab);
              if (tab === 'command') setIsWorkspaceExpanded(false);
            }}
            authUser={user}
            onSignIn={signInWithGoogle}
            pendingMemoryCount={pendingVaultMemories.length}
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            syncVersion={syncVersion || undefined}
            isSyncingNow={isSyncingNow}
            queuedSyncCount={queuedSyncCount}
            systemStatus={systemStatus}
            systemStatusLoading={systemStatusLoading}
            systemStatusError={systemStatusError}
            activeWorkspaceLabel={activeWorkspaceLabel}
            isWorkspaceExpanded={isWorkspaceExpanded}
            onToggleWorkspaceExpand={() => setIsWorkspaceExpanded((prev) => !prev)}
            onCloseWorkspace={() => {
              setCurrentTab('command');
              setIsWorkspaceExpanded(false);
            }}
            isSystemLocked={Boolean(authorityStatus?.isLocked)}
            pendingUpdatesCount={
              authorityStatus?.updateProposals?.filter((p) => p.status === 'pending_approval').length || 0
            }
            onOpenOwnerControl={() => {
              setMasterControlSubTab('owner_authority');
              setCurrentTab('master_control');
            }}
            currentTab={currentTab}
            geminiOnline={commandHealth ? commandHealth.gemini.configured : undefined}
            voicePipelineState={voicePipelineState}
            isProcessing={isUniversalProcessing}
            isFullscreen={isFullscreen}
            onToggleFullscreen={handleToggleFullscreen}
          />
        )}

        {!(cinemaMode && currentTab === 'command') && (
          <OfflineIndicatorBanner queuedSyncCount={queuedSyncCount} syncingNow={isSyncingNow} />
        )}

        {gmpQuotaExceeded && (
          <div
            role="alert"
            className="sticky top-0 z-50 px-4 py-2 bg-amber-950/95 border-b border-amber-500/40 text-amber-100 text-xs flex flex-wrap items-center justify-between gap-3"
          >
            <span>
              Google Maps Platform free-tier demo quota limit reached for this session. Link a billing-enabled key for higher limits.
            </span>
            <button
              type="button"
              onClick={() => setGmpQuotaExceeded(false)}
              className="px-2 py-0.5 rounded bg-amber-900/70 hover:bg-amber-800 text-amber-200 text-[11px] font-mono"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Dynamic Center Stage: Full-Bleed 3D Neon Command Core OR Dynamically Opened Visual Workspace */}
        <main
          className={`flex-1 min-h-0 ${
            currentTab === 'command'
              ? 'overflow-hidden p-0'
              : `overflow-y-auto px-2.5 sm:px-6 ${isWorkspaceExpanded ? 'max-w-none' : 'max-w-[1440px] mx-auto w-full'} py-3 sm:py-6 animate-in fade-in duration-200`
          }`}
        >
          {/* Honest Speech Output Diagnostics Banner (shown only when browser blocks audio or playback errors) */}
          {currentTab !== 'command' &&
            speechDiagnostic &&
            (speechDiagnostic.status === 'blocked' || speechDiagnostic.status === 'error') &&
            speechDiagnostic.message && (
              <div className="mb-3">
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-amber-950/75 border border-amber-400/40 text-xs text-amber-100"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle size={14} className="text-amber-300 shrink-0" />
                    <span className="truncate">{speechDiagnostic.message}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {speechDiagnostic.canReplay && (
                      <button
                        type="button"
                        onClick={handleReplaySpeech}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-100 font-medium"
                      >
                        <Play size={11} />
                        <span>Enable Audio</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => audioService.clearDiagnostic()}
                      className="p-1 text-amber-200/80 hover:text-white"
                      aria-label="Dismiss speech diagnostic"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              </div>
            )}

          <Suspense
            fallback={
              <div className="p-8 rounded-2xl bg-[#061226] border border-sky-400/20 text-xs font-mono text-sky-300">
                Opening workspace...
              </div>
            }
          >
          {currentTab === 'command' && (
            <UniversalCommandHub
              userConfig={userConfig}
              orbState={orbState}
              aiMood={aiMood}
              audioLevel={activeOrbAudioLevel}
              frequencyData={activeOrbFrequencyData}
              isListening={isListening}
              isProcessing={isUniversalProcessing}
              assistantAnnouncement={assistantAnnouncement}
              directAnswer={directAnswer}
              onDismissDirectAnswer={() => setDirectAnswer(null)}
              onSpeakText={(txt) => speakAssistantResponse(txt, { force: true })}
              activeAgentSteps={activeAgentSteps}
              pendingConfirmation={pendingConfirmation}
              onConfirmAction={handleConfirmUniversalAction}
              onCancelConfirmation={() => setPendingConfirmation(null)}
              onQuickPrompt={(prompt) => handleUniversalCommand(prompt, [])}
              systemStatus={systemStatus}
              tasks={tasks}
              onToggleTask={(taskId) => {
                const target = tasks.find((t) => t.id === taskId);
                if (!target) return;
                const updated: TaskItem = {
                  ...target,
                  status: target.status === 'completed' ? 'in_progress' : 'completed',
                };
                db.saveTask(updated);
                const next = db.getTasks();
                setTasks(next);
                pushCrossDeviceDelta({ tasks: next as unknown as Array<Record<string, unknown>> });
              }}
              commandHistory={universalCommandHistory}
              onNavigateWorkspace={(tab) => {
                setCurrentTab(tab);
                setIsWorkspaceExpanded(false);
              }}
              onSaveAnswerToMemory={async (text) => {
                const snippet = text.replace(/\*\*/g, '').slice(0, 600);
                if (user) {
                  try {
                    const token = await getIdToken();
                    if (token) {
                      await memoryApi.createMemory(token, {
                        memoryType: 'semantic',
                        title: taskContext.activeTopic || 'SHEIKH AI Response Brief',
                        content: snippet,
                        category: 'knowledge',
                        importance: 7,
                      });
                      await refreshVault();
                      pushNotification('Saved to Memory Vault', 'Response archived to your personal memory vault.', 'success');
                      return;
                    }
                  } catch {
                    // Fall back to local memory store cleanly
                  }
                }
                const nowIso = new Date().toISOString();
                const savedLocal = {
                  id: `mem_${Date.now()}`,
                  title: taskContext.activeTopic || 'SHEIKH AI Brief',
                  category: 'Knowledge' as const,
                  content: snippet,
                  confidence: 0.92,
                  createdAt: nowIso,
                  lastAccessed: nowIso,
                };
                db.saveMemory(savedLocal);
                setMemories(db.getMemories());
                pushNotification('Memory Saved', 'Response saved to local workspace memory.', 'success');
              }}
              customAgentsCount={customAgents.length}
              memoryCount={user ? approvedVaultMemories.length : memories.length}
              completionPulseKey={completionPulseKey}
              onCoreInteract={() => {
                audioService.unlock();
                if (audioService.getSpeaking() || audioService.isPaused()) {
                  speechInterruptedManuallyRef.current = true;
                  audioService.stopSpeaking();
                  setAssistantAnnouncement('Voice output interrupted.');
                } else {
                  audioService.playClick();
                  setAssistantAnnouncement('SHEIKH AI core online. Speak or type any command below.');
                }
              }}
              voiceMuted={voiceMuted}
              voicePaused={voicePaused}
              voiceVolume={userConfig.voiceOutputVolume ?? 0.9}
              voiceSpeed={userConfig.voiceRate ?? 1.0}
              autoListenAfterSpeech={autoListenAfterSpeech}
              onToggleVoiceOutput={() => {
                const next = !userConfig.autoSpeakResponse;
                const updated = db.setUserConfig({ autoSpeakResponse: next });
                setUserConfig(updated);
                if (!next) {
                  speechInterruptedManuallyRef.current = true;
                  audioService.stopSpeaking();
                }
              }}
              onToggleMute={() => {
                const next = !voiceMuted;
                setVoiceMuted(next);
                audioService.setMuted(next);
                if (next) speechInterruptedManuallyRef.current = true;
              }}
              onToggleAutoListen={() => {
                const next = !autoListenAfterSpeech;
                setAutoListenAfterSpeech(next);
                try {
                  localStorage.setItem('sheikh_ai_auto_listen', String(next));
                } catch {}
              }}
              onPauseSpeaking={() => {
                speechInterruptedManuallyRef.current = true;
                audioService.pauseSpeaking();
              }}
              onResumeSpeaking={() => {
                audioService.resumeSpeaking();
              }}
              onVolumeChange={(v) => {
                const updated = db.setUserConfig({ voiceOutputVolume: v });
                setUserConfig(updated);
                audioService.setOutputVolume(v);
                if (v > 0 && voiceMuted) {
                  setVoiceMuted(false);
                  audioService.setMuted(false);
                }
              }}
              onSpeedChange={(rate) => {
                const updated = db.setUserConfig({ voiceRate: rate });
                setUserConfig(updated);
                audioService.setPlaybackRate(rate);
              }}
              onVoiceSelect={handleVoiceSelect}
              availableBrowserVoices={availableBrowserVoices}
              onStopSpeaking={() => {
                speechInterruptedManuallyRef.current = true;
                audioService.stopSpeaking();
              }}
              speechDiagnostic={speechDiagnostic}
              commandHealth={commandHealth}
              onReplaySpeech={handleReplaySpeech}
              onDismissSpeechDiagnostic={() => audioService.clearDiagnostic()}
              themeAccentHex={appearance.accentColor}
              animationIntensity={Math.max(0.35, Math.min(1.6, (appearance.visualIntensity || 70) / 70))}
              reducedMotion={Boolean(appearance.reducedMotion)}
              interimTranscript={browserVoice.interimTranscript}
              voiceErrorMessage={browserVoice.errorMessage}
              onDismissVoiceError={() => {
                browserVoiceInput.clearError();
                setVoicePipelineError(null);
                setOrbState((prev) => (prev === 'error' ? 'idle' : prev));
              }}
              voiceMode={voiceMode}
              micPermission={browserVoice.permissionState}
              wakeWordWaiting={browserVoice.wakeWordWaiting}
              wakePhrase={userConfig.wakeWordPhrase || 'Hey Sheikh'}
              lastLatencyMetrics={lastLatencyMetrics}
              onEnableAlwaysReadyVoice={handleEnableAlwaysReadyVoice}
              onStopListening={handleStopListening}
              onPushToTalkStart={handlePushToTalkStart}
              onPushToTalkEnd={handlePushToTalkEnd}
              visionSnapshot={visionSnapshot}
              visionSettings={visionSettings}
              onOpenVisionControls={() => setVisionPanelOpen(true)}
              onStopCameraInstant={() => handleToggleCamera(false)}
              activeLanguage={activeLanguage}
              onChangeLanguage={handleChangeLanguage}
              corePerformanceMode={corePerformanceMode}
              onChangeCorePerformance={(mode) => {
                setCorePerformanceMode(mode);
                const updated = db.setUserConfig({ corePerformanceMode: mode });
                setUserConfig(updated);
              }}
              showWrittenTranscript={showWrittenTranscript}
              onToggleWrittenTranscript={() => {
                setShowWrittenTranscript((prev) => {
                  const next = !prev;
                  const updated = db.setUserConfig({ showWrittenTranscript: next });
                  setUserConfig(updated);
                  return next;
                });
              }}
              pairedPhoneCount={pairedPhoneCount}
              cinemaMode={cinemaMode}
              onToggleCinemaMode={setCinemaMode}
              coreBrightness={coreBrightness}
              onCoreBrightnessChange={updateCoreBrightness}
              voicePipelineState={voicePipelineState}
              onInterruptProcessing={() => {
                speechInterruptedManuallyRef.current = true;
                commandAbortRef.current?.abort();
                audioService.stopSpeaking();
                setVoiceCommandStage('idle');
                setIsRespondingStream(false);
                setIsUniversalProcessing(false);
                setOrbState('idle');
                setAssistantAnnouncement('Command cancelled.');
              }}
              earthPanelOpen={earthPanelOpen}
              earthActiveTab={earthActiveTab}
              earthFocus={earthFocus}
              earthMarkers={earthMarkers}
              earthSatellites={earthSatellites}
              earthLoading={earthLoading}
              earthError={earthError}
              earthLocationIntel={earthLocationIntel}
              earthConditions={earthConditions}
              earthSatelliteData={earthSatelliteData}
              earthNews={earthNews}
              earthAnalytics={earthAnalytics}
              selectedAnalyticsCountries={selectedAnalyticsCountries}
              newsRegionFilter={newsRegionFilter}
              onOpenEarthLayer={handleOpenEarthLayer}
              onCloseEarthPanel={() => setEarthPanelOpen(false)}
              onReturnEarthGlobalView={handleReturnEarthGlobalView}
              onExploreEarthPlace={(q) => handleExploreEarthLocation(q, false)}
              onFlyEarthToCoords={(lat, lon, label, zoomDist) => {
                handleFlyEarthToCoords(lat, lon, label, zoomDist);
              }}
              onRefreshEarthTab={() => loadEarthLayer(earthActiveTab, { force: true })}
              onChangeEarthNewsRegion={handleChangeEarthNewsRegion}
              onToggleEarthAnalyticsCountry={handleToggleEarthAnalyticsCountry}
              onGlobeSurfaceClick={(lat, lon) => {
                setEarthActiveTab('location');
                handleFlyEarthToCoords(lat, lon, `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`, 3.65);
              }}
              onGlobeMarkerClick={(marker) => {
                handleFlyEarthToCoords(marker.lat, marker.lon, marker.label, 3.65);
              }}
              onSatellitePinClick={(sat) => {
                setEarthActiveTab('satellites');
                setEarthPanelOpen(true);
                setEarthFocus({
                  lat: sat.lat,
                  lon: sat.lon,
                  label: `${sat.name} (${Math.round(sat.altitudeKm)} km)`,
                  zoomDistance: 4.5,
                });
                setAssistantAnnouncement(`Tracking ${sat.name} at ${sat.lat.toFixed(2)}°, ${sat.lon.toFixed(2)}° · ${Math.round(sat.altitudeKm)} km alt`);
              }}
              ecosystemOverview={ecosystemOverview}
              wsRelayConnected={wsRelayConnected}
              onNavigateConnectionsCategory={(category: ConnectivityCategory) => {
                setWorkspaceLaunch({
                  id: `launch_${Date.now()}`,
                  workspace: 'connections',
                  subMode: category,
                  prompt: '',
                  autoExecute: false,
                  createdAt: new Date().toISOString(),
                });
                setCurrentTab('connections');
                setIsWorkspaceExpanded(false);
              }}
            />
          )}

          {currentTab === 'media_hub' && (
            <MediaCommandView
              launchRequest={workspaceLaunch}
              onResultReady={(summary, title) => {
                updateContextWithResult(summary, title);
                setCompletionPulseKey((k) => k + 1);
              }}
              onNavigate={setCurrentTab}
            />
          )}

          {currentTab === 'search' && (
            <UniversalSearchView
              initialQuery={universalSearchQuery}
              onNavigate={setCurrentTab}
              onOpenInBrowser={(url) => {
                setComputerBrowserUrl(url);
                setCurrentTab('computer');
              }}
              onInspectYouTube={(url) => {
                setYoutubeInspectUrl(url);
                setCurrentTab('youtube');
              }}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
              onVoiceAppearanceCommand={(text) => {
                const res = applyVoiceAppearanceDirective(text, (patch) => {
                  const u = db.setUserConfig(patch);
                  setUserConfig(u);
                  if (patch.aiMood) setAiMood(patch.aiMood);
                });
                if (res.matched) {
                  audioService.playSuccess();
                  pushNotification('Appearance Updated', res.summary || 'Theme applied.', 'success');
                }
                return res.matched;
              }}
            />
          )}

          {currentTab === 'youtube' && (
            <YouTubeIntelligenceView
              initialVideoUrl={youtubeInspectUrl}
              onNavigate={setCurrentTab}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
              workspaceAccessToken={workspaceAccessToken}
              workspaceConnectedEmail={workspaceConnectedEmail}
              workspaceConnecting={workspaceConnecting}
              onConnectWorkspace={connectGoogleWorkspace}
              onClearWorkspaceToken={clearWorkspaceAccessToken}
              onSignIn={signInWithGoogle}
              workspaceLaunch={workspaceLaunch?.workspace === 'youtube' ? workspaceLaunch : null}
            />
          )}

          {currentTab === 'social' && (
            <SocialIntelligenceView
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'personality' && (
            <PersonalityStudioView
              userConfig={userConfig}
              aiMood={aiMood}
              orbState={orbState}
              audioLevel={activeOrbAudioLevel}
              frequencyData={activeOrbFrequencyData}
              onSelectMood={(mood) => {
                setAiMood(mood);
                const u = db.setUserConfig({ aiMood: mood });
                setUserConfig(u);
              }}
              onUpdateConfig={(updates) => {
                const u = db.setUserConfig(updates);
                setUserConfig(u);
                if (updates.aiMood) setAiMood(updates.aiMood);
                pushCrossDeviceDelta({ preferences: u as unknown as Record<string, unknown> });
              }}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'appearance' && (
            <AppearanceStudioView
              onConfigPatch={(patch) => {
                const u = db.setUserConfig(patch);
                setUserConfig(u);
                if (patch.aiMood) setAiMood(patch.aiMood);
              }}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'chat' && (
            <ChatView
              conversations={conversations}
              activeConversationId={activeConversationId}
              allMessages={allMessages}
              messages={messages}
              onSelectConversation={(id) => {
                setActiveConversationId(id);
                setStreamError(null);
                setStreamPhase('idle');
              }}
              onNewConversation={handleNewConversation}
              onRenameConversation={handleRenameConversation}
              onDeleteConversation={handleDeleteConversation}
              onSendMessage={handleSendMessage}
              onStopGeneration={handleStopGeneration}
              onRegenerateMessage={handleRegenerateMessage}
              onEditAndResend={handleEditAndResend}
              onClearMessages={handleClearMessages}
              streamPhase={streamPhase}
              streamError={streamError}
              onDismissError={() => {
                setStreamError(null);
                if (streamPhase === 'error') setStreamPhase('idle');
              }}
              onRetryLast={handleRetryLast}
              userConfig={userConfig}
              onUpdateConfig={(updates) => {
                const u = db.setUserConfig(updates);
                setUserConfig(u);
              }}
              memories={memories}
              knowledgeDocs={knowledgeDocs}
              isListening={isListening}
              onToggleVoice={handleToggleVoice}
              isAuthenticated={Boolean(user)}
              vaultMemoryCount={user ? approvedVaultMemories.length : undefined}
              pendingMemories={pendingVaultMemories}
              onApprovePendingMemory={async (id) => {
                const token = await getIdToken();
                if (!token) return;
                await memoryApi.updateMemory(token, id, { consentStatus: 'approved' });
                await refreshVault();
              }}
              onRejectPendingMemory={async (id) => {
                const token = await getIdToken();
                if (!token) return;
                await memoryApi.deleteMemory(token, id);
                await refreshVault();
              }}
              onSummarizeConversation={async () => {
                const token = await getIdToken();
                if (!token) return;
                const conv = conversations.find((c) => c.id === activeConversationId);
                setIsSummarizing(true);
                try {
                  await memoryApi.summarizeConversation(
                    token,
                    activeConversationId,
                    conv?.title || 'Conversation Summary',
                    messages.map((m) => ({ role: m.role, text: m.text }))
                  );
                  await refreshVault();
                  audioService.playSuccess();
                  pushNotification(
                    'Episodic Summary Saved',
                    `Conversation "${conv?.title || 'Session'}" synthesized into Memory Vault.`,
                    'success'
                  );
                } catch (err: any) {
                  pushNotification('Summarization Failed', err?.message || 'Unable to summarize session.', 'alert');
                } finally {
                  setIsSummarizing(false);
                }
              }}
              isSummarizing={isSummarizing}
              onOpenMemoryVault={() => setCurrentTab('memory')}
              pendingProposal={pendingChatProposal}
              onApproveProposal={async (proposalId) => {
                const res = await masterControlApi.approveProposal(proposalId);
                setPendingChatProposal(null);
                setMasterControlState(res.state);
                setMasterControlVersions(res.versions || []);
                setCustomAgents(res.customAgents || []);
                const freshCfg = db.getUserConfig();
                setUserConfig(freshCfg);
                if (freshCfg.aiMood) setAiMood(freshCfg.aiMood);
                const latestMsgs = db.getMessages(activeConversationId);
                const appliedMsg: ChatMessage = {
                  id: `msg_${Date.now() + 2}`,
                  conversationId: activeConversationId,
                  role: 'assistant',
                  text: `✅ **Redesign Applied:** ${res.summary}`,
                  timestamp: new Date().toISOString(),
                  model: 'sheikh-master-control-engine',
                  status: 'complete',
                };
                updateConversationMessages(activeConversationId, [...latestMsgs, appliedMsg]);
                audioService.playSuccess();
                pushNotification('Redesign Applied', res.summary, 'success');
              }}
              onDismissProposal={() => setPendingChatProposal(null)}
            />
          )}

          {currentTab === 'voice' && (
            <VoiceStudioView
              userConfig={userConfig}
              aiMood={aiMood}
              onUpdateConfig={(updates) => {
                const u = db.setUserConfig(updates);
                setUserConfig(u);
                pushCrossDeviceDelta({ preferences: u as unknown as Record<string, unknown> });
              }}
              liveState={liveState}
              wakeState={wakeState}
              orbState={orbState}
              onStartLiveVoice={handleStartLiveVoice}
              onEndLiveVoice={handleEndLiveVoice}
              onToggleWakeWord={handleToggleWakeWord}
              onTextFallback={async (cmd) => {
                await handleSendMessage(cmd);
                const latest = db.getMessages(activeConversationId);
                const lastReply = latest[latest.length - 1];
                return lastReply?.text || 'Directive processed.';
              }}
            />
          )}

          {currentTab === 'agents' && (
            <AgentsView
              user={user}
              authLoading={authLoading}
              onSignIn={signInWithGoogle}
              getIdToken={getIdToken}
              knowledgeDocs={knowledgeDocs}
              workspaceAccessToken={workspaceAccessToken}
              workspaceConnectedEmail={workspaceConnectedEmail}
              onConnectWorkspace={connectGoogleWorkspace}
              onNavigateTab={setCurrentTab}
              onOrbStateChange={setOrbState}
              onNotify={pushNotification}
              initialObjective={workspaceLaunch?.workspace === 'agents' ? workspaceLaunch.prompt : null}
              initialSubMode={workspaceLaunch?.workspace === 'agents' ? workspaceLaunch.subMode : null}
            />
          )}

          {currentTab === 'computer' && (
            <ComputerControlView
              user={user}
              authLoading={authLoading}
              onSignIn={signInWithGoogle}
              getIdToken={getIdToken}
              onOrbStateChange={setOrbState}
              onNotify={pushNotification}
              initialUrl={computerBrowserUrl}
            />
          )}

          {currentTab === 'connections' && (
            <ConnectedAppsView
              user={user}
              authLoading={authLoading}
              onSignIn={signInWithGoogle}
              getIdToken={getIdToken}
              workspaceAccessToken={workspaceAccessToken}
              workspaceConnectedEmail={workspaceConnectedEmail}
              workspaceConnecting={workspaceConnecting}
              onConnectWorkspace={connectGoogleWorkspace}
              onDisconnectWorkspace={disconnectGoogleWorkspace}
              onClearWorkspaceToken={clearWorkspaceAccessToken}
              onOrbStateChange={setOrbState}
              onNotify={pushNotification}
              onOpenWorkspaceTab={setCurrentTab}
              workspaceLaunch={workspaceLaunch?.workspace === 'connections' ? workspaceLaunch : null}
              onSpeakText={(txt) => speakAssistantResponse(txt, { force: true })}
            />
          )}

          {currentTab === 'tasks' && (
            <TasksView
              tasks={tasks}
              onSaveTask={(t) => {
                db.saveTask(t);
                const next = db.getTasks();
                setTasks(next);
                pushCrossDeviceDelta({ tasks: next as unknown as Array<Record<string, unknown>> });
              }}
              onDeleteTask={(id) => {
                db.deleteTask(id);
                const next = db.getTasks();
                setTasks(next);
                pushCrossDeviceDelta({ tasks: next as unknown as Array<Record<string, unknown>> });
              }}
            />
          )}

          {currentTab === 'automation' && (
            <AutomationView
              routines={routines}
              onToggleRoutine={(id) => {
                db.toggleRoutine(id);
                setRoutines(db.getRoutines());
              }}
              onRunRoutine={handleTriggerRoutine}
              onAddRoutine={(r) => {
                const list = [...routines, r];
                localStorage.setItem('sheikh_ai_routines', JSON.stringify(list));
                setRoutines(list);
              }}
              user={user}
              authLoading={authLoading}
              onSignIn={signInWithGoogle}
              getIdToken={getIdToken}
              workspaceAccessToken={workspaceAccessToken}
              onOrbStateChange={setOrbState}
              onNotify={pushNotification}
              onDashboardSynced={(payload) => setServerNotifications(payload.notifications)}
            />
          )}

          {currentTab === 'memory' && (
            <MemoryVaultView
              user={user}
              authLoading={authLoading}
              authError={authError}
              onSignIn={signInWithGoogle}
              onSignOut={signOutUser}
              memories={vaultMemories}
              summaries={vaultSummaries}
              memoryTasks={vaultTasks}
              auditLogs={vaultAuditLogs}
              settings={memorySettings}
              vaultLoading={vaultLoading}
              vaultError={vaultError}
              onRefreshVault={refreshVault}
              onCreateMemory={async (payload) => {
                const token = await getIdToken();
                if (!token) throw new Error('Authentication required.');
                const res = await memoryApi.createMemory(token, payload);
                await refreshVault();
                return res;
              }}
              onUpdateMemory={async (id, updates) => {
                const token = await getIdToken();
                if (!token) throw new Error('Authentication required.');
                await memoryApi.updateMemory(token, id, updates);
                await refreshVault();
              }}
              onDeleteMemory={async (id) => {
                const token = await getIdToken();
                if (!token) throw new Error('Authentication required.');
                await memoryApi.deleteMemory(token, id);
                await refreshVault();
              }}
              onPurgeAll={async () => {
                const token = await getIdToken();
                if (!token) throw new Error('Authentication required.');
                await memoryApi.purgeAll(token);
                await refreshVault();
              }}
              onUpdateSettings={async (updates) => {
                const token = await getIdToken();
                if (!token) throw new Error('Authentication required.');
                const updated = await memoryApi.updateSettings(token, updates);
                setMemorySettings(updated);
                await refreshVault();
              }}
              onSemanticSearch={async (query) => {
                const token = await getIdToken();
                if (!token) throw new Error('Authentication required.');
                const res = await memoryApi.semanticSearch(token, query);
                return res.results;
              }}
              onExportVault={async () => {
                const token = await getIdToken();
                if (!token) throw new Error('Authentication required.');
                const payload = await memoryApi.exportVault(token);
                const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(payload, null, 2));
                const anchor = document.createElement('a');
                anchor.setAttribute('href', dataStr);
                anchor.setAttribute('download', `sheikh_ai_memory_vault_${new Date().toISOString().split('T')[0]}.json`);
                document.body.appendChild(anchor);
                anchor.click();
                anchor.remove();
                await refreshVault();
              }}
              onCreateTask={async (payload) => {
                const token = await getIdToken();
                if (!token) throw new Error('Authentication required.');
                await memoryApi.createTask(token, payload);
                await refreshVault();
              }}
              onUpdateTask={async (id, updates) => {
                const token = await getIdToken();
                if (!token) throw new Error('Authentication required.');
                await memoryApi.updateTask(token, id, updates);
                await refreshVault();
              }}
              onDeleteTask={async (id) => {
                const token = await getIdToken();
                if (!token) throw new Error('Authentication required.');
                await memoryApi.deleteTask(token, id);
                await refreshVault();
              }}
            />
          )}

          {currentTab === 'multimodal' && (
            <MultimodalStudioView
              launchRequest={workspaceLaunch}
              onResultReady={updateContextWithResult}
            />
          )}

          {currentTab === 'documents' && (
            <DocumentStudioView
              launchRequest={workspaceLaunch}
              onResultReady={updateContextWithResult}
            />
          )}

          {currentTab === 'coding' && (
            <CodingStudioView
              launchRequest={workspaceLaunch}
              onResultReady={updateContextWithResult}
            />
          )}

          {currentTab === 'data' && (
            <DataAnalysisView
              getIdToken={getIdToken}
              launchRequest={workspaceLaunch}
              onResultReady={updateContextWithResult}
            />
          )}

          {currentTab === 'twin' && (
            <DigitalTwinView
              onNavigate={setCurrentTab}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'missions' && (
            <MissionControlView
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'liveintel' && (
            <LiveIntelligenceView
              launchRequest={workspaceLaunch}
              onSpeakText={(txt) => speakAssistantResponse(txt, { force: true })}
            />
          )}

          {currentTab === 'meetings' && (
            <MeetingIntelligenceView
              onAddTask={(t) => {
                db.saveTask(t);
                const next = db.getTasks();
                setTasks(next);
                pushCrossDeviceDelta({ tasks: next as unknown as Array<Record<string, unknown>> });
              }}
              onSaveLocalKnowledgeDoc={(doc) => {
                db.saveKnowledgeDoc(doc);
                setKnowledgeDocs(db.getKnowledgeDocs());
              }}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'translator' && (
            <TranslatorView
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'smarthome' && (
            <SmartHomeView
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
              onApplyAdaptiveMode={(rec) => {
                setThemePreset(rec.themePreset);
                setAiMood(rec.aiMood);
                updateCoreBrightness(rec.coreBrightness);
                const updated = db.setUserConfig({ aiMood: rec.aiMood });
                setUserConfig(updated);
                pushNotification('Adaptive Bridge Applied', rec.rationale, 'success');
              }}
            />
          )}

          {currentTab === 'life' && (
            <LifeManagerView
              tasks={tasks}
              workspaceAccessToken={workspaceAccessToken}
              onNavigate={setCurrentTab}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'finance' && (
            <FinanceView
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'business' && (
            <BusinessIntelligenceView
              launchRequest={workspaceLaunch}
              onResultReady={updateContextWithResult}
            />
          )}

          {currentTab === 'knowledge' && (
            <KnowledgeVaultView
              docs={knowledgeDocs}
              onSaveDoc={(d) => {
                db.saveKnowledgeDoc(d);
                setKnowledgeDocs(db.getKnowledgeDocs());
              }}
              onDeleteDoc={(id) => {
                db.deleteKnowledgeDoc(id);
                setKnowledgeDocs(db.getKnowledgeDocs());
              }}
              user={user}
              onSignIn={signInWithGoogle}
              getIdToken={getIdToken}
            />
          )}

          {currentTab === 'research' && (
            <ResearchView
              dossiers={researchDossiers}
              onSynthesizeResearch={handleSynthesizeResearch}
              user={user}
              getIdToken={getIdToken}
              onNavigate={setCurrentTab}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
              launchRequest={workspaceLaunch}
              onResultReady={updateContextWithResult}
            />
          )}

          {currentTab === 'status' && (
            <SystemStatusView
              user={user}
              getIdToken={getIdToken}
              workspaceAccessToken={workspaceAccessToken}
              onNavigate={setCurrentTab}
              launchRequest={workspaceLaunch}
            />
          )}

          {currentTab === 'security' && (
            <SecurityCenterView
              userConfig={userConfig}
              onUpdateConfig={(updates) => {
                const u = db.setUserConfig(updates);
                setUserConfig(u);
                pushCrossDeviceDelta({ preferences: u as unknown as Record<string, unknown> });
              }}
              securityEvents={securityEvents}
              onAddSecurityEvent={(e) => {
                db.addSecurityEvent(e);
                setSecurityEvents(db.getSecurityEvents());
              }}
              user={user}
              getIdToken={getIdToken}
              onOpenSettings={() => setCurrentTab('settings')}
            />
          )}

          {currentTab === 'settings' && (
            <SettingsView
              userConfig={userConfig}
              onUpdateConfig={(updates) => {
                const u = db.setUserConfig(updates);
                setUserConfig(u);
                pushCrossDeviceDelta({ preferences: u as unknown as Record<string, unknown> });
              }}
              onResetData={handleResetData}
              user={user}
              getIdToken={getIdToken}
              onOpenStatus={() => setCurrentTab('status')}
              onAccountDeleted={async () => {
                await signOutUser().catch(() => {});
                handleResetData();
                setCurrentTab('command');
              }}
            />
          )}

          {currentTab === 'master_control' && (
            <MasterControlView
              masterControlState={masterControlState}
              versions={masterControlVersions}
              customAgents={customAgents}
              authorityStatus={authorityStatus}
              onAuthorityStatusChange={(next) => setAuthorityStatus(next)}
              initialSubTab={masterControlSubTab}
              onRefreshState={refreshMasterControl}
              onNavigate={setCurrentTab}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'intelligence_hub' && (
            <IntelligenceHubView
              tasks={tasks}
              memories={memories}
              masterControlState={masterControlState}
              systemStatus={systemStatus}
              launchRequest={workspaceLaunch}
              onAddTask={(newTask) => {
                db.saveTask(newTask);
                setTasks(db.getTasks());
              }}
              onExecuteMacro={async (steps, macroName) => {
                pushNotification('Voice Macro Running', `Executing "${macroName}" (${steps.length} step(s)).`, 'info');
                for (const step of steps) {
                  await universalCommandHandlerRef.current?.(step, [], 'voice');
                }
              }}
              onRefreshMasterControl={refreshMasterControl}
              onSaveLocalKnowledgeDoc={(doc) => {
                db.saveKnowledgeDoc(doc);
                setKnowledgeDocs(db.getKnowledgeDocs());
              }}
              onReplayCommand={(command) => {
                setCurrentTab('chat');
                handleSendMessage(command);
              }}
              onNavigate={setCurrentTab}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'spatial_command' && (
            <SpatialCommandView
              avatarConfig={masterControlState.avatar}
              orbState={orbState}
              setOrbState={setOrbState}
              aiMood={aiMood}
              audioLevel={activeOrbAudioLevel}
              isListening={isListening}
              onToggleVoice={handleToggleVoice}
              tasksCount={tasks.length}
              agentsCount={20 + customAgents.length}
              memoriesCount={memories.length + safeVaultMemories.length}
              docsCount={knowledgeDocs.length}
              onNavigate={setCurrentTab}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'global_intelligence' && (
            <GlobalIntelligenceView
              onNavigate={setCurrentTab}
              onSaveLocalKnowledgeDoc={(doc) => {
                db.saveKnowledgeDoc(doc);
                setKnowledgeDocs(db.getKnowledgeDocs());
              }}
              onLaunchUniversalSearch={(query) => {
                setUniversalSearchQuery(query);
                setCurrentTab('search');
              }}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
              launchRequest={workspaceLaunch}
            />
          )}

          {currentTab === 'knowledge_brain' && (
            <KnowledgeBrainView
              memories={memories}
              vaultMemories={safeVaultMemories}
              knowledgeDocs={knowledgeDocs}
              tasks={tasks}
              onNavigate={setCurrentTab}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'os_workbench' && (
            <OSWorkbenchView
              notifications={notifications}
              onMarkAllRead={async () => {
                db.markNotificationsRead();
                setNotifications(db.getNotifications());
                const token = await getIdToken();
                if (token) {
                  await proactiveApi.markAllNotificationsRead(token).catch(() => {});
                  setServerNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                }
              }}
              workspaceAccessToken={workspaceAccessToken}
              tasks={tasks}
              memories={memories}
              knowledgeDocs={knowledgeDocs}
              onReplayCommand={(command) => {
                handleUniversalCommand(command, []);
              }}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
              launchRequest={workspaceLaunch}
            />
          )}

          {currentTab === 'creative_lab' && (
            <CreativeLabView
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
              launchRequest={workspaceLaunch}
              onResultReady={updateContextWithResult}
              onSpeakText={(txt) => speakAssistantResponse(txt)}
            />
          )}

          {currentTab === 'diagnostics_engine' && (
            <DiagnosticsAndChangeView
              workspaceAccessToken={workspaceAccessToken}
              onRefreshMasterControl={refreshMasterControl}
              onNavigate={setCurrentTab}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'maps_explorer' && (
            <GoogleMapsExplorerView
              onNavigate={setCurrentTab}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
              launchRequest={workspaceLaunch}
              onResultReady={updateContextWithResult}
            />
          )}

          {currentTab === 'game_arena' && (
            <GameArenaView
              playerName={userConfig.name || 'Commander'}
              getIdToken={getIdToken}
              onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
            />
          )}

          {currentTab === 'camera_vision' && (
            <CameraVisionView
              launchRequest={workspaceLaunch}
              onResultReady={(summary, title) => {
                updateContextWithResult(summary, title);
                setCompletionPulseKey((k) => k + 1);
              }}
              onSpeakText={(txt) => speakAssistantResponse(txt, { force: true })}
            />
          )}

          {currentTab === 'phone_companion' && (
            <PhoneCompanionView
              launchRequest={workspaceLaunch}
              voiceAnnounceEnabled={companionVoiceAlerts}
              onToggleVoiceAnnounce={() => {
                setCompanionVoiceAlerts((prev) => {
                  const next = !prev;
                  try {
                    localStorage.setItem('sheikh_ai_companion_voice_alerts', String(next));
                  } catch {}
                  return next;
                });
              }}
              onSpeakText={(txt) => speakAssistantResponse(txt, { force: true })}
            />
          )}

          {typeof currentTab === 'string' && currentTab.startsWith('custom:') && (() => {
            const slug = currentTab.slice('custom:'.length);
            const page = masterControlState.customPages.find((p) => p.slug === slug);
            if (!page) {
              return (
                <div className="titanium-panel p-8 rounded-2xl text-center space-y-3">
                  <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                    Workspace Not Found
                  </div>
                  <p className="text-xs text-[var(--sheikh-text-muted)]">
                    This custom page may have been removed or renamed.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCurrentTab('command')}
                    className="px-4 py-2 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs"
                  >
                    Return to Dashboard
                  </button>
                </div>
              );
            }
            return (
              <CustomWorkspaceView
                page={page}
                onRefreshState={refreshMasterControl}
                onDeleted={(fallback) => setCurrentTab(fallback)}
                onNotify={(title, message, type) => pushNotification(title, message, type || 'info')}
              />
            );
          })()}
          </Suspense>
        </main>

        {/* Permanent Universal Command Interface (Hidden cleanly when Pure Core Cinema Mode is active) */}
        {!(cinemaMode && currentTab === 'command') && (
          <div className="shrink-0 bg-[#05070a]/96 border-t border-slate-400/15">
            <UniversalCommandBar
              onSubmitCommand={handleUniversalCommand}
              isProcessing={isUniversalProcessing}
              isListening={isListening}
              onToggleVoice={handleToggleVoice}
              taskContext={taskContext}
              onResetContext={handleResetUniversalContext}
              followUpSuggestions={followUpSuggestions}
              activeWorkspaceLabel={activeWorkspaceLabel}
              onReturnToAvatar={() => {
                setCurrentTab('command');
                setIsWorkspaceExpanded(false);
              }}
              showTelemetryDeck={currentTab === 'command'}
              micLabel={
                browserVoice.status === 'permission_denied' || browserVoice.permissionState === 'denied'
                  ? 'Denied'
                  : isListening || browserVoice.hasLiveMicTrack
                  ? 'Active'
                  : 'Idle'
              }
              micActive={isListening || browserVoice.hasLiveMicTrack}
              micDenied={browserVoice.status === 'permission_denied' || browserVoice.permissionState === 'denied'}
              geminiOnline={
                commandHealth
                  ? commandHealth.gemini.configured
                  : systemStatus?.subsystems?.some((s) => /gemini/i.test(s.id) && s.status === 'online') ?? true
              }
              systemLabel={
                voicePipelineState === 'ERROR'
                  ? 'Error'
                  : voicePipelineState === 'PROCESSING'
                  ? 'Processing'
                  : voicePipelineState === 'SPEAKING'
                  ? 'Speaking'
                  : voicePipelineState === 'LISTENING' ||
                    voicePipelineState === 'SPEECH_DETECTED' ||
                    voicePipelineState === 'TRANSCRIBING'
                  ? 'Listening'
                  : 'Ready'
              }
              isSystemError={voicePipelineState === 'ERROR'}
              voicePipelineState={voicePipelineState}
              audioLevel={activeOrbAudioLevel}
              frequencyData={activeOrbFrequencyData}
            />
          </div>
        )}
      </div>

      {/* Desktop Command Palette (Cmd/Ctrl+K) */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onSelectTab={setCurrentTab}
        onNewConversation={handleNewConversation}
        onToggleVoice={handleToggleVoice}
      />

      {/* Notifications Drawer */}
      <NotificationsModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        notifications={notifications}
        serverNotifications={serverNotifications}
        onMarkAllRead={async () => {
          db.markNotificationsRead();
          setNotifications(db.getNotifications());
          const token = await getIdToken();
          if (token) {
            await proactiveApi.markAllNotificationsRead(token).catch(() => {});
            setServerNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
          }
        }}
        onMarkServerRead={async (id) => {
          const token = await getIdToken();
          if (!token) return;
          await proactiveApi.markNotificationRead(token, id).catch(() => {});
          setServerNotifications((prev) =>
            prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
          );
        }}
        onDecideServerApproval={async (id, decision) => {
          const token = await getIdToken();
          if (!token) return;
          const updated = await proactiveApi.decideNotificationApproval(token, id, decision);
          setServerNotifications((prev) =>
            prev.map((n) => (n.id === id ? updated : n))
          );
          audioService.playSuccess();
        }}
        onOpenAutomation={() => setCurrentTab('automation')}
      />

      {/* Voice, Privacy, Hand Gestures & Experimental Gaze Controls Drawer */}
      <VisionControlPanel
        open={visionPanelOpen}
        onClose={() => setVisionPanelOpen(false)}
        micPermission={browserVoice.permissionState}
        micActive={isBrowserMicCapturing}
        voiceMode={voiceMode}
        autoListenEnabled={autoListenAfterSpeech}
        speechRecSupported={browserVoice.speechRecognitionSupported}
        wakePhrase={userConfig.wakeWordPhrase || 'Hey Sheikh'}
        onChangeVoiceMode={handleChangeVoiceMode}
        onToggleAutoListen={() => {
          const next = !autoListenAfterSpeech;
          setAutoListenAfterSpeech(next);
          try {
            localStorage.setItem('sheikh_ai_auto_listen', String(next));
          } catch {}
          const curStatus = browserVoiceInput.getSnapshot().status;
          if (!next && (curStatus === 'listening' || curStatus === 'speech_detected')) {
            handleStopListening();
          }
        }}
        onToggleMic={handleToggleVoice}
        onChangeWakePhrase={(phrase) => {
          const updated = db.setUserConfig({ wakeWordPhrase: phrase });
          setUserConfig(updated);
        }}
        visionSnapshot={visionSnapshot}
        visionSettings={visionSettings}
        onUpdateVisionSettings={handleUpdateVisionSettings}
        onToggleCamera={handleToggleCamera}
      />

      {/* Guided First-Time Device Permission & Privacy Wizard */}
      {showStartupOverlay && (
        <CinematicStartupOverlay
          commandHealth={commandHealth}
          micPermission={browserVoice.permissionState}
          cameraPermission={visionSnapshot.cameraPermission}
          autoListenEnabled={autoListenAfterSpeech}
          onRequestMicPermission={handleRequestSetupMicPermission}
          onRequestCameraPermission={handleRequestSetupCameraPermission}
          onReadyComplete={(shouldAutoListen) => {
            setShowStartupOverlay(false);
            if (shouldAutoListen && voiceModeRef.current !== 'manual') {
              startListeningWithMode().catch(() => {});
            }
          }}
        />
      )}

      {/* Owner System Lock Overlay (blocks interaction until Owner Passcode / Owner Auth verifies) */}
      {authorityStatus?.isLocked && (
        <OwnerLockOverlay
          authorityStatus={authorityStatus}
          onUnlocked={(next) => {
            setAuthorityStatus(next);
            setAssistantAnnouncement('Welcome back, Sir. Systems unlocked.');
            speakAssistantResponse('Welcome back, Sir. Systems unlocked.');
          }}
          onFirebaseSignIn={signInWithGoogle}
        />
      )}
    </div>
  );
}

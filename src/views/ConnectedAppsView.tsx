import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Activity,
  AlertTriangle,
  Archive,
  Bot,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Clock,
  Cloud,
  Cpu,
  FileText,
  FolderOpen,
  FolderSync,
  Globe,
  HardDrive,
  Laptop,
  LayoutGrid,
  Loader2,
  LogOut,
  Mail,
  Mic,
  Monitor,
  Paperclip,
  Play,
  Plus,
  Power,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Terminal,
  Trash2,
  Upload,
  Users,
  Volume2,
  Wifi,
  WifiOff,
  Youtube,
  Zap,
} from 'lucide-react';
import type {
  AIOrbState,
  CalendarEventItem,
  ConnectedAppRegistryItem,
  ConnectivityCategory,
  ConnectivityState,
  DriveFileItem,
  EcosystemDeviceSummary,
  ExtendedPlatformStatus,
  GmailMessageDetail,
  GmailMessageSummary,
  GoogleApiProbeResult,
  GoogleContactItem,
  GoogleOAuthFlowCard,
  GoogleOAuthFlowId,
  GoogleOAuthFlowStatus,
  GoogleTaskItem,
  GoogleTaskListItem,
  LaptopSafeActionRecord,
  NavigationTab,
  SystemNotification,
  UniversalConnectivityOverview,
  UniversalWorkspaceLaunch,
  WorkspaceAuditLogItem,
  WorkspaceConnectionCard,
  WorkspaceReadWritePolicy,
  WorkspaceServiceId,
} from '../types/database';
import { useAuth } from '../contexts/AuthContext';
import { CORE_GOOGLE_YOUTUBE_FLOW_ORDER } from '../config/googleOAuthFlows';
import { computerWorkspaceApi } from '../services/computerWorkspaceApi';
import { deviceEcosystemApi } from '../services/deviceEcosystemApi';
import { intelligenceApi } from '../services/intelligenceApi';
import { ConfirmActionModal } from '../components/ConfirmActionModal';
import { PhoneCompanionView } from './PhoneCompanionView';
import { audioService } from '../services/audio';

interface ConnectedAppsViewProps {
  user: User | null;
  authLoading: boolean;
  onSignIn: () => Promise<User | null>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  workspaceAccessToken: string | null;
  workspaceConnectedEmail: string | null;
  workspaceConnecting: boolean;
  onConnectWorkspace: () => Promise<{ token: string | null; scopes: string[]; email: string | null }>;
  onDisconnectWorkspace: () => Promise<void>;
  onClearWorkspaceToken: () => void;
  onOrbStateChange: (state: AIOrbState) => void;
  onNotify: (title: string, message: string, type: SystemNotification['type']) => void;
  onOpenWorkspaceTab?: (tab: NavigationTab) => void;
  workspaceLaunch?: UniversalWorkspaceLaunch | null;
  voiceAnnounceEnabled?: boolean;
  onToggleVoiceAnnounce?: () => void;
  onSpeakText?: (text: string) => void;
}

type WorkspaceSubTab = 'overview' | 'gmail' | 'calendar' | 'drive' | 'contacts' | 'tasks' | 'audit';

const CONNECTIVITY_CATEGORIES: Array<{
  id: ConnectivityCategory;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}> = [
  { id: 'my_devices', label: 'My Devices', icon: Cpu },
  { id: 'google_account', label: 'Google Account', icon: ShieldCheck },
  { id: 'youtube_studio', label: 'YouTube Studio', icon: Youtube },
  { id: 'google_workspace', label: 'Google Workspace', icon: Mail },
  { id: 'phone_connect', label: 'Phone Connect', icon: Smartphone },
  { id: 'laptop_connect', label: 'Laptop Connect', icon: Laptop },
  { id: 'applications', label: 'Applications', icon: LayoutGrid },
  { id: 'cloud_services', label: 'Cloud Services', icon: Cloud },
  { id: 'ai_agents', label: 'AI Agents', icon: Bot },
  { id: 'automations', label: 'Automations', icon: Zap },
];

const WINDOWS_APPROVED_APPS: Array<{ id: string; name: string; commandKey: string; desc: string }> = [
  { id: 'vscode', name: 'Visual Studio Code', commandKey: 'code', desc: 'Open VS Code editor' },
  { id: 'notepad', name: 'Notepad', commandKey: 'notepad', desc: 'Launch Windows Notepad' },
  { id: 'calculator', name: 'Calculator', commandKey: 'calc', desc: 'Launch Windows Calculator' },
  { id: 'explorer', name: 'File Explorer', commandKey: 'explorer', desc: 'Open File Explorer' },
  { id: 'terminal', name: 'Windows Terminal', commandKey: 'wt', desc: 'Launch Windows Terminal' },
];

function stateBadgeStyle(state: ConnectivityState): string {
  switch (state) {
    case 'CONNECTED':
      return 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300';
    case 'CONNECTING':
      return 'bg-sky-500/15 border-sky-400/40 text-sky-300';
    case 'AUTHORIZATION REQUIRED':
      return 'bg-amber-500/15 border-amber-400/40 text-amber-300';
    case 'OFFLINE':
      return 'bg-slate-800/80 border-slate-600/50 text-slate-300';
    case 'ERROR':
      return 'bg-rose-500/15 border-rose-400/45 text-rose-300';
    case 'NOT CONFIGURED':
    default:
      return 'bg-slate-900/90 border-slate-700/60 text-slate-400';
  }
}

function flowStatusBadgeStyle(status: GoogleOAuthFlowStatus): string {
  switch (status) {
    case 'CONNECTED':
      return 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300';
    case 'CONNECTING':
      return 'bg-sky-500/15 border-sky-400/40 text-sky-300';
    case 'AUTHORIZATION REQUIRED':
      return 'bg-amber-500/15 border-amber-400/40 text-amber-300';
    case 'ERROR':
      return 'bg-rose-500/15 border-rose-400/45 text-rose-300';
    case 'NOT CONNECTED':
    default:
      return 'bg-slate-900/90 border-slate-700/60 text-slate-400';
  }
}

export const ConnectedAppsView: React.FC<ConnectedAppsViewProps> = ({
  user,
  authLoading,
  onSignIn,
  getIdToken,
  workspaceAccessToken,
  workspaceConnectedEmail,
  workspaceConnecting,
  onConnectWorkspace,
  onDisconnectWorkspace,
  onClearWorkspaceToken,
  onOrbStateChange,
  onNotify,
  onOpenWorkspaceTab,
  workspaceLaunch,
  voiceAnnounceEnabled = true,
  onToggleVoiceAnnounce = () => {},
  onSpeakText,
}) => {
  const {
    oauthFlows,
    cloudOAuthConfig,
    connectingFlowId,
    oauthDiagnostic,
    clearOAuthDiagnostic,
    refreshOAuthFlows,
    verifyOAuthClientConfig,
    connectGoogleFlow,
    testGoogleFlow,
    disconnectGoogleFlow,
  } = useAuth();
  const [verifyingOAuthClient, setVerifyingOAuthClient] = useState(false);
  const [activeCategory, setActiveCategory] = useState<ConnectivityCategory>('my_devices');
  const [subTab, setSubTab] = useState<WorkspaceSubTab>('overview');
  const [loading, setLoading] = useState(false);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsReauthBanner, setNeedsReauthBanner] = useState(false);

  const [connections, setConnections] = useState<WorkspaceConnectionCard[]>([]);
  const [auditLogs, setAuditLogs] = useState<WorkspaceAuditLogItem[]>([]);
  const [extendedStatus, setExtendedStatus] = useState<ExtendedPlatformStatus | null>(null);

  // Universal Device Ecosystem & Policies State
  const [overview, setOverview] = useState<UniversalConnectivityOverview | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [policies, setPolicies] = useState<Record<string, WorkspaceReadWritePolicy>>({});
  const [probeResults, setProbeResults] = useState<GoogleApiProbeResult[]>([]);
  const [probeAccountEmail, setProbeAccountEmail] = useState<string | null>(null);
  const [probeTestedAt, setProbeTestedAt] = useState<string | null>(null);
  const [probingApis, setProbingApis] = useState(false);
  const [laptopPairing, setLaptopPairing] = useState<{ code: string; expiresAt: string } | null>(null);
  const [laptopPairBusy, setLaptopPairBusy] = useState(false);
  const [laptopNotifTitle, setLaptopNotifTitle] = useState('SHEIKH AI Command Alert');
  const [laptopFileTitle, setLaptopFileTitle] = useState('');
  const [laptopFileNote, setLaptopFileNote] = useState('');

  // Gmail State
  const [gmailQuery, setGmailQuery] = useState('');
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<GmailMessageDetail | null>(null);
  const [threadSummary, setThreadSummary] = useState<string>('');
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeThreadId, setComposeThreadId] = useState<string | undefined>(undefined);

  // Calendar State
  const [calendarQuery, setCalendarQuery] = useState('');
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [scheduleBrief, setScheduleBrief] = useState<string>('');
  const [freeBusyResult, setFreeBusyResult] = useState<Array<{ start: string; end: string }> | null>(null);
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventStart, setNewEventStart] = useState(() => {
    const d = new Date(Date.now() + 3600_000);
    return d.toISOString().slice(0, 16);
  });
  const [newEventEnd, setNewEventEnd] = useState(() => {
    const d = new Date(Date.now() + 7200_000);
    return d.toISOString().slice(0, 16);
  });
  const [newEventLocation, setNewEventLocation] = useState('');
  const [newEventReminder, setNewEventReminder] = useState(15);

  // Drive State
  const [driveQuery, setDriveQuery] = useState('');
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [selectedDriveDoc, setSelectedDriveDoc] = useState<{
    id: string;
    name: string;
    mimeType: string;
    contentText: string;
    supported: boolean;
    warnings: string[];
  } | null>(null);
  const [uploadDocTitle, setUploadDocTitle] = useState('');
  const [uploadDocContent, setUploadDocContent] = useState('');

  // Contacts State
  const [contactsQuery, setContactsQuery] = useState('');
  const [contacts, setContacts] = useState<GoogleContactItem[]>([]);

  // Google Tasks State
  const [taskLists, setTaskLists] = useState<GoogleTaskListItem[]>([]);
  const [selectedTaskListId, setSelectedTaskListId] = useState('@default');
  const [googleTasks, setGoogleTasks] = useState<GoogleTaskItem[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskNotes, setNewTaskNotes] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');

  // Confirmation modal
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    title: string;
    description: string;
    impactSummary: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const handleApiError = (err: any, fallback: string) => {
    if (err?.reauthRequired) {
      setNeedsReauthBanner(true);
      onClearWorkspaceToken();
    }
    setErrorMsg(err?.message || fallback);
    audioService.playAlert();
  };

  const loadEcosystemOverview = async (tokenOverride?: string | null) => {
    try {
      const idToken = user ? await getIdToken().catch(() => null) : null;
      const gTok = tokenOverride !== undefined ? tokenOverride : workspaceAccessToken;
      const ov = await deviceEcosystemApi.getOverview(idToken, gTok);
      setOverview(ov);
      if (ov?.readWritePolicies) {
        setPolicies(ov.readWritePolicies);
      }
    } catch {
      // Keep previous overview state cleanly
    }
  };

  const loadConnections = async (tokenOverride?: string | null) => {
    const idToken = user ? await getIdToken().catch(() => null) : null;
    setLoading(true);
    try {
      const gTok = tokenOverride !== undefined ? tokenOverride : workspaceAccessToken;
      await loadEcosystemOverview(gTok);
      if (!idToken) return;
      const [data, polRes] = await Promise.all([
        computerWorkspaceApi.getConnections(idToken, gTok),
        computerWorkspaceApi.getPermissionPolicies(idToken).catch(() => null),
      ]);
      setConnections(data.connections);
      setAuditLogs(data.auditLogs);
      if (polRes?.policies) setPolicies(polRes.policies);
      setNeedsReauthBanner(false);
    } catch (err: any) {
      handleApiError(err, 'Failed to load Universal Connectivity status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    intelligenceApi
      .getExtendedPlatformStatus(workspaceAccessToken)
      .then((s) => setExtendedStatus(s))
      .catch(() => {});

    if (user) {
      loadConnections();
    } else {
      loadEcosystemOverview(null);
      setConnections([]);
      setAuditLogs([]);
      setGmailMessages([]);
      setCalendarEvents([]);
      setDriveFiles([]);
      setContacts([]);
      setGoogleTasks([]);
      setTaskLists([]);
    }
  }, [user?.uid, workspaceAccessToken]);

  // Real-time authenticated WebSocket stream for instant CONNECTED / OFFLINE UI flips
  useEffect(() => {
    if (!user) {
      setWsConnected(false);
      return;
    }
    let mounted = true;
    let cleanup: (() => void) | null = null;
    (async () => {
      const idToken = await getIdToken().catch(() => null);
      if (!idToken || !mounted) return;
      cleanup = await deviceEcosystemApi.connectDashboardWebSocket(
        idToken,
        (evt) => {
          if (!mounted) return;
          if (
            evt.type === 'device:paired' ||
            evt.type === 'device:telemetry' ||
            evt.type === 'device:disconnected' ||
            evt.type === 'device:unpaired' ||
            evt.type === 'device:emergency_disconnect' ||
            evt.type === 'action:updated'
          ) {
            loadEcosystemOverview();
          }
        },
        (connected) => {
          if (mounted) setWsConnected(connected);
        }
      );
    })();
    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [user?.uid]);

  useEffect(() => {
    const rawSub = workspaceLaunch?.subMode;
    if (!rawSub) return;
    if (
      [
        'my_devices',
        'google_account',
        'youtube_studio',
        'google_workspace',
        'phone_connect',
        'laptop_connect',
        'applications',
        'cloud_services',
        'ai_agents',
        'automations',
      ].includes(rawSub)
    ) {
      setActiveCategory(rawSub as ConnectivityCategory);
      return;
    }
    if (['overview', 'gmail', 'calendar', 'drive', 'contacts', 'tasks', 'audit'].includes(rawSub)) {
      setActiveCategory('google_workspace');
      setSubTab(rawSub as WorkspaceSubTab);
      const q = String(workspaceLaunch?.extractedParams?.query || '').trim();
      if (rawSub === 'contacts' && q) setContactsQuery(q);
      if (rawSub === 'gmail' && q) setGmailQuery(q);
      if (rawSub === 'drive' && q) setDriveQuery(q);
    }
  }, [workspaceLaunch?.id]);

  useEffect(() => {
    const onMetaMessage = (evt: MessageEvent) => {
      if (evt.data?.type === 'SHEIKH_META_OAUTH_SUCCESS') {
        audioService.playSuccess();
        intelligenceApi
          .getExtendedPlatformStatus(workspaceAccessToken)
          .then((s) => setExtendedStatus(s))
          .catch(() => {});
        onNotify('Meta Platforms Connected', 'Facebook & Instagram Business session authorized.', 'success');
      }
    };
    window.addEventListener('message', onMetaMessage);
    return () => window.removeEventListener('message', onMetaMessage);
  }, [workspaceAccessToken, onNotify]);

  const flowIdForService = (service: WorkspaceServiceId): GoogleOAuthFlowId => {
    switch (service) {
      case 'drive':
        return 'google_drive';
      case 'youtube':
        return 'youtube_read';
      case 'gmail':
        return 'gmail';
      case 'calendar':
        return 'calendar';
      case 'contacts':
        return 'contacts';
      case 'tasks':
        return 'tasks';
      default:
        return 'google_basic';
    }
  };

  const handleAuthorizeFlow = async (flowId: GoogleOAuthFlowId) => {
    setErrorMsg(null);
    if (!user && flowId === 'google_basic') {
      await onSignIn();
      return;
    }
    const res = await connectGoogleFlow(flowId);
    if (res.card?.status === 'CONNECTED' || res.token) {
      audioService.playSuccess();
      onNotify(
        `${oauthFlows[flowId]?.name || 'Google Service'} Authorized`,
        `Verified ${res.email || 'Google Account'} (${res.scopes.length || 1} granted scope).`,
        'success'
      );
      await loadConnections(res.token);
    } else if (res.error) {
      setErrorMsg(res.error);
      audioService.playAlert();
      await loadConnections();
    }
  };

  const handleTestFlow = async (flowId: GoogleOAuthFlowId) => {
    setErrorMsg(null);
    const card = await testGoogleFlow(flowId);
    if (card) {
      if (card.status === 'CONNECTED') {
        audioService.playSuccess();
        onNotify(`${card.name} Verified`, `Live API test passed for ${card.accountIdentity || card.accountEmail || 'account'}.`, 'success');
      } else {
        audioService.playAlert();
        if (card.errorMessage) {
          setErrorMsg(`[${card.errorCode || 'auth_required'}] ${card.errorMessage}`);
        }
      }
      await loadConnections();
    }
  };

  const handleDisconnectFlow = async (flowId: GoogleOAuthFlowId) => {
    setErrorMsg(null);
    await disconnectGoogleFlow(flowId);
    audioService.playDeactivate();
    onNotify(`${oauthFlows[flowId]?.name || 'Service'} Disconnected`, 'Revoked OAuth token and cleared local state.', 'info');
    await loadConnections();
  };

  const handleAuthorizeWorkspace = async (flowId: GoogleOAuthFlowId = 'google_drive') => {
    await handleAuthorizeFlow(flowId);
  };

  const handleRunLiveGoogleTests = async () => {
    const idToken = user ? await getIdToken() : null;
    if (!idToken) {
      setErrorMsg('Sign in with your Google Account first to test live Google & YouTube API endpoints.');
      return;
    }
    setProbingApis(true);
    setErrorMsg(null);
    try {
      const res = await computerWorkspaceApi.runConnectionTests(idToken, workspaceAccessToken);
      setProbeResults(res.results);
      setProbeAccountEmail(res.accountEmail);
      setProbeTestedAt(res.testedAt);
      audioService.playSuccess();
      await loadConnections();
    } catch (err: any) {
      handleApiError(err, 'Live Google API probe failed.');
    } finally {
      setProbingApis(false);
    }
  };

  const handleToggleServicePolicy = async (
    service: WorkspaceServiceId,
    field: 'readEnabled' | 'writeEnabled',
    nextVal: boolean
  ) => {
    const idToken = user ? await getIdToken() : null;
    if (!idToken) return;
    try {
      const res = await computerWorkspaceApi.updatePermissionPolicy(idToken, service, {
        [field]: nextVal,
      });
      setPolicies(res.policies);
      await loadEcosystemOverview();
      audioService.playClick();
    } catch (err: any) {
      handleApiError(err, 'Unable to update service Read/Write policy.');
    }
  };

  const handleInitLaptopPairing = async () => {
    const idToken = user ? await getIdToken() : null;
    if (!idToken) {
      setErrorMsg('Sign in with Google first to generate a Windows Laptop pairing code.');
      return;
    }
    setLaptopPairBusy(true);
    setErrorMsg(null);
    try {
      const session = await deviceEcosystemApi.initLaptopPairing(idToken);
      setLaptopPairing({ code: session.code, expiresAt: session.expiresAt });
      audioService.playClick();
    } catch (err: any) {
      handleApiError(err, 'Unable to generate Windows Laptop pairing code.');
    } finally {
      setLaptopPairBusy(false);
    }
  };

  const triggerConfirmedLaptopAction = (payload: {
    device: EcosystemDeviceSummary;
    actionType: LaptopSafeActionRecord['actionType'];
    targetId: string;
    label: string;
    description: string;
    danger?: boolean;
  }) => {
    setConfirmModal({
      open: true,
      title: `Confirm Windows Action: ${payload.label}`,
      description: payload.description,
      impactSummary: `Device: ${payload.device.deviceName} (${payload.device.deviceModel})\nAction: ${payload.actionType}\nTarget: ${payload.targetId}`,
      confirmLabel: 'Approve & Execute',
      danger: payload.danger,
      onConfirm: async () => {
        const idToken = await getIdToken();
        if (!idToken) return;
        setBusyMsg(`Sending ${payload.label} to ${payload.device.deviceName}...`);
        try {
          await deviceEcosystemApi.queueLaptopAction(idToken, {
            deviceId: payload.device.id,
            actionType: payload.actionType,
            targetId: payload.targetId,
            label: payload.label,
            approvedByUser: true,
          });
          audioService.playSuccess();
          onNotify('Windows Action Queued', `${payload.label} dispatched to ${payload.device.deviceName}.`, 'success');
          await loadEcosystemOverview();
        } catch (err: any) {
          handleApiError(err, 'Failed to queue Windows laptop action.');
        } finally {
          setBusyMsg(null);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleUnpairLaptop = (device: EcosystemDeviceSummary) => {
    setConfirmModal({
      open: true,
      title: `Unpair ${device.deviceName}`,
      description: 'Revoke this Windows Laptop Companion token and close its real-time WebSocket link immediately.',
      impactSummary: `Device: ${device.deviceName}\nHostname: ${device.deviceModel}`,
      confirmLabel: 'Unpair Laptop',
      danger: true,
      onConfirm: async () => {
        const idToken = await getIdToken();
        if (!idToken) return;
        setBusyMsg(`Unpairing ${device.deviceName}...`);
        try {
          await deviceEcosystemApi.unpairLaptop(idToken, device.id);
          audioService.playDeactivate();
          onNotify('Laptop Unpaired', `${device.deviceName} token revoked.`, 'info');
          await loadEcosystemOverview();
        } catch (err: any) {
          handleApiError(err, 'Unable to unpair laptop.');
        } finally {
          setBusyMsg(null);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleEmergencyDisconnectAll = () => {
    setConfirmModal({
      open: true,
      title: 'Emergency Disconnect All Devices & Accounts',
      description:
        'Immediately terminate all active Android & Windows WebSocket links, revoke paired device tokens, and clear Google Workspace OAuth access.',
      impactSummary: `Paired Devices: ${overview?.devices.length || 0}\nGoogle Workspace Session: ${workspaceConnectedEmail || user?.email || 'Active'}`,
      confirmLabel: 'Emergency Disconnect All',
      danger: true,
      onConfirm: async () => {
        const idToken = await getIdToken();
        if (!idToken) return;
        setBusyMsg('Executing Emergency Disconnect across all connected devices & OAuth grants...');
        try {
          const res = await deviceEcosystemApi.emergencyDisconnect(idToken);
          await onDisconnectWorkspace().catch(() => {
            onClearWorkspaceToken();
          });
          audioService.playDeactivate();
          onNotify(
            'Emergency Disconnect Complete',
            `Revoked ${res.laptopsRevoked} laptop(s), ${res.phonesRevoked} phone(s), closed ${res.socketsClosed} socket(s), and cleared OAuth.`,
            'info'
          );
          await loadConnections(null);
        } catch (err: any) {
          handleApiError(err, 'Emergency disconnect failed.');
        } finally {
          setBusyMsg(null);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleDisconnectAll = () => {
    setConfirmModal({
      open: true,
      title: 'Revoke & Disconnect Google Workspace',
      description:
        'SHEIKH AI will immediately revoke the in-memory OAuth access token with Google and mark Gmail, Google Calendar, Google Drive, YouTube, Google Contacts, and Google Tasks disconnected.',
      impactSummary: `Account: ${workspaceConnectedEmail || user?.email || 'Current User'}\nServices: Gmail, Calendar, Drive, YouTube, Contacts, Tasks`,
      confirmLabel: 'Disconnect & Revoke',
      danger: true,
      onConfirm: async () => {
        setBusyMsg('Revoking OAuth access...');
        try {
          await onDisconnectWorkspace();
          setGmailMessages([]);
          setSelectedEmail(null);
          setCalendarEvents([]);
          setDriveFiles([]);
          setSelectedDriveDoc(null);
          setContacts([]);
          setGoogleTasks([]);
          setTaskLists([]);
          audioService.playDeactivate();
          await loadConnections(null);
        } finally {
          setBusyMsg(null);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleDisconnectSingleService = (card: WorkspaceConnectionCard) => {
    setConfirmModal({
      open: true,
      title: `Disconnect ${card.name}`,
      description: `Mark ${card.name} as disconnected in your SHEIKH AI workspace connections. To revoke the underlying Google OAuth grant completely, use Revoke Access.`,
      impactSummary: `Service: ${card.name} (${card.service})\nAccount: ${card.accountEmail || workspaceConnectedEmail || user?.email || 'Current User'}`,
      confirmLabel: `Disconnect ${card.name}`,
      danger: true,
      onConfirm: async () => {
        const idToken = await getIdToken();
        if (!idToken) return;
        setBusyMsg(`Disconnecting ${card.name}...`);
        try {
          await computerWorkspaceApi.disconnectService(idToken, card.service as WorkspaceServiceId);
          audioService.playDeactivate();
          onNotify('Service Disconnected', `${card.name} marked as disconnected.`, 'info');
          await loadConnections();
        } catch (err: any) {
          handleApiError(err, `Failed to disconnect ${card.name}.`);
        } finally {
          setBusyMsg(null);
          setConfirmModal(null);
        }
      },
    });
  };

  // === GMAIL HANDLERS ===
  const loadGmailInbox = async (q?: string) => {
    const idToken = await getIdToken();
    if (!idToken) return;
    setErrorMsg(null);
    setBusyMsg('Fetching Gmail Inbox...');
    try {
      const res = await computerWorkspaceApi.listGmail(idToken, workspaceAccessToken, q ?? gmailQuery);
      setGmailMessages(res.messages);
      await loadConnections();
    } catch (err: any) {
      handleApiError(err, 'Failed to fetch Gmail messages.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleOpenEmail = async (id: string) => {
    const idToken = await getIdToken();
    if (!idToken) return;
    setErrorMsg(null);
    setBusyMsg('Reading email...');
    setThreadSummary('');
    try {
      const res = await computerWorkspaceApi.readGmailMessage(idToken, workspaceAccessToken, id);
      setSelectedEmail(res.message);
      setComposeTo(res.message.from);
      setComposeSubject(res.message.subject.startsWith('Re:') ? res.message.subject : `Re: ${res.message.subject}`);
      setComposeThreadId(res.message.threadId);
    } catch (err: any) {
      handleApiError(err, 'Failed to read email.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSummarizeThread = async (threadId: string) => {
    const idToken = await getIdToken();
    if (!idToken) return;
    setBusyMsg('Summarizing thread...');
    onOrbStateChange('thinking');
    try {
      const res = await computerWorkspaceApi.summarizeGmailThread(idToken, workspaceAccessToken, threadId);
      setThreadSummary(res.summary);
      audioService.playSuccess();
    } catch (err: any) {
      handleApiError(err, 'Failed to summarize thread.');
    } finally {
      setBusyMsg(null);
      onOrbStateChange('idle');
    }
  };

  const handleSaveDraft = async () => {
    const idToken = await getIdToken();
    if (!idToken) return;
    setErrorMsg(null);
    setBusyMsg('Saving Gmail Draft...');
    try {
      const res = await computerWorkspaceApi.createGmailDraft(idToken, workspaceAccessToken, {
        to: composeTo,
        subject: composeSubject,
        body: composeBody,
        threadId: composeThreadId,
      });
      audioService.playSuccess();
      onNotify('Gmail Draft Saved', `Saved draft #${res.draftId} in your Gmail account.`, 'success');
      await loadConnections();
    } catch (err: any) {
      handleApiError(err, 'Failed to save Gmail draft.');
    } finally {
      setBusyMsg(null);
    }
  };

  const triggerConfirmedEmailSend = () => {
    if (!composeTo.trim() || !composeSubject.trim() || !composeBody.trim()) {
      setErrorMsg('Recipient, subject, and message body are required before sending.');
      return;
    }
    setConfirmModal({
      open: true,
      title: 'Confirm Outbound Gmail Message',
      description: 'You are about to send a real email from your connected Gmail account.',
      impactSummary: `To: ${composeTo}\nSubject: ${composeSubject}\n\n${composeBody.slice(0, 400)}`,
      confirmLabel: 'Send Email Now',
      onConfirm: async () => {
        const idToken = await getIdToken();
        if (!idToken) return;
        setBusyMsg('Sending email via Gmail...');
        try {
          await computerWorkspaceApi.sendGmailMessage(idToken, workspaceAccessToken, {
            to: composeTo,
            subject: composeSubject,
            body: composeBody,
            threadId: composeThreadId,
            confirmed: true,
          });
          audioService.playSuccess();
          onNotify('Email Sent', `Sent "${composeSubject}" to ${composeTo}.`, 'success');
          setComposeBody('');
          await loadConnections();
        } catch (err: any) {
          handleApiError(err, 'Failed to send email.');
        } finally {
          setBusyMsg(null);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleLabelAction = async (
    id: string,
    action: 'archive' | 'star' | 'unstar' | 'mark_read' | 'mark_unread' | 'trash'
  ) => {
    if (action === 'trash') {
      setConfirmModal({
        open: true,
        title: 'Confirm Move Email to Trash',
        description: 'Moving an email to Gmail Trash removes it from your inbox.',
        impactSummary: `Message ID: ${id}`,
        confirmLabel: 'Move to Trash',
        danger: true,
        onConfirm: async () => {
          const idToken = await getIdToken();
          if (!idToken) return;
          try {
            await computerWorkspaceApi.modifyGmailLabels(idToken, workspaceAccessToken, id, 'trash', true);
            setSelectedEmail(null);
            await loadGmailInbox();
          } catch (err: any) {
            handleApiError(err, 'Failed to trash message.');
          } finally {
            setConfirmModal(null);
          }
        },
      });
      return;
    }

    const idToken = await getIdToken();
    if (!idToken) return;
    try {
      await computerWorkspaceApi.modifyGmailLabels(idToken, workspaceAccessToken, id, action, false);
      await loadGmailInbox();
    } catch (err: any) {
      handleApiError(err, 'Failed to modify message labels.');
    }
  };

  // === CALENDAR HANDLERS ===
  const loadCalendarEvents = async (q?: string) => {
    const idToken = await getIdToken();
    if (!idToken) return;
    setErrorMsg(null);
    setBusyMsg('Loading Google Calendar...');
    try {
      const res = await computerWorkspaceApi.listCalendarEvents(idToken, workspaceAccessToken, q ?? calendarQuery);
      setCalendarEvents(res.events);
      await loadConnections();
    } catch (err: any) {
      handleApiError(err, 'Failed to fetch Calendar events.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleCheckFreeBusy = async () => {
    const idToken = await getIdToken();
    if (!idToken) return;
    setBusyMsg('Checking availability...');
    try {
      const now = new Date();
      const end = new Date(now.getTime() + 48 * 3600_000);
      const res = await computerWorkspaceApi.checkFreeBusy(idToken, workspaceAccessToken, now.toISOString(), end.toISOString());
      setFreeBusyResult(res.busyBlocks);
    } catch (err: any) {
      handleApiError(err, 'Failed to check Free/Busy.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSummarizeSchedule = async () => {
    const idToken = await getIdToken();
    if (!idToken) return;
    setBusyMsg('Synthesizing schedule briefing...');
    onOrbStateChange('thinking');
    try {
      const res = await computerWorkspaceApi.summarizeSchedule(idToken, workspaceAccessToken);
      setScheduleBrief(res.summary);
      setCalendarEvents(res.events);
      audioService.playSuccess();
    } catch (err: any) {
      handleApiError(err, 'Failed to summarize schedule.');
    } finally {
      setBusyMsg(null);
      onOrbStateChange('idle');
    }
  };

  const triggerConfirmedCreateEvent = () => {
    if (!newEventTitle.trim() || !newEventStart || !newEventEnd) {
      setErrorMsg('Event title, start time, and end time are required.');
      return;
    }
    setConfirmModal({
      open: true,
      title: 'Confirm Create Google Calendar Event',
      description: 'This will create a real event on your primary Google Calendar.',
      impactSummary: `Title: ${newEventTitle}\nStart: ${newEventStart}\nEnd: ${newEventEnd}\nLocation: ${newEventLocation || 'None'}\nReminder: ${newEventReminder} min popup`,
      confirmLabel: 'Create Event',
      onConfirm: async () => {
        const idToken = await getIdToken();
        if (!idToken) return;
        setBusyMsg('Creating Calendar event...');
        try {
          await computerWorkspaceApi.createCalendarEvent(idToken, workspaceAccessToken, {
            summary: newEventTitle,
            location: newEventLocation || undefined,
            startIso: new Date(newEventStart).toISOString(),
            endIso: new Date(newEventEnd).toISOString(),
            reminderMinutes: Number(newEventReminder) || 15,
            confirmed: true,
          });
          setNewEventTitle('');
          audioService.playSuccess();
          onNotify('Event Created', `Scheduled "${newEventTitle}" on Google Calendar.`, 'success');
          await loadCalendarEvents();
        } catch (err: any) {
          handleApiError(err, 'Failed to create Calendar event.');
        } finally {
          setBusyMsg(null);
          setConfirmModal(null);
        }
      },
    });
  };

  const triggerConfirmedCancelEvent = (ev: CalendarEventItem) => {
    setConfirmModal({
      open: true,
      title: 'Confirm Cancel Calendar Event',
      description: 'This permanently deletes/cancels the event from your Google Calendar.',
      impactSummary: `${ev.summary}\n${ev.start}`,
      confirmLabel: 'Cancel Event',
      danger: true,
      onConfirm: async () => {
        const idToken = await getIdToken();
        if (!idToken) return;
        setBusyMsg('Canceling event...');
        try {
          await computerWorkspaceApi.cancelCalendarEvent(idToken, workspaceAccessToken, ev.id, true);
          audioService.playSuccess();
          await loadCalendarEvents();
        } catch (err: any) {
          handleApiError(err, 'Failed to cancel event.');
        } finally {
          setBusyMsg(null);
          setConfirmModal(null);
        }
      },
    });
  };

  // === DRIVE HANDLERS ===
  const loadDriveFiles = async (q?: string) => {
    const idToken = await getIdToken();
    if (!idToken) return;
    setErrorMsg(null);
    setBusyMsg('Loading Google Drive...');
    try {
      const res = await computerWorkspaceApi.listDriveFiles(idToken, workspaceAccessToken, q ?? driveQuery);
      setDriveFiles(res.files);
      await loadConnections();
    } catch (err: any) {
      handleApiError(err, 'Failed to load Google Drive files.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleReadDriveFile = async (fileId: string) => {
    const idToken = await getIdToken();
    if (!idToken) return;
    setBusyMsg('Reading Drive document...');
    try {
      const doc = await computerWorkspaceApi.readDriveFile(idToken, workspaceAccessToken, fileId);
      setSelectedDriveDoc(doc);
      await loadConnections();
    } catch (err: any) {
      handleApiError(err, 'Failed to read Google Drive file.');
    } finally {
      setBusyMsg(null);
    }
  };

  const triggerConfirmedUploadReport = () => {
    if (!uploadDocTitle.trim() || !uploadDocContent.trim()) {
      setErrorMsg('Document title and content are required.');
      return;
    }
    setConfirmModal({
      open: true,
      title: 'Confirm Create Google Doc in Drive',
      description: 'SHEIKH AI will upload this document into your authorized Google Drive.',
      impactSummary: `Title: ${uploadDocTitle}\nCharacters: ${uploadDocContent.length}`,
      confirmLabel: 'Upload to Drive',
      onConfirm: async () => {
        const idToken = await getIdToken();
        if (!idToken) return;
        setBusyMsg('Uploading to Google Drive...');
        try {
          const res = await computerWorkspaceApi.uploadReportToDrive(idToken, workspaceAccessToken, {
            title: uploadDocTitle,
            content: uploadDocContent,
            asGoogleDoc: true,
            confirmed: true,
          });
          setUploadDocTitle('');
          setUploadDocContent('');
          audioService.playSuccess();
          onNotify('Uploaded to Google Drive', `Created "${res.file.name}" in Google Drive.`, 'success');
          await loadDriveFiles();
        } catch (err: any) {
          handleApiError(err, 'Drive upload failed.');
        } finally {
          setBusyMsg(null);
          setConfirmModal(null);
        }
      },
    });
  };

  // === CONTACTS HANDLERS ===
  const loadContacts = async (q?: string) => {
    const idToken = await getIdToken();
    if (!idToken) return;
    setErrorMsg(null);
    setBusyMsg('Loading Google Contacts...');
    try {
      const res = await computerWorkspaceApi.listContacts(idToken, workspaceAccessToken, q ?? contactsQuery);
      setContacts(res.contacts);
      await loadConnections();
    } catch (err: any) {
      handleApiError(err, 'Failed to load Google Contacts.');
    } finally {
      setBusyMsg(null);
    }
  };

  // === GOOGLE TASKS HANDLERS ===
  const loadGoogleTasksData = async (listIdOverride?: string) => {
    const idToken = await getIdToken();
    if (!idToken) return;
    setErrorMsg(null);
    setBusyMsg('Loading Google Tasks...');
    try {
      const targetList = listIdOverride || selectedTaskListId || '@default';
      const [listsRes, tasksRes] = await Promise.all([
        computerWorkspaceApi.listTaskLists(idToken, workspaceAccessToken),
        computerWorkspaceApi.listTasks(idToken, workspaceAccessToken, targetList, true),
      ]);
      setTaskLists(listsRes.lists);
      setGoogleTasks(tasksRes.tasks);
      await loadConnections();
    } catch (err: any) {
      handleApiError(err, 'Failed to load Google Tasks.');
    } finally {
      setBusyMsg(null);
    }
  };

  const triggerConfirmedCreateTask = () => {
    if (!newTaskTitle.trim()) {
      setErrorMsg('Task title is required.');
      return;
    }
    setConfirmModal({
      open: true,
      title: 'Confirm Create Google Task',
      description: 'This will add a real task to your connected Google Tasks list.',
      impactSummary: `Title: ${newTaskTitle}\nDue: ${newTaskDue || 'No due date'}\nList: ${selectedTaskListId}`,
      confirmLabel: 'Create Google Task',
      onConfirm: async () => {
        const idToken = await getIdToken();
        if (!idToken) return;
        setBusyMsg('Creating Google Task...');
        try {
          await computerWorkspaceApi.createTask(idToken, workspaceAccessToken, {
            title: newTaskTitle.trim(),
            notes: newTaskNotes.trim() || undefined,
            due: newTaskDue || undefined,
            tasklistId: selectedTaskListId,
            confirmed: true,
          });
          setNewTaskTitle('');
          setNewTaskNotes('');
          setNewTaskDue('');
          audioService.playSuccess();
          onNotify('Google Task Created', 'Added task to your Google Tasks list.', 'success');
          await loadGoogleTasksData(selectedTaskListId);
        } catch (err: any) {
          handleApiError(err, 'Failed to create Google Task.');
        } finally {
          setBusyMsg(null);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleToggleTaskStatus = async (task: GoogleTaskItem) => {
    const idToken = await getIdToken();
    if (!idToken) return;
    setErrorMsg(null);
    setBusyMsg('Updating task status...');
    try {
      const nextCompleted = task.status !== 'completed';
      const res = await computerWorkspaceApi.toggleTaskStatus(
        idToken,
        workspaceAccessToken,
        task.id,
        nextCompleted,
        task.tasklistId || selectedTaskListId
      );
      setGoogleTasks((prev) => prev.map((item) => (item.id === task.id ? res.task : item)));
      audioService.playSuccess();
    } catch (err: any) {
      handleApiError(err, 'Failed to update Google Task.');
    } finally {
      setBusyMsg(null);
    }
  };

  if (authLoading) {
    return (
      <div className="titanium-panel rounded-2xl p-10 flex items-center justify-center gap-3 text-slate-300">
        <Loader2 className="animate-spin text-cyan-400" size={20} />
        <span className="text-sm font-mono">Loading Universal Connectivity Center...</span>
      </div>
    );
  }

  const gmailAuthorized = oauthFlows.gmail?.status === 'CONNECTED';
  const calendarAuthorized = oauthFlows.calendar?.status === 'CONNECTED';
  const driveAuthorized = oauthFlows.google_drive?.status === 'CONNECTED';
  const contactsAuthorized = oauthFlows.contacts?.status === 'CONNECTED';
  const tasksAuthorized = oauthFlows.tasks?.status === 'CONNECTED';
  const anyFlowConnected =
    gmailAuthorized ||
    calendarAuthorized ||
    driveAuthorized ||
    contactsAuthorized ||
    tasksAuthorized ||
    oauthFlows.youtube_read?.status === 'CONNECTED' ||
    oauthFlows.youtube_manage?.status === 'CONNECTED' ||
    oauthFlows.youtube_analytics?.status === 'CONNECTED' ||
    oauthFlows.youtube_revenue?.status === 'CONNECTED';
  const workspaceAuthorized = anyFlowConnected || Boolean(workspaceAccessToken);
  const phonesList = (overview?.devices || []).filter((d) => d.kind === 'android');
  const laptopsList = (overview?.devices || []).filter((d) => d.kind === 'windows_laptop');

  const iconForService = (service: string) => {
    switch (service) {
      case 'gmail':
        return <Mail size={18} className="text-rose-400" />;
      case 'calendar':
        return <Calendar size={18} className="text-sky-400" />;
      case 'drive':
        return <HardDrive size={18} className="text-emerald-400" />;
      case 'youtube':
        return <Youtube size={18} className="text-red-400" />;
      case 'contacts':
        return <Users size={18} className="text-amber-300" />;
      case 'tasks':
        return <CheckSquare size={18} className="text-cyan-300" />;
      case 'browser':
        return <Globe size={18} className="text-cyan-400" />;
      default:
        return <Search size={18} className="text-indigo-400" />;
    }
  };

  return (
    <div className="space-y-5 pb-12" data-testid="universal-connectivity-center">
      {/* Header & Global Ecosystem Controls */}
      <div className="titanium-panel rounded-2xl p-5 md:p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-slate-400/20">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg md:text-xl font-bold text-slate-100">
              Universal Connectivity Center
            </h2>
            <span
              className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${
                wsConnected
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400'
              }`}
            >
              {wsConnected ? 'WS LIVE SYNC' : user ? 'WS STANDBY' : 'GUEST PROBE'}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Honest live state across devices, Google Account, YouTube Studio, Workspace APIs, applications, cloud services, and specialist agents.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadConnections()}
            disabled={loading}
            className="px-3 py-2 rounded-lg bg-[#0b1018] border border-slate-700 hover:border-slate-500 text-xs font-mono text-slate-200 flex items-center gap-1.5"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Verify Status
          </button>

          {!user ? (
            <button
              type="button"
              onClick={() => onSignIn()}
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
            >
              <ShieldCheck size={14} />
              Sign In with Google
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleRunLiveGoogleTests}
                disabled={probingApis}
                className="px-3 py-2 rounded-lg bg-[#0b1018] border border-cyan-500/35 hover:border-cyan-400/60 text-xs font-mono text-cyan-200 flex items-center gap-1.5"
              >
                {probingApis ? <Loader2 size={13} className="animate-spin" /> : <Activity size={13} />}
                Test Live Google APIs
              </button>

              <button
                type="button"
                onClick={() => setActiveCategory('google_account')}
                disabled={workspaceConnecting}
                className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-900 text-xs font-semibold flex items-center gap-2 border border-slate-300 shadow-xs transition-all"
              >
                {workspaceConnecting ? (
                  <Loader2 size={14} className="animate-spin text-slate-700" />
                ) : (
                  <ShieldCheck size={14} className="text-emerald-600" />
                )}
                <span>{anyFlowConnected ? 'Manage Google Scopes' : 'Connect Google Services'}</span>
              </button>

              <button
                type="button"
                onClick={handleEmergencyDisconnectAll}
                className="px-3 py-2 rounded-lg bg-rose-950/55 border border-rose-500/45 hover:bg-rose-900/70 text-xs font-mono text-rose-200 flex items-center gap-1.5"
                title="Disconnect all paired phones, laptops, WebSockets, and OAuth grants immediately"
              >
                <Power size={13} />
                Emergency Disconnect
              </button>
            </>
          )}
        </div>
      </div>

      {/* 10-Category Universal Connectivity Bar */}
      <div
        className="flex flex-wrap items-center gap-1.5 p-2 rounded-2xl bg-[#070a10]/90 border border-slate-400/18"
        role="tablist"
        aria-label="Universal Connectivity Categories"
      >
        {CONNECTIVITY_CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const active = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-connectivity-category={cat.id}
              onClick={() => {
                audioService.playClick();
                setActiveCategory(cat.id);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-all ${
                active
                  ? 'bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 shadow-xs'
                  : 'bg-[#0b1018]/70 border border-slate-800/80 text-slate-400 hover:text-slate-100 hover:border-slate-600/60'
              }`}
            >
              <Icon size={13} className={active ? 'text-cyan-300' : 'text-slate-400'} />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Honest Auth / Error Banners */}
      {!user && (
        <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200">
          <div className="flex items-center gap-2.5">
            <ShieldAlert size={16} className="text-amber-400 shrink-0" />
            <span>
              <strong>AUTHORIZATION REQUIRED:</strong> Sign in with Google to pair new phones/laptops, probe Gmail/Drive/Calendar/YouTube Studio, and authorize device controls.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSignIn()}
            className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold shrink-0"
          >
            Sign In with Google
          </button>
        </div>
      )}

      {user && (!anyFlowConnected || needsReauthBanner) && (
        <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200">
          <div className="flex items-center gap-2.5">
            <ShieldAlert size={16} className="text-amber-400 shrink-0" />
            <span>
              {needsReauthBanner
                ? 'One or more Google OAuth authorizations expired or need consent. Reconnect the required service card individually.'
                : 'INCREMENTAL AUTHORIZATION: Basic Google Sign-In stays minimal. Authorize Google Drive, YouTube Channel, YouTube Management, YouTube Analytics, Revenue Analytics, or Workspace services separately.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveCategory('google_account')}
            className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold shrink-0"
          >
            Open Google Connections
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-mono text-rose-300 hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      {/* CATEGORY 1: MY DEVICES */}
      {activeCategory === 'my_devices' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="titanium-panel rounded-xl p-4">
              <div className="text-[10px] font-mono uppercase text-slate-400">Connected Devices</div>
              <div className="text-2xl font-bold font-mono text-emerald-300 mt-1">
                {overview?.summaryCounts.connectedDevices ?? 0}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {overview?.summaryCounts.offlineDevices ?? 0} offline
              </div>
            </div>
            <div className="titanium-panel rounded-xl p-4">
              <div className="text-[10px] font-mono uppercase text-slate-400">Google &amp; YouTube</div>
              <div className="text-2xl font-bold font-mono text-cyan-300 mt-1">
                {overview?.summaryCounts.connectedGoogleServices ?? 0}/6
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {workspaceAuthorized ? 'OAuth Active' : 'Authorization Required'}
              </div>
            </div>
            <div className="titanium-panel rounded-xl p-4">
              <div className="text-[10px] font-mono uppercase text-slate-400">WebSocket Hub</div>
              <div className="text-base font-bold font-mono text-slate-100 mt-2">
                {wsConnected ? 'CONNECTED' : overview?.wsRelayReady ? 'READY' : 'OFFLINE'}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {overview?.connectedWsClients ?? 0} active socket(s)
              </div>
            </div>
            <div className="titanium-panel rounded-xl p-4">
              <div className="text-[10px] font-mono uppercase text-slate-400">Agents &amp; Approvals</div>
              <div className="text-2xl font-bold font-mono text-[#ebd29a] mt-1">
                {overview?.summaryCounts.readyAgents ?? 20}/{overview?.summaryCounts.totalAgents ?? 20}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {overview?.summaryCounts.pendingApprovals ?? 0} pending approval(s)
              </div>
            </div>
          </div>

          {(!overview || overview.devices.length === 0) ? (
            <div className="titanium-panel rounded-2xl p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-slate-900 border border-slate-700 text-slate-400 flex items-center justify-center mx-auto">
                <Cpu size={22} />
              </div>
              <div>
                <div className="inline-block px-2.5 py-0.5 rounded border text-[10px] font-mono uppercase mb-2 bg-slate-900 border-slate-700 text-slate-400">
                  NOT CONFIGURED
                </div>
                <h3 className="text-base font-semibold text-slate-100">No Paired Devices Connected</h3>
                <p className="text-xs text-slate-400 max-w-lg mx-auto mt-1">
                  SHEIKH AI only reports devices with real verified pairing and active telemetry. Connect your Android phone or Windows laptop below.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveCategory('phone_connect')}
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
                >
                  <Smartphone size={14} /> Open Phone Connect
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCategory('laptop_connect')}
                  className="px-4 py-2 rounded-xl bg-[#0d131d] hover:bg-[#151e2e] border border-slate-600/60 text-slate-100 font-semibold text-xs flex items-center gap-1.5"
                >
                  <Laptop size={14} /> Open Laptop Connect
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {overview.devices.map((dev) => (
                <div key={dev.id} className="titanium-panel rounded-2xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-cyan-300">
                        {dev.kind === 'android' ? <Smartphone size={18} /> : <Laptop size={18} />}
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-100">{dev.deviceName}</h3>
                        <p className="text-[11px] font-mono text-slate-400">
                          {dev.deviceModel} · {dev.osVersion}
                        </p>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${stateBadgeStyle(dev.state)}`}>
                      {dev.state}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                    <div className="p-2.5 rounded-lg bg-[#070b13] border border-slate-800">
                      <span className="text-slate-500 block text-[10px]">WebSocket Link</span>
                      <span className={dev.wsConnected ? 'text-emerald-300' : 'text-slate-400'}>
                        {dev.wsConnected ? 'CONNECTED' : 'OFFLINE'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#070b13] border border-slate-800">
                      <span className="text-slate-500 block text-[10px]">Last Sync</span>
                      <span className="text-slate-200">{new Date(dev.lastSeenAt).toLocaleTimeString()}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(dev.permissions)
                      .filter(([, enabled]) => Boolean(enabled))
                      .map(([perm]) => (
                        <span
                          key={perm}
                          className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-mono text-emerald-300"
                        >
                          {perm}
                        </span>
                      ))}
                  </div>

                  <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setActiveCategory(dev.kind === 'android' ? 'phone_connect' : 'laptop_connect')}
                      className="text-cyan-300 hover:underline font-medium"
                    >
                      Manage {dev.kind === 'android' ? 'Phone' : 'Laptop'} Controls →
                    </button>
                    {dev.kind === 'windows_laptop' && user && (
                      <button
                        type="button"
                        onClick={() => handleUnpairLaptop(dev)}
                        className="text-rose-400 hover:text-rose-300 font-mono text-[11px]"
                      >
                        Disconnect
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CATEGORY 2: GOOGLE ACCOUNT + SEPARATE OAUTH CONNECTION CARDS + LIVE API PROBES */}
      {activeCategory === 'google_account' && (
        <div className="space-y-5">
          {oauthDiagnostic && (
            <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-500/45 text-xs text-rose-100 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-rose-300 uppercase">
                  OAuth Diagnostic · Flow: {oauthDiagnostic.flowId} ({oauthDiagnostic.code})
                </span>
                <button
                  type="button"
                  onClick={clearOAuthDiagnostic}
                  className="text-[11px] font-mono text-rose-300 hover:text-white"
                >
                  Dismiss
                </button>
              </div>
              <p className="text-rose-200">{oauthDiagnostic.message}</p>
              <div className="text-[11px] font-mono text-rose-300/80">
                Requested Scopes: {oauthDiagnostic.requestedScopes.join(', ')}
              </div>
            </div>
          )}

          {/* Header Summary + Global Probe / Revoke Controls */}
          <div className="titanium-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Google Account &amp; Incremental OAuth Connections
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Each Google &amp; YouTube permission runs in its own isolated authorization flow so incompatible scopes are never bundled together.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded border text-[10px] font-mono uppercase ${flowStatusBadgeStyle(
                  oauthFlows.google_basic?.status || (user ? 'CONNECTED' : 'NOT CONNECTED')
                )}`}
              >
                {oauthFlows.google_basic?.status || (user ? 'CONNECTED' : 'NOT CONNECTED')}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#070b13] border border-slate-800">
                <span className="text-[10px] font-mono uppercase text-slate-500 block">Signed-In Google Account</span>
                <span className="text-slate-100 font-medium mt-1 block">{user?.email || 'Not signed in'}</span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#070b13] border border-slate-800">
                <span className="text-[10px] font-mono uppercase text-slate-500 block">Authorized Service Flows</span>
                <span className="text-slate-100 font-mono mt-1 block">
                  {CORE_GOOGLE_YOUTUBE_FLOW_ORDER.filter((id) => oauthFlows[id]?.status === 'CONNECTED').length}/
                  {CORE_GOOGLE_YOUTUBE_FLOW_ORDER.length} Core Connected
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#070b13] border border-slate-800">
                <span className="text-[10px] font-mono uppercase text-slate-500 block">Last Live Probe</span>
                <span className="text-slate-100 font-mono mt-1 block">
                  {probeTestedAt ? new Date(probeTestedAt).toLocaleTimeString() : 'Click Test Live APIs'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleRunLiveGoogleTests}
                disabled={!user || probingApis}
                className="px-4 py-2 rounded-xl bg-[#0b1018] border border-cyan-400/40 text-cyan-200 hover:bg-[#121a28] disabled:opacity-45 font-mono text-xs flex items-center gap-1.5"
              >
                {probingApis ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                Test All Connected Google &amp; YouTube APIs
              </button>
              <button
                type="button"
                onClick={() => refreshOAuthFlows()}
                disabled={!user}
                className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-slate-200 hover:border-slate-500 disabled:opacity-45"
              >
                Refresh Flow States
              </button>
              {anyFlowConnected && (
                <button
                  type="button"
                  onClick={() => handleDisconnectAll()}
                  className="px-4 py-2 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-300 text-xs font-mono"
                >
                  Revoke All OAuth Grants
                </button>
              )}
            </div>
          </div>

          {/* Explicit 6 Core Google & YouTube Connection Cards */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-mono uppercase tracking-wider text-slate-400">
              Separate Google &amp; YouTube Authorization Flows
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" data-testid="oauth-core-flow-cards">
              {CORE_GOOGLE_YOUTUBE_FLOW_ORDER.map((flowId) => {
                const card: GoogleOAuthFlowCard = oauthFlows[flowId];
                if (!card) return null;
                const isConnectingThis = connectingFlowId === flowId || card.status === 'CONNECTING';
                return (
                  <div
                    key={flowId}
                    data-oauth-flow={flowId}
                    className="titanium-panel rounded-2xl p-5 flex flex-col justify-between space-y-3.5 border border-slate-800/90"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h5 className="text-sm font-semibold text-slate-100">{card.name}</h5>
                          <p className="text-[11px] font-mono text-slate-400">{card.apiEndpointLabel}</p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase shrink-0 ${flowStatusBadgeStyle(
                            card.status
                          )}`}
                        >
                          {card.status}
                        </span>
                      </div>

                      <p className="text-xs text-slate-400 leading-relaxed">{card.description}</p>

                      {card.accountIdentity && (
                        <div className="text-[11px] font-mono text-cyan-200 truncate">
                          Identity: {card.accountIdentity}
                        </div>
                      )}

                      <div className="space-y-1">
                        {card.requestedScopes.map((sc) => {
                          const granted =
                            card.status === 'CONNECTED' &&
                            (card.grantedScopes.includes(sc) || flowId === 'google_basic');
                          return (
                            <div
                              key={sc}
                              className="text-[10px] font-mono px-2 py-1 rounded bg-[#070b13] border border-slate-800 flex items-center justify-between gap-2"
                            >
                              <span className="truncate text-slate-300">
                                {sc.replace('https://www.googleapis.com/auth/', '')}
                              </span>
                              <span className={granted ? 'text-emerald-400' : 'text-slate-500'}>
                                {granted ? 'GRANTED' : 'NOT GRANTED'}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {card.errorMessage && (
                        <div className="p-2.5 rounded-lg bg-rose-950/35 border border-rose-500/35 text-[11px] text-rose-200 leading-snug">
                          {card.errorCode ? `[${card.errorCode}] ` : ''}
                          {card.errorMessage}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-800/80 space-y-2">
                      <div className="text-[10px] font-mono text-slate-500 flex items-center justify-between">
                        <span>
                          {card.lastApiTestAt
                            ? `Tested ${new Date(card.lastApiTestAt).toLocaleTimeString()}`
                            : 'Not tested yet'}
                        </span>
                        {card.expiresAt && (
                          <span>Exp {new Date(card.expiresAt).toLocaleTimeString()}</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleAuthorizeFlow(flowId)}
                          disabled={Boolean(connectingFlowId)}
                          className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                        >
                          {isConnectingThis && <Loader2 size={12} className="animate-spin" />}
                          <span>
                            {card.status === 'CONNECTED'
                              ? 'Reconnect'
                              : card.status === 'AUTHORIZATION REQUIRED'
                              ? 'Reauthorize'
                              : 'Connect'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTestFlow(flowId)}
                          disabled={!user}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-[11px] font-mono text-slate-200 disabled:opacity-45"
                        >
                          Test API
                        </button>
                        {flowId !== 'google_basic' && card.status !== 'NOT CONNECTED' && (
                          <button
                            type="button"
                            onClick={() => handleDisconnectFlow(flowId)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-950/40 border border-rose-500/35 text-[11px] font-mono text-rose-300 hover:bg-rose-900/50"
                          >
                            Disconnect
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Incremental Workspace Flows (Gmail, Calendar, Contacts, Tasks, YouTube Upload) */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-mono uppercase tracking-wider text-slate-400">
              Additional Incremental Workspace &amp; Upload Flows
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
              {(['gmail', 'calendar', 'contacts', 'tasks', 'youtube_upload'] as GoogleOAuthFlowId[]).map((flowId) => {
                const card = oauthFlows[flowId];
                if (!card) return null;
                return (
                  <div key={flowId} className="titanium-panel rounded-xl p-4 flex flex-col justify-between space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-slate-100">{card.name}</span>
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono uppercase ${flowStatusBadgeStyle(card.status)}`}>
                          {card.status}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 truncate">
                        {card.requestedScopes[0]?.replace('https://www.googleapis.com/auth/', '')}
                      </div>
                      {card.errorMessage && (
                        <p className="text-[10px] text-amber-300 line-clamp-2">{card.errorMessage}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 pt-2 border-t border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => handleAuthorizeFlow(flowId)}
                        disabled={Boolean(connectingFlowId)}
                        className="px-2.5 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-semibold"
                      >
                        {card.status === 'CONNECTED' ? 'Reconnect' : 'Connect'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTestFlow(flowId)}
                        disabled={!user}
                        className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-200"
                      >
                        Test
                      </button>
                      {card.status !== 'NOT CONNECTED' && (
                        <button
                          type="button"
                          onClick={() => handleDisconnectFlow(flowId)}
                          className="px-2 py-1 rounded bg-rose-950/40 border border-rose-500/35 text-[10px] font-mono text-rose-300"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Cloud Project OAuth Configuration Verification Summary */}
          {cloudOAuthConfig && (
            <div className="titanium-panel rounded-2xl p-5 space-y-3 border border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-mono uppercase tracking-wider text-slate-300">
                  Verified Google Cloud &amp; Firebase OAuth Configuration
                </h4>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                      cloudOAuthConfig.clientCredentialStatus === 'valid'
                        ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/35'
                        : cloudOAuthConfig.clientCredentialStatus === 'invalid_client' ||
                          cloudOAuthConfig.clientCredentialStatus === 'mismatch'
                        ? 'text-rose-300 bg-rose-500/10 border-rose-500/40'
                        : 'text-amber-300 bg-amber-500/10 border-amber-500/35'
                    }`}
                  >
                    {cloudOAuthConfig.authCodeFlowEnabled
                      ? `SERVER AUTH-CODE PKCE · ${cloudOAuthConfig.clientCredentialStatus.toUpperCase()}`
                      : 'SCOPED POPUP OAUTH ACTIVE'}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      setVerifyingOAuthClient(true);
                      try {
                        await verifyOAuthClientConfig();
                      } finally {
                        setVerifyingOAuthClient(false);
                      }
                    }}
                    disabled={verifyingOAuthClient}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-[10px] font-mono text-cyan-300 disabled:opacity-50"
                  >
                    {verifyingOAuthClient ? 'Checking...' : 'Verify Client Credentials'}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-[11px] font-mono">
                <div className="p-2.5 rounded-lg bg-[#070b13] border border-slate-800">
                  <span className="text-slate-500 block">Project ID</span>
                  <span className="text-slate-200">{cloudOAuthConfig.projectId}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-[#070b13] border border-slate-800">
                  <span className="text-slate-500 block">Web OAuth Client ID ({cloudOAuthConfig.clientIdSource})</span>
                  <span className={cloudOAuthConfig.clientIdMatchesExpected ? 'text-emerald-300 truncate block' : 'text-rose-300 truncate block'}>
                    {cloudOAuthConfig.oAuthClientIdMasked} · {cloudOAuthConfig.clientIdMatchesExpected ? 'MATCHES' : 'MISMATCH'}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-[#070b13] border border-slate-800">
                  <span className="text-slate-500 block">Server Client Secret</span>
                  <span className={cloudOAuthConfig.clientSecretConfigured ? 'text-emerald-300' : 'text-amber-300'}>
                    {cloudOAuthConfig.clientSecretConfigured
                      ? `CONFIGURED (${cloudOAuthConfig.clientSecretSource})`
                      : 'NOT CONFIGURED IN SECRETS'}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-[#070b13] border border-slate-800">
                  <span className="text-slate-500 block">Active Origin</span>
                  <span className="text-slate-200 truncate block">{cloudOAuthConfig.activeOrigin}</span>
                </div>
              </div>
              {cloudOAuthConfig.clientCredentialMessage && (
                <div
                  className={`p-2.5 rounded-lg border text-[11px] ${
                    cloudOAuthConfig.clientCredentialStatus === 'valid'
                      ? 'bg-emerald-950/30 border-emerald-500/35 text-emerald-200'
                      : cloudOAuthConfig.clientCredentialStatus === 'invalid_client' ||
                        cloudOAuthConfig.clientCredentialStatus === 'mismatch'
                      ? 'bg-rose-950/35 border-rose-500/40 text-rose-200'
                      : 'bg-amber-950/30 border-amber-500/35 text-amber-200'
                  }`}
                >
                  {cloudOAuthConfig.clientCredentialMessage}
                </div>
              )}
              <ul className="space-y-1 text-[11px] text-slate-400">
                {cloudOAuthConfig.notes.map((n, idx) => (
                  <li key={idx}>• {n}</li>
                ))}
              </ul>
            </div>
          )}

          {probeResults.length > 0 && (
            <div className="titanium-panel rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  Live Google API Verification Results {probeAccountEmail ? `(${probeAccountEmail})` : ''}
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  {probeResults.filter((r) => r.state === 'CONNECTED').length}/{probeResults.length} CONNECTED
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {probeResults.map((r) => (
                  <div key={r.apiId} className="p-3.5 rounded-xl bg-[#070b13] border border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100">{r.label}</span>
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${stateBadgeStyle(r.state)}`}>
                        {r.state}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{r.message}</p>
                    <div className="text-[10px] font-mono text-slate-500 flex items-center justify-between">
                      <span>HTTP {r.httpStatus ?? 'N/A'}</span>
                      <span>{r.latencyMs}ms</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CATEGORY 3: YOUTUBE STUDIO (SEPARATE MODULAR YOUTUBE AUTHORIZATIONS) */}
      {activeCategory === 'youtube_studio' && (
        <div className="titanium-panel rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <Youtube size={20} className="text-red-400" />
              <div>
                <h3 className="text-sm font-semibold text-slate-100">YouTube Studio Modular Authorizations</h3>
                <p className="text-xs text-slate-400">
                  Read, Management, Upload, Analytics, and Revenue Analytics are strictly separated so Google never rejects combined scope requests.
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded border text-[10px] font-mono uppercase ${flowStatusBadgeStyle(
                oauthFlows.youtube_read?.status === 'CONNECTED' || oauthFlows.youtube_manage?.status === 'CONNECTED'
                  ? 'CONNECTED'
                  : 'AUTHORIZATION REQUIRED'
              )}`}
            >
              {oauthFlows.youtube_read?.status === 'CONNECTED' || oauthFlows.youtube_manage?.status === 'CONNECTED'
                ? 'CONNECTED'
                : 'AUTHORIZATION REQUIRED'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-xs">
            {(['youtube_read', 'youtube_manage', 'youtube_upload', 'youtube_analytics', 'youtube_revenue'] as GoogleOAuthFlowId[]).map((flowId) => {
              const card = oauthFlows[flowId];
              if (!card) return null;
              return (
                <div key={flowId} className="p-4 rounded-xl bg-[#070b13] border border-slate-800 flex flex-col justify-between space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100">{card.name}</span>
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${flowStatusBadgeStyle(card.status)}`}>
                        {card.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{card.description}</p>
                    <div className="text-[10px] font-mono text-cyan-300/90">
                      Scope: {card.requestedScopes[0]?.replace('https://www.googleapis.com/auth/', '')}
                    </div>
                    {card.errorMessage && (
                      <div className="text-[10px] text-rose-300 leading-snug">
                        {card.errorCode ? `[${card.errorCode}] ` : ''}
                        {card.errorMessage}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => handleAuthorizeFlow(flowId)}
                      disabled={Boolean(connectingFlowId)}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px]"
                    >
                      {card.status === 'CONNECTED' ? 'Reconnect' : 'Connect'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTestFlow(flowId)}
                      disabled={!user}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-mono text-slate-200"
                    >
                      Test API
                    </button>
                    {card.status !== 'NOT CONNECTED' && (
                      <button
                        type="button"
                        onClick={() => handleDisconnectFlow(flowId)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-950/40 border border-rose-500/35 text-[11px] font-mono text-rose-300"
                      >
                        Disconnect
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {onOpenWorkspaceTab && (
              <button
                type="button"
                onClick={() => onOpenWorkspaceTab('youtube')}
                className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
              >
                Open Full YouTube Studio Workspace →
              </button>
            )}
            <button
              type="button"
              onClick={handleRunLiveGoogleTests}
              disabled={!user || probingApis}
              className="px-4 py-2 rounded-xl bg-[#0b1018] border border-slate-700 text-xs font-mono text-slate-200"
            >
              {probingApis ? 'Testing YouTube APIs...' : 'Test All YouTube APIs'}
            </button>
          </div>
        </div>
      )}

      {/* CATEGORY 5: PHONE CONNECT */}
      {activeCategory === 'phone_connect' && (
        <PhoneCompanionView
          launchRequest={workspaceLaunch}
          voiceAnnounceEnabled={voiceAnnounceEnabled}
          onToggleVoiceAnnounce={onToggleVoiceAnnounce}
          onSpeakText={onSpeakText}
        />
      )}

      {/* CATEGORY 6: LAPTOP CONNECT (WINDOWS COMPANION AGENT) */}
      {activeCategory === 'laptop_connect' && (
        <div className="space-y-5">
          <div className="titanium-panel rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-cyan-300">
                <Laptop size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Windows Laptop Companion Agent</h3>
                <p className="text-xs text-slate-400">
                  Real Electron desktop bridge with encrypted token storage, live system health, authorized folder indexing, hardware checks &amp; allowlisted Windows app launch.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleInitLaptopPairing}
              disabled={laptopPairBusy || !user}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-xs flex items-center gap-1.5 shrink-0"
            >
              <Plus size={14} />
              <span>{laptopPairBusy ? 'Generating...' : 'Pair Windows Laptop'}</span>
            </button>
          </div>

          {laptopPairing && (
            <div className="titanium-panel rounded-2xl p-5 border border-cyan-400/35 bg-cyan-950/15 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                  One-Time Windows Laptop Pairing Code (10 min TTL)
                </span>
                <button
                  type="button"
                  onClick={() => setLaptopPairing(null)}
                  className="text-xs font-mono text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="text-3xl font-mono font-bold tracking-[0.28em] text-white">
                {laptopPairing.code}
              </div>
              <p className="text-xs text-slate-300">
                Launch the Desktop Companion Agent on your Windows PC (<code className="text-cyan-200">cd desktop &amp;&amp; npm install &amp;&amp; npm run dev</code>), open <strong>Laptop Companion Agent HUD</strong> from the system tray, paste server origin{' '}
                <code className="text-cyan-200">{typeof window !== 'undefined' ? window.location.origin : ''}</code> and enter code <strong>{laptopPairing.code}</strong>.
              </p>
            </div>
          )}

          {laptopsList.length === 0 ? (
            <div className="titanium-panel rounded-2xl p-8 text-center space-y-3">
              <span className={`inline-block px-2.5 py-0.5 rounded border text-[10px] font-mono uppercase ${stateBadgeStyle('NOT CONFIGURED')}`}>
                NOT CONFIGURED
              </span>
              <h4 className="text-base font-semibold text-slate-100">No Windows Laptop Paired</h4>
              <p className="text-xs text-slate-400 max-w-lg mx-auto">
                Click <strong>Pair Windows Laptop</strong> above to generate a 6-digit pairing key for your PC&apos;s Electron Companion Agent in <code className="text-cyan-300">/desktop</code>.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {laptopsList.map((laptop) => {
                const tel = laptop.telemetry || {};
                const ramPct =
                  typeof tel.memoryUsedMb === 'number' && typeof tel.memoryTotalMb === 'number' && tel.memoryTotalMb > 0
                    ? Math.round((tel.memoryUsedMb / tel.memoryTotalMb) * 100)
                    : null;
                return (
                  <div key={laptop.id} className="titanium-panel rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-base font-bold text-white">{laptop.deviceName}</h4>
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${stateBadgeStyle(laptop.state)}`}>
                            {laptop.state}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-mono ${
                              laptop.wsConnected
                                ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                                : 'bg-slate-900 border-slate-700 text-slate-400'
                            }`}
                          >
                            {laptop.wsConnected ? 'WS CONNECTED' : 'WS OFFLINE'}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-slate-400 mt-0.5">
                          {laptop.deviceModel} · {laptop.osVersion} · Last Sync {new Date(laptop.lastSeenAt).toLocaleTimeString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUnpairLaptop(laptop)}
                        className="px-3 py-1.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs font-mono text-rose-300 hover:bg-rose-900/60"
                      >
                        Unpair Laptop
                      </button>
                    </div>

                    {/* Real Laptop Telemetry */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-[#070b13] border border-slate-800">
                        <span className="text-[10px] font-mono uppercase text-slate-500 block">CPU Load</span>
                        <span className="text-lg font-bold font-mono text-slate-100 mt-0.5 block">
                          {typeof tel.cpuLoadPercent === 'number' ? `${tel.cpuLoadPercent}%` : 'Awaiting'}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-[#070b13] border border-slate-800">
                        <span className="text-[10px] font-mono uppercase text-slate-500 block">RAM Usage</span>
                        <span className="text-lg font-bold font-mono text-slate-100 mt-0.5 block">
                          {ramPct !== null ? `${ramPct}%` : 'Awaiting'}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-[#070b13] border border-slate-800">
                        <span className="text-[10px] font-mono uppercase text-slate-500 block">Free Disk</span>
                        <span className="text-lg font-bold font-mono text-slate-100 mt-0.5 block">
                          {typeof tel.diskFreeGb === 'number' ? `${tel.diskFreeGb} GB` : 'Awaiting'}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-[#070b13] border border-slate-800">
                        <span className="text-[10px] font-mono uppercase text-slate-500 block">Authorized Files</span>
                        <span className="text-lg font-bold font-mono text-cyan-300 mt-0.5 block">
                          {laptop.indexedFileCount ?? 0} indexed
                        </span>
                      </div>
                    </div>

                    {/* Authorized Folders */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                        <span>AUTHORIZED FOLDERS ({laptop.authorizedFolders?.length || 0})</span>
                        <button
                          type="button"
                          onClick={() =>
                            triggerConfirmedLaptopAction({
                              device: laptop,
                              actionType: 'index_folder',
                              targetId: laptop.authorizedFolders?.[0] || 'authorized_roots',
                              label: 'Refresh Authorized Folder Index',
                              description: 'Scan strictly user-authorized folders on your Windows laptop and sync file metadata.',
                            })
                          }
                          className="text-cyan-300 hover:underline flex items-center gap-1"
                        >
                          <FolderSync size={12} /> Re-index Authorized Folders
                        </button>
                      </div>
                      {laptop.authorizedFolders && laptop.authorizedFolders.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {laptop.authorizedFolders.map((folder) => (
                            <span
                              key={folder}
                              className="px-2.5 py-1 rounded-lg bg-[#070b13] border border-slate-800 text-[11px] font-mono text-slate-300"
                            >
                              {folder}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">No folders authorized yet in the desktop Companion HUD.</p>
                      )}
                    </div>

                    {/* Allowlisted Windows Application Launchers (Confirm-gated) */}
                    <div className="space-y-2 pt-2 border-t border-slate-800">
                      <div className="text-[11px] font-mono uppercase text-slate-400">
                        Allowlisted Windows Applications &amp; Diagnostics (Explicit Confirmation Required)
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {WINDOWS_APPROVED_APPS.map((app) => (
                          <button
                            key={app.id}
                            type="button"
                            onClick={() =>
                              triggerConfirmedLaptopAction({
                                device: laptop,
                                actionType: 'launch_approved_app',
                                targetId: app.id,
                                label: `Launch ${app.name}`,
                                description: `Launch allowlisted application "${app.name}" (${app.commandKey}) on ${laptop.deviceName}.`,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#0b1018] hover:bg-[#141d2c] border border-slate-700 hover:border-cyan-400/50 text-xs text-slate-200 flex items-center gap-1.5"
                          >
                            <Terminal size={12} className="text-cyan-300" />
                            {app.name}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            triggerConfirmedLaptopAction({
                              device: laptop,
                              actionType: 'test_microphone',
                              targetId: 'default_mic',
                              label: 'Check Laptop Microphone Hardware',
                              description: `Verify audio capture hardware status on ${laptop.deviceName}.`,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#0b1018] border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5"
                        >
                          <Mic size={12} className="text-emerald-300" /> Test Mic
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerConfirmedLaptopAction({
                              device: laptop,
                              actionType: 'test_speaker',
                              targetId: 'default_speaker',
                              label: 'Test Laptop Speaker Chime',
                              description: `Trigger audio output diagnostic confirmation on ${laptop.deviceName}.`,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#0b1018] border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5"
                        >
                          <Volume2 size={12} className="text-emerald-300" /> Test Speaker
                        </button>
                      </div>

                      {/* Send Desktop Notification & Approved File Transfer */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={laptopNotifTitle}
                            onChange={(e) => setLaptopNotifTitle(e.target.value)}
                            placeholder="Desktop notification text..."
                            className="flex-1 rounded-lg bg-[#070b13] border border-slate-800 px-3 py-1.5 text-xs text-slate-100 outline-hidden"
                          />
                          <button
                            type="button"
                            disabled={!laptopNotifTitle.trim()}
                            onClick={() =>
                              triggerConfirmedLaptopAction({
                                device: laptop,
                                actionType: 'desktop_notification',
                                targetId: laptopNotifTitle.trim(),
                                label: 'Send Desktop Notification',
                                description: `Display native Windows desktop notification "${laptopNotifTitle.trim()}" on ${laptop.deviceName}.`,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 text-xs shrink-0"
                          >
                            Notify PC
                          </button>
                        </div>

                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={laptopFileTitle}
                            onChange={(e) => setLaptopFileTitle(e.target.value)}
                            placeholder="Approved file/note name (e.g. brief.txt)"
                            className="flex-1 rounded-lg bg-[#070b13] border border-slate-800 px-3 py-1.5 text-xs text-slate-100 outline-hidden"
                          />
                          <button
                            type="button"
                            disabled={!laptopFileTitle.trim()}
                            onClick={() =>
                              triggerConfirmedLaptopAction({
                                device: laptop,
                                actionType: 'sync_file',
                                targetId: JSON.stringify({
                                  fileName: laptopFileTitle.trim(),
                                  content: laptopFileNote || `Approved transfer from SHEIKH AI at ${new Date().toISOString()}`,
                                }),
                                label: `Send ${laptopFileTitle.trim()} to Laptop`,
                                description: `Write approved file "${laptopFileTitle.trim()}" into an authorized folder on ${laptop.deviceName}.`,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-xs shrink-0"
                          >
                            Send File
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CATEGORY 7: APPLICATIONS REGISTRY */}
      {activeCategory === 'applications' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {(overview?.applications || []).map((app: ConnectedAppRegistryItem) => (
            <div key={app.id} className="titanium-panel rounded-2xl p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">{app.name}</h3>
                    <span className="text-[10px] font-mono text-slate-400">{app.category}</span>
                  </div>
                  <span className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase shrink-0 ${stateBadgeStyle(app.state)}`}>
                    {app.state}
                  </span>
                </div>
                <p className="text-xs text-slate-400">{app.notes}</p>
                <div className="flex flex-wrap gap-1">
                  {app.permissions.map((p: string) => (
                    <span
                      key={p}
                      className="px-2 py-0.5 rounded bg-[#070b13] border border-slate-800 text-[10px] font-mono text-slate-300"
                    >
                      {p}
                    </span>
                  ))}
                </div>
                {app.errorMessage && (
                  <p className="text-[11px] text-amber-300/90">{app.errorMessage}</p>
                )}
              </div>
              <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[10px] font-mono text-slate-500">
                <span>{app.lastVerifiedAt ? `Verified ${new Date(app.lastVerifiedAt).toLocaleTimeString()}` : 'Not verified'}</span>
                <span className="uppercase">{app.integrationType.replace(/_/g, ' ')}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* CATEGORY 8: CLOUD SERVICES */}
      {activeCategory === 'cloud_services' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(overview?.cloudServices || []).map((svc) => (
            <div key={svc.id} className="titanium-panel rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-100">{svc.name}</h3>
                <span className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${stateBadgeStyle(svc.state)}`}>
                  {svc.state}
                </span>
              </div>
              <p className="text-xs text-slate-400">{svc.details}</p>
              <div className="text-[10px] font-mono text-slate-500">
                Checked {new Date(svc.lastCheckedAt).toLocaleTimeString()}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* CATEGORY 9: AI AGENTS */}
      {activeCategory === 'ai_agents' && (
        <div className="titanium-panel rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-100">20 Specialist Agents (Google Gemini Powered)</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {overview?.summaryCounts.readyAgents ?? 20} of {overview?.summaryCounts.totalAgents ?? 20} specialist agents ready across research, Workspace, device bridge, coding, and security.
              </p>
            </div>
            <span className={`px-2.5 py-1 rounded border text-[10px] font-mono uppercase ${stateBadgeStyle('CONNECTED')}`}>
              CONNECTED
            </span>
          </div>
          {onOpenWorkspaceTab && (
            <button
              type="button"
              onClick={() => onOpenWorkspaceTab('agents')}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
            >
              Open Multi-Agent Orchestrator →
            </button>
          )}
        </div>
      )}

      {/* CATEGORY 10: AUTOMATIONS */}
      {activeCategory === 'automations' && (
        <div className="titanium-panel rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-100">Automations &amp; Confirmation Gates</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {overview?.summaryCounts.activeAutomations ?? 0} active scheduled routine(s) · {overview?.summaryCounts.pendingApprovals ?? 0} pending human approval(s).
              </p>
            </div>
            <span className={`px-2.5 py-1 rounded border text-[10px] font-mono uppercase ${stateBadgeStyle('CONNECTED')}`}>
              CONNECTED
            </span>
          </div>
          {onOpenWorkspaceTab && (
            <button
              type="button"
              onClick={() => onOpenWorkspaceTab('automation')}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
            >
              Open Proactive Automation Studio →
            </button>
          )}
        </div>
      )}

      {/* CATEGORY 4: GOOGLE WORKSPACE (ALL EXISTING WORKSPACE TOOLS + PER-SERVICE READ/WRITE POLICIES) */}
      {activeCategory === 'google_workspace' && (
        <>
          {/* Per-Service Read / Write Permission Policy Matrix */}
          {user && Object.keys(policies).length > 0 && (
            <div className="titanium-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Granular Workspace Read / Write Access Policy
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Enforced server-side before Gmail, Calendar, Drive, YouTube, Contacts, or Tasks execute.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {(['gmail', 'calendar', 'drive', 'youtube', 'contacts', 'tasks'] as WorkspaceServiceId[]).map((svc) => {
                  const pol = policies[svc] || { service: svc, readEnabled: true, writeEnabled: svc !== 'contacts', updatedAt: '' };
                  return (
                    <div
                      key={svc}
                      className="p-3 rounded-xl bg-[#070b13] border border-slate-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-mono uppercase text-slate-200">{svc}</span>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1 cursor-pointer text-[11px] text-slate-300">
                          <input
                            type="checkbox"
                            checked={pol.readEnabled}
                            onChange={(e) => handleToggleServicePolicy(svc, 'readEnabled', e.target.checked)}
                            className="accent-cyan-400"
                          />
                          Read
                        </label>
                        {svc !== 'contacts' && (
                          <label className="inline-flex items-center gap-1 cursor-pointer text-[11px] text-slate-300">
                            <input
                              type="checkbox"
                              checked={pol.writeEnabled}
                              onChange={(e) => handleToggleServicePolicy(svc, 'writeEnabled', e.target.checked)}
                              className="accent-[#d4b26a]"
                            />
                            Write
                          </label>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sub-Navigation */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
            {(
              [
                { id: 'overview', label: 'Connected Services', icon: <ShieldCheck size={14} /> },
                { id: 'gmail', label: 'Gmail Studio', icon: <Mail size={14} /> },
                { id: 'calendar', label: 'Calendar Assistant', icon: <Calendar size={14} /> },
                { id: 'drive', label: 'Google Drive', icon: <HardDrive size={14} /> },
                { id: 'contacts', label: 'Google Contacts', icon: <Users size={14} /> },
                { id: 'tasks', label: 'Google Tasks', icon: <CheckSquare size={14} /> },
                { id: 'audit', label: `Audit Trail (${auditLogs.length})`, icon: <FileText size={14} /> },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  audioService.playClick();
                  setSubTab(tab.id);
                  if (tab.id === 'gmail' && gmailAuthorized && gmailMessages.length === 0) loadGmailInbox();
                  if (tab.id === 'calendar' && calendarAuthorized && calendarEvents.length === 0) loadCalendarEvents();
                  if (tab.id === 'drive' && driveAuthorized && driveFiles.length === 0) loadDriveFiles();
                  if (tab.id === 'contacts' && contactsAuthorized && contacts.length === 0) loadContacts();
                  if (tab.id === 'tasks' && tasksAuthorized && googleTasks.length === 0) loadGoogleTasksData();
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-all ${
                  subTab === tab.id
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/40'
                    : 'bg-slate-900/60 text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          {/* 1. OVERVIEW CARDS */}
          {subTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {connections.map((card) => (
            <div key={card.service} className="titanium-panel rounded-2xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                      {iconForService(card.service)}
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">{card.name}</h3>
                      <p className="text-[11px] font-mono text-slate-400">{card.category}</p>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono uppercase ${
                      card.status === 'connected'
                        ? 'text-emerald-400'
                        : card.status === 'reauth_required'
                        ? 'text-amber-300'
                        : 'text-slate-400'
                    }`}
                  >
                    {card.status.replace('_', ' ')}
                  </span>
                </div>

                {card.accountEmail && (
                  <div className="text-[11px] font-mono text-slate-300">Account: {card.accountEmail}</div>
                )}

                <div className="space-y-1">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                    Least-Privilege Scopes
                  </div>
                  <div className="space-y-1">
                    {card.requiredScopes.map((sc) => {
                      const granted = card.grantedScopes.includes(sc);
                      return (
                        <div
                          key={sc}
                          className="text-[10px] font-mono px-2 py-1 rounded bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-2"
                        >
                          <span className="truncate text-slate-300">{sc.replace('https://www.googleapis.com/auth/', '')}</span>
                          <span className={granted ? 'text-emerald-400' : 'text-slate-500'}>
                            {granted ? 'GRANTED' : 'NOT GRANTED'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {card.errorMessage && (
                  <p className="text-[11px] text-amber-300/90 leading-snug">{card.errorMessage}</p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-slate-400">
                <span>
                  {card.lastSuccessfulAt
                    ? `Verified ${new Date(card.lastSuccessfulAt).toLocaleString()}`
                    : 'Never verified'}
                </span>
                {(card.category === 'Google Workspace' || card.category === 'YouTube Creator Studio') && (
                  <div className="flex items-center gap-2.5">
                    {card.liveAvailable && (
                      <button
                        onClick={() => handleDisconnectSingleService(card)}
                        className="text-rose-400/90 hover:text-rose-300"
                      >
                        Disconnect
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (!card.liveAvailable) {
                          handleAuthorizeFlow(flowIdForService(card.service));
                          return;
                        }
                        if (card.service === 'youtube' && onOpenWorkspaceTab) {
                          onOpenWorkspaceTab('youtube');
                          return;
                        }
                        if (
                          card.service === 'gmail' ||
                          card.service === 'calendar' ||
                          card.service === 'drive' ||
                          card.service === 'contacts' ||
                          card.service === 'tasks'
                        ) {
                          setSubTab(card.service);
                        }
                      }}
                      className="text-cyan-400 hover:text-cyan-300 font-semibold"
                    >
                      {card.liveAvailable
                        ? card.service === 'youtube'
                          ? 'Open Studio →'
                          : card.service === 'contacts'
                          ? 'Open Contacts →'
                          : card.service === 'tasks'
                          ? 'Open Tasks →'
                          : card.service === 'gmail' || card.service === 'calendar' || card.service === 'drive'
                          ? 'Open Workspace →'
                          : 'Connected ✓'
                        : 'Connect →'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}

          {/* Extended Universal Search & Social Connectors */}
          {extendedStatus && (
            <div className="md:col-span-2 xl:col-span-3 titanium-panel rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Universal Search & Social Platform Connectors
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Official APIs & authorized integrations only — no fabricated scraping of private social accounts.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {extendedStatus.meta.connected ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await intelligenceApi.disconnectMeta();
                        const s = await intelligenceApi.getExtendedPlatformStatus();
                        setExtendedStatus(s);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs font-mono text-rose-300"
                    >
                      Disconnect Meta OAuth
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await intelligenceApi.getMetaAuthUrl();
                          if (!res.configured || !res.authUrl) {
                            onNotify(
                              'Meta OAuth Credentials Required',
                              res.reason || `Configure META_APP_ID and redirect URI ${res.redirectUri}`,
                              'info'
                            );
                            return;
                          }
                          window.open(res.authUrl, 'sheikh_meta_oauth', 'width=640,height=720');
                        } catch (err: any) {
                          onNotify('Meta OAuth Notice', err?.message || 'Sign in first to link Meta OAuth.', 'alert');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold"
                    >
                      Connect Meta (Facebook / Instagram)
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {[
                  {
                    label: 'Google Search Grounding',
                    status: extendedStatus.googleSearchGrounding.available ? 'connected' : 'unavailable',
                    detail: extendedStatus.googleSearchGrounding.mode,
                  },
                  {
                    label: 'YouTube Data & oEmbed',
                    status: extendedStatus.youtube.apiKeyConfigured ? 'connected' : 'fallback',
                    detail: extendedStatus.youtube.detail,
                  },
                  {
                    label: 'Reddit Public API',
                    status: extendedStatus.reddit.available ? 'connected' : 'unavailable',
                    detail: extendedStatus.reddit.mode,
                  },
                  {
                    label: 'Wikipedia Knowledge API',
                    status: extendedStatus.wikipedia.available ? 'connected' : 'unavailable',
                    detail: extendedStatus.wikipedia.mode,
                  },
                  {
                    label: 'Facebook Pages (Meta Graph)',
                    status: extendedStatus.meta.connected ? 'connected' : 'auth_required',
                    detail: extendedStatus.meta.detail,
                  },
                  {
                    label: 'Instagram Business (Meta Graph)',
                    status: extendedStatus.meta.connected ? 'connected' : 'auth_required',
                    detail:
                      extendedStatus.meta.pages.some((p) => Boolean(p.instagramBusinessId))
                        ? `Linked IG Business account via ${extendedStatus.meta.pages.length} page(s).`
                        : extendedStatus.meta.detail,
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100">{item.label}</span>
                      <span
                        className={`text-[10px] font-mono uppercase ${
                          item.status === 'connected'
                            ? 'text-emerald-400'
                            : item.status === 'fallback'
                            ? 'text-cyan-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {item.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. GMAIL STUDIO */}
      {subTab === 'gmail' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-5 titanium-panel rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">Gmail Inbox & Search</h3>
              <div className="flex items-center gap-2">
                {!gmailAuthorized && (
                  <button
                    type="button"
                    onClick={() => handleAuthorizeFlow('gmail')}
                    className="px-2.5 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-[11px] font-semibold text-slate-950"
                  >
                    Connect Gmail
                  </button>
                )}
                <button
                  onClick={() => loadGmailInbox()}
                  disabled={!gmailAuthorized || Boolean(busyMsg)}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-200 disabled:opacity-40"
                >
                  {busyMsg || 'Refresh Inbox'}
                </button>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={gmailQuery}
                onChange={(e) => setGmailQuery(e.target.value)}
                placeholder="Search Gmail (e.g. from:alex is:unread)"
                className="flex-1 rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs text-slate-100 outline-hidden"
              />
              <button
                onClick={() => loadGmailInbox(gmailQuery)}
                disabled={!gmailAuthorized}
                className="px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold"
              >
                Search
              </button>
            </div>

            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {gmailMessages.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  {gmailAuthorized
                    ? 'Click Refresh Inbox or enter a Gmail query.'
                    : 'Click Connect Gmail to authorize Gmail access separately.'}
                </p>
              ) : (
                gmailMessages.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => handleOpenEmail(m.id)}
                    className={`p-3 rounded-xl border cursor-pointer transition-all space-y-1 ${
                      selectedEmail?.id === m.id
                        ? 'bg-cyan-950/30 border-cyan-500/40'
                        : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs truncate ${m.isUnread ? 'font-bold text-slate-100' : 'text-slate-300'}`}>
                        {m.subject}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {m.hasAttachments && <Paperclip size={11} className="text-slate-400" />}
                        {m.isStarred && <Star size={11} className="text-amber-400" fill="currentColor" />}
                      </div>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 truncate">{m.from}</div>
                    <p className="text-[11px] text-slate-400 line-clamp-1">{m.snippet}</p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="xl:col-span-7 space-y-5">
            {selectedEmail && (
              <div className="titanium-panel rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">{selectedEmail.subject}</h3>
                    <div className="text-[11px] font-mono text-slate-400 mt-1">
                      From: {selectedEmail.from} · {selectedEmail.date}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => handleSummarizeThread(selectedEmail.threadId)}
                      className="px-2.5 py-1 rounded bg-cyan-950/60 border border-cyan-500/40 text-[11px] text-cyan-300 flex items-center gap-1"
                    >
                      <Sparkles size={11} />
                      Summarize Thread
                    </button>
                    <button
                      onClick={() => handleLabelAction(selectedEmail.id, 'archive')}
                      className="px-2 py-1 rounded bg-slate-800 text-[11px] text-slate-300 flex items-center gap-1"
                    >
                      <Archive size={11} /> Archive
                    </button>
                    <button
                      onClick={() => handleLabelAction(selectedEmail.id, selectedEmail.isStarred ? 'unstar' : 'star')}
                      className="px-2 py-1 rounded bg-slate-800 text-[11px] text-slate-300 flex items-center gap-1"
                    >
                      <Star size={11} /> {selectedEmail.isStarred ? 'Unstar' : 'Star'}
                    </button>
                    <button
                      onClick={() => handleLabelAction(selectedEmail.id, 'trash')}
                      className="px-2 py-1 rounded bg-rose-950/60 border border-rose-500/30 text-[11px] text-rose-300 flex items-center gap-1"
                    >
                      <Trash2 size={11} /> Trash
                    </button>
                  </div>
                </div>

                {selectedEmail.injectionWarnings.length > 0 && (
                  <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
                    Prompt-injection defense flagged: {selectedEmail.injectionWarnings.join(', ')}
                  </div>
                )}

                {threadSummary && (
                  <div className="p-3.5 rounded-xl bg-cyan-950/20 border border-cyan-500/30 prose prose-invert prose-xs max-w-none">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{threadSummary}</ReactMarkdown>
                  </div>
                )}

                {selectedEmail.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {selectedEmail.attachments.map((att) => (
                      <div
                        key={att.attachmentId}
                        className="px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300 flex items-center gap-1.5"
                      >
                        <Paperclip size={11} className="text-cyan-400" />
                        <span>{att.filename}</span>
                        <span className="text-slate-500 tabular-nums">({Math.round(att.size / 1024)} KB)</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-[#070B13] border border-slate-800 text-xs text-slate-200 whitespace-pre-wrap max-h-56 overflow-y-auto leading-relaxed">
                  {selectedEmail.bodyText || selectedEmail.snippet}
                </div>
              </div>
            )}

            {/* Draft & Approval-Gated Send */}
            <div className="titanium-panel rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">Compose / Reply (Confirmation Required to Send)</h3>
              </div>
              <input
                type="email"
                value={composeTo}
                onChange={(e) => setComposeTo(e.target.value)}
                placeholder="Recipient email"
                className="w-full rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs text-slate-100 outline-hidden"
              />
              <input
                type="text"
                value={composeSubject}
                onChange={(e) => setComposeSubject(e.target.value)}
                placeholder="Subject"
                className="w-full rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs text-slate-100 outline-hidden"
              />
              <textarea
                rows={4}
                value={composeBody}
                onChange={(e) => setComposeBody(e.target.value)}
                placeholder="Write email body..."
                className="w-full rounded-xl bg-[#070B13] border border-slate-800 p-3 text-xs text-slate-100 outline-hidden"
              />
              <div className="flex gap-2">
                <button
                  onClick={handleSaveDraft}
                  disabled={!gmailAuthorized || Boolean(busyMsg)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-100 border border-slate-700"
                >
                  Save Gmail Draft
                </button>
                <button
                  onClick={triggerConfirmedEmailSend}
                  disabled={!gmailAuthorized || Boolean(busyMsg)}
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Send size={13} />
                  Send Email (Confirm)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. CALENDAR ASSISTANT */}
      {subTab === 'calendar' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 titanium-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">Upcoming Schedule & Search</h3>
              <div className="flex gap-2">
                {!calendarAuthorized && (
                  <button
                    type="button"
                    onClick={() => handleAuthorizeFlow('calendar')}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[11px] font-semibold text-slate-950"
                  >
                    Connect Calendar
                  </button>
                )}
                <button
                  onClick={handleCheckFreeBusy}
                  disabled={!calendarAuthorized}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-[11px] font-mono text-slate-200 disabled:opacity-40"
                >
                  Check Free/Busy (48h)
                </button>
                <button
                  onClick={handleSummarizeSchedule}
                  disabled={!calendarAuthorized}
                  className="px-2.5 py-1.5 rounded-lg bg-cyan-950/60 border border-cyan-500/40 text-[11px] font-mono text-cyan-300 disabled:opacity-40 flex items-center gap-1"
                >
                  <Sparkles size={11} /> Prepare Briefing
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={calendarQuery}
                onChange={(e) => setCalendarQuery(e.target.value)}
                placeholder="Search upcoming events..."
                className="flex-1 rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs text-slate-100 outline-hidden"
              />
              <button
                onClick={() => loadCalendarEvents(calendarQuery)}
                disabled={!calendarAuthorized}
                className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold"
              >
                Load Events
              </button>
            </div>

            {freeBusyResult && (
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-xs text-slate-300">
                <strong className="font-mono text-cyan-300">Next 48h Busy Blocks:</strong>{' '}
                {freeBusyResult.length === 0
                  ? 'Completely open.'
                  : freeBusyResult.map((b) => `${new Date(b.start).toLocaleString()}–${new Date(b.end).toLocaleTimeString()}`).join(' · ')}
              </div>
            )}

            {scheduleBrief && (
              <div className="p-4 rounded-xl bg-cyan-950/20 border border-cyan-500/30 prose prose-invert prose-xs max-w-none">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{scheduleBrief}</ReactMarkdown>
              </div>
            )}

            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {calendarEvents.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  {calendarAuthorized ? 'No upcoming events loaded. Click Load Events.' : 'Click Connect Calendar to authorize Google Calendar.'}
                </p>
              ) : (
                calendarEvents.map((ev) => (
                  <div key={ev.id} className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-100">{ev.summary}</div>
                      <div className="text-[11px] font-mono tabular-nums text-cyan-300 mt-0.5 flex items-center gap-1.5">
                        <Clock size={11} />
                        <span>{ev.start}</span>
                      </div>
                      {ev.location && <div className="text-[11px] text-slate-400 mt-0.5">{ev.location}</div>}
                    </div>
                    <button
                      onClick={() => triggerConfirmedCancelEvent(ev)}
                      className="px-2.5 py-1 rounded bg-rose-950/60 border border-rose-500/30 text-[11px] text-rose-300 hover:bg-rose-900/60"
                    >
                      Cancel
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="xl:col-span-5 titanium-panel rounded-2xl p-5 space-y-3 h-fit">
            <h3 className="text-sm font-semibold text-slate-100">Schedule New Event & Reminder</h3>
            <input
              type="text"
              value={newEventTitle}
              onChange={(e) => setNewEventTitle(e.target.value)}
              placeholder="Event title (e.g. Executive Architecture Sync)"
              className="w-full rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs text-slate-100 outline-hidden"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-mono text-slate-400">Start</label>
                <input
                  type="datetime-local"
                  value={newEventStart}
                  onChange={(e) => setNewEventStart(e.target.value)}
                  className="w-full rounded-xl bg-[#070B13] border border-slate-800 px-2.5 py-2 text-xs text-slate-100 outline-hidden"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono text-slate-400">End</label>
                <input
                  type="datetime-local"
                  value={newEventEnd}
                  onChange={(e) => setNewEventEnd(e.target.value)}
                  className="w-full rounded-xl bg-[#070B13] border border-slate-800 px-2.5 py-2 text-xs text-slate-100 outline-hidden"
                />
              </div>
            </div>
            <input
              type="text"
              value={newEventLocation}
              onChange={(e) => setNewEventLocation(e.target.value)}
              placeholder="Location or Meet link (optional)"
              className="w-full rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs text-slate-100 outline-hidden"
            />
            <div>
              <label className="text-[10px] font-mono text-slate-400">Popup Reminder (minutes before)</label>
              <input
                type="number"
                min={0}
                max={1440}
                value={newEventReminder}
                onChange={(e) => setNewEventReminder(Number(e.target.value))}
                className="w-full rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs text-slate-100 outline-hidden"
              />
            </div>
            <button
              onClick={triggerConfirmedCreateEvent}
              disabled={!calendarAuthorized || Boolean(busyMsg)}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Plus size={14} /> Create Event (Confirm)
            </button>
          </div>
        </div>
      )}

      {/* 4. GOOGLE DRIVE (drive.file incremental scope) */}
      {subTab === 'drive' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-6 titanium-panel rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">Authorized Google Drive Files</h3>
              <div className="flex items-center gap-2">
                {!driveAuthorized && (
                  <button
                    type="button"
                    onClick={() => handleAuthorizeFlow('google_drive')}
                    className="px-2.5 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-[11px] font-semibold text-slate-950"
                  >
                    Connect Drive (drive.file)
                  </button>
                )}
                <button
                  onClick={() => loadDriveFiles()}
                  disabled={!driveAuthorized}
                  className="px-2.5 py-1 rounded bg-slate-800 text-[11px] font-mono text-slate-200 disabled:opacity-40"
                >
                  Refresh Drive
                </button>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={driveQuery}
                onChange={(e) => setDriveQuery(e.target.value)}
                placeholder="Search Drive by file name..."
                className="flex-1 rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs text-slate-100 outline-hidden"
              />
              <button
                onClick={() => loadDriveFiles(driveQuery)}
                disabled={!driveAuthorized}
                className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold"
              >
                Search
              </button>
            </div>

            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {driveFiles.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  {driveAuthorized ? 'Click Refresh Drive to list app-authorized Drive files.' : 'Click Connect Drive (drive.file) to authorize Google Drive separately.'}
                </p>
              ) : (
                driveFiles.map((f) => (
                  <div key={f.id} className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-100 truncate flex items-center gap-1.5">
                        <FolderOpen size={13} className="text-emerald-400 shrink-0" />
                        <span className="truncate">{f.name}</span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">{f.mimeType}</div>
                    </div>
                    <button
                      onClick={() => handleReadDriveFile(f.id)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-cyan-300 shrink-0"
                    >
                      Read Content
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="xl:col-span-6 space-y-5">
            {selectedDriveDoc && (
              <div className="titanium-panel rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <h3 className="text-sm font-semibold text-slate-100 truncate">{selectedDriveDoc.name}</h3>
                  <span className="text-[10px] font-mono text-slate-400">{selectedDriveDoc.mimeType}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-[#070B13] border border-slate-800 text-xs text-slate-200 whitespace-pre-wrap max-h-60 overflow-y-auto">
                  {selectedDriveDoc.contentText}
                </div>
              </div>
            )}

            <div className="titanium-panel rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-100">Create / Upload Report to Google Drive</h3>
              <input
                type="text"
                value={uploadDocTitle}
                onChange={(e) => setUploadDocTitle(e.target.value)}
                placeholder="Google Doc title (e.g. Q4 Research Comparison)"
                className="w-full rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs text-slate-100 outline-hidden"
              />
              <textarea
                rows={4}
                value={uploadDocContent}
                onChange={(e) => setUploadDocContent(e.target.value)}
                placeholder="Paste generated report or markdown notes..."
                className="w-full rounded-xl bg-[#070B13] border border-slate-800 p-3 text-xs text-slate-100 outline-hidden"
              />
              <button
                onClick={triggerConfirmedUploadReport}
                disabled={!driveAuthorized || Boolean(busyMsg)}
                className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Upload size={13} /> Upload as Google Doc (Confirm)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4b. GOOGLE CONTACTS */}
      {subTab === 'contacts' && (
        <div className="titanium-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Google Contacts Directory</h3>
              <p className="text-[11px] text-slate-400">
                Read-only lookup via official Google People API using your authorized OAuth session.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!contactsAuthorized && (
                <button
                  type="button"
                  onClick={() => handleAuthorizeFlow('contacts')}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[11px] font-semibold text-slate-950"
                >
                  Connect Contacts
                </button>
              )}
              <button
                onClick={() => loadContacts()}
                disabled={!contactsAuthorized || Boolean(busyMsg)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[11px] font-mono text-slate-200"
              >
                {busyMsg === 'Loading Google Contacts...' ? 'Loading...' : 'Refresh Contacts'}
              </button>
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={contactsQuery}
              onChange={(e) => setContactsQuery(e.target.value)}
              placeholder="Search contacts by name, email, or organization..."
              className="flex-1 rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs text-slate-100 outline-hidden"
            />
            <button
              onClick={() => loadContacts(contactsQuery)}
              disabled={!contactsAuthorized || Boolean(busyMsg)}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold"
            >
              Search
            </button>
          </div>

          {contacts.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              {contactsAuthorized
                ? 'Click Refresh Contacts or enter a search query to load authorized Google Contacts.'
                : 'Click Connect Contacts to authorize Google Contacts separately.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {contacts.map((c) => (
                <div key={c.resourceName} className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100 truncate">{c.displayName}</span>
                    {c.organization && (
                      <span className="text-[10px] font-mono text-cyan-300 truncate">{c.organization}</span>
                    )}
                  </div>
                  {c.jobTitle && <div className="text-[11px] text-slate-400 truncate">{c.jobTitle}</div>}
                  {c.emails.length > 0 && (
                    <div className="text-[11px] font-mono text-slate-300 truncate">{c.emails[0].value}</div>
                  )}
                  {c.phoneNumbers.length > 0 && (
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">{c.phoneNumbers[0].value}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4c. GOOGLE TASKS */}
      {subTab === 'tasks' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 titanium-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">Google Tasks Synchronization</h3>
              <div className="flex items-center gap-2">
                {taskLists.length > 0 && (
                  <select
                    value={selectedTaskListId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedTaskListId(val);
                      loadGoogleTasksData(val);
                    }}
                    className="rounded-lg bg-[#070B13] border border-slate-800 px-2.5 py-1.5 text-xs text-slate-200 outline-hidden"
                  >
                    {taskLists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title}
                      </option>
                    ))}
                  </select>
                )}
                {!tasksAuthorized && (
                  <button
                    type="button"
                    onClick={() => handleAuthorizeFlow('tasks')}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[11px] font-semibold text-slate-950"
                  >
                    Connect Tasks
                  </button>
                )}
                <button
                  onClick={() => loadGoogleTasksData(selectedTaskListId)}
                  disabled={!tasksAuthorized || Boolean(busyMsg)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[11px] font-mono text-slate-200"
                >
                  Refresh Tasks
                </button>
              </div>
            </div>

            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {googleTasks.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  {tasksAuthorized
                    ? 'Click Refresh Tasks to fetch your Google Tasks list.'
                    : 'Click Connect Tasks to authorize Google Tasks separately.'}
                </p>
              ) : (
                googleTasks.map((t) => {
                  const done = t.status === 'completed';
                  return (
                    <div
                      key={t.id}
                      className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className={`text-xs font-medium ${done ? 'line-through text-slate-500' : 'text-slate-100'}`}>
                          {t.title}
                        </div>
                        {t.notes && <p className="text-[11px] text-slate-400 line-clamp-2">{t.notes}</p>}
                        {t.due && (
                          <div className="text-[10px] font-mono text-cyan-300 tabular-nums">
                            Due: {new Date(t.due).toLocaleDateString()}
                          </div>
                        )}
                      </div>
                      <button
                        onClick={() => handleToggleTaskStatus(t)}
                        disabled={Boolean(busyMsg)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono shrink-0 border ${
                          done
                            ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                            : 'bg-slate-800 border-slate-700 text-slate-200 hover:border-cyan-400'
                        }`}
                      >
                        {done ? 'Completed ✓' : 'Mark Done'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="xl:col-span-5 titanium-panel rounded-2xl p-5 space-y-3 h-fit">
            <h3 className="text-sm font-semibold text-slate-100">Create Google Task (Confirmation Required)</h3>
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Task title (e.g. Publish Creator Analytics Briefing)"
              className="w-full rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs text-slate-100 outline-hidden"
            />
            <textarea
              rows={3}
              value={newTaskNotes}
              onChange={(e) => setNewTaskNotes(e.target.value)}
              placeholder="Optional task notes..."
              className="w-full rounded-xl bg-[#070B13] border border-slate-800 p-3 text-xs text-slate-100 outline-hidden"
            />
            <div>
              <label className="text-[10px] font-mono text-slate-400">Due Date (optional)</label>
              <input
                type="date"
                value={newTaskDue}
                onChange={(e) => setNewTaskDue(e.target.value)}
                className="w-full rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs text-slate-100 outline-hidden"
              />
            </div>
            <button
              onClick={triggerConfirmedCreateTask}
              disabled={!tasksAuthorized || Boolean(busyMsg)}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 size={14} /> Add Google Task (Confirm)
            </button>
          </div>
        </div>
      )}

      {/* 5. AUDIT LOGS */}
      {subTab === 'audit' && (
        <div className="titanium-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <h3 className="text-sm font-semibold text-slate-100">Computer Use & Workspace Audit Log</h3>
            <span className="text-xs font-mono tabular-nums text-slate-400">{auditLogs.length} events</span>
          </div>
          <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">No audit events recorded yet.</p>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-cyan-300 uppercase">
                      [{log.module}] {log.action}
                    </span>
                    <span className="text-slate-400">
                      {log.status} · {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{log.details}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
        </>
      )}

      {confirmModal && (
        <ConfirmActionModal
          isOpen={confirmModal.open}
          title={confirmModal.title}
          description={confirmModal.description}
          impactSummary={confirmModal.impactSummary}
          confirmLabel={confirmModal.confirmLabel}
          danger={confirmModal.danger}
          isProcessing={Boolean(busyMsg)}
          onCancel={() => setConfirmModal(null)}
          onConfirm={confirmModal.onConfirm}
        />
      )}
    </div>
  );
};

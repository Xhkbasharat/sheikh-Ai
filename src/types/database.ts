export type NavigationTab =
  | 'command'
  | 'twin'
  | 'missions'
  | 'search'
  | 'youtube'
  | 'social'
  | 'liveintel'
  | 'chat'
  | 'voice'
  | 'personality'
  | 'appearance'
  | 'multimodal'
  | 'documents'
  | 'coding'
  | 'data'
  | 'meetings'
  | 'translator'
  | 'agents'
  | 'computer'
  | 'connections'
  | 'smarthome'
  | 'life'
  | 'finance'
  | 'business'
  | 'tasks'
  | 'automation'
  | 'memory'
  | 'knowledge'
  | 'research'
  | 'status'
  | 'settings'
  | 'security'
  | 'master_control'
  | 'intelligence_hub'
  | 'spatial_command'
  | 'global_intelligence'
  | 'maps_explorer'
  | 'game_arena'
  | 'knowledge_brain'
  | 'os_workbench'
  | 'media_hub'
  | 'creative_lab'
  | 'diagnostics_engine'
  | 'camera_vision'
  | 'phone_companion'
  | `custom:${string}`;

export type AIOrbState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'happy'
  | 'curious'
  | 'serious'
  | 'excited'
  | 'empathetic'
  | 'sleeping'
  | 'working'
  | 'celebrating'
  | 'error'
  | 'executing'
  | 'disconnected'
  | 'high_compute';

export type GeminiModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-3.1-flash-lite'
  | 'gemini-4-argon'
  | 'gemini-4-carbon'
  | 'gemini-3.8-flash'
  | 'gemini-flash-latest';

export type ThinkingDepth = 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';

export type LiveVoiceName = 'Charon' | 'Fenrir' | 'Zephyr' | 'Puck' | 'Kore';
export type VoiceLanguageCode = 'en' | 'hi' | 'ur' | 'ks';

export type LiveSessionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'paused'
  | 'reconnecting'
  | 'error';

export interface VoiceTranscriptEntry {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  language?: VoiceLanguageCode;
  interrupted?: boolean;
}

export type ThemePresetId =
  | 'luxury_black_titanium'
  | 'electric_blue_intelligence'
  | 'platinum_silver'
  | 'cyberpunk_neon'
  | 'deep_space'
  | 'minimal_professional'
  | 'midnight_purple'
  | 'holographic_interface';

export type ThemeMode = 'dark' | 'light';

export type AIExpressionMood =
  | 'happy'
  | 'excited'
  | 'curious'
  | 'focused'
  | 'serious'
  | 'calm'
  | 'empathetic'
  | 'confident'
  | 'playful'
  | 'thoughtful'
  | 'concerned'
  | 'celebratory';

export type VoiceSpeakingStyle = 'professional' | 'casual' | 'focused';

export interface AppearanceSettings {
  themePreset: ThemePresetId;
  mode: ThemeMode;
  accentColor: string;
  brightness: number; // 70 - 115
  visualIntensity: number; // 0 - 100
  animatedBackground: boolean;
  glassmorphism: boolean;
  reducedMotion?: boolean;
  wallpaperId: string;
  customWallpaperUrl?: string;
}

export interface UserConfig {
  id: string;
  name: string;
  title: string;
  voiceEnabled: boolean;
  voicePitch: number;
  voiceRate: number;
  selectedVoiceUri?: string;
  liveVoiceName: LiveVoiceName;
  voiceLanguage: VoiceLanguageCode;
  voiceOutputVolume: number;
  wakeWordEnabled: boolean;
  wakeWordPhrase: string;
  tone: 'jarvis' | 'tactical' | 'creative' | 'executive';
  defconLevel: 5 | 4 | 3 | 2 | 1;
  theme: 'titanium_dark' | 'obsidian_noir' | 'electric_cyan';
  neuralBoost: boolean;
  autoSpeakResponse: boolean;
  selectedModel: GeminiModelId;
  thinkingLevel: ThinkingDepth;
  appearance?: AppearanceSettings;
  aiMood?: AIExpressionMood;
  autoDetectMood?: boolean;
  voiceSpeakingStyle?: VoiceSpeakingStyle;
  welcomeGreeting?: string;
  masterControl?: MasterControlState;
  corePerformanceMode?: 'high' | 'balanced' | 'eco';
  showWrittenTranscript?: boolean;
  voiceLanguageAutoDetect?: boolean;
}

export interface AttachedDocument {
  id: string;
  title: string;
  content: string;
  source: 'knowledge_vault' | 'uploaded_file';
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  model?: string;
  isStreaming?: boolean;
  status?: 'complete' | 'streaming' | 'stopped' | 'error';
  error?: string;
  latencyMs?: number;
  editedAt?: string;
  attachedDocTitles?: string[];
  groundingCitations?: Array<{ title: string; uri: string }>;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  pinned?: boolean;
  preview?: string;
}

export type TaskPriority = 'critical' | 'high' | 'medium' | 'low';
export type TaskStatus = 'backlog' | 'in_progress' | 'completed';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  category: string;
  createdAt: string;
}

export interface MemoryItem {
  id: string;
  title: string;
  category: 'Personal' | 'Directive' | 'Security' | 'Knowledge' | 'Preference';
  content: string;
  confidence: number;
  createdAt: string;
  lastAccessed: string;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  category: 'Strategic' | 'Technical' | 'Operations' | 'Intelligence' | 'Security';
  snippet: string;
  content: string;
  tags: string[];
  updatedAt: string;
  fileSize?: string;
}

export interface AIAgent {
  id: string;
  name: string;
  codeName: string;
  role: string;
  status: 'idle' | 'executing' | 'standby' | 'alert';
  description: string;
  capabilities: string[];
  lastActive: string;
  autonomyLevel: 'semi-autonomous' | 'supervised' | 'full-autonomous';
  missionsCount: number;
  successRate: number;
}

export interface AgentRunLog {
  id: string;
  agentId: string;
  agentName: string;
  mission: string;
  status: 'completed' | 'in_progress' | 'failed';
  summary: string;
  steps: string[];
  findings?: string;
  recommendedAction?: string;
  timestamp: string;
}

export interface AutomationRoutine {
  id: string;
  title: string;
  description: string;
  trigger: string;
  action: string;
  enabled: boolean;
  lastRun?: string;
  category: 'Morning' | 'Security' | 'Focus' | 'Maintenance';
}

export interface SecurityEvent {
  id: string;
  event: string;
  level: 'nominal' | 'warning' | 'critical';
  timestamp: string;
  source: string;
  details: string;
}

export interface SystemNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'alert' | 'success' | 'task';
  timestamp: string;
  read: boolean;
}

export interface ResearchDossier {
  id: string;
  topic: string;
  createdAt: string;
  executiveSummary: string;
  keyFindings: string[];
  strategicRecommendations: string[];
  riskAssessment?: string[];
}

export type MemoryCategoryType = 'short_term' | 'long_term' | 'semantic' | 'episodic' | 'task';
export type MemoryConsentStatus = 'approved' | 'pending' | 'rejected';

export interface VaultMemoryItem {
  id: number;
  memoryType: MemoryCategoryType;
  category: string;
  title: string;
  content: string;
  isEncrypted: boolean;
  isSensitive: boolean;
  consentStatus: MemoryConsentStatus;
  confidence: number;
  importance: number;
  sourceConversationId: string | null;
  metadataJson: Record<string, unknown>;
  hasEmbedding: boolean;
  expiresAt: string | null;
  lastAccessedAt: string;
  createdAt: string;
  updatedAt: string;
  similarity?: number;
  reason?: string;
}

export interface ConversationSummaryItem {
  id: number;
  conversationId: string;
  title: string;
  summary: string;
  decisions: string[];
  outcomes: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MemoryTaskItem {
  id: number;
  title: string;
  description: string;
  status: 'pending' | 'in_progress' | 'completed';
  priority: 'critical' | 'high' | 'medium' | 'low';
  deadline: string | null;
  followUpInstruction: string | null;
  executionResult: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryAuditLogItem {
  id: number;
  action: string;
  targetType: string;
  targetId: string | null;
  details: string;
  createdAt: string;
}

export interface MemorySettings {
  uid: string;
  email: string;
  displayName: string;
  memoryEnabled: boolean;
  autoExtractEnabled: boolean;
  autoSummarizeEnabled: boolean;
  retentionDays: number;
}

export interface MemoryVaultPayload {
  memories: VaultMemoryItem[];
  summaries: ConversationSummaryItem[];
  tasks: MemoryTaskItem[];
  auditLogs: MemoryAuditLogItem[];
}

export type OrchestratorExecutionMode = 'observe' | 'approval' | 'autonomous';
export type OrchestratorTaskStatus =
  | 'planned'
  | 'running'
  | 'paused'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface AgentUserConfig {
  id: number;
  userId: number;
  agentSlug: string;
  enabled: boolean;
  permissionMode: OrchestratorExecutionMode;
  maxSteps: number;
  timeoutMs: number;
  allowedTools: string[];
  customInstructions: string;
  missionsCount: number;
  successCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SpecialistAgentSummary {
  id?: number;
  slug: string;
  name: string;
  codeName: string;
  role: string;
  description: string;
  defaultTools: string[];
  defaultPermissionMode: OrchestratorExecutionMode;
  config?: AgentUserConfig | null;
}

export interface RegisteredToolMeta {
  name: string;
  displayName: string;
  description: string;
  category: string;
  permissionLevel: 'read_only' | 'low_risk_write' | 'consequential';
  requiresApprovalDefault: boolean;
  timeoutMs: number;
  enabled?: boolean;
  inputSchema: Record<string, unknown>;
}

export interface OrchestratorTaskStep {
  id: number;
  taskId: number;
  userId: number;
  stepIndex: number;
  title: string;
  description: string;
  agentSlug: string;
  toolName: string;
  toolArgs: Record<string, unknown>;
  requiresApproval: boolean;
  status: 'pending' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'skipped' | 'cancelled';
  attemptCount: number;
  maxAttempts: number;
  verificationStatus: 'unverified' | 'verified' | 'failed';
  verificationNotes: string | null;
  outputSummary: string | null;
  outputData: Record<string, unknown>;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface ApprovalRequestItem {
  id: number;
  taskId: number;
  stepId: number;
  userId: number;
  agentSlug: string;
  toolName: string;
  actionType: string;
  summary: string;
  impactDetails: string;
  proposedArgs: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected';
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface ExecutionLogItem {
  id: number;
  taskId: number;
  stepId: number | null;
  userId: number;
  agentSlug: string;
  level: 'info' | 'warn' | 'error' | 'verify' | 'coord';
  message: string;
  metadataJson: Record<string, unknown>;
  createdAt: string;
}

export interface ToolExecutionItem {
  id: number;
  taskId: number;
  stepId: number;
  userId: number;
  agentSlug: string;
  toolName: string;
  idempotencyKey: string;
  inputArgs: Record<string, unknown>;
  status: 'success' | 'failed' | 'timeout' | 'blocked_permission' | 'deduplicated';
  outputJson: Record<string, unknown>;
  errorMessage: string | null;
  durationMs: number;
  createdAt: string;
}

export interface TaskResultItem {
  id: number;
  taskId: number;
  userId: number;
  executiveSummary: string;
  finalReportMarkdown: string;
  agentContributions: Array<{ agentSlug: string; summary: string; verified: boolean }>;
  verificationPassed: boolean;
  missingInformation: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrchestratorTask {
  id: number;
  userId: number;
  objective: string;
  title: string;
  complexity: 'simple' | 'moderate' | 'complex';
  executionMode: OrchestratorExecutionMode;
  status: OrchestratorTaskStatus;
  idempotencyKey: string;
  assignedAgentSlugs: string[];
  currentStepIndex: number;
  totalSteps: number;
  progressPercent: number;
  retryCount: number;
  maxRetries: number;
  checkpointJson: Record<string, unknown>;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrchestratorTaskDetail {
  task: OrchestratorTask;
  steps: OrchestratorTaskStep[];
  approvals: ApprovalRequestItem[];
  logs: ExecutionLogItem[];
  toolExecutions: ToolExecutionItem[];
  result: TaskResultItem | null;
  deduplicated?: boolean;
}

export interface OrchestratorWorkspacePayload {
  agents: SpecialistAgentSummary[];
  tools: RegisteredToolMeta[];
  tasks: OrchestratorTask[];
  pendingApprovals: ApprovalRequestItem[];
  recentToolExecutions: ToolExecutionItem[];
}

export type BrowserSessionStatus =
  | 'idle'
  | 'active'
  | 'awaiting_approval'
  | 'stopped'
  | 'terminated'
  | 'error';

export type BrowserEngineMode = 'playwright_chromium' | 'http_extractor' | 'unavailable';

export interface BrowserSessionRecord {
  id: number;
  status: BrowserSessionStatus;
  currentUrl: string | null;
  pageTitle: string | null;
  activeObjective: string | null;
  engineMode: BrowserEngineMode;
  latestScreenshotDataUrl: string | null;
  lastActionSummary: string | null;
  startedAt: string;
  terminatedAt: string | null;
  updatedAt: string;
}

export interface BrowserActionLogItem {
  id: number;
  sessionId: number;
  stepNumber: number;
  actionType: string;
  targetUrl: string | null;
  details: string;
  screenshotDataUrl: string | null;
  injectionWarnings: string[];
  status: 'success' | 'blocked' | 'awaiting_approval' | 'failed' | 'stopped';
  durationMs: number;
  createdAt: string;
}

export interface BrowserMonitorItem {
  id: number;
  url: string;
  title: string;
  lastContentHash: string;
  lastExcerpt: string;
  changeDetected: boolean;
  lastCheckedAt: string;
  createdAt: string;
}

export interface BrowserFormPreview {
  sessionId: number;
  targetUrl: string;
  formAction: string | null;
  fields: Array<{ name: string; type: string; value: string; masked?: boolean }>;
  requiresExplicitSubmitApproval: boolean;
}

export type WorkspaceServiceId =
  | 'gmail'
  | 'calendar'
  | 'drive'
  | 'youtube'
  | 'contacts'
  | 'tasks'
  | 'browser'
  | 'search';

export interface WorkspaceConnectionCard {
  service: WorkspaceServiceId;
  name: string;
  category: 'Google Workspace' | 'YouTube Creator Studio' | 'Automation Engine' | 'Search Intelligence';
  status: 'connected' | 'disconnected' | 'reauth_required' | 'error';
  requiredScopes: string[];
  grantedScopes: string[];
  accountEmail: string | null;
  lastSuccessfulAt: string | null;
  revokedAt: string | null;
  errorMessage: string | null;
  liveAvailable: boolean;
}

export interface WorkspaceAuditLogItem {
  id: number;
  module:
    | 'browser'
    | 'gmail'
    | 'calendar'
    | 'drive'
    | 'youtube'
    | 'contacts'
    | 'tasks'
    | 'security'
    | 'proactive'
    | 'devices'
    | 'applications';
  action: string;
  target: string | null;
  status: string;
  details: string;
  createdAt: string;
}

export type ConnectivityState =
  | 'CONNECTED'
  | 'CONNECTING'
  | 'AUTHORIZATION REQUIRED'
  | 'OFFLINE'
  | 'ERROR'
  | 'NOT CONFIGURED';

export type ConnectivityCategory =
  | 'my_devices'
  | 'google_account'
  | 'youtube_studio'
  | 'google_workspace'
  | 'phone_connect'
  | 'laptop_connect'
  | 'applications'
  | 'cloud_services'
  | 'ai_agents'
  | 'automations';

export interface WorkspaceReadWritePolicy {
  service: WorkspaceServiceId;
  readEnabled: boolean;
  writeEnabled: boolean;
  updatedAt: string;
}

export interface GoogleApiProbeResult {
  apiId: string;
  service: WorkspaceServiceId;
  label: string;
  state: ConnectivityState;
  httpStatus: number | null;
  latencyMs: number;
  accountIdentity: string | null;
  testedAt: string;
  message: string;
}

export type GoogleOAuthFlowId =
  | 'google_basic'
  | 'google_drive'
  | 'youtube_read'
  | 'youtube_manage'
  | 'youtube_upload'
  | 'youtube_analytics'
  | 'youtube_revenue'
  | 'gmail'
  | 'calendar'
  | 'contacts'
  | 'tasks';

export type GoogleOAuthFlowStatus =
  | 'NOT CONNECTED'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'AUTHORIZATION REQUIRED'
  | 'ERROR';

export interface GoogleOAuthFlowCard {
  flowId: GoogleOAuthFlowId;
  name: string;
  shortName: string;
  category: 'Identity' | 'Google Workspace' | 'YouTube Creator Studio';
  workspaceService: WorkspaceServiceId | 'identity';
  status: GoogleOAuthFlowStatus;
  requestedScopes: string[];
  grantedScopes: string[];
  accountEmail: string | null;
  accountIdentity: string | null;
  expiresAt: string | null;
  isExpired: boolean;
  supportsSilentRefresh: boolean;
  lastVerifiedAt: string | null;
  lastApiTestAt: string | null;
  lastApiTestOk: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  description: string;
  apiEndpointLabel: string;
  incrementalReason: string;
}

export interface GoogleCloudOAuthConfigSummary {
  projectId: string;
  authDomain: string;
  firestoreDatabaseId: string;
  oAuthClientIdMasked: string;
  oAuthClientIdPresent: boolean;
  expectedClientId: string;
  clientIdSource: 'GOOGLE_OAUTH_CLIENT_ID' | 'firebase-applet-config.json' | 'expected_web_client_id';
  clientIdMatchesExpected: boolean;
  clientSecretConfigured: boolean;
  clientSecretSource: 'GOOGLE_OAUTH_CLIENT_SECRET' | 'none';
  clientSecretSanitizationNotes: string[];
  misnamedSecretEnvVars: string[];
  clientCredentialStatus: 'valid' | 'invalid_client' | 'not_configured' | 'mismatch' | 'unchecked';
  clientCredentialMessage: string | null;
  activeOrigin: string;
  clientSidePopupAuth: boolean;
  authCodeFlowEnabled: boolean;
  callbackUrl: string;
  oauthMode: 'authorization_code_pkce' | 'popup_token';
  notes: string[];
}

export interface LaptopAgentPermissions {
  healthTelemetry: boolean;
  microphone: boolean;
  speaker: boolean;
  authorizedFolders: boolean;
  notifications: boolean;
  appLaunch: boolean;
  fileOperations: boolean;
  clipboard: boolean;
}

export interface LaptopTelemetrySnapshot {
  hostname: string;
  platform: string;
  osRelease: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  cpuLoadPercent: number | null;
  memoryUsedMb: number | null;
  memoryTotalMb: number | null;
  diskFreeGb: number | null;
  uptimeSeconds: number | null;
  micAvailable: boolean | null;
  speakerAvailable: boolean | null;
  agentVersion: string;
  updatedAt: string;
}

export interface LaptopIndexedFileEntry {
  folderPath: string;
  relativePath: string;
  name: string;
  sizeBytes: number;
  modifiedAt: string;
}

export interface LaptopSafeActionRecord {
  id: string;
  deviceId: string;
  actionType:
    | 'launch_approved_app'
    | 'index_folder'
    | 'test_microphone'
    | 'test_speaker'
    | 'desktop_notification'
    | 'sync_file';
  targetId: string;
  label: string;
  approvedByUser: boolean;
  status: 'pending' | 'delivered' | 'completed' | 'rejected' | 'expired';
  createdAt: string;
  updatedAt: string;
  resultMessage: string | null;
}

export interface EcosystemDeviceSummary {
  id: string;
  kind: 'android' | 'windows_laptop' | 'web_terminal';
  deviceName: string;
  deviceModel: string;
  osVersion: string;
  state: ConnectivityState;
  wsConnected: boolean;
  pairedAt: string;
  lastSeenAt: string;
  lastDisconnectedAt: string | null;
  permissions: Record<string, boolean>;
  telemetry: Record<string, any> | null;
  authorizedFolders?: string[];
  indexedFileCount?: number;
  approvedApps?: Array<{ id: string; name: string; commandKey: string }>;
}

export interface ConnectedAppRegistryItem {
  id: string;
  name: string;
  category: 'Google Workspace' | 'Creator & Media' | 'Device Bridge' | 'Local Windows Apps' | 'Android Apps' | 'Automation';
  integrationType: 'official_oauth_api' | 'windows_companion_agent' | 'android_companion_bridge' | 'browser_sandbox';
  state: ConnectivityState;
  permissions: string[];
  allowedActions: string[];
  lastVerifiedAt: string | null;
  errorMessage: string | null;
  notes: string;
}

export interface UniversalConnectivityOverview {
  generatedAt: string;
  wsRelayReady: boolean;
  connectedWsClients: number;
  devices: EcosystemDeviceSummary[];
  readWritePolicies: Record<string, WorkspaceReadWritePolicy>;
  applications: ConnectedAppRegistryItem[];
  cloudServices: Array<{
    id: string;
    name: string;
    state: ConnectivityState;
    details: string;
    lastCheckedAt: string;
  }>;
  summaryCounts: {
    connectedDevices: number;
    offlineDevices: number;
    connectedGoogleServices: number;
    readyAgents: number;
    totalAgents: number;
    activeAutomations: number;
    pendingApprovals: number;
  };
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
  labelIds: string[];
  isUnread: boolean;
  isStarred: boolean;
  hasAttachments: boolean;
}

export interface GmailAttachmentMeta {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
}

export interface GmailMessageDetail extends GmailMessageSummary {
  bodyText: string;
  attachments: GmailAttachmentMeta[];
  injectionWarnings: string[];
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  description: string;
  location: string;
  start: string;
  end: string;
  status: string;
  htmlLink: string;
  attendees: Array<{ email: string; responseStatus?: string }>;
  reminders?: { useDefault?: boolean; overrides?: Array<{ method: string; minutes: number }> };
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size: string | null;
  modifiedTime: string | null;
  webViewLink: string | null;
  parents: string[];
  shared?: boolean;
  appCreatedByUs?: boolean;
}

export interface BrowserMonitorItemExtended extends BrowserMonitorItem {
  pollingEnabled?: boolean;
  pollingIntervalMinutes?: number;
  respectRobots?: boolean;
  lastError?: string | null;
  nextCheckAt?: string | null;
}

export interface ProactivePreferencesItem {
  id: number;
  proactiveEnabled: boolean;
  dailyMorningBriefing: boolean;
  eveningSummary: boolean;
  dailyScheduleOverview: boolean;
  deadlineAlerts: boolean;
  taskReminders: boolean;
  weeklyProductivityReport: boolean;
  scheduledResearch: boolean;
  websiteMonitoring: boolean;
  recurringTaskTracking: boolean;
  followUpNotifications: boolean;
  timezone: string;
  morningBriefingTime: string;
  eveningSummaryTime: string;
  weeklyReportDay: number;
  preferredLanguage: VoiceLanguageCode;
  inAppNotificationsEnabled: boolean;
  webPushEnabled: boolean;
  androidPushEnabled: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  updatedAt: string;
}

export type BackgroundJobType =
  | 'morning_briefing'
  | 'evening_summary'
  | 'weekly_report'
  | 'deadline_check'
  | 'reminder'
  | 'website_monitor'
  | 'research'
  | 'automation_workflow';

export type ScheduleType = 'once' | 'daily' | 'weekly' | 'monthly' | 'interval' | 'cron';

export interface ScheduleConfig {
  timeOfDay?: string; // HH:mm
  daysOfWeek?: number[]; // 0-6
  dayOfMonth?: number; // 1-31
  intervalMinutes?: number;
  cronExpression?: string;
  runAtIso?: string;
  [key: string]: unknown;
}

export interface BackgroundJobItem {
  id: number;
  title: string;
  description: string;
  jobType: BackgroundJobType;
  scheduleType: ScheduleType;
  scheduleConfig: ScheduleConfig;
  timezone: string;
  status: 'active' | 'paused' | 'completed' | 'cancelled' | 'failed';
  payload: Record<string, unknown>;
  requiresExternalPermission: boolean;
  permissionGranted: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: string | null;
  retryCount: number;
  maxRetries: number;
  createdAt: string;
  updatedAt: string;
}

export interface BackgroundJobRunItem {
  id: number;
  jobId: number;
  jobTitle?: string;
  attemptNumber: number;
  status: 'running' | 'completed' | 'failed' | 'retrying' | 'cancelled' | 'awaiting_approval';
  triggerSource: 'scheduler' | 'manual' | 'retry' | 'event';
  startedAt: string;
  finishedAt: string | null;
  durationMs: number;
  outputSummary: string | null;
  errorMessage: string | null;
}

export interface SmartReminderItem {
  id: number;
  jobId: number | null;
  title: string;
  rawNaturalLanguage: string;
  recurrenceType: 'once' | 'daily' | 'weekly' | 'monthly' | 'custom' | 'deadline' | 'task';
  scheduleLabel: string;
  timezone: string;
  nextTriggerAt: string | null;
  lastTriggeredAt: string | null;
  linkedTaskId: number | null;
  status: 'active' | 'paused' | 'completed' | 'cancelled';
  createdAt: string;
  updatedAt: string;
}

export type WorkflowTriggerType =
  | 'schedule'
  | 'new_task'
  | 'calendar_event'
  | 'monitored_event'
  | 'user_command';

export type WorkflowConditionType = 'always' | 'time_window' | 'task_status' | 'data_contains';

export type WorkflowActionType =
  | 'generate_report'
  | 'create_reminder'
  | 'prepare_draft'
  | 'send_notification'
  | 'run_research'
  | 'update_task';

export interface AutomationWorkflowItem {
  id: number;
  jobId: number | null;
  name: string;
  description: string;
  triggerType: WorkflowTriggerType;
  triggerConfig: Record<string, unknown>;
  conditionType: WorkflowConditionType;
  conditionConfig: Record<string, unknown>;
  actionType: WorkflowActionType;
  actionConfig: Record<string, unknown>;
  requiresApproval: boolean;
  externalPermissionGranted: boolean;
  status: 'active' | 'paused';
  lastTriggeredAt: string | null;
  lastOutcome: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProactiveBriefingItem {
  id: number;
  briefingType: 'morning' | 'evening' | 'weekly';
  language: string;
  timezone: string;
  summaryMarkdown: string;
  sectionsJson: Record<string, unknown>;
  verifiedSourcesCount: number;
  createdAt: string;
}

export interface PushDeviceTokenItem {
  id: number;
  platform: 'web' | 'android';
  tokenPreview: string;
  deviceLabel: string;
  isActive: boolean;
  lastDeliveryStatus: string | null;
  lastDeliveryAt: string | null;
  createdAt: string;
}

export interface UserNotificationItem {
  id: number;
  category: 'briefing' | 'reminder' | 'task_complete' | 'approval' | 'monitor' | 'failure' | 'system';
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  isRead: boolean;
  requiresApproval: boolean;
  approvalStatus: 'none' | 'pending' | 'approved' | 'rejected';
  relatedJobId: number | null;
  relatedWorkflowId: number | null;
  pushDeliveryStatus: string;
  pushDeliveryDetails: string | null;
  metadataJson: Record<string, unknown>;
  createdAt: string;
}

export interface ProactiveDashboardPayload {
  preferences: ProactivePreferencesItem;
  jobs: BackgroundJobItem[];
  recentRuns: BackgroundJobRunItem[];
  reminders: SmartReminderItem[];
  workflows: AutomationWorkflowItem[];
  briefings: ProactiveBriefingItem[];
  monitors: BrowserMonitorItemExtended[];
  notifications: UserNotificationItem[];
  unreadNotificationCount: number;
  pushTokens: PushDeviceTokenItem[];
  schedulerHealth: {
    active: boolean;
    tickIntervalMs: number;
    lastTickAt: string | null;
    workerId: string;
    fcmInitialized: boolean;
  };
}

// ============================================================================
// MULTIMODAL STUDIO, DOCUMENT INTELLIGENCE, RESEARCH, CODING, DATA & KNOWLEDGE VAULT
// ============================================================================

export type MultimodalTaskType =
  | 'image_analysis'
  | 'visual_qa'
  | 'ocr'
  | 'object_scene'
  | 'visual_document'
  | 'audio_transcribe'
  | 'audio_summarize'
  | 'video_summarize'
  | 'document_understand'
  | 'spreadsheet_analyze'
  | 'file_compare'
  | 'info_extract';

export interface MultimodalResultPayload {
  taskType: MultimodalTaskType;
  modelUsed: string;
  fileNames: string[];
  answerMarkdown: string;
  transcript?: string;
  extractedStructured?: Record<string, unknown> | null;
  warnings: string[];
  latencyMs: number;
}

export interface ImageCapabilityStatus {
  generationSupported: boolean;
  editingSupported: boolean;
  requiresPaidApiKey: boolean;
  reason: string;
  supportedAnalysisCapabilities: string[];
}

export type DocumentTaskMode =
  | 'summarize'
  | 'extract_structured'
  | 'qa'
  | 'translate'
  | 'compare'
  | 'extract_tables'
  | 'generate_report'
  | 'key_findings';

export interface ParsedDocumentMetadata {
  fileName: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number;
  sheetNames?: string[];
  slideCount?: number;
  injectionWarnings: string[];
}

export interface DocumentAnalysisResult {
  mode: DocumentTaskMode;
  modelUsed: string;
  documents: ParsedDocumentMetadata[];
  outputMarkdown: string;
  structuredData?: Record<string, unknown> | null;
  extractedTables?: Array<{ title: string; headers: string[]; rows: string[][] }>;
  keyFindings?: string[];
  citations?: Array<{ documentName: string; pageOrSection: string }>;
  warnings: string[];
  latencyMs: number;
}

export type ResearchMode =
  | 'deep_research'
  | 'fact_check'
  | 'source_comparison'
  | 'academic'
  | 'url_analysis';

export interface ResearchCitation {
  title: string;
  uri: string;
  domain?: string;
  snippet?: string;
}

export interface AdvancedResearchReport {
  id?: number | string;
  topic: string;
  mode: ResearchMode;
  focusAreas: string[];
  urlsInspected: string[];
  executiveSummary: string;
  retrievedFacts: string[];
  modelKnowledge: string[];
  uncertainConclusions: string[];
  keyFindings: string[];
  strategicRecommendations: string[];
  riskAssessment: string[];
  citations: ResearchCitation[];
  reportMarkdown: string;
  modelUsed: string;
  createdAt: string;
}

export type CodingTaskMode =
  | 'generate'
  | 'explain'
  | 'debug'
  | 'error_analysis'
  | 'refactor'
  | 'optimize'
  | 'documentation'
  | 'api_examples'
  | 'sql_generate'
  | 'compare';

export interface CodingAssistantResult {
  mode: CodingTaskMode;
  language: string;
  modelUsed: string;
  explanationMarkdown: string;
  primaryCode: string;
  comparisonCode?: string;
  suggestedFileName: string;
  warnings: string[];
  latencyMs: number;
}

export interface NumericColumnStats {
  column: string;
  type: 'numeric';
  count: number;
  missing: number;
  min: number;
  max: number;
  sum: number;
  mean: number;
  median: number;
  stdDev: number;
  q1: number;
  q3: number;
  iqr: number;
  trendSlope: number;
  trendDirection: 'upward' | 'downward' | 'flat';
  outlierCount: number;
  outlierIndices: number[];
}

export interface CategoricalColumnStats {
  column: string;
  type: 'categorical';
  count: number;
  missing: number;
  uniqueValues: number;
  topValues: Array<{ value: string; count: number }>;
}

export type DatasetColumnStats = NumericColumnStats | CategoricalColumnStats;

export interface DatasetOutlierFinding {
  rowIndex: number;
  column: string;
  value: number;
  zScore: number;
  reason: string;
}

export interface DatasetChartSeries {
  title: string;
  chartType: 'bar' | 'line' | 'area';
  xKey: string;
  yKeys: string[];
  data: Array<Record<string, string | number>>;
}

export interface DatasetAnalysisResult {
  id?: number;
  title: string;
  fileName: string;
  format: string;
  sheetName?: string;
  sheetNames?: string[];
  rowCount: number;
  columnCount: number;
  columns: string[];
  columnStats: DatasetColumnStats[];
  outliers: DatasetOutlierFinding[];
  cleaningSuggestions: string[];
  charts: DatasetChartSeries[];
  previewRows: Array<Record<string, unknown>>;
  insightsMarkdown: string;
  methodologyNotes: string;
  assumptions: string[];
  warnings: string[];
  latencyMs: number;
}

export interface KnowledgeCollectionItem {
  id: number;
  name: string;
  description: string;
  color: string;
  documentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeDocumentItem {
  id: number;
  collectionId: number | null;
  collectionName?: string | null;
  title: string;
  fileName: string;
  mimeType: string;
  fileExtension: string;
  fileSizeBytes: number;
  pageCount: number;
  chunkCount: number;
  status: 'processing' | 'indexed' | 'failed';
  summary: string;
  contentPreview: string;
  rawExtractedText?: string;
  injectionWarnings: string[];
  retentionDays: number;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeSearchMatch {
  chunkId: number;
  documentId: number;
  documentTitle: string;
  fileName: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  chunkIndex: number;
  content: string;
  similarity: number;
}

export interface KnowledgeRagAnswer {
  query: string;
  answerMarkdown: string;
  citations: Array<{
    documentId: number;
    documentTitle: string;
    fileName: string;
    pageNumber: number | null;
    sectionTitle: string | null;
    similarity: number;
    excerpt: string;
  }>;
  matches: KnowledgeSearchMatch[];
  modelUsed: string;
  latencyMs: number;
}

export interface KnowledgeVaultOverview {
  collections: KnowledgeCollectionItem[];
  documents: KnowledgeDocumentItem[];
  storageStats: {
    totalDocuments: number;
    totalChunks: number;
    totalBytes: number;
    maxStorageBytes: number;
    vectorIndexedChunks: number;
  };
  dbAvailable: boolean;
}

// ============================================================================
// SYSTEM STATUS, SECURITY AUDIT & CROSS-DEVICE SYNCHRONIZATION
// ============================================================================

export type SubsystemState = 'online' | 'degraded' | 'offline' | 'unconfigured' | 'disconnected';

export interface SubsystemHealthItem {
  id: string;
  name: string;
  category: 'AI Core' | 'Storage & Vector' | 'Google Workspace' | 'Automation & Sync' | 'Security';
  status: SubsystemState;
  detail: string;
  latencyMs?: number;
  setupInstruction?: string;
}

export interface SystemStatusReport {
  timestamp: string;
  overallStatus: 'operational' | 'degraded';
  uptimeSeconds: number;
  environment: string;
  authenticated: boolean;
  userEmail: string | null;
  subsystems: SubsystemHealthItem[];
  agents: {
    specialistCount: number;
    toolCount: number;
    recentTasksCount: number;
  };
  sync: {
    activeDevicesCount: number;
    syncVersion: number;
    lastSyncedAt: string | null;
  };
  performance: {
    cacheEntries: number;
    cacheHits: number;
    cacheMisses: number;
    rateLimiterBuckets: number;
    rateLimitedRequests: number;
  };
  recentActivity: Array<{
    source: string;
    action: string;
    status: string;
    timestamp: string;
  }>;
}

export interface UserDeviceItem {
  id: number;
  deviceId: string;
  platform: 'web' | 'desktop' | 'android';
  deviceName: string;
  appVersion: string;
  pushTokenRegistered: boolean;
  lastActiveAt: string;
  expiresAt: string;
  revoked: boolean;
}

export interface SyncSnapshot {
  syncVersion: number;
  updatedAt: string;
  preferences: Record<string, unknown>;
  conversations: Array<Record<string, unknown>>;
  messagesByConv: Record<string, Array<Record<string, unknown>>>;
  tasks: Array<Record<string, unknown>>;
  devices: UserDeviceItem[];
  serverCounts?: {
    memories: number;
    unreadNotifications: number;
    knowledgeDocuments: number;
    orchestratorTasks: number;
  };
}

export interface SecurityAuditReport {
  timestamp: string;
  controls: Array<{
    id: string;
    name: string;
    status: 'enforced' | 'degraded';
    detail: string;
  }>;
  metrics: {
    rateLimiterBuckets: number;
    rateLimitedRequests: number;
    activeLiveSessions: number;
  };
  activeDevices: UserDeviceItem[];
  recentSecurityEvents: Array<{
    id: number;
    action: string;
    target: string | null;
    status: string;
    details: string;
    createdAt: string;
  }>;
}

// ============================================================================
// UNIVERSAL PLATFORM SEARCH, YOUTUBE & SOCIAL INTELLIGENCE
// ============================================================================

export type SearchPlatform =
  | 'google'
  | 'youtube'
  | 'facebook'
  | 'instagram'
  | 'reddit'
  | 'news'
  | 'wikipedia';

export type SearchDateRange = 'any' | 'day' | 'week' | 'month' | 'year';
export type SearchSortBy = 'relevance' | 'recent' | 'popular';
export type SearchContentType = 'all' | 'video' | 'article' | 'discussion' | 'reference' | 'social';

export interface UniversalSearchResult {
  id: string;
  platform: SearchPlatform;
  platformLabel: string;
  contentType: Exclude<SearchContentType, 'all'>;
  title: string;
  description: string;
  url: string;
  sourceName: string;
  thumbnailUrl?: string | null;
  publishedAt?: string | null;
  author?: string | null;
  authorHandle?: string | null;
  duration?: string | null;
  metrics?: {
    views?: number;
    likes?: number;
    comments?: number;
    score?: number;
  };
  verifiedApiBacked: boolean;
  metadataNote?: string;
}

export interface PlatformProviderStatus {
  platform: SearchPlatform;
  label: string;
  status: 'ok' | 'auth_required' | 'unavailable' | 'rate_limited';
  mode: string;
  resultCount: number;
  message?: string;
}

export interface UniversalSearchResponse {
  query: string;
  platformsRequested: SearchPlatform[];
  dateRange: SearchDateRange;
  sortBy: SearchSortBy;
  contentType: SearchContentType;
  aiSynthesisMarkdown: string;
  results: UniversalSearchResult[];
  providerStatuses: PlatformProviderStatus[];
  latencyMs: number;
  searchedAt: string;
}

export interface YouTubeVideoDetail {
  videoId: string;
  url: string;
  title: string;
  channelTitle: string;
  channelUrl?: string;
  description: string;
  thumbnailUrl: string;
  publishedAt?: string | null;
  duration?: string | null;
  viewCount?: number | null;
  likeCount?: number | null;
  transcriptAvailable: boolean;
  transcriptText?: string | null;
  transcriptSource: 'youtube_api' | 'public_captions' | 'unavailable';
  aiSummaryMarkdown: string;
  keyTakeaways: string[];
  dataMode: 'youtube_data_api_v3' | 'oembed_and_grounding';
  notice?: string;
}

export interface SearchComparisonResult {
  query: string;
  comparedCount: number;
  summaryMarkdown: string;
  comparisonMatrix: Array<{
    dimension: string;
    findingsBySource: Array<{ sourceTitle: string; platform: SearchPlatform; detail: string }>;
  }>;
  agreements: string[];
  differences: string[];
  credibilityNotes: string[];
}

export interface SearchHistoryEntry {
  id: string;
  query: string;
  platforms: SearchPlatform[];
  resultCount: number;
  summaryPreview?: string;
  createdAt: string;
}

export interface ExtendedPlatformStatus {
  youtube: {
    apiKeyConfigured: boolean;
    oauthConnected: boolean;
    mode: 'youtube_data_api_v3' | 'oembed_grounding_fallback';
    detail: string;
  };
  meta: {
    appConfigured: boolean;
    connected: boolean;
    accountName?: string | null;
    scopes: string[];
    callbackUrlHint: string;
    detail: string;
    pages: Array<{ id: string; name: string; category?: string; instagramBusinessId?: string | null }>;
  };
  reddit: {
    available: boolean;
    mode: string;
  };
  wikipedia: {
    available: boolean;
    mode: string;
  };
  googleSearchGrounding: {
    available: boolean;
    mode: string;
  };
}

export interface MoodAnalysisResult {
  mood: AIExpressionMood;
  confidence: number;
  reason: string;
  suggestedSpeakingStyle: VoiceSpeakingStyle;
  toneGuidance: string;
}

export interface UnifiedCommandStep {
  id: string;
  label: string;
  status: 'completed' | 'skipped' | 'auth_required' | 'awaiting_approval';
  detail: string;
  agentSlug?: string;
  riskTier?: 'LOW RISK' | 'MEDIUM RISK' | 'HIGH RISK';
}

export interface GeneratedDeliverableMeta {
  id: string;
  title: string;
  fileName: string;
  format: 'pdf' | 'markdown' | 'html' | 'csv' | 'json' | 'svg';
  mimeType: string;
  sizeBytes: number;
  downloadUrl: string;
  previewText: string;
  createdByAgent: string;
  createdAt: string;
}

export interface UnifiedCommandResponse {
  intent:
    | 'appearance_control'
    | 'unified_research_workflow'
    | 'mission_launch'
    | 'life_schedule_directive'
    | 'clarification_needed'
    | 'autonomous_multi_step';
  topic?: string;
  summaryMarkdown: string;
  recommendedTab?: NavigationTab;
  needsClarification?: boolean;
  clarifyingQuestion?: string;
  agentsInvolved?: Array<{ slug: string; name: string; role: string }>;
  generatedFiles?: GeneratedDeliverableMeta[];
  createdReminder?: SmartReminderItem | null;
  pendingApproval?: {
    toolName: string;
    riskTier: 'HIGH RISK';
    summary: string;
    proposedArgs: Record<string, unknown>;
    requiresAuthOrOAuth?: boolean;
    oauthProvider?: string;
    requirementReason?: string;
    taskId?: number | null;
    approvalId?: number | null;
  } | null;
  missingRequirements?: Array<{ capability: string; reason: string }>;
  verificationPassed?: boolean;
  orchestratorTaskId?: number | null;
  appearanceAction?: {
    matched: boolean;
    themePreset?: ThemePresetId;
    mode?: ThemeMode;
    resetToDefault?: boolean;
    mood?: AIExpressionMood;
    speakingStyle?: VoiceSpeakingStyle;
    summary?: string;
  };
  searchResponse?: UniversalSearchResponse;
  comparison?: SearchComparisonResult | null;
  videoDetail?: YouTubeVideoDetail | null;
  mission?: ProjectMission | null;
  lifePlan?: DailyWeeklyPlan | null;
  savedDocument?: {
    id: number;
    title: string;
    chunkCount: number;
  } | null;
  wantsSaveToVault?: boolean;
  vaultSaveStatus?: 'saved_cloud' | 'local_fallback_required' | 'not_requested';
  steps?: UnifiedCommandStep[];
  mood?: MoodAnalysisResult;
}

// ============================================================================
// PROMPT 11 — PERSONAL AI OPERATING SYSTEM CONTRACTS
// ============================================================================

export interface DigitalTwinRecommendation {
  id: string;
  title: string;
  rationale: string;
  suggestedTab: NavigationTab;
  confidence: number;
  category: 'workflow' | 'routine' | 'project' | 'efficiency';
}

export interface DigitalTwinProfile {
  id: string;
  preferredCommunicationStyle: string;
  decisionStyle: string;
  workingHours: string;
  recurringRoutines: string[];
  longTermProjects: string[];
  goals: string[];
  frequentWorkflows: string[];
  approvedPreferences: string[];
  learningEnabled: boolean;
  privacyNotice: string;
  recommendations?: DigitalTwinRecommendation[];
  updatedAt: string;
  createdAt: string;
}

export type MissionStatus =
  | 'planned'
  | 'running'
  | 'paused'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface MissionMilestone {
  id: string;
  order: number;
  title: string;
  description: string;
  assignedAgent: string;
  dependsOnIds: string[];
  requiresApproval: boolean;
  status: 'pending' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'skipped';
  outputMarkdown?: string;
  qaVerified?: boolean;
  qaNotes?: string;
  errorMessage?: string;
  startedAt?: string | null;
  completedAt?: string | null;
}

export interface MissionArtifact {
  id: string;
  title: string;
  format: 'markdown' | 'json' | 'html' | 'code';
  content: string;
  createdByAgent: string;
  createdAt: string;
}

export interface ProjectMission {
  id: number;
  title: string;
  objective: string;
  status: MissionStatus;
  executionMode: OrchestratorExecutionMode;
  progressPercent: number;
  milestones: MissionMilestone[];
  artifacts: MissionArtifact[];
  summaryMarkdown: string;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingRecord {
  id: number;
  title: string;
  consentConfirmed: boolean;
  participants: string[];
  durationLabel?: string;
  transcriptText: string;
  summaryMarkdown: string;
  decisions: string[];
  actionItems: string[];
  createdAt: string;
  updatedAt: string;
}

export interface FinanceEntry {
  id: number;
  type: 'income' | 'expense' | 'subscription';
  category: string;
  description: string;
  amount: number;
  currency: string;
  entryDate: string;
  recurring: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceBudget {
  id: number;
  category: string;
  monthlyLimit: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceSummaryPayload {
  currency: string;
  totalIncome: number;
  totalExpenses: number;
  totalSubscriptions: number;
  netSavings: number;
  savingsRatePercent: number;
  monthlySeries: Array<{ month: string; income: number; expenses: number; net: number }>;
  categoryBreakdown: Array<{ category: string; spent: number; limit: number | null; overBudget: boolean }>;
  alerts: Array<{ severity: 'warning' | 'info'; message: string }>;
  forecast: {
    horizonMonths: number;
    projectedNetSavings: number;
    assumptions: string[];
    uncertaintyNote: string;
  };
}

export interface TranslationRecord {
  id: number;
  sourceLanguage: string;
  targetLanguage: string;
  detectedLanguage?: string;
  sourceText: string;
  translatedText: string;
  mode: 'text' | 'document' | 'voice';
  createdAt: string;
}

export interface SmartHomeEntity {
  entityId: string;
  domain: string;
  name: string;
  room: string;
  state: string;
  attributes: Record<string, unknown>;
  safetySensitive: boolean;
  lastChanged?: string;
}

export interface SmartHomeStatus {
  configured: boolean;
  connected: boolean;
  baseUrl?: string | null;
  locationName?: string | null;
  version?: string | null;
  entityCount: number;
  entities: SmartHomeEntity[];
  setupInstruction: string;
  error?: string | null;
}

export interface LifeGoal {
  id: number;
  title: string;
  description: string;
  category: string;
  targetDate: string;
  progressPercent: number;
  status: 'active' | 'completed' | 'paused';
  createdAt: string;
  updatedAt: string;
}

export interface HabitItem {
  id: number;
  name: string;
  cadence: 'daily' | 'weekly';
  streakCount: number;
  lastCompletedDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailyWeeklyPlan {
  horizon: 'daily' | 'weekly';
  generatedAt: string;
  scheduleMarkdown: string;
  blocks: Array<{ time: string; focus: string; source: 'goal' | 'task' | 'habit' | 'calendar' | 'routine'; priority: string }>;
  calendarSynced: boolean;
}

export interface LiveIntelItem {
  id: string;
  category: 'weather' | 'tech' | 'world_news' | 'reference' | 'discussion';
  title: string;
  summary: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  fetchedAt: string;
  metricLabel?: string;
  status: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
}

export interface LiveIntelResponse {
  location: string;
  fetchedAt: string;
  weather: {
    status: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
    locationLabel: string;
    temperatureC?: number;
    apparentTempC?: number;
    humidityPct?: number;
    uvIndex?: number;
    windSpeedKmh?: number;
    condition?: string;
    hourly?: Array<{ time: string; label: string; tempC: number; precipProbPct: number }>;
    daily?: Array<{ date: string; dayLabel: string; maxC: number; minC: number; condition: string; precipProbPct: number }>;
    sourceName: string;
    sourceUrl: string;
    observedAt?: string;
    error?: string;
  };
  feeds: Array<{
    id: string;
    label: string;
    status: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
    itemCount: number;
    lastUpdatedAt: string;
    error?: string;
  }>;
  items: LiveIntelItem[];
}

export interface CreativeAsset {
  id: number;
  kind: 'svg_design' | 'presentation' | 'copy' | 'voiceover';
  title: string;
  prompt: string;
  content: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface PresentationDeck {
  title: string;
  subtitle: string;
  themeColor: string;
  slides: Array<{
    slideNumber: number;
    title: string;
    bullets: string[];
    speakerNotes: string;
    visualCue: string;
  }>;
  htmlExport: string;
  markdownExport: string;
}

export interface BusinessReport {
  topic: string;
  generatedAt: string;
  executiveSummaryMarkdown: string;
  competitors: Array<{ name: string; positioning: string; strengths: string; gaps: string }>;
  swot: { strengths: string[]; weaknesses: string[]; opportunities: string[]; threats: string[] };
  kpis: Array<{ metric: string; baseline: number; target: number; unit: string }>;
  assumptions: string[];
  presentationOutline: string[];
}

export interface AdminObservabilityReport {
  timestamp: string;
  adminEmail: string;
  uptimeSeconds: number;
  apiMetrics: {
    totalRequests: number;
    errorResponses: number;
    rateLimitedRequests: number;
    avgLatencyMs: number;
    routesBreakdown: Array<{ route: string; count: number; errors: number; avgMs: number }>;
  };
  recentErrors: Array<{ timestamp: string; route: string; status: number; message: string }>;
  providers: {
    geminiConfigured: boolean;
    firestoreConnected: boolean;
    firestoreLatencyMs: number;
    playwrightAvailable: boolean;
    fcmReady: boolean;
  };
  activeLiveSessions: number;
}

export type FeatureTrackerStatus =
  | 'Fully implemented and verified'
  | 'Implemented but awaiting credentials'
  | 'Partially implemented'
  | 'Not implemented'
  | 'Failed verification';

export interface FeatureTrackerItem {
  id: string;
  module: string;
  capability: string;
  status: FeatureTrackerStatus;
  backendVerified: boolean;
  uiVerified: boolean;
  evidence: string;
  requirementNote?: string;
}

export interface FeatureTrackerReport {
  generatedAt: string;
  summaryCounts: Record<FeatureTrackerStatus, number>;
  features: FeatureTrackerItem[];
}

// ============================================================================
// MASTER CONTROL, SELF-CUSTOMIZATION & 3D AVATAR EVOLUTION CONTRACTS
// ============================================================================

export type AvatarChassisFinish =
  | 'black_titanium'
  | 'platinum_silver'
  | 'obsidian_gold'
  | 'spaceship_white'
  | 'crimson_carbon';

export type AvatarCharacterStyle = 'cartoon_chibi' | 'sleek_android' | 'holographic_hologram';
export type AvatarFaceStyle = 'classic_cute' | 'sleek_visor' | 'holographic_knight';
export type AvatarAccessory = 'none' | 'royal_crown' | 'visor_hud' | 'halo_emitter' | 'shoulder_pauldrons';
export type AvatarQualityPreset = 'auto' | 'high' | 'balanced' | 'battery_saver';

export interface AvatarConfig {
  eyeColor: string;
  chassisFinish: AvatarChassisFinish;
  customChassisHex?: string;
  characterStyle: AvatarCharacterStyle;
  faceStyle: AvatarFaceStyle;
  accessory: AvatarAccessory;
  animationSpeed: number; // 0.3 - 2.5
  animationIntensity: number; // 0.2 - 1.5
  ringCount: 1 | 2 | 3;
  showParticles: boolean;
  showHoloPanels: boolean;
  showEnergyWaves: boolean;
  qualityPreset: AvatarQualityPreset;
  backgroundMode: 'nebula_grid' | 'spaceship_bridge' | 'clean_void';
  forcedState?: AIOrbState | null;
}

export type DashboardWidgetId =
  | 'weather'
  | 'tasks'
  | 'calendar'
  | 'agents'
  | 'finance'
  | 'live_intel'
  | 'quick_actions'
  | 'habits'
  | 'memory'
  | 'research';

export interface DashboardWidgetConfig {
  id: DashboardWidgetId;
  title: string;
  enabled: boolean;
  order: number;
  size: 'compact' | 'wide';
}

export interface CustomWorkspaceTask {
  id: string;
  title: string;
  status: 'todo' | 'in_progress' | 'done';
  notes?: string;
  createdAt: string;
}

export interface CustomWorkspacePage {
  id: string;
  slug: string;
  title: string;
  description: string;
  icon: 'folder' | 'rocket' | 'sparkles' | 'briefcase' | 'layers';
  widgets: DashboardWidgetId[];
  tasks: CustomWorkspaceTask[];
  notesMarkdown: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomAgentRecord {
  slug: string;
  name: string;
  codeName: string;
  role: string;
  description: string;
  systemInstructions: string;
  allowedTools: string[];
  permissionMode: OrchestratorExecutionMode;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MasterControlPersonalization {
  assistantName: string;
  userTitle: string;
  personalityPreset: 'jarvis_executive' | 'friendly_companion' | 'tactical_commander' | 'research_scholar' | 'creative_muse';
  tone: 'jarvis' | 'tactical' | 'creative' | 'executive';
  mood: AIExpressionMood;
  behaviorStyle: 'concise' | 'balanced' | 'detailed' | 'proactive';
  welcomeGreeting: string;
  preferredLanguage: VoiceLanguageCode;
}

export type DashboardLayoutPreset = 'command_left' | 'centered_avatar' | 'mission_cockpit' | 'minimal_focus';
export type SidebarStyleMode = 'solid' | 'transparent' | 'glass' | 'compact' | 'hidden';
export type HolographicEnvironmentMode = 'standard' | 'spaceship_hud' | 'minimal_titanium';

export interface MasterControlVisualConfig {
  themePreset: ThemePresetId;
  mode: ThemeMode;
  accentColor: string;
  buttonGlow: 'subtle' | 'standard' | 'high';
  panelStyle: 'titanium_glass' | 'obsidian_solid' | 'holo_wireframe';
  sidebarStyle: SidebarStyleMode;
  holographicEnvironment: HolographicEnvironmentMode;
  layoutPreset: DashboardLayoutPreset;
  typographyScale: 'compact' | 'standard' | 'large';
  reducedMotion: boolean;
  widgets: DashboardWidgetConfig[];
  disabledModules: string[];
}

export interface MasterControlVoiceConfig {
  voiceEnabled: boolean;
  liveVoiceName: LiveVoiceName;
  speakingStyle: VoiceSpeakingStyle;
  speechRate: number;
  speechPitch: number;
  outputVolume: number;
  wakeWordEnabled: boolean;
  wakeWordPhrase: string;
  autoSpeakResponse: boolean;
}

export interface MasterControlIntelligenceConfig {
  defaultModel: GeminiModelId;
  thinkingDepth: ThinkingDepth;
  searchGroundingEnabled: boolean;
  memoryLearningEnabled: boolean;
  agentCollaborationMode: 'single_fast' | 'multi_specialist' | 'autonomous_crew';
  responseVerbosity: 'concise' | 'balanced' | 'comprehensive';
  requireApprovalForAllWrites: boolean;
}

export interface MasterControlAuthorityState {
  globalPaused: boolean;
  automationsDisabled: boolean;
  agentsPaused: boolean;
  externalConnectionsRevoked: boolean;
  requireApprovalOverride: boolean;
  lastKillSwitchAt: string | null;
  killSwitchReason: string | null;
}

export interface MasterControlState {
  version: number;
  personalization: MasterControlPersonalization;
  visual: MasterControlVisualConfig;
  avatar: AvatarConfig;
  voice: MasterControlVoiceConfig;
  intelligence: MasterControlIntelligenceConfig;
  authority: MasterControlAuthorityState;
  customPages: CustomWorkspacePage[];
  updatedAt: string;
}

export interface MasterControlVersionEntry {
  id: string;
  versionNumber: number;
  summary: string;
  sourceCommand: string;
  author: 'user_nl' | 'user_ui' | 'restore' | 'system';
  stateSnapshot: MasterControlState;
  createdAt: string;
}

export interface MasterControlProposal {
  id: string;
  title: string;
  summary: string;
  riskTier: 'LOW' | 'MEDIUM' | 'HIGH';
  changes: Array<{
    area: string;
    field: string;
    before: string;
    after: string;
  }>;
  proposedPatch: Partial<MasterControlState>;
  sourceCommand: string;
  createdAt: string;
}

export interface MasterControlCommandResponse {
  matched: boolean;
  applied: boolean;
  requiresApproval: boolean;
  riskTier: 'LOW' | 'MEDIUM' | 'HIGH';
  actionType:
    | 'theme_visual'
    | 'avatar_customization'
    | 'dashboard_layout'
    | 'widget_change'
    | 'custom_page'
    | 'create_agent'
    | 'personalization'
    | 'voice_control'
    | 'intelligence_control'
    | 'authority_override'
    | 'restore_version'
    | 'full_redesign'
    | 'none';
  summary: string;
  state: MasterControlState;
  versions: MasterControlVersionEntry[];
  customAgents: CustomAgentRecord[];
  createdAgent?: CustomAgentRecord | null;
  createdPage?: CustomWorkspacePage | null;
  pendingProposal?: MasterControlProposal | null;
  navigateTo?: NavigationTab | null;
  userConfigPatch?: Partial<UserConfig>;
}

// ============================================================================
// ULTIMATE EVOLUTION & IMMERSIVE INTELLIGENCE EXPANSION TYPES
// ============================================================================

export interface ReasoningPlanStep {
  id: string;
  order: number;
  title: string;
  agentSlug: string;
  toolHint: string;
  rationale: string;
  estimatedMinutes: number;
  dependencies: string[];
  verificationCriteria: string;
  status: 'pending' | 'running' | 'completed' | 'blocked';
}

export interface DeepReasoningPlan {
  id: string;
  objective: string;
  executiveStrategy: string;
  thinkingSummary: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  confidenceScore: number;
  steps: ReasoningPlanStep[];
  assumptions: string[];
  modelUsed: string;
  createdAt: string;
}

export interface PredictiveSignal {
  id: string;
  category: 'deadline' | 'bottleneck' | 'opportunity' | 'routine' | 'follow_up';
  title: string;
  rationale: string;
  recommendedAction: string;
  suggestedTab?: NavigationTab;
  urgency: 'low' | 'medium' | 'high';
  confidence: number;
  evidenceSources: string[];
}

export interface AgentCollabTurn {
  id: string;
  round: number;
  agentSlug: string;
  agentName: string;
  role: string;
  message: string;
  handoffTo?: string;
  confidence: number;
  createdAt: string;
}

export interface AgentCollaborationSession {
  id: string;
  topic: string;
  participants: Array<{ slug: string; name: string; role: string }>;
  turns: AgentCollabTurn[];
  synthesizedDecision: string;
  actionItems: string[];
  modelUsed: string;
  createdAt: string;
}

export interface KnowledgeGraphNode {
  id: string;
  label: string;
  kind: 'person' | 'project' | 'concept' | 'document' | 'goal' | 'agent' | 'tool';
  summary: string;
  weight: number;
  sourceType: 'memory' | 'knowledge' | 'mission' | 'manual' | 'extracted';
  tags: string[];
  createdAt: string;
}

export interface KnowledgeGraphEdge {
  id: string;
  sourceId: string;
  targetId: string;
  relation: string;
  strength: number;
}

export interface ProjectContinuityCheckpoint {
  id: string;
  projectName: string;
  tab: NavigationTab;
  summary: string;
  nextStep: string;
  pendingItems: string[];
  contextData: Record<string, unknown>;
  updatedAt: string;
}

export type SpatialEnvironmentPreset =
  | 'titanium_bridge'
  | 'space_observatory'
  | 'royal_gold_sanctum'
  | 'daylight_lab';

export interface SpatialDataPoint {
  id: string;
  label: string;
  category: 'tasks' | 'agents' | 'memory' | 'missions' | 'diagnostics' | 'workflows';
  value: number;
  maxValue: number;
  status: 'nominal' | 'active' | 'attention';
  detail: string;
  targetTab: NavigationTab;
}

export interface ManagedWorkspaceFile {
  id: string;
  name: string;
  folder: string;
  mimeType: string;
  sizeBytes: number;
  source: 'workspace' | 'deliverable' | 'knowledge_vault' | 'google_drive';
  summary?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  downloadUrl?: string;
  contentPreview?: string;
}

export interface VisualWorkflowNode {
  id: string;
  type: 'trigger' | 'ai_reason' | 'tool_action' | 'condition' | 'approval' | 'notify';
  label: string;
  x: number;
  y: number;
  config: Record<string, string>;
}

export interface VisualWorkflowEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface VisualWorkflowRecord {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  nodes: VisualWorkflowNode[];
  edges: VisualWorkflowEdge[];
  lastRunAt?: string;
  lastRunStatus?: 'success' | 'awaiting_approval' | 'failed';
  lastRunLogs?: Array<{ nodeId: string; label: string; status: string; output: string; durationMs: number }>;
  createdAt: string;
  updatedAt: string;
}

export interface CommandHistoryEntry {
  id: string;
  command: string;
  source: 'dashboard' | 'chat' | 'voice' | 'master_control' | 'workflow' | 'replay';
  route: string;
  status: 'success' | 'pending_approval' | 'failed';
  summary: string;
  latencyMs: number;
  createdAt: string;
}

export interface Procedural3DPart {
  id: string;
  name: string;
  geometry: 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'octahedron' | 'capsule';
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  color: string;
  metalness: number;
  roughness: number;
  emissive?: string;
  emissiveIntensity?: number;
}

export interface Procedural3DBlueprint {
  id: string;
  title: string;
  description: string;
  style: string;
  parts: Procedural3DPart[];
  modelUsed: string;
  createdAt: string;
}

export interface VideoSceneBeat {
  sceneNumber: number;
  durationSec: number;
  title: string;
  visualDirection: string;
  narration: string;
  cameraMovement: string;
  accentHex: string;
  caption: string;
}

export interface VideoProductionProject {
  id: string;
  title: string;
  concept: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  totalDurationSec: number;
  scenes: VideoSceneBeat[];
  providerStatus: {
    canvasWebmRenderer: 'ready';
    veoVideoEngine: 'requires_paid_api_key';
    detail: string;
  };
  modelUsed: string;
  createdAt: string;
}

export interface GeneratedAppProject {
  id: string;
  title: string;
  prompt: string;
  stack: 'html_tailwind_js' | 'react_spa_bundle';
  htmlPreview: string;
  files: Array<{ path: string; language: string; content: string }>;
  features: string[];
  modelUsed: string;
  createdAt: string;
}

export interface SimulationPoint {
  period: string;
  baseline: number;
  optimistic: number;
  conservative: number;
}

export interface SimulationReport {
  id: string;
  title: string;
  domain: string;
  scenarioPrompt: string;
  variables: Array<{ name: string; value: number; unit: string }>;
  timeline: SimulationPoint[];
  summary: string;
  keyDrivers: string[];
  risks: string[];
  recommendation: string;
  modelUsed: string;
  createdAt: string;
}

export interface LearningFlashcard {
  id: string;
  front: string;
  back: string;
  mastered: boolean;
}

export interface LearningQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface LearningTrackRecord {
  id: string;
  topic: string;
  level: 'beginner' | 'intermediate' | 'advanced';
  goal: string;
  masteryPercent: number;
  modules: Array<{ id: string; title: string; summary: string; keyConcepts: string[]; completed: boolean }>;
  flashcards: LearningFlashcard[];
  quiz: LearningQuizQuestion[];
  modelUsed: string;
  createdAt: string;
  updatedAt: string;
}

export interface DiagnosticCheckItem {
  id: string;
  category: 'backend' | 'database' | 'ai_provider' | 'navigation' | 'frontend' | 'configuration' | 'features';
  name: string;
  status: 'healthy' | 'warning' | 'error' | 'awaiting_credentials';
  latencyMs?: number;
  detail: string;
  remediationHint?: string;
}

export interface DiagnosticRepairStep {
  priority: 'P0' | 'P1' | 'P2';
  target: string;
  issue: string;
  proposedFix: string;
  requiresApproval: boolean;
}

export interface DiagnosticReportRecord {
  id: string;
  overallStatus: 'healthy' | 'degraded' | 'critical';
  healthScore: number;
  checks: DiagnosticCheckItem[];
  frontendErrorsCount: number;
  repairPlan: DiagnosticRepairStep[];
  createdAt: string;
}

export interface AppChangeValidationReport {
  passed: boolean;
  syntaxValid: boolean;
  securityPassed: boolean;
  blockedPatterns: string[];
  warnings: string[];
  testSummary: string;
}

export interface AppChangeProposalRecord {
  id: string;
  title: string;
  changeType: 'component' | 'module' | 'navigation' | 'migration' | 'api_integration';
  targetPath: string;
  instruction: string;
  summary: string;
  diffPreview: string;
  generatedCode: string;
  sandboxValidation: AppChangeValidationReport;
  status: 'draft' | 'validated' | 'rejected' | 'approved_deployed' | 'rolled_back';
  backupSnapshot?: string;
  deployedTargetTab?: NavigationTab | null;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// UNIVERSAL VISUAL AI RESPONSE SYSTEM
// ============================================================================

export type VisualIntentKind =
  | 'image_art'
  | 'chart'
  | 'map'
  | 'research'
  | 'video'
  | 'table'
  | 'code'
  | 'document'
  | 'audio'
  | 'general';

export interface VisualExecutionStep {
  id: string;
  label: string;
  status: 'completed' | 'running' | 'skipped' | 'warning' | 'requires_approval';
  detail: string;
  durationMs?: number;
}

export interface VisualImageItem {
  id: string;
  title: string;
  caption?: string;
  kind: 'svg_artwork' | 'web_image' | 'uploaded_image';
  src?: string;
  svgMarkup?: string;
  sourceUrl?: string;
  downloadName?: string;
}

export interface VisualVideoItem {
  id: string;
  title: string;
  provider: 'youtube' | 'html5_video' | 'unavailable_veo';
  embedUrl?: string;
  videoUrl?: string;
  watchUrl?: string;
  thumbnailUrl?: string;
  author?: string;
  detail?: string;
}

export interface VisualChartBlock {
  title: string;
  subtitle?: string;
  chartType: 'area' | 'bar' | 'line' | 'pie';
  xKey: string;
  series: Array<{ key: string; label: string; color: string }>;
  data: Array<Record<string, string | number>>;
  kpis?: Array<{ label: string; value: string; delta?: string }>;
}

export interface VisualMapBlock {
  title: string;
  query: string;
  locations: Array<{
    name: string;
    displayName: string;
    lat: number;
    lon: number;
    boundingBox?: [number, number, number, number];
  }>;
  distanceKm?: number | null;
  embedUrl: string;
  externalMapUrl: string;
  attribution: string;
}

export interface VisualTableBlock {
  title: string;
  columns: string[];
  rows: Array<Record<string, string | number>>;
}

export interface VisualCodeBlock {
  title: string;
  language: string;
  code: string;
  runnableHtml?: string;
}

export interface VisualDocumentBlock {
  title: string;
  format: 'markdown' | 'report' | 'json';
  content: string;
  fileName: string;
}

export interface VisualResearchCard {
  id: string;
  title: string;
  summary: string;
  url: string;
  sourceName: string;
  platform: string;
  thumbnailUrl?: string | null;
  publishedAt?: string | null;
}

export interface VisualCapabilityNotice {
  capability: string;
  status: 'connected' | 'requires_paid_key' | 'requires_configuration';
  detail: string;
}

export interface VisualResponsePayload {
  id: string;
  prompt: string;
  intents: VisualIntentKind[];
  headline: string;
  summaryMarkdown: string;
  spokenSummary?: string;
  executionSteps: VisualExecutionStep[];
  images: VisualImageItem[];
  videos: VisualVideoItem[];
  chart?: VisualChartBlock | null;
  map?: VisualMapBlock | null;
  table?: VisualTableBlock | null;
  code?: VisualCodeBlock | null;
  document?: VisualDocumentBlock | null;
  researchCards: VisualResearchCard[];
  capabilityNotices: VisualCapabilityNotice[];
  modelUsed: string;
  latencyMs: number;
  createdAt: string;
}

// ============================================================================
// UNIVERSAL AI COMMAND MODE & INTELLIGENT WORKSPACE ROUTING
// ============================================================================

export type UniversalIntentType =
  | 'direct_answer'
  | 'workspace_action'
  | 'multi_agent_workflow'
  | 'confirmation_required'
  | 'master_control'
  | 'follow_up';

export interface UniversalCommandAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'pdf' | 'document' | 'spreadsheet' | 'audio' | 'video' | 'other';
  previewUrl?: string | null;
  file?: File;
}

export interface UniversalAgentStep {
  id: string;
  agentName: string;
  role: string;
  status: 'pending' | 'running' | 'completed' | 'error';
  detail: string;
  startedAt?: string;
  completedAt?: string;
  outputPreview?: string;
}

export interface CompiledWorkflowBlueprint {
  name: string;
  description: string;
  triggerType: WorkflowTriggerType;
  triggerConfig: Record<string, unknown>;
  conditionType: WorkflowConditionType;
  conditionConfig: Record<string, unknown>;
  actionType: WorkflowActionType;
  actionConfig: Record<string, unknown>;
  requiresApproval: boolean;
  externalPermissionGranted?: boolean;
  compilerSource?: 'gemini' | 'deterministic_fallback';
  modelUsed?: string | null;
}

export interface UniversalRoutePlan {
  intentType: UniversalIntentType;
  resolvedPrompt: string;
  targetWorkspace: NavigationTab | null;
  workspaceSubMode?: string | null;
  workspaceTitle?: string | null;
  assistantAnnouncement: string;
  directAnswer?: string | null;
  avatarMood?: AIExpressionMood;
  autoExecute: boolean;
  needsConfirmation?: boolean;
  confirmationPrompt?: string | null;
  confirmationAction?: {
    type:
      | 'monitor_topic'
      | 'schedule_job'
      | 'create_reminder'
      | 'create_monitor'
      | 'create_workflow'
      | 'pause_all_automations'
      | 'resume_all_automations'
      | 'generate_briefing'
      | 'workspace_mutation';
    topic: string;
    cadence?: string;
    targetWorkspace?: NavigationTab;
    naturalLanguage?: string;
    scheduleType?: ScheduleType;
    scheduleConfig?: ScheduleConfig;
    scheduleLabel?: string;
    nextTriggerAt?: string | null;
    url?: string;
    pollingIntervalMinutes?: number;
    briefingType?: 'morning' | 'evening' | 'weekly';
    workflowSpec?: CompiledWorkflowBlueprint;
  } | null;
  agents: Array<{ name: string; role: string; task: string }>;
  followUpSuggestions: string[];
  extractedParams?: Record<string, unknown>;
}

export interface UniversalCommandTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  workspaceOpened?: NavigationTab | null;
  attachments?: Array<{ name: string; kind: string }>;
}

export interface UniversalTaskContext {
  activeTopic: string | null;
  activeWorkspace: NavigationTab | null;
  activeSubMode?: string | null;
  lastSummary: string | null;
  lastArtifactTitle?: string | null;
  lastArtifactKind?: 'research' | 'presentation' | 'video' | 'image' | 'code' | 'document' | 'business' | 'plan' | 'text' | null;
  turns: UniversalCommandTurn[];
}

export interface VisualDiagramNode {
  id: string;
  label: string;
  category?: string;
  detail: string;
  x: number;
  y: number;
  accent?: string;
}

export interface VisualDiagramEdge {
  from: string;
  to: string;
  label?: string;
}

export interface VisualDiagramStep {
  stepNumber: number;
  title: string;
  description: string;
  highlightNodeIds?: string[];
  metricLabel?: string;
}

export interface VisualDiagramComparisonRow {
  criterion: string;
  values: string[];
}

export interface VisualDiagramPayload {
  id: string;
  kind: 'mechanism' | 'flowchart' | 'mindmap' | 'comparison';
  title: string;
  subtitle: string;
  summary: string;
  svgMarkup?: string;
  nodes: VisualDiagramNode[];
  edges: VisualDiagramEdge[];
  steps: VisualDiagramStep[];
  comparisonHeaders?: string[];
  comparisonRows?: VisualDiagramComparisonRow[];
  comparisonVerdict?: string;
  modelUsed: string;
  createdAt: string;
}

export interface UniversalWorkspaceLaunch {
  id: string;
  workspace: NavigationTab;
  subMode?: string | null;
  prompt: string;
  autoExecute: boolean;
  attachments?: UniversalCommandAttachment[];
  preloadedDeck?: PresentationDeck | null;
  preloadedResearch?: AdvancedResearchReport | null;
  preloadedMarkdown?: string | null;
  extractedParams?: Record<string, unknown>;
  createdAt: string;
}

export type MediaHubMode = 'images' | 'videos' | 'audio' | 'web';

export interface MediaImageItem {
  id: string;
  title: string;
  description?: string;
  thumbnailUrl: string;
  fullUrl: string;
  sourcePageUrl: string;
  sourceName: string;
  attribution: string;
  license?: string;
  width?: number;
  height?: number;
  downloadAllowed?: boolean;
}

export interface MediaVideoItem {
  id: string;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  streamUrl: string;
  mimeType: string;
  sourcePageUrl: string;
  sourceName: string;
  attribution: string;
  durationSec?: number | null;
}

export interface MediaAudioItem {
  id: string;
  title: string;
  artist?: string;
  description?: string;
  streamUrl: string;
  mimeType: string;
  artworkUrl?: string;
  sourcePageUrl: string;
  sourceName: string;
  attribution: string;
  durationSec?: number | null;
}

export interface LiveWebSearchCitation {
  title: string;
  url: string;
  domain: string;
}

export interface LiveWebSearchResponse {
  query: string;
  summary: string;
  citations: LiveWebSearchCitation[];
  searchQueries: string[];
  modelUsed: string;
  fetchedAt: string;
}

export type VoicePipelineState =
  | 'IDLE'
  | 'LISTENING'
  | 'SPEECH_DETECTED'
  | 'TRANSCRIBING'
  | 'PROCESSING'
  | 'SPEAKING'
  | 'ERROR';

export interface VoiceMacroRecord {
  id: string;
  name: string;
  triggerPhrase: string;
  description: string;
  steps: string[];
  runCount: number;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ParallelDecisionOption {
  label: string;
  summary: string;
  pros: string[];
  cons: string[];
  riskScore: number;
  impactScore: number;
  confidence: number;
}

export interface ParallelDecisionReport {
  id: string;
  question: string;
  options: ParallelDecisionOption[];
  consensusRecommendation: string;
  verificationNotes: string;
  modelUsed: string;
  createdAt: string;
}

export interface RealityCheckResult {
  prompt: string;
  verified: boolean;
  confidence: 'high' | 'medium' | 'low';
  primaryAnswer: string;
  verifierAudit: string;
  corrections: string[];
  modelsUsed: string[];
  checkedAt: string;
}

export interface ExpertiseSynthesis {
  id: string;
  domain: string;
  masteryLevel: string;
  evidenceCount: number;
  strengths: string[];
  blindSpots: string[];
  recommendedNextMoves: string[];
  briefSummary: string;
  modelUsed: string;
  generatedAt: string;
}

export interface OpportunityRadarItem {
  id: string;
  title: string;
  category: 'opportunity' | 'risk' | 'trend' | 'action';
  summary: string;
  relevanceReason: string;
  suggestedAction: string;
  urgency: 'low' | 'medium' | 'high';
  untrustedExternalSource: boolean;
}

export interface OpportunityRadarReport {
  id: string;
  focusTopic: string;
  items: OpportunityRadarItem[];
  executiveSummary: string;
  modelUsed: string;
  generatedAt: string;
}

export interface ConversationActionItem {
  id: string;
  kind: 'task' | 'reminder' | 'checkpoint' | 'macro_suggestion';
  title: string;
  detail: string;
  priority: 'low' | 'medium' | 'high';
  requiresOwnerApproval: boolean;
}

export interface ConversationActionResult {
  id: string;
  sourceExcerpt: string;
  summary: string;
  actions: ConversationActionItem[];
  modelUsed: string;
  extractedAt: string;
}

export interface CommandRiskAssessment {
  command: string;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  riskScore: number;
  category: string;
  reason: string;
  requiresOwnerAuth: boolean;
  requiresConfirmation: boolean;
  blockedByLock: boolean;
}

export interface PermissionRadarEntry {
  key: string;
  label: string;
  enabled: boolean;
  sensitivity: 'standard' | 'elevated' | 'critical';
  description: string;
}

export interface PermissionRadarSummary {
  totalCapabilities: number;
  enabledCount: number;
  restrictedCount: number;
  criticalUnlockedCount: number;
  isLocked: boolean;
  ownerVerified: boolean;
  entries: PermissionRadarEntry[];
}

// ============================================================================
// PERSONAL AGENT — YOUTUBE STUDIO, YPP ELIGIBILITY, GOOGLE CONTACTS & TASKS
// ============================================================================

export interface YouTubeChannelOverview {
  hasChannel: boolean;
  channelId: string | null;
  title: string;
  customUrl: string | null;
  description: string;
  publishedAt: string | null;
  country: string | null;
  thumbnailUrl: string | null;
  uploadsPlaylistId: string | null;
  statistics: {
    subscriberCount: number | null;
    hiddenSubscriberCount: boolean;
    viewCount: number;
    videoCount: number;
  };
  status: {
    privacyStatus: string | null;
    isLinked: boolean | null;
    longUploadsStatus: string | null;
    madeForKids: boolean | null;
  };
  notice?: string;
}

export interface YouTubeStudioVideo {
  videoId: string;
  title: string;
  description: string;
  publishedAt: string;
  thumbnailUrl: string | null;
  privacyStatus: 'public' | 'unlisted' | 'private' | string;
  tags: string[];
  categoryId: string | null;
  duration: string | null;
  durationSeconds: number;
  isShort: boolean;
  madeForKids: boolean;
  statistics: {
    viewCount: number;
    likeCount: number;
    commentCount: number;
  };
}

export interface YouTubePlaylistItem {
  playlistId: string;
  title: string;
  description: string;
  privacyStatus: string;
  itemCount: number;
  publishedAt: string | null;
  thumbnailUrl: string | null;
}

export interface YouTubeAnalyticsDailyPoint {
  date: string;
  views: number;
  estimatedMinutesWatched: number;
  subscribersGained: number;
  subscribersLost: number;
  likes: number;
  comments: number;
}

export interface YouTubeAnalyticsReport {
  channelId: string | null;
  periodDays: number;
  startDate: string;
  endDate: string;
  available: boolean;
  unavailableReason?: string | null;
  summary: {
    views: number;
    estimatedMinutesWatched: number;
    watchTimeHours: number;
    averageViewDurationSeconds: number;
    subscribersGained: number;
    subscribersLost: number;
    netSubscribers: number;
    likes: number;
    comments: number;
    shares: number;
  };
  previousSummary?: {
    views: number;
    watchTimeHours: number;
    netSubscribers: number;
  } | null;
  dailySeries: YouTubeAnalyticsDailyPoint[];
  watchHours365Days: number | null;
  shortsViews90Days: number | null;
  monetary: {
    available: boolean;
    estimatedRevenue: number | null;
    estimatedAdRevenue: number | null;
    cpm: number | null;
    currency: string;
    reason?: string;
  };
}

export interface YppTierProgress {
  tierName: string;
  label: string;
  eligibleThresholdMet: boolean;
  subscribersRequired: number;
  subscribersCurrent: number | null;
  subscribersPct: number | null;
  uploads90dRequired: number;
  uploads90dCurrent: number;
  watchHours365dRequired: number;
  watchHours365dCurrent: number | null;
  watchHoursPct: number | null;
  shortsViews90dRequired: number;
  shortsViews90dCurrent: number | null;
  shortsViewsPct: number | null;
  missingRequirements: string[];
}

export interface YppEligibilityStatus {
  evaluatedAt: string;
  hasChannel: boolean;
  tier1FanFunding: YppTierProgress;
  tier2AdRevenue: YppTierProgress;
  policyChecklist: Array<{
    id: string;
    label: string;
    status: 'verified' | 'review_required' | 'action_needed';
    detail: string;
  }>;
  disclaimer: string;
}

export interface YouTubeCreatorGuidance {
  generatedAt: string;
  executiveDiagnosis: string;
  contentIdeas: Array<{
    title: string;
    format: 'Long-form' | 'Shorts' | 'Series';
    hook: string;
    whyItFits: string;
  }>;
  metadataProposals: Array<{
    videoId: string;
    currentTitle: string;
    proposedTitle: string;
    proposedDescriptionExcerpt: string;
    proposedTags: string[];
    rationale: string;
  }>;
  monetizationRoadmap: string[];
  policyNotice: string;
}

export interface GoogleContactItem {
  resourceName: string;
  displayName: string;
  emails: Array<{ value: string; type?: string }>;
  phoneNumbers: Array<{ value: string; type?: string }>;
  organization: string | null;
  jobTitle: string | null;
  photoUrl: string | null;
}

export interface GoogleTaskListItem {
  id: string;
  title: string;
  updated: string | null;
}

export interface GoogleTaskItem {
  id: string;
  tasklistId: string;
  title: string;
  notes: string;
  status: 'needsAction' | 'completed';
  due: string | null;
  completed: string | null;
  updated: string | null;
}


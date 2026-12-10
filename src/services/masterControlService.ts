import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';
import {
  getDefaultMasterControlState,
  getThemePresetMeta,
  resolveNamedColorHex,
  THEME_PRESETS,
} from '../config/themes.ts';
import {
  isTransientDbConnectionError,
  requireUserUid,
  toDate,
  userCol,
} from '../lib/firestore.ts';
import { generateWithModelFallback } from './geminiResilience.ts';
import { pauseAllActiveWorkersForUser } from './orchestratorService.ts';
import { pauseAllUserAutomations, resumeAllUserAutomations } from './proactiveEngine.ts';
import type {
  AIExpressionMood,
  AIOrbState,
  AvatarAccessory,
  AvatarCharacterStyle,
  AvatarChassisFinish,
  AvatarConfig,
  AvatarFaceStyle,
  AvatarQualityPreset,
  CustomAgentRecord,
  CustomWorkspacePage,
  CustomWorkspaceTask,
  DashboardLayoutPreset,
  DashboardWidgetConfig,
  DashboardWidgetId,
  HolographicEnvironmentMode,
  MasterControlAuthorityState,
  MasterControlCommandResponse,
  MasterControlProposal,
  MasterControlState,
  MasterControlVersionEntry,
  NavigationTab,
  OrchestratorExecutionMode,
  SidebarStyleMode,
  ThemePresetId,
  UserConfig,
} from '../types/database.ts';

const MAX_VERSION_HISTORY = 35;
const CACHE_DIR = path.resolve(process.cwd(), '.sheikh_cache');

interface SessionMasterStore {
  state: MasterControlState;
  versions: MasterControlVersionEntry[];
  redoStack: MasterControlVersionEntry[];
  customAgents: CustomAgentRecord[];
  pendingProposals: Map<string, MasterControlProposal>;
}

const memoryStores = new Map<string, SessionMasterStore>();

function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || `custom_${Date.now().toString(36)}`;
}

function cloneState(state: MasterControlState): MasterControlState {
  return JSON.parse(JSON.stringify(state)) as MasterControlState;
}

function mergeMasterState(
  base: MasterControlState,
  patch: Partial<MasterControlState>
): MasterControlState {
  const next = cloneState(base);
  if (patch.personalization) {
    next.personalization = { ...next.personalization, ...patch.personalization };
  }
  if (patch.visual) {
    next.visual = {
      ...next.visual,
      ...patch.visual,
      widgets: Array.isArray(patch.visual.widgets) ? patch.visual.widgets : next.visual.widgets,
      disabledModules: Array.isArray(patch.visual.disabledModules)
        ? patch.visual.disabledModules
        : next.visual.disabledModules,
    };
  }
  if (patch.avatar) {
    next.avatar = { ...next.avatar, ...patch.avatar };
  }
  if (patch.voice) {
    next.voice = { ...next.voice, ...patch.voice };
  }
  if (patch.intelligence) {
    next.intelligence = { ...next.intelligence, ...patch.intelligence };
  }
  if (patch.authority) {
    next.authority = { ...next.authority, ...patch.authority };
  }
  if (Array.isArray(patch.customPages)) {
    next.customPages = patch.customPages;
  }
  next.version = (base.version || 1) + 1;
  next.updatedAt = new Date().toISOString();
  return next;
}

function getCacheFilePath(sessionKey: string): string {
  const digest = crypto.createHash('sha256').update(sessionKey || 'local').digest('hex').slice(0, 24);
  return path.join(CACHE_DIR, `master_${digest}.json`);
}

function loadGuestStoreFromDisk(sessionKey: string): SessionMasterStore | null {
  try {
    const filePath = getCacheFilePath(sessionKey);
    if (!fs.existsSync(filePath)) return null;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!raw?.state) return null;
    const defaults = getDefaultMasterControlState();
    const hydratedState: MasterControlState = {
      ...defaults,
      ...raw.state,
      personalization: { ...defaults.personalization, ...(raw.state.personalization || {}) },
      visual: { ...defaults.visual, ...(raw.state.visual || {}) },
      avatar: { ...defaults.avatar, ...(raw.state.avatar || {}) },
      voice: { ...defaults.voice, ...(raw.state.voice || {}) },
      intelligence: { ...defaults.intelligence, ...(raw.state.intelligence || {}) },
      authority: { ...defaults.authority, ...(raw.state.authority || {}) },
      customPages: Array.isArray(raw.state.customPages) ? raw.state.customPages : [],
    };
    const pendingMap = new Map<string, MasterControlProposal>();
    if (Array.isArray(raw.pendingProposals)) {
      for (const p of raw.pendingProposals) {
        if (p?.id) pendingMap.set(String(p.id), p as MasterControlProposal);
      }
    }
    return {
      state: hydratedState,
      versions: Array.isArray(raw.versions) ? raw.versions : [],
      redoStack: Array.isArray(raw.redoStack) ? raw.redoStack : [],
      customAgents: Array.isArray(raw.customAgents) ? raw.customAgents : [],
      pendingProposals: pendingMap,
    };
  } catch {
    return null;
  }
}

function saveGuestStoreToDisk(sessionKey: string, store: SessionMasterStore) {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const filePath = getCacheFilePath(sessionKey);
    fs.writeFileSync(
      filePath,
      JSON.stringify(
        {
          state: store.state,
          versions: store.versions.slice(0, MAX_VERSION_HISTORY),
          redoStack: store.redoStack.slice(0, 15),
          customAgents: store.customAgents,
          pendingProposals: Array.from(store.pendingProposals.values()).slice(-5),
        },
        null,
        2
      ),
      'utf8'
    );
  } catch {
    // Non-fatal in ephemeral containers
  }
}

async function getOrInitStore(
  userId?: number | null,
  sessionKey = 'local'
): Promise<{ store: SessionMasterStore; uid: string | null }> {
  if (!userId || userId <= 0) {
    let store = memoryStores.get(sessionKey);
    if (!store) {
      store = loadGuestStoreFromDisk(sessionKey) || undefined;
    }
    if (!store) {
      const initialState = getDefaultMasterControlState();
      const v1: MasterControlVersionEntry = {
        id: 'v_1',
        versionNumber: 1,
        summary: 'Initial SHEIKH AI Titanium Configuration',
        sourceCommand: 'system_init',
        author: 'system',
        stateSnapshot: cloneState(initialState),
        createdAt: initialState.updatedAt,
      };
      store = {
        state: initialState,
        versions: [v1],
        redoStack: [],
        customAgents: [],
        pendingProposals: new Map(),
      };
      saveGuestStoreToDisk(sessionKey, store);
    }
    memoryStores.set(sessionKey, store);
    return { store, uid: null };
  }

  let uid: string | null = null;
  try {
    uid = await requireUserUid(userId);
    const cfgRef = userCol(uid, 'masterControlConfig').doc('primary');
    const [cfgSnap, versionsSnap, agentsSnap] = await Promise.all([
      cfgRef.get(),
      userCol(uid, 'masterControlVersions').orderBy('versionNumber', 'desc').limit(MAX_VERSION_HISTORY).get(),
      userCol(uid, 'customAgents').orderBy('createdAt', 'desc').get(),
    ]);

    const defaults = getDefaultMasterControlState();
    let state: MasterControlState;
    if (cfgSnap.exists) {
      const parsed = JSON.parse(String(cfgSnap.data()?.stateJson || '{}'));
      state = {
        ...defaults,
        ...parsed,
        personalization: { ...defaults.personalization, ...(parsed.personalization || {}) },
        visual: { ...defaults.visual, ...(parsed.visual || {}) },
        avatar: { ...defaults.avatar, ...(parsed.avatar || {}) },
        voice: { ...defaults.voice, ...(parsed.voice || {}) },
        intelligence: { ...defaults.intelligence, ...(parsed.intelligence || {}) },
        authority: { ...defaults.authority, ...(parsed.authority || {}) },
        customPages: Array.isArray(parsed.customPages) ? parsed.customPages : [],
      };
    } else {
      state = defaults;
      const now = new Date();
      await cfgRef.set({
        id: 'primary',
        uid,
        version: 1,
        stateJson: JSON.stringify(state),
        createdAt: now,
        updatedAt: now,
      });
    }

    let versions: MasterControlVersionEntry[] = versionsSnap.docs.map((d) => {
      const data = d.data() || {};
      return {
        id: String(data.id || d.id),
        versionNumber: Number(data.versionNumber || 1),
        summary: String(data.summary || 'Snapshot'),
        sourceCommand: String(data.sourceCommand || ''),
        author: (data.author || 'system') as MasterControlVersionEntry['author'],
        stateSnapshot: JSON.parse(String(data.stateJson || '{}')) as MasterControlState,
        createdAt: data.createdAt ? toDate(data.createdAt).toISOString() : new Date().toISOString(),
      };
    });

    if (versions.length === 0) {
      const v1: MasterControlVersionEntry = {
        id: 'v_1',
        versionNumber: state.version || 1,
        summary: 'Initial SHEIKH AI Titanium Configuration',
        sourceCommand: 'system_init',
        author: 'system',
        stateSnapshot: cloneState(state),
        createdAt: new Date().toISOString(),
      };
      await userCol(uid, 'masterControlVersions').doc('v_1').set({
        id: 'v_1',
        uid,
        versionNumber: v1.versionNumber,
        summary: v1.summary,
        sourceCommand: v1.sourceCommand,
        author: v1.author,
        stateJson: JSON.stringify(v1.stateSnapshot),
        createdAt: new Date(),
      });
      versions = [v1];
    }

    const customAgents: CustomAgentRecord[] = agentsSnap.docs.map((d) => {
      const data = d.data() || {};
      return {
        slug: String(data.slug || d.id),
        name: String(data.name || 'Custom Agent'),
        codeName: String(data.codeName || 'CUSTOM-01'),
        role: String(data.role || 'Specialist AI Agent'),
        description: String(data.description || ''),
        systemInstructions: String(data.systemInstructions || ''),
        allowedTools: Array.isArray(data.allowedTools) ? data.allowedTools.map(String) : ['web_search', 'universal_search'],
        permissionMode: (data.permissionMode || 'approval') as OrchestratorExecutionMode,
        enabled: data.enabled !== false,
        createdAt: data.createdAt ? toDate(data.createdAt).toISOString() : new Date().toISOString(),
        updatedAt: data.updatedAt ? toDate(data.updatedAt).toISOString() : new Date().toISOString(),
      };
    });

    const cachedMem = memoryStores.get(uid);
    const store: SessionMasterStore = {
      state,
      versions,
      redoStack: cachedMem?.redoStack || [],
      customAgents,
      pendingProposals: cachedMem?.pendingProposals || new Map(),
    };
    memoryStores.set(uid, store);
    return { store, uid };
  } catch (err: any) {
    if (!isTransientDbConnectionError(err)) throw err;
    return getOrInitStore(null, sessionKey);
  }
}

async function persistStoreChange(
  uid: string | null,
  sessionKey: string,
  store: SessionMasterStore,
  versionSummary: string,
  sourceCommand: string,
  author: MasterControlVersionEntry['author']
): Promise<MasterControlVersionEntry> {
  const versionId = `v_${store.state.version}_${Date.now().toString(36)}`;
  const entry: MasterControlVersionEntry = {
    id: versionId,
    versionNumber: store.state.version,
    summary: versionSummary.slice(0, 480),
    sourceCommand: sourceCommand.slice(0, 950),
    author,
    stateSnapshot: cloneState(store.state),
    createdAt: new Date().toISOString(),
  };

  store.versions = [entry, ...store.versions].slice(0, MAX_VERSION_HISTORY);
  store.redoStack = [];

  if (uid) {
    try {
      const now = new Date();
      await Promise.all([
        userCol(uid, 'masterControlConfig').doc('primary').set(
          {
            id: 'primary',
            uid,
            version: store.state.version,
            stateJson: JSON.stringify(store.state),
            updatedAt: now,
          },
          { merge: true }
        ),
        userCol(uid, 'masterControlVersions').doc(versionId).set({
          id: versionId,
          uid,
          versionNumber: entry.versionNumber,
          summary: entry.summary,
          sourceCommand: entry.sourceCommand,
          author: entry.author,
          stateJson: JSON.stringify(entry.stateSnapshot),
          createdAt: now,
        }),
      ]);
      memoryStores.set(uid, store);
    } catch (err: any) {
      if (!isTransientDbConnectionError(err)) throw err;
      saveGuestStoreToDisk(sessionKey, store);
    }
  } else {
    memoryStores.set(sessionKey, store);
    saveGuestStoreToDisk(sessionKey, store);
  }

  return entry;
}

export function buildUserConfigPatchFromMaster(state: MasterControlState): Partial<UserConfig> {
  return {
    title: state.personalization.userTitle,
    tone: state.personalization.tone,
    aiMood: state.personalization.mood,
    welcomeGreeting: state.personalization.welcomeGreeting,
    voiceEnabled: state.voice.voiceEnabled,
    liveVoiceName: state.voice.liveVoiceName,
    voiceSpeakingStyle: state.voice.speakingStyle,
    voiceRate: state.voice.speechRate,
    voicePitch: state.voice.speechPitch,
    voiceOutputVolume: state.voice.outputVolume,
    wakeWordEnabled: state.voice.wakeWordEnabled,
    wakeWordPhrase: state.voice.wakeWordPhrase,
    autoSpeakResponse: state.voice.autoSpeakResponse,
    voiceLanguage: state.personalization.preferredLanguage,
    selectedModel: state.intelligence.defaultModel,
    thinkingLevel: state.intelligence.thinkingDepth,
    appearance: {
      themePreset: state.visual.themePreset,
      mode: state.visual.mode,
      accentColor: state.visual.accentColor,
      brightness: 100,
      visualIntensity: state.visual.buttonGlow === 'high' ? 92 : state.visual.buttonGlow === 'subtle' ? 45 : 72,
      animatedBackground: !state.visual.reducedMotion,
      glassmorphism: state.visual.panelStyle !== 'obsidian_solid',
      reducedMotion: state.visual.reducedMotion,
      wallpaperId: 'orbital_mesh',
    },
    masterControl: state,
  };
}

export async function getMasterControlBundle(userId?: number | null, sessionKey = 'local') {
  const { store } = await getOrInitStore(userId, sessionKey);
  return {
    state: store.state,
    versions: store.versions,
    canUndo: store.versions.length > 1,
    canRedo: store.redoStack.length > 0,
    customAgents: store.customAgents,
    userConfigPatch: buildUserConfigPatchFromMaster(store.state),
  };
}

export async function applyMasterControlPatch(
  userId: number | null | undefined,
  sessionKey: string,
  patch: Partial<MasterControlState>,
  options: {
    summary?: string;
    sourceCommand?: string;
    author?: MasterControlVersionEntry['author'];
  } = {}
) {
  const { store, uid } = await getOrInitStore(userId, sessionKey);
  store.state = mergeMasterState(store.state, patch);
  const summary = options.summary || 'Updated Master Control configuration';
  await persistStoreChange(
    uid,
    sessionKey,
    store,
    summary,
    options.sourceCommand || 'manual_ui_update',
    options.author || 'user_ui'
  );
  return {
    state: store.state,
    versions: store.versions,
    canUndo: store.versions.length > 1,
    canRedo: store.redoStack.length > 0,
    customAgents: store.customAgents,
    userConfigPatch: buildUserConfigPatchFromMaster(store.state),
  };
}

export async function undoMasterControlChange(userId?: number | null, sessionKey = 'local') {
  const { store, uid } = await getOrInitStore(userId, sessionKey);
  if (store.versions.length < 2) {
    return {
      restored: false,
      summary: 'Already at the earliest recorded configuration version.',
      state: store.state,
      versions: store.versions,
      canUndo: false,
      canRedo: store.redoStack.length > 0,
      customAgents: store.customAgents,
      userConfigPatch: buildUserConfigPatchFromMaster(store.state),
    };
  }

  const currentTop = store.versions[0];
  const previous = store.versions[1];
  store.redoStack = [currentTop, ...store.redoStack].slice(0, 15);
  const nextVersions = store.versions.slice(1);
  store.versions = nextVersions;
  store.state = {
    ...cloneState(previous.stateSnapshot),
    updatedAt: new Date().toISOString(),
  };

  if (uid) {
    try {
      await userCol(uid, 'masterControlConfig').doc('primary').set(
        {
          id: 'primary',
          uid,
          version: store.state.version,
          stateJson: JSON.stringify(store.state),
          updatedAt: new Date(),
        },
        { merge: true }
      );
      memoryStores.set(uid, store);
    } catch (err: any) {
      if (!isTransientDbConnectionError(err)) throw err;
    }
  } else {
    memoryStores.set(sessionKey, store);
    saveGuestStoreToDisk(sessionKey, store);
  }

  return {
    restored: true,
    summary: `Restored previous dashboard configuration (v${previous.versionNumber}: ${previous.summary}).`,
    state: store.state,
    versions: store.versions,
    canUndo: store.versions.length > 1,
    canRedo: store.redoStack.length > 0,
    customAgents: store.customAgents,
    userConfigPatch: buildUserConfigPatchFromMaster(store.state),
  };
}

export async function redoMasterControlChange(userId?: number | null, sessionKey = 'local') {
  const { store, uid } = await getOrInitStore(userId, sessionKey);
  if (store.redoStack.length === 0) {
    return {
      restored: false,
      summary: 'No undone configuration changes available to redo.',
      state: store.state,
      versions: store.versions,
      canUndo: store.versions.length > 1,
      canRedo: false,
      customAgents: store.customAgents,
      userConfigPatch: buildUserConfigPatchFromMaster(store.state),
    };
  }

  const [nextSnapshot, ...restRedo] = store.redoStack;
  store.redoStack = restRedo;
  store.versions = [nextSnapshot, ...store.versions].slice(0, MAX_VERSION_HISTORY);
  store.state = {
    ...cloneState(nextSnapshot.stateSnapshot),
    updatedAt: new Date().toISOString(),
  };

  if (uid) {
    try {
      await userCol(uid, 'masterControlConfig').doc('primary').set(
        {
          id: 'primary',
          uid,
          version: store.state.version,
          stateJson: JSON.stringify(store.state),
          updatedAt: new Date(),
        },
        { merge: true }
      );
      memoryStores.set(uid, store);
    } catch (err: any) {
      if (!isTransientDbConnectionError(err)) throw err;
    }
  } else {
    memoryStores.set(sessionKey, store);
    saveGuestStoreToDisk(sessionKey, store);
  }

  return {
    restored: true,
    summary: `Re-applied v${nextSnapshot.versionNumber}: ${nextSnapshot.summary}.`,
    state: store.state,
    versions: store.versions,
    canUndo: store.versions.length > 1,
    canRedo: store.redoStack.length > 0,
    customAgents: store.customAgents,
    userConfigPatch: buildUserConfigPatchFromMaster(store.state),
  };
}

export async function restoreMasterControlVersion(
  userId: number | null | undefined,
  sessionKey: string,
  versionId: string
) {
  const { store, uid } = await getOrInitStore(userId, sessionKey);
  const target =
    store.versions.find((v) => v.id === versionId) ||
    store.versions.find((v) => `v${v.versionNumber}` === versionId || String(v.versionNumber) === versionId);
  if (!target) {
    throw new Error(`Configuration version "${versionId}" was not found.`);
  }

  const restoredState = cloneState(target.stateSnapshot);
  restoredState.version = (store.state.version || 1) + 1;
  restoredState.updatedAt = new Date().toISOString();
  store.state = restoredState;
  await persistStoreChange(
    uid,
    sessionKey,
    store,
    `Restored configuration snapshot v${target.versionNumber} (${target.summary})`,
    `restore:${target.id}`,
    'restore'
  );

  return {
    restored: true,
    summary: `Restored dashboard & system configuration from v${target.versionNumber} (${target.summary}).`,
    state: store.state,
    versions: store.versions,
    canUndo: store.versions.length > 1,
    canRedo: store.redoStack.length > 0,
    customAgents: store.customAgents,
    userConfigPatch: buildUserConfigPatchFromMaster(store.state),
  };
}

export async function createOrUpdateCustomAgent(
  userId: number | null | undefined,
  sessionKey: string,
  input: {
    name: string;
    role: string;
    description?: string;
    systemInstructions?: string;
    allowedTools?: string[];
    permissionMode?: OrchestratorExecutionMode;
  }
): Promise<{ agent: CustomAgentRecord; customAgents: CustomAgentRecord[] }> {
  const { store, uid } = await getOrInitStore(userId, sessionKey);
  const cleanName = input.name.trim().slice(0, 100) || 'Specialist Custom Agent';
  const slug = sanitizeSlug(cleanName);
  const now = new Date().toISOString();
  const codeName = `CUSTOM-${slug.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 8) || 'UNIT'}`;

  const agent: CustomAgentRecord = {
    slug,
    name: cleanName,
    codeName,
    role: input.role.trim().slice(0, 180) || 'User-Defined Specialist Agent',
    description:
      input.description?.trim().slice(0, 800) ||
      `Custom specialist agent created by user for ${input.role.trim()}.`,
    systemInstructions:
      input.systemInstructions?.trim().slice(0, 3500) ||
      `You are ${cleanName}, a user-configured specialist agent in SHEIKH AI focused on: ${input.role.trim()}. Operate accurately and respect approval policies.`,
    allowedTools:
      Array.isArray(input.allowedTools) && input.allowedTools.length > 0
        ? input.allowedTools.slice(0, 12)
        : ['web_search', 'universal_search', 'knowledge_vault_search', 'memory_vault_search'],
    permissionMode: input.permissionMode || 'approval',
    enabled: true,
    createdAt: now,
    updatedAt: now,
  };

  store.customAgents = [agent, ...store.customAgents.filter((a) => a.slug !== slug)];

  if (uid) {
    try {
      const nowDate = new Date();
      await userCol(uid, 'customAgents').doc(slug).set({
        id: slug,
        uid,
        slug: agent.slug,
        name: agent.name,
        codeName: agent.codeName,
        role: agent.role,
        description: agent.description,
        systemInstructions: agent.systemInstructions,
        allowedTools: agent.allowedTools,
        permissionMode: agent.permissionMode,
        enabled: agent.enabled,
        createdAt: nowDate,
        updatedAt: nowDate,
      });
      memoryStores.set(uid, store);
    } catch (err: any) {
      if (!isTransientDbConnectionError(err)) throw err;
      saveGuestStoreToDisk(sessionKey, store);
    }
  } else {
    memoryStores.set(sessionKey, store);
    saveGuestStoreToDisk(sessionKey, store);
  }

  return { agent, customAgents: store.customAgents };
}

export async function deleteCustomAgent(
  userId: number | null | undefined,
  sessionKey: string,
  slug: string
): Promise<{ deleted: boolean; customAgents: CustomAgentRecord[] }> {
  const { store, uid } = await getOrInitStore(userId, sessionKey);
  const beforeLen = store.customAgents.length;
  store.customAgents = store.customAgents.filter((a) => a.slug !== slug);

  if (uid) {
    try {
      await userCol(uid, 'customAgents').doc(slug).delete();
      memoryStores.set(uid, store);
    } catch (err: any) {
      if (!isTransientDbConnectionError(err)) throw err;
      saveGuestStoreToDisk(sessionKey, store);
    }
  } else {
    memoryStores.set(sessionKey, store);
    saveGuestStoreToDisk(sessionKey, store);
  }

  return { deleted: store.customAgents.length < beforeLen, customAgents: store.customAgents };
}

export async function executeAuthorityAction(
  userId: number | null | undefined,
  sessionKey: string,
  action:
    | 'disable_all_automations'
    | 'enable_automations'
    | 'pause_all_agents'
    | 'resume_all_agents'
    | 'global_pause'
    | 'global_resume'
    | 'revoke_external_connections'
    | 'require_approval_all'
    | 'restore_defaults',
  reason = 'User-initiated Master Control override'
) {
  const { store, uid } = await getOrInitStore(userId, sessionKey);
  const nextAuthority: MasterControlAuthorityState = { ...store.state.authority };
  let summary = '';
  let backendEffects = '';

  if (action === 'disable_all_automations') {
    nextAuthority.automationsDisabled = true;
    nextAuthority.lastKillSwitchAt = new Date().toISOString();
    nextAuthority.killSwitchReason = reason;
    if (userId && userId > 0) {
      const res = await pauseAllUserAutomations(userId, reason);
      backendEffects = `Paused ${res.pausedJobs} scheduled jobs, ${res.pausedWorkflows} workflows, and ${res.remindersPaused} reminders.`;
    } else {
      backendEffects = 'All scheduled automations and routines halted.';
    }
    summary = `All automations disabled. ${backendEffects}`;
  } else if (action === 'enable_automations') {
    nextAuthority.automationsDisabled = false;
    nextAuthority.globalPaused = false;
    if (userId && userId > 0) {
      await resumeAllUserAutomations(userId);
    }
    summary = 'Proactive automations re-enabled under user supervision.';
  } else if (action === 'pause_all_agents') {
    nextAuthority.agentsPaused = true;
    nextAuthority.lastKillSwitchAt = new Date().toISOString();
    nextAuthority.killSwitchReason = reason;
    if (userId && userId > 0) {
      const res = await pauseAllActiveWorkersForUser(userId);
      backendEffects = res.pausedTasks > 0 ? `Paused ${res.pausedTasks} active orchestrator tasks.` : 'All specialist agents placed on standby.';
    }
    summary = `All AI agents paused. ${backendEffects}`.trim();
  } else if (action === 'resume_all_agents') {
    nextAuthority.agentsPaused = false;
    summary = 'AI agents resumed and cleared for authorized task assignment.';
  } else if (action === 'global_pause') {
    nextAuthority.globalPaused = true;
    nextAuthority.automationsDisabled = true;
    nextAuthority.agentsPaused = true;
    nextAuthority.lastKillSwitchAt = new Date().toISOString();
    nextAuthority.killSwitchReason = reason;
    if (userId && userId > 0) {
      await Promise.allSettled([pauseAllUserAutomations(userId, reason), pauseAllActiveWorkersForUser(userId)]);
    }
    summary = 'GLOBAL PAUSE ACTIVATED: All autonomous agents, workflows, and background automations stopped.';
  } else if (action === 'global_resume') {
    nextAuthority.globalPaused = false;
    nextAuthority.automationsDisabled = false;
    nextAuthority.agentsPaused = false;
    if (userId && userId > 0) {
      await resumeAllUserAutomations(userId);
    }
    summary = 'Global Pause lifted. SHEIKH AI subsystems returned to active standby.';
  } else if (action === 'revoke_external_connections') {
    nextAuthority.externalConnectionsRevoked = true;
    nextAuthority.lastKillSwitchAt = new Date().toISOString();
    nextAuthority.killSwitchReason = reason;
    summary = 'External write integrations locked down until explicitly re-authorized.';
  } else if (action === 'require_approval_all') {
    nextAuthority.requireApprovalOverride = !nextAuthority.requireApprovalOverride;
    store.state = mergeMasterState(store.state, {
      authority: nextAuthority,
      intelligence: {
        ...store.state.intelligence,
        requireApprovalForAllWrites: nextAuthority.requireApprovalOverride,
      },
    });
    summary = nextAuthority.requireApprovalOverride
      ? 'Strict Approval Mode enabled: every write or tool mutation now requires explicit user approval.'
      : 'Strict Approval Override cleared; restored standard tiered permissions.';
    await persistStoreChange(uid, sessionKey, store, summary, `authority:${action}`, 'user_ui');
    return {
      summary,
      state: store.state,
      versions: store.versions,
      customAgents: store.customAgents,
      userConfigPatch: buildUserConfigPatchFromMaster(store.state),
    };
  } else if (action === 'restore_defaults') {
    const defaults = getDefaultMasterControlState();
    defaults.version = (store.state.version || 1) + 1;
    store.state = defaults;
    summary = 'Restored SHEIKH AI Master Control configuration to clean Titanium factory defaults.';
    await persistStoreChange(uid, sessionKey, store, summary, 'authority:restore_defaults', 'restore');
    return {
      summary,
      state: store.state,
      versions: store.versions,
      customAgents: store.customAgents,
      userConfigPatch: buildUserConfigPatchFromMaster(store.state),
    };
  }

  store.state = mergeMasterState(store.state, { authority: nextAuthority });
  await persistStoreChange(uid, sessionKey, store, summary, `authority:${action}`, 'user_ui');
  return {
    summary,
    state: store.state,
    versions: store.versions,
    customAgents: store.customAgents,
    userConfigPatch: buildUserConfigPatchFromMaster(store.state),
  };
}

export async function updateCustomWorkspacePage(
  userId: number | null | undefined,
  sessionKey: string,
  slug: string,
  updates: {
    notesMarkdown?: string;
    tasks?: CustomWorkspaceTask[];
    widgets?: DashboardWidgetId[];
    title?: string;
    description?: string;
  }
) {
  const { store, uid } = await getOrInitStore(userId, sessionKey);
  const idx = store.state.customPages.findIndex((p) => p.slug === slug);
  if (idx < 0) throw new Error(`Custom workspace "${slug}" not found.`);
  const existing = store.state.customPages[idx];
  const updatedPage: CustomWorkspacePage = {
    ...existing,
    ...(updates.title ? { title: updates.title.trim().slice(0, 80) } : {}),
    ...(updates.description !== undefined ? { description: updates.description.trim().slice(0, 400) } : {}),
    ...(updates.notesMarkdown !== undefined ? { notesMarkdown: updates.notesMarkdown.slice(0, 20000) } : {}),
    ...(Array.isArray(updates.tasks) ? { tasks: updates.tasks } : {}),
    ...(Array.isArray(updates.widgets) ? { widgets: updates.widgets } : {}),
    updatedAt: new Date().toISOString(),
  };
  const nextPages = [...store.state.customPages];
  nextPages[idx] = updatedPage;
  store.state = mergeMasterState(store.state, { customPages: nextPages });
  await persistStoreChange(
    uid,
    sessionKey,
    store,
    `Updated workspace "${updatedPage.title}"`,
    `workspace:${slug}`,
    'user_ui'
  );
  return {
    page: updatedPage,
    state: store.state,
    versions: store.versions,
    userConfigPatch: buildUserConfigPatchFromMaster(store.state),
  };
}

export async function deleteCustomWorkspacePage(
  userId: number | null | undefined,
  sessionKey: string,
  slug: string
) {
  const { store, uid } = await getOrInitStore(userId, sessionKey);
  const nextPages = store.state.customPages.filter((p) => p.slug !== slug);
  store.state = mergeMasterState(store.state, { customPages: nextPages });
  await persistStoreChange(uid, sessionKey, store, `Removed workspace "${slug}"`, `delete_workspace:${slug}`, 'user_ui');
  return {
    state: store.state,
    versions: store.versions,
    userConfigPatch: buildUserConfigPatchFromMaster(store.state),
  };
}

export async function approvePendingProposal(
  userId: number | null | undefined,
  sessionKey: string,
  proposalId: string
): Promise<MasterControlCommandResponse> {
  const { store, uid } = await getOrInitStore(userId, sessionKey);
  const proposal = store.pendingProposals.get(proposalId);
  if (!proposal) {
    throw new Error('This customization proposal has expired or was already applied.');
  }
  store.pendingProposals.delete(proposalId);
  store.state = mergeMasterState(store.state, proposal.proposedPatch);
  await persistStoreChange(uid, sessionKey, store, proposal.summary, proposal.sourceCommand, 'user_nl');

  return {
    matched: true,
    applied: true,
    requiresApproval: false,
    riskTier: proposal.riskTier,
    actionType: 'full_redesign',
    summary: `Approved and applied: ${proposal.summary}`,
    state: store.state,
    versions: store.versions,
    customAgents: store.customAgents,
    pendingProposal: null,
    userConfigPatch: buildUserConfigPatchFromMaster(store.state),
  };
}

const WIDGET_ALIASES: Array<{ id: DashboardWidgetId; title: string; patterns: RegExp[] }> = [
  { id: 'weather', title: 'Local Weather & Telemetry', patterns: [/\bweather\b/, /\bforecast\b/, /\btemperature\b/] },
  { id: 'finance', title: 'Finance Snapshot', patterns: [/\bfinance\b/, /\bbudget\b/, /\bspending\b/, /\bexpense\b/] },
  { id: 'tasks', title: 'Active Tasks', patterns: [/\btask\b/, /\btasks\b/, /\bto-?do\b/] },
  { id: 'calendar', title: 'Agenda & Reminders', patterns: [/\bcalendar\b/, /\bschedule\b/, /\breminder\b/, /\bagenda\b/] },
  { id: 'agents', title: 'Specialist Agents', patterns: [/\bagent\b/, /\bagents\b/, /\bcrew\b/] },
  { id: 'live_intel', title: 'Live Internet Intel', patterns: [/\blive intel\b/, /\bnews\b/, /\btrends\b/, /\bintel\b/] },
  { id: 'quick_actions', title: 'Quick Actions & Status', patterns: [/\bquick actions?\b/, /\bstatus\b/] },
  { id: 'habits', title: 'Habits & Life Goals', patterns: [/\bhabit\b/, /\bhabits\b/, /\bgoals?\b/, /\blife manager\b/] },
  { id: 'memory', title: 'Memory Core Highlights', patterns: [/\bmemory\b/, /\bmemories\b/] },
  { id: 'research', title: 'Research Queue', patterns: [/\bresearch\b/, /\bdossiers?\b/] },
];

function detectRequestedThemePreset(lower: string): ThemePresetId | undefined {
  for (const preset of THEME_PRESETS) {
    if (preset.keywords.some((k) => lower.includes(k))) {
      return preset.id;
    }
  }
  return undefined;
}

function buildDiffChanges(before: MasterControlState, patch: Partial<MasterControlState>) {
  const changes: Array<{ area: string; field: string; before: string; after: string }> = [];
  if (patch.visual) {
    if (patch.visual.themePreset && patch.visual.themePreset !== before.visual.themePreset) {
      changes.push({
        area: 'Theme',
        field: 'Theme Preset',
        before: before.visual.themePreset,
        after: patch.visual.themePreset,
      });
    }
    if (patch.visual.layoutPreset && patch.visual.layoutPreset !== before.visual.layoutPreset) {
      changes.push({
        area: 'Layout',
        field: 'Dashboard Layout',
        before: before.visual.layoutPreset,
        after: patch.visual.layoutPreset,
      });
    }
    if (patch.visual.holographicEnvironment && patch.visual.holographicEnvironment !== before.visual.holographicEnvironment) {
      changes.push({
        area: 'Environment',
        field: 'Holographic HUD',
        before: before.visual.holographicEnvironment,
        after: patch.visual.holographicEnvironment,
      });
    }
    if (patch.visual.sidebarStyle && patch.visual.sidebarStyle !== before.visual.sidebarStyle) {
      changes.push({
        area: 'Navigation',
        field: 'Sidebar Style',
        before: before.visual.sidebarStyle,
        after: patch.visual.sidebarStyle,
      });
    }
    if (patch.visual.buttonGlow && patch.visual.buttonGlow !== before.visual.buttonGlow) {
      changes.push({
        area: 'Controls',
        field: 'Button Glow',
        before: before.visual.buttonGlow,
        after: patch.visual.buttonGlow,
      });
    }
  }
  if (patch.avatar) {
    if (patch.avatar.characterStyle && patch.avatar.characterStyle !== before.avatar.characterStyle) {
      changes.push({
        area: '3D Avatar',
        field: 'Character Model',
        before: before.avatar.characterStyle,
        after: patch.avatar.characterStyle,
      });
    }
    if (patch.avatar.eyeColor && patch.avatar.eyeColor !== before.avatar.eyeColor) {
      changes.push({
        area: '3D Avatar',
        field: 'Eye & Hologram Color',
        before: before.avatar.eyeColor,
        after: patch.avatar.eyeColor,
      });
    }
  }
  return changes;
}

/**
 * Interprets and executes natural-language Master Control instructions.
 * Covers all self-customization, appearance, 3D avatar, widget, workspace,
 * custom agent, personality, authority kill-switch, restore/undo, and full
 * dashboard redesign (Preview + Approval) workflows.
 */
export async function processMasterControlCommand(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  sessionKey: string,
  rawCommand: string
): Promise<MasterControlCommandResponse> {
  const command = rawCommand.trim();
  const lower = command.toLowerCase();
  const { store, uid } = await getOrInitStore(userId, sessionKey);
  const current = store.state;

  // Quick guard: check if this is even a Master Control / customization / authority intent
  const isUndoOrRestore =
    /\b(restore|revert|rollback|undo)\b.*\b(previous|last|earlier|dashboard|config|design|version|appearance|setting)\b/i.test(lower) ||
    /^(undo|restore previous)$/i.test(lower);

  if (isUndoOrRestore) {
    const versionNumMatch = lower.match(/\bv(?:ersion)?\s*(\d+)\b/);
    const outcome = versionNumMatch
      ? await restoreMasterControlVersion(userId, sessionKey, `v${versionNumMatch[1]}`)
      : await undoMasterControlChange(userId, sessionKey);
    return {
      matched: true,
      applied: outcome.restored,
      requiresApproval: false,
      riskTier: 'LOW',
      actionType: 'restore_version',
      summary: outcome.summary,
      state: outcome.state,
      versions: outcome.versions,
      customAgents: outcome.customAgents,
      userConfigPatch: outcome.userConfigPatch,
    };
  }

  // 1. Authority / Kill-switch overrides
  if (/\b(disable|stop|pause|halt|turn off|kill)\s+(all\s+)?(automations?|workflows?|background jobs?|schedules?)\b/i.test(lower)) {
    const res = await executeAuthorityAction(userId, sessionKey, 'disable_all_automations', command);
    return {
      matched: true,
      applied: true,
      requiresApproval: false,
      riskTier: 'MEDIUM',
      actionType: 'authority_override',
      summary: res.summary,
      state: res.state,
      versions: res.versions,
      customAgents: res.customAgents,
      userConfigPatch: res.userConfigPatch,
    };
  }

  if (/\b(enable|resume|start|turn on)\s+(all\s+)?(automations?|workflows?)\b/i.test(lower)) {
    const res = await executeAuthorityAction(userId, sessionKey, 'enable_automations', command);
    return {
      matched: true,
      applied: true,
      requiresApproval: false,
      riskTier: 'LOW',
      actionType: 'authority_override',
      summary: res.summary,
      state: res.state,
      versions: res.versions,
      customAgents: res.customAgents,
      userConfigPatch: res.userConfigPatch,
    };
  }

  if (/\b(pause|stop|halt)\s+(all\s+)?agents?\b/i.test(lower)) {
    const res = await executeAuthorityAction(userId, sessionKey, 'pause_all_agents', command);
    return {
      matched: true,
      applied: true,
      requiresApproval: false,
      riskTier: 'MEDIUM',
      actionType: 'authority_override',
      summary: res.summary,
      state: res.state,
      versions: res.versions,
      customAgents: res.customAgents,
      userConfigPatch: res.userConfigPatch,
    };
  }

  if (/\bglobal pause\b|\bpause everything\b|\bemergency stop\b/i.test(lower)) {
    const res = await executeAuthorityAction(userId, sessionKey, 'global_pause', command);
    return {
      matched: true,
      applied: true,
      requiresApproval: false,
      riskTier: 'HIGH',
      actionType: 'authority_override',
      summary: res.summary,
      state: res.state,
      versions: store.versions,
      customAgents: store.customAgents,
      userConfigPatch: res.userConfigPatch,
    };
  }

  // 2. Create a new AI Agent
  const createAgentMatch =
    command.match(/(?:create|build|add|make|register)\s+(?:a\s+)?(?:new\s+)?(?:specialist\s+|ai\s+)?agent\s+(?:called|named)\s+["']?([^"'\n,]+?)["']?(?:\s+(?:for|to|that)\s+(.+))?$/i) ||
    command.match(/(?:create|build|add|make|register)\s+(?:a\s+)?(?:new\s+)?(?:specialist\s+|ai\s+)?agent\s+(?:for|to|focused on)\s+(.+)$/i);
  if (createAgentMatch) {
    let agentName = '';
    let roleDesc = '';
    if (createAgentMatch[2]) {
      agentName = createAgentMatch[1].trim();
      roleDesc = createAgentMatch[2].trim();
    } else if (/called|named/i.test(command)) {
      agentName = createAgentMatch[1].trim();
      roleDesc = `Specialist ${agentName} Analyst`;
    } else {
      const topic = createAgentMatch[1].replace(/\.$/, '').trim();
      const titleTopic = topic
        .split(/\s+/)
        .slice(0, 3)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      agentName = `${titleTopic} Agent`;
      roleDesc = topic;
    }

    const { agent, customAgents } = await createOrUpdateCustomAgent(userId, sessionKey, {
      name: agentName,
      role: roleDesc,
      description: `User-created specialist agent configured to handle: ${roleDesc}.`,
      permissionMode: /\bautonomous\b/i.test(lower) ? 'autonomous' : 'approval',
    });

    const summary = `Created new AI Agent "${agent.name}" (${agent.codeName}) specialized for ${agent.role}.`;
    await persistStoreChange(uid, sessionKey, store, summary, command, 'user_nl');

    return {
      matched: true,
      applied: true,
      requiresApproval: false,
      riskTier: 'LOW',
      actionType: 'create_agent',
      summary,
      state: store.state,
      versions: store.versions,
      customAgents,
      createdAgent: agent,
      userConfigPatch: buildUserConfigPatchFromMaster(store.state),
    };
  }

  // 3. Create Custom Page / Workspace ("Add another page called My Projects")
  const createPageMatch =
    command.match(/(?:add|create|build|make)\s+(?:another|a\s+new|a)?\s*(?:page|workspace|tab|section)\s+(?:called|named|titled)\s+["']?([^"'\n.]+)["']?/i);
  if (createPageMatch) {
    const title = createPageMatch[1].trim().slice(0, 60);
    const slug = sanitizeSlug(title);
    const now = new Date().toISOString();
    const existing = current.customPages.find((p) => p.slug === slug);
    const newPage: CustomWorkspacePage = existing || {
      id: `page_${slug}`,
      slug,
      title,
      description: `Custom user workspace for ${title}.`,
      icon: /project/i.test(title) ? 'rocket' : /idea|brain/i.test(title) ? 'sparkles' : 'folder',
      widgets: ['tasks', 'quick_actions'],
      tasks: [
        {
          id: `wt_${Date.now().toString(36)}`,
          title: `Initialize ${title} roadmap`,
          status: 'todo',
          createdAt: now,
        },
      ],
      notesMarkdown: `# ${title}\n\nWorkspace created via SHEIKH AI Master Control. Add goals, tasks, and notes below.`,
      createdAt: now,
      updatedAt: now,
    };

    const nextPages = existing
      ? current.customPages
      : [...current.customPages, newPage];
    store.state = mergeMasterState(current, { customPages: nextPages });
    const summary = `Created custom workspace page "${newPage.title}" and added it to your sidebar.`;
    await persistStoreChange(uid, sessionKey, store, summary, command, 'user_nl');

    return {
      matched: true,
      applied: true,
      requiresApproval: false,
      riskTier: 'LOW',
      actionType: 'custom_page',
      summary,
      state: store.state,
      versions: store.versions,
      customAgents: store.customAgents,
      createdPage: newPage,
      navigateTo: `custom:${slug}` as NavigationTab,
      userConfigPatch: buildUserConfigPatchFromMaster(store.state),
    };
  }

  // 3b. Direct NL Launch / Control of Ultimate Evolution Modules
  const wantsSpatialRoom = /\b(open|launch|enter|show|switch\s+to)\b.*\b(3d\s+command\s+room|command\s+room|spatial\s+room|3d\s+viz|3d\s+data)\b/i.test(lower);
  const wantsDiagnostics = /\b(run|open|launch|check)\b.*\b(self[- ]?diagnostics|system\s+diagnostics|health\s+check|change\s+engine|app\s+change)\b/i.test(lower);
  const wantsIntelHub = /\b(open|launch|show)\b.*\b(knowledge\s+graph|deep\s+planner|predictive\s+intelligence|agent\s+collaboration|intelligence\s+hub)\b/i.test(lower);
  const wantsWorkbench = /\b(open|launch|show)\b.*\b(visual\s+workflow|file\s+manager|command\s+history|notification\s+centre|offline\s+mode|os\s+workbench)\b/i.test(lower);
  const wantsCreativeLab = /\b(open|launch|show)\b.*\b(3d\s+creation|video\s+studio|app\s+factory|website\s+factory|simulation\s+lab|learning\s+intelligence|creative\s+lab)\b/i.test(lower);

  if (wantsSpatialRoom || wantsDiagnostics || wantsIntelHub || wantsWorkbench || wantsCreativeLab) {
    const target: NavigationTab = wantsSpatialRoom
      ? 'spatial_command'
      : wantsDiagnostics
      ? 'diagnostics_engine'
      : wantsIntelHub
      ? 'intelligence_hub'
      : wantsWorkbench
      ? 'os_workbench'
      : 'creative_lab';
    const labelMap: Record<string, string> = {
      spatial_command: 'Interactive 3D Command Room',
      diagnostics_engine: 'Self-Diagnostics & Application Change Engine',
      intelligence_hub: 'Advanced Intelligence & Knowledge Graph Hub',
      os_workbench: 'Personal OS Workbench',
      creative_lab: 'Creative Intelligence Lab',
    };
    return {
      matched: true,
      applied: true,
      requiresApproval: false,
      riskTier: 'LOW',
      actionType: 'dashboard_layout',
      summary: `Opened ${labelMap[target]} via Master User Control.`,
      state: current,
      versions: store.versions,
      customAgents: store.customAgents,
      navigateTo: target,
    };
  }

  // 4. Complete Dashboard Redesign (Requires Preview & Approval!)
  const isCompleteRedesign =
    /\b(complete|entire|full|whole)\s+(dashboard\s+)?redesign\b|\bredesign\s+(the\s+)?(complete|entire|whole|full)?\s*dashboard\b|\bspaceship\b.*\b(interface|dashboard|redesign)\b|\bmake\s+(the\s+)?interface\s+look\s+like\b/i.test(
      lower
    );

  if (isCompleteRedesign) {
    const wantsSpaceship = /spaceship|starship|bridge|cockpit|hud/i.test(lower);
    const wantsLight = /\blight\b|\bdaylight\b|\bclean minimal\b/i.test(lower);
    const wantsGold = /\bgold|golden\b/i.test(lower);
    const matchedPreset =
      detectRequestedThemePreset(lower) ||
      (wantsSpaceship ? 'holographic_interface' : wantsLight ? 'platinum_silver' : 'electric_blue_intelligence');
    const accentHex =
      resolveNamedColorHex(lower) ||
      (wantsSpaceship ? '#00E5FF' : wantsGold ? '#FACC15' : getThemePresetMeta(matchedPreset).darkAccent);

    const proposedPatch: Partial<MasterControlState> = {
      visual: {
        ...current.visual,
        themePreset: matchedPreset,
        mode: wantsLight ? 'light' : 'dark',
        accentColor: accentHex,
        holographicEnvironment: wantsSpaceship ? 'spaceship_hud' : current.visual.holographicEnvironment,
        layoutPreset: wantsSpaceship ? 'centered_avatar' : 'mission_cockpit',
        buttonGlow: wantsSpaceship ? 'high' : current.visual.buttonGlow,
        panelStyle: wantsSpaceship ? 'holo_wireframe' : 'titanium_glass',
        sidebarStyle: wantsSpaceship ? 'glass' : current.visual.sidebarStyle,
      },
      avatar: {
        ...current.avatar,
        eyeColor: accentHex,
        characterStyle: wantsSpaceship ? 'holographic_hologram' : current.avatar.characterStyle,
        faceStyle: wantsSpaceship ? 'sleek_visor' : current.avatar.faceStyle,
        showHoloPanels: true,
        showEnergyWaves: true,
        backgroundMode: wantsSpaceship ? 'spaceship_bridge' : current.avatar.backgroundMode,
      },
    };

    const proposal: MasterControlProposal = {
      id: `prop_${Date.now().toString(36)}`,
      title: wantsSpaceship
        ? 'Holographic Spaceship Bridge Redesign'
        : `Complete Dashboard Redesign (${getThemePresetMeta(matchedPreset).name})`,
      summary: `Preview proposed redesign: ${getThemePresetMeta(matchedPreset).name}, ${proposedPatch.visual!.layoutPreset} layout, ${proposedPatch.visual!.holographicEnvironment} HUD, and ${proposedPatch.avatar!.characterStyle} avatar.`,
      riskTier: 'HIGH',
      changes: buildDiffChanges(current, proposedPatch),
      proposedPatch,
      sourceCommand: command,
      createdAt: new Date().toISOString(),
    };

    store.pendingProposals.set(proposal.id, proposal);
    saveGuestStoreToDisk(sessionKey, store);

    return {
      matched: true,
      applied: false,
      requiresApproval: true,
      riskTier: 'HIGH',
      actionType: 'full_redesign',
      summary: `Prepared redesign preview: **${proposal.title}**. Review the proposed changes and click **Approve & Apply** to transform your dashboard.`,
      state: current,
      versions: store.versions,
      customAgents: store.customAgents,
      pendingProposal: proposal,
    };
  }

  // 5. Widget Addition / Removal & Panel Visibility
  const wantsAddWidget = /\b(add|show|enable|display|pin|put)\b.*\b(widget|panel|card|module)\b/i.test(lower);
  const wantsRemoveWidget = /\b(remove|hide|disable|delete|close)\b.*\b(widget|panel|card|module)\b/i.test(lower);
  if (wantsAddWidget || wantsRemoveWidget) {
    const matchedWidget = WIDGET_ALIASES.find((w) => w.patterns.some((p) => p.test(lower)));
    if (matchedWidget) {
      const enabling = wantsAddWidget && !wantsRemoveWidget;
      const nextWidgets: DashboardWidgetConfig[] = current.visual.widgets.map((w) =>
        w.id === matchedWidget.id ? { ...w, enabled: enabling } : w
      );
      if (!nextWidgets.some((w) => w.id === matchedWidget.id)) {
        nextWidgets.push({
          id: matchedWidget.id,
          title: matchedWidget.title,
          enabled: enabling,
          order: nextWidgets.length,
          size: 'compact',
        });
      }

      const nextDisabledModules = enabling
        ? current.visual.disabledModules.filter((m) => m !== matchedWidget.id)
        : matchedWidget.id === 'finance' && lower.includes('panel')
        ? Array.from(new Set([...current.visual.disabledModules, 'finance']))
        : current.visual.disabledModules;

      store.state = mergeMasterState(current, {
        visual: {
          ...current.visual,
          widgets: nextWidgets,
          disabledModules: nextDisabledModules,
        },
      });

      const summary = enabling
        ? `Added "${matchedWidget.title}" widget to your live dashboard.`
        : `Removed "${matchedWidget.title}" panel from your live dashboard.`;
      await persistStoreChange(uid, sessionKey, store, summary, command, 'user_nl');

      return {
        matched: true,
        applied: true,
        requiresApproval: false,
        riskTier: 'LOW',
        actionType: 'widget_change',
        summary,
        state: store.state,
        versions: store.versions,
        customAgents: store.customAgents,
        userConfigPatch: buildUserConfigPatchFromMaster(store.state),
      };
    }
  }

  // 6. Avatar Customization (Color, Finish, Speed, Style, Accessories, Mood/State, Holographic Panels)
  const isAvatarMention =
    /\b(avatar|robot|character|orb|eyes?|visor|crown|halo|chassis|metallic|cartoon|realistic|android|3d|animation|speed|blink|sleeping|celebrating|curious|excited|empathetic)\b/i.test(
      lower
    );

  if (isAvatarMention) {
    const avatarPatch: Partial<AvatarConfig> = {};
    const changedNotes: string[] = [];

    const colorHex = resolveNamedColorHex(lower);
    if (colorHex && /\b(avatar|eyes?|orb|color|colour|glow|gold|emerald|crimson|red|purple|platinum|blue|cyan|silver)\b/i.test(lower)) {
      avatarPatch.eyeColor = colorHex;
      changedNotes.push(`avatar accent & eyes set to ${colorHex}`);
    }

    if (/\bgold\b|\bgolden\b/i.test(lower) && /\b(avatar|chassis|robot|body|finish)\b/i.test(lower)) {
      avatarPatch.chassisFinish = 'obsidian_gold';
      changedNotes.push('chassis set to Obsidian Gold');
    } else if (/\bplatinum\b|\bsilver\b/i.test(lower)) {
      avatarPatch.chassisFinish = 'platinum_silver';
      changedNotes.push('chassis set to Platinum Silver');
    } else if (/\bwhite\b|\bspaceship\b/i.test(lower)) {
      avatarPatch.chassisFinish = 'spaceship_white';
      changedNotes.push('chassis set to Spaceship White');
    } else if (/\bcrimson\b|\bred\b/i.test(lower) && /\bchassis|body|finish\b/i.test(lower)) {
      avatarPatch.chassisFinish = 'crimson_carbon';
      changedNotes.push('chassis set to Crimson Carbon');
    }

    if (/\brealistic\b|\bandroid\b|\bfuturistic\b|\bsleek\b/i.test(lower)) {
      avatarPatch.characterStyle = 'sleek_android';
      avatarPatch.faceStyle = 'sleek_visor';
      changedNotes.push('3D model upgraded to Sleek Realistic Android');
    } else if (/\bhologram\b|\bholographic\b/i.test(lower)) {
      avatarPatch.characterStyle = 'holographic_hologram';
      changedNotes.push('3D model switched to Holographic Projection');
    } else if (/\bcartoon\b|\bcute\b|\bchibi\b/i.test(lower)) {
      avatarPatch.characterStyle = 'cartoon_chibi';
      avatarPatch.faceStyle = 'classic_cute';
      changedNotes.push('3D model set to Futuristic Cartoon Chibi');
    }

    if (/\bcrown\b/i.test(lower)) {
      avatarPatch.accessory = 'royal_crown';
      changedNotes.push('equipped Royal Crown');
    } else if (/\bhalo\b/i.test(lower)) {
      avatarPatch.accessory = 'halo_emitter';
      changedNotes.push('equipped Orbital Halo Emitter');
    } else if (/\bpauldron\b|\barmor\b/i.test(lower)) {
      avatarPatch.accessory = 'shoulder_pauldrons';
      changedNotes.push('equipped Shoulder Pauldrons');
    } else if (/\bremove accessory\b|\bno crown\b/i.test(lower)) {
      avatarPatch.accessory = 'none';
      changedNotes.push('removed avatar accessory');
    }

    // Animation speed
    const numSpeed = lower.match(/(\d+(?:\.\d+)?)\s*x\b|\bspeed\s*(?:to|=)?\s*(\d+(?:\.\d+)?)/i);
    if (numSpeed) {
      const val = Math.max(0.3, Math.min(2.5, Number(numSpeed[1] || numSpeed[2])));
      avatarPatch.animationSpeed = Number(val.toFixed(2));
      changedNotes.push(`animation speed set to ${avatarPatch.animationSpeed}x`);
    } else if (/\b(faster|speed up|quicker|energetic|hyper)\b/i.test(lower)) {
      avatarPatch.animationSpeed = Math.min(2.5, Number((current.avatar.animationSpeed + 0.45).toFixed(2)));
      changedNotes.push(`animation speed increased to ${avatarPatch.animationSpeed}x`);
    } else if (/\b(slower|slow down|calm|gentle|smoother|subtle)\b/i.test(lower)) {
      avatarPatch.animationSpeed = Math.max(0.4, Number((current.avatar.animationSpeed - 0.35).toFixed(2)));
      changedNotes.push(`animation speed softened to ${avatarPatch.animationSpeed}x`);
    }

    const forcedStates: AIOrbState[] = ['sleeping', 'celebrating', 'happy', 'curious', 'serious', 'excited', 'empathetic', 'working', 'thinking', 'listening', 'speaking', 'idle'];
    const matchedOrbState = forcedStates.find((s) => new RegExp(`\\b${s}\\b`, 'i').test(lower));
    if (matchedOrbState && /\b(state|mode|be|act|look|animate)\b/i.test(lower)) {
      avatarPatch.forcedState = matchedOrbState === 'idle' ? null : matchedOrbState;
      changedNotes.push(`avatar animation state set to "${matchedOrbState}"`);
    }

    if (changedNotes.length > 0) {
      store.state = mergeMasterState(current, {
        avatar: { ...current.avatar, ...avatarPatch },
      });
      const summary = `Updated 3D AI Avatar: ${changedNotes.join(', ')}.`;
      await persistStoreChange(uid, sessionKey, store, summary, command, 'user_nl');

      return {
        matched: true,
        applied: true,
        requiresApproval: false,
        riskTier: 'LOW',
        actionType: 'avatar_customization',
        summary,
        state: store.state,
        versions: store.versions,
        customAgents: store.customAgents,
        userConfigPatch: buildUserConfigPatchFromMaster(store.state),
      };
    }
  }

  // 7. Personality & Identity Customization
  const isPersonalityCommand =
    /\b(personality|tone|behave|assistant name|call yourself|call me|welcome greeting|greeting|friendly|humorous|strict|concise|executive|tactical|creative)\b/i.test(
      lower
    );

  if (isPersonalityCommand) {
    const persPatch = { ...current.personalization };
    const notes: string[] = [];

    if (/\bfriendly\b|\bwarm\b|\bcasual\b|\bhelpful\b|\bcompanion\b/i.test(lower)) {
      persPatch.personalityPreset = 'friendly_companion';
      persPatch.tone = 'creative';
      persPatch.mood = 'happy';
      persPatch.behaviorStyle = 'balanced';
      notes.push('personality set to Friendly Companion (warm & approachable)');
    } else if (/\btactical\b|\bstrict\b|\bconcise\b|\bdirect\b|\bmilitary\b/i.test(lower)) {
      persPatch.personalityPreset = 'tactical_commander';
      persPatch.tone = 'tactical';
      persPatch.mood = 'serious';
      persPatch.behaviorStyle = 'concise';
      notes.push('personality set to Tactical Commander (concise & direct)');
    } else if (/\bcreative\b|\bplayful\b|\bwitty\b|\bimaginative\b/i.test(lower)) {
      persPatch.personalityPreset = 'creative_muse';
      persPatch.tone = 'creative';
      persPatch.mood = 'playful';
      notes.push('personality set to Creative Muse');
    } else if (/\bresearch\b|\bscholar\b|\banalytical\b|\bdetailed\b/i.test(lower)) {
      persPatch.personalityPreset = 'research_scholar';
      persPatch.tone = 'executive';
      persPatch.mood = 'thoughtful';
      persPatch.behaviorStyle = 'detailed';
      notes.push('personality set to Research Scholar');
    } else if (/\bjarvis\b|\bexecutive\b|\bprofessional\b/i.test(lower)) {
      persPatch.personalityPreset = 'jarvis_executive';
      persPatch.tone = 'jarvis';
      persPatch.mood = 'confident';
      notes.push('personality set to JARVIS Executive');
    }

    const nameMatch = command.match(/(?:call yourself|rename (?:yourself|assistant) to|assistant name is)\s+["']?([^"'\n.]+)["']?/i);
    if (nameMatch) {
      persPatch.assistantName = nameMatch[1].trim().slice(0, 40);
      notes.push(`assistant renamed to ${persPatch.assistantName}`);
    }

    const titleMatch = command.match(/(?:call me|address me as)\s+["']?([^"'\n.]+)["']?/i);
    if (titleMatch) {
      persPatch.userTitle = titleMatch[1].trim().slice(0, 40);
      notes.push(`user title set to ${persPatch.userTitle}`);
    }

    if (notes.length > 0) {
      store.state = mergeMasterState(current, { personalization: persPatch });
      const summary = `Updated assistant identity & personality: ${notes.join('; ')}.`;
      await persistStoreChange(uid, sessionKey, store, summary, command, 'user_nl');

      return {
        matched: true,
        applied: true,
        requiresApproval: false,
        riskTier: 'LOW',
        actionType: 'personalization',
        summary,
        state: store.state,
        versions: store.versions,
        customAgents: store.customAgents,
        userConfigPatch: buildUserConfigPatchFromMaster(store.state),
      };
    }
  }

  // 8. Theme / Layout / Glowing Buttons / Transparent Sidebar / Spaceship Env
  const isVisualDirective =
    /\b(theme|appearance|dark mode|light mode|platinum|electric blue|purple|neon|deep space|minimal|holographic|glow|glowing buttons|sidebar|transparent|centre|center|layout|dashboard|typography|font)\b/i.test(
      lower
    );

  if (isVisualDirective) {
    const visualPatch = { ...current.visual };
    const notes: string[] = [];

    const matchedPreset = detectRequestedThemePreset(lower);
    if (matchedPreset) {
      visualPatch.themePreset = matchedPreset;
      const meta = getThemePresetMeta(matchedPreset);
      visualPatch.accentColor = visualPatch.mode === 'light' ? meta.lightAccent : meta.darkAccent;
      notes.push(`theme switched to ${meta.name}`);
    }

    const customAccent = resolveNamedColorHex(lower);
    if (customAccent && (/\baccent\b|\bcolor\b|\bcolour\b|\bglow\b/i.test(lower) || !matchedPreset)) {
      visualPatch.accentColor = customAccent;
      notes.push(`accent color calibrated to ${customAccent}`);
    }

    if (/\blight mode\b|\bday mode\b/i.test(lower)) {
      visualPatch.mode = 'light';
      notes.push('light mode enabled');
    } else if (/\bdark mode\b|\bnight mode\b/i.test(lower)) {
      visualPatch.mode = 'dark';
      notes.push('dark mode enabled');
    }

    if (/\bglowing buttons?\b|\bbutton glow\b|\bmore glow\b/i.test(lower)) {
      visualPatch.buttonGlow = 'high';
      notes.push('high-luminance glowing buttons activated');
    }

    if (/\btransparent sidebar\b|\bsidebar transparent\b/i.test(lower)) {
      visualPatch.sidebarStyle = 'transparent';
      notes.push('sidebar switched to transparent mode');
    } else if (/\bglass sidebar\b|\bfrosted sidebar\b/i.test(lower)) {
      visualPatch.sidebarStyle = 'glass';
      notes.push('sidebar switched to frosted glass mode');
    } else if (/\bcompact sidebar\b/i.test(lower)) {
      visualPatch.sidebarStyle = 'compact';
      notes.push('sidebar switched to compact mode');
    } else if (/\bhide sidebar\b/i.test(lower)) {
      visualPatch.sidebarStyle = 'hidden';
      notes.push('sidebar hidden (focus mode)');
    } else if (/\bsolid sidebar\b|\brestore sidebar\b/i.test(lower)) {
      visualPatch.sidebarStyle = 'solid';
      notes.push('sidebar restored to solid mode');
    }

    if (/\b(move|put|place|center|centre)\b.*\b(assistant|avatar|orb)\b.*\b(cent(?:re|er)|middle)\b/i.test(lower)) {
      visualPatch.layoutPreset = 'centered_avatar';
      notes.push('AI Avatar moved to center stage');
    } else if (/\bmission cockpit\b|\bcommand layout\b|\breset layout\b/i.test(lower)) {
      visualPatch.layoutPreset = /\bmission\b/i.test(lower) ? 'mission_cockpit' : 'command_left';
      notes.push(`dashboard layout set to ${visualPatch.layoutPreset}`);
    }

    if (/\bspaceship\b|\bholo hud\b/i.test(lower)) {
      visualPatch.holographicEnvironment = 'spaceship_hud';
      notes.push('holographic spaceship HUD environment enabled');
    }

    if (notes.length > 0) {
      store.state = mergeMasterState(current, { visual: visualPatch });
      const summary = `Updated dashboard appearance: ${notes.join(' · ')}.`;
      await persistStoreChange(uid, sessionKey, store, summary, command, 'user_nl');

      return {
        matched: true,
        applied: true,
        requiresApproval: false,
        riskTier: 'LOW',
        actionType: notes.some((n) => n.includes('center') || n.includes('layout')) ? 'dashboard_layout' : 'theme_visual',
        summary,
        state: store.state,
        versions: store.versions,
        customAgents: store.customAgents,
        userConfigPatch: buildUserConfigPatchFromMaster(store.state),
      };
    }
  }

  // 9. Optional Gemini AI structured intent parser for complex/ambiguous customization phrasing
  if (ai && /\b(customize|configure|change|upgrade|switch|make your|update your)\b/i.test(lower)) {
    try {
      const prompt = [
        'Classify if this user instruction modifies SHEIKH AI settings (theme, layout, avatar, voice, personality, intelligence).',
        'Return ONLY valid JSON with optional keys: matched (boolean), summary (string), themePreset (string), avatarEyeHex (string), animationSpeed (number), tone ("jarvis"|"tactical"|"creative"|"executive").',
        `Instruction: ${command}`,
      ].join('\n');

      const { response } = await generateWithModelFallback(
        ai,
        'gemini-4-hydrogen',
        (model) => ({
          model,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                matched: { type: Type.BOOLEAN },
                summary: { type: Type.STRING },
                themePreset: { type: Type.STRING },
                avatarEyeHex: { type: Type.STRING },
                animationSpeed: { type: Type.NUMBER },
                tone: { type: Type.STRING },
              },
              required: ['matched'],
            },
          },
        }),
        'gemini-3.1-flash-lite'
      );

      const parsed = JSON.parse(response.text || '{}');
      if (parsed?.matched) {
        const patch: Partial<MasterControlState> = {};
        if (parsed.themePreset && THEME_PRESETS.some((p) => p.id === parsed.themePreset)) {
          const meta = getThemePresetMeta(parsed.themePreset);
          patch.visual = {
            ...current.visual,
            themePreset: meta.id,
            accentColor: current.visual.mode === 'light' ? meta.lightAccent : meta.darkAccent,
          };
        }
        if (parsed.avatarEyeHex || parsed.animationSpeed) {
          patch.avatar = {
            ...current.avatar,
            ...(typeof parsed.avatarEyeHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.avatarEyeHex)
              ? { eyeColor: parsed.avatarEyeHex }
              : {}),
            ...(typeof parsed.animationSpeed === 'number'
              ? { animationSpeed: Math.max(0.3, Math.min(2.5, parsed.animationSpeed)) }
              : {}),
          };
        }
        if (parsed.tone && ['jarvis', 'tactical', 'creative', 'executive'].includes(parsed.tone)) {
          patch.personalization = { ...current.personalization, tone: parsed.tone };
        }
        if (Object.keys(patch).length > 0) {
          store.state = mergeMasterState(current, patch);
          const summary = parsed.summary || 'Applied AI-interpreted customization.';
          await persistStoreChange(uid, sessionKey, store, summary, command, 'user_nl');
          return {
            matched: true,
            applied: true,
            requiresApproval: false,
            riskTier: 'LOW',
            actionType: 'theme_visual',
            summary,
            state: store.state,
            versions: store.versions,
            customAgents: store.customAgents,
            userConfigPatch: buildUserConfigPatchFromMaster(store.state),
          };
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  return {
    matched: false,
    applied: false,
    requiresApproval: false,
    riskTier: 'LOW',
    actionType: 'none',
    summary: '',
    state: current,
    versions: store.versions,
    customAgents: store.customAgents,
  };
}

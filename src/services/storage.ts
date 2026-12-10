import { 
  UserConfig, 
  Conversation, 
  ChatMessage, 
  TaskItem, 
  MemoryItem, 
  KnowledgeDoc, 
  AIAgent, 
  AgentRunLog, 
  AutomationRoutine, 
  SecurityEvent, 
  SystemNotification,
  ResearchDossier
} from '../types/database';

const STORAGE_KEYS = {
  USER_CONFIG: 'sheikh_ai_user_config',
  CONVERSATIONS: 'sheikh_ai_conversations',
  MESSAGES: 'sheikh_ai_messages',
  TASKS: 'sheikh_ai_tasks',
  MEMORIES: 'sheikh_ai_memories',
  KNOWLEDGE: 'sheikh_ai_knowledge',
  AGENTS: 'sheikh_ai_agents',
  AGENT_LOGS: 'sheikh_ai_agent_logs',
  ROUTINES: 'sheikh_ai_routines',
  SECURITY: 'sheikh_ai_security_events',
  NOTIFICATIONS: 'sheikh_ai_notifications',
  RESEARCH: 'sheikh_ai_research_dossiers',
};

import { DEFAULT_APPEARANCE_SETTINGS } from '../config/themes';

export const SHEIKH_DEFAULT_GREETING = 'Online and ready, Sir. How may I assist you?';
export const SHEIKH_WELCOME_GREETING =
  'Online and ready, Sir.\nResearch, creation, automation, and systems stand at your command.\nWhat shall we tackle first?';

const DEFAULT_USER_CONFIG: UserConfig = {
  id: 'usr_sheikh_01',
  name: 'Sheikh',
  title: 'Chief Strategist',
  voiceEnabled: true,
  voicePitch: 0.95,
  voiceRate: 1.0,
  liveVoiceName: 'Charon',
  voiceLanguage: 'en',
  voiceOutputVolume: 0.9,
  wakeWordEnabled: false,
  wakeWordPhrase: 'Hey Sheikh',
  tone: 'jarvis',
  defconLevel: 5,
  theme: 'titanium_dark',
  neuralBoost: true,
  autoSpeakResponse: true,
  selectedModel: 'gemini-4-hydrogen',
  thinkingLevel: 'MEDIUM',
  appearance: DEFAULT_APPEARANCE_SETTINGS,
  aiMood: 'confident',
  autoDetectMood: true,
  voiceSpeakingStyle: 'professional',
  welcomeGreeting: SHEIKH_WELCOME_GREETING,
};

const DEFAULT_CONVERSATIONS: Conversation[] = [
  {
    id: 'conv_alpha_01',
    title: 'Executive Command Session',
    createdAt: new Date(Date.now() - 3600000 * 2).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 1).toISOString(),
    pinned: true,
    preview: SHEIKH_DEFAULT_GREETING,
  },
  {
    id: 'conv_alpha_02',
    title: 'Market Capital Allocation & Venture Syndicate Analysis',
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 + 1200000).toISOString(),
    pinned: false,
    preview: 'Evaluating 4 venture tranches across high-compute data centers...',
  },
  {
    id: 'conv_alpha_03',
    title: 'Smart Home & Cyber Shield Hardening Directive',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 2 + 500000).toISOString(),
    pinned: false,
    preview: 'DEFCON 5 perimeter active. All 24 node authentications verified.',
  },
];

const DEFAULT_MESSAGES: Record<string, ChatMessage[]> = {
  conv_alpha_01: [
    {
      id: 'msg_01',
      conversationId: 'conv_alpha_01',
      role: 'assistant',
      text: SHEIKH_DEFAULT_GREETING,
      timestamp: new Date(Date.now() - 3600000 * 2).toISOString(),
      model: 'gemini-4-hydrogen',
      status: 'complete',
    },
  ],
};

const DEFAULT_TASKS: TaskItem[] = [
  {
    id: 'tsk_01',
    title: 'Review Q4 Strategic Computing Architecture',
    description: 'Inspect distributed inference cluster proposal and cost-efficiency trade-offs.',
    priority: 'critical',
    status: 'in_progress',
    dueDate: 'Today, 18:00',
    category: 'Architecture',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'tsk_02',
    title: 'Dispatch Sentinel Agent for Cloud Audit',
    description: 'Execute automated compliance and credential hygiene verification.',
    priority: 'high',
    status: 'backlog',
    dueDate: 'Tomorrow, 09:30',
    category: 'Security',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'tsk_03',
    title: 'Calibrate Autonomous Memory Deduplication',
    description: 'Consolidate 142 semantic vectors into long-term associative storage.',
    priority: 'medium',
    status: 'completed',
    dueDate: 'Yesterday',
    category: 'Neural Core',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'tsk_04',
    title: 'Synthesize Deep Research on Autonomous AI Agents',
    description: 'Examine multi-agent orchestration frameworks and consensus mechanisms.',
    priority: 'high',
    status: 'in_progress',
    dueDate: 'Nov 14, 14:00',
    category: 'Research',
    createdAt: new Date().toISOString(),
  },
];

const DEFAULT_MEMORIES: MemoryItem[] = [
  {
    id: 'mem_01',
    title: 'Executive Style Preference',
    category: 'Preference',
    content: 'Prefers ultra-concise, structured synthesis with immediate action recommendations over lengthy explanations.',
    confidence: 0.98,
    createdAt: '2026-10-01',
    lastAccessed: 'Just now',
  },
  {
    id: 'mem_02',
    title: 'Strategic Horizon 2026',
    category: 'Directive',
    content: 'Primary focus is scaling autonomous AI architectures and maintaining uncompromised cyber security.',
    confidence: 0.95,
    createdAt: '2026-10-12',
    lastAccessed: '2 hours ago',
  },
  {
    id: 'mem_03',
    title: 'Security Protocol Authorization',
    category: 'Security',
    content: 'DEFCON 1 or 2 triggers require two-factor biometric confirmation before automated network cutoff.',
    confidence: 0.99,
    createdAt: '2026-09-15',
    lastAccessed: '1 day ago',
  },
  {
    id: 'mem_04',
    title: 'Voice Synthesizer Preference',
    category: 'Personal',
    content: 'Prefers calm, polished, British-inspired cadence with subtle metallic resonance.',
    confidence: 0.92,
    createdAt: '2026-10-20',
    lastAccessed: 'Yesterday',
  },
];

const DEFAULT_KNOWLEDGE_DOCS: KnowledgeDoc[] = [
  {
    id: 'doc_01',
    title: 'SHEIKH Core Architecture & Telemetry Specs',
    category: 'Technical',
    snippet: 'Full technical specification of the neural kernel, memory vault routing, and event bus.',
    content: 'SHEIKH Core v4.8 operates on an asynchronous event mesh coordinating sub-agents through isolated contexts. Memory indexing utilizes cosine similarity on dense embeddings, feeding relevant contextual anchors into Gemini reasoning prompts.',
    tags: ['Architecture', 'Core', 'Gemini'],
    updatedAt: '2026-11-10',
    fileSize: '48 KB',
  },
  {
    id: 'doc_02',
    title: 'Venture Capital & High-Tech Asset Allocation',
    category: 'Strategic',
    snippet: 'Guidelines for evaluating early-stage AI infrastructure and compute infrastructure.',
    content: 'Capital deployment prioritizes sovereign compute infrastructure, specialized silicon, and enterprise agentic workflows with defensible proprietary data flywheels.',
    tags: ['Venture', 'Strategy', 'Finance'],
    updatedAt: '2026-11-08',
    fileSize: '32 KB',
  },
  {
    id: 'doc_03',
    title: 'Zero-Trust Protocol & Physical Security Mesh',
    category: 'Security',
    snippet: 'Emergency response procedures, credential revocation keys, and air-gapped backups.',
    content: 'All communication conduits enforce end-to-end TLS 1.3 with automated ephemeral key exchange. In case of DEFCON 1 escalation, remote ingress is severed automatically.',
    tags: ['Security', 'Zero-Trust', 'DEFCON'],
    updatedAt: '2026-11-02',
    fileSize: '64 KB',
  },
];

const DEFAULT_AGENTS: AIAgent[] = [
  {
    id: 'agent_sentinel',
    name: 'Sentinel',
    codeName: 'AEGIS-7',
    role: 'Cyber Defense & Vulnerability Analyst',
    status: 'standby',
    description: 'Monitors perimeter conduits, performs penetration scans, and analyzes anomalous packet spikes.',
    capabilities: ['Perimeter Defense', 'Code Vulnerability Scan', 'Secret Leak Detection', 'DEFCON Escalation'],
    lastActive: '5m ago',
    autonomyLevel: 'supervised',
    missionsCount: 47,
    successRate: 99.4,
  },
  {
    id: 'agent_lexicon',
    name: 'Lexicon',
    codeName: 'HERODOTUS-X',
    role: 'Executive Intelligence & Deep Research',
    status: 'idle',
    description: 'Synthesizes academic papers, market indices, regulatory briefs, and corporate filings into actionable briefs.',
    capabilities: ['Deep Research Dossiers', 'Source Cross-Verification', 'Strategic Scenario Planning'],
    lastActive: '12m ago',
    autonomyLevel: 'full-autonomous',
    missionsCount: 128,
    successRate: 98.6,
  },
  {
    id: 'agent_davinci',
    name: 'DaVinci',
    codeName: 'SYNAPSE-CODE',
    role: 'Software Architect & Code Synthesizer',
    status: 'idle',
    description: 'Generates hardened TypeScript microservices, verifies database migrations, and optimizes algorithms.',
    capabilities: ['Full-Stack Synthesis', 'PostgreSQL Schema Design', 'Unit Test Generation', 'Latency Tuning'],
    lastActive: '1h ago',
    autonomyLevel: 'full-autonomous',
    missionsCount: 89,
    successRate: 100.0,
  },
  {
    id: 'agent_chronos',
    name: 'Chronos',
    codeName: 'HOROLOGIUM',
    role: 'Schedule & Workflow Automator',
    status: 'standby',
    description: 'Orchestrates morning briefings, calendar defense, recurring audits, and priority queue sorting.',
    capabilities: ['Routine Triggering', 'Calendar Optimization', 'Task Auto-Triaging'],
    lastActive: '2m ago',
    autonomyLevel: 'full-autonomous',
    missionsCount: 312,
    successRate: 99.1,
  },
  {
    id: 'agent_apex',
    name: 'Apex',
    codeName: 'MERCATOR-9',
    role: 'Market Intel & Macro Trends',
    status: 'idle',
    description: 'Aggregates macro liquidity indicators, GPU supply chains, and technology market developments.',
    capabilities: ['Macro Analysis', 'Competitor Intelligence', 'Valuation Modeling'],
    lastActive: '34m ago',
    autonomyLevel: 'supervised',
    missionsCount: 64,
    successRate: 97.8,
  },
  {
    id: 'agent_hermes',
    name: 'Hermes',
    codeName: 'MERCURY-1',
    role: 'Executive Concierge & Communications',
    status: 'standby',
    description: 'Drafts diplomatic missives, filters incoming priority transmissions, and organizes travel logistics.',
    capabilities: ['High-Stakes Correspondence', 'Diplomatic Phrasing', 'Briefing Summaries'],
    lastActive: '18m ago',
    autonomyLevel: 'supervised',
    missionsCount: 95,
    successRate: 99.8,
  },
];

const DEFAULT_ROUTINES: AutomationRoutine[] = [
  {
    id: 'rtn_01',
    title: 'Executive Morning Briefing',
    description: 'At 07:00, synthesize overnight geopolitical developments, calendar alerts, and primary priority tasks.',
    trigger: 'Daily at 07:00',
    action: 'Synthesize Briefing Dossier & Broadcast via Voice',
    enabled: true,
    category: 'Morning',
    lastRun: 'Today, 07:00',
  },
  {
    id: 'rtn_02',
    title: 'Automated Cyber Perimeter Sweep',
    description: 'Every 6 hours, deploy Sentinel to audit endpoints, certificate validity, and API key exposures.',
    trigger: 'Every 6 Hours',
    action: 'Sentinel Audit & Log Generation',
    enabled: true,
    category: 'Security',
    lastRun: '2 hours ago',
  },
  {
    id: 'rtn_03',
    title: 'Deep Focus Protocol Initiation',
    description: 'When focus mode engages, silence non-critical notifications, dim ambient lighting, and lock calendar.',
    trigger: 'On Voice Directive: "Focus Protocol"',
    action: 'Mute Notifications, Set Status to Busy, Queue Tasks',
    enabled: true,
    category: 'Focus',
    lastRun: 'Yesterday, 14:15',
  },
  {
    id: 'rtn_04',
    title: 'End of Day Strategic Audit',
    description: 'At 20:00, compile completed initiatives, update task backlog, and generate tomorrow’s battle plan.',
    trigger: 'Daily at 20:00',
    action: 'Synthesize Task Velocity & Update Memory Vault',
    enabled: false,
    category: 'Maintenance',
  },
];

const DEFAULT_SECURITY_EVENTS: SecurityEvent[] = [
  {
    id: 'sec_01',
    event: 'Perimeter Integrity Verified',
    level: 'nominal',
    timestamp: '10:42:15',
    source: 'Sentinel Node-01',
    details: 'All 18 ingress gateways checked. Zero unauthorized handshakes.',
  },
  {
    id: 'sec_02',
    event: 'Biometric Handshake Confirmed',
    level: 'nominal',
    timestamp: '09:15:02',
    source: 'Command Console',
    details: 'User authenticated with level-5 master authorization token.',
  },
  {
    id: 'sec_03',
    event: 'Ephemeral Key Rotation',
    level: 'nominal',
    timestamp: '06:00:00',
    source: 'Crypto Engine',
    details: '4096-bit master cipher suite rotated. Past forward secrecy preserved.',
  },
  {
    id: 'sec_04',
    event: 'Anomalous Ping Probe Deflected',
    level: 'warning',
    timestamp: 'Yesterday, 23:18',
    source: 'Firewall Layer 4',
    details: 'Automated IP scan deflected and blacklisted at boundary router.',
  },
];

const DEFAULT_NOTIFICATIONS: SystemNotification[] = [
  {
    id: 'notif_01',
    title: 'SHEIKH Core Online',
    message: 'Neural kernel v4.8 fully loaded and standing by for executive directives.',
    type: 'success',
    timestamp: 'Just now',
    read: false,
  },
  {
    id: 'notif_02',
    title: 'Research Dossier Prepared',
    message: 'Lexicon compiled report on Autonomous AI Agents architecture.',
    type: 'info',
    timestamp: '1 hour ago',
    read: false,
  },
  {
    id: 'notif_03',
    title: 'Perimeter Check Passed',
    message: 'All endpoints secure under DEFCON 5 operational guidelines.',
    type: 'alert',
    timestamp: '3 hours ago',
    read: true,
  },
];

// In-Memory & LocalStorage Data Repository synced with Cloud Firestore backend
export const db = {
  getUserConfig(): UserConfig {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.USER_CONFIG);
      if (!stored) return DEFAULT_USER_CONFIG;
      const parsed = JSON.parse(stored);
      const normalizedName =
        typeof parsed?.name === 'string' && parsed.name.trim().toLowerCase() === 'commander'
          ? 'Sheikh'
          : parsed?.name;
      // One-time migration: older cached configs had autoSpeakResponse=false before voice output upgrade
      const voiceMigrated = localStorage.getItem('sheikh_ai_voice_output_v2_migrated') === '1';
      let autoSpeak = typeof parsed?.autoSpeakResponse === 'boolean' ? parsed.autoSpeakResponse : true;
      if (!voiceMigrated) {
        autoSpeak = true;
        try {
          localStorage.setItem('sheikh_ai_voice_output_v2_migrated', '1');
          localStorage.setItem(
            STORAGE_KEYS.USER_CONFIG,
            JSON.stringify({ ...parsed, autoSpeakResponse: true })
          );
        } catch {}
      }
      return {
        ...DEFAULT_USER_CONFIG,
        ...parsed,
        autoSpeakResponse: autoSpeak,
        name: normalizedName || DEFAULT_USER_CONFIG.name,
        welcomeGreeting: parsed?.welcomeGreeting || SHEIKH_WELCOME_GREETING,
        appearance: {
          ...DEFAULT_APPEARANCE_SETTINGS,
          ...(parsed?.appearance || {}),
        },
      };
    } catch {
      return DEFAULT_USER_CONFIG;
    }
  },

  setUserConfig(config: Partial<UserConfig>): UserConfig {
    const current = this.getUserConfig();
    const updated: UserConfig = {
      ...current,
      ...config,
      appearance: {
        ...DEFAULT_APPEARANCE_SETTINGS,
        ...(current.appearance || {}),
        ...(config.appearance || {}),
      },
    };
    try {
      if (typeof config.autoSpeakResponse === 'boolean') {
        localStorage.setItem('sheikh_ai_voice_output_v2_migrated', '1');
      }
      localStorage.setItem(STORAGE_KEYS.USER_CONFIG, JSON.stringify(updated));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sheikh-config-updated'));
      }
    } catch {}
    return updated;
  },

  getConversations(): Conversation[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.CONVERSATIONS);
      return stored ? JSON.parse(stored) : DEFAULT_CONVERSATIONS;
    } catch {
      return DEFAULT_CONVERSATIONS;
    }
  },

  saveConversation(conv: Conversation): void {
    const list = this.getConversations();
    const idx = list.findIndex(c => c.id === conv.id);
    if (idx >= 0) {
      list[idx] = conv;
    } else {
      list.unshift(conv);
    }
    try {
      localStorage.setItem(STORAGE_KEYS.CONVERSATIONS, JSON.stringify(list));
    } catch {}
  },

  renameConversation(id: string, title: string): void {
    const list = this.getConversations();
    const conv = list.find(c => c.id === id);
    if (conv) {
      conv.title = title.trim() || conv.title;
      conv.updatedAt = new Date().toISOString();
      try {
        localStorage.setItem(STORAGE_KEYS.CONVERSATIONS, JSON.stringify(list));
      } catch {}
    }
  },

  deleteConversation(id: string): void {
    const list = this.getConversations().filter(c => c.id !== id);
    try {
      localStorage.setItem(STORAGE_KEYS.CONVERSATIONS, JSON.stringify(list));
      const messages = this.getAllMessages();
      delete messages[id];
      localStorage.setItem(STORAGE_KEYS.MESSAGES, JSON.stringify(messages));
    } catch {}
  },

  getAllMessages(): Record<string, ChatMessage[]> {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.MESSAGES);
      return stored ? JSON.parse(stored) : DEFAULT_MESSAGES;
    } catch {
      return DEFAULT_MESSAGES;
    }
  },

  getMessages(conversationId: string): ChatMessage[] {
    const all = this.getAllMessages();
    return all[conversationId] || [];
  },

  setMessages(conversationId: string, msgs: ChatMessage[]): void {
    const all = this.getAllMessages();
    all[conversationId] = msgs;
    try {
      localStorage.setItem(STORAGE_KEYS.MESSAGES, JSON.stringify(all));
    } catch {}

    const convs = this.getConversations();
    const conv = convs.find(c => c.id === conversationId);
    if (conv) {
      const lastMsg = msgs[msgs.length - 1];
      conv.updatedAt = new Date().toISOString();
      conv.preview = lastMsg ? lastMsg.text.slice(0, 90) : SHEIKH_DEFAULT_GREETING;
      this.saveConversation(conv);
    }
  },

  addMessage(conversationId: string, msg: ChatMessage): void {
    const all = this.getAllMessages();
    if (!all[conversationId]) {
      all[conversationId] = [];
    }
    all[conversationId].push(msg);
    try {
      localStorage.setItem(STORAGE_KEYS.MESSAGES, JSON.stringify(all));
    } catch {}

    // update conversation preview and updatedAt
    const convs = this.getConversations();
    const conv = convs.find(c => c.id === conversationId);
    if (conv) {
      conv.updatedAt = new Date().toISOString();
      conv.preview = msg.text.slice(0, 90);
      this.saveConversation(conv);
    }
  },

  getTasks(): TaskItem[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.TASKS);
      return stored ? JSON.parse(stored) : DEFAULT_TASKS;
    } catch {
      return DEFAULT_TASKS;
    }
  },

  saveTask(task: TaskItem): void {
    const tasks = this.getTasks();
    const idx = tasks.findIndex(t => t.id === task.id);
    if (idx >= 0) {
      tasks[idx] = task;
    } else {
      tasks.unshift(task);
    }
    try {
      localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(tasks));
    } catch {}
  },

  deleteTask(id: string): void {
    const tasks = this.getTasks().filter(t => t.id !== id);
    try {
      localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(tasks));
    } catch {}
  },

  getMemories(): MemoryItem[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.MEMORIES);
      return stored ? JSON.parse(stored) : DEFAULT_MEMORIES;
    } catch {
      return DEFAULT_MEMORIES;
    }
  },

  saveMemory(item: MemoryItem): void {
    const list = this.getMemories();
    const idx = list.findIndex(m => m.id === item.id);
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.unshift(item);
    }
    try {
      localStorage.setItem(STORAGE_KEYS.MEMORIES, JSON.stringify(list));
    } catch {}
  },

  deleteMemory(id: string): void {
    const list = this.getMemories().filter(m => m.id !== id);
    try {
      localStorage.setItem(STORAGE_KEYS.MEMORIES, JSON.stringify(list));
    } catch {}
  },

  getKnowledgeDocs(): KnowledgeDoc[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.KNOWLEDGE);
      return stored ? JSON.parse(stored) : DEFAULT_KNOWLEDGE_DOCS;
    } catch {
      return DEFAULT_KNOWLEDGE_DOCS;
    }
  },

  saveKnowledgeDoc(doc: KnowledgeDoc): void {
    const list = this.getKnowledgeDocs();
    const idx = list.findIndex(d => d.id === doc.id);
    if (idx >= 0) {
      list[idx] = doc;
    } else {
      list.unshift(doc);
    }
    try {
      localStorage.setItem(STORAGE_KEYS.KNOWLEDGE, JSON.stringify(list));
    } catch {}
  },

  deleteKnowledgeDoc(id: string): void {
    const list = this.getKnowledgeDocs().filter(d => d.id !== id);
    try {
      localStorage.setItem(STORAGE_KEYS.KNOWLEDGE, JSON.stringify(list));
    } catch {}
  },

  getAgents(): AIAgent[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.AGENTS);
      return stored ? JSON.parse(stored) : DEFAULT_AGENTS;
    } catch {
      return DEFAULT_AGENTS;
    }
  },

  updateAgent(id: string, updates: Partial<AIAgent>): void {
    const list = this.getAgents();
    const idx = list.findIndex(a => a.id === id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...updates };
      try {
        localStorage.setItem(STORAGE_KEYS.AGENTS, JSON.stringify(list));
      } catch {}
    }
  },

  getRoutines(): AutomationRoutine[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.ROUTINES);
      return stored ? JSON.parse(stored) : DEFAULT_ROUTINES;
    } catch {
      return DEFAULT_ROUTINES;
    }
  },

  toggleRoutine(id: string): void {
    const list = this.getRoutines();
    const routine = list.find(r => r.id === id);
    if (routine) {
      routine.enabled = !routine.enabled;
      try {
        localStorage.setItem(STORAGE_KEYS.ROUTINES, JSON.stringify(list));
      } catch {}
    }
  },

  getSecurityEvents(): SecurityEvent[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.SECURITY);
      return stored ? JSON.parse(stored) : DEFAULT_SECURITY_EVENTS;
    } catch {
      return DEFAULT_SECURITY_EVENTS;
    }
  },

  addSecurityEvent(event: SecurityEvent): void {
    const list = this.getSecurityEvents();
    list.unshift(event);
    try {
      localStorage.setItem(STORAGE_KEYS.SECURITY, JSON.stringify(list.slice(0, 50)));
    } catch {}
  },

  getNotifications(): SystemNotification[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.NOTIFICATIONS);
      return stored ? JSON.parse(stored) : DEFAULT_NOTIFICATIONS;
    } catch {
      return DEFAULT_NOTIFICATIONS;
    }
  },

  markNotificationsRead(): void {
    const list = this.getNotifications().map(n => ({ ...n, read: true }));
    try {
      localStorage.setItem(STORAGE_KEYS.NOTIFICATIONS, JSON.stringify(list));
    } catch {}
  },

  getResearchDossiers(): ResearchDossier[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.RESEARCH);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  },

  saveResearchDossier(dossier: ResearchDossier): void {
    const list = this.getResearchDossiers();
    list.unshift(dossier);
    try {
      localStorage.setItem(STORAGE_KEYS.RESEARCH, JSON.stringify(list));
    } catch {}
  },
};

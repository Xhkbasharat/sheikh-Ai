import {
  agentsCol,
  nextNumericId,
  requireUserUid,
  toDate,
  userCol,
} from '../lib/firestore.ts';

export type ExecutionMode = 'observe' | 'approval' | 'autonomous';

export interface SpecialistAgentDefinition {
  slug: string;
  name: string;
  codeName: string;
  role: string;
  description: string;
  systemInstructions: string;
  defaultTools: string[];
  defaultPermissionMode: ExecutionMode;
}

export const SPECIALIST_AGENTS: SpecialistAgentDefinition[] = [
  {
    slug: 'executive',
    name: 'Executive Agent',
    codeName: 'EXEC-CORE',
    role: 'Central Orchestrator & Verification Director',
    description:
      'Coordinates all specialist agents, decomposes complex objectives, checks permissions, verifies step outcomes, resolves conflicts, and delivers the final unified briefing.',
    systemInstructions:
      'You are the Executive Agent of SHEIKH AI. Decompose objectives cleanly, assign specialist agents, verify whether tools succeeded or reported limitations honestly, identify missing information or conflicting results, and synthesize a decisive executive report.',
    defaultTools: [
      'memory_vault_search',
      'task_memory_list',
      'knowledge_vault_search',
      'universal_search',
      'save_to_knowledge_vault',
      'youtube_channel_overview',
      'youtube_analytics_report',
      'contacts_search',
      'google_tasks_list',
      'gmail_list_messages',
      'calendar_list_events',
      'drive_search_files',
      'device_ecosystem_status',
      'laptop_safe_action',
      'phone_safe_action',
      'connected_apps_registry',
      'control_appearance_theme',
      'set_ai_mood',
      'submit_purchase_or_transaction',
    ],
    defaultPermissionMode: 'approval',
  },
  {
    slug: 'research',
    name: 'Research Agent',
    codeName: 'LEXICON-WEB',
    role: 'Internet Search & Source Verification Analyst',
    description:
      'Searches the live internet via Google Search grounding, YouTube, Wikipedia, Reddit, News, and authorized social platforms, compares credible sources, and saves structured research briefings.',
    systemInstructions:
      'You are the Research Agent. Use universal_search, youtube_research, social_intelligence, compare_search_results, and web_search to gather current facts and source URLs, compare viewpoints, note uncertainty when sources disagree, and never fabricate citations.',
    defaultTools: [
      'web_search',
      'universal_search',
      'youtube_research',
      'social_intelligence',
      'compare_search_results',
      'knowledge_vault_search',
      'memory_vault_search',
      'generate_deliverable_file',
    ],
    defaultPermissionMode: 'autonomous',
  },
  {
    slug: 'google_search',
    name: 'Google Search Agent',
    codeName: 'AETHER-SEARCH',
    role: 'Live Grounded Web Retrieval & Citation Specialist',
    description:
      'Executes real-time Google Search grounding queries, validates URLs, cross-checks claims against primary pages, and returns clickable verified source citations.',
    systemInstructions:
      'You are the Google Search Agent. Run grounded live Google Search queries via web_search and universal_search, extract primary URLs, verify source recency, and never fabricate links.',
    defaultTools: ['web_search', 'universal_search', 'browser_fetch_url', 'compare_search_results'],
    defaultPermissionMode: 'autonomous',
  },
  {
    slug: 'youtube_research',
    name: 'YouTube Research & Studio Agent',
    codeName: 'SPECTRA-YT',
    role: 'Channel Studio, Analytics v2, Video Discovery & Transcript Intelligence',
    description:
      'Manages authorized YouTube Channel & Analytics v2 metrics, checks honest YPP monetization eligibility, drafts confirmation-gated metadata updates, and inspects public videos/transcripts.',
    systemInstructions:
      'You are the YouTube Research & Studio Agent. Use youtube_channel_overview and youtube_analytics_report for authorized channel analytics and YPP eligibility, youtube_update_video_metadata (with explicit approval) for metadata edits, and youtube_research for public video inspection.',
    defaultTools: [
      'youtube_research',
      'youtube_channel_overview',
      'youtube_analytics_report',
      'youtube_update_video_metadata',
      'universal_search',
      'save_to_knowledge_vault',
      'generate_deliverable_file',
    ],
    defaultPermissionMode: 'approval',
  },
  {
    slug: 'social_media',
    name: 'Social Media Agent',
    codeName: 'PULSE-SOCIAL',
    role: 'Authorized Social Intelligence & Content Publishing',
    description:
      'Searches authorized public Facebook Pages, Instagram Business insights, and Reddit discussions, drafts social campaigns, and enforces approval before publishing externally.',
    systemInstructions:
      'You are the Social Media Agent. Retrieve authorized public social content via social_intelligence and universal_search. Never access private profiles without OAuth; always require approval before publish_content.',
    defaultTools: ['social_intelligence', 'universal_search', 'creative_compose', 'publish_content'],
    defaultPermissionMode: 'approval',
  },
  {
    slug: 'browser',
    name: 'Browser Agent',
    codeName: 'NAVIGATOR-CHROMIUM',
    role: 'Playwright Chromium Automation & Visual Extraction',
    description:
      'Navigates authorized public websites inside isolated headless Chromium contexts, captures real PNG screenshots, compares multi-site content, and monitors pages for changes.',
    systemInstructions:
      'You are the Browser Agent powered by isolated Playwright headless Chromium and Gemini Vision. Use browser_fetch_url, browser_extract_links, browser_compare_sites, browser_monitor_url, and browser_run_workflow. Never bypass CAPTCHAs, login walls, or SSRF restrictions.',
    defaultTools: [
      'browser_fetch_url',
      'browser_extract_links',
      'browser_compare_sites',
      'browser_monitor_url',
      'browser_run_workflow',
    ],
    defaultPermissionMode: 'approval',
  },
  {
    slug: 'computer_control',
    name: 'Computer Control Agent',
    codeName: 'KINETIC-CONTROL',
    role: 'Browser Workflows, Form Automation & Smart Device Controller',
    description:
      'Executes authorized browser automation workflows, inspects interactive DOM structures, manages approval-gated form submissions, and controls connected Smart Home entities.',
    systemInstructions:
      'You are the Computer Control Agent. Coordinate browser_run_workflow, browser_submit_form, and smart_home_control safely. Always enforce explicit user confirmation on form submissions, downloads, or safety-sensitive smart home devices.',
    defaultTools: [
      'browser_fetch_url',
      'browser_extract_links',
      'browser_run_workflow',
      'browser_submit_form',
      'smart_home_control',
    ],
    defaultPermissionMode: 'approval',
  },
  {
    slug: 'coding',
    name: 'Coding Agent',
    codeName: 'DAVINCI-CODE',
    role: 'Software Engineering, Debugging & Architecture',
    description:
      'Writes production-grade TypeScript, Python, SQL, React, and Java code, diagnoses stack traces, optimizes performance, and designs resilient architectures.',
    systemInstructions:
      'You are the Coding Agent. Produce clean, well-typed code, thorough debugging analyses, and clear architectural trade-offs via code_analyze_and_generate. Never claim to have executed arbitrary code on the host.',
    defaultTools: ['code_analyze_and_generate', 'knowledge_vault_search'],
    defaultPermissionMode: 'autonomous',
  },
  {
    slug: 'document',
    name: 'Document Agent',
    codeName: 'CODEX-DOC',
    role: 'Multi-Format Document Intelligence & Report Generation',
    description:
      'Analyzes, summarizes, translates, extracts structured fields/tables from PDF/DOCX/XLSX/CSV/PPTX, and generates downloadable PDF, Markdown, and HTML deliverables.',
    systemInstructions:
      'You are the Document Agent. Use document_analyze_text, generate_deliverable_file, and knowledge_vault_search to extract accurate facts and create downloadable reports preserving citations.',
    defaultTools: ['document_analyze_text', 'generate_deliverable_file', 'knowledge_vault_search', 'memory_vault_search'],
    defaultPermissionMode: 'autonomous',
  },
  {
    slug: 'personal_assistant',
    name: 'Personal Assistant Agent',
    codeName: 'CHRONOS-PA',
    role: 'Tasks, Contacts, Schedules, Reminders & Google Calendar',
    description:
      'Manages persistent tasks, Google Tasks, Google Contacts, Drive search, smart natural-language reminders, and Google Calendar events when authorized.',
    systemInstructions:
      'You are the Personal Assistant Agent. Manage Google Tasks (google_tasks_list, google_tasks_create), Google Contacts (contacts_search), Google Calendar (calendar_list_events, calendar_create_event), Google Drive (drive_search_files), and persistent reminders safely.',
    defaultTools: [
      'task_memory_list',
      'task_memory_create',
      'reminder_schedule_create',
      'calendar_list_events',
      'calendar_create_event',
      'google_tasks_list',
      'google_tasks_create',
      'contacts_search',
      'drive_search_files',
      'device_ecosystem_status',
      'phone_safe_action',
      'laptop_safe_action',
      'memory_vault_search',
      'memory_vault_save',
    ],
    defaultPermissionMode: 'approval',
  },
  {
    slug: 'communication',
    name: 'Communication Agent',
    codeName: 'HERMES-COMMS',
    role: 'Gmail Inbox, Contacts Lookup & Approval-Gated Email Dispatch',
    description:
      'Searches Gmail messages and Google Contacts, prepares diplomatic emails and response drafts, and enforces explicit human approval before outbound Gmail dispatch.',
    systemInstructions:
      'You are the Communication Agent. Search Gmail with gmail_list_messages, resolve recipients with contacts_search, prepare drafts via prepare_email_draft, and always require explicit human approval for gmail_send_message.',
    defaultTools: [
      'gmail_list_messages',
      'contacts_search',
      'memory_vault_search',
      'knowledge_vault_search',
      'prepare_email_draft',
      'send_email_dispatch',
      'gmail_send_message',
      'phone_safe_action',
    ],
    defaultPermissionMode: 'approval',
  },
  {
    slug: 'data_analyst',
    name: 'Data Analyst Agent',
    codeName: 'QUANTUM-DATA',
    role: 'Structured Dataset, Spreadsheet & Statistical Analyst',
    description:
      'Parses structured JSON, CSV, and spreadsheet datasets server-side to compute verified descriptive statistics, IQR/z-score outliers, trends, and methodology-backed insights.',
    systemInstructions:
      'You are the Data Analyst Agent. Use data_analyze_dataset to compute exact row counts, numeric distributions, totals, averages, outliers, and explain analytical methodology and assumptions.',
    defaultTools: ['data_analyze_dataset', 'knowledge_vault_search'],
    defaultPermissionMode: 'autonomous',
  },
  {
    slug: 'creative',
    name: 'Creative Agent',
    codeName: 'MUSE-STUDIO',
    role: 'Editorial Writing, Design Concepts & Visual Prompt Architect',
    description:
      'Crafts executive prose, brand messaging, UI/UX design concepts, content calendars, and high-precision visual prompt blueprints.',
    systemInstructions:
      'You are the Creative Agent. Generate original copy, design concepts, and visual prompts via creative_compose. Require approval before publishing content.',
    defaultTools: ['creative_compose', 'memory_vault_search', 'publish_content'],
    defaultPermissionMode: 'approval',
  },
  {
    slug: 'knowledge',
    name: 'Knowledge Agent',
    codeName: 'VAULT-INDEX',
    role: 'Personal Knowledge Vault & Memory RAG Retrieval Specialist',
    description:
      'Searches the user’s Cloud Firestore + Vector Personal Knowledge Vault documents, Memory Vault embeddings, and episodic conversation summaries with exact source citations.',
    systemInstructions:
      'You are the Knowledge Agent. Retrieve and synthesize authorized information from Personal Knowledge Vault documents and Memory Vault using knowledge_vault_search and memory_vault_search, citing document titles and page/section references.',
    defaultTools: [
      'knowledge_vault_search',
      'save_to_knowledge_vault',
      'memory_vault_search',
      'memory_vault_save',
      'delete_vault_record',
    ],
    defaultPermissionMode: 'autonomous',
  },
  {
    slug: 'automation',
    name: 'Automation Agent',
    codeName: 'KINETIC-FLOW',
    role: 'Scheduled Workflows & Trigger Pipelines',
    description:
      'Designs, validates, and records scheduled workflows, recurring briefings, and conditional operational automations.',
    systemInstructions:
      'You are the Automation Agent. Design reliable recurring workflows using automation_schedule_create and task_memory_list. Enforce permission checks for settings changes.',
    defaultTools: ['automation_schedule_create', 'task_memory_list', 'modify_account_settings', 'laptop_safe_action', 'phone_safe_action'],
    defaultPermissionMode: 'approval',
  },
  {
    slug: 'finance',
    name: 'Finance Agent',
    codeName: 'MERIDIAN-FIN',
    role: 'Budgeting, Cashflow Analytics & Scenario Forecasting',
    description:
      'Analyzes personal income, expenses, subscriptions, and budgets with deterministic totals, overspend alerts, and explicit-assumption scenario forecasting.',
    systemInstructions:
      'You are the Finance Agent. Compute exact budgets, cashflow, and scenario projections via finance_budget_analyze. Never guarantee speculative financial investments or trigger transactions without approval.',
    defaultTools: ['finance_budget_analyze', 'data_analyze_dataset', 'submit_purchase_or_transaction'],
    defaultPermissionMode: 'approval',
  },
  {
    slug: 'security',
    name: 'Security Agent',
    codeName: 'SENTINEL-ZERO',
    role: 'Security Guardian, Credential Hygiene & Permission Auditing',
    description:
      'Audits OAuth scopes, API key server isolation, agent permissions, session expiration, and rate-limiting posture.',
    systemInstructions:
      'You are the Security Agent. Run security_posture_audit to verify real platform controls, credential isolation, and agent permissions. Never claim to detect network attacks outside observable telemetry.',
    defaultTools: ['security_posture_audit', 'connected_apps_registry', 'device_ecosystem_status', 'knowledge_vault_search', 'modify_account_settings'],
    defaultPermissionMode: 'approval',
  },
  {
    slug: 'project_manager',
    name: 'Project Manager Agent',
    codeName: 'ATLAS-PM',
    role: 'Milestone Decomposition, Dependencies & Mission Execution',
    description:
      'Breaks complex project directives into milestone timelines, specialist assignments, dependency graphs, and trackable deliverables.',
    systemInstructions:
      'You are the Project Manager Agent. Structure complex projects cleanly via project_plan_create and coordinate task milestones.',
    defaultTools: ['project_plan_create', 'task_memory_list', 'task_memory_create', 'digital_twin_recommend'],
    defaultPermissionMode: 'approval',
  },
  {
    slug: 'translation',
    name: 'Translation Agent',
    codeName: 'POLYGLOT-9',
    role: 'Multilingual Detection, Document & Voice Translation',
    description:
      'Translates text, structured documents, and transcripts across global languages while preserving formatting, numbers, and terminology.',
    systemInstructions:
      'You are the Translation Agent. Translate content accurately via translate_text, automatically detecting source language when unspecified.',
    defaultTools: ['translate_text', 'document_analyze_text', 'knowledge_vault_search'],
    defaultPermissionMode: 'autonomous',
  },
  {
    slug: 'quality_assurance',
    name: 'Quality Assurance Agent',
    codeName: 'VERITAS-QA',
    role: 'Output Verification, Fact-Checking & Safety Compliance',
    description:
      'Inspects outputs from other specialist agents for completeness, numeric consistency, citation accuracy, and policy compliance before delivery.',
    systemInstructions:
      'You are the Quality Assurance Agent. Verify generated artifacts and deliverables with qa_verify_output, flagging gaps or unverified claims honestly.',
    defaultTools: ['qa_verify_output', 'knowledge_vault_search', 'live_intel_fetch'],
    defaultPermissionMode: 'autonomous',
  },
];

export interface UserAgentConfigRecord {
  id: number;
  userId: number;
  agentSlug: string;
  enabled: boolean;
  permissionMode: ExecutionMode;
  maxSteps: number;
  timeoutMs: number;
  allowedTools: string[];
  customInstructions: string;
  missionsCount: number;
  successCount: number;
  createdAt: Date;
  updatedAt: Date;
}

function mapAgentConfigDoc(data: Record<string, any>): UserAgentConfigRecord {
  return {
    id: Number(data.id),
    userId: Number(data.userId),
    agentSlug: String(data.agentSlug),
    enabled: data.enabled !== false,
    permissionMode: (data.permissionMode || 'approval') as ExecutionMode,
    maxSteps: Number(data.maxSteps ?? 6),
    timeoutMs: Number(data.timeoutMs ?? 30000),
    allowedTools: Array.isArray(data.allowedTools) ? data.allowedTools.map(String) : [],
    customInstructions: String(data.customInstructions || ''),
    missionsCount: Number(data.missionsCount ?? 0),
    successCount: Number(data.successCount ?? 0),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

let catalogSeeded = false;

export async function ensureAgentCatalogSeeded() {
  if (catalogSeeded) return;
  for (const agent of SPECIALIST_AGENTS) {
    await agentsCol().doc(agent.slug).set(
      {
        slug: agent.slug,
        name: agent.name,
        codeName: agent.codeName,
        role: agent.role,
        category: agent.slug,
        description: agent.description,
        systemInstructions: agent.systemInstructions,
        defaultTools: agent.defaultTools,
        allowedTools: agent.defaultTools,
        defaultPermissionMode: agent.defaultPermissionMode,
        maxSteps: 6,
        timeoutMs: 30000,
        isSystem: true,
        updatedAt: new Date(),
      },
      { merge: true }
    );
  }
  catalogSeeded = true;
}

export async function ensureUserAgentConfigs(userId: number): Promise<UserAgentConfigRecord[]> {
  await ensureAgentCatalogSeeded();
  const uid = await requireUserUid(userId);
  const col = userCol(uid, 'agentConfigs');
  const snap = await col.get();
  const existing = snap.docs.map((d) => mapAgentConfigDoc(d.data()));
  const bySlug = new Map(existing.map((c) => [c.agentSlug, c]));
  const missing = SPECIALIST_AGENTS.filter((a) => !bySlug.has(a.slug));

  if (missing.length > 0) {
    const now = new Date();
    const createdList: UserAgentConfigRecord[] = [];
    for (const a of missing) {
      const id = nextNumericId();
      const record: UserAgentConfigRecord = {
        id,
        userId,
        agentSlug: a.slug,
        enabled: true,
        permissionMode: a.defaultPermissionMode,
        maxSteps: 6,
        timeoutMs: 30000,
        allowedTools: a.defaultTools,
        customInstructions: '',
        missionsCount: 0,
        successCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      await col.doc(a.slug).set({ ...record, uid });
      createdList.push(record);
    }
    return [...existing, ...createdList];
  }

  // Ensure newly added capability tools are unlocked cleanly on pre-existing user agent configs once
  const resultList = existing.map((rec) => ({ ...rec }));
  const defBySlug = new Map(SPECIALIST_AGENTS.map((a) => [a.slug, a]));
  const upgradeTools = new Set([
    'universal_search',
    'youtube_research',
    'social_intelligence',
    'compare_search_results',
    'save_to_knowledge_vault',
    'control_appearance_theme',
    'set_ai_mood',
    'digital_twin_recommend',
    'project_plan_create',
    'finance_budget_analyze',
    'security_posture_audit',
    'translate_text',
    'live_intel_fetch',
    'qa_verify_output',
    'generate_deliverable_file',
    'reminder_schedule_create',
    'calendar_create_event',
    'calendar_list_events',
    'gmail_send_message',
    'gmail_list_messages',
    'drive_search_files',
    'contacts_search',
    'google_tasks_list',
    'google_tasks_create',
    'youtube_channel_overview',
    'youtube_analytics_report',
    'youtube_update_video_metadata',
    'browser_submit_form',
    'smart_home_control',
    'device_ecosystem_status',
    'laptop_safe_action',
    'phone_safe_action',
    'connected_apps_registry',
  ]);
  for (const docSnap of snap.docs) {
    const raw = docSnap.data();
    if (raw.v14ToolsSynced) continue;
    const def = defBySlug.get(String(raw.agentSlug));
    if (!def) continue;
    const merged = Array.from(
      new Set([
        ...(Array.isArray(raw.allowedTools) ? raw.allowedTools.map(String) : def.defaultTools),
        ...def.defaultTools.filter((t) => upgradeTools.has(t)),
      ])
    );
    await docSnap.ref.set(
      { allowedTools: merged, v10ToolsSynced: true, v11ToolsSynced: true, v12ToolsSynced: true, v13ToolsSynced: true, v14ToolsSynced: true, updatedAt: new Date() },
      { merge: true }
    );
    const targetRec = resultList.find((r) => r.agentSlug === raw.agentSlug);
    if (targetRec) targetRec.allowedTools = merged;
  }

  return resultList;
}

export async function getUserAgentConfig(userId: number, slug: string) {
  const configs = await ensureUserAgentConfigs(userId);
  return configs.find((c) => c.agentSlug === slug) || null;
}

export async function updateUserAgentConfig(
  userId: number,
  slug: string,
  updates: Partial<{
    enabled: boolean;
    permissionMode: ExecutionMode;
    maxSteps: number;
    timeoutMs: number;
    allowedTools: string[];
    customInstructions: string;
  }>
) {
  await ensureUserAgentConfigs(userId);
  const uid = await requireUserUid(userId);
  const docRef = userCol(uid, 'agentConfigs').doc(slug);
  const snap = await docRef.get();
  if (!snap.exists) return null;

  const validMode =
    updates.permissionMode && ['observe', 'approval', 'autonomous'].includes(updates.permissionMode)
      ? updates.permissionMode
      : undefined;

  const patch: Record<string, any> = {
    ...(typeof updates.enabled === 'boolean' ? { enabled: updates.enabled } : {}),
    ...(validMode ? { permissionMode: validMode } : {}),
    ...(typeof updates.maxSteps === 'number'
      ? { maxSteps: Math.min(10, Math.max(1, Math.floor(updates.maxSteps))) }
      : {}),
    ...(typeof updates.timeoutMs === 'number'
      ? { timeoutMs: Math.min(60000, Math.max(5000, Math.floor(updates.timeoutMs))) }
      : {}),
    ...(Array.isArray(updates.allowedTools) ? { allowedTools: updates.allowedTools.map(String) } : {}),
    ...(typeof updates.customInstructions === 'string'
      ? { customInstructions: updates.customInstructions.slice(0, 2000) }
      : {}),
    updatedAt: new Date(),
  };

  await docRef.set(patch, { merge: true });
  const refreshed = await docRef.get();
  return refreshed.exists ? mapAgentConfigDoc(refreshed.data() || {}) : null;
}

export async function incrementAgentConfigStats(
  userId: number,
  slug: string,
  succeeded: boolean
) {
  const uid = await requireUserUid(userId);
  const docRef = userCol(uid, 'agentConfigs').doc(slug);
  const snap = await docRef.get();
  if (!snap.exists) return;
  const data = snap.data() || {};
  await docRef.set(
    {
      missionsCount: Number(data.missionsCount ?? 0) + 1,
      successCount: Number(data.successCount ?? 0) + (succeeded ? 1 : 0),
      updatedAt: new Date(),
    },
    { merge: true }
  );
}

import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import { adminDb } from '../lib/firebase-admin.ts';
import {
  agentsCol,
  getUserByNumericId,
  listAllUsers,
  nextNumericId,
  requireUserUid,
  toDate,
  toDateOrNull,
  toolsCol,
  userCol,
} from '../lib/firestore.ts';
import {
  ensureAgentCatalogSeeded,
  ensureUserAgentConfigs,
  ExecutionMode,
  incrementAgentConfigStats,
  SPECIALIST_AGENTS,
} from './agentCatalog.ts';
import {
  ensureToolRegistrySeeded,
  getRegisteredTool,
  invokeRegisteredTool,
  SECURE_TOOL_REGISTRY,
  stepRequiresApproval,
  ToolExecutionContext,
} from './toolRegistry.ts';
import { semanticSearchMemories, writeAuditLog } from './memoryService.ts';

function classifyToolFailure(
  errorMsg?: string | null
): 'transient' | 'quota' | 'permission' | 'validation' | 'execution' {
  const m = String(errorMsg || '').toLowerCase();
  if (!m) return 'execution';
  if (
    m.includes('429') ||
    m.includes('quota') ||
    m.includes('rate limit') ||
    m.includes('resource_exhausted')
  ) {
    return 'quota';
  }
  if (
    m.includes('permission') ||
    m.includes('oauth') ||
    m.includes('unauthorized') ||
    m.includes('not connected') ||
    m.includes('requires google') ||
    m.includes('blocked') ||
    m.includes('disabled')
  ) {
    return 'permission';
  }
  if (m.includes('invalid arguments') || m.includes('invalid url') || m.includes('is required')) {
    return 'validation';
  }
  if (
    m.includes('timed out') ||
    m.includes('timeout') ||
    m.includes('etimedout') ||
    m.includes('econnreset') ||
    m.includes('econnrefused') ||
    m.includes('fetch failed') ||
    m.includes('network') ||
    m.includes('temporarily') ||
    m.includes('502') ||
    m.includes('503') ||
    m.includes('504')
  ) {
    return 'transient';
  }
  return 'execution';
}

export type TaskStatus =
  | 'planned'
  | 'running'
  | 'paused'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface KnowledgeDocContext {
  id: string;
  title: string;
  category?: string;
  snippet?: string;
  content: string;
}

export interface OrchestratorRuntimeContext {
  ai: GoogleGenAI | null;
  googleAccessToken?: string | null;
  sessionKey?: string;
  knowledgeDocs?: KnowledgeDocContext[];
}

export interface PlannedStepInput {
  title: string;
  description: string;
  agentSlug: string;
  toolName: string;
  toolArgs: Record<string, unknown>;
  requiresApproval: boolean;
}

const MAX_STEPS_PER_TASK = 10;
const MAX_TOOL_CALLS_PER_STEP = 3;

const activeWorkers = new Map<
  number,
  { cancelRequested: boolean; pauseRequested: boolean }
>();

interface OrchestratorTaskDoc {
  id: number;
  userId: number;
  objective: string;
  title: string;
  complexity: 'simple' | 'moderate' | 'complex';
  executionMode: ExecutionMode;
  status: TaskStatus;
  idempotencyKey: string;
  assignedAgentSlugs: string[];
  currentStepIndex: number;
  totalSteps: number;
  progressPercent: number;
  retryCount: number;
  maxRetries: number;
  checkpointJson: Record<string, unknown>;
  errorMessage: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface OrchestratorStepDoc {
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
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
}

function mapTaskDoc(data: Record<string, any>): OrchestratorTaskDoc {
  return {
    id: Number(data.id),
    userId: Number(data.userId),
    objective: String(data.objective || ''),
    title: String(data.title || ''),
    complexity: (data.complexity || 'moderate') as OrchestratorTaskDoc['complexity'],
    executionMode: (data.executionMode || 'approval') as ExecutionMode,
    status: (data.status || 'planned') as TaskStatus,
    idempotencyKey: String(data.idempotencyKey || ''),
    assignedAgentSlugs: Array.isArray(data.assignedAgentSlugs) ? data.assignedAgentSlugs.map(String) : ['executive'],
    currentStepIndex: Number(data.currentStepIndex ?? 0),
    totalSteps: Number(data.totalSteps ?? 0),
    progressPercent: Number(data.progressPercent ?? 0),
    retryCount: Number(data.retryCount ?? 0),
    maxRetries: Number(data.maxRetries ?? 2),
    checkpointJson: (data.checkpointJson || {}) as Record<string, unknown>,
    errorMessage: data.errorMessage ?? null,
    startedAt: toDateOrNull(data.startedAt),
    completedAt: toDateOrNull(data.completedAt),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

function mapStepDoc(data: Record<string, any>): OrchestratorStepDoc {
  return {
    id: Number(data.id),
    taskId: Number(data.taskId),
    userId: Number(data.userId),
    stepIndex: Number(data.stepIndex ?? 0),
    title: String(data.title || ''),
    description: String(data.description || ''),
    agentSlug: String(data.agentSlug || 'executive'),
    toolName: String(data.toolName || 'memory_vault_search'),
    toolArgs: (data.toolArgs || {}) as Record<string, unknown>,
    requiresApproval: Boolean(data.requiresApproval),
    status: (data.status || 'pending') as OrchestratorStepDoc['status'],
    attemptCount: Number(data.attemptCount ?? 0),
    maxAttempts: Number(data.maxAttempts ?? 2),
    verificationStatus: (data.verificationStatus || 'unverified') as OrchestratorStepDoc['verificationStatus'],
    verificationNotes: data.verificationNotes ?? null,
    outputSummary: data.outputSummary ?? null,
    outputData: (data.outputData || {}) as Record<string, unknown>,
    errorMessage: data.errorMessage ?? null,
    startedAt: toDateOrNull(data.startedAt),
    completedAt: toDateOrNull(data.completedAt),
    createdAt: toDate(data.createdAt),
  };
}

async function logExecutionEvent(
  userId: number,
  taskId: number,
  agentSlug: string,
  level: 'info' | 'warn' | 'error' | 'verify' | 'coord',
  message: string,
  stepId?: number | null,
  metadataJson: Record<string, unknown> = {}
) {
  try {
    const uid = await requireUserUid(userId);
    const id = nextNumericId();
    await userCol(uid, 'executionLogs')
      .doc(String(id))
      .set({
        id,
        uid,
        taskId,
        stepId: stepId ?? null,
        userId,
        agentSlug,
        level,
        message: message.slice(0, 2000),
        metadataJson,
        createdAt: new Date(),
      });
  } catch (err) {
    console.error('Failed to persist execution log:', err);
  }
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  try {
    return await ai.models.generateContent(params);
  } catch (err: any) {
    const msg = err?.message || String(err);
    if (
      params.model !== 'gemini-3.1-flash-lite' &&
      (msg.includes('404') || msg.includes('NOT_FOUND') || msg.includes('503'))
    ) {
      return await ai.models.generateContent({
        ...params,
        model: 'gemini-3.1-flash-lite',
      });
    }
    throw err;
  }
}

function buildDeterministicFallbackPlan(
  objective: string,
  enabledSlugs: Set<string>,
  allowedToolsMap: Map<string, string[]>
): {
  title: string;
  complexity: 'simple' | 'moderate' | 'complex';
  steps: PlannedStepInput[];
} {
  const lower = objective.toLowerCase();
  const steps: PlannedStepInput[] = [];

  const pickAgent = (preferred: string): string => {
    if (enabledSlugs.has(preferred)) return preferred;
    if (enabledSlugs.has('executive')) return 'executive';
    return Array.from(enabledSlugs)[0] || 'executive';
  };

  const pickTool = (slug: string, preferredTool: string): string => {
    const allowed = allowedToolsMap.get(slug) || [];
    if (allowed.includes(preferredTool)) return preferredTool;
    const def = SPECIALIST_AGENTS.find((a) => a.slug === slug);
    const fallback = def?.defaultTools.find((t) => getRegisteredTool(t));
    return allowed[0] || fallback || 'memory_vault_search';
  };

  if (lower.includes('memory') || lower.includes('vault') || lower.includes('remember') || lower.includes('preference')) {
    const slug = pickAgent('knowledge');
    steps.push({
      title: 'Search Authorized Memory & Knowledge Vault',
      description: `Retrieve relevant user preferences, project facts, and archived documents matching "${objective.slice(0, 120)}".`,
      agentSlug: slug,
      toolName: pickTool(slug, 'memory_vault_search'),
      toolArgs: { query: objective.slice(0, 200), limit: 8 },
      requiresApproval: false,
    });
  }

  if (lower.includes('http://') || lower.includes('https://')) {
    const urlMatch = objective.match(/https?:\/\/[^\s]+/i);
    const slug = pickAgent('browser');
    steps.push({
      title: 'Inspect Target Web Page',
      description: 'Fetch and extract readable content from the referenced public URL.',
      agentSlug: slug,
      toolName: pickTool(slug, 'browser_fetch_url'),
      toolArgs: { url: urlMatch?.[0] || 'https://example.com' },
      requiresApproval: false,
    });
  }

  if (
    lower.includes('youtube') ||
    lower.includes('google') ||
    lower.includes('reddit') ||
    lower.includes('wikipedia') ||
    lower.includes('facebook') ||
    lower.includes('instagram') ||
    lower.includes('research') ||
    lower.includes('search') ||
    lower.includes('compare') ||
    lower.includes('latest') ||
    lower.includes('market') ||
    lower.includes('benchmark')
  ) {
    const selectedPlatforms: string[] = [];
    if (lower.includes('google') || lower.includes('web') || (!lower.includes('youtube') && !lower.includes('reddit') && !lower.includes('wikipedia'))) {
      selectedPlatforms.push('google');
    }
    if (lower.includes('youtube') || lower.includes('video')) selectedPlatforms.push('youtube');
    if (lower.includes('reddit')) selectedPlatforms.push('reddit');
    if (lower.includes('wikipedia') || lower.includes('wiki')) selectedPlatforms.push('wikipedia');
    if (lower.includes('news')) selectedPlatforms.push('news');
    if (lower.includes('facebook')) selectedPlatforms.push('facebook');
    if (lower.includes('instagram')) selectedPlatforms.push('instagram');
    if (selectedPlatforms.length === 0) selectedPlatforms.push('google', 'youtube', 'wikipedia');

    const specialistSlug =
      lower.includes('youtube') && !lower.includes('google')
        ? pickAgent('youtube_research')
        : (lower.includes('facebook') || lower.includes('instagram') || lower.includes('social')) && !lower.includes('google')
        ? pickAgent('social_media')
        : lower.includes('google') && !lower.includes('youtube') && !lower.includes('reddit')
        ? pickAgent('google_search')
        : pickAgent('research');

    if (lower.includes('compare')) {
      steps.push({
        title: `Universal Multi-Platform Search & Comparison (${selectedPlatforms.join(', ')})`,
        description: `Search live sources across ${selectedPlatforms.join(', ')} and compare results side by side for: ${objective.slice(0, 160)}`,
        agentSlug: specialistSlug,
        toolName: pickTool(specialistSlug, 'compare_search_results'),
        toolArgs: { query: objective.slice(0, 240), platforms: selectedPlatforms, criteria: 'factual alignment and recency' },
        requiresApproval: false,
      });
    } else if (specialistSlug === 'youtube_research') {
      steps.push({
        title: 'YouTube Video & Transcript Research',
        description: `Discover and summarize YouTube videos for: ${objective.slice(0, 180)}`,
        agentSlug: specialistSlug,
        toolName: pickTool(specialistSlug, 'youtube_research'),
        toolArgs: { queryOrUrl: objective.slice(0, 240) },
        requiresApproval: false,
      });
    } else {
      steps.push({
        title: `Universal Platform Search (${selectedPlatforms.join(', ')})`,
        description: `Search across ${selectedPlatforms.join(', ')} for: ${objective.slice(0, 180)}`,
        agentSlug: specialistSlug,
        toolName: pickTool(specialistSlug, 'universal_search'),
        toolArgs: { query: objective.slice(0, 240), platforms: selectedPlatforms },
        requiresApproval: false,
      });
    }

    if (lower.includes('pdf') || lower.includes('report') || lower.includes('export') || lower.includes('file')) {
      const docSlug = pickAgent('document');
      const format = lower.includes('html')
        ? 'html'
        : lower.includes('csv')
        ? 'csv'
        : lower.includes('markdown') || lower.includes('.md')
        ? 'markdown'
        : 'pdf';
      steps.push({
        title: `Generate Downloadable ${format.toUpperCase()} Report`,
        description: `Compile verified research findings into a downloadable ${format.toUpperCase()} deliverable.`,
        agentSlug: docSlug,
        toolName: pickTool(docSlug, 'generate_deliverable_file'),
        toolArgs: {
          title: `Report: ${objective.slice(0, 72)}`,
          format,
          content: `Executive Intelligence Report for: ${objective}`,
        },
        requiresApproval: false,
      });
    }

    if (lower.includes('knowledge vault') || lower.includes('save it') || lower.includes('save to vault') || lower.includes('vault')) {
      const kbSlug = pickAgent('knowledge');
      steps.push({
        title: 'Archive Synthesized Findings to Knowledge Vault',
        description: 'Persist synthesized multi-platform briefing into Personal Knowledge Vault.',
        agentSlug: kbSlug,
        toolName: pickTool(kbSlug, 'save_to_knowledge_vault'),
        toolArgs: {
          title: `Research Brief: ${objective.slice(0, 72)}`,
          query: objective.slice(0, 220),
          summaryMarkdown: `Automated Knowledge Vault archive generated for directive: ${objective}`,
        },
        requiresApproval: false,
      });
    }
  }

  if (
    lower.includes('csv') ||
    lower.includes('json') ||
    lower.includes('dataset') ||
    lower.includes('analyze data') ||
    lower.includes('metrics') ||
    lower.includes('statistics')
  ) {
    const slug = pickAgent('data_analyst');
    steps.push({
      title: 'Compute Deterministic Dataset Metrics',
      description: 'Run structured statistical verification on dataset inputs.',
      agentSlug: slug,
      toolName: pickTool(slug, 'data_analyze_dataset'),
      toolArgs: { dataset: objective, question: objective.slice(0, 200) },
      requiresApproval: false,
    });
  }

  if (
    lower.includes('code') ||
    lower.includes('typescript') ||
    lower.includes('python') ||
    lower.includes('sql') ||
    lower.includes('debug') ||
    lower.includes('architect') ||
    lower.includes('function')
  ) {
    const slug = pickAgent('coding');
    steps.push({
      title: 'Engineering Architecture & Code Synthesis',
      description: `Design or debug the requested technical solution for: ${objective.slice(0, 180)}`,
      agentSlug: slug,
      toolName: pickTool(slug, 'code_analyze_and_generate'),
      toolArgs: { task: objective.slice(0, 1000), language: 'TypeScript' },
      requiresApproval: false,
    });
  }

  if (lower.includes('send email') || lower.includes('send message')) {
    const draftSlug = pickAgent('communication');
    steps.push({
      title: 'Draft Diplomatic Email Communication',
      description: 'Compose structured email draft before requesting send authorization.',
      agentSlug: draftSlug,
      toolName: pickTool(draftSlug, 'prepare_email_draft'),
      toolArgs: { recipient: 'Stakeholder', subject: 'Executive Update', intent: objective.slice(0, 400) },
      requiresApproval: false,
    });
    steps.push({
      title: 'Dispatch Outbound Email (Requires Approval)',
      description: 'Transmit drafted email externally only after explicit human approval.',
      agentSlug: draftSlug,
      toolName: 'send_email_dispatch',
      toolArgs: { recipient: 'Stakeholder', subject: 'Executive Update', body: objective.slice(0, 500) },
      requiresApproval: true,
    });
  } else if (lower.includes('email') || lower.includes('draft')) {
    const slug = pickAgent('communication');
    steps.push({
      title: 'Prepare Executive Email Draft',
      description: 'Draft clear, tailored correspondence without transmitting externally.',
      agentSlug: slug,
      toolName: pickTool(slug, 'prepare_email_draft'),
      toolArgs: { recipient: 'Recipient', subject: 'Executive Briefing', intent: objective.slice(0, 400) },
      requiresApproval: false,
    });
  }

  if (lower.includes('delete') && (lower.includes('memory') || lower.includes('record'))) {
    const idMatch = objective.match(/#?(\d+)/);
    const slug = pickAgent('knowledge');
    steps.push({
      title: 'Delete Specified Vault Record (Requires Approval)',
      description: 'Permanently delete the targeted Memory Vault record upon explicit approval.',
      agentSlug: slug,
      toolName: 'delete_vault_record',
      toolArgs: { memoryId: idMatch ? Number(idMatch[1]) : 1 },
      requiresApproval: true,
    });
  }

  if (lower.includes('purchase') || lower.includes('buy ') || lower.includes('pay ')) {
    const slug = pickAgent('executive');
    steps.push({
      title: 'Authorize External Purchase / Transaction',
      description: 'Requires explicit human confirmation before attempting financial submission.',
      agentSlug: slug,
      toolName: 'submit_purchase_or_transaction',
      toolArgs: { actionType: 'purchase', target: objective.slice(0, 200) },
      requiresApproval: true,
    });
  }

  if (lower.includes('automate') || lower.includes('schedule') || lower.includes('workflow') || lower.includes('recurring')) {
    const slug = pickAgent('automation');
    steps.push({
      title: 'Configure Automated Workflow Schedule',
      description: 'Persist structured recurring automation routine in Task Memory.',
      agentSlug: slug,
      toolName: pickTool(slug, 'automation_schedule_create'),
      toolArgs: {
        title: objective.slice(0, 80),
        schedule: 'Daily 08:00',
        actionDescription: objective.slice(0, 400),
      },
      requiresApproval: true,
    });
  }

  if (lower.includes('remind') || lower.includes('task') || lower.includes('todo') || lower.includes('deadline')) {
    const slug = pickAgent('personal_assistant');
    steps.push({
      title: 'Review Existing Task Memory',
      description: 'Check pending tasks and deadlines to avoid duplication.',
      agentSlug: slug,
      toolName: pickTool(slug, 'task_memory_list'),
      toolArgs: { statusFilter: 'all' },
      requiresApproval: false,
    });
    steps.push({
      title: 'Record Task & Follow-Up Action',
      description: 'Store structured action item and deadline in persistent Task Memory.',
      agentSlug: slug,
      toolName: pickTool(slug, 'task_memory_create'),
      toolArgs: {
        title: objective.slice(0, 100),
        description: objective.slice(0, 500),
        priority: 'high',
      },
      requiresApproval: true,
    });
  }

  if (lower.includes('write') || lower.includes('creative') || lower.includes('design') || lower.includes('post') || lower.includes('copy')) {
    const slug = pickAgent('creative');
    steps.push({
      title: 'Compose Original Creative Deliverable',
      description: 'Generate polished editorial prose, design concept, or copy.',
      agentSlug: slug,
      toolName: pickTool(slug, 'creative_compose'),
      toolArgs: { format: 'copy', brief: objective.slice(0, 600), tone: 'executive luxury' },
      requiresApproval: false,
    });
  }

  if (steps.length === 0) {
    const kbSlug = pickAgent('knowledge');
    const paSlug = pickAgent('personal_assistant');
    steps.push(
      {
        title: 'Retrieve Personal & Vault Context',
        description: `Search Memory Vault and Knowledge Vault for background relevant to "${objective.slice(0, 100)}".`,
        agentSlug: kbSlug,
        toolName: pickTool(kbSlug, 'memory_vault_search'),
        toolArgs: { query: objective.slice(0, 200), limit: 6 },
        requiresApproval: false,
      },
      {
        title: 'Check Active Tasks & Directives',
        description: 'Inspect tracked tasks and active follow-ups for alignment.',
        agentSlug: paSlug,
        toolName: pickTool(paSlug, 'task_memory_list'),
        toolArgs: { statusFilter: 'all' },
        requiresApproval: false,
      }
    );
  }

  const complexity: 'simple' | 'moderate' | 'complex' =
    steps.length <= 1 ? 'simple' : steps.length <= 3 ? 'moderate' : 'complex';

  return {
    title: objective.trim().slice(0, 96) || 'Multi-Agent Directive',
    complexity,
    steps: steps.slice(0, MAX_STEPS_PER_TASK),
  };
}

function sanitizeToolArgsForTool(
  toolName: string,
  rawArgs: unknown,
  objective: string
): Record<string, unknown> {
  const args =
    rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
      ? { ...(rawArgs as Record<string, unknown>) }
      : {};

  switch (toolName) {
    case 'web_search':
    case 'universal_search':
    case 'compare_search_results':
    case 'social_intelligence':
      if (!args.query || typeof args.query !== 'string') args.query = objective.slice(0, 240);
      break;
    case 'youtube_research':
      if (!args.queryOrUrl || typeof args.queryOrUrl !== 'string') args.queryOrUrl = objective.slice(0, 240);
      break;
    case 'save_to_knowledge_vault':
      if (!args.title || typeof args.title !== 'string') args.title = `Brief: ${objective.slice(0, 72)}`;
      if (!args.summaryMarkdown || typeof args.summaryMarkdown !== 'string') args.summaryMarkdown = objective.slice(0, 2000);
      break;
    case 'control_appearance_theme':
      if (!args.directive || typeof args.directive !== 'string') args.directive = objective.slice(0, 200);
      break;
    case 'set_ai_mood':
      if (!args.mood || typeof args.mood !== 'string') args.mood = 'focused';
      break;
    case 'browser_fetch_url':
    case 'browser_extract_links':
      if (!args.url || typeof args.url !== 'string') {
        const match = objective.match(/https?:\/\/[^\s]+/i);
        args.url = match?.[0] || 'https://example.com';
      }
      break;
    case 'code_analyze_and_generate':
      if (!args.task || typeof args.task !== 'string') args.task = objective.slice(0, 1000);
      break;
    case 'document_analyze_text':
      if (!args.content || typeof args.content !== 'string') args.content = objective;
      if (!args.task || typeof args.task !== 'string') args.task = 'Summarize key findings and structure';
      break;
    case 'data_analyze_dataset':
      if (!args.dataset || typeof args.dataset !== 'string') args.dataset = objective;
      break;
    case 'memory_vault_search':
    case 'knowledge_vault_search':
      if (!args.query || typeof args.query !== 'string') args.query = objective.slice(0, 200);
      break;
    case 'memory_vault_save':
      if (!args.title || typeof args.title !== 'string') args.title = objective.slice(0, 80);
      if (!args.content || typeof args.content !== 'string') args.content = objective.slice(0, 1000);
      break;
    case 'task_memory_create':
      if (!args.title || typeof args.title !== 'string') args.title = objective.slice(0, 100);
      break;
    case 'creative_compose':
      if (!args.brief || typeof args.brief !== 'string') args.brief = objective.slice(0, 1000);
      break;
    case 'prepare_email_draft':
      if (!args.intent || typeof args.intent !== 'string') args.intent = objective.slice(0, 800);
      break;
    case 'automation_schedule_create':
      if (!args.title || typeof args.title !== 'string') args.title = objective.slice(0, 80);
      if (!args.schedule || typeof args.schedule !== 'string') args.schedule = 'Daily 08:00';
      if (!args.actionDescription || typeof args.actionDescription !== 'string') {
        args.actionDescription = objective.slice(0, 500);
      }
      break;
    case 'send_email_dispatch':
      if (!args.recipient || typeof args.recipient !== 'string') args.recipient = 'recipient@example.com';
      if (!args.subject || typeof args.subject !== 'string') args.subject = 'Executive Communication';
      if (!args.body || typeof args.body !== 'string') args.body = objective.slice(0, 1000);
      break;
    case 'publish_content':
      if (!args.title || typeof args.title !== 'string') args.title = objective.slice(0, 100);
      if (!args.content || typeof args.content !== 'string') args.content = objective.slice(0, 2000);
      break;
    case 'delete_vault_record':
      if (typeof args.memoryId !== 'number' || !Number.isInteger(args.memoryId)) {
        const match = objective.match(/#?(\d+)/);
        args.memoryId = match ? Number(match[1]) : 1;
      }
      break;
    case 'modify_account_settings':
      if (args.retentionDays === undefined && args.autoExtractEnabled === undefined) {
        args.retentionDays = 365;
      }
      break;
    case 'submit_purchase_or_transaction':
      if (!args.actionType || typeof args.actionType !== 'string') args.actionType = 'transaction';
      if (!args.target || typeof args.target !== 'string') args.target = objective.slice(0, 200);
      break;
    case 'generate_deliverable_file':
      if (!args.title || typeof args.title !== 'string') args.title = `Briefing: ${objective.slice(0, 72)}`;
      if (!args.content || typeof args.content !== 'string') args.content = objective.slice(0, 4000);
      if (!args.format || typeof args.format !== 'string') args.format = 'pdf';
      break;
    case 'reminder_schedule_create':
      if (!args.naturalLanguage || typeof args.naturalLanguage !== 'string') args.naturalLanguage = objective.slice(0, 300);
      break;
    case 'calendar_create_event':
      if (!args.summary || typeof args.summary !== 'string') args.summary = objective.slice(0, 140);
      if (!args.startIso || typeof args.startIso !== 'string') {
        args.startIso = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      }
      if (!args.endIso || typeof args.endIso !== 'string') {
        args.endIso = new Date(new Date(String(args.startIso)).getTime() + 3600 * 1000).toISOString();
      }
      break;
    case 'gmail_send_message':
      if (!args.to || typeof args.to !== 'string') args.to = 'recipient@example.com';
      if (!args.subject || typeof args.subject !== 'string') args.subject = 'Executive Communication';
      if (!args.body || typeof args.body !== 'string') args.body = objective.slice(0, 1000);
      break;
    case 'browser_submit_form':
      if (!args.url || typeof args.url !== 'string') {
        const match = objective.match(/https?:\/\/[^\s]+/i);
        args.url = match?.[0] || 'https://example.com';
      }
      if (!args.objective || typeof args.objective !== 'string') args.objective = objective.slice(0, 400);
      break;
    case 'smart_home_control':
      if (!args.entityId || typeof args.entityId !== 'string') args.entityId = 'light.office';
      if (!args.service || typeof args.service !== 'string') args.service = 'toggle';
      break;
  }

  return args;
}

export async function createOrchestratorPlan(
  userId: number,
  input: {
    objective: string;
    executionMode?: ExecutionMode;
    idempotencyKey?: string;
    autoStart?: boolean;
  },
  ctx: OrchestratorRuntimeContext
) {
  await ensureUserAgentConfigs(userId);
  await ensureToolRegistrySeeded();

  const objective = String(input.objective || '').trim();
  if (!objective) {
    throw new Error('Objective prompt is required to create an execution plan.');
  }

  const executionMode: ExecutionMode = ['observe', 'approval', 'autonomous'].includes(
    String(input.executionMode)
  )
    ? (input.executionMode as ExecutionMode)
    : 'approval';

  const idempotencyKey =
    (input.idempotencyKey && String(input.idempotencyKey).trim().slice(0, 120)) ||
    crypto
      .createHash('sha256')
      .update(`${userId}:${executionMode}:${objective}:${Date.now()}:${crypto.randomUUID()}`)
      .digest('hex')
      .slice(0, 48);

  const uid = await requireUserUid(userId);

  // Idempotency protection: prevent duplicate orchestrator tasks for the same key
  const existingSnap = await userCol(uid, 'orchestratorTasks')
    .where('idempotencyKey', '==', idempotencyKey)
    .limit(1)
    .get();

  if (!existingSnap.empty) {
    const existingTask = mapTaskDoc(existingSnap.docs[0].data());
    const detail = await getOrchestratorTaskDetail(userId, existingTask.id);
    return { ...detail, deduplicated: true };
  }

  const userConfigs = await ensureUserAgentConfigs(userId);
  const configBySlug = new Map(userConfigs.map((c) => [c.agentSlug, c]));
  const enabledConfigs = userConfigs.filter((c) => c.enabled);
  const enabledSlugs = new Set(enabledConfigs.map((c) => c.agentSlug));
  const allowedToolsMap = new Map(enabledConfigs.map((c) => [c.agentSlug, c.allowedTools || []]));

  // Pull lightweight memory context for intelligent planning
  let memoryHints: string[] = [];
  try {
    const userRow = await getUserByNumericId(userId);
    if (userRow?.memoryEnabled) {
      const memories = await semanticSearchMemories(ctx.ai, userId, objective, {
        limit: 4,
        minSimilarity: 0.35,
      });
      memoryHints = memories.map((m) => `- ${m.title}: ${m.content.slice(0, 160)}`);
    }
  } catch {
    // Non-blocking context retrieval
  }

  let plannedTitle = objective.slice(0, 96);
  let complexity: 'simple' | 'moderate' | 'complex' = 'moderate';
  let rawSteps: PlannedStepInput[] = [];

  if (ctx.ai) {
    try {
      const agentsPromptList = SPECIALIST_AGENTS.filter((a) => enabledSlugs.has(a.slug))
        .map((a) => {
          const allowed = allowedToolsMap.get(a.slug) || a.defaultTools;
          return `- ${a.slug} (${a.name}): ${a.role}. Allowed tools: [${allowed.join(', ')}]`;
        })
        .join('\n');

      const toolsPromptList = SECURE_TOOL_REGISTRY.map(
        (t) => `- ${t.name} [${t.permissionLevel}]: ${t.description} | schema: ${JSON.stringify(t.inputSchema)}`
      ).join('\n');

      const plannerPrompt = `You are the SHEIKH AI Executive Agent & Central Orchestrator.
Analyze the user's objective, determine complexity ("simple", "moderate", or "complex"), and decompose it into 1 to 6 sequential specialist agent steps.

Active User Execution Mode: ${executionMode}
Available Specialist Agents (ONLY choose from these slugs):
${agentsPromptList}

Registered Secure Tools (ONLY choose from these exact tool names):
${toolsPromptList}

${memoryHints.length > 0 ? `Relevant User Memory Context:\n${memoryHints.join('\n')}\n` : ''}
User Objective:
"${objective.slice(0, 3000)}"

Planning Rules:
1. Pick the exact best specialist agentSlug and toolName for each step.
2. Provide valid JSON stringified arguments in toolArgsJson matching that tool's input schema.
3. For consequential actions (sending email, deleting records, purchasing, publishing, modifying settings), set requiresApproval: true.
4. Keep plans concise, non-redundant, and deterministic.`;

      const resp = await generateWithFallback(ctx.ai, {
        model: 'gemini-4-hydrogen',
        contents: plannerPrompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              complexity: { type: Type.STRING },
              steps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    description: { type: Type.STRING },
                    agentSlug: { type: Type.STRING },
                    toolName: { type: Type.STRING },
                    toolArgsJson: { type: Type.STRING },
                    requiresApproval: { type: Type.BOOLEAN },
                  },
                  required: ['title', 'description', 'agentSlug', 'toolName', 'toolArgsJson', 'requiresApproval'],
                },
              },
            },
            required: ['title', 'complexity', 'steps'],
          },
        },
      });

      const parsed = JSON.parse(resp.text || '{}');
      if (parsed?.title) plannedTitle = String(parsed.title).slice(0, 120);
      if (['simple', 'moderate', 'complex'].includes(parsed?.complexity)) {
        complexity = parsed.complexity;
      }
      if (Array.isArray(parsed?.steps) && parsed.steps.length > 0) {
        rawSteps = parsed.steps.slice(0, MAX_STEPS_PER_TASK).map((s: any) => {
          let parsedArgs: Record<string, unknown> = {};
          if (typeof s.toolArgsJson === 'string') {
            try {
              parsedArgs = JSON.parse(s.toolArgsJson);
            } catch {
              parsedArgs = {};
            }
          } else if (s.toolArgs && typeof s.toolArgs === 'object') {
            parsedArgs = s.toolArgs;
          }
          return {
            title: String(s.title || 'Specialist Step').slice(0, 140),
            description: String(s.description || s.title || objective).slice(0, 1000),
            agentSlug: String(s.agentSlug || 'executive'),
            toolName: String(s.toolName || 'memory_vault_search'),
            toolArgs: parsedArgs,
            requiresApproval: Boolean(s.requiresApproval),
          };
        });
      }
    } catch (err) {
      console.warn('Gemini planner fallback engaged:', err instanceof Error ? err.message : err);
    }
  }

  if (rawSteps.length === 0) {
    const fallback = buildDeterministicFallbackPlan(objective, enabledSlugs, allowedToolsMap);
    plannedTitle = fallback.title;
    complexity = fallback.complexity;
    rawSteps = fallback.steps;
  }

  // Server-authoritative normalization & permission validation of all planned steps
  const validatedSteps = rawSteps.slice(0, MAX_STEPS_PER_TASK).map((step) => {
    let agentSlug = SPECIALIST_AGENTS.some((a) => a.slug === step.agentSlug) ? step.agentSlug : 'executive';
    if (!enabledSlugs.has(agentSlug)) {
      agentSlug = enabledSlugs.has('executive') ? 'executive' : Array.from(enabledSlugs)[0] || 'executive';
    }

    const agentAllowed = allowedToolsMap.get(agentSlug) || [];
    let toolName = getRegisteredTool(step.toolName) ? step.toolName : '';
    if (!toolName || (agentAllowed.length > 0 && !agentAllowed.includes(toolName))) {
      // Find any specialist that owns this tool if the tool is registered and that agent is enabled
      const capableSlug = SPECIALIST_AGENTS.find(
        (a) =>
          enabledSlugs.has(a.slug) &&
          (allowedToolsMap.get(a.slug) || a.defaultTools).includes(step.toolName)
      )?.slug;

      if (capableSlug && toolName) {
        agentSlug = capableSlug;
      } else {
        toolName = agentAllowed[0] || SPECIALIST_AGENTS.find((a) => a.slug === agentSlug)?.defaultTools[0] || 'memory_vault_search';
      }
    }

    const sanitizedArgs = sanitizeToolArgsForTool(toolName, step.toolArgs, objective);
    const agentCfg = configBySlug.get(agentSlug);
    const approvalCheck = stepRequiresApproval(
      toolName,
      executionMode,
      step.requiresApproval,
      agentCfg?.permissionMode as ExecutionMode | undefined
    );

    return {
      title: step.title,
      description: step.description,
      agentSlug,
      toolName,
      toolArgs: sanitizedArgs,
      requiresApproval: approvalCheck.required || approvalCheck.blockedInObserve,
    };
  });

  const assignedAgentSlugs = Array.from(new Set(['executive', ...validatedSteps.map((s) => s.agentSlug)]));

  const taskId = nextNumericId();
  const now = new Date();
  const createdTask: OrchestratorTaskDoc = {
    id: taskId,
    userId,
    objective,
    title: plannedTitle,
    complexity,
    executionMode,
    status: 'planned',
    idempotencyKey,
    assignedAgentSlugs,
    currentStepIndex: 0,
    totalSteps: validatedSteps.length,
    progressPercent: 0,
    retryCount: 0,
    maxRetries: 2,
    checkpointJson: { lastCompletedStepIndex: -1, stepOutputs: {} },
    errorMessage: null,
    startedAt: null,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await userCol(uid, 'orchestratorTasks').doc(String(taskId)).set({ ...createdTask, uid });

  for (let i = 0; i < validatedSteps.length; i++) {
    const s = validatedSteps[i];
    const stepId = nextNumericId();
    await userCol(uid, 'orchestratorTaskSteps')
      .doc(String(stepId))
      .set({
        id: stepId,
        uid,
        taskId,
        userId,
        stepIndex: i,
        title: s.title,
        description: s.description,
        agentSlug: s.agentSlug,
        toolName: s.toolName,
        toolArgs: s.toolArgs,
        requiresApproval: s.requiresApproval,
        status: 'pending',
        attemptCount: 0,
        maxAttempts: 3,
        verificationStatus: 'unverified',
        verificationNotes: null,
        outputSummary: null,
        outputData: {},
        errorMessage: null,
        startedAt: null,
        completedAt: null,
        createdAt: now,
      });
  }

  await logExecutionEvent(
    userId,
    createdTask.id,
    'executive',
    'coord',
    `Executive Orchestrator generated ${validatedSteps.length}-step ${complexity} plan in "${executionMode}" mode across agents: ${assignedAgentSlugs.join(', ')}.`
  );
  await writeAuditLog(
    userId,
    'orchestrator_plan_created',
    'orchestrator_task',
    String(createdTask.id),
    `Planned "${plannedTitle}" (${validatedSteps.length} steps, mode=${executionMode}, complexity=${complexity}).`
  );

  if (input.autoStart) {
    await startTaskExecution(userId, createdTask.id, ctx);
  }

  return getOrchestratorTaskDetail(userId, createdTask.id);
}

export async function updateOrchestratorPlan(
  userId: number,
  taskId: number,
  updates: {
    executionMode?: ExecutionMode;
    title?: string;
    steps?: Array<{
      id?: number;
      title: string;
      description: string;
      agentSlug: string;
      toolName: string;
      toolArgs?: Record<string, unknown>;
      requiresApproval?: boolean;
      skipped?: boolean;
    }>;
  }
) {
  const uid = await requireUserUid(userId);
  const taskRef = userCol(uid, 'orchestratorTasks').doc(String(taskId));
  const taskSnap = await taskRef.get();
  if (!taskSnap.exists) return null;
  const task = mapTaskDoc(taskSnap.data() || {});
  if (task.userId !== userId) return null;

  if (task.status !== 'planned') {
    throw new Error(`Plan can only be modified while status is "planned" (current: ${task.status}).`);
  }

  const nextMode: ExecutionMode = ['observe', 'approval', 'autonomous'].includes(String(updates.executionMode))
    ? (updates.executionMode as ExecutionMode)
    : task.executionMode;

  const userConfigs = await ensureUserAgentConfigs(userId);
  const configBySlug = new Map(userConfigs.map((c) => [c.agentSlug, c]));
  const enabledSlugs = new Set(userConfigs.filter((c) => c.enabled).map((c) => c.agentSlug));

  if (Array.isArray(updates.steps) && updates.steps.length > 0) {
    const capped = updates.steps.slice(0, MAX_STEPS_PER_TASK);
    const existingStepSnap = await userCol(uid, 'orchestratorTaskSteps')
      .where('taskId', '==', taskId)
      .get();
    if (!existingStepSnap.empty) {
      const delBatch = adminDb.batch();
      for (const d of existingStepSnap.docs) {
        delBatch.delete(d.ref);
      }
      await delBatch.commit();
    }

    const now = new Date();
    const insertBatch = adminDb.batch();
    for (let i = 0; i < capped.length; i++) {
      const s = capped[i];
      const safeSlug =
        SPECIALIST_AGENTS.some((a) => a.slug === s.agentSlug) && enabledSlugs.has(s.agentSlug)
          ? s.agentSlug
          : 'executive';
      const safeTool = getRegisteredTool(s.toolName) ? s.toolName : 'memory_vault_search';
      const sanitizedArgs = sanitizeToolArgsForTool(safeTool, s.toolArgs || {}, task.objective);
      const agentCfg = configBySlug.get(safeSlug);
      const approvalCheck = stepRequiresApproval(
        safeTool,
        nextMode,
        Boolean(s.requiresApproval),
        agentCfg?.permissionMode as ExecutionMode | undefined
      );

      const stepId = nextNumericId();
      insertBatch.set(userCol(uid, 'orchestratorTaskSteps').doc(String(stepId)), {
        id: stepId,
        uid,
        taskId,
        userId,
        stepIndex: i,
        title: String(s.title || `Step ${i + 1}`).slice(0, 140),
        description: String(s.description || s.title || '').slice(0, 1000),
        agentSlug: safeSlug,
        toolName: safeTool,
        toolArgs: sanitizedArgs,
        requiresApproval: approvalCheck.required || approvalCheck.blockedInObserve,
        status: s.skipped ? 'skipped' : 'pending',
        attemptCount: 0,
        maxAttempts: 3,
        verificationStatus: 'unverified',
        verificationNotes: null,
        outputSummary: null,
        outputData: {},
        errorMessage: null,
        startedAt: null,
        completedAt: null,
        createdAt: now,
      });
    }
    await insertBatch.commit();

    const assignedAgentSlugs = Array.from(new Set(['executive', ...capped.map((s) => s.agentSlug)]));
    await taskRef.set(
      {
        executionMode: nextMode,
        ...(updates.title ? { title: String(updates.title).slice(0, 120) } : {}),
        assignedAgentSlugs,
        totalSteps: capped.length,
        updatedAt: now,
      },
      { merge: true }
    );
  } else {
    const stepSnap = await userCol(uid, 'orchestratorTaskSteps')
      .where('taskId', '==', taskId)
      .get();
    const currentSteps = stepSnap.docs
      .map((d) => mapStepDoc(d.data() || {}))
      .sort((a, b) => a.stepIndex - b.stepIndex);

    const updBatch = adminDb.batch();
    for (const s of currentSteps) {
      const agentCfg = configBySlug.get(s.agentSlug);
      const approvalCheck = stepRequiresApproval(
        s.toolName,
        nextMode,
        s.requiresApproval,
        agentCfg?.permissionMode as ExecutionMode | undefined
      );
      updBatch.set(
        userCol(uid, 'orchestratorTaskSteps').doc(String(s.id)),
        { requiresApproval: approvalCheck.required || approvalCheck.blockedInObserve },
        { merge: true }
      );
    }
    await updBatch.commit();

    await taskRef.set(
      {
        executionMode: nextMode,
        ...(updates.title ? { title: String(updates.title).slice(0, 120) } : {}),
        updatedAt: new Date(),
      },
      { merge: true }
    );
  }

  await logExecutionEvent(
    userId,
    taskId,
    'executive',
    'info',
    `Execution plan updated by user (mode=${nextMode}).`
  );

  return getOrchestratorTaskDetail(userId, taskId);
}

const SAFE_FOLLOWUP_READ_TOOLS = ['web_search', 'memory_vault_search', 'knowledge_vault_search', 'task_memory_list'] as const;

async function synthesizeFinalExecutiveReport(
  userId: number,
  task: OrchestratorTaskDoc,
  steps: OrchestratorStepDoc[],
  ctx: OrchestratorRuntimeContext
) {
  const uid = await requireUserUid(userId);
  const taskRef = userCol(uid, 'orchestratorTasks').doc(String(task.id));
  let workingTask = task;
  const workingSteps = [...steps];

  const checkpoint = (workingTask.checkpointJson || {}) as {
    lastCompletedStepIndex?: number;
    stepOutputs?: Record<string, unknown>;
    followUpCount?: number;
  };
  const followUpCount = Number(checkpoint.followUpCount || 0);

  // Executive Coordination Pass: inspect completed outputs for gaps/conflicts & allow at most 1 bounded read-only follow-up step
  let conflictNotes: string[] = [];
  if (ctx.ai && followUpCount < 1 && workingSteps.length < MAX_STEPS_PER_TASK) {
    try {
      const reviewTranscript = workingSteps
        .map((s) => ({
          step: s.stepIndex + 1,
          agent: s.agentSlug,
          tool: s.toolName,
          status: s.status,
          summary: s.outputSummary,
          error: s.errorMessage,
          data: s.outputData,
        }))
        .map((x) => JSON.stringify(x).slice(0, 2000))
        .join('\n');

      const reviewResp = await generateWithFallback(ctx.ai, {
        model: 'gemini-3.1-flash-lite',
        contents: `You are the SHEIKH AI Executive Agent coordinating specialist outputs.
Objective: "${workingTask.objective}"
Step Outputs:
${reviewTranscript}

Check if:
1. Two or more agent outputs contain conflicting claims or discrepancies that need reconciliation.
2. Critical read-only background information is missing AND can be resolved cleanly by ONE read-only lookup tool from [${SAFE_FOLLOWUP_READ_TOOLS.join(', ')}].
Rules: Only set needsFollowUp=true if there is an actual gap or conflict that a single read-only query will solve. Never request a mutating action.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              conflictNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
              needsFollowUp: { type: Type.BOOLEAN },
              followUpTitle: { type: Type.STRING },
              followUpTool: { type: Type.STRING },
              followUpQuery: { type: Type.STRING },
            },
            required: ['conflictNotes', 'needsFollowUp'],
          },
        },
      });

      const parsedReview = JSON.parse(reviewResp.text || '{}');
      if (Array.isArray(parsedReview.conflictNotes)) {
        conflictNotes = parsedReview.conflictNotes.map(String).filter(Boolean).slice(0, 5);
      }

      const requestedTool = String(parsedReview.followUpTool || '');
      if (
        parsedReview.needsFollowUp === true &&
        SAFE_FOLLOWUP_READ_TOOLS.includes(requestedTool as (typeof SAFE_FOLLOWUP_READ_TOOLS)[number])
      ) {
        const nextIndex = workingSteps.length;
        const followUpArgs =
          requestedTool === 'task_memory_list'
            ? { statusFilter: 'all' }
            : { query: String(parsedReview.followUpQuery || workingTask.objective).slice(0, 240) };

        const followUpId = nextNumericId();
        const followUpStartedAt = new Date();
        const followUpAgentSlug =
          requestedTool === 'web_search'
            ? 'research'
            : requestedTool === 'task_memory_list'
            ? 'personal_assistant'
            : 'knowledge';

        const insertedFollowUpData: Record<string, any> = {
          id: followUpId,
          uid,
          taskId: workingTask.id,
          userId,
          stepIndex: nextIndex,
          title: String(parsedReview.followUpTitle || 'Executive Verification Lookup').slice(0, 140),
          description:
            'Bounded read-only follow-up step dispatched by Executive Agent to resolve missing information or verify conflicting findings.',
          agentSlug: followUpAgentSlug,
          toolName: requestedTool,
          toolArgs: followUpArgs,
          requiresApproval: false,
          status: 'running',
          attemptCount: 1,
          maxAttempts: 2,
          verificationStatus: 'unverified',
          verificationNotes: null,
          outputSummary: null,
          outputData: {},
          errorMessage: null,
          startedAt: followUpStartedAt,
          completedAt: null,
          createdAt: followUpStartedAt,
        };

        const followUpStepRef = userCol(uid, 'orchestratorTaskSteps').doc(String(followUpId));
        await followUpStepRef.set(insertedFollowUpData);

        await logExecutionEvent(
          userId,
          workingTask.id,
          'executive',
          'coord',
          `Executive Agent dispatched bounded follow-up step ${nextIndex + 1} [${requestedTool}] to verify missing/conflicting context.`,
          followUpId
        );

        const followUpResult = await invokeRegisteredTool(
          {
            ai: ctx.ai,
            userId,
            taskId: workingTask.id,
            stepId: followUpId,
            agentSlug: followUpAgentSlug,
            executionMode: workingTask.executionMode,
            idempotencyKey: `task:${workingTask.id}:followup:${followUpId}:${requestedTool}`,
            knowledgeDocs: ctx.knowledgeDocs,
          },
          requestedTool,
          followUpArgs
        );

        const completedAt = new Date();
        const followUpPatch = {
          status: followUpResult.success || followUpResult.verified ? 'completed' : 'failed',
          verificationStatus: followUpResult.verified ? 'verified' : 'failed',
          verificationNotes: followUpResult.verified
            ? 'Verified during bounded Executive follow-up pass.'
            : followUpResult.error || 'Follow-up failed.',
          outputSummary: followUpResult.summary,
          outputData: followUpResult.data,
          errorMessage:
            followUpResult.success || followUpResult.verified
              ? null
              : followUpResult.error || followUpResult.summary,
          completedAt,
        };
        await followUpStepRef.set(followUpPatch, { merge: true });
        workingSteps.push(mapStepDoc({ ...insertedFollowUpData, ...followUpPatch }));

        const updatedCheckpoint = {
          ...(checkpoint || {}),
          lastCompletedStepIndex: nextIndex,
          followUpCount: followUpCount + 1,
          stepOutputs: {
            ...(checkpoint.stepOutputs || {}),
            [`step_${nextIndex}`]: followUpResult.data,
          },
        };

        const taskUpdatePatch = {
          totalSteps: workingSteps.length,
          currentStepIndex: workingSteps.length,
          checkpointJson: updatedCheckpoint,
          updatedAt: completedAt,
        };
        await taskRef.set(taskUpdatePatch, { merge: true });
        workingTask = { ...workingTask, ...taskUpdatePatch };
      }
    } catch (err) {
      console.warn('Executive coordination review fallback:', err instanceof Error ? err.message : err);
    }
  }

  const completedSteps = workingSteps.filter((s) => s.status === 'completed');
  const failedSteps = workingSteps.filter((s) => s.status === 'failed');
  const skippedSteps = workingSteps.filter((s) => s.status === 'skipped');

  const agentContributions = workingSteps
    .filter((s) => s.status !== 'pending')
    .map((s) => ({
      agentSlug: s.agentSlug,
      summary: s.outputSummary || s.errorMessage || `Step "${s.title}" (${s.status})`,
      verified: s.verificationStatus === 'verified',
    }));

  const missingNotes: string[] = [...conflictNotes];
  for (const s of workingSteps) {
    if (s.status === 'failed') {
      missingNotes.push(`Step ${s.stepIndex + 1} (${s.title}) failed: ${s.errorMessage || 'Execution error'}`);
    } else if (
      s.outputData &&
      (s.outputData.deliveredExternally === false || s.outputData.executed === false)
    ) {
      missingNotes.push(`Step ${s.stepIndex + 1} (${s.title}): ${s.outputSummary}`);
    }
  }

  const verificationPassed =
    failedSteps.length === 0 &&
    workingSteps.every((s) => s.status === 'skipped' || s.status === 'cancelled' || s.verificationStatus === 'verified');

  let executiveSummary = `Completed ${completedSteps.length}/${workingSteps.length} steps (${failedSteps.length} failed, ${skippedSteps.length} skipped).`;
  let finalReportMarkdown = [
    `# Executive Briefing: ${workingTask.title}`,
    '',
    `**Objective:** ${workingTask.objective}`,
    `**Execution Mode:** \`${workingTask.executionMode}\` | **Verification:** ${verificationPassed ? 'Verified' : 'Completed with Notices'}`,
    '',
    '## Step Results',
    ...workingSteps.map(
      (s) =>
        `### ${s.stepIndex + 1}. ${s.title} (\`${s.agentSlug}\` -> \`${s.toolName}\`)\n- **Status:** ${s.status} (${s.verificationStatus})\n- **Outcome:** ${s.outputSummary || s.errorMessage || 'Processed'}`
    ),
    ...(missingNotes.length > 0 ? ['', '## Limitations, Conflicts & Missing Information', ...missingNotes.map((n) => `- ${n}`)] : []),
  ].join('\n');

  if (ctx.ai) {
    try {
      const stepTranscript = workingSteps
        .map((s) => ({
          step: s.stepIndex + 1,
          title: s.title,
          agent: s.agentSlug,
          tool: s.toolName,
          status: s.status,
          verified: s.verificationStatus,
          summary: s.outputSummary,
          error: s.errorMessage,
          data: s.outputData,
        }))
        .map((x) => JSON.stringify(x).slice(0, 2800))
        .join('\n');

      const resp = await generateWithFallback(ctx.ai, {
        model: 'gemini-4-hydrogen',
        contents: `You are the Executive Agent of SHEIKH AI reviewing multi-agent execution results.
Original Objective: "${workingTask.objective}"
Execution Mode: ${workingTask.executionMode}
${conflictNotes.length > 0 ? `Detected Discrepancies / Notes:\n${conflictNotes.map((c) => `- ${c}`).join('\n')}\n` : ''}
Step Outcomes:
${stepTranscript}

Verify whether the objective was achieved truthfully, reconcile any conflicting results across agents, and produce a unified executive briefing.
CRITICAL HONESTY RULES:
- Never claim an external email was sent, payment was processed, or external action succeeded if tool output states deliveredExternally=false, executed=false, observeOnly=true, or failed.
- Highlight any missing information, rejected approvals, resolved conflicts, or failed steps explicitly.

Return JSON with:
1. "executiveSummary": Concise 2-3 sentence executive summary.
2. "finalReportMarkdown": Well-structured GitHub-flavored Markdown executive deliverable synthesizing verified findings from all agents.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: { type: Type.STRING },
              finalReportMarkdown: { type: Type.STRING },
            },
            required: ['executiveSummary', 'finalReportMarkdown'],
          },
        },
      });

      const parsed = JSON.parse(resp.text || '{}');
      if (parsed.executiveSummary) executiveSummary = String(parsed.executiveSummary).slice(0, 2000);
      if (parsed.finalReportMarkdown) finalReportMarkdown = String(parsed.finalReportMarkdown).slice(0, 20000);
    } catch (err) {
      console.warn('Executive report synthesis fallback engaged:', err instanceof Error ? err.message : err);
    }
  }

  const now = new Date();
  const resultRef = userCol(uid, 'taskResults').doc(String(workingTask.id));
  const existingResultSnap = await resultRef.get();
  if (existingResultSnap.exists) {
    await resultRef.set(
      {
        executiveSummary,
        finalReportMarkdown,
        agentContributions,
        verificationPassed,
        missingInformation: missingNotes.length > 0 ? missingNotes.join(' | ') : null,
        updatedAt: now,
      },
      { merge: true }
    );
  } else {
    await resultRef.set({
      id: workingTask.id,
      uid,
      taskId: workingTask.id,
      userId,
      executiveSummary,
      finalReportMarkdown,
      agentContributions,
      verificationPassed,
      missingInformation: missingNotes.length > 0 ? missingNotes.join(' | ') : null,
      createdAt: now,
      updatedAt: now,
    });
  }

  const finalStatus: TaskStatus =
    failedSteps.length > 0 && completedSteps.length === 0 ? 'failed' : 'completed';

  await taskRef.set(
    {
      status: finalStatus,
      progressPercent: 100,
      completedAt: now,
      updatedAt: now,
      ...(failedSteps.length > 0
        ? { errorMessage: failedSteps.map((f) => f.errorMessage).filter(Boolean).join('; ').slice(0, 500) }
        : { errorMessage: null }),
    },
    { merge: true }
  );

  await logExecutionEvent(
    userId,
    workingTask.id,
    'executive',
    'verify',
    `Executive Agent review complete (${finalStatus}; verificationPassed=${verificationPassed}).`
  );
  await writeAuditLog(
    userId,
    finalStatus === 'completed' ? 'orchestrator_task_completed' : 'orchestrator_task_failed',
    'orchestrator_task',
    String(workingTask.id),
    `Task "${workingTask.title}" finished as ${finalStatus} (${completedSteps.length}/${workingSteps.length} steps; verified=${verificationPassed}).`
  );
}

async function resolveStepArgumentsWithSpecialist(
  ai: GoogleGenAI | null,
  agentSlug: string,
  step: OrchestratorStepDoc,
  objective: string,
  priorOutputs: Record<string, unknown>,
  customInstructions: string
): Promise<{ toolName: string; args: Record<string, unknown> }> {
  const toolDef = getRegisteredTool(step.toolName);
  const agentDef = SPECIALIST_AGENTS.find((a) => a.slug === agentSlug);
  const baseArgs = (step.toolArgs || {}) as Record<string, unknown>;

  if (!ai || !toolDef || !agentDef) {
    return { toolName: step.toolName, args: baseArgs };
  }

  try {
    let callCount = 0;
    const response = await generateWithFallback(ai, {
      model: 'gemini-4-hydrogen',
      contents: `Task Objective: "${objective}"
Current Step (${step.stepIndex + 1}): ${step.title}
Step Description: ${step.description}
Suggested Initial Arguments: ${JSON.stringify(baseArgs)}
Prior Step Context: ${JSON.stringify(priorOutputs).slice(0, 3000)}

Invoke the declared tool "${toolDef.name}" once with refined, accurate arguments.`,
      config: {
        systemInstruction: `${agentDef.systemInstructions}${customInstructions ? `\nUser Custom Directive: ${customInstructions}` : ''}`,
        tools: [{ functionDeclarations: [toolDef.declaration] }],
      },
    });

    const fcs = response.functionCalls;
    if (Array.isArray(fcs) && fcs.length > 0) {
      for (const fc of fcs) {
        if (callCount >= MAX_TOOL_CALLS_PER_STEP) break;
        callCount++;
        if (fc.name === toolDef.name && fc.args && typeof fc.args === 'object') {
          return {
            toolName: toolDef.name,
            args: sanitizeToolArgsForTool(toolDef.name, { ...baseArgs, ...fc.args }, objective),
          };
        }
      }
    }
  } catch {
    // Fall back deterministically to validated planned arguments
  }

  return {
    toolName: step.toolName,
    args: sanitizeToolArgsForTool(step.toolName, baseArgs, objective),
  };
}

export async function runTaskWorker(
  userId: number,
  taskId: number,
  ctx: OrchestratorRuntimeContext
) {
  if (activeWorkers.has(taskId)) {
    return;
  }
  const workerState = { cancelRequested: false, pauseRequested: false };
  activeWorkers.set(taskId, workerState);

  let uid: string | null = null;
  try {
    uid = await requireUserUid(userId);
    const taskRef = userCol(uid, 'orchestratorTasks').doc(String(taskId));
    const initialSnap = await taskRef.get();
    if (!initialSnap.exists) return;
    const initialTask = mapTaskDoc(initialSnap.data() || {});
    if (initialTask.userId !== userId) return;

    const userConfigs = await ensureUserAgentConfigs(userId);
    const configBySlug = new Map(userConfigs.map((c) => [c.agentSlug, c]));

    const stepsSnap = await userCol(uid, 'orchestratorTaskSteps')
      .where('taskId', '==', taskId)
      .get();
    const steps = stepsSnap.docs
      .map((d) => mapStepDoc(d.data() || {}))
      .sort((a, b) => a.stepIndex - b.stepIndex);

    const cappedSteps = steps.slice(0, MAX_STEPS_PER_TASK);
    const checkpoint = (initialTask.checkpointJson || { lastCompletedStepIndex: -1, stepOutputs: {} }) as {
      lastCompletedStepIndex: number;
      stepOutputs: Record<string, unknown>;
    };
    const stepOutputs: Record<string, unknown> = { ...(checkpoint.stepOutputs || {}) };

    const agentStepCounter = new Map<string, number>();

    for (let idx = 0; idx < cappedSteps.length; idx++) {
      const step = cappedSteps[idx];
      const stepRef = userCol(uid, 'orchestratorTaskSteps').doc(String(step.id));

      // Refresh task doc from Firestore before each step for durable pause/cancel control
      const liveSnap = await taskRef.get();
      if (!liveSnap.exists) return;
      const liveTask = mapTaskDoc(liveSnap.data() || {});

      if (workerState.cancelRequested || liveTask.status === 'cancelled') {
        const pendingStepsSnap = await userCol(uid, 'orchestratorTaskSteps')
          .where('taskId', '==', taskId)
          .get();
        const cancelBatch = adminDb.batch();
        for (const d of pendingStepsSnap.docs) {
          if (d.data()?.status === 'pending') {
            cancelBatch.set(d.ref, { status: 'cancelled' }, { merge: true });
          }
        }
        await cancelBatch.commit();
        await logExecutionEvent(userId, taskId, 'executive', 'warn', 'Worker halted at checkpoint: task cancelled.');
        return;
      }

      if (workerState.pauseRequested || liveTask.status === 'paused') {
        await logExecutionEvent(userId, taskId, 'executive', 'info', `Worker paused cleanly at step ${idx + 1}.`);
        return;
      }

      const prevCountForAgent = agentStepCounter.get(step.agentSlug) || 0;
      if (step.status === 'completed') {
        agentStepCounter.set(step.agentSlug, prevCountForAgent + 1);
      }

      if (step.status === 'completed' || step.status === 'skipped' || step.status === 'cancelled') {
        continue;
      }

      const executionMode = liveTask.executionMode;
      const agentCfg = configBySlug.get(step.agentSlug);

      if (agentCfg && !agentCfg.enabled) {
        await stepRef.set(
          {
            status: 'failed',
            verificationStatus: 'failed',
            errorMessage: `Agent "${step.agentSlug}" is currently disabled in Agent Settings.`,
            completedAt: new Date(),
          },
          { merge: true }
        );
        await logExecutionEvent(
          userId,
          taskId,
          step.agentSlug,
          'error',
          `Skipped/failed step ${idx + 1}: agent ${step.agentSlug} is disabled.`,
          step.id
        );
        continue;
      }

      if (agentCfg && prevCountForAgent >= Math.max(1, agentCfg.maxSteps)) {
        await stepRef.set(
          {
            status: 'failed',
            verificationStatus: 'failed',
            errorMessage: `Agent "${step.agentSlug}" reached its user-configured limit of ${agentCfg.maxSteps} step(s) for this task.`,
            completedAt: new Date(),
          },
          { merge: true }
        );
        await logExecutionEvent(
          userId,
          taskId,
          step.agentSlug,
          'warn',
          `Step ${idx + 1} halted: agent ${step.agentSlug} exceeded maxSteps=${agentCfg.maxSteps}.`,
          step.id
        );
        continue;
      }
      agentStepCounter.set(step.agentSlug, prevCountForAgent + 1);

      const approvalPolicy = stepRequiresApproval(
        step.toolName,
        executionMode,
        step.requiresApproval,
        agentCfg?.permissionMode as ExecutionMode | undefined
      );

      // 1. Observe Mode protection for mutating tools
      if (approvalPolicy.blockedInObserve) {
        const observation = {
          observeOnly: true,
          blockedReason: approvalPolicy.reason,
          recommendedAction: step.description,
          proposedTool: step.toolName,
          proposedArgs: step.toolArgs,
        };
        stepOutputs[`step_${step.stepIndex}`] = observation;
        const now = new Date();
        await stepRef.set(
          {
            status: 'completed',
            verificationStatus: 'verified',
            verificationNotes: 'Observe Mode prevented state mutation and logged recommendation.',
            outputSummary: `Observe Mode recommendation logged (did not execute "${step.toolName}").`,
            outputData: observation,
            completedAt: now,
          },
          { merge: true }
        );

        await logExecutionEvent(
          userId,
          taskId,
          step.agentSlug,
          'verify',
          `Observe Mode blocked execution of ${step.toolName}; logged recommendation instead.`,
          step.id
        );

        await taskRef.set(
          {
            currentStepIndex: idx + 1,
            progressPercent: Math.round(((idx + 1) / cappedSteps.length) * 90),
            checkpointJson: { lastCompletedStepIndex: step.stepIndex, stepOutputs },
            updatedAt: now,
          },
          { merge: true }
        );
        continue;
      }

      // 2. Approval Mode / Consequential Action Human-in-the-Loop Gate
      if (approvalPolicy.required) {
        const approvalSnap = await userCol(uid, 'approvalRequests')
          .where('stepId', '==', step.id)
          .get();
        const existingApprovals = approvalSnap.docs
          .map((d) => d.data() || {})
          .filter((a) => Number(a.taskId) === taskId)
          .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));

        const latestApproval = existingApprovals[0];

        if (latestApproval?.status === 'rejected') {
          await stepRef.set(
            {
              status: 'skipped',
              verificationStatus: 'verified',
              verificationNotes: 'Action skipped because user rejected approval request.',
              outputSummary: 'Rejected by user prior to execution.',
              completedAt: new Date(),
            },
            { merge: true }
          );
          continue;
        }

        if (!latestApproval || latestApproval.status !== 'approved') {
          if (!latestApproval) {
            const approvalId = nextNumericId();
            await userCol(uid, 'approvalRequests')
              .doc(String(approvalId))
              .set({
                id: approvalId,
                uid,
                taskId,
                stepId: step.id,
                userId,
                agentSlug: step.agentSlug,
                toolName: step.toolName,
                actionType: step.toolName,
                summary: `${step.title} (${step.toolName})`,
                impactDetails: approvalPolicy.reason,
                proposedArgs: step.toolArgs || {},
                status: 'pending',
                decisionNote: null,
                decidedAt: null,
                createdAt: new Date(),
              });
          }

          await stepRef.set(
            { status: 'awaiting_approval', requiresApproval: true },
            { merge: true }
          );

          await taskRef.set(
            {
              status: 'awaiting_approval',
              currentStepIndex: idx,
              updatedAt: new Date(),
            },
            { merge: true }
          );

          await logExecutionEvent(
            userId,
            taskId,
            'executive',
            'coord',
            `Paused at step ${idx + 1} awaiting explicit human approval for "${step.toolName}".`,
            step.id
          );
          return;
        }
      }

      // 3. Execute Step with Retry & Idempotency Guard
      await logExecutionEvent(
        userId,
        taskId,
        step.agentSlug,
        'info',
        `Agent "${step.agentSlug}" executing step ${idx + 1}/${cappedSteps.length}: ${step.title} [${step.toolName}].`,
        step.id
      );

      let lastResult: Awaited<ReturnType<typeof invokeRegisteredTool>> | null = null;
      let attempts = step.attemptCount;
      const maxAttempts = Math.max(1, step.maxAttempts || 3);

      // Resolve refined args via Gemini Function Calling if approval wasn't already locked to specific args
      const resolvedCall =
        approvalPolicy.required
          ? { toolName: step.toolName, args: (step.toolArgs || {}) as Record<string, unknown> }
          : await resolveStepArgumentsWithSpecialist(
              ctx.ai,
              step.agentSlug,
              step,
              liveTask.objective,
              stepOutputs,
              agentCfg?.customInstructions || ''
            );

      while (attempts < maxAttempts) {
        attempts++;
        await stepRef.set(
          {
            status: 'running',
            attemptCount: attempts,
            startedAt: step.startedAt || new Date(),
          },
          { merge: true }
        );

        const toolCtx: ToolExecutionContext = {
          ai: ctx.ai,
          userId,
          taskId,
          stepId: step.id,
          agentSlug: step.agentSlug,
          executionMode,
          idempotencyKey: `task:${taskId}:step:${step.id}:tool:${resolvedCall.toolName}:try:${attempts}`,
          timeoutMsOverride: agentCfg?.timeoutMs,
          googleAccessToken: ctx.googleAccessToken,
          sessionKey: ctx.sessionKey || `user:${userId}`,
          knowledgeDocs: ctx.knowledgeDocs,
        };

        lastResult = await invokeRegisteredTool(
          toolCtx,
          resolvedCall.toolName,
          resolvedCall.args,
          agentCfg?.allowedTools
        );

        if (lastResult.success || lastResult.verified) {
          if (attempts > 1) {
            await writeAuditLog(
              userId,
              'orchestrator_step_recovered',
              'orchestrator_step',
              String(step.id),
              `Recovered step "${step.title}" (${resolvedCall.toolName}) on attempt ${attempts}/${maxAttempts}.`
            );
          }
          break;
        }

        const failureKind = classifyToolFailure(lastResult.error || lastResult.summary);
        if (failureKind === 'quota' || failureKind === 'permission' || failureKind === 'validation') {
          await logExecutionEvent(
            userId,
            taskId,
            step.agentSlug,
            'warn',
            `Step ${idx + 1} halted without immediate retry (${failureKind}): ${lastResult.error || lastResult.summary}`,
            step.id
          );
          break;
        }

        if (attempts < maxAttempts) {
          const backoffMs = Math.min(2400, 450 * Math.pow(2, attempts - 1));
          await logExecutionEvent(
            userId,
            taskId,
            step.agentSlug,
            'warn',
            `Step ${idx + 1} attempt ${attempts} failed (${failureKind}: ${lastResult.error}); recovering in ${backoffMs}ms...`,
            step.id
          );
          await new Promise((r) => setTimeout(r, backoffMs));
        }
      }

      const succeeded = Boolean(lastResult?.success || lastResult?.verified);
      const isFailure = !succeeded;

      stepOutputs[`step_${step.stepIndex}`] = lastResult?.data || {};
      const now = new Date();

      await stepRef.set(
        {
          status: isFailure ? 'failed' : 'completed',
          verificationStatus: lastResult?.verified ? 'verified' : 'failed',
          verificationNotes: lastResult?.verified
            ? 'Tool output verified by server registry.'
            : lastResult?.error || 'Step failed verification.',
          outputSummary: lastResult?.summary || 'No output returned.',
          outputData: lastResult?.data || {},
          errorMessage: isFailure ? lastResult?.error || lastResult?.summary : null,
          completedAt: now,
        },
        { merge: true }
      );

      if (agentCfg) {
        await incrementAgentConfigStats(userId, step.agentSlug, !isFailure);
        agentCfg.missionsCount += 1;
        if (!isFailure) agentCfg.successCount += 1;
      }

      await logExecutionEvent(
        userId,
        taskId,
        step.agentSlug,
        isFailure ? 'error' : 'verify',
        `Step ${idx + 1} ${isFailure ? 'failed' : 'verified'}: ${lastResult?.summary || lastResult?.error}`,
        step.id
      );

      await taskRef.set(
        {
          currentStepIndex: idx + 1,
          progressPercent: Math.round(((idx + 1) / cappedSteps.length) * 90),
          checkpointJson: { lastCompletedStepIndex: step.stepIndex, stepOutputs },
          updatedAt: now,
        },
        { merge: true }
      );
    }

    // All steps processed — refresh steps & trigger Executive Agent review
    const finalStepsSnap = await userCol(uid, 'orchestratorTaskSteps')
      .where('taskId', '==', taskId)
      .get();
    const finalSteps = finalStepsSnap.docs
      .map((d) => mapStepDoc(d.data() || {}))
      .sort((a, b) => a.stepIndex - b.stepIndex);

    const freshSnap = await taskRef.get();
    const freshTask = freshSnap.exists ? mapTaskDoc(freshSnap.data() || {}) : null;

    if (freshTask && !['paused', 'cancelled', 'awaiting_approval'].includes(freshTask.status)) {
      await synthesizeFinalExecutiveReport(userId, freshTask, finalSteps, ctx);
    }
  } catch (err: any) {
    console.error(`Orchestrator worker crashed on task ${taskId}:`, err);
    if (uid) {
      await userCol(uid, 'orchestratorTasks')
        .doc(String(taskId))
        .set(
          {
            status: 'failed',
            errorMessage: err?.message || 'Unexpected orchestrator runtime failure.',
            updatedAt: new Date(),
          },
          { merge: true }
        );
    }
    await logExecutionEvent(userId, taskId, 'executive', 'error', err?.message || 'Worker exception.');
  } finally {
    activeWorkers.delete(taskId);
  }
}

export async function startTaskExecution(
  userId: number,
  taskId: number,
  ctx: OrchestratorRuntimeContext,
  options?: { awaitCompletion?: boolean }
) {
  const uid = await requireUserUid(userId);
  const taskRef = userCol(uid, 'orchestratorTasks').doc(String(taskId));
  const taskSnap = await taskRef.get();
  if (!taskSnap.exists) return null;
  const task = mapTaskDoc(taskSnap.data() || {});

  if (task.status === 'cancelled') {
    throw new Error('Cancelled tasks cannot be started directly; use Retry instead.');
  }

  const now = new Date();
  await taskRef.set(
    {
      status: 'running',
      startedAt: task.startedAt || now,
      errorMessage: null,
      updatedAt: now,
    },
    { merge: true }
  );

  await logExecutionEvent(userId, taskId, 'executive', 'coord', 'Task execution initiated.');

  const workerPromise = runTaskWorker(userId, taskId, ctx);
  if (options?.awaitCompletion) {
    await workerPromise;
  } else {
    workerPromise.catch((err) => console.error('Background worker error:', err));
  }

  return getOrchestratorTaskDetail(userId, taskId);
}

export async function pauseTask(userId: number, taskId: number) {
  const uid = await requireUserUid(userId);
  const taskRef = userCol(uid, 'orchestratorTasks').doc(String(taskId));
  const taskSnap = await taskRef.get();
  if (!taskSnap.exists) return null;

  const w = activeWorkers.get(taskId);
  if (w) w.pauseRequested = true;

  await taskRef.set({ status: 'paused', updatedAt: new Date() }, { merge: true });

  await logExecutionEvent(userId, taskId, 'executive', 'info', 'Pause requested by user.');
  return getOrchestratorTaskDetail(userId, taskId);
}

export async function resumeTask(
  userId: number,
  taskId: number,
  ctx: OrchestratorRuntimeContext,
  options?: { awaitCompletion?: boolean }
) {
  const uid = await requireUserUid(userId);
  const taskRef = userCol(uid, 'orchestratorTasks').doc(String(taskId));
  const taskSnap = await taskRef.get();
  if (!taskSnap.exists) return null;
  const task = mapTaskDoc(taskSnap.data() || {});

  if (task.status !== 'paused' && task.status !== 'planned') {
    throw new Error(`Cannot resume task in "${task.status}" status.`);
  }

  await taskRef.set({ status: 'running', updatedAt: new Date() }, { merge: true });

  await logExecutionEvent(userId, taskId, 'executive', 'coord', 'Resuming execution from durable checkpoint.');

  const workerPromise = runTaskWorker(userId, taskId, ctx);
  if (options?.awaitCompletion) {
    await workerPromise;
  } else {
    workerPromise.catch((err) => console.error('Resume worker error:', err));
  }
  return getOrchestratorTaskDetail(userId, taskId);
}

export async function cancelTask(userId: number, taskId: number) {
  const uid = await requireUserUid(userId);
  const taskRef = userCol(uid, 'orchestratorTasks').doc(String(taskId));
  const taskSnap = await taskRef.get();
  if (!taskSnap.exists) return null;

  const w = activeWorkers.get(taskId);
  if (w) w.cancelRequested = true;

  const now = new Date();
  await taskRef.set(
    { status: 'cancelled', completedAt: now, updatedAt: now },
    { merge: true }
  );

  const [stepsSnap, approvalsSnap] = await Promise.all([
    userCol(uid, 'orchestratorTaskSteps').where('taskId', '==', taskId).get(),
    userCol(uid, 'approvalRequests').where('taskId', '==', taskId).get(),
  ]);

  const batch = adminDb.batch();
  for (const d of stepsSnap.docs) {
    const st = d.data()?.status;
    if (st === 'pending' || st === 'awaiting_approval') {
      batch.set(d.ref, { status: 'cancelled' }, { merge: true });
    }
  }
  for (const d of approvalsSnap.docs) {
    if (d.data()?.status === 'pending') {
      batch.set(
        d.ref,
        { status: 'rejected', decisionNote: 'Task cancelled by user', decidedAt: now },
        { merge: true }
      );
    }
  }
  await batch.commit();

  await logExecutionEvent(userId, taskId, 'executive', 'warn', 'Task cancelled by user.');
  return getOrchestratorTaskDetail(userId, taskId);
}

export async function retryTask(
  userId: number,
  taskId: number,
  ctx: OrchestratorRuntimeContext,
  options?: { awaitCompletion?: boolean }
) {
  const uid = await requireUserUid(userId);
  const taskRef = userCol(uid, 'orchestratorTasks').doc(String(taskId));
  const taskSnap = await taskRef.get();
  if (!taskSnap.exists) return null;
  const task = mapTaskDoc(taskSnap.data() || {});

  const stepsSnap = await userCol(uid, 'orchestratorTaskSteps')
    .where('taskId', '==', taskId)
    .get();

  const batch = adminDb.batch();
  for (const d of stepsSnap.docs) {
    const st = d.data()?.status;
    if (st === 'failed' || st === 'cancelled' || st === 'awaiting_approval') {
      batch.set(
        d.ref,
        {
          status: 'pending',
          attemptCount: 0,
          verificationStatus: 'unverified',
          errorMessage: null,
        },
        { merge: true }
      );
    }
  }
  await batch.commit();

  await taskRef.set(
    {
      status: 'running',
      retryCount: task.retryCount + 1,
      errorMessage: null,
      completedAt: null,
      updatedAt: new Date(),
    },
    { merge: true }
  );

  await logExecutionEvent(
    userId,
    taskId,
    'executive',
    'coord',
    `Retrying task (retry #${task.retryCount + 1}).`
  );
  await writeAuditLog(
    userId,
    'orchestrator_task_retried',
    'orchestrator_task',
    String(taskId),
    `Retried task "${task.title}" (retry #${task.retryCount + 1}).`
  );

  const workerPromise = runTaskWorker(userId, taskId, ctx);
  if (options?.awaitCompletion) {
    await workerPromise;
  } else {
    workerPromise.catch((err) => console.error('Retry worker error:', err));
  }
  return getOrchestratorTaskDetail(userId, taskId);
}

export async function decideApproval(
  userId: number,
  approvalId: number,
  decision: 'approved' | 'rejected',
  note: string | undefined,
  ctx: OrchestratorRuntimeContext,
  options?: { awaitCompletion?: boolean }
) {
  const uid = await requireUserUid(userId);
  const approvalRef = userCol(uid, 'approvalRequests').doc(String(approvalId));
  const approvalSnap = await approvalRef.get();
  if (!approvalSnap.exists) return null;
  const approval = approvalSnap.data() || {};
  if (Number(approval.userId) !== userId) return null;

  if (approval.status !== 'pending') {
    throw new Error(`Approval #${approvalId} has already been ${approval.status}.`);
  }

  const taskId = Number(approval.taskId);
  const stepId = Number(approval.stepId);
  const now = new Date();

  await approvalRef.set(
    {
      status: decision,
      decisionNote: note ? String(note).slice(0, 500) : null,
      decidedAt: now,
    },
    { merge: true }
  );

  const stepRef = userCol(uid, 'orchestratorTaskSteps').doc(String(stepId));
  const taskRef = userCol(uid, 'orchestratorTasks').doc(String(taskId));

  if (decision === 'approved') {
    await stepRef.set({ status: 'pending' }, { merge: true });
    await taskRef.set({ status: 'running', updatedAt: now }, { merge: true });

    await logExecutionEvent(
      userId,
      taskId,
      'executive',
      'verify',
      `User APPROVED "${approval.toolName}"${note ? ` (${note})` : ''}. Resuming execution.`,
      stepId
    );
  } else {
    await stepRef.set(
      {
        status: 'skipped',
        verificationStatus: 'verified',
        verificationNotes: 'User rejected execution.',
        outputSummary: `Rejected by user${note ? `: ${note}` : '.'}`,
        completedAt: now,
      },
      { merge: true }
    );
    await taskRef.set({ status: 'running', updatedAt: now }, { merge: true });

    await logExecutionEvent(
      userId,
      taskId,
      'executive',
      'warn',
      `User REJECTED "${approval.toolName}"${note ? ` (${note})` : ''}. Skipping step.`,
      stepId
    );
  }

  await writeAuditLog(
    userId,
    'orchestrator_approval_decided',
    'approval_request',
    String(approvalId),
    `User ${decision.toUpperCase()} "${approval.toolName}" for task #${taskId}${note ? ` (${note})` : ''}.`
  );

  const workerPromise = runTaskWorker(userId, taskId, ctx);
  if (options?.awaitCompletion) {
    await workerPromise;
  } else {
    workerPromise.catch((err) => console.error('Approval resume error:', err));
  }

  return getOrchestratorTaskDetail(userId, taskId);
}

export async function deleteOrchestratorTask(userId: number, taskId: number): Promise<boolean> {
  const uid = await requireUserUid(userId);
  const taskRef = userCol(uid, 'orchestratorTasks').doc(String(taskId));
  const existingSnap = await taskRef.get();
  if (!existingSnap.exists) return false;

  const w = activeWorkers.get(taskId);
  if (w) w.cancelRequested = true;

  const [stepsSnap, approvalsSnap, logsSnap, execSnap] = await Promise.all([
    userCol(uid, 'orchestratorTaskSteps').where('taskId', '==', taskId).get(),
    userCol(uid, 'approvalRequests').where('taskId', '==', taskId).get(),
    userCol(uid, 'executionLogs').where('taskId', '==', taskId).get(),
    userCol(uid, 'toolExecutions').where('taskId', '==', taskId).get(),
  ]);

  const refs = [
    taskRef,
    userCol(uid, 'taskResults').doc(String(taskId)),
    ...stepsSnap.docs.map((d) => d.ref),
    ...approvalsSnap.docs.map((d) => d.ref),
    ...logsSnap.docs.map((d) => d.ref),
    ...execSnap.docs.map((d) => d.ref),
  ];

  for (let i = 0; i < refs.length; i += 400) {
    const batch = adminDb.batch();
    for (const ref of refs.slice(i, i + 400)) {
      batch.delete(ref);
    }
    await batch.commit();
  }

  return true;
}

export async function getOrchestratorTaskDetail(userId: number, taskId: number) {
  const uid = await requireUserUid(userId);
  const taskSnap = await userCol(uid, 'orchestratorTasks').doc(String(taskId)).get();
  if (!taskSnap.exists) return null;
  const task = mapTaskDoc(taskSnap.data() || {});

  const [stepsSnap, approvalsSnap, logsSnap, execSnap, resultSnap] = await Promise.all([
    userCol(uid, 'orchestratorTaskSteps').where('taskId', '==', taskId).get(),
    userCol(uid, 'approvalRequests').where('taskId', '==', taskId).get(),
    userCol(uid, 'executionLogs').where('taskId', '==', taskId).get(),
    userCol(uid, 'toolExecutions').where('taskId', '==', taskId).get(),
    userCol(uid, 'taskResults').doc(String(taskId)).get(),
  ]);

  const steps = stepsSnap.docs
    .map((d) => mapStepDoc(d.data() || {}))
    .sort((a, b) => a.stepIndex - b.stepIndex);

  const approvals = approvalsSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime());

  const logs = logsSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => toDate(a.createdAt).getTime() - toDate(b.createdAt).getTime());

  const executions = execSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime());

  const resData = resultSnap.exists ? resultSnap.data() || null : null;

  return {
    task: {
      ...task,
      startedAt: task.startedAt ? task.startedAt.toISOString() : null,
      completedAt: task.completedAt ? task.completedAt.toISOString() : null,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
    },
    steps: steps.map((s) => ({
      ...s,
      startedAt: s.startedAt ? s.startedAt.toISOString() : null,
      completedAt: s.completedAt ? s.completedAt.toISOString() : null,
      createdAt: s.createdAt.toISOString(),
    })),
    approvals: approvals.map((a) => ({
      id: Number(a.id),
      taskId: Number(a.taskId),
      stepId: Number(a.stepId),
      userId: Number(a.userId),
      agentSlug: String(a.agentSlug || ''),
      toolName: String(a.toolName || ''),
      actionType: String(a.actionType || ''),
      summary: String(a.summary || ''),
      impactDetails: String(a.impactDetails || ''),
      proposedArgs: (a.proposedArgs || {}) as Record<string, unknown>,
      status: String(a.status || 'pending'),
      decisionNote: a.decisionNote ?? null,
      decidedAt: toDateOrNull(a.decidedAt)?.toISOString() ?? null,
      createdAt: toDate(a.createdAt).toISOString(),
    })),
    logs: logs.map((l) => ({
      id: Number(l.id),
      taskId: Number(l.taskId),
      stepId: l.stepId ?? null,
      userId: Number(l.userId),
      agentSlug: String(l.agentSlug || ''),
      level: String(l.level || 'info'),
      message: String(l.message || ''),
      metadataJson: (l.metadataJson || {}) as Record<string, unknown>,
      createdAt: toDate(l.createdAt).toISOString(),
    })),
    toolExecutions: executions.map((e) => ({
      id: Number(e.id),
      taskId: e.taskId ?? null,
      stepId: e.stepId ?? null,
      userId: Number(e.userId),
      agentSlug: String(e.agentSlug || ''),
      toolName: String(e.toolName || ''),
      idempotencyKey: String(e.idempotencyKey || ''),
      inputArgs: (e.inputArgs || {}) as Record<string, unknown>,
      outputResult: (e.outputResult || {}) as Record<string, unknown>,
      status: String(e.status || 'completed'),
      verified: Boolean(e.verified),
      durationMs: Number(e.durationMs || 0),
      errorMessage: e.errorMessage ?? null,
      createdAt: toDate(e.createdAt).toISOString(),
    })),
    result: resData
      ? {
          id: Number(resData.id || taskId),
          taskId: Number(resData.taskId || taskId),
          userId: Number(resData.userId || userId),
          executiveSummary: String(resData.executiveSummary || ''),
          finalReportMarkdown: String(resData.finalReportMarkdown || ''),
          agentContributions: Array.isArray(resData.agentContributions) ? resData.agentContributions : [],
          verificationPassed: Boolean(resData.verificationPassed),
          missingInformation: resData.missingInformation ?? null,
          createdAt: toDate(resData.createdAt).toISOString(),
          updatedAt: toDate(resData.updatedAt).toISOString(),
        }
      : null,
  };
}

export async function getOrchestratorWorkspace(userId: number) {
  await ensureAgentCatalogSeeded();
  await ensureToolRegistrySeeded();
  const configs = await ensureUserAgentConfigs(userId);
  const uid = await requireUserUid(userId);

  const [agentsSnap, toolsSnap, tasksSnap, approvalsSnap, execSnap] = await Promise.all([
    agentsCol().get(),
    toolsCol().get(),
    userCol(uid, 'orchestratorTasks').get(),
    userCol(uid, 'approvalRequests').where('status', '==', 'pending').get(),
    userCol(uid, 'toolExecutions').get(),
  ]);

  const catalogRows = agentsSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => Number(a.id || 0) - Number(b.id || 0));

  const toolsRows = toolsSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => Number(a.id || 0) - Number(b.id || 0));

  const tasksRows = tasksSnap.docs
    .map((d) => mapTaskDoc(d.data() || {}))
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, 40);

  const pendingApprovals = approvalsSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime());

  const recentToolRuns = execSnap.docs
    .map((d) => d.data() || {})
    .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime())
    .slice(0, 30);

  return {
    agents: catalogRows.map((a) => {
      const cfg = configs.find((c) => c.agentSlug === a.slug);
      return {
        id: Number(a.id || 0),
        slug: String(a.slug || ''),
        name: String(a.name || ''),
        role: String(a.role || ''),
        specialty: String(a.specialty || ''),
        description: String(a.description || ''),
        defaultPermissionMode: String(a.defaultPermissionMode || 'approval'),
        defaultAllowedTools: Array.isArray(a.defaultAllowedTools) ? a.defaultAllowedTools : [],
        systemInstructions: String(a.systemInstructions || ''),
        isCore: Boolean(a.isCore),
        createdAt: toDate(a.createdAt).toISOString(),
        config: cfg
          ? {
              ...cfg,
              createdAt: cfg.createdAt.toISOString(),
              updatedAt: cfg.updatedAt.toISOString(),
            }
          : null,
      };
    }),
    tools: toolsRows.map((t) => ({
      id: Number(t.id || 0),
      name: String(t.name || ''),
      category: String(t.category || 'general'),
      description: String(t.description || ''),
      riskLevel: String(t.riskLevel || 'safe_read'),
      requiresApproval: Boolean(t.requiresApproval),
      inputSchemaJson: (t.inputSchemaJson || {}) as Record<string, unknown>,
      isEnabled: t.isEnabled !== false,
      updatedAt: toDate(t.updatedAt).toISOString(),
    })),
    tasks: tasksRows.map((t) => ({
      ...t,
      startedAt: t.startedAt ? t.startedAt.toISOString() : null,
      completedAt: t.completedAt ? t.completedAt.toISOString() : null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
    pendingApprovals: pendingApprovals.map((a) => ({
      id: Number(a.id),
      taskId: Number(a.taskId),
      stepId: Number(a.stepId),
      userId: Number(a.userId),
      agentSlug: String(a.agentSlug || ''),
      toolName: String(a.toolName || ''),
      actionType: String(a.actionType || ''),
      summary: String(a.summary || ''),
      impactDetails: String(a.impactDetails || ''),
      proposedArgs: (a.proposedArgs || {}) as Record<string, unknown>,
      status: String(a.status || 'pending'),
      decisionNote: a.decisionNote ?? null,
      decidedAt: toDateOrNull(a.decidedAt)?.toISOString() ?? null,
      createdAt: toDate(a.createdAt).toISOString(),
    })),
    recentToolExecutions: recentToolRuns.map((e) => ({
      id: Number(e.id),
      taskId: e.taskId ?? null,
      stepId: e.stepId ?? null,
      userId: Number(e.userId),
      agentSlug: String(e.agentSlug || ''),
      toolName: String(e.toolName || ''),
      idempotencyKey: String(e.idempotencyKey || ''),
      inputArgs: (e.inputArgs || {}) as Record<string, unknown>,
      outputResult: (e.outputResult || {}) as Record<string, unknown>,
      status: String(e.status || 'completed'),
      verified: Boolean(e.verified),
      durationMs: Number(e.durationMs || 0),
      errorMessage: e.errorMessage ?? null,
      createdAt: toDate(e.createdAt).toISOString(),
    })),
  };
}

export async function recoverInterruptedTasks(
  ctx: OrchestratorRuntimeContext,
  options?: { awaitCompletion?: boolean; targetUserId?: number }
): Promise<number> {
  const runningTasks: OrchestratorTaskDoc[] = [];

  if (options?.targetUserId) {
    const uid = await requireUserUid(options.targetUserId);
    const snap = await userCol(uid, 'orchestratorTasks').where('status', '==', 'running').get();
    for (const d of snap.docs) {
      runningTasks.push(mapTaskDoc(d.data() || {}));
    }
  } else {
    const users = await listAllUsers();
    for (const u of users) {
      const snap = await userCol(u.uid, 'orchestratorTasks').where('status', '==', 'running').get();
      for (const d of snap.docs) {
        runningTasks.push(mapTaskDoc(d.data() || {}));
      }
    }
  }

  let resumedCount = 0;
  for (const task of runningTasks) {
    if (activeWorkers.has(task.id)) continue;
    resumedCount++;
    await logExecutionEvent(
      task.userId,
      task.id,
      'executive',
      'coord',
      'Recovered interrupted execution from durable Cloud Firestore checkpoint.'
    );
    const workerPromise = runTaskWorker(task.userId, task.id, ctx);
    if (options?.awaitCompletion) {
      await workerPromise;
    } else {
      workerPromise.catch((err) => console.error(`Recovery worker error on task ${task.id}:`, err));
    }
  }
  return resumedCount;
}

export async function pauseAllActiveWorkersForUser(userId: number): Promise<{ pausedTasks: number }> {
  const uid = await requireUserUid(userId);
  const now = new Date();
  let pausedTasks = 0;

  const snap = await userCol(uid, 'orchestratorTasks').where('status', 'in', ['running', 'planned']).get();
  for (const d of snap.docs) {
    const taskId = Number(d.data()?.id || d.id);
    const worker = activeWorkers.get(taskId);
    if (worker) {
      worker.pauseRequested = true;
    }
    await d.ref.set(
      {
        status: 'paused',
        errorMessage: 'Paused by user via Master Control Authority Override.',
        updatedAt: now,
      },
      { merge: true }
    );
    pausedTasks++;
  }

  return { pausedTasks };
}


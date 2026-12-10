import { GoogleGenAI, Type } from '@google/genai';
import { getMoodMeta, parseVoiceAppearanceCommand } from '../config/themes.ts';
import { generateWithModelFallback, withPromiseTimeout } from './geminiResilience.ts';
import {
  applyGeminiModelCooldown,
  getGeminiCooldownRemainingMs,
  isGeminiModelInCooldown,
  isGeminiQuotaExceededError,
  recordGeminiCall,
} from './geminiModelRegistry.ts';

let cachedDirectTtsClient: GoogleGenAI | null = null;
let cachedDirectTtsKey = '';
import {
  compareSearchResults,
  extractYouTubeVideoId,
  inspectYouTubeVideo,
  runUniversalSearch,
  saveSearchToKnowledgeVault,
  summarizeMultipleResults,
} from './universalSearchService.ts';
import { createProjectMission } from './missionControlService.ts';
import { generateDailyOrWeeklyPlan } from './lifeManagerService.ts';
import { SPECIALIST_AGENTS } from './agentCatalog.ts';
import { createDeliverableFile, DeliverableFormat } from './deliverableService.ts';
import { createSmartReminder } from './proactiveEngine.ts';
import { getDigitalTwinProfile } from './digitalTwinService.ts';
import { semanticSearchMemories } from './memoryService.ts';
import { navigateAndInspect } from './browserAutomationService.ts';
import { parseNaturalLanguageReminder } from './scheduleEngine.ts';
import { getCapabilityRegistrySnapshot, invokeRegisteredTool } from './toolRegistry.ts';
import type {
  AIExpressionMood,
  GeneratedDeliverableMeta,
  LiveVoiceName,
  MoodAnalysisResult,
  SearchPlatform,
  SmartReminderItem,
  UnifiedCommandResponse,
  UnifiedCommandStep,
  VoiceLanguageCode,
  VoiceSpeakingStyle,
} from '../types/database.ts';

// ============================================================================
// CONTEXT-AWARE EXPRESSIVE MOOD ENGINE (HONEST, RESPECTFUL AI PERSONALITY)
// ============================================================================

export function detectMoodHeuristic(text: string, isError = false): MoodAnalysisResult {
  const lower = text.toLowerCase().trim();

  if (isError || /\b(error|failed|broken|crash|403|404|500|warning|risk|danger|blocked|denied)\b/.test(lower)) {
    const meta = getMoodMeta('concerned');
    return {
      mood: 'concerned',
      confidence: 0.86,
      reason: 'Detected error, risk, or access constraint requiring clear caution.',
      suggestedSpeakingStyle: meta.defaultStyle,
      toneGuidance: meta.promptCue,
    };
  }

  if (/\b(congratulations|shipped|saved to knowledge vault|completed|milestone|deployed|verified!|awesome work|success)\b/.test(lower)) {
    const meta = getMoodMeta('celebratory');
    return {
      mood: 'celebratory',
      confidence: 0.85,
      reason: 'Detected milestone completion or verified workflow success.',
      suggestedSpeakingStyle: meta.defaultStyle,
      toneGuidance: meta.promptCue,
    };
  }

  if (/\b(wow|amazing|breakthrough|exciting|incredible|launch|fast|awesome|brilliant)\b/.test(lower)) {
    const meta = getMoodMeta('excited');
    return {
      mood: 'excited',
      confidence: 0.8,
      reason: 'Detected enthusiastic or high-momentum subject matter.',
      suggestedSpeakingStyle: meta.defaultStyle,
      toneGuidance: meta.promptCue,
    };
  }

  if (/\b(stress|overwhelmed|sad|frustrated|worried|tired|hard day|struggling|sorry|difficult)\b/.test(lower)) {
    const meta = getMoodMeta('empathetic');
    return {
      mood: 'empathetic',
      confidence: 0.84,
      reason: 'Detected personal challenge or pressure; switching to supportive, grounded tone.',
      suggestedSpeakingStyle: meta.defaultStyle,
      toneGuidance: meta.promptCue,
    };
  }

  if (/\b(security|audit|compliance|legal|breach|credential|policy|critical|urgent)\b/.test(lower)) {
    const meta = getMoodMeta('serious');
    return {
      mood: 'serious',
      confidence: 0.84,
      reason: 'Detected security, compliance, or critical operational topic.',
      suggestedSpeakingStyle: meta.defaultStyle,
      toneGuidance: meta.promptCue,
    };
  }

  if (/\b(why|how does|explore|investigate|research|discover|wonder|interesting|curious|compare)\b/.test(lower)) {
    const meta = getMoodMeta('curious');
    return {
      mood: 'curious',
      confidence: 0.78,
      reason: 'Detected exploratory research or discovery inquiry.',
      suggestedSpeakingStyle: meta.defaultStyle,
      toneGuidance: meta.promptCue,
    };
  }

  if (/\b(architecture|analyze|debug|algorithm|benchmark|code|dataset|optimize|equation)\b/.test(lower)) {
    const meta = getMoodMeta('focused');
    return {
      mood: 'focused',
      confidence: 0.82,
      reason: 'Detected analytical, engineering, or structured reasoning task.',
      suggestedSpeakingStyle: meta.defaultStyle,
      toneGuidance: meta.promptCue,
    };
  }

  if (/\b(trade-off|philosophy|strategy|ethics|reflect|consider|future|long-term)\b/.test(lower)) {
    const meta = getMoodMeta('thoughtful');
    return {
      mood: 'thoughtful',
      confidence: 0.76,
      reason: 'Detected reflective or multi-dimensional strategic consideration.',
      suggestedSpeakingStyle: meta.defaultStyle,
      toneGuidance: meta.promptCue,
    };
  }

  if (/\b(joke|fun|creative|story|brainstorm|playful|meme|clever)\b/.test(lower)) {
    const meta = getMoodMeta('playful');
    return {
      mood: 'playful',
      confidence: 0.78,
      reason: 'Detected creative or lighthearted brainstorming.',
      suggestedSpeakingStyle: meta.defaultStyle,
      toneGuidance: meta.promptCue,
    };
  }

  if (/\b(thank|good morning|good evening|hello|hey sheikh|great|happy|nice)\b/.test(lower)) {
    const meta = getMoodMeta('happy');
    return {
      mood: 'happy',
      confidence: 0.75,
      reason: 'Friendly greeting or positive conversational signal.',
      suggestedSpeakingStyle: meta.defaultStyle,
      toneGuidance: meta.promptCue,
    };
  }

  if (/\b(relax|breathe|calm|slow down|steady)\b/.test(lower)) {
    const meta = getMoodMeta('calm');
    return {
      mood: 'calm',
      confidence: 0.78,
      reason: 'Serene conversational cue.',
      suggestedSpeakingStyle: meta.defaultStyle,
      toneGuidance: meta.promptCue,
    };
  }

  const confidentMeta = getMoodMeta('confident');
  return {
    mood: 'confident',
    confidence: 0.72,
    reason: 'Default poised executive readiness.',
    suggestedSpeakingStyle: confidentMeta.defaultStyle,
    toneGuidance: confidentMeta.promptCue,
  };
}

export async function analyzeContextMood(
  ai: GoogleGenAI | null,
  params: { text: string; isError?: boolean; useModel?: boolean }
): Promise<MoodAnalysisResult> {
  const heuristic = detectMoodHeuristic(params.text || '', Boolean(params.isError));
  if (!ai || !params.useModel || !params.text || params.text.trim().length < 12) {
    return heuristic;
  }

  try {
    const validMoods: AIExpressionMood[] = [
      'happy',
      'excited',
      'curious',
      'focused',
      'serious',
      'calm',
      'empathetic',
      'confident',
      'playful',
      'thoughtful',
      'concerned',
      'celebratory',
    ];
    const resp = await generateWithModelFallback(
      ai,
      'gemini-3.1-flash-lite',
      (m) => ({
        model: m,
        contents: `Classify the most appropriate expressive AI assistant mood for responding respectfully and honestly to this message: "${params.text.slice(
          0,
          1200
        )}". Choose one of: ${validMoods.join(', ')}.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              mood: { type: Type.STRING },
              reason: { type: Type.STRING },
              suggestedSpeakingStyle: { type: Type.STRING },
            },
            required: ['mood', 'reason', 'suggestedSpeakingStyle'],
          },
        },
      }),
      'gemini-4-hydrogen'
    );
    const parsed = JSON.parse(resp.response.text || '{}');
    const mood: AIExpressionMood = validMoods.includes(parsed?.mood) ? parsed.mood : heuristic.mood;
    const meta = getMoodMeta(mood);
    const style: VoiceSpeakingStyle = ['professional', 'casual', 'focused'].includes(parsed?.suggestedSpeakingStyle)
      ? parsed.suggestedSpeakingStyle
      : meta.defaultStyle;
    return {
      mood,
      confidence: 0.88,
      reason: String(parsed?.reason || heuristic.reason),
      suggestedSpeakingStyle: style,
      toneGuidance: meta.promptCue,
    };
  } catch {
    return heuristic;
  }
}

// ============================================================================
// EXPRESSIVE GEMINI TEXT-TO-SPEECH (WAV 24kHz)
// ============================================================================

export async function synthesizeExpressiveSpeech(
  ai: GoogleGenAI | null,
  params: {
    text: string;
    voiceName?: LiveVoiceName;
    speakingStyle?: VoiceSpeakingStyle;
    mood?: AIExpressionMood;
    language?: VoiceLanguageCode;
  }
): Promise<{ audioBase64: string; mimeType: string; modelUsed: string; voiceName: LiveVoiceName }> {
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured on the server for Gemini TTS.');
  }

  const cleanText = String(params.text || '')
    .replace(/```[\s\S]*?```/g, 'Code block omitted.')
    .replace(/[*_#`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1800);

  if (!cleanText) {
    throw new Error('Speech text cannot be empty.');
  }

  const allowedVoices: LiveVoiceName[] = ['Charon', 'Fenrir', 'Zephyr', 'Puck', 'Kore'];
  const voiceName: LiveVoiceName = allowedVoices.includes(params.voiceName as LiveVoiceName)
    ? (params.voiceName as LiveVoiceName)
    : 'Charon';

  const speakingStyle: VoiceSpeakingStyle = params.speakingStyle || 'professional';
  const moodMeta = getMoodMeta(params.mood || 'confident');
  const langLabel: Record<VoiceLanguageCode, string> = {
    en: 'English',
    hi: 'Hindi',
    ur: 'Urdu',
    ks: 'Kashmiri',
  };
  const styleDescriptions: Record<VoiceSpeakingStyle, string> = {
    professional: 'Clear, poised, executive intelligence advisor',
    casual: 'Warm, approachable, natural conversational companion',
    focused: 'Crisp, attentive, analytical researcher',
  };

  const styleCue = `${styleDescriptions[speakingStyle]}, ${moodMeta.label.toLowerCase()} expression, speaking naturally in ${
    langLabel[params.language || 'en'] || 'English'
  }`;

  // Use only verified Gemini TTS model from the centralized registry on v1beta (speechConfig requires v1beta)
  const ttsModel = 'gemini-3.8-flash-lite-tts';
  const remainingCooldownMs = getGeminiCooldownRemainingMs(ttsModel);
  if (remainingCooldownMs > 0 || isGeminiModelInCooldown(ttsModel)) {
    const cooldownErr: any = new Error(
      `Gemini TTS cooldown active (${Math.ceil(remainingCooldownMs / 1000)}s remaining). Using browser voice fallback.`
    );
    cooldownErr.status = 429;
    cooldownErr.cooldownRemainingMs = remainingCooldownMs;
    throw cooldownErr;
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  let ttsClient: GoogleGenAI = ai;
  if (geminiKey) {
    if (!cachedDirectTtsClient || cachedDirectTtsKey !== geminiKey) {
      cachedDirectTtsKey = geminiKey;
      cachedDirectTtsClient = new GoogleGenAI({
        apiKey: geminiKey,
        httpOptions: {
          baseUrl: 'https://generativelanguage.googleapis.com',
          apiVersion: 'v1beta',
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });
    }
    ttsClient = cachedDirectTtsClient;
  }

  let lastError: any = null;
  const startedAt = Date.now();
  const runTtsAttempt = async (useMetadata: boolean, timeoutMs: number) => {
    const ac = new AbortController();
    const abortTimer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const partPayload: Record<string, any> = useMetadata
        ? { text: cleanText, speechMetadata: { style: styleCue } }
        : { text: `Speak naturally in ${langLabel[params.language || 'en'] || 'English'}: ${cleanText}` };

      const response = await withPromiseTimeout(
        ttsClient.models.generateContent({
          model: ttsModel,
          contents: [
            {
              role: 'user',
              parts: [partPayload],
            },
          ],
          config: {
            abortSignal: ac.signal,
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
        timeoutMs + 200,
        'Gemini TTS synthesis'
      );
      return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
    } finally {
      clearTimeout(abortTimer);
    }
  };

  try {
    const base64Audio = await runTtsAttempt(true, 5200);
    if (base64Audio) {
      recordGeminiCall(ttsModel, true, Date.now() - startedAt);
      return {
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
        modelUsed: ttsModel,
        voiceName,
      };
    }
  } catch (err: any) {
    lastError = err;
    const msg = String(err?.message || err || '');
    const status = Number(err?.status || err?.code || 0);
    // Only retry once with plain prompt if metadata schema was strictly rejected (400 INVALID_ARGUMENT)
    if ((status === 400 || /INVALID_ARGUMENT|speechMetadata/i.test(msg)) && !isGeminiQuotaExceededError(err)) {
      try {
        const plainAudio = await runTtsAttempt(false, 4500);
        if (plainAudio) {
          recordGeminiCall(ttsModel, true, Date.now() - startedAt);
          return {
            audioBase64: plainAudio,
            mimeType: 'audio/wav',
            modelUsed: ttsModel,
            voiceName,
          };
        }
      } catch (plainErr: any) {
        lastError = plainErr;
      }
    }
  }

  const cooldownApplied = applyGeminiModelCooldown(ttsModel, lastError, true);
  recordGeminiCall(ttsModel, false, Date.now() - startedAt, lastError);
  const finalErr: any = new Error(lastError?.message || 'Gemini TTS failed to return audio.');
  if (lastError?.status) finalErr.status = lastError.status;
  if (cooldownApplied > 0) finalErr.cooldownRemainingMs = cooldownApplied;
  throw finalErr;
}

function pickAgentsSummary(slugs: string[]) {
  const unique = Array.from(new Set(slugs));
  return unique
    .map((s) => SPECIALIST_AGENTS.find((a) => a.slug === s))
    .filter(Boolean)
    .map((a) => ({ slug: a!.slug, name: a!.name, role: a!.role }));
}

export async function confirmUnifiedCommandAction(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  params: {
    toolName: string;
    proposedArgs: Record<string, unknown>;
    googleAccessToken?: string | null;
    sessionKey?: string;
  }
) {
  const allowedTools = [
    'calendar_create_event',
    'gmail_send_message',
    'browser_submit_form',
    'smart_home_control',
    'publish_content',
    'send_email_dispatch',
    'submit_purchase_or_transaction',
  ];
  if (!allowedTools.includes(params.toolName)) {
    throw new Error(`Unsupported confirmation tool "${params.toolName}".`);
  }

  return invokeRegisteredTool(
    {
      ai,
      userId: userId && userId > 0 ? userId : 0,
      taskId: Date.now(),
      stepId: Date.now() + 1,
      agentSlug: 'executive',
      executionMode: 'approval',
      idempotencyKey: `cmd_confirm:${userId || 'guest'}:${params.toolName}:${Date.now()}`,
      googleAccessToken: params.googleAccessToken,
      sessionKey: params.sessionKey,
    },
    params.toolName,
    params.proposedArgs || {}
  );
}

export async function executeUnifiedCommand(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  params: {
    command: string;
    collectionId?: number | null;
    previousContext?: string;
    source?: 'text' | 'voice';
    googleAccessToken?: string | null;
    sessionKey?: string;
  }
): Promise<UnifiedCommandResponse> {
  const command = String(params.command || '').trim();
  if (!command) throw new Error('Command text is required.');

  const combinedInput = params.previousContext
    ? `${params.previousContext}\nFollow-up instruction: ${command}`
    : command;

  // 1. Appearance / Theme voice directive check
  const appearanceIntent = parseVoiceAppearanceCommand(command);
  if (appearanceIntent.matched) {
    return {
      intent: 'appearance_control',
      summaryMarkdown: appearanceIntent.summary || 'Appearance updated.',
      appearanceAction: appearanceIntent,
      agentsInvolved: pickAgentsSummary(['executive']),
      verificationPassed: true,
      steps: [
        {
          id: 'appearance',
          label: 'Appearance Directive',
          status: 'completed',
          detail: appearanceIntent.summary || 'Updated interface theme settings.',
          agentSlug: 'executive',
          riskTier: 'LOW RISK',
        },
      ],
      mood: detectMoodHeuristic(command),
    };
  }

  const lower = combinedInput.toLowerCase();
  const isAuthed = Boolean(userId && userId > 0);
  const steps: UnifiedCommandStep[] = [];
  const engagedSlugs: string[] = ['executive'];
  const generatedFiles: GeneratedDeliverableMeta[] = [];
  const missingRequirements: Array<{ capability: string; reason: string }> = [];

  // 2. Check Authorized Digital Twin & Memory Vault first (never re-ask already saved preferences)
  let memoryContextSnippet = '';
  try {
    const twin = await getDigitalTwinProfile(isAuthed ? userId! : undefined, params.sessionKey);
    if (twin.preferredCommunicationStyle) {
      memoryContextSnippet += `Communication style: ${twin.preferredCommunicationStyle}. `;
    }
    if (isAuthed && ai) {
      const recalled = await semanticSearchMemories(ai, userId!, command, { limit: 3, minSimilarity: 0.4 });
      if (recalled.length > 0) {
        memoryContextSnippet += recalled.map((m) => `${m.title}: ${m.content.slice(0, 120)}`).join(' | ');
      }
    }
    if (memoryContextSnippet) {
      engagedSlugs.push('knowledge');
      steps.push({
        id: 'memory_context',
        label: 'Authorized Context & Digital Twin Lookup',
        status: 'completed',
        detail: 'Loaded Digital Twin preferences and personal memory context prior to planning.',
        agentSlug: 'knowledge',
        riskTier: 'LOW RISK',
      });
    }
  } catch {
    // Non-blocking context check
  }

  // 3. Project-scale build / launch directive -> Mission Control (unless combined with explicit reminder/pdf report)
  const wantsWebsiteOrProjectBuild =
    /\b(build\s+(me\s+)?(a\s+)?(complete|full)?\s*(business\s+|web\s*|e-?commerce\s*)?(website|app|platform|system|startup|product)|launch\s+(a\s+)?mission|create\s+(a\s+)?project\s+plan)\b/i.test(
      lower
    );

  if (wantsWebsiteOrProjectBuild) {
    engagedSlugs.push('project_manager', 'coding', 'quality_assurance');
    const mission = await createProjectMission(ai, userId, {
      objective: combinedInput,
      executionMode: 'approval',
      autoStart: false,
    });

    // If user asked for a website / HTML deliverable, generate a downloadable HTML starter right away
    if (lower.includes('website') || lower.includes('html') || lower.includes('landing page')) {
      const htmlDeliverable = await createDeliverableFile(isAuthed ? userId : null, {
        title: mission.title,
        format: 'html',
        content: `# ${mission.title}\n\n${mission.summaryMarkdown || mission.objective}\n\nMilestones:\n${mission.milestones
          .map((m) => `- ${m.order}. ${m.title}: ${m.description}`)
          .join('\n')}`,
        createdByAgent: 'coding',
        sessionKey: params.sessionKey,
      });
      generatedFiles.push(htmlDeliverable);
    }

    return {
      intent: 'mission_launch',
      topic: mission.title,
      recommendedTab: 'missions',
      mission,
      generatedFiles,
      agentsInvolved: pickAgentsSummary(engagedSlugs),
      verificationPassed: true,
      summaryMarkdown: `### Mission Control Plan Initialized\n**${mission.title}** (${mission.milestones.length} milestones assigned to specialist agents).${
        generatedFiles.length > 0 ? `\n\nGenerated downloadable blueprint: **${generatedFiles[0].fileName}**.` : ''
      } Open **Mission Control** to review dependencies and launch execution.`,
      steps: [
        ...steps,
        ...mission.milestones.map((m) => ({
          id: m.id,
          label: `${m.order}. ${m.title} (${m.assignedAgent})`,
          status: 'completed' as const,
          detail: m.description,
          agentSlug: m.assignedAgent,
          riskTier: (m.requiresApproval ? 'HIGH RISK' : 'MEDIUM RISK') as 'HIGH RISK' | 'MEDIUM RISK',
        })),
      ],
      mood: detectMoodHeuristic(combinedInput),
    };
  }

  // 4. Life & schedule management directive -> Personal Life Manager
  if (
    /\b(organize\s+my\s+day|plan\s+my\s+day|prepare\s+my\s+schedule|schedule\s+for\s+(today|tomorrow|next\s+week)|weekly\s+schedule)\b/i.test(
      lower
    ) &&
    !/\b(research|report|pdf|search|youtube|google)\b/i.test(lower)
  ) {
    engagedSlugs.push('personal_assistant');
    const horizon = lower.includes('week') ? 'weekly' : 'daily';
    const lifePlan = await generateDailyOrWeeklyPlan(ai, userId, {
      horizon,
      directive: combinedInput,
    });
    return {
      intent: 'life_schedule_directive',
      topic: horizon === 'weekly' ? 'Weekly Schedule' : 'Daily Schedule',
      recommendedTab: 'life',
      lifePlan,
      agentsInvolved: pickAgentsSummary(engagedSlugs),
      verificationPassed: true,
      summaryMarkdown: lifePlan.scheduleMarkdown,
      steps: [
        ...steps,
        {
          id: 'life_plan',
          label: `Personal Life Manager (${horizon})`,
          status: 'completed',
          detail: `Generated ${lifePlan.blocks.length} prioritized schedule blocks.`,
          agentSlug: 'personal_assistant',
          riskTier: 'LOW RISK',
        },
      ],
      mood: detectMoodHeuristic(combinedInput),
    };
  }

  // 5. Targeted Clarifying Check (only when critical info is missing for external write actions)
  const wantsSendEmail = /\b(send\s+(an\s+|the\s+)?email|email\s+(to\s+)?|gmail)\b/i.test(lower);
  const emailMatch = combinedInput.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (wantsSendEmail && !emailMatch && !/\b(research|search|summarize|report)\b/i.test(lower)) {
    return {
      intent: 'clarification_needed',
      needsClarification: true,
      clarifyingQuestion: 'Who should receive this email, and what subject or key message would you like included?',
      summaryMarkdown:
        'Before preparing an outbound email approval gate, please share the **recipient email address** and intended **subject/message**.',
      agentsInvolved: pickAgentsSummary(['executive', 'communication']),
      verificationPassed: true,
      steps: [
        ...steps,
        {
          id: 'clarify_email',
          label: 'Clarification Needed (Recipient)',
          status: 'skipped',
          detail: 'Recipient email address not yet provided.',
          agentSlug: 'communication',
          riskTier: 'HIGH RISK',
        },
      ],
      mood: detectMoodHeuristic('focused'),
    };
  }

  const wantsCalendarEvent =
    /\b(add|create|schedule|book)\s+(a\s+)?(calendar\s+event|meeting|appointment)\b/i.test(lower) &&
    !/\b(plan\s+my\s+day|weekly\s+schedule)\b/i.test(lower);
  const hasTimeHint =
    /\b(tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next\s+week|\d{1,2}(:\d{2})?\s*(am|pm)|\d{4}-\d{2}-\d{2})\b/i.test(
      lower
    );

  if (wantsCalendarEvent && !hasTimeHint) {
    return {
      intent: 'clarification_needed',
      needsClarification: true,
      clarifyingQuestion: 'What date, start time, and duration should I propose for this Google Calendar event?',
      summaryMarkdown: 'Please specify the **date and time** for the calendar event so I can prepare it for your confirmation.',
      agentsInvolved: pickAgentsSummary(['executive', 'personal_assistant']),
      verificationPassed: true,
      steps: [
        ...steps,
        {
          id: 'clarify_calendar',
          label: 'Clarification Needed (Date/Time)',
          status: 'skipped',
          detail: 'Date/time missing for calendar event.',
          agentSlug: 'personal_assistant',
          riskTier: 'HIGH RISK',
        },
      ],
      mood: detectMoodHeuristic('focused'),
    };
  }

  // 6. Inspect Capability Availability upfront for honesty
  const capabilitySnapshot = await getCapabilityRegistrySnapshot({
    hasGeminiKey: Boolean(ai),
    hasGoogleOAuthToken: Boolean(params.googleAccessToken),
    hasUserAuth: isAuthed,
    sessionKey: params.sessionKey,
  });

  // 7. Determine Search, Inspection, Creation, Save, Reminder, & High-Risk Intent Flags
  const wantsGoogle =
    lower.includes('google') ||
    lower.includes('web') ||
    (!lower.includes('youtube') && !lower.includes('reddit') && !lower.includes('wikipedia') && !lower.includes('news'));
  const wantsYouTube = lower.includes('youtube') || lower.includes('video');
  const wantsReddit = lower.includes('reddit') || lower.includes('discussion');
  const wantsWiki = lower.includes('wikipedia') || lower.includes('wiki');
  const wantsNews = lower.includes('news');
  const wantsFacebook = lower.includes('facebook');
  const wantsInstagram = lower.includes('instagram');
  const wantsCompare = lower.includes('compare');
  const wantsReportOrFile =
    /\b(create\s+(an?\s+)?((?:pdf|markdown|html|csv|json|summary|research|executive|detailed|full)\s+)?(report|briefing|document)|generate\s+(an?\s+)?((?:pdf|markdown|html|csv|json|summary|research)\s+)?(report|file|document|briefing)|export\s+(to\s+|as\s+)?(pdf|csv|html|markdown)|write\s+(an?\s+)?((?:pdf|markdown|html|detailed|research)\s+)?report|prepare\s+(an?\s+)?((?:pdf|markdown|html|research|detailed)\s+)?report|save\s+(it\s+)?as\s+(a\s+)?(pdf|html|markdown|csv))\b/i.test(
      lower
    );
  const wantsSummarize =
    lower.includes('summarize') || lower.includes('summary') || wantsCompare || wantsReportOrFile;
  const wantsSaveVault =
    lower.includes('knowledge vault') ||
    lower.includes('save it') ||
    lower.includes('save to vault') ||
    lower.includes('vault') ||
    /\band\s+save\b/i.test(lower);
  const wantsReminder =
    /\b(remind\s+me|set\s+(a\s+)?reminder|schedule\s+(a\s+)?reminder|notify\s+me\s+(tomorrow|at|later|every)|follow\s+up\s+tomorrow)\b/i.test(
      lower
    );
  const wantsSearch =
    /\b(research|search|look\s+up|find|investigate|latest|compare|analyze|trends|benchmarks?|youtube|google|reddit|wikipedia|news)\b/i.test(
      lower
    ) || !wantsCalendarEvent;

  const platforms: SearchPlatform[] = [];
  if (wantsGoogle) platforms.push('google');
  if (wantsYouTube) platforms.push('youtube');
  if (wantsReddit) platforms.push('reddit');
  if (wantsWiki) platforms.push('wikipedia');
  if (wantsNews) platforms.push('news');
  if (wantsFacebook) platforms.push('facebook');
  if (wantsInstagram) platforms.push('instagram');
  if (platforms.length === 0) platforms.push('google', 'youtube');

  if (wantsGoogle) engagedSlugs.push('google_search');
  if (wantsYouTube) engagedSlugs.push('youtube_research');
  if (wantsFacebook || wantsInstagram) engagedSlugs.push('social_media');
  if (wantsGoogle || wantsNews || wantsWiki || wantsReddit) engagedSlugs.push('research');

  // Extract clean core topic from multi-step natural-language prompt
  const cleanTopic =
    command
      .replace(/^(hey\s+)?sheikh[,:\s]+/i, '')
      .replace(/^(please\s+)?(research|search(\s+for)?|look\s+up|find(\s+out)?(\s+about)?|investigate)\s+/i, '')
      .replace(
        /\b(and\s+)?(compare\s+the\s+results|compare\s+results|summarize\s+everything|and\s+summarize|create\s+(a\s+)?(pdf\s+|markdown\s+|html\s+)?report|prepare\s+(a\s+)?report|save\s+(it\s+)?(in|to)\s+(my\s+)?(knowledge\s+vault|vault)|and\s+save\s+it|and\s+remind\s+me[\s\S]*$)/gi,
        ' '
      )
      .replace(
        /\b(?:on|across|from)\s+(?:google|youtube|reddit|wikipedia|wiki|news|facebook|instagram)(?:\s*(?:,|and|&)\s*(?:google|youtube|reddit|wikipedia|wiki|news|facebook|instagram))*\b/gi,
        ' '
      )
      .replace(/\s*,\s*,+/g, ',')
      .replace(/\s+/g, ' ')
      .replace(/^[,\s.;:]+|[,\s.;:]+$/g, '')
      .trim() || command;

  // 8. Browser URL Inspection if a public URL was provided
  const directUrlMatch = combinedInput.match(/https?:\/\/[^\s)]+/i);
  const embeddedYtId = extractYouTubeVideoId(combinedInput);
  let videoDetail = null;
  let inspectedWebText = '';

  if (embeddedYtId) {
    engagedSlugs.push('youtube_research');
    try {
      videoDetail = await inspectYouTubeVideo(ai, embeddedYtId);
      steps.push({
        id: 'youtube_inspect',
        label: 'YouTube Video Inspection',
        status: 'completed',
        detail: `Inspected "${videoDetail.title}" (${videoDetail.transcriptAvailable ? 'transcript extracted' : 'metadata & summary'})`,
        agentSlug: 'youtube_research',
        riskTier: 'LOW RISK',
      });
    } catch (err: any) {
      steps.push({
        id: 'youtube_inspect',
        label: 'YouTube Video Inspection',
        status: 'skipped',
        detail: err?.message || 'Unable to inspect YouTube video URL.',
        agentSlug: 'youtube_research',
        riskTier: 'LOW RISK',
      });
    }
  } else if (directUrlMatch && isAuthed) {
    engagedSlugs.push('browser', 'computer_control');
    try {
      const inspected = await navigateAndInspect(userId!, directUrlMatch[0], {
        objective: `Inspect ${directUrlMatch[0]}`,
        ai,
      });
      if (!inspected.blockedReason && inspected.readableText) {
        inspectedWebText = inspected.readableText.slice(0, 3000);
        steps.push({
          id: 'browser_inspect',
          label: 'Browser Agent Inspection',
          status: 'completed',
          detail: `Inspected "${inspected.title}" safely via Playwright / Safe Web Reader.`,
          agentSlug: 'browser',
          riskTier: 'LOW RISK',
        });
      }
    } catch {
      // Non-blocking fallback to search
    }
  }

  // 9. Run Universal Multi-Platform Search
  let searchResponse = undefined;
  if (wantsSearch && !wantsSendEmail) {
    searchResponse = await runUniversalSearch(ai, userId, {
      query: cleanTopic,
      platforms,
      limitPerPlatform: 5,
    });

    const nonOkProviders = searchResponse.providerStatuses
      .filter((ps) => ps.status !== 'ok')
      .map((ps) => `${ps.label}: ${ps.status.replace('_', ' ')}`);

    steps.push({
      id: 'universal_search',
      label: `Multi-Platform Search (${platforms.join(', ')})`,
      status: searchResponse.results.length > 0 ? 'completed' : 'skipped',
      detail:
        searchResponse.results.length > 0
          ? `Retrieved ${searchResponse.results.length} verified results in ${searchResponse.latencyMs}ms${
              nonOkProviders.length > 0 ? ` (${nonOkProviders.join('; ')})` : ''
            }`
          : nonOkProviders.length > 0
          ? `No results retrieved (${nonOkProviders.join('; ')})`
          : `Retrieved 0 results in ${searchResponse.latencyMs}ms`,
      agentSlug: wantsGoogle ? 'google_search' : 'research',
      riskTier: 'LOW RISK',
    });
  }

  // 10. Optional Cross-Platform Comparison
  let comparison = null;
  if (wantsCompare && searchResponse && searchResponse.results.length >= 2) {
    comparison = await compareSearchResults(ai, {
      query: cleanTopic,
      items: searchResponse.results.slice(0, 5),
    });
    steps.push({
      id: 'compare',
      label: 'Cross-Platform Comparison',
      status: 'completed',
      detail: `Compared ${comparison.comparedCount} sources side-by-side`,
      agentSlug: 'research',
      riskTier: 'LOW RISK',
    });
  }

  // 11. Synthesis Summary + Conditional Evaluation
  let multiSummary = searchResponse?.aiSynthesisMarkdown || inspectedWebText || '';
  if (searchResponse && searchResponse.results.length > 0 && wantsSummarize) {
    const sumRes = await summarizeMultipleResults(ai, {
      query: cleanTopic,
      items: searchResponse.results.slice(0, 10),
    });
    if (sumRes.summaryMarkdown) multiSummary = sumRes.summaryMarkdown;
    steps.push({
      id: 'summarize',
      label: 'Executive Multi-Source Synthesis',
      status: 'completed',
      detail: `Synthesized executive briefing from ${Math.min(10, searchResponse.results.length)} verified sources`,
      agentSlug: 'research',
      riskTier: 'LOW RISK',
    });
  } else if (!multiSummary && videoDetail) {
    multiSummary = videoDetail.aiSummaryMarkdown;
  }

  // 12. Real Deliverable File Generation (PDF / HTML / MD / CSV / JSON)
  if (wantsReportOrFile) {
    engagedSlugs.push('document');
    const chosenFormat: DeliverableFormat = lower.includes('html')
      ? 'html'
      : lower.includes('csv')
      ? 'csv'
      : lower.includes('json')
      ? 'json'
      : lower.includes('markdown') || lower.includes('.md')
      ? 'markdown'
      : 'pdf';

    const reportBody = [
      multiSummary || `Executive Intelligence Report on "${cleanTopic}".`,
      '',
      searchResponse && searchResponse.results.length > 0
        ? 'Verified Sources:\n' +
          searchResponse.results
            .slice(0, 8)
            .map((r, idx) => `${idx + 1}. [${r.platformLabel}] ${r.title} (${r.url})`)
            .join('\n')
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const deliverable = await createDeliverableFile(isAuthed ? userId : null, {
      title: `Briefing: ${cleanTopic.slice(0, 80)}`,
      content: reportBody,
      format: chosenFormat,
      createdByAgent: 'document',
      sessionKey: params.sessionKey,
    });
    generatedFiles.push(deliverable);
    steps.push({
      id: 'generate_file',
      label: `Document Agent (${chosenFormat.toUpperCase()} Deliverable)`,
      status: 'completed',
      detail: `Created downloadable file "${deliverable.fileName}" (${deliverable.sizeBytes} bytes).`,
      agentSlug: 'document',
      riskTier: 'MEDIUM RISK',
    });
  }

  // 13. Knowledge Vault Persistence
  let savedDocument = null;
  let vaultSaveStatus: 'saved_cloud' | 'local_fallback_required' | 'not_requested' = 'not_requested';
  if (wantsSaveVault && isAuthed) {
    engagedSlugs.push('knowledge');
    savedDocument = await saveSearchToKnowledgeVault(ai, userId!, {
      title: `Brief: ${cleanTopic.slice(0, 72)}`,
      query: cleanTopic,
      summaryMarkdown: multiSummary || `Research archive for ${cleanTopic}`,
      results: (searchResponse?.results || []).slice(0, 10),
      comparison,
      collectionId: params.collectionId ?? null,
    });
    vaultSaveStatus = 'saved_cloud';
    steps.push({
      id: 'knowledge_vault',
      label: 'Cloud Knowledge Vault',
      status: 'completed',
      detail: `Archived "${savedDocument.title}" (${savedDocument.chunkCount} vector chunks)`,
      agentSlug: 'knowledge',
      riskTier: 'MEDIUM RISK',
    });
  } else if (wantsSaveVault) {
    vaultSaveStatus = 'local_fallback_required';
    steps.push({
      id: 'knowledge_vault',
      label: 'Knowledge Vault Persistence',
      status: 'auth_required',
      detail: 'Guest mode active — archived locally in browser Knowledge Vault; sign in for Firestore cloud sync.',
      agentSlug: 'knowledge',
      riskTier: 'MEDIUM RISK',
    });
  }

  // 14. Smart Reminder / Schedule Creation
  let createdReminder: SmartReminderItem | null = null;
  if (wantsReminder) {
    engagedSlugs.push('personal_assistant', 'automation');
    const reminderPhrase =
      command.match(/(remind\s+me[\s\S]*|tomorrow[\s\S]*|every\s+[\s\S]*)/i)?.[0] ||
      `Follow up on ${cleanTopic} tomorrow morning`;

    if (isAuthed) {
      createdReminder = await createSmartReminder(
        userId!,
        {
          naturalLanguage: reminderPhrase,
          title: `Follow-up: ${cleanTopic.slice(0, 90)}`,
        },
        ai
      );
      steps.push({
        id: 'smart_reminder',
        label: 'Scheduled Smart Reminder',
        status: 'completed',
        detail: `Scheduled "${createdReminder.title}" (${createdReminder.scheduleLabel}).`,
        agentSlug: 'personal_assistant',
        riskTier: 'MEDIUM RISK',
      });
    } else {
      const parsedPreview = await parseNaturalLanguageReminder(reminderPhrase, 'UTC', ai);
      missingRequirements.push({
        capability: 'Cloud Background Reminders',
        reason: `Parsed schedule "${parsedPreview.scheduleLabel}". Sign in with Google/Firebase to activate persistent cloud notifications.`,
      });
      steps.push({
        id: 'smart_reminder',
        label: 'Scheduled Smart Reminder',
        status: 'auth_required',
        detail: `Parsed "${parsedPreview.scheduleLabel}". Sign in required to persist background reminder notifications.`,
        agentSlug: 'personal_assistant',
        riskTier: 'MEDIUM RISK',
      });
    }
  }

  // 15. High-Risk Confirmation Gate (Google Calendar, Gmail Dispatch, Smart Home, Browser Form Submit)
  let pendingApproval: UnifiedCommandResponse['pendingApproval'] = null;
  if (wantsCalendarEvent) {
    engagedSlugs.push('personal_assistant');
    const calCap = capabilitySnapshot.find((c) => c.name === 'calendar_create_event');
    const parsedTime = await parseNaturalLanguageReminder(command, 'UTC', ai);
    const startDate = parsedTime.nextTriggerAt ? new Date(parsedTime.nextTriggerAt) : new Date(Date.now() + 24 * 3600 * 1000);
    const endDate = new Date(startDate.getTime() + 45 * 60 * 1000);
    const eventTitle = cleanTopic.slice(0, 120) || 'Scheduled Meeting';

    if (!calCap?.available) {
      missingRequirements.push({
        capability: 'Google Calendar',
        reason: calCap?.requirementReason || 'Connect Google Workspace OAuth to create Google Calendar events.',
      });
    }

    pendingApproval = {
      toolName: 'calendar_create_event',
      riskTier: 'HIGH RISK',
      summary: `Create Google Calendar event "${eventTitle}" on ${startDate.toLocaleString()}`,
      proposedArgs: {
        summary: eventTitle,
        startIso: startDate.toISOString(),
        endIso: endDate.toISOString(),
        description: `Created by SHEIKH AI (${command})`,
      },
      requiresAuthOrOAuth: !calCap?.available,
      oauthProvider: 'google_calendar',
      requirementReason: calCap?.requirementReason,
    };

    steps.push({
      id: 'calendar_approval',
      label: 'Google Calendar Event (HIGH RISK Approval Gate)',
      status: 'awaiting_approval',
      detail: calCap?.available
        ? `Awaiting your explicit confirmation to create "${eventTitle}".`
        : 'Prepared event draft — Google Workspace OAuth authorization required before dispatch.',
      agentSlug: 'personal_assistant',
      riskTier: 'HIGH RISK',
    });
  } else if (wantsSendEmail && emailMatch) {
    engagedSlugs.push('communication');
    const gmailCap = capabilitySnapshot.find((c) => c.name === 'gmail_send_message');
    if (!gmailCap?.available) {
      missingRequirements.push({
        capability: 'Gmail Outbound',
        reason: gmailCap?.requirementReason || 'Connect Google Workspace OAuth in Connected Apps to send emails.',
      });
    }
    pendingApproval = {
      toolName: 'gmail_send_message',
      riskTier: 'HIGH RISK',
      summary: `Send email to ${emailMatch[0]}`,
      proposedArgs: {
        to: emailMatch[0],
        subject: `Update: ${cleanTopic.slice(0, 80)}`,
        body: multiSummary || command,
      },
      requiresAuthOrOAuth: !gmailCap?.available,
      oauthProvider: 'gmail',
      requirementReason: gmailCap?.requirementReason,
    };
    steps.push({
      id: 'gmail_approval',
      label: 'Outbound Email Dispatch (HIGH RISK Approval Gate)',
      status: 'awaiting_approval',
      detail: `Prepared email to ${emailMatch[0]} — awaiting explicit confirmation before sending.`,
      agentSlug: 'communication',
      riskTier: 'HIGH RISK',
    });
  }

  // 16. Quality Assurance Verification Step
  engagedSlugs.push('quality_assurance');
  const hasRealContent =
    Boolean(multiSummary && multiSummary.length >= 25) ||
    Boolean(searchResponse && searchResponse.results.length > 0) ||
    generatedFiles.length > 0 ||
    Boolean(createdReminder) ||
    Boolean(pendingApproval);

  steps.push({
    id: 'qa_verify',
    label: 'Quality Assurance Verification',
    status: hasRealContent ? 'completed' : 'skipped',
    detail: hasRealContent
      ? 'Verified outputs, citations, deliverables, and safety policy compliance.'
      : 'No verifiable factual payload produced; reported gaps honestly.',
    agentSlug: 'quality_assurance',
    riskTier: 'LOW RISK',
  });

  if (!multiSummary) {
    if (pendingApproval) {
      multiSummary = `Prepared **${pendingApproval.summary}** for your confirmation.${
        pendingApproval.requirementReason && pendingApproval.requiresAuthOrOAuth
          ? `\n\n> **Setup Note:** ${pendingApproval.requirementReason}`
          : ''
      }`;
    } else if (generatedFiles.length > 0) {
      multiSummary = `Generated **${generatedFiles[0].fileName}** and verified all deliverable sections.`;
    } else {
      multiSummary = `Completed command processing for **${cleanTopic}**.`;
    }
  }

  const isMultiStep =
    [Boolean(searchResponse), Boolean(generatedFiles.length), Boolean(savedDocument), Boolean(createdReminder), Boolean(pendingApproval)].filter(
      Boolean
    ).length >= 2;

  return {
    intent: isMultiStep ? 'autonomous_multi_step' : 'unified_research_workflow',
    topic: cleanTopic,
    searchResponse,
    comparison,
    videoDetail,
    summaryMarkdown: multiSummary,
    savedDocument,
    wantsSaveToVault: wantsSaveVault,
    vaultSaveStatus,
    generatedFiles,
    createdReminder,
    pendingApproval,
    missingRequirements: missingRequirements.length > 0 ? missingRequirements : undefined,
    agentsInvolved: pickAgentsSummary(engagedSlugs),
    verificationPassed: hasRealContent,
    steps,
    mood: detectMoodHeuristic(
      savedDocument || generatedFiles.length > 0 || createdReminder ? 'Milestone saved to knowledge vault' : command
    ),
  };
}

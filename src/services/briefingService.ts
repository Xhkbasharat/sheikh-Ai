import { GoogleGenAI } from '@google/genai';
import {
  nextNumericId,
  requireUserUid,
  toDate,
  toIso,
  userCol,
} from '../lib/firestore.ts';
import {
  listCalendarEvents,
  listGmailMessages,
  listGoogleTasks,
} from './googleWorkspaceService.ts';
import { getMyYouTubeChannelOverview } from './youtubeStudioService.ts';
import { dispatchNotification } from './notificationService.ts';
import { writeWorkspaceAuditLog } from './promptInjectionGuard.ts';
import { normalizeTimeZone } from './scheduleEngine.ts';
import type { ProactiveBriefingItem, VoiceLanguageCode } from '../types/database.ts';

const LANG_LABEL: Record<VoiceLanguageCode, string> = {
  en: 'English',
  hi: 'Hindi',
  ur: 'Urdu',
  ks: 'Kashmiri (Koshur)',
};

async function generateBriefingMarkdownWithFallback(
  ai: GoogleGenAI,
  prompt: string,
  language: VoiceLanguageCode
): Promise<string> {
  const sys = `You are SHEIKH AI — an intelligent personal executive assistant preparing a proactive briefing.
Write cleanly in ${LANG_LABEL[language] || 'English'}.
STRICT HONESTY DIRECTIVE:
- Summarize ONLY the verified facts present in the structured data provided.
- Never invent calendar meetings, unread emails, deadlines, or background news that were not provided.
- If a section (such as Calendar or Gmail) reports no connected OAuth token in offline background execution, state that honestly and concisely.`;

  try {
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: { systemInstruction: sys },
    });
    return (resp.text || '').trim();
  } catch {
    const resp = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: prompt,
      config: { systemInstruction: sys },
    });
    return (resp.text || '').trim();
  }
}

export async function generateUserBriefing(
  userId: number,
  briefingType: 'morning' | 'evening' | 'weekly',
  ai: GoogleGenAI | null,
  options: {
    googleAccessToken?: string | null;
    language?: VoiceLanguageCode;
    timezone?: string;
    notify?: boolean;
  } = {}
): Promise<ProactiveBriefingItem> {
  const uid = await requireUserUid(userId);
  const prefsSnap = await userCol(uid, 'proactivePreferences').doc('default').get();
  const prefs = prefsSnap.exists ? prefsSnap.data() : undefined;

  const language = (options.language || prefs?.preferredLanguage || 'en') as VoiceLanguageCode;
  const timezone = normalizeTimeZone(options.timezone || prefs?.timezone || 'UTC');
  const lookbackHours = briefingType === 'weekly' ? 24 * 7 : 24;
  const sinceDate = new Date(Date.now() - lookbackHours * 3600_000);
  const sinceMs = sinceDate.getTime();

  const [tasksSnap, memoriesSnap, monitorsSnap, runsSnap, jobsSnap, alertsSnap, orchSnap] =
    await Promise.all([
      userCol(uid, 'memoryTasks').get(),
      userCol(uid, 'memories').get(),
      userCol(uid, 'browserMonitors').get(),
      userCol(uid, 'backgroundJobRuns').get(),
      userCol(uid, 'backgroundJobs').get(),
      userCol(uid, 'userNotifications').get(),
      userCol(uid, 'orchestratorTasks').get(),
    ]);

  const tasks = tasksSnap.docs
    .map((d) => ({ ...d.data(), updatedAtDate: toDate(d.data().updatedAt) }))
    .sort((a, b) => b.updatedAtDate.getTime() - a.updatedAtDate.getTime())
    .slice(0, 30);

  const approvedMemories = memoriesSnap.docs
    .map((d) => ({ ...d.data(), updatedAtDate: toDate(d.data().updatedAt) }))
    .filter((m: any) => m.consentStatus === 'approved')
    .sort((a, b) => b.updatedAtDate.getTime() - a.updatedAtDate.getTime())
    .slice(0, 15);

  const monitors = monitorsSnap.docs.map((d) => d.data()).slice(0, 15);

  const recentRuns = runsSnap.docs
    .map((d) => ({ ...d.data(), startedAtDate: toDate(d.data().startedAt) }))
    .filter((r) => r.startedAtDate.getTime() >= sinceMs)
    .sort((a, b) => b.startedAtDate.getTime() - a.startedAtDate.getTime())
    .slice(0, 25);

  const activeJobs = jobsSnap.docs.map((d) => d.data()).slice(0, 25);

  const recentAlerts = alertsSnap.docs
    .map((d) => ({ ...d.data(), createdAtDate: toDate(d.data().createdAt) }))
    .filter((n) => n.createdAtDate.getTime() >= sinceMs)
    .sort((a, b) => b.createdAtDate.getTime() - a.createdAtDate.getTime())
    .slice(0, 15);

  const orchTasks = orchSnap.docs
    .map((d) => ({ ...d.data(), updatedAtDate: toDate(d.data().updatedAt) }))
    .sort((a, b) => b.updatedAtDate.getTime() - a.updatedAtDate.getTime())
    .slice(0, 10);

  const pendingTasks = tasks.filter((t: any) => t.status !== 'completed');
  const completedTasksRecent = tasks.filter(
    (t: any) => t.status === 'completed' && t.updatedAtDate >= sinceDate
  );
  const upcomingDeadlines = pendingTasks.filter((t: any) => Boolean(t.deadline));
  const changedMonitors = monitors.filter((m: any) => m.changeDetected);

  let calendarNote = 'Calendar events unavailable in background mode (no active foreground OAuth session token).';
  let calendarEvents: Array<{ summary: string; start: string; end: string }> = [];
  let gmailNote = 'Gmail inbox summary unavailable in background mode (no active foreground OAuth session token).';
  let gmailMessages: Array<{ subject: string; from: string; snippet: string }> = [];
  let googleTasksNote = 'Google Tasks unavailable in background mode (no active foreground OAuth session token).';
  let googleTasksItems: Array<{ title: string; due: string | null }> = [];
  let youtubeNote = 'YouTube Studio metrics unavailable in background mode (no active foreground OAuth session token).';
  let youtubeSummary: { title: string; subscriberCount: number | null; viewCount: number; videoCount: number } | null = null;
  let verifiedSourcesCount = pendingTasks.length + approvedMemories.length + monitors.length + recentRuns.length;

  if (options.googleAccessToken) {
    try {
      const now = new Date();
      const endWindow = new Date(now.getTime() + (briefingType === 'weekly' ? 7 : 1) * 86400_000);
      const events = await listCalendarEvents(userId, options.googleAccessToken, {
        timeMin: now.toISOString(),
        timeMax: endWindow.toISOString(),
        maxResults: 12,
      });
      calendarEvents = events.map((e) => ({ summary: e.summary, start: e.start, end: e.end }));
      calendarNote = `${events.length} verified Calendar event(s) retrieved.`;
      verifiedSourcesCount += events.length;
    } catch (err: any) {
      calendarNote = `Calendar check skipped: ${err?.message || 'authorization required'}`;
    }

    try {
      const msgs = await listGmailMessages(userId, options.googleAccessToken, {
        query: 'in:inbox is:unread',
        maxResults: 6,
      });
      gmailMessages = msgs.map((m) => ({
        subject: m.subject,
        from: m.from,
        snippet: m.snippet.slice(0, 140),
      }));
      gmailNote = `${msgs.length} unread inbox message(s) retrieved.`;
      verifiedSourcesCount += msgs.length;
    } catch (err: any) {
      gmailNote = `Gmail check skipped: ${err?.message || 'authorization required'}`;
    }

    try {
      const gTasks = await listGoogleTasks(userId, options.googleAccessToken, {
        maxResults: 12,
        showCompleted: false,
      });
      const openTasks = gTasks.filter((t) => t.status !== 'completed');
      googleTasksItems = openTasks.slice(0, 8).map((t) => ({
        title: t.title,
        due: t.due || null,
      }));
      googleTasksNote = `${openTasks.length} open Google Task(s) retrieved.`;
      verifiedSourcesCount += openTasks.length;
    } catch (err: any) {
      googleTasksNote = `Google Tasks check skipped: ${err?.message || 'authorization required'}`;
    }

    try {
      const yt = await getMyYouTubeChannelOverview(userId, options.googleAccessToken);
      if (yt) {
        youtubeSummary = {
          title: yt.title,
          subscriberCount: yt.statistics.subscriberCount ?? null,
          viewCount: yt.statistics.viewCount,
          videoCount: yt.statistics.videoCount,
        };
        const subText =
          yt.statistics.subscriberCount !== null
            ? `${yt.statistics.subscriberCount.toLocaleString()} subscribers`
            : 'subscriber count hidden';
        youtubeNote = `YouTube channel "${yt.title}": ${subText}, ${yt.statistics.viewCount.toLocaleString()} total views across ${yt.statistics.videoCount} videos.`;
        verifiedSourcesCount += 1;
      } else {
        youtubeNote = 'No YouTube channel detected on the authorized Google account.';
      }
    } catch (err: any) {
      youtubeNote = `YouTube Studio check skipped: ${err?.message || 'authorization required'}`;
    }
  }

  let researchDigest = '';
  if (ai && (prefs?.scheduledResearch || briefingType === 'morning')) {
    const projectTopics = approvedMemories
      .filter((m: any) => m.category === 'Project' || m.category === 'Preference')
      .map((m: any) => String(m.title))
      .slice(0, 2);
    if (projectTopics.length > 0 && prefs?.scheduledResearch) {
      try {
        const res = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Provide a 3-bullet grounded news/update check relevant to: ${projectTopics.join(', ')}`,
          config: { tools: [{ googleSearch: {} }] },
        });
        researchDigest = (res.text || '').trim();
        verifiedSourcesCount += 1;
      } catch {
        researchDigest = '';
      }
    }
  }

  const sectionsJson = {
    briefingType,
    timezone,
    generatedAtLocal: new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      dateStyle: 'full',
      timeStyle: 'short',
    }).format(new Date()),
    calendar: { note: calendarNote, events: calendarEvents },
    gmail: { note: gmailNote, messages: gmailMessages },
    googleTasks: { note: googleTasksNote, items: googleTasksItems },
    youtube: { note: youtubeNote, channel: youtubeSummary },
    pendingTasks: pendingTasks.slice(0, 10).map((t: any) => ({
      title: t.title,
      priority: t.priority,
      status: t.status,
      deadline: t.deadline ?? null,
    })),
    completedTasksCount: completedTasksRecent.length,
    upcomingDeadlinesCount: upcomingDeadlines.length,
    monitors: monitors.map((m: any) => ({
      url: m.url,
      title: m.title || m.name,
      changeDetected: Boolean(m.changeDetected),
      lastCheckedAt: toIso(m.lastCheckedAt),
    })),
    backgroundActivity: {
      activeJobs: activeJobs.filter((j: any) => j.status === 'active').length,
      completedRuns: recentRuns.filter((r: any) => r.status === 'completed').length,
      failedRuns: recentRuns.filter((r: any) => r.status === 'failed').length,
      orchestratorMissions: orchTasks.slice(0, 5).map((o: any) => ({ title: o.title, status: o.status })),
    },
    unreadNotificationsCount: recentAlerts.filter((n: any) => !n.isRead).length,
    researchDigest: researchDigest || null,
  };

  let summaryMarkdown = '';
  if (ai) {
    try {
      const prompt = `Briefing Type: ${briefingType.toUpperCase()}
User Timezone: ${timezone}
Local Timestamp: ${sectionsJson.generatedAtLocal}
Preferred Language: ${LANG_LABEL[language] || 'English'}

Verified User Data (JSON):
${JSON.stringify(sectionsJson, null, 2)}

Produce a crisp, executive Markdown briefing covering:
1. Schedule & Calendar Overview
2. Pending Tasks, Google Tasks & Upcoming Deadlines
3. Website Monitoring & Multi-Agent Activity
4. Inbox, YouTube Studio & Research Notes (honestly state if any Google/YouTube OAuth stream wasn't attached)
5. Recommended Priorities / Next Steps`;
      summaryMarkdown = await generateBriefingMarkdownWithFallback(ai, prompt, language);
    } catch {
      summaryMarkdown = '';
    }
  }

  if (!summaryMarkdown) {
    const titleMap = {
      morning: 'Daily Morning Briefing',
      evening: 'Evening Activity Summary',
      weekly: 'Weekly Productivity Report',
    };
    summaryMarkdown = [
      `## ${titleMap[briefingType]} (${sectionsJson.generatedAtLocal} · ${timezone})`,
      '',
      `### 1. Schedule & Calendar`,
      `- ${calendarNote}`,
      ...calendarEvents.map((e) => `  - **${e.summary}** (${e.start})`),
      '',
      `### 2. Tasks & Deadlines`,
      `- Memory Vault pending tasks: **${pendingTasks.length}** · Completed in window: **${completedTasksRecent.length}** · With deadlines: **${upcomingDeadlines.length}**`,
      ...pendingTasks.slice(0, 6).map((t: any) => `  - [${t.priority}] **${t.title}**${t.deadline ? ` — Due: ${t.deadline}` : ''}`),
      `- ${googleTasksNote}`,
      ...googleTasksItems.map((gt) => `  - **${gt.title}**${gt.due ? ` — Due: ${gt.due.slice(0, 10)}` : ''}`),
      '',
      `### 3. Monitored Sources & Background Activity`,
      `- Monitored sites: **${monitors.length}** (${changedMonitors.length} changed)`,
      `- Active scheduled jobs: **${sectionsJson.backgroundActivity.activeJobs}** · Runs completed: **${sectionsJson.backgroundActivity.completedRuns}** · Failed: **${sectionsJson.backgroundActivity.failedRuns}**`,
      '',
      `### 4. Inbox, YouTube Studio & Research`,
      `- ${gmailNote}`,
      ...(gmailMessages.length > 0 ? gmailMessages.map((m) => `  - **${m.subject}** (${m.from})`) : []),
      `- ${youtubeNote}`,
      ...(researchDigest ? ['', '### 5. Grounded Research Updates', researchDigest] : []),
    ].join('\n');
  }

  const briefingId = nextNumericId();
  const now = new Date();
  const saved = {
    id: briefingId,
    uid,
    userId,
    briefingType,
    language,
    timezone,
    summaryMarkdown,
    sectionsJson,
    verifiedSourcesCount,
    createdAt: now,
  };

  await userCol(uid, 'proactiveBriefings').doc(String(briefingId)).set(saved);

  await writeWorkspaceAuditLog(
    userId,
    'proactive',
    `GENERATE_${briefingType.toUpperCase()}_BRIEFING`,
    timezone,
    'success',
    `Generated ${briefingType} briefing (${verifiedSourcesCount} verified item(s)) in ${language}.`
  );

  if (options.notify !== false) {
    const label =
      briefingType === 'morning'
        ? 'Morning Briefing Ready'
        : briefingType === 'evening'
          ? 'Evening Activity Summary Ready'
          : 'Weekly Productivity Report Ready';
    await dispatchNotification(userId, {
      category: 'briefing',
      title: label,
      message: `${summaryMarkdown.replace(/[#*_`]/g, '').slice(0, 220)}...`,
      severity: 'info',
      metadataJson: { briefingId, briefingType },
    });
  }

  return {
    id: briefingId,
    briefingType,
    language,
    timezone,
    summaryMarkdown,
    sectionsJson,
    verifiedSourcesCount,
    createdAt: now.toISOString(),
  };
}

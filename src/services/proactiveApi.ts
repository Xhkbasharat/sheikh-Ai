import {
  AutomationWorkflowItem,
  BackgroundJobItem,
  BackgroundJobRunItem,
  BackgroundJobType,
  BrowserMonitorItemExtended,
  CompiledWorkflowBlueprint,
  ProactiveBriefingItem,
  ProactiveDashboardPayload,
  ProactivePreferencesItem,
  ScheduleConfig,
  ScheduleType,
  SmartReminderItem,
  UserNotificationItem,
  VoiceLanguageCode,
  WorkflowActionType,
  WorkflowConditionType,
  WorkflowTriggerType,
} from '../types/database';

function buildHeaders(
  idToken: string,
  googleAccessToken?: string | null,
  withJson = false
): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
  };
  if (withJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (googleAccessToken) {
    headers['X-Google-Access-Token'] = googleAccessToken;
  }
  return headers;
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with HTTP ${res.status}`);
  }
  return data as T;
}

export const proactiveApi = {
  async getDashboard(idToken: string): Promise<ProactiveDashboardPayload> {
    const res = await fetch('/api/proactive/dashboard', {
      headers: buildHeaders(idToken),
    });
    return handleJson<ProactiveDashboardPayload>(res);
  },

  async updatePreferences(
    idToken: string,
    updates: Partial<ProactivePreferencesItem>
  ): Promise<ProactivePreferencesItem> {
    const res = await fetch('/api/proactive/preferences', {
      method: 'PATCH',
      headers: buildHeaders(idToken, null, true),
      body: JSON.stringify(updates),
    });
    const data = await handleJson<{ preferences: ProactivePreferencesItem }>(res);
    return data.preferences;
  },

  async generateBriefing(
    idToken: string,
    briefingType: 'morning' | 'evening' | 'weekly',
    options: {
      googleAccessToken?: string | null;
      language?: VoiceLanguageCode;
      timezone?: string;
    } = {}
  ): Promise<ProactiveBriefingItem> {
    const res = await fetch('/api/proactive/briefings/generate', {
      method: 'POST',
      headers: buildHeaders(idToken, options.googleAccessToken, true),
      body: JSON.stringify({
        briefingType,
        language: options.language,
        timezone: options.timezone,
      }),
    });
    const data = await handleJson<{ briefing: ProactiveBriefingItem }>(res);
    return data.briefing;
  },

  async createJob(
    idToken: string,
    payload: {
      title: string;
      description?: string;
      jobType: BackgroundJobType;
      scheduleType: ScheduleType;
      scheduleConfig?: ScheduleConfig;
      timezone?: string;
      maxRetries?: number;
      requiresExternalPermission?: boolean;
      permissionGranted?: boolean;
    }
  ): Promise<BackgroundJobItem> {
    const res = await fetch('/api/proactive/jobs', {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
      body: JSON.stringify(payload),
    });
    const data = await handleJson<{ job: BackgroundJobItem }>(res);
    return data.job;
  },

  async runJobNow(idToken: string, jobId: number): Promise<BackgroundJobRunItem> {
    const res = await fetch(`/api/proactive/jobs/${jobId}/run`, {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
    });
    const data = await handleJson<{ run: BackgroundJobRunItem }>(res);
    return data.run;
  },

  async pauseJob(idToken: string, jobId: number): Promise<BackgroundJobItem> {
    const res = await fetch(`/api/proactive/jobs/${jobId}/pause`, {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
    });
    const data = await handleJson<{ job: BackgroundJobItem }>(res);
    return data.job;
  },

  async resumeJob(idToken: string, jobId: number): Promise<BackgroundJobItem> {
    const res = await fetch(`/api/proactive/jobs/${jobId}/resume`, {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
    });
    const data = await handleJson<{ job: BackgroundJobItem }>(res);
    return data.job;
  },

  async cancelJob(idToken: string, jobId: number): Promise<BackgroundJobItem> {
    const res = await fetch(`/api/proactive/jobs/${jobId}/cancel`, {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
    });
    const data = await handleJson<{ job: BackgroundJobItem }>(res);
    return data.job;
  },

  async deleteJob(idToken: string, jobId: number): Promise<void> {
    const res = await fetch(`/api/proactive/jobs/${jobId}`, {
      method: 'DELETE',
      headers: buildHeaders(idToken),
    });
    await handleJson(res);
  },

  async parseReminder(
    idToken: string,
    text: string,
    timezone: string
  ): Promise<{
    title: string;
    recurrenceType: SmartReminderItem['recurrenceType'];
    scheduleType: ScheduleType;
    scheduleConfig: ScheduleConfig;
    scheduleLabel: string;
    timezone: string;
    nextTriggerAt: string | null;
  }> {
    const res = await fetch('/api/proactive/reminders/parse', {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
      body: JSON.stringify({ text, timezone }),
    });
    return handleJson(res);
  },

  async createReminder(
    idToken: string,
    payload: {
      naturalLanguage?: string;
      title?: string;
      recurrenceType?: SmartReminderItem['recurrenceType'];
      scheduleType?: ScheduleType;
      scheduleConfig?: ScheduleConfig;
      timezone?: string;
    }
  ): Promise<SmartReminderItem> {
    const res = await fetch('/api/proactive/reminders', {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
      body: JSON.stringify(payload),
    });
    const data = await handleJson<{ reminder: SmartReminderItem }>(res);
    return data.reminder;
  },

  async updateReminder(
    idToken: string,
    reminderId: number,
    updates: { status?: SmartReminderItem['status']; title?: string }
  ): Promise<SmartReminderItem> {
    const res = await fetch(`/api/proactive/reminders/${reminderId}`, {
      method: 'PATCH',
      headers: buildHeaders(idToken, null, true),
      body: JSON.stringify(updates),
    });
    const data = await handleJson<{ reminder: SmartReminderItem }>(res);
    return data.reminder;
  },

  async deleteReminder(idToken: string, reminderId: number): Promise<void> {
    const res = await fetch(`/api/proactive/reminders/${reminderId}`, {
      method: 'DELETE',
      headers: buildHeaders(idToken),
    });
    await handleJson(res);
  },

  async createWorkflow(
    idToken: string,
    payload: {
      name: string;
      description?: string;
      triggerType: WorkflowTriggerType;
      triggerConfig?: Record<string, unknown>;
      conditionType?: WorkflowConditionType;
      conditionConfig?: Record<string, unknown>;
      actionType: WorkflowActionType;
      actionConfig?: Record<string, unknown>;
      requiresApproval?: boolean;
      externalPermissionGranted?: boolean;
    }
  ): Promise<AutomationWorkflowItem> {
    const res = await fetch('/api/proactive/workflows', {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
      body: JSON.stringify(payload),
    });
    const data = await handleJson<{ workflow: AutomationWorkflowItem }>(res);
    return data.workflow;
  },

  async updateWorkflow(
    idToken: string,
    workflowId: number,
    updates: { status?: 'active' | 'paused'; name?: string }
  ): Promise<AutomationWorkflowItem> {
    const res = await fetch(`/api/proactive/workflows/${workflowId}`, {
      method: 'PATCH',
      headers: buildHeaders(idToken, null, true),
      body: JSON.stringify(updates),
    });
    const data = await handleJson<{ workflow: AutomationWorkflowItem }>(res);
    return data.workflow;
  },

  async triggerWorkflow(
    idToken: string,
    workflowId: number
  ): Promise<{ executed: boolean; outcome: string }> {
    const res = await fetch(`/api/proactive/workflows/${workflowId}/trigger`, {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
    });
    return handleJson(res);
  },

  async deleteWorkflow(idToken: string, workflowId: number): Promise<void> {
    const res = await fetch(`/api/proactive/workflows/${workflowId}`, {
      method: 'DELETE',
      headers: buildHeaders(idToken),
    });
    await handleJson(res);
  },

  async addMonitor(
    idToken: string,
    payload: {
      url: string;
      pollingEnabled?: boolean;
      pollingIntervalMinutes?: number;
      respectRobots?: boolean;
    }
  ): Promise<BrowserMonitorItemExtended> {
    const res = await fetch('/api/proactive/monitors', {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
      body: JSON.stringify(payload),
    });
    const data = await handleJson<{ monitor: BrowserMonitorItemExtended }>(res);
    return data.monitor;
  },

  async updateMonitor(
    idToken: string,
    monitorId: number,
    updates: {
      pollingEnabled?: boolean;
      pollingIntervalMinutes?: number;
      respectRobots?: boolean;
    }
  ): Promise<BrowserMonitorItemExtended> {
    const res = await fetch(`/api/proactive/monitors/${monitorId}`, {
      method: 'PATCH',
      headers: buildHeaders(idToken, null, true),
      body: JSON.stringify(updates),
    });
    const data = await handleJson<{ monitor: BrowserMonitorItemExtended }>(res);
    return data.monitor;
  },

  async checkMonitorNow(idToken: string, monitorId: number): Promise<BrowserMonitorItemExtended> {
    const res = await fetch(`/api/proactive/monitors/${monitorId}/check`, {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
    });
    const data = await handleJson<{ monitor: BrowserMonitorItemExtended }>(res);
    return data.monitor;
  },

  async deleteMonitor(idToken: string, monitorId: number): Promise<void> {
    const res = await fetch(`/api/proactive/monitors/${monitorId}`, {
      method: 'DELETE',
      headers: buildHeaders(idToken),
    });
    await handleJson(res);
  },

  async listNotifications(idToken: string): Promise<UserNotificationItem[]> {
    const res = await fetch('/api/proactive/notifications', {
      headers: buildHeaders(idToken),
    });
    const data = await handleJson<{ notifications: UserNotificationItem[] }>(res);
    return data.notifications;
  },

  async markAllNotificationsRead(idToken: string): Promise<void> {
    const res = await fetch('/api/proactive/notifications/read-all', {
      method: 'PATCH',
      headers: buildHeaders(idToken, null, true),
    });
    await handleJson(res);
  },

  async markNotificationRead(idToken: string, notificationId: number): Promise<void> {
    const res = await fetch(`/api/proactive/notifications/${notificationId}/read`, {
      method: 'PATCH',
      headers: buildHeaders(idToken, null, true),
    });
    await handleJson(res);
  },

  async decideNotificationApproval(
    idToken: string,
    notificationId: number,
    decision: 'approved' | 'rejected'
  ): Promise<UserNotificationItem> {
    const res = await fetch(`/api/proactive/notifications/${notificationId}/approve`, {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
      body: JSON.stringify({ decision }),
    });
    const data = await handleJson<{ notification: UserNotificationItem }>(res);
    return data.notification;
  },

  async registerPushToken(
    idToken: string,
    payload: { token: string; platform: 'web' | 'android'; deviceLabel?: string }
  ) {
    const res = await fetch('/api/proactive/push/register', {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
      body: JSON.stringify(payload),
    });
    return handleJson(res);
  },

  async deletePushToken(idToken: string, tokenId: number): Promise<void> {
    const res = await fetch(`/api/proactive/push/register/${tokenId}`, {
      method: 'DELETE',
      headers: buildHeaders(idToken),
    });
    await handleJson(res);
  },

  async sendTestPush(idToken: string): Promise<{ notification: UserNotificationItem }> {
    const res = await fetch('/api/proactive/push/test', {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
    });
    return handleJson(res);
  },

  async compileWorkflow(
    idToken: string | null,
    prompt: string
  ): Promise<{ blueprint: CompiledWorkflowBlueprint; latencyMs: number }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const res = await fetch('/api/proactive/workflows/compile', {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt }),
    });
    return handleJson(res);
  },

  async pauseAllAutomations(
    idToken: string
  ): Promise<{ pausedJobs: number; pausedReminders: number; pausedWorkflows: number; pausedMonitors: number }> {
    const res = await fetch('/api/proactive/automations/pause-all', {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
    });
    return handleJson(res);
  },

  async resumeAllAutomations(
    idToken: string
  ): Promise<{ resumedJobs: number; resumedReminders: number; resumedWorkflows: number; resumedMonitors: number }> {
    const res = await fetch('/api/proactive/automations/resume-all', {
      method: 'POST',
      headers: buildHeaders(idToken, null, true),
    });
    return handleJson(res);
  },

  async parseAutomationCommand(
    idToken: string | null,
    command: string,
    timezone?: string
  ): Promise<{
    kind: string;
    summary: string;
    confirmationAction: Record<string, unknown> | null;
    parsedReminder?: {
      title: string;
      recurrenceType: string;
      scheduleLabel: string;
      timezone: string;
      nextTriggerAt: string | null;
    } | null;
    workflowBlueprint?: CompiledWorkflowBlueprint | null;
  }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const res = await fetch('/api/command/parse-automation', {
      method: 'POST',
      headers,
      body: JSON.stringify({ command, timezone }),
    });
    return handleJson(res);
  },

  streamNotifications(
    idToken: string,
    onNotification: (notif: UserNotificationItem) => void,
    signal: AbortSignal
  ) {
    (async () => {
      try {
        const res = await fetch('/api/proactive/notifications/stream', {
          headers: { Authorization: `Bearer ${idToken}` },
          signal,
        });
        if (!res.ok || !res.body) return;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';

          for (const frame of frames) {
            const lines = frame.split('\n');
            let eventName = 'message';
            let dataLine = '';
            for (const line of lines) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
            }
            if (eventName === 'notification' && dataLine) {
              try {
                const parsed = JSON.parse(dataLine) as UserNotificationItem;
                onNotification(parsed);
              } catch {
                // Ignore malformed keepalive
              }
            }
          }
        }
      } catch {
        // Closed / aborted cleanly
      }
    })();
  },
};

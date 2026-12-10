import type {
  BrowserActionLogItem,
  BrowserMonitorItem,
  BrowserSessionRecord,
  CalendarEventItem,
  DriveFileItem,
  GmailMessageDetail,
  GmailMessageSummary,
  GoogleCloudOAuthConfigSummary,
  GoogleContactItem,
  GoogleOAuthFlowCard,
  GoogleOAuthFlowId,
  GoogleTaskItem,
  GoogleTaskListItem,
  WorkspaceAuditLogItem,
  WorkspaceConnectionCard,
  WorkspaceServiceId,
} from '../types/database';

async function workspaceFetch<T>(
  url: string,
  idToken: string,
  googleAccessToken?: string | null,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
    ...(googleAccessToken ? { 'X-Google-Access-Token': googleAccessToken } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`) as Error & {
      reauthRequired?: boolean;
      code?: string;
      flowRequired?: GoogleOAuthFlowId | null;
    };
    err.reauthRequired = Boolean(data?.reauthRequired);
    err.code = data?.code;
    err.flowRequired = data?.flowRequired || null;
    throw err;
  }
  return data as T;
}

export interface BrowserWorkspacePayload {
  engineAvailable: boolean;
  engineMode: 'playwright_chromium' | 'http_extractor' | 'unavailable';
  session: BrowserSessionRecord | null;
  actionLogs: BrowserActionLogItem[];
  monitors: BrowserMonitorItem[];
}

export const computerWorkspaceApi = {
  // === Browser Automation ===
  getBrowserState(idToken: string): Promise<BrowserWorkspacePayload> {
    return workspaceFetch('/api/browser/state', idToken);
  },

  navigate(idToken: string, url: string, objective?: string): Promise<any> {
    return workspaceFetch('/api/browser/navigate', idToken, null, {
      method: 'POST',
      body: JSON.stringify({ url, objective }),
    });
  },

  captureScreenshot(idToken: string): Promise<{ url: string; title: string; screenshotDataUrl: string; durationMs: number }> {
    return workspaceFetch('/api/browser/screenshot', idToken, null, { method: 'POST' });
  },

  followLink(idToken: string, url: string): Promise<any> {
    return workspaceFetch('/api/browser/follow-link', idToken, null, {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
  },

  fillForm(
    idToken: string,
    payload: { url?: string; fields: Array<{ name: string; value: string }>; confirmSubmit: boolean }
  ): Promise<any> {
    return workspaceFetch('/api/browser/form', idToken, null, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  downloadPublicFile(idToken: string, url: string): Promise<{
    fileName: string;
    url: string;
    contentType: string;
    sizeBytes: number;
    base64Data: string;
    textPreview: string | null;
    durationMs: number;
  }> {
    return workspaceFetch('/api/browser/download', idToken, null, {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
  },

  compareSites(idToken: string, urls: string[], criteria: string): Promise<any> {
    return workspaceFetch('/api/browser/compare', idToken, null, {
      method: 'POST',
      body: JSON.stringify({ urls, criteria }),
    });
  },

  monitorUrl(idToken: string, url: string): Promise<{ monitor: BrowserMonitorItem; screenshotDataUrl: string }> {
    return workspaceFetch('/api/browser/monitor', idToken, null, {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
  },

  runWorkflow(idToken: string, objective: string): Promise<any> {
    return workspaceFetch('/api/browser/workflow', idToken, null, {
      method: 'POST',
      body: JSON.stringify({ objective }),
    });
  },

  stopExecution(idToken: string): Promise<{ stopped: boolean }> {
    return workspaceFetch('/api/browser/stop', idToken, null, { method: 'POST' });
  },

  terminateSession(idToken: string): Promise<{ terminated: boolean }> {
    return workspaceFetch('/api/browser/terminate', idToken, null, { method: 'POST' });
  },

  // === Connected Apps, Live Probes, Policies & Audit ===
  getConnections(
    idToken: string,
    googleAccessToken?: string | null
  ): Promise<{ connections: WorkspaceConnectionCard[]; auditLogs: WorkspaceAuditLogItem[] }> {
    return workspaceFetch('/api/workspace/connections', idToken, googleAccessToken);
  },

  runConnectionTests(
    idToken: string,
    googleAccessToken?: string | null
  ): Promise<{
    accountEmail: string | null;
    testedAt: string;
    results: import('../types/database').GoogleApiProbeResult[];
  }> {
    return workspaceFetch('/api/workspace/connections/test', idToken, googleAccessToken, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  getPermissionPolicies(
    idToken: string
  ): Promise<{ policies: Record<string, import('../types/database').WorkspaceReadWritePolicy> }> {
    return workspaceFetch('/api/workspace/connections/policy', idToken);
  },

  updatePermissionPolicy(
    idToken: string,
    service: WorkspaceServiceId,
    patch: { readEnabled?: boolean; writeEnabled?: boolean }
  ): Promise<{
    policy: import('../types/database').WorkspaceReadWritePolicy;
    policies: Record<string, import('../types/database').WorkspaceReadWritePolicy>;
  }> {
    return workspaceFetch('/api/workspace/connections/policy', idToken, null, {
      method: 'PATCH',
      body: JSON.stringify({ service, ...patch }),
    });
  },

  disconnectService(idToken: string, service: WorkspaceServiceId | 'all'): Promise<{ disconnected: boolean }> {
    return workspaceFetch('/api/workspace/connections/disconnect', idToken, null, {
      method: 'POST',
      body: JSON.stringify({ service }),
    });
  },

  // === Per-Flow Google OAuth Management ===
  getOAuthFlows(idToken: string): Promise<{
    flows: Record<GoogleOAuthFlowId, GoogleOAuthFlowCard>;
    orderedCoreFlows: GoogleOAuthFlowCard[];
    allFlows: GoogleOAuthFlowCard[];
    cloudConfig: GoogleCloudOAuthConfigSummary;
  }> {
    return workspaceFetch('/api/workspace/oauth/flows', idToken);
  },

  testOAuthFlow(idToken: string, flowId: GoogleOAuthFlowId): Promise<{ card: GoogleOAuthFlowCard }> {
    return workspaceFetch(`/api/workspace/oauth/flows/${encodeURIComponent(flowId)}/test`, idToken, null, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  refreshOAuthFlow(idToken: string, flowId: GoogleOAuthFlowId): Promise<{
    refreshed: boolean;
    reauthRequired: boolean;
    supportsSilentRefresh: boolean;
    card: GoogleOAuthFlowCard;
  }> {
    return workspaceFetch(`/api/workspace/oauth/flows/${encodeURIComponent(flowId)}/refresh`, idToken, null, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  disconnectOAuthFlow(idToken: string, flowId: GoogleOAuthFlowId | 'all'): Promise<{ disconnected: boolean; flowId: string }> {
    return workspaceFetch(`/api/workspace/oauth/flows/${encodeURIComponent(flowId)}/disconnect`, idToken, null, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  // === Gmail ===
  listGmail(
    idToken: string,
    googleAccessToken: string | null,
    query?: string
  ): Promise<{ messages: GmailMessageSummary[] }> {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return workspaceFetch(`/api/workspace/gmail/messages${qs}`, idToken, googleAccessToken);
  },

  readGmailMessage(
    idToken: string,
    googleAccessToken: string | null,
    id: string
  ): Promise<{ message: GmailMessageDetail }> {
    return workspaceFetch(`/api/workspace/gmail/messages/${encodeURIComponent(id)}`, idToken, googleAccessToken);
  },

  summarizeGmailThread(
    idToken: string,
    googleAccessToken: string | null,
    threadId: string
  ): Promise<{ summary: string; messageCount: number; warnings: string[] }> {
    return workspaceFetch(
      `/api/workspace/gmail/threads/${encodeURIComponent(threadId)}/summarize`,
      idToken,
      googleAccessToken,
      { method: 'POST' }
    );
  },

  createGmailDraft(
    idToken: string,
    googleAccessToken: string | null,
    payload: { to: string; subject: string; body: string; threadId?: string }
  ): Promise<{ draftId: string; messageId: string | null }> {
    return workspaceFetch('/api/workspace/gmail/drafts', idToken, googleAccessToken, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  sendGmailMessage(
    idToken: string,
    googleAccessToken: string | null,
    payload: { to: string; subject: string; body: string; threadId?: string; confirmed: boolean }
  ): Promise<{ sent: boolean; id: string }> {
    return workspaceFetch('/api/workspace/gmail/send', idToken, googleAccessToken, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  modifyGmailLabels(
    idToken: string,
    googleAccessToken: string | null,
    id: string,
    action: 'archive' | 'star' | 'unstar' | 'mark_read' | 'mark_unread' | 'trash',
    confirmed = false
  ): Promise<{ updated: boolean }> {
    return workspaceFetch(`/api/workspace/gmail/messages/${encodeURIComponent(id)}/labels`, idToken, googleAccessToken, {
      method: 'POST',
      body: JSON.stringify({ action, confirmed }),
    });
  },

  // === Google Calendar ===
  listCalendarEvents(
    idToken: string,
    googleAccessToken: string | null,
    query?: string
  ): Promise<{ events: CalendarEventItem[] }> {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return workspaceFetch(`/api/workspace/calendar/events${qs}`, idToken, googleAccessToken);
  },

  checkFreeBusy(
    idToken: string,
    googleAccessToken: string | null,
    timeMin: string,
    timeMax: string
  ): Promise<{ timeMin: string; timeMax: string; busyBlocks: Array<{ start: string; end: string }> }> {
    return workspaceFetch('/api/workspace/calendar/freebusy', idToken, googleAccessToken, {
      method: 'POST',
      body: JSON.stringify({ timeMin, timeMax }),
    });
  },

  summarizeSchedule(
    idToken: string,
    googleAccessToken: string | null
  ): Promise<{ eventCount: number; summary: string; events: CalendarEventItem[] }> {
    return workspaceFetch('/api/workspace/calendar/summarize', idToken, googleAccessToken, {
      method: 'POST',
    });
  },

  createCalendarEvent(
    idToken: string,
    googleAccessToken: string | null,
    payload: {
      summary: string;
      description?: string;
      location?: string;
      startIso: string;
      endIso: string;
      attendeeEmails?: string[];
      reminderMinutes?: number;
      confirmed: boolean;
    }
  ): Promise<{ event: any }> {
    return workspaceFetch('/api/workspace/calendar/events', idToken, googleAccessToken, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateCalendarEvent(
    idToken: string,
    googleAccessToken: string | null,
    eventId: string,
    updates: { summary?: string; startIso?: string; endIso?: string; reminderMinutes?: number; confirmed: boolean }
  ): Promise<{ event: any }> {
    return workspaceFetch(`/api/workspace/calendar/events/${encodeURIComponent(eventId)}`, idToken, googleAccessToken, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  cancelCalendarEvent(
    idToken: string,
    googleAccessToken: string | null,
    eventId: string,
    confirmed: boolean
  ): Promise<{ deleted: boolean }> {
    return workspaceFetch(`/api/workspace/calendar/events/${encodeURIComponent(eventId)}`, idToken, googleAccessToken, {
      method: 'DELETE',
      body: JSON.stringify({ confirmed }),
    });
  },

  // === Google Drive ===
  listDriveFiles(
    idToken: string,
    googleAccessToken: string | null,
    query?: string
  ): Promise<{ files: DriveFileItem[] }> {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return workspaceFetch(`/api/workspace/drive/files${qs}`, idToken, googleAccessToken);
  },

  readDriveFile(
    idToken: string,
    googleAccessToken: string | null,
    fileId: string
  ): Promise<{ id: string; name: string; mimeType: string; contentText: string; supported: boolean; warnings: string[] }> {
    return workspaceFetch(`/api/workspace/drive/files/${encodeURIComponent(fileId)}/read`, idToken, googleAccessToken);
  },

  uploadReportToDrive(
    idToken: string,
    googleAccessToken: string | null,
    payload: { title: string; content: string; asGoogleDoc?: boolean; confirmed: boolean }
  ): Promise<{ file: DriveFileItem }> {
    return workspaceFetch('/api/workspace/drive/files', idToken, googleAccessToken, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  renameDriveFile(
    idToken: string,
    googleAccessToken: string | null,
    fileId: string,
    newName: string,
    confirmed: boolean
  ): Promise<{ file: DriveFileItem }> {
    return workspaceFetch(`/api/workspace/drive/files/${encodeURIComponent(fileId)}`, idToken, googleAccessToken, {
      method: 'PATCH',
      body: JSON.stringify({ newName, confirmed }),
    });
  },

  // === Google Contacts ===
  listContacts(
    idToken: string,
    googleAccessToken: string | null,
    query?: string
  ): Promise<{ contacts: GoogleContactItem[] }> {
    const qs = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    return workspaceFetch(`/api/workspace/contacts${qs}`, idToken, googleAccessToken);
  },

  // === Google Tasks ===
  listTaskLists(
    idToken: string,
    googleAccessToken: string | null
  ): Promise<{ lists: GoogleTaskListItem[] }> {
    return workspaceFetch('/api/workspace/tasks/lists', idToken, googleAccessToken);
  },

  listTasks(
    idToken: string,
    googleAccessToken: string | null,
    tasklistId = '@default',
    showCompleted = true
  ): Promise<{ tasks: GoogleTaskItem[] }> {
    const params = new URLSearchParams({
      tasklistId,
      showCompleted: showCompleted ? 'true' : 'false',
    });
    return workspaceFetch(`/api/workspace/tasks?${params.toString()}`, idToken, googleAccessToken);
  },

  createTask(
    idToken: string,
    googleAccessToken: string | null,
    payload: { title: string; notes?: string; due?: string; tasklistId?: string; confirmed: boolean }
  ): Promise<{ task: GoogleTaskItem }> {
    return workspaceFetch('/api/workspace/tasks', idToken, googleAccessToken, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  toggleTaskStatus(
    idToken: string,
    googleAccessToken: string | null,
    taskId: string,
    completed: boolean,
    tasklistId = '@default'
  ): Promise<{ task: GoogleTaskItem }> {
    return workspaceFetch(`/api/workspace/tasks/${encodeURIComponent(taskId)}`, idToken, googleAccessToken, {
      method: 'PATCH',
      body: JSON.stringify({ completed, tasklistId }),
    });
  },
};

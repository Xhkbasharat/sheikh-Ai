import type { GoogleOAuthFlowId, WorkspaceServiceId } from '../types/database';

export interface GoogleOAuthFlowDefinition {
  id: GoogleOAuthFlowId;
  name: string;
  shortName: string;
  category: 'Identity' | 'Google Workspace' | 'YouTube Creator Studio';
  workspaceService: WorkspaceServiceId | 'identity';
  scopes: readonly string[];
  description: string;
  apiEndpointLabel: string;
  incrementalReason: string;
  incompatibleWith: readonly GoogleOAuthFlowId[];
}

export const GOOGLE_OAUTH_FLOW_DEFINITIONS: Record<GoogleOAuthFlowId, GoogleOAuthFlowDefinition> = {
  google_basic: {
    id: 'google_basic',
    name: 'Google Account',
    shortName: 'Basic Sign-In',
    category: 'Identity',
    workspaceService: 'identity',
    scopes: ['openid', 'email', 'profile'],
    description: 'Verifies your Google identity (name, email, avatar) with minimal basic profile permissions.',
    apiEndpointLabel: 'OpenID Connect UserInfo',
    incrementalReason: 'Requested on initial Google sign-in only.',
    incompatibleWith: [],
  },
  google_drive: {
    id: 'google_drive',
    name: 'Google Drive',
    shortName: 'Drive File Access',
    category: 'Google Workspace',
    workspaceService: 'drive',
    scopes: ['https://www.googleapis.com/auth/drive.file'],
    description: 'Allows SHEIKH AI to create, read, and manage files opened or created with this app.',
    apiEndpointLabel: 'Google Drive API v3',
    incrementalReason: 'Requested only when Google Drive is opened or connected.',
    incompatibleWith: ['youtube_read', 'youtube_manage', 'youtube_upload', 'youtube_analytics', 'youtube_revenue'],
  },
  youtube_read: {
    id: 'youtube_read',
    name: 'YouTube Channel',
    shortName: 'Channel Read',
    category: 'YouTube Creator Studio',
    workspaceService: 'youtube',
    scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
    description: 'Read-only access to your YouTube channel profile, uploaded videos, and playlists.',
    apiEndpointLabel: 'YouTube Data API v3 (Read)',
    incrementalReason: 'Requested when YouTube Studio is opened. Never combined with youtube.force-ssl.',
    incompatibleWith: ['youtube_manage', 'youtube_upload', 'google_drive'],
  },
  youtube_manage: {
    id: 'youtube_manage',
    name: 'YouTube Management',
    shortName: 'Channel Write',
    category: 'YouTube Creator Studio',
    workspaceService: 'youtube',
    scopes: ['https://www.googleapis.com/auth/youtube.force-ssl'],
    description: 'Confirmed write access for updating video titles, descriptions, tags, privacy, and playlists.',
    apiEndpointLabel: 'YouTube Data API v3 (Write)',
    incrementalReason: 'Requested only when editing video metadata or creating playlists.',
    incompatibleWith: ['youtube_read', 'youtube_upload', 'google_drive'],
  },
  youtube_upload: {
    id: 'youtube_upload',
    name: 'YouTube Upload Only',
    shortName: 'Video Upload',
    category: 'YouTube Creator Studio',
    workspaceService: 'youtube',
    scopes: ['https://www.googleapis.com/auth/youtube.upload'],
    description: 'Narrow permission limited strictly to uploading new videos without full channel management.',
    apiEndpointLabel: 'YouTube Data API v3 (Upload)',
    incrementalReason: 'Requested only for dedicated video upload tasks.',
    incompatibleWith: ['youtube_read', 'youtube_manage', 'google_drive'],
  },
  youtube_analytics: {
    id: 'youtube_analytics',
    name: 'YouTube Analytics',
    shortName: 'Analytics v2',
    category: 'YouTube Creator Studio',
    workspaceService: 'youtube',
    scopes: ['https://www.googleapis.com/auth/yt-analytics.readonly'],
    description: 'Read-only YouTube views, watch hours, retention, likes, comments, and subscriber growth.',
    apiEndpointLabel: 'YouTube Analytics API v2',
    incrementalReason: 'Requested only when performance analytics metrics are requested.',
    incompatibleWith: ['google_drive'],
  },
  youtube_revenue: {
    id: 'youtube_revenue',
    name: 'YouTube Revenue Analytics',
    shortName: 'Revenue Metrics',
    category: 'YouTube Creator Studio',
    workspaceService: 'youtube',
    scopes: ['https://www.googleapis.com/auth/yt-analytics-monetary.readonly'],
    description: 'Separate read-only monetization metrics (estimated revenue, ad revenue, CPM) for YPP channels.',
    apiEndpointLabel: 'YouTube Analytics Monetary v2',
    incrementalReason: 'Requested only when Revenue Analytics is explicitly opened or enabled.',
    incompatibleWith: ['google_drive'],
  },
  gmail: {
    id: 'gmail',
    name: 'Gmail',
    shortName: 'Gmail Inbox & Drafts',
    category: 'Google Workspace',
    workspaceService: 'gmail',
    scopes: ['https://www.googleapis.com/auth/gmail.modify'],
    description: 'Read inbox threads, create drafts, manage labels, and send confirmed emails.',
    apiEndpointLabel: 'Gmail API v1',
    incrementalReason: 'Requested only when Gmail Studio or email actions are connected.',
    incompatibleWith: ['youtube_read', 'youtube_manage', 'youtube_upload', 'youtube_analytics', 'youtube_revenue'],
  },
  calendar: {
    id: 'calendar',
    name: 'Google Calendar',
    shortName: 'Calendar Events',
    category: 'Google Workspace',
    workspaceService: 'calendar',
    scopes: ['https://www.googleapis.com/auth/calendar.events'],
    description: 'View upcoming events, check availability, and create or update confirmed calendar events.',
    apiEndpointLabel: 'Google Calendar API v3',
    incrementalReason: 'Requested only when Calendar Assistant is connected.',
    incompatibleWith: ['youtube_read', 'youtube_manage', 'youtube_upload', 'youtube_analytics', 'youtube_revenue'],
  },
  contacts: {
    id: 'contacts',
    name: 'Google Contacts',
    shortName: 'People Directory',
    category: 'Google Workspace',
    workspaceService: 'contacts',
    scopes: ['https://www.googleapis.com/auth/contacts.readonly'],
    description: 'Read-only lookup of your Google Contacts via the People API.',
    apiEndpointLabel: 'Google People API v1',
    incrementalReason: 'Requested only when Google Contacts is opened or searched.',
    incompatibleWith: ['youtube_read', 'youtube_manage', 'youtube_upload', 'youtube_analytics', 'youtube_revenue'],
  },
  tasks: {
    id: 'tasks',
    name: 'Google Tasks',
    shortName: 'Tasks Sync',
    category: 'Google Workspace',
    workspaceService: 'tasks',
    scopes: ['https://www.googleapis.com/auth/tasks'],
    description: 'Read task lists and create or complete Google Tasks with user confirmation.',
    apiEndpointLabel: 'Google Tasks API v1',
    incrementalReason: 'Requested only when Google Tasks is opened or connected.',
    incompatibleWith: ['youtube_read', 'youtube_manage', 'youtube_upload', 'youtube_analytics', 'youtube_revenue'],
  },
};

export const CORE_GOOGLE_YOUTUBE_FLOW_ORDER: readonly GoogleOAuthFlowId[] = [
  'google_basic',
  'google_drive',
  'youtube_read',
  'youtube_manage',
  'youtube_analytics',
  'youtube_revenue',
];

export const ALL_GOOGLE_OAUTH_FLOW_IDS: readonly GoogleOAuthFlowId[] = [
  'google_basic',
  'google_drive',
  'youtube_read',
  'youtube_manage',
  'youtube_upload',
  'youtube_analytics',
  'youtube_revenue',
  'gmail',
  'calendar',
  'contacts',
  'tasks',
];

export class InvalidOAuthScopeCombinationError extends Error {
  code = 'OAUTH_INVALID_SCOPE_COMBINATION';
  requestedScopes: string[];
  flowId?: GoogleOAuthFlowId;

  constructor(message: string, requestedScopes: string[], flowId?: GoogleOAuthFlowId) {
    super(message);
    this.name = 'InvalidOAuthScopeCombinationError';
    this.requestedScopes = requestedScopes;
    this.flowId = flowId;
  }
}

export function normalizeOAuthScopes(scopes: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of scopes) {
    const clean = String(raw || '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

/**
 * Validates that an authorization request NEVER combines scopes that Google OAuth
 * rejects together or that violate SHEIKH AI's separate incremental authorization design.
 */
export function assertValidOAuthScopeCombination(
  scopes: readonly string[],
  flowId?: GoogleOAuthFlowId
): string[] {
  const normalized = normalizeOAuthScopes(scopes);
  if (normalized.length === 0) {
    throw new InvalidOAuthScopeCombinationError(
      'At least one OAuth scope must be specified.',
      normalized,
      flowId
    );
  }

  const has = (substr: string) => normalized.some((s) => s.includes(substr));
  const exact = (scope: string) => normalized.includes(scope);

  // Rule 1: NEVER request youtube.readonly and youtube.force-ssl together
  if (
    exact('https://www.googleapis.com/auth/youtube.readonly') &&
    exact('https://www.googleapis.com/auth/youtube.force-ssl')
  ) {
    throw new InvalidOAuthScopeCombinationError(
      'Blocked invalid OAuth request: youtube.readonly and youtube.force-ssl cannot be requested together.',
      normalized,
      flowId
    );
  }

  // Rule 2: NEVER request youtube.readonly and youtube.upload together
  if (
    exact('https://www.googleapis.com/auth/youtube.readonly') &&
    exact('https://www.googleapis.com/auth/youtube.upload')
  ) {
    throw new InvalidOAuthScopeCombinationError(
      'Blocked invalid OAuth request: youtube.readonly and youtube.upload cannot be requested together.',
      normalized,
      flowId
    );
  }

  // Rule 3: NEVER request youtube.force-ssl and youtube.upload together
  if (
    exact('https://www.googleapis.com/auth/youtube.force-ssl') &&
    exact('https://www.googleapis.com/auth/youtube.upload')
  ) {
    throw new InvalidOAuthScopeCombinationError(
      'Blocked invalid OAuth request: youtube.force-ssl and youtube.upload should be requested as separate flows.',
      normalized,
      flowId
    );
  }

  // Rule 4: NEVER combine Google Drive with YouTube or YouTube Analytics scopes
  const hasDrive = has('/auth/drive');
  const hasYouTubeData = has('/auth/youtube');
  const hasYouTubeAnalytics = has('/auth/yt-analytics');
  if (hasDrive && (hasYouTubeData || hasYouTubeAnalytics)) {
    throw new InvalidOAuthScopeCombinationError(
      'Blocked invalid OAuth request: Google Drive and YouTube scopes cannot be combined in one authorization request.',
      normalized,
      flowId
    );
  }

  // Rule 5: NEVER combine Analytics and Revenue Analytics or YouTube Data + Analytics in one popup
  if (
    exact('https://www.googleapis.com/auth/yt-analytics.readonly') &&
    exact('https://www.googleapis.com/auth/yt-analytics-monetary.readonly')
  ) {
    throw new InvalidOAuthScopeCombinationError(
      'Blocked invalid OAuth request: YouTube Analytics and YouTube Revenue Analytics must be requested in separate flows.',
      normalized,
      flowId
    );
  }

  if (hasYouTubeData && hasYouTubeAnalytics) {
    throw new InvalidOAuthScopeCombinationError(
      'Blocked invalid OAuth request: YouTube Data and YouTube Analytics scopes must be requested separately.',
      normalized,
      flowId
    );
  }

  // Rule 6: NEVER bundle multiple Google Workspace services into one request
  const clusters = [
    has('/auth/gmail'),
    has('/auth/calendar'),
    hasDrive,
    hasYouTubeData,
    exact('https://www.googleapis.com/auth/yt-analytics.readonly'),
    exact('https://www.googleapis.com/auth/yt-analytics-monetary.readonly'),
    has('/auth/contacts'),
    has('/auth/tasks'),
  ].filter(Boolean).length;

  if (clusters > 1) {
    throw new InvalidOAuthScopeCombinationError(
      'Blocked invalid OAuth request: multiple Google service clusters cannot be bundled into one authorization popup.',
      normalized,
      flowId
    );
  }

  return normalized;
}

export function resolveFlowIdFromScopes(scopes: readonly string[]): GoogleOAuthFlowId {
  const normalized = assertValidOAuthScopeCombination(scopes);
  if (normalized.every((s) => s === 'openid' || s === 'email' || s === 'profile')) {
    return 'google_basic';
  }
  for (const flowId of ALL_GOOGLE_OAUTH_FLOW_IDS) {
    if (flowId === 'google_basic') continue;
    const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
    if (def.scopes.some((s) => normalized.includes(s))) {
      return flowId;
    }
  }
  throw new InvalidOAuthScopeCombinationError(
    'Unrecognized OAuth scope request; select a supported incremental Google or YouTube flow.',
    normalized
  );
}

export function getFlowIdsForWorkspaceService(
  service: WorkspaceServiceId,
  mode: 'read' | 'write' | 'upload' | 'analytics' | 'revenue' = 'read'
): GoogleOAuthFlowId[] {
  switch (service) {
    case 'gmail':
      return ['gmail'];
    case 'calendar':
      return ['calendar'];
    case 'drive':
      return ['google_drive'];
    case 'contacts':
      return ['contacts'];
    case 'tasks':
      return ['tasks'];
    case 'youtube':
      if (mode === 'write') return ['youtube_manage'];
      if (mode === 'upload') return ['youtube_upload', 'youtube_manage'];
      if (mode === 'analytics') return ['youtube_analytics'];
      if (mode === 'revenue') return ['youtube_revenue'];
      return ['youtube_read', 'youtube_manage'];
    default:
      return [];
  }
}

export function sanitizeScopesForLog(scopes: readonly string[]): string[] {
  return normalizeOAuthScopes(scopes).map((s) =>
    s.replace(/^https:\/\/www\.googleapis\.com\/auth\//, '')
  );
}

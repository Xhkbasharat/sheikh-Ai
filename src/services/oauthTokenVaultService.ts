import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  ALL_GOOGLE_OAUTH_FLOW_IDS,
  assertValidOAuthScopeCombination,
  CORE_GOOGLE_YOUTUBE_FLOW_ORDER,
  GOOGLE_OAUTH_FLOW_DEFINITIONS,
  sanitizeScopesForLog,
} from '../config/googleOAuthFlows.ts';
import { requireUserUid, toIsoOrNull, userCol } from '../lib/firestore.ts';
import { upsertServiceConnection } from './browserAutomationService.ts';
import { writeWorkspaceAuditLog } from './promptInjectionGuard.ts';
import type {
  GoogleCloudOAuthConfigSummary,
  GoogleOAuthFlowCard,
  GoogleOAuthFlowId,
  GoogleOAuthFlowStatus,
  WorkspaceServiceId,
} from '../types/database.ts';

interface VaultTokenPayload {
  accessToken: string;
  refreshToken: string | null;
  expiresAtMs: number;
  issuedAtMs: number;
  grantedScopes: string[];
  requestedScopes: string[];
  accountEmail: string | null;
}

interface EncryptedVaultEntry {
  ivHex: string;
  tagHex: string;
  ciphertextHex: string;
  expiresAtMs: number;
  grantedScopes: string[];
  accountEmail: string | null;
}

interface FlowMetadataState {
  flowId: GoogleOAuthFlowId;
  status: GoogleOAuthFlowStatus;
  requestedScopes: string[];
  grantedScopes: string[];
  accountEmail: string | null;
  accountIdentity: string | null;
  expiresAt: string | null;
  supportsSilentRefresh: boolean;
  lastVerifiedAt: string | null;
  lastApiTestAt: string | null;
  lastApiTestOk: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  updatedAt: string;
}

const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function getVaultKey(): Buffer {
  const configured = (process.env.OAUTH_VAULT_SECRET || process.env.SESSION_SECRET || '').trim();
  if (configured.length >= 16) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  return EPHEMERAL_FALLBACK_KEY;
}

function encryptVaultPayload(payload: VaultTokenPayload): EncryptedVaultEntry {
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ivHex: iv.toString('hex'),
    tagHex: tag.toString('hex'),
    ciphertextHex: ciphertext.toString('hex'),
    expiresAtMs: payload.expiresAtMs,
    grantedScopes: [...payload.grantedScopes],
    accountEmail: payload.accountEmail,
  };
}

function decryptVaultPayload(entry: EncryptedVaultEntry): VaultTokenPayload | null {
  try {
    const key = getVaultKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(entry.ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(entry.tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(entry.ciphertextHex, 'hex')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8')) as VaultTokenPayload;
  } catch {
    return null;
  }
}

// Backend-only encrypted vault: key is `${uid}:${flowId}`
const encryptedTokenVault = new Map<string, EncryptedVaultEntry>();
// In-memory short TTL cache for tokeninfo checks (avoids repeated Google tokeninfo calls; stores hashed key -> scopes/email/exp)
const tokenInfoCache = new Map<
  string,
  { scopes: string[]; email: string | null; expiresAtMs: number; checkedAtMs: number }
>();

function vaultKey(uid: string, flowId: GoogleOAuthFlowId): string {
  return `${uid}:${flowId}`;
}

function hashTokenForCache(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

interface PendingGoogleOAuthState {
  state: string;
  uid: string;
  userId: number;
  flowId: GoogleOAuthFlowId;
  expectedEmail: string | null;
  requestedScopes: string[];
  codeVerifier: string;
  redirectUri: string;
  createdAtMs: number;
}

const pendingGoogleOAuthStates = new Map<string, PendingGoogleOAuthState>();
const OAUTH_STATE_TTL_MS = 10 * 60_000;

function pruneExpiredOAuthStates(): void {
  const cutoff = Date.now() - OAUTH_STATE_TTL_MS;
  for (const [key, val] of pendingGoogleOAuthStates.entries()) {
    if (val.createdAtMs < cutoff) {
      pendingGoogleOAuthStates.delete(key);
    }
  }
}

function toBase64Url(buf: Buffer): string {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export const EXPECTED_GOOGLE_WEB_OAUTH_CLIENT_ID =
  '338211081417-vv3edmqp9p28894bvlmk0dpsfadl27sl.apps.googleusercontent.com';

interface ResolvedGoogleOAuthCredentials {
  clientId: string;
  expectedClientId: string;
  clientIdSource: 'GOOGLE_OAUTH_CLIENT_ID' | 'firebase-applet-config.json' | 'expected_web_client_id';
  clientIdMatchesExpected: boolean;
  envClientIdMismatch: boolean;
  firebaseClientIdMismatch: boolean;
  clientSecret: string;
  clientSecretConfigured: boolean;
  clientSecretSource: 'GOOGLE_OAUTH_CLIENT_SECRET' | 'none';
  sanitizationNotes: string[];
  misnamedSecretEnvVars: string[];
}

const CLIENT_VALIDATION_CACHE_TTL_MS = 60_000;
let cachedClientValidation: {
  credHash: string;
  checkedAtMs: number;
  status: 'valid' | 'invalid_client' | 'not_configured' | 'mismatch' | 'unchecked';
  message: string | null;
} | null = null;

function sanitizeOAuthCredentialString(
  raw: string | undefined,
  envVarName: string,
  isSecret: boolean
): { value: string; notes: string[]; isPlaceholder: boolean } {
  if (typeof raw !== 'string' || raw.length === 0) {
    return { value: '', notes: [], isPlaceholder: false };
  }
  const notes: string[] = [];
  let val = raw.replace(/[\uFEFF\u200B-\u200D]/g, '');
  if (val !== raw) {
    notes.push(`Removed invisible zero-width/BOM characters from ${envVarName}.`);
  }

  const beforeTrim = val;
  val = val.trim();
  if (val !== beforeTrim) {
    notes.push(`Trimmed leading/trailing whitespace or newlines from ${envVarName}.`);
  }

  // Strip accidental matching surrounding quotes (e.g., "..." or '...')
  if (
    val.length >= 2 &&
    ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
  ) {
    val = val.slice(1, -1).trim();
    notes.push(`Removed surrounding quotes from ${envVarName}.`);
  }

  // Strip accidental KEY=VALUE paste in Secrets UI (quoted or unquoted)
  const eqPrefix = `${envVarName}=`;
  if (val.startsWith(eqPrefix)) {
    val = val.slice(eqPrefix.length).trim();
    notes.push(`Removed accidental '${envVarName}=' prefix from secret value.`);
    if (
      val.length >= 2 &&
      ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
    ) {
      val = val.slice(1, -1).trim();
      notes.push(`Removed surrounding quotes from ${envVarName}.`);
    }
  }

  // Strip accidental embedded CR/LF line breaks
  if (/[\r\n]/.test(val)) {
    val = val.replace(/[\r\n]+/g, '');
    notes.push(`Removed embedded newline characters from ${envVarName}.`);
  }

  if (/\s/.test(val)) {
    notes.push(
      `Detected internal whitespace inside ${envVarName}; re-copy the exact credential from Google Cloud Console without spaces.`
    );
  }

  if (isSecret && val.length > 0) {
    if (val.endsWith('.apps.googleusercontent.com')) {
      notes.push(
        `${envVarName} looks like an OAuth Client ID (.apps.googleusercontent.com) rather than a Client Secret.`
      );
    } else if (val.startsWith('AIza')) {
      notes.push(
        `${envVarName} looks like a Google API Key (AIza...) rather than a Google OAuth Client Secret.`
      );
    }
  }

  const lower = val.toLowerCase();
  const isPlaceholder =
    val.length === 0 ||
    (isSecret &&
      (lower.startsWith('my_') ||
        lower.startsWith('your_') ||
        lower.includes('placeholder') ||
        lower.includes('changeme') ||
        lower === 'null' ||
        lower === 'undefined' ||
        /^<.*>$/.test(val)));

  if (isPlaceholder && val.length > 0) {
    notes.push(`Ignored placeholder value in ${envVarName}.`);
    return { value: '', notes, isPlaceholder: true };
  }

  return { value: val, notes, isPlaceholder: false };
}

export function resolveGoogleOAuthCredentials(): ResolvedGoogleOAuthCredentials {
  const cfg = readFirebaseAppletConfig();
  const firebaseClientRaw = typeof cfg.oAuthClientId === 'string' ? cfg.oAuthClientId : '';
  const sanitizedFirebaseId = sanitizeOAuthCredentialString(
    firebaseClientRaw,
    'firebase-applet-config.json:oAuthClientId',
    false
  );
  const sanitizedEnvId = sanitizeOAuthCredentialString(
    process.env.GOOGLE_OAUTH_CLIENT_ID,
    'GOOGLE_OAUTH_CLIENT_ID',
    false
  );
  const sanitizedSecret = sanitizeOAuthCredentialString(
    process.env.GOOGLE_OAUTH_CLIENT_SECRET,
    'GOOGLE_OAUTH_CLIENT_SECRET',
    true
  );

  const notes: string[] = [...sanitizedEnvId.notes, ...sanitizedSecret.notes];

  const envClientIdMismatch = Boolean(
    sanitizedEnvId.value && sanitizedEnvId.value !== EXPECTED_GOOGLE_WEB_OAUTH_CLIENT_ID
  );
  const firebaseClientIdMismatch = Boolean(
    sanitizedFirebaseId.value && sanitizedFirebaseId.value !== EXPECTED_GOOGLE_WEB_OAUTH_CLIENT_ID
  );

  if (envClientIdMismatch) {
    notes.push(
      `GOOGLE_OAUTH_CLIENT_ID does not match expected Web OAuth Client ID (${EXPECTED_GOOGLE_WEB_OAUTH_CLIENT_ID}).`
    );
  }
  if (firebaseClientIdMismatch) {
    notes.push(
      `firebase-applet-config.json oAuthClientId differs from expected Web OAuth Client ID (${EXPECTED_GOOGLE_WEB_OAUTH_CLIENT_ID}).`
    );
  }

  // Always enforce the exact project Web OAuth Client ID for authorization & token exchange
  const clientId = EXPECTED_GOOGLE_WEB_OAUTH_CLIENT_ID;
  const clientIdSource: ResolvedGoogleOAuthCredentials['clientIdSource'] =
    sanitizedEnvId.value === EXPECTED_GOOGLE_WEB_OAUTH_CLIENT_ID
      ? 'GOOGLE_OAUTH_CLIENT_ID'
      : sanitizedFirebaseId.value === EXPECTED_GOOGLE_WEB_OAUTH_CLIENT_ID
      ? 'firebase-applet-config.json'
      : 'expected_web_client_id';

  const misnamedSecretEnvVars = [
    'GOOGLE_CLIENT_SECRET',
    'OAUTH_CLIENT_SECRET',
    'GOOGLE_OAUTH_SECRET',
    'CLIENT_SECRET',
    'VITE_GOOGLE_OAUTH_CLIENT_SECRET',
    'GOOGLE_CLIENT_ID',
    'VITE_GOOGLE_OAUTH_CLIENT_ID',
  ].filter((name) => Boolean((process.env[name] || '').trim()));

  if (misnamedSecretEnvVars.length > 0 && !sanitizedSecret.value) {
    notes.push(
      `Found alternative env var(s) [${misnamedSecretEnvVars.join(', ')}] — server OAuth requires GOOGLE_OAUTH_CLIENT_SECRET.`
    );
  }

  return {
    clientId,
    expectedClientId: EXPECTED_GOOGLE_WEB_OAUTH_CLIENT_ID,
    clientIdSource,
    clientIdMatchesExpected: !envClientIdMismatch && !firebaseClientIdMismatch,
    envClientIdMismatch,
    firebaseClientIdMismatch,
    clientSecret: sanitizedSecret.value,
    clientSecretConfigured: Boolean(sanitizedSecret.value),
    clientSecretSource: sanitizedSecret.value ? 'GOOGLE_OAUTH_CLIENT_SECRET' : 'none',
    sanitizationNotes: notes,
    misnamedSecretEnvVars,
  };
}

function formatInvalidClientMessage(
  creds: ResolvedGoogleOAuthCredentials,
  upstreamDescription?: string | null
): string {
  const detail = upstreamDescription ? `${upstreamDescription} ` : '';
  const hint =
    creds.sanitizationNotes.length > 0 ? ` (${creds.sanitizationNotes.join(' ')})` : '';
  return (
    `${detail}Google rejected GOOGLE_OAUTH_CLIENT_SECRET for Web OAuth Client ${creds.clientId}. ` +
    `Verify in Google Cloud Console (APIs & Services -> Credentials -> ${creds.clientId}) that the active Client Secret is copied exactly into server Secrets as GOOGLE_OAUTH_CLIENT_SECRET with no extra quotes or spaces, then restart/redeploy.${hint}`
  ).trim();
}

export async function validateGoogleOAuthClientCredentials(
  activeOrigin = '',
  forceRefresh = false
): Promise<{
  status: 'valid' | 'invalid_client' | 'not_configured' | 'mismatch' | 'unchecked';
  message: string | null;
}> {
  const creds = resolveGoogleOAuthCredentials();
  if (!creds.clientIdMatchesExpected) {
    return {
      status: 'mismatch',
      message: `GOOGLE_OAUTH_CLIENT_ID mismatch: expected ${creds.expectedClientId}. Update or remove the stale GOOGLE_OAUTH_CLIENT_ID env var.`,
    };
  }
  if (!creds.clientSecretConfigured) {
    return {
      status: 'not_configured',
      message:
        'GOOGLE_OAUTH_CLIENT_SECRET is not set in server Secrets. Add it in Settings -> Secrets to enable server-side Authorization Code exchange.',
    };
  }

  const credHash = crypto
    .createHash('sha256')
    .update(`${creds.clientId}:${creds.clientSecret}`)
    .digest('hex');

  if (
    !forceRefresh &&
    cachedClientValidation &&
    cachedClientValidation.credHash === credHash &&
    Date.now() - cachedClientValidation.checkedAtMs < CLIENT_VALIDATION_CACHE_TTL_MS
  ) {
    return {
      status: cachedClientValidation.status,
      message: cachedClientValidation.message,
    };
  }

  try {
    const form = new URLSearchParams({
      code: '__sheikh_client_credential_probe__',
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      redirect_uri: getGoogleOAuthCallbackUrl(activeOrigin),
      grant_type: 'authorization_code',
    });
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(8_000),
    });
    const json = await res.json().catch(() => ({}));
    const errCode = typeof json?.error === 'string' ? json.error : '';
    const errDesc = typeof json?.error_description === 'string' ? json.error_description : null;

    let status: 'valid' | 'invalid_client' | 'unchecked' = 'unchecked';
    let message: string | null = null;

    if (errCode === 'invalid_grant' || res.ok) {
      status = 'valid';
      message = `Google verified Web OAuth Client (${creds.clientId}) and server GOOGLE_OAUTH_CLIENT_SECRET.`;
    } else if (errCode === 'invalid_client') {
      status = 'invalid_client';
      message = formatInvalidClientMessage(creds, errDesc || 'The provided client secret is invalid.');
    } else {
      status = 'unchecked';
      message = errDesc || `Google OAuth token endpoint returned ${errCode || `HTTP ${res.status}`}.`;
    }

    cachedClientValidation = {
      credHash,
      checkedAtMs: Date.now(),
      status,
      message,
    };
    return { status, message };
  } catch (err: any) {
    return {
      status: 'unchecked',
      message: err?.message || 'Could not reach Google OAuth token endpoint to validate client credentials.',
    };
  }
}

export function isGoogleAuthCodeFlowConfigured(): boolean {
  const creds = resolveGoogleOAuthCredentials();
  return Boolean(creds.clientId && creds.clientSecretConfigured);
}

export function getGoogleOAuthCallbackUrl(activeOrigin: string): string {
  const base = (process.env.APP_URL || activeOrigin || 'http://localhost:3000').replace(/\/+$/, '');
  return `${base}/api/workspace/oauth/google/callback`;
}

export async function createGoogleOAuthAuthorizationSession(params: {
  userId: number;
  uid: string;
  flowId: GoogleOAuthFlowId;
  expectedEmail?: string | null;
  origin: string;
  requestedScopes?: string[];
}): Promise<{
  flowId: GoogleOAuthFlowId;
  authUrl: string;
  callbackUrl: string;
  authCodeFlowEnabled: boolean;
  requestedScopes: string[];
  expiresInSec: number;
}> {
  const { userId, uid, flowId, expectedEmail, origin } = params;
  const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
  const requestedScopes = assertValidOAuthScopeCombination(
    params.requestedScopes && params.requestedScopes.length > 0 ? params.requestedScopes : def.scopes,
    flowId
  );
  const creds = resolveGoogleOAuthCredentials();
  if (!creds.clientId) {
    throw new Error('Google OAuth Client ID is not configured.');
  }

  pruneExpiredOAuthStates();
  const state = toBase64Url(crypto.randomBytes(32));
  const codeVerifier = toBase64Url(crypto.randomBytes(64));
  const codeChallenge = toBase64Url(crypto.createHash('sha256').update(codeVerifier).digest());
  const callbackUrl = getGoogleOAuthCallbackUrl(origin);

  pendingGoogleOAuthStates.set(state, {
    state,
    uid,
    userId,
    flowId,
    expectedEmail: expectedEmail ? expectedEmail.trim() : null,
    requestedScopes,
    codeVerifier,
    redirectUri: callbackUrl,
    createdAtMs: Date.now(),
  });

  const authParams = new URLSearchParams({
    client_id: creds.clientId,
    redirect_uri: callbackUrl,
    response_type: 'code',
    scope: requestedScopes.join(' '),
    access_type: 'offline',
    prompt: flowId === 'google_basic' ? 'select_account' : 'consent select_account',
    include_granted_scopes: 'false',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  if (expectedEmail && expectedEmail.trim()) {
    authParams.set('login_hint', expectedEmail.trim());
  }

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`;
  await writeWorkspaceAuditLog(
    userId,
    auditServiceForFlow(def.workspaceService),
    'OAUTH_AUTH_SESSION_STARTED',
    flowId,
    'initiated',
    `Initiated isolated OAuth 2.0 PKCE session for ${flowId} [${sanitizeScopesForLog(requestedScopes).join(', ')}].`
  );

  return {
    flowId,
    authUrl,
    callbackUrl,
    authCodeFlowEnabled: isGoogleAuthCodeFlowConfigured(),
    requestedScopes,
    expiresInSec: Math.floor(OAUTH_STATE_TTL_MS / 1000),
  };
}

export async function handleGoogleOAuthCallbackCode(params: {
  state: string;
  code?: string | null;
  error?: string | null;
  errorDescription?: string | null;
}): Promise<{
  ok: boolean;
  flowId: GoogleOAuthFlowId | null;
  card: GoogleOAuthFlowCard | null;
  errorCode: string | null;
  errorMessage: string | null;
}> {
  pruneExpiredOAuthStates();
  const stateKey = String(params.state || '').trim();
  const pending = stateKey ? pendingGoogleOAuthStates.get(stateKey) : undefined;
  if (stateKey) {
    pendingGoogleOAuthStates.delete(stateKey);
  }

  if (!pending || Date.now() - pending.createdAtMs > OAUTH_STATE_TTL_MS) {
    return {
      ok: false,
      flowId: null,
      card: null,
      errorCode: 'invalid_oauth_state',
      errorMessage: 'OAuth authorization state is missing or expired. Restart the Connect flow.',
    };
  }

  if (params.error) {
    const errCode = String(params.error).slice(0, 120);
    const errMsg = String(params.errorDescription || params.error).slice(0, 500);
    const card = await recordFlowOAuthError({
      userId: pending.userId,
      uid: pending.uid,
      flowId: pending.flowId,
      errorCode: errCode,
      errorMessage: errMsg,
      requestedScopes: pending.requestedScopes,
    });
    return {
      ok: false,
      flowId: pending.flowId,
      card,
      errorCode: errCode,
      errorMessage: card.errorMessage || errMsg,
    };
  }

  const code = String(params.code || '').trim();
  if (!code) {
    const card = await recordFlowOAuthError({
      userId: pending.userId,
      uid: pending.uid,
      flowId: pending.flowId,
      errorCode: 'missing_auth_code',
      errorMessage: `Google OAuth callback for ${GOOGLE_OAUTH_FLOW_DEFINITIONS[pending.flowId].name} did not include an authorization code.`,
      requestedScopes: pending.requestedScopes,
    });
    return {
      ok: false,
      flowId: pending.flowId,
      card,
      errorCode: 'missing_auth_code',
      errorMessage: card.errorMessage,
    };
  }

  return exchangeGoogleOAuthAuthorizationCode({
    userId: pending.userId,
    uid: pending.uid,
    flowId: pending.flowId,
    code,
    redirectUri: pending.redirectUri,
    codeVerifier: pending.codeVerifier,
    expectedEmail: pending.expectedEmail,
    requestedScopes: pending.requestedScopes,
  });
}

export async function exchangeGoogleOAuthAuthorizationCode(params: {
  userId: number;
  uid: string;
  flowId: GoogleOAuthFlowId;
  code: string;
  redirectUri: string;
  codeVerifier?: string;
  expectedEmail?: string | null;
  requestedScopes?: string[];
}): Promise<{
  ok: boolean;
  flowId: GoogleOAuthFlowId;
  card: GoogleOAuthFlowCard;
  errorCode: string | null;
  errorMessage: string | null;
}> {
  const { userId, uid, flowId } = params;
  const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
  const requestedScopes = assertValidOAuthScopeCombination(
    params.requestedScopes && params.requestedScopes.length > 0 ? params.requestedScopes : def.scopes,
    flowId
  );
  const creds = resolveGoogleOAuthCredentials();
  const clientId = creds.clientId;
  const clientSecret = creds.clientSecret;

  if (creds.envClientIdMismatch) {
    const card = await recordFlowOAuthError({
      userId,
      uid,
      flowId,
      errorCode: 'client_id_mismatch',
      errorMessage: `Server GOOGLE_OAUTH_CLIENT_ID does not match expected Web OAuth Client ID (${creds.expectedClientId}).`,
      requestedScopes,
    });
    return {
      ok: false,
      flowId,
      card,
      errorCode: 'client_id_mismatch',
      errorMessage: card.errorMessage,
    };
  }

  if (!clientId || !clientSecret) {
    const card = await recordFlowOAuthError({
      userId,
      uid,
      flowId,
      errorCode: 'oauth_client_secret_missing',
      errorMessage:
        'Server-side authorization code exchange requires GOOGLE_OAUTH_CLIENT_SECRET configured in server secrets.',
      requestedScopes,
    });
    return {
      ok: false,
      flowId,
      card,
      errorCode: 'oauth_client_secret_missing',
      errorMessage: card.errorMessage,
    };
  }

  const cleanCode = String(params.code || '').trim();
  if (!cleanCode) {
    const card = await recordFlowOAuthError({
      userId,
      uid,
      flowId,
      errorCode: 'missing_auth_code',
      errorMessage: `Missing OAuth authorization code for ${def.name}.`,
      requestedScopes,
    });
    return {
      ok: false,
      flowId,
      card,
      errorCode: 'missing_auth_code',
      errorMessage: card.errorMessage,
    };
  }

  try {
    const form = new URLSearchParams({
      code: cleanCode,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: 'authorization_code',
    });
    if (params.codeVerifier) {
      form.set('code_verifier', params.codeVerifier);
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(12_000),
    });
    const tokenJson = await tokenRes.json().catch(() => ({}));

    if (!tokenRes.ok || typeof tokenJson.access_token !== 'string' || !tokenJson.access_token.trim()) {
      const upstreamCode = String(tokenJson?.error || (tokenRes.ok ? 'missing_access_token' : 'code_exchange_failed'));
      const upstreamDesc =
        upstreamCode === 'invalid_client'
          ? formatInvalidClientMessage(creds, tokenJson?.error_description)
          : String(
              tokenJson?.error_description ||
                (tokenRes.ok
                  ? `No OAuth access token received from Google token endpoint for ${def.name}.`
                  : `Google token exchange failed (HTTP ${tokenRes.status}).`)
            );

      if (upstreamCode === 'invalid_client') {
        cachedClientValidation = {
          credHash: crypto.createHash('sha256').update(`${clientId}:${clientSecret}`).digest('hex'),
          checkedAtMs: Date.now(),
          status: 'invalid_client',
          message: upstreamDesc,
        };
      }

      const card = await recordFlowOAuthError({
        userId,
        uid,
        flowId,
        errorCode: upstreamCode,
        errorMessage: upstreamDesc,
        requestedScopes,
      });
      return {
        ok: false,
        flowId,
        card,
        errorCode: card.errorCode,
        errorMessage: card.errorMessage,
      };
    }

    cachedClientValidation = {
      credHash: crypto.createHash('sha256').update(`${clientId}:${clientSecret}`).digest('hex'),
      checkedAtMs: Date.now(),
      status: 'valid',
      message: `Google verified Web OAuth Client (${clientId}) and server GOOGLE_OAUTH_CLIENT_SECRET.`,
    };

    const card = await verifyAndStoreFlowAuthorization({
      userId,
      uid,
      flowId,
      accessToken: tokenJson.access_token,
      refreshToken: typeof tokenJson.refresh_token === 'string' ? tokenJson.refresh_token : null,
      accountEmail: params.expectedEmail || null,
      expectedAccountEmail: params.expectedEmail || null,
      requestedScopes,
    });

    return {
      ok: card.status === 'CONNECTED',
      flowId,
      card,
      errorCode: card.errorCode,
      errorMessage: card.errorMessage,
    };
  } catch (err: any) {
    const card = await recordFlowOAuthError({
      userId,
      uid,
      flowId,
      errorCode: 'code_exchange_network_error',
      errorMessage: err?.message || 'Unable to exchange authorization code with Google OAuth endpoint.',
      requestedScopes,
    });
    return {
      ok: false,
      flowId,
      card,
      errorCode: card.errorCode,
      errorMessage: card.errorMessage,
    };
  }
}

export async function inspectGoogleTokenInfo(
  accessToken: string
): Promise<{ valid: boolean; scopes: string[]; email: string | null; expiresInSec: number | null; error?: string }> {
  const cacheKey = hashTokenForCache(accessToken);
  const cached = tokenInfoCache.get(cacheKey);
  const now = Date.now();
  if (cached && now - cached.checkedAtMs < 45_000 && cached.expiresAtMs > now + 5_000) {
    return {
      valid: true,
      scopes: cached.scopes,
      email: cached.email,
      expiresInSec: Math.max(0, Math.floor((cached.expiresAtMs - now) / 1000)),
    };
  }

  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) {
      tokenInfoCache.delete(cacheKey);
      const errBody = await res.json().catch(() => ({}));
      return {
        valid: false,
        scopes: [],
        email: null,
        expiresInSec: null,
        error: errBody?.error_description || errBody?.error || `HTTP ${res.status}`,
      };
    }

    const info = await res.json();
    const scopes =
      typeof info.scope === 'string' ? info.scope.split(/\s+/).filter(Boolean) : [];
    const email = typeof info.email === 'string' ? info.email : null;
    const expiresInSec =
      info.expires_in !== undefined && Number.isFinite(Number(info.expires_in))
        ? Math.max(0, Number(info.expires_in))
        : 3500;

    tokenInfoCache.set(cacheKey, {
      scopes,
      email,
      expiresAtMs: now + expiresInSec * 1000,
      checkedAtMs: now,
    });

    return {
      valid: true,
      scopes,
      email,
      expiresInSec,
    };
  } catch (err: any) {
    return {
      valid: false,
      scopes: [],
      email: null,
      expiresInSec: null,
      error: err?.message || 'Unable to contact Google tokeninfo endpoint.',
    };
  }
}

function flowHasRequiredScope(flowId: GoogleOAuthFlowId, grantedScopes: string[]): boolean {
  if (flowId === 'google_basic') {
    return (
      grantedScopes.includes('openid') ||
      grantedScopes.includes('email') ||
      grantedScopes.includes('profile') ||
      grantedScopes.some((s) => s.includes('/auth/userinfo'))
    );
  }
  const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
  return def.scopes.some((reqScope) => grantedScopes.includes(reqScope));
}

async function persistFlowMetadata(uid: string, state: FlowMetadataState): Promise<void> {
  try {
    await userCol(uid, 'oauthFlowStates').doc(state.flowId).set(state, { merge: true });
  } catch {
    // Non-fatal if Firestore temporarily unavailable
  }
}

async function readFlowMetadataMap(uid: string): Promise<Map<GoogleOAuthFlowId, FlowMetadataState>> {
  const map = new Map<GoogleOAuthFlowId, FlowMetadataState>();
  try {
    const snap = await userCol(uid, 'oauthFlowStates').get();
    for (const d of snap.docs) {
      const data = d.data() || {};
      const fid = String(data.flowId || d.id) as GoogleOAuthFlowId;
      if (!ALL_GOOGLE_OAUTH_FLOW_IDS.includes(fid)) continue;
      map.set(fid, {
        flowId: fid,
        status: (data.status as GoogleOAuthFlowStatus) || 'NOT CONNECTED',
        requestedScopes: Array.isArray(data.requestedScopes) ? data.requestedScopes.map(String) : [],
        grantedScopes: Array.isArray(data.grantedScopes) ? data.grantedScopes.map(String) : [],
        accountEmail: data.accountEmail ? String(data.accountEmail) : null,
        accountIdentity: data.accountIdentity ? String(data.accountIdentity) : null,
        expiresAt: toIsoOrNull(data.expiresAt) || (typeof data.expiresAt === 'string' ? data.expiresAt : null),
        supportsSilentRefresh: Boolean(data.supportsSilentRefresh),
        lastVerifiedAt:
          toIsoOrNull(data.lastVerifiedAt) ||
          (typeof data.lastVerifiedAt === 'string' ? data.lastVerifiedAt : null),
        lastApiTestAt:
          toIsoOrNull(data.lastApiTestAt) ||
          (typeof data.lastApiTestAt === 'string' ? data.lastApiTestAt : null),
        lastApiTestOk: Boolean(data.lastApiTestOk),
        errorCode: data.errorCode ? String(data.errorCode) : null,
        errorMessage: data.errorMessage ? String(data.errorMessage) : null,
        updatedAt:
          toIsoOrNull(data.updatedAt) ||
          (typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString()),
      });
    }
  } catch {
    // Return partial empty map cleanly
  }
  return map;
}

async function runSingleFlowLiveApiProbe(
  flowId: GoogleOAuthFlowId,
  accessToken: string,
  grantedScopes: string[],
  fallbackEmail: string | null
): Promise<{
  ok: boolean;
  httpStatus: number | null;
  identity: string | null;
  errorCode: string | null;
  message: string;
}> {
  if (!flowHasRequiredScope(flowId, grantedScopes)) {
    const expected = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId].scopes.join(', ');
    return {
      ok: false,
      httpStatus: 403,
      identity: fallbackEmail,
      errorCode: 'scope_not_granted',
      message: `Google token does not contain required scope (${expected}). Granted scopes were rejected or unchecked during consent.`,
    };
  }

  const endDate = new Date().toISOString().slice(0, 10);
  const startDate = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);

  // youtube.upload only authorizes videos.insert / thumbnails.set, NOT channels.list,
  // so valid tokeninfo verification with youtube.upload IS the non-destructive live verification.
  if (flowId === 'youtube_upload') {
    return {
      ok: true,
      httpStatus: 200,
      identity: fallbackEmail,
      errorCode: null,
      message: 'Verified active YouTube Upload OAuth token (youtube.upload scope confirmed via Google tokeninfo).',
    };
  }

  let url = '';
  let extractIdentity: (d: any) => string | null = () => fallbackEmail;

  switch (flowId) {
    case 'google_basic':
      url = 'https://openidconnect.googleapis.com/v1/userinfo';
      extractIdentity = (d) => d?.email || d?.name || fallbackEmail;
      break;
    case 'google_drive':
      url = 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)';
      extractIdentity = (d) => d?.user?.emailAddress || d?.user?.displayName || fallbackEmail;
      break;
    case 'youtube_read':
      url = 'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true';
      extractIdentity = (d) =>
        d?.items?.[0]?.snippet?.title
          ? `${d.items[0].snippet.title}${fallbackEmail ? ` (${fallbackEmail})` : ''}`
          : fallbackEmail || 'Authorized Google Account (No channel created)';
      break;
    case 'youtube_manage':
      // Verify BOTH channel management access and playlist access using the youtube.force-ssl token only
      try {
        const [chRes, plRes] = await Promise.all([
          fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails,status&mine=true', {
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(10_000),
          }),
          fetch('https://www.googleapis.com/youtube/v3/playlists?part=snippet,status&mine=true&maxResults=1', {
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(10_000),
          }),
        ]);
        if (chRes.ok && plRes.ok) {
          const chData = await chRes.json().catch(() => ({}));
          const title = chData?.items?.[0]?.snippet?.title;
          return {
            ok: true,
            httpStatus: chRes.status,
            identity: title
              ? `${title}${fallbackEmail ? ` (${fallbackEmail})` : ''} [Write Enabled]`
              : fallbackEmail || 'Authorized YouTube Account [Write Enabled]',
            errorCode: null,
            message: `Live YouTube Management API test succeeded (HTTP ${chRes.status}, youtube.force-ssl verified).`,
          };
        }
        const failedRes = !chRes.ok ? chRes : plRes;
        const errJson = await failedRes.json().catch(() => ({}));
        const rawMsg = errJson?.error?.message || `HTTP ${failedRes.status}`;
        return {
          ok: false,
          httpStatus: failedRes.status,
          identity: fallbackEmail,
          errorCode:
            failedRes.status === 401
              ? 'token_expired'
              : failedRes.status === 403
              ? 'permission_denied'
              : `http_${failedRes.status}`,
          message: rawMsg,
        };
      } catch (err: any) {
        return {
          ok: false,
          httpStatus: null,
          identity: fallbackEmail,
          errorCode: 'network_error',
          message: err?.message || 'Live YouTube Management API probe failed or timed out.',
        };
      }
    case 'youtube_analytics':
      url = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${startDate}&endDate=${endDate}&metrics=views`;
      extractIdentity = () => fallbackEmail || 'YouTube Channel Analytics';
      break;
    case 'youtube_revenue':
      url = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${startDate}&endDate=${endDate}&metrics=estimatedRevenue,estimatedAdRevenue,cpm`;
      extractIdentity = () => fallbackEmail || 'YouTube Partner Revenue';
      break;
    case 'gmail':
      url = 'https://gmail.googleapis.com/gmail/v1/users/me/profile';
      extractIdentity = (d) => d?.emailAddress || fallbackEmail;
      break;
    case 'calendar':
      url = 'https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1';
      extractIdentity = (d) => d?.items?.[0]?.id || fallbackEmail;
      break;
    case 'contacts':
      url = 'https://people.googleapis.com/v1/people/me/connections?personFields=names&pageSize=1';
      extractIdentity = () => fallbackEmail;
      break;
    case 'tasks':
      url = 'https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=1';
      extractIdentity = () => fallbackEmail;
      break;
  }

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      const identity = extractIdentity(data);
      return {
        ok: true,
        httpStatus: res.status,
        identity,
        errorCode: null,
        message: `Live ${GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId].apiEndpointLabel} test succeeded (HTTP ${res.status}).`,
      };
    }

    const errJson = await res.json().catch(() => ({}));
    const rawMsg = errJson?.error?.message || `HTTP ${res.status}`;
    return {
      ok: false,
      httpStatus: res.status,
      identity: fallbackEmail,
      errorCode: res.status === 401 ? 'token_expired' : res.status === 403 ? 'permission_denied' : `http_${res.status}`,
      message: rawMsg,
    };
  } catch (err: any) {
    return {
      ok: false,
      httpStatus: null,
      identity: fallbackEmail,
      errorCode: 'network_error',
      message: err?.message || 'Live API probe failed or timed out.',
    };
  }
}

async function syncServiceConnectionFromFlow(
  userId: number,
  flowId: GoogleOAuthFlowId,
  status: 'connected' | 'disconnected' | 'reauth_required' | 'error',
  grantedScopes: string[],
  accountEmail: string | null,
  errorMessage: string | null
) {
  const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
  if (def.workspaceService === 'identity') return;
  await upsertServiceConnection(
    userId,
    def.workspaceService as WorkspaceServiceId,
    status,
    grantedScopes,
    accountEmail,
    errorMessage
  ).catch(() => {});
}

function auditServiceForFlow(
  ws: WorkspaceServiceId | 'identity'
): 'gmail' | 'calendar' | 'drive' | 'contacts' | 'tasks' | 'youtube' | 'browser' | 'proactive' | 'security' {
  if (ws === 'identity' || ws === 'search') return 'security';
  return ws;
}

export async function verifyAndStoreFlowAuthorization(params: {
  userId: number;
  uid: string;
  flowId: GoogleOAuthFlowId;
  accessToken: string | null;
  refreshToken?: string | null;
  accountEmail?: string | null;
  expectedAccountEmail?: string | null;
  missingTokenReason?: string | null;
  requestedScopes?: string[];
}): Promise<GoogleOAuthFlowCard> {
  const { userId, uid, flowId } = params;
  const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
  const requestedScopes = assertValidOAuthScopeCombination(
    params.requestedScopes && params.requestedScopes.length > 0 ? params.requestedScopes : def.scopes,
    flowId
  );
  const nowIso = new Date().toISOString();

  // Basic Google Sign-In can verify via authenticated Firebase session even if popup didn't yield an extra OAuth token,
  // OR via OpenID UserInfo if accessToken IS provided.
  if (flowId === 'google_basic' && !params.accessToken) {
    const state: FlowMetadataState = {
      flowId: 'google_basic',
      status: params.accountEmail ? 'CONNECTED' : 'NOT CONNECTED',
      requestedScopes,
      grantedScopes: params.accountEmail ? [...def.scopes] : [],
      accountEmail: params.accountEmail || null,
      accountIdentity: params.accountEmail || null,
      expiresAt: null,
      supportsSilentRefresh: false,
      lastVerifiedAt: params.accountEmail ? nowIso : null,
      lastApiTestAt: params.accountEmail ? nowIso : null,
      lastApiTestOk: Boolean(params.accountEmail),
      errorCode: null,
      errorMessage: null,
      updatedAt: nowIso,
    };
    await persistFlowMetadata(uid, state);
    return buildFlowCard(flowId, state, null);
  }

  if (!params.accessToken) {
    const state: FlowMetadataState = {
      flowId,
      status: 'AUTHORIZATION REQUIRED',
      requestedScopes,
      grantedScopes: [],
      accountEmail: params.accountEmail || null,
      accountIdentity: null,
      expiresAt: null,
      supportsSilentRefresh: false,
      lastVerifiedAt: null,
      lastApiTestAt: null,
      lastApiTestOk: false,
      errorCode: 'missing_access_token',
      errorMessage:
        params.missingTokenReason?.trim() ||
        `No OAuth access token received for ${def.name}. Click Connect to authorize.`,
      updatedAt: nowIso,
    };
    await persistFlowMetadata(uid, state);
    return buildFlowCard(flowId, state, null);
  }

  // Verify actual granted scopes via Google tokeninfo (never assume requested == granted)
  const tokenInfo = await inspectGoogleTokenInfo(params.accessToken);
  if (!tokenInfo.valid) {
    encryptedTokenVault.delete(vaultKey(uid, flowId));
    const state: FlowMetadataState = {
      flowId,
      status: 'AUTHORIZATION REQUIRED',
      requestedScopes,
      grantedScopes: [],
      accountEmail: params.accountEmail || null,
      accountIdentity: null,
      expiresAt: null,
      supportsSilentRefresh: false,
      lastVerifiedAt: nowIso,
      lastApiTestAt: nowIso,
      lastApiTestOk: false,
      errorCode: 'invalid_or_expired_token',
      errorMessage: tokenInfo.error || 'Google tokeninfo rejected the OAuth token.',
      updatedAt: nowIso,
    };
    await persistFlowMetadata(uid, state);
    await syncServiceConnectionFromFlow(userId, flowId, 'reauth_required', [], params.accountEmail || null, state.errorMessage);
    return buildFlowCard(flowId, state, null);
  }

  const expectedEmail = (params.expectedAccountEmail || params.accountEmail || '').trim().toLowerCase();
  if (expectedEmail && tokenInfo.email && tokenInfo.email.trim().toLowerCase() !== expectedEmail) {
    encryptedTokenVault.delete(vaultKey(uid, flowId));
    const state: FlowMetadataState = {
      flowId,
      status: 'AUTHORIZATION REQUIRED',
      requestedScopes,
      grantedScopes: [],
      accountEmail: params.expectedAccountEmail || params.accountEmail || null,
      accountIdentity: null,
      expiresAt: null,
      supportsSilentRefresh: false,
      lastVerifiedAt: nowIso,
      lastApiTestAt: nowIso,
      lastApiTestOk: false,
      errorCode: 'account_mismatch',
      errorMessage: `Google OAuth token belongs to ${tokenInfo.email}, which does not match signed-in account ${params.expectedAccountEmail || params.accountEmail}. Authorize using the matching Google account.`,
      updatedAt: nowIso,
    };
    await persistFlowMetadata(uid, state);
    await syncServiceConnectionFromFlow(userId, flowId, 'reauth_required', [], state.accountEmail, state.errorMessage);
    return buildFlowCard(flowId, state, null);
  }

  const verifiedEmail = tokenInfo.email || params.accountEmail || null;
  const expiresAtMs = Date.now() + (tokenInfo.expiresInSec ?? 3500) * 1000;
  const expiresAtIso = new Date(expiresAtMs).toISOString();

  // Check whether Google actually granted the scope(s) for THIS flow (never reuse youtube.readonly for youtube_manage)
  const hasRequired = flowHasRequiredScope(flowId, tokenInfo.scopes);
  if (!hasRequired) {
    encryptedTokenVault.delete(vaultKey(uid, flowId));
    const state: FlowMetadataState = {
      flowId,
      status: 'AUTHORIZATION REQUIRED',
      requestedScopes,
      grantedScopes: tokenInfo.scopes.filter((s) => requestedScopes.includes(s)),
      accountEmail: verifiedEmail,
      accountIdentity: verifiedEmail,
      expiresAt: expiresAtIso,
      supportsSilentRefresh: false,
      lastVerifiedAt: nowIso,
      lastApiTestAt: nowIso,
      lastApiTestOk: false,
      errorCode: 'partial_consent_missing_scope',
      errorMessage: `Required scope (${def.scopes.join(', ')}) was not granted during Google consent.`,
      updatedAt: nowIso,
    };
    await persistFlowMetadata(uid, state);
    await syncServiceConnectionFromFlow(userId, flowId, 'reauth_required', [], verifiedEmail, state.errorMessage);
    await writeWorkspaceAuditLog(
      userId,
      'security',
      'OAUTH_PARTIAL_CONSENT',
      flowId,
      'warning',
      `Requested [${sanitizeScopesForLog(requestedScopes).join(', ')}] but required scope was not granted.`
    );
    return buildFlowCard(flowId, state, null);
  }

  // Preserve previous encrypted refresh token for the SAME flow & account if Google omitted it on re-consent
  const existingEntry = encryptedTokenVault.get(vaultKey(uid, flowId));
  const existingDecrypted = existingEntry ? decryptVaultPayload(existingEntry) : null;
  const sameAccountExistingRefresh =
    existingDecrypted?.refreshToken &&
    (!verifiedEmail ||
      !existingDecrypted.accountEmail ||
      verifiedEmail.toLowerCase() === existingDecrypted.accountEmail.toLowerCase())
      ? existingDecrypted.refreshToken
      : null;
  const effectiveRefreshToken = params.refreshToken || sameAccountExistingRefresh;

  // Encrypt & store token strictly in backend vault BEFORE running the live Google API probe
  const payload: VaultTokenPayload = {
    accessToken: params.accessToken,
    refreshToken: effectiveRefreshToken,
    expiresAtMs,
    issuedAtMs: Date.now(),
    grantedScopes: tokenInfo.scopes,
    requestedScopes,
    accountEmail: verifiedEmail,
  };
  const encrypted = encryptVaultPayload(payload);
  encryptedTokenVault.set(vaultKey(uid, flowId), encrypted);

  // Run real Google API test for THIS flow (never mark CONNECTED without a passing test!)
  const probe = await runSingleFlowLiveApiProbe(flowId, params.accessToken, tokenInfo.scopes, verifiedEmail);
  const flowStatus: GoogleOAuthFlowStatus = probe.ok
    ? 'CONNECTED'
    : probe.httpStatus === 401
    ? 'AUTHORIZATION REQUIRED'
    : 'ERROR';

  const grantedForThisFlow = tokenInfo.scopes.filter((s) =>
    flowId === 'google_basic' ? ['openid', 'email', 'profile'].includes(s) || s.includes('userinfo') : def.scopes.includes(s)
  );

  const state: FlowMetadataState = {
    flowId,
    status: flowStatus,
    requestedScopes,
    grantedScopes: grantedForThisFlow.length > 0 ? grantedForThisFlow : [...def.scopes],
    accountEmail: verifiedEmail,
    accountIdentity: probe.identity || verifiedEmail,
    expiresAt: expiresAtIso,
    supportsSilentRefresh: Boolean(effectiveRefreshToken && resolveGoogleOAuthCredentials().clientSecretConfigured),
    lastVerifiedAt: nowIso,
    lastApiTestAt: nowIso,
    lastApiTestOk: probe.ok,
    errorCode: probe.errorCode,
    errorMessage: probe.ok ? null : probe.message,
    updatedAt: nowIso,
  };

  await persistFlowMetadata(uid, state);
  await syncServiceConnectionFromFlow(
    userId,
    flowId,
    probe.ok ? 'connected' : probe.httpStatus === 401 ? 'reauth_required' : 'error',
    state.grantedScopes,
    verifiedEmail,
    state.errorMessage
  );

  await writeWorkspaceAuditLog(
    userId,
    auditServiceForFlow(def.workspaceService),
    'OAUTH_FLOW_VERIFIED',
    flowId,
    probe.ok ? 'success' : 'error',
    `Flow ${flowId} verified for ${verifiedEmail || 'user'} with scopes [${sanitizeScopesForLog(requestedScopes).join(', ')}]: ${probe.message}`
  );

  return buildFlowCard(flowId, state, encrypted);
}

export async function testGoogleOAuthFlowConnection(
  userId: number,
  uid: string,
  flowId: GoogleOAuthFlowId,
  overrideAccessToken?: string | null
): Promise<GoogleOAuthFlowCard> {
  const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
  const nowIso = new Date().toISOString();
  const metaMap = await readFlowMetadataMap(uid);
  const prevMeta = metaMap.get(flowId);

  let activeToken = overrideAccessToken || null;
  let grantedScopes: string[] = [];
  let accountEmail = prevMeta?.accountEmail || null;
  let expiresAt = prevMeta?.expiresAt || null;

  // Reject mismatched tokens immediately (e.g. NEVER allow youtube_read token to test/satisfy youtube_manage)
  if (activeToken && flowId !== 'google_basic') {
    const candidateInfo = await inspectGoogleTokenInfo(activeToken);
    if (!candidateInfo.valid) {
      activeToken = null;
    } else if (!flowHasRequiredScope(flowId, candidateInfo.scopes)) {
      const state: FlowMetadataState = {
        flowId,
        status: 'AUTHORIZATION REQUIRED',
        requestedScopes: [...def.scopes],
        grantedScopes: [],
        accountEmail: prevMeta?.accountEmail || candidateInfo.email || null,
        accountIdentity: null,
        expiresAt: null,
        supportsSilentRefresh: Boolean(
          encryptedTokenVault.get(vaultKey(uid, flowId)) && resolveGoogleOAuthCredentials().clientSecretConfigured
        ),
        lastVerifiedAt: prevMeta?.lastVerifiedAt || null,
        lastApiTestAt: nowIso,
        lastApiTestOk: false,
        errorCode: 'scope_not_granted',
        errorMessage: `Provided token does not include required ${def.name} scope (${def.scopes.join(', ')}). Never reusing another flow's token — click Connect to authorize ${def.name}.`,
        updatedAt: nowIso,
      };
      await persistFlowMetadata(uid, state);
      await syncServiceConnectionFromFlow(userId, flowId, 'reauth_required', [], state.accountEmail, state.errorMessage);
      return buildFlowCard(flowId, state, encryptedTokenVault.get(vaultKey(uid, flowId)) || null);
    }
  }

  let vaultEntry = encryptedTokenVault.get(vaultKey(uid, flowId));
  if (!activeToken && vaultEntry) {
    const decrypted = decryptVaultPayload(vaultEntry);
    if (decrypted && decrypted.expiresAtMs > Date.now() + 5_000) {
      activeToken = decrypted.accessToken;
      grantedScopes = decrypted.grantedScopes;
      accountEmail = decrypted.accountEmail || accountEmail;
      expiresAt = new Date(decrypted.expiresAtMs).toISOString();
    } else if (decrypted?.refreshToken && resolveGoogleOAuthCredentials().clientSecretConfigured) {
      const refreshed = await refreshGoogleOAuthFlowToken(userId, uid, flowId);
      if (refreshed.refreshed) {
        return refreshed.card;
      }
      vaultEntry = encryptedTokenVault.get(vaultKey(uid, flowId));
    }
  }

  if (flowId === 'google_basic' && !activeToken) {
    const state: FlowMetadataState = {
      flowId: 'google_basic',
      status: accountEmail ? 'CONNECTED' : 'NOT CONNECTED',
      requestedScopes: [...def.scopes],
      grantedScopes: accountEmail ? [...def.scopes] : [],
      accountEmail,
      accountIdentity: accountEmail,
      expiresAt: null,
      supportsSilentRefresh: false,
      lastVerifiedAt: prevMeta?.lastVerifiedAt || (accountEmail ? nowIso : null),
      lastApiTestAt: nowIso,
      lastApiTestOk: Boolean(accountEmail),
      errorCode: accountEmail ? null : 'not_signed_in',
      errorMessage: accountEmail ? null : 'Sign in with Google Account to verify basic OpenID profile.',
      updatedAt: nowIso,
    };
    await persistFlowMetadata(uid, state);
    return buildFlowCard(flowId, state, null);
  }

  if (!activeToken) {
    const state: FlowMetadataState = {
      flowId,
      status: 'AUTHORIZATION REQUIRED',
      requestedScopes: [...def.scopes],
      grantedScopes: [],
      accountEmail,
      accountIdentity: null,
      expiresAt: null,
      supportsSilentRefresh: Boolean(vaultEntry && resolveGoogleOAuthCredentials().clientSecretConfigured),
      lastVerifiedAt: prevMeta?.lastVerifiedAt || null,
      lastApiTestAt: nowIso,
      lastApiTestOk: false,
      errorCode: prevMeta?.errorCode === 'missing_access_token' ? 'missing_access_token' : 'missing_or_expired_token',
      errorMessage: `No active OAuth access token in backend vault for ${def.name}. Click Connect or Reauthorize.`,
      updatedAt: nowIso,
    };
    await persistFlowMetadata(uid, state);
    await syncServiceConnectionFromFlow(userId, flowId, 'reauth_required', [], accountEmail, state.errorMessage);
    return buildFlowCard(flowId, state, null);
  }

  const info = await inspectGoogleTokenInfo(activeToken);
  if (!info.valid) {
    // Attempt refresh before marking expired if refresh token is stored
    const storedEntry = encryptedTokenVault.get(vaultKey(uid, flowId));
    const storedPayload = storedEntry ? decryptVaultPayload(storedEntry) : null;
    if (storedPayload?.refreshToken && resolveGoogleOAuthCredentials().clientSecretConfigured) {
      const refreshed = await refreshGoogleOAuthFlowToken(userId, uid, flowId);
      if (refreshed.refreshed) {
        return refreshed.card;
      }
    }

    encryptedTokenVault.delete(vaultKey(uid, flowId));
    const state: FlowMetadataState = {
      flowId,
      status: 'AUTHORIZATION REQUIRED',
      requestedScopes: [...def.scopes],
      grantedScopes: [],
      accountEmail,
      accountIdentity: null,
      expiresAt: null,
      supportsSilentRefresh: false,
      lastVerifiedAt: nowIso,
      lastApiTestAt: nowIso,
      lastApiTestOk: false,
      errorCode: 'token_expired',
      errorMessage: info.error || 'OAuth token expired or revoked. Click Reauthorize.',
      updatedAt: nowIso,
    };
    await persistFlowMetadata(uid, state);
    await syncServiceConnectionFromFlow(userId, flowId, 'reauth_required', [], accountEmail, state.errorMessage);
    return buildFlowCard(flowId, state, null);
  }

  grantedScopes = info.scopes;
  accountEmail = info.email || accountEmail;
  const probe = await runSingleFlowLiveApiProbe(flowId, activeToken, grantedScopes, accountEmail);
  const nextStatus: GoogleOAuthFlowStatus = probe.ok
    ? 'CONNECTED'
    : probe.httpStatus === 401
    ? 'AUTHORIZATION REQUIRED'
    : probe.errorCode === 'scope_not_granted'
    ? 'AUTHORIZATION REQUIRED'
    : 'ERROR';

  const state: FlowMetadataState = {
    flowId,
    status: nextStatus,
    requestedScopes: [...def.scopes],
    grantedScopes: grantedScopes.filter((s) => def.scopes.includes(s)),
    accountEmail,
    accountIdentity: probe.identity || accountEmail,
    expiresAt: expiresAt || new Date(Date.now() + (info.expiresInSec ?? 3500) * 1000).toISOString(),
    supportsSilentRefresh: Boolean(vaultEntry && resolveGoogleOAuthCredentials().clientSecretConfigured),
    lastVerifiedAt: nowIso,
    lastApiTestAt: nowIso,
    lastApiTestOk: probe.ok,
    errorCode: probe.errorCode,
    errorMessage: probe.ok ? null : probe.message,
    updatedAt: nowIso,
  };
  await persistFlowMetadata(uid, state);
  await syncServiceConnectionFromFlow(
    userId,
    flowId,
    probe.ok ? 'connected' : nextStatus === 'AUTHORIZATION REQUIRED' ? 'reauth_required' : 'error',
    state.grantedScopes,
    accountEmail,
    state.errorMessage
  );
  return buildFlowCard(flowId, state, encryptedTokenVault.get(vaultKey(uid, flowId)) || null);
}

export async function refreshGoogleOAuthFlowToken(
  userId: number,
  uid: string,
  flowId: GoogleOAuthFlowId
): Promise<{
  refreshed: boolean;
  reauthRequired: boolean;
  supportsSilentRefresh: boolean;
  card: GoogleOAuthFlowCard;
}> {
  const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
  const entry = encryptedTokenVault.get(vaultKey(uid, flowId));
  const decrypted = entry ? decryptVaultPayload(entry) : null;
  const creds = resolveGoogleOAuthCredentials();
  const clientSecret = creds.clientSecret;
  const clientId = creds.clientId;

  if (decrypted?.refreshToken && clientSecret && clientId && creds.clientIdMatchesExpected) {
    try {
      const form = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: decrypted.refreshToken,
        grant_type: 'refresh_token',
      });
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: AbortSignal.timeout(10_000),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && typeof data.access_token === 'string' && data.access_token.trim()) {
        const card = await verifyAndStoreFlowAuthorization({
          userId,
          uid,
          flowId,
          accessToken: data.access_token,
          refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : decrypted.refreshToken,
          accountEmail: decrypted.accountEmail,
          expectedAccountEmail: decrypted.accountEmail,
          requestedScopes: decrypted.requestedScopes,
        });
        return {
          refreshed: card.status === 'CONNECTED',
          reauthRequired: card.status !== 'CONNECTED',
          supportsSilentRefresh: true,
          card,
        };
      }

      if (data?.error === 'invalid_client') {
        const msg = formatInvalidClientMessage(creds, data?.error_description);
        const card = await recordFlowOAuthError({
          userId,
          uid,
          flowId,
          errorCode: 'invalid_client',
          errorMessage: msg,
          requestedScopes: decrypted.requestedScopes,
        });
        return {
          refreshed: false,
          reauthRequired: true,
          supportsSilentRefresh: true,
          card,
        };
      }

      if (data?.error === 'invalid_grant' || res.status === 400 || res.status === 401) {
        encryptedTokenVault.delete(vaultKey(uid, flowId));
        const card = await recordFlowOAuthError({
          userId,
          uid,
          flowId,
          errorCode: 'refresh_token_revoked',
          errorMessage:
            data?.error_description ||
            `${def.name} refresh token was revoked or expired. Click Reauthorize to reconnect.`,
          requestedScopes: decrypted.requestedScopes,
        });
        return {
          refreshed: false,
          reauthRequired: true,
          supportsSilentRefresh: false,
          card,
        };
      }
    } catch {
      // Fall through to honest reauthRequired state
    }
  }

  // If current in-memory token is still valid and passing live probe, keep CONNECTED
  if (decrypted && decrypted.expiresAtMs > Date.now() + 15_000) {
    const card = await testGoogleOAuthFlowConnection(userId, uid, flowId, decrypted.accessToken);
    if (card.status === 'CONNECTED') {
      return {
        refreshed: false,
        reauthRequired: false,
        supportsSilentRefresh: Boolean(decrypted.refreshToken && clientSecret),
        card,
      };
    }
  }

  const card = await testGoogleOAuthFlowConnection(userId, uid, flowId, null);
  return {
    refreshed: false,
    reauthRequired: true,
    supportsSilentRefresh: Boolean(decrypted?.refreshToken && clientSecret),
    card,
  };
}

export async function recordFlowOAuthError(params: {
  userId: number;
  uid: string;
  flowId: GoogleOAuthFlowId;
  errorCode: string;
  errorMessage: string;
  requestedScopes?: string[];
}): Promise<GoogleOAuthFlowCard> {
  const { userId, uid, flowId } = params;
  const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
  const nowIso = new Date().toISOString();
  const reqScopes = params.requestedScopes?.length ? params.requestedScopes : [...def.scopes];
  const isUserCancelOrDeny =
    params.errorCode === 'auth/popup-closed-by-user' ||
    params.errorCode === 'access_denied' ||
    params.errorCode === 'auth/cancelled-popup-request';

  const status: GoogleOAuthFlowStatus = isUserCancelOrDeny ? 'AUTHORIZATION REQUIRED' : 'ERROR';
  const state: FlowMetadataState = {
    flowId,
    status,
    requestedScopes: reqScopes,
    grantedScopes: [],
    accountEmail: null,
    accountIdentity: null,
    expiresAt: null,
    supportsSilentRefresh: false,
    lastVerifiedAt: nowIso,
    lastApiTestAt: nowIso,
    lastApiTestOk: false,
    errorCode: params.errorCode,
    errorMessage: params.errorMessage,
    updatedAt: nowIso,
  };
  await persistFlowMetadata(uid, state);
  await writeWorkspaceAuditLog(
    userId,
    auditServiceForFlow(def.workspaceService),
    'OAUTH_FLOW_ERROR',
    flowId,
    'error',
    `OAuth flow ${flowId} failed (${params.errorCode}) with scopes [${sanitizeScopesForLog(reqScopes).join(', ')}]: ${params.errorMessage}`
  );
  return buildFlowCard(flowId, state, null);
}

export async function disconnectGoogleOAuthFlow(
  userId: number,
  uid: string,
  target: GoogleOAuthFlowId | 'all'
): Promise<void> {
  const targets: GoogleOAuthFlowId[] =
    target === 'all' ? [...ALL_GOOGLE_OAUTH_FLOW_IDS] : [target];
  const nowIso = new Date().toISOString();

  for (const flowId of targets) {
    const key = vaultKey(uid, flowId);
    const entry = encryptedTokenVault.get(key);
    if (entry) {
      const decrypted = decryptVaultPayload(entry);
      const tokenToRevoke = decrypted?.refreshToken || decrypted?.accessToken;
      if (tokenToRevoke) {
        await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          signal: AbortSignal.timeout(5000),
        }).catch(() => {});
        tokenInfoCache.delete(hashTokenForCache(decrypted!.accessToken));
      }
      encryptedTokenVault.delete(key);
    }

    const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
    await persistFlowMetadata(uid, {
      flowId,
      status: 'NOT CONNECTED',
      requestedScopes: [...def.scopes],
      grantedScopes: [],
      accountEmail: null,
      accountIdentity: null,
      expiresAt: null,
      supportsSilentRefresh: false,
      lastVerifiedAt: null,
      lastApiTestAt: null,
      lastApiTestOk: false,
      errorCode: null,
      errorMessage: null,
      updatedAt: nowIso,
    });
    await syncServiceConnectionFromFlow(userId, flowId, 'disconnected', [], null, 'Disconnected by user.');
  }

  await writeWorkspaceAuditLog(
    userId,
    'security',
    'OAUTH_FLOW_DISCONNECTED',
    targets.join(','),
    'revoked',
    `Revoked and disconnected OAuth flow(s): ${targets.join(', ')}.`
  );
}

export async function resolveFlowAccessToken(params: {
  userId: number;
  candidateFlowIds: GoogleOAuthFlowId[];
  fallbackHeaderToken?: string | null;
}): Promise<{
  token: string | null;
  flowId: GoogleOAuthFlowId | null;
  accountEmail: string | null;
  grantedScopes: string[];
  missingFlowId: GoogleOAuthFlowId | null;
  reason: string | null;
}> {
  const { userId, candidateFlowIds, fallbackHeaderToken } = params;
  const uid = await requireUserUid(userId);
  const now = Date.now();

  // 1. Prefer flow-scoped encrypted token from backend vault
  for (const flowId of candidateFlowIds) {
    const entry = encryptedTokenVault.get(vaultKey(uid, flowId));
    if (!entry) continue;
    const decrypted = decryptVaultPayload(entry);
    if (!decrypted) {
      encryptedTokenVault.delete(vaultKey(uid, flowId));
      continue;
    }
    if (decrypted.expiresAtMs <= now + 5_000) {
      // Attempt silent refresh only if refreshToken + client secret are present
      if (decrypted.refreshToken && resolveGoogleOAuthCredentials().clientSecretConfigured) {
        const refreshed = await refreshGoogleOAuthFlowToken(userId, uid, flowId);
        if (refreshed.refreshed) {
          const freshEntry = encryptedTokenVault.get(vaultKey(uid, flowId));
          const freshDecrypted = freshEntry ? decryptVaultPayload(freshEntry) : null;
          if (freshDecrypted) {
            return {
              token: freshDecrypted.accessToken,
              flowId,
              accountEmail: freshDecrypted.accountEmail,
              grantedScopes: freshDecrypted.grantedScopes,
              missingFlowId: null,
              reason: null,
            };
          }
        }
      }
      continue;
    }
    if (!flowHasRequiredScope(flowId, decrypted.grantedScopes)) {
      continue;
    }
    return {
      token: decrypted.accessToken,
      flowId,
      accountEmail: decrypted.accountEmail,
      grantedScopes: decrypted.grantedScopes,
      missingFlowId: null,
      reason: null,
    };
  }

  // 2. If explicit header token provided (e.g., immediate test or direct caller), NEVER assume it has permissions:
  // verify via tokeninfo that it actually holds a matching scope for one of candidateFlowIds!
  if (fallbackHeaderToken && fallbackHeaderToken.trim().length > 10) {
    const info = await inspectGoogleTokenInfo(fallbackHeaderToken.trim());
    if (info.valid) {
      for (const flowId of candidateFlowIds) {
        if (flowHasRequiredScope(flowId, info.scopes)) {
          return {
            token: fallbackHeaderToken.trim(),
            flowId,
            accountEmail: info.email,
            grantedScopes: info.scopes,
            missingFlowId: null,
            reason: null,
          };
        }
      }
    }
  }

  const primaryMissing = candidateFlowIds[0] || null;
  const def = primaryMissing ? GOOGLE_OAUTH_FLOW_DEFINITIONS[primaryMissing] : null;
  return {
    token: null,
    flowId: null,
    accountEmail: null,
    grantedScopes: [],
    missingFlowId: primaryMissing,
    reason: def
      ? `${def.name} requires separate OAuth authorization (${def.scopes.join(', ')}). Click Connect ${def.name}.`
      : 'Google OAuth authorization required.',
  };
}

function buildFlowCard(
  flowId: GoogleOAuthFlowId,
  meta: FlowMetadataState | undefined,
  vaultEntry: EncryptedVaultEntry | null
): GoogleOAuthFlowCard {
  const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
  const now = Date.now();
  const isVaultExpired = vaultEntry ? vaultEntry.expiresAtMs <= now + 5_000 : false;
  const hasActiveVaultToken = Boolean(vaultEntry && !isVaultExpired);

  let status: GoogleOAuthFlowStatus = meta?.status || 'NOT CONNECTED';

  // Enforce strict truth rule:
  // Never report CONNECTED for API flows unless backend vault actually holds an active non-expired token AND live probe passed!
  if (flowId === 'google_basic') {
    if (status === 'CONNECTED' && !meta?.accountEmail) {
      status = 'NOT CONNECTED';
    }
  } else {
    if (status === 'CONNECTED' && (!hasActiveVaultToken || !meta?.lastApiTestOk)) {
      status = 'AUTHORIZATION REQUIRED';
    } else if (meta && meta.status === 'CONNECTED' && isVaultExpired) {
      status = 'AUTHORIZATION REQUIRED';
    }
  }

  return {
    flowId,
    name: def.name,
    shortName: def.shortName,
    category: def.category,
    workspaceService: def.workspaceService,
    status,
    requestedScopes: [...def.scopes],
    grantedScopes: meta?.grantedScopes || [],
    accountEmail: meta?.accountEmail || null,
    accountIdentity: meta?.accountIdentity || meta?.accountEmail || null,
    expiresAt: vaultEntry
      ? new Date(vaultEntry.expiresAtMs).toISOString()
      : meta?.expiresAt || null,
    isExpired: isVaultExpired,
    supportsSilentRefresh: Boolean(meta?.supportsSilentRefresh && resolveGoogleOAuthCredentials().clientSecretConfigured),
    lastVerifiedAt: meta?.lastVerifiedAt || null,
    lastApiTestAt: meta?.lastApiTestAt || null,
    lastApiTestOk: Boolean(meta?.lastApiTestOk && (flowId === 'google_basic' || hasActiveVaultToken)),
    errorCode: meta?.errorCode || null,
    errorMessage:
      status === 'AUTHORIZATION REQUIRED' && !meta?.errorMessage && meta?.status === 'CONNECTED'
        ? 'OAuth session expired or server restarted. Click Reconnect to authorize this service again.'
        : meta?.errorMessage || null,
    description: def.description,
    apiEndpointLabel: def.apiEndpointLabel,
    incrementalReason: def.incrementalReason,
  };
}

export async function getAllOAuthFlowCards(
  userId: number,
  uid: string,
  signedInEmail: string | null
): Promise<{
  flows: Record<GoogleOAuthFlowId, GoogleOAuthFlowCard>;
  orderedCoreFlows: GoogleOAuthFlowCard[];
  allFlows: GoogleOAuthFlowCard[];
}> {
  const metaMap = await readFlowMetadataMap(uid);

  // If user is signed in via Firebase Auth and google_basic metadata hasn't been initialized yet, mark basic identity honestly
  if (signedInEmail && !metaMap.has('google_basic')) {
    const basicDef = GOOGLE_OAUTH_FLOW_DEFINITIONS.google_basic;
    const nowIso = new Date().toISOString();
    const basicState: FlowMetadataState = {
      flowId: 'google_basic',
      status: 'CONNECTED',
      requestedScopes: [...basicDef.scopes],
      grantedScopes: [...basicDef.scopes],
      accountEmail: signedInEmail,
      accountIdentity: signedInEmail,
      expiresAt: null,
      supportsSilentRefresh: false,
      lastVerifiedAt: nowIso,
      lastApiTestAt: nowIso,
      lastApiTestOk: true,
      errorCode: null,
      errorMessage: null,
      updatedAt: nowIso,
    };
    metaMap.set('google_basic', basicState);
  }

  const flows = {} as Record<GoogleOAuthFlowId, GoogleOAuthFlowCard>;
  for (const flowId of ALL_GOOGLE_OAUTH_FLOW_IDS) {
    const entry = encryptedTokenVault.get(vaultKey(uid, flowId)) || null;
    flows[flowId] = buildFlowCard(flowId, metaMap.get(flowId), entry);
  }

  return {
    flows,
    orderedCoreFlows: CORE_GOOGLE_YOUTUBE_FLOW_ORDER.map((id) => flows[id]),
    allFlows: ALL_GOOGLE_OAUTH_FLOW_IDS.map((id) => flows[id]),
  };
}

let cachedFirebaseAppletConfig: Record<string, any> | null = null;

function readFirebaseAppletConfig(): Record<string, any> {
  if (cachedFirebaseAppletConfig) return cachedFirebaseAppletConfig;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    cachedFirebaseAppletConfig = JSON.parse(raw);
    return cachedFirebaseAppletConfig || {};
  } catch {
    return {};
  }
}

export function getGoogleCloudOAuthConfigSummary(activeOrigin: string): GoogleCloudOAuthConfigSummary {
  const cfg = readFirebaseAppletConfig();
  const creds = resolveGoogleOAuthCredentials();
  const rawClientId = creds.clientId;
  const masked = rawClientId
    ? `${rawClientId.slice(0, 14)}...${rawClientId.slice(-28)}`
    : 'Not configured';
  const authCodeFlowEnabled = isGoogleAuthCodeFlowConfigured();
  const callbackUrl = getGoogleOAuthCallbackUrl(activeOrigin);

  const credHash = creds.clientSecretConfigured
    ? crypto.createHash('sha256').update(`${creds.clientId}:${creds.clientSecret}`).digest('hex')
    : '';

  let clientCredentialStatus: GoogleCloudOAuthConfigSummary['clientCredentialStatus'] = 'unchecked';
  let clientCredentialMessage: string | null = null;
  if (!creds.clientIdMatchesExpected) {
    clientCredentialStatus = 'mismatch';
    clientCredentialMessage = `GOOGLE_OAUTH_CLIENT_ID does not match expected Web Client ID (${creds.expectedClientId}).`;
  } else if (!creds.clientSecretConfigured) {
    clientCredentialStatus = 'not_configured';
    clientCredentialMessage =
      'GOOGLE_OAUTH_CLIENT_SECRET is not set in server Secrets. Using Firebase scoped popup OAuth until configured.';
  } else if (cachedClientValidation && cachedClientValidation.credHash === credHash) {
    clientCredentialStatus = cachedClientValidation.status;
    clientCredentialMessage = cachedClientValidation.message;
  }

  return {
    projectId: String(cfg.projectId || ''),
    authDomain: String(cfg.authDomain || ''),
    firestoreDatabaseId: String(cfg.firestoreDatabaseId || '(default)'),
    oAuthClientIdMasked: masked,
    oAuthClientIdPresent: Boolean(rawClientId),
    expectedClientId: creds.expectedClientId,
    clientIdSource: creds.clientIdSource,
    clientIdMatchesExpected: creds.clientIdMatchesExpected,
    clientSecretConfigured: creds.clientSecretConfigured,
    clientSecretSource: creds.clientSecretSource,
    clientSecretSanitizationNotes: creds.sanitizationNotes,
    misnamedSecretEnvVars: creds.misnamedSecretEnvVars,
    clientCredentialStatus,
    clientCredentialMessage,
    activeOrigin,
    clientSidePopupAuth: true,
    authCodeFlowEnabled,
    callbackUrl,
    oauthMode: authCodeFlowEnabled ? 'authorization_code_pkce' : 'popup_token',
    notes: [
      'Google OAuth runs via isolated per-flow authorization (never bundling incompatible Drive + YouTube + Analytics scopes).',
      'youtube.readonly and youtube.force-ssl are strictly separated into independent authorization flows and tokens are never cross-reused.',
      authCodeFlowEnabled
        ? `Server-side OAuth 2.0 Authorization Code + PKCE exchange is active (Client ID: ${creds.expectedClientId}, callback: ${callbackUrl}).`
        : 'Server-side Authorization Code exchange activates automatically once GOOGLE_OAUTH_CLIENT_SECRET is set in server Secrets and callback URI is allowlisted.',
      ...(creds.sanitizationNotes.length > 0 ? creds.sanitizationNotes : []),
      'In Google Cloud Console -> APIs & Services -> OAuth consent screen: ensure Publishing status is Production OR your Google account is listed under Test users.',
      'Ensure Google Drive API, Gmail API, Google Calendar API, People API, Tasks API, YouTube Data API v3, and YouTube Analytics API are enabled on project ' +
        (cfg.projectId || 'configured project') +
        '.',
    ],
  };
}

export function hasAnyActiveVaultToken(uid: string): boolean {
  if (!uid) return false;
  const now = Date.now();
  for (const flowId of ALL_GOOGLE_OAUTH_FLOW_IDS) {
    if (flowId === 'google_basic') continue;
    const entry = encryptedTokenVault.get(vaultKey(uid, flowId));
    if (entry && entry.expiresAtMs > now + 5_000) {
      return true;
    }
  }
  return false;
}

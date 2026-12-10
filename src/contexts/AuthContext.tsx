import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  User,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  GoogleAuthProvider,
} from 'firebase/auth';
import {
  auth,
  createBasicGoogleAuthProvider,
  createScopedGoogleProvider,
} from '../lib/firebase';
import {
  ALL_GOOGLE_OAUTH_FLOW_IDS,
  assertValidOAuthScopeCombination,
  GOOGLE_OAUTH_FLOW_DEFINITIONS,
  InvalidOAuthScopeCombinationError,
  resolveFlowIdFromScopes,
  sanitizeScopesForLog,
} from '../config/googleOAuthFlows';
import type {
  GoogleCloudOAuthConfigSummary,
  GoogleOAuthFlowCard,
  GoogleOAuthFlowId,
} from '../types/database';

export interface OAuthDiagnosticNotice {
  flowId: GoogleOAuthFlowId;
  code: string;
  message: string;
  requestedScopes: string[];
  timestamp: string;
}

interface ConnectFlowResult {
  token: string | null;
  scopes: string[];
  email: string | null;
  flowId: GoogleOAuthFlowId;
  card: GoogleOAuthFlowCard | null;
  error?: string | null;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  oauthDiagnostic: OAuthDiagnosticNotice | null;
  clearOAuthDiagnostic: () => void;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  workspaceAccessToken: string | null;
  workspaceGrantedScopes: string[];
  workspaceConnectedEmail: string | null;
  workspaceConnecting: boolean;
  connectingFlowId: GoogleOAuthFlowId | null;
  oauthFlows: Record<GoogleOAuthFlowId, GoogleOAuthFlowCard>;
  cloudOAuthConfig: GoogleCloudOAuthConfigSummary | null;
  refreshOAuthFlows: () => Promise<void>;
  verifyOAuthClientConfig: () => Promise<GoogleCloudOAuthConfigSummary | null>;
  connectGoogleFlow: (flowId: GoogleOAuthFlowId, customScopes?: readonly string[]) => Promise<ConnectFlowResult>;
  testGoogleFlow: (flowId: GoogleOAuthFlowId) => Promise<GoogleOAuthFlowCard | null>;
  refreshGoogleFlow: (flowId: GoogleOAuthFlowId) => Promise<{ reauthRequired: boolean; card: GoogleOAuthFlowCard | null }>;
  disconnectGoogleFlow: (flowId: GoogleOAuthFlowId | 'all') => Promise<void>;
  connectGoogleWorkspace: (
    flowOrScopes?: GoogleOAuthFlowId | readonly string[]
  ) => Promise<{ token: string | null; scopes: string[]; email: string | null }>;
  disconnectGoogleWorkspace: () => Promise<void>;
  clearWorkspaceAccessToken: () => void;
}

function buildDefaultFlowMap(): Record<GoogleOAuthFlowId, GoogleOAuthFlowCard> {
  const map = {} as Record<GoogleOAuthFlowId, GoogleOAuthFlowCard>;
  for (const flowId of ALL_GOOGLE_OAUTH_FLOW_IDS) {
    const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
    map[flowId] = {
      flowId,
      name: def.name,
      shortName: def.shortName,
      category: def.category,
      workspaceService: def.workspaceService,
      status: 'NOT CONNECTED',
      requestedScopes: [...def.scopes],
      grantedScopes: [],
      accountEmail: null,
      accountIdentity: null,
      expiresAt: null,
      isExpired: false,
      supportsSilentRefresh: false,
      lastVerifiedAt: null,
      lastApiTestAt: null,
      lastApiTestOk: false,
      errorCode: null,
      errorMessage: null,
      description: def.description,
      apiEndpointLabel: def.apiEndpointLabel,
      incrementalReason: def.incrementalReason,
    };
  }
  return map;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [oauthDiagnostic, setOauthDiagnostic] = useState<OAuthDiagnosticNotice | null>(null);

  // Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
  const [workspaceAccessToken, setWorkspaceAccessToken] = useState<string | null>(null);
  const [workspaceGrantedScopes, setWorkspaceGrantedScopes] = useState<string[]>([]);
  const [workspaceConnectedEmail, setWorkspaceConnectedEmail] = useState<string | null>(null);
  const [connectingFlowId, setConnectingFlowId] = useState<GoogleOAuthFlowId | null>(null);
  const [oauthFlows, setOauthFlows] = useState<Record<GoogleOAuthFlowId, GoogleOAuthFlowCard>>(() =>
    buildDefaultFlowMap()
  );
  const [cloudOAuthConfig, setCloudOAuthConfig] = useState<GoogleCloudOAuthConfigSummary | null>(null);

  const flowTokensRef = useRef<Map<GoogleOAuthFlowId, string>>(new Map());
  const inFlightFlowPromiseRef = useRef<Map<GoogleOAuthFlowId, Promise<ConnectFlowResult>>>(new Map());
  const popupMutexRef = useRef<boolean>(false);

  const syncAggregateStateFromFlows = useCallback(
    (flowsMap: Record<GoogleOAuthFlowId, GoogleOAuthFlowCard>) => {
      const granted = Array.from(
        new Set(
          ALL_GOOGLE_OAUTH_FLOW_IDS.filter((id) => flowsMap[id]?.status === 'CONNECTED').flatMap(
            (id) => flowsMap[id].grantedScopes
          )
        )
      );
      setWorkspaceGrantedScopes(granted);
      const email =
        flowsMap.google_basic?.accountEmail ||
        ALL_GOOGLE_OAUTH_FLOW_IDS.map((id) => flowsMap[id]?.accountEmail).find(Boolean) ||
        null;
      if (email) setWorkspaceConnectedEmail(email);
    },
    []
  );

  const refreshOAuthFlows = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) {
      const defaults = buildDefaultFlowMap();
      setOauthFlows(defaults);
      setCloudOAuthConfig(null);
      return;
    }
    try {
      const idToken = await current.getIdToken();
      if (!idToken) return;
      const res = await fetch('/api/workspace/oauth/flows', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.flows) {
        setOauthFlows(data.flows);
        syncAggregateStateFromFlows(data.flows);
      }
      if (data?.cloudConfig) {
        setCloudOAuthConfig(data.cloudConfig);
      }
    } catch {
      // Non-fatal
    }
  }, [syncAggregateStateFromFlows]);

  const verifyOAuthClientConfig = useCallback(async (): Promise<GoogleCloudOAuthConfigSummary | null> => {
    const current = auth.currentUser;
    if (!current) return null;
    try {
      const idToken = await current.getIdToken();
      if (!idToken) return null;
      const res = await fetch('/api/workspace/oauth/diagnostic/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.cloudConfig) {
        setCloudOAuthConfig(data.cloudConfig);
        return data.cloudConfig as GoogleCloudOAuthConfigSummary;
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        flowTokensRef.current.clear();
        setWorkspaceAccessToken(null);
        setWorkspaceGrantedScopes([]);
        setWorkspaceConnectedEmail(null);
        setOauthFlows(buildDefaultFlowMap());
        setCloudOAuthConfig(null);
      } else {
        setWorkspaceConnectedEmail(firebaseUser.email || null);
        void refreshOAuthFlows();
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [refreshOAuthFlows]);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    if (popupMutexRef.current) {
      return auth.currentUser;
    }
    popupMutexRef.current = true;
    setAuthError(null);
    setOauthDiagnostic(null);
    setConnectingFlowId('google_basic');
    try {
      // Basic Google Sign-In strictly requests openid, email, profile ONLY
      const provider = createBasicGoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      setUser(result.user);
      setWorkspaceConnectedEmail(result.user.email || null);

      const credential = GoogleAuthProvider.credentialFromResult(result);
      const basicAccessToken = credential?.accessToken || null;
      const idToken = await result.user.getIdToken();

      if (idToken) {
        const verifyRes = await fetch('/api/workspace/oauth/flows/google_basic/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
            ...(basicAccessToken ? { 'X-Google-Access-Token': basicAccessToken } : {}),
          },
          body: JSON.stringify({
            email: result.user.email || null,
            requestedScopes: GOOGLE_OAUTH_FLOW_DEFINITIONS.google_basic.scopes,
          }),
        }).catch(() => null);
        if (verifyRes?.ok) {
          const vData = await verifyRes.json().catch(() => null);
          if (vData?.card) {
            setOauthFlows((prev) => {
              const next = { ...prev, google_basic: vData.card };
              syncAggregateStateFromFlows(next);
              return next;
            });
          }
        }
        await refreshOAuthFlows();
      }

      return result.user;
    } catch (error: any) {
      const code = String(error?.code || 'auth_error');
      const msg =
        code === 'auth/popup-closed-by-user'
          ? 'Google sign-in popup was closed before completion.'
          : code === 'auth/popup-blocked'
          ? 'Browser blocked the Google sign-in popup. Allow popups for this site and try again.'
          : error?.message || 'Google sign-in failed.';
      setAuthError(msg);
      setOauthDiagnostic({
        flowId: 'google_basic',
        code,
        message: msg,
        requestedScopes: [...GOOGLE_OAUTH_FLOW_DEFINITIONS.google_basic.scopes],
        timestamp: new Date().toISOString(),
      });
      return null;
    } finally {
      popupMutexRef.current = false;
      setConnectingFlowId(null);
    }
  }, [refreshOAuthFlows, syncAggregateStateFromFlows]);

  const connectGoogleFlow = useCallback(
    async (flowId: GoogleOAuthFlowId, customScopes?: readonly string[]): Promise<ConnectFlowResult> => {
      // Prevent duplicate concurrent requests for the same flow
      const existingPromise = inFlightFlowPromiseRef.current.get(flowId);
      if (existingPromise) {
        return existingPromise;
      }

      // Basic sign-in routes cleanly to signInWithGoogle
      if (flowId === 'google_basic') {
        const signedIn = await signInWithGoogle();
        await refreshOAuthFlows();
        const card = oauthFlows.google_basic;
        return {
          token: null,
          scopes: [...GOOGLE_OAUTH_FLOW_DEFINITIONS.google_basic.scopes],
          email: signedIn?.email || null,
          flowId: 'google_basic',
          card: card || null,
        };
      }

      if (popupMutexRef.current) {
        const msg = 'Another Google authorization popup is already in progress. Complete or close it first.';
        setAuthError(msg);
        return { token: null, scopes: [], email: null, flowId, card: null, error: msg };
      }

      const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
      const requestedScopesRaw = customScopes && customScopes.length > 0 ? customScopes : def.scopes;

      // Guard BEFORE opening any OAuth popup: block invalid scope combinations immediately
      let validatedScopes: string[];
      try {
        validatedScopes = assertValidOAuthScopeCombination(requestedScopesRaw, flowId);
      } catch (guardErr: any) {
        const code = guardErr instanceof InvalidOAuthScopeCombinationError ? guardErr.code : 'OAUTH_INVALID_SCOPE_COMBINATION';
        const message = guardErr?.message || 'Blocked invalid Google OAuth scope combination.';
        const sanitized = sanitizeScopesForLog(requestedScopesRaw);
        console.warn(`[OAuth Guard] Blocked ${flowId} (${code}) for scopes:`, sanitized);
        setAuthError(message);
        setOauthDiagnostic({
          flowId,
          code,
          message,
          requestedScopes: sanitized,
          timestamp: new Date().toISOString(),
        });
        setOauthFlows((prev) => ({
          ...prev,
          [flowId]: {
            ...prev[flowId],
            status: 'ERROR',
            errorCode: code,
            errorMessage: message,
          },
        }));
        return { token: null, scopes: [], email: null, flowId, card: null, error: message };
      }

      const runPromise = (async (): Promise<ConnectFlowResult> => {
        popupMutexRef.current = true;
        setAuthError(null);
        setOauthDiagnostic(null);
        setConnectingFlowId(flowId);
        setOauthFlows((prev) => ({
          ...prev,
          [flowId]: {
            ...prev[flowId],
            status: 'CONNECTING',
            errorCode: null,
            errorMessage: null,
          },
        }));

        try {
          // Path 1: Server-side OAuth 2.0 Authorization Code + PKCE flow (active whenever GOOGLE_OAUTH_CLIENT_SECRET is set)
          if (cloudOAuthConfig?.authCodeFlowEnabled && auth.currentUser) {
            const currentIdToken = await auth.currentUser.getIdToken();
            if (currentIdToken) {
              const startRes = await fetch(`/api/workspace/oauth/flows/${encodeURIComponent(flowId)}/start`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${currentIdToken}`,
                },
                body: JSON.stringify({ requestedScopes: validatedScopes }),
              });
              const startData = await startRes.json().catch(() => ({}));
              if (!startRes.ok || !startData?.authUrl) {
                throw new Error(startData?.error || `Failed to initiate OAuth flow for ${def.name}.`);
              }

              const oauthResult = await new Promise<{
                ok: boolean;
                errorCode?: string | null;
                errorMessage?: string | null;
              }>((resolve) => {
                const width = 540;
                const height = 680;
                const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
                const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
                const popup = window.open(
                  startData.authUrl,
                  `sheikh_google_oauth_${flowId}`,
                  `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
                );

                if (!popup) {
                  resolve({
                    ok: false,
                    errorCode: 'auth/popup-blocked',
                    errorMessage: `Browser blocked the ${def.name} authorization popup. Allow popups and try again.`,
                  });
                  return;
                }

                let settled = false;
                const cleanup = () => {
                  window.removeEventListener('message', onMsg);
                  clearInterval(closeTimer);
                  clearTimeout(timeoutTimer);
                };

                const onMsg = (evt: MessageEvent) => {
                  const data = evt.data;
                  if (!data || data.type !== 'SHEIKH_GOOGLE_OAUTH_RESULT') return;
                  if (data.flowId && data.flowId !== flowId) return;
                  if (settled) return;
                  settled = true;
                  cleanup();
                  resolve({
                    ok: Boolean(data.ok),
                    errorCode: data.errorCode || null,
                    errorMessage: data.errorMessage || null,
                  });
                };

                const closeTimer = setInterval(() => {
                  if (popup.closed && !settled) {
                    settled = true;
                    cleanup();
                    resolve({
                      ok: false,
                      errorCode: 'auth/popup-closed-by-user',
                      errorMessage: `${def.name} authorization popup was closed before completing consent.`,
                    });
                  }
                }, 400);

                const timeoutTimer = setTimeout(() => {
                  if (!settled) {
                    settled = true;
                    cleanup();
                    try {
                      popup.close();
                    } catch {
                      // Ignore close failure
                    }
                    resolve({
                      ok: false,
                      errorCode: 'oauth_timeout',
                      errorMessage: `${def.name} authorization timed out waiting for consent callback.`,
                    });
                  }
                }, 180_000);

                window.addEventListener('message', onMsg);
              });

              await refreshOAuthFlows();
              const latestRes = await fetch('/api/workspace/oauth/flows', {
                headers: { Authorization: `Bearer ${currentIdToken}` },
              }).catch(() => null);
              const latestJson = latestRes?.ok ? await latestRes.json().catch(() => null) : null;
              const updatedCard = (latestJson?.flows?.[flowId] as GoogleOAuthFlowCard | undefined) || null;

              if (updatedCard) {
                setOauthFlows((prev) => {
                  const next = { ...prev, [flowId]: updatedCard };
                  syncAggregateStateFromFlows(next);
                  return next;
                });
              }

              if (!oauthResult.ok || updatedCard?.status !== 'CONNECTED') {
                const errMessage =
                  updatedCard?.errorMessage ||
                  oauthResult.errorMessage ||
                  `${def.name} authorization did not complete.`;
                const errCode = updatedCard?.errorCode || oauthResult.errorCode || 'oauth_error';
                setAuthError(errMessage);
                setOauthDiagnostic({
                  flowId,
                  code: errCode,
                  message: errMessage,
                  requestedScopes: sanitizeScopesForLog(validatedScopes),
                  timestamp: new Date().toISOString(),
                });
                return {
                  token: null,
                  scopes: updatedCard?.grantedScopes || [],
                  email: updatedCard?.accountEmail || auth.currentUser?.email || null,
                  flowId,
                  card: updatedCard,
                  error: errMessage,
                };
              }

              return {
                token: null,
                scopes: updatedCard.grantedScopes || [],
                email: updatedCard.accountEmail || auth.currentUser?.email || null,
                flowId,
                card: updatedCard,
              };
            }
          }

          // Path 2: Firebase Scoped OAuth Popup (uses reauthenticateWithPopup when already signed in so Google always issues a fresh scoped credential)
          const currentUser = auth.currentUser;
          const provider = createScopedGoogleProvider(flowId, validatedScopes, currentUser?.email || null);
          const hasGoogleProvider = Boolean(
            currentUser?.providerData?.some((p) => p.providerId === 'google.com')
          );

          let result;
          if (currentUser && hasGoogleProvider) {
            try {
              result = await reauthenticateWithPopup(currentUser, provider);
            } catch (reauthErr: any) {
              if (reauthErr?.code === 'auth/user-mismatch') {
                throw new Error(
                  `Selected Google account does not match your signed-in account (${currentUser.email || 'current user'}). Choose ${currentUser.email || 'the matching account'} during consent.`
                );
              }
              throw reauthErr;
            }
          } else {
            result = await signInWithPopup(auth, provider);
          }

          setUser(result.user);

          const credential = GoogleAuthProvider.credentialFromResult(result);
          const tokenResp = (result as any)?._tokenResponse || {};
          const accessToken: string | null =
            credential?.accessToken ||
            (typeof tokenResp.oauthAccessToken === 'string' && tokenResp.oauthAccessToken.trim()
              ? tokenResp.oauthAccessToken.trim()
              : null);

          const idToken = await result.user.getIdToken();

          if (!accessToken) {
            const missingMsg = `No OAuth access token received for ${def.name}. Ensure you approved "${def.shortName}" permission on the Google consent screen and retry.`;
            if (idToken) {
              const verifyMissingRes = await fetch(
                `/api/workspace/oauth/flows/${encodeURIComponent(flowId)}/verify`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                  },
                  body: JSON.stringify({
                    email: result.user.email || null,
                    requestedScopes: validatedScopes,
                    missingTokenReason: missingMsg,
                  }),
                }
              ).catch(() => null);
              const missingData = verifyMissingRes?.ok ? await verifyMissingRes.json().catch(() => null) : null;
              if (missingData?.card) {
                setOauthFlows((prev) => {
                  const next = { ...prev, [flowId]: missingData.card };
                  syncAggregateStateFromFlows(next);
                  return next;
                });
              }
            }
            const errObj: any = new Error(missingMsg);
            errObj.code = 'missing_access_token';
            throw errObj;
          }

          // Store token strictly per flowId — NEVER share youtube_read token with youtube_manage
          flowTokensRef.current.set(flowId, accessToken);
          setWorkspaceAccessToken(accessToken);
          setWorkspaceConnectedEmail(result.user?.email || null);

          let updatedCard: GoogleOAuthFlowCard | null = null;
          let verifiedScopes: string[] = [];

          if (idToken) {
            // If user just signed in via a scoped flow, also ensure google_basic identity card reflects signed-in email
            if (!currentUser && result.user?.email) {
              void fetch('/api/workspace/oauth/flows/google_basic/verify', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({
                  email: result.user.email,
                  requestedScopes: GOOGLE_OAUTH_FLOW_DEFINITIONS.google_basic.scopes,
                }),
              }).catch(() => {});
            }

            const verifyRes = await fetch(`/api/workspace/oauth/flows/${encodeURIComponent(flowId)}/verify`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
                'X-Google-Access-Token': accessToken,
              },
              body: JSON.stringify({
                email: result.user.email || null,
                requestedScopes: validatedScopes,
                accessToken,
              }),
            });
            const verifyData = await verifyRes.json().catch(() => ({}));
            if (verifyRes.ok && verifyData?.card) {
              updatedCard = verifyData.card as GoogleOAuthFlowCard;
              verifiedScopes = updatedCard.grantedScopes || [];
              setOauthFlows((prev) => {
                const next = { ...prev, [flowId]: updatedCard! };
                syncAggregateStateFromFlows(next);
                return next;
              });
              if (updatedCard.status !== 'CONNECTED' && updatedCard.errorMessage) {
                setAuthError(updatedCard.errorMessage);
                setOauthDiagnostic({
                  flowId,
                  code: updatedCard.errorCode || 'verification_failed',
                  message: updatedCard.errorMessage,
                  requestedScopes: sanitizeScopesForLog(validatedScopes),
                  timestamp: new Date().toISOString(),
                });
              }
            } else if (!verifyRes.ok) {
              throw new Error(verifyData?.error || `Failed to verify ${def.name} authorization.`);
            }
          }

          await refreshOAuthFlows();
          return {
            token: accessToken,
            scopes: verifiedScopes,
            email: result.user?.email || null,
            flowId,
            card: updatedCard,
          };
        } catch (error: any) {
          const code = String(error?.code || 'oauth_error');
          const rawMsg = String(error?.message || `Google OAuth failed for ${def.name}.`);
          const isInvalidRequest =
            rawMsg.toLowerCase().includes('invalid_request') ||
            rawMsg.toLowerCase().includes('cannot be requested together') ||
            rawMsg.includes('400');

          const friendlyMsg =
            code === 'auth/popup-closed-by-user'
              ? `${def.name} authorization popup was closed before completing consent.`
              : code === 'auth/popup-blocked'
              ? `Browser blocked the ${def.name} authorization popup. Allow popups and try again.`
              : code === 'auth/cancelled-popup-request'
              ? 'Duplicate authorization popup was suppressed.'
              : isInvalidRequest
              ? `Google OAuth 400 invalid_request on ${def.name}: ${rawMsg}`
              : rawMsg;

          const sanitized = sanitizeScopesForLog(validatedScopes);
          // Log sanitized scopes & flow only — NEVER log tokens
          console.error(`[OAuth Error] flow=${flowId} code=${code} scopes=[${sanitized.join(', ')}]: ${friendlyMsg}`);

          setAuthError(friendlyMsg);
          setOauthDiagnostic({
            flowId,
            code,
            message: friendlyMsg,
            requestedScopes: sanitized,
            timestamp: new Date().toISOString(),
          });

          const current = auth.currentUser;
          if (current) {
            try {
              const idToken = await current.getIdToken();
              if (idToken) {
                const errRes = await fetch(`/api/workspace/oauth/flows/${encodeURIComponent(flowId)}/error`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                  },
                  body: JSON.stringify({
                    errorCode: code,
                    errorMessage: friendlyMsg,
                    requestedScopes: validatedScopes,
                  }),
                });
                const errData = await errRes.json().catch(() => null);
                if (errRes.ok && errData?.card) {
                  setOauthFlows((prev) => ({ ...prev, [flowId]: errData.card }));
                }
              }
            } catch {
              // Fallback local state update below
            }
          }

          setOauthFlows((prev) => ({
            ...prev,
            [flowId]: {
              ...prev[flowId],
              status:
                code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
                  ? 'AUTHORIZATION REQUIRED'
                  : 'ERROR',
              errorCode: code,
              errorMessage: friendlyMsg,
            },
          }));

          return { token: null, scopes: [], email: null, flowId, card: null, error: friendlyMsg };
        } finally {
          popupMutexRef.current = false;
          setConnectingFlowId(null);
          inFlightFlowPromiseRef.current.delete(flowId);
        }
      })();

      inFlightFlowPromiseRef.current.set(flowId, runPromise);
      return runPromise;
    },
    [cloudOAuthConfig?.authCodeFlowEnabled, oauthFlows.google_basic, refreshOAuthFlows, signInWithGoogle, syncAggregateStateFromFlows]
  );

  const testGoogleFlow = useCallback(
    async (flowId: GoogleOAuthFlowId): Promise<GoogleOAuthFlowCard | null> => {
      const current = auth.currentUser;
      if (!current) return null;
      try {
        const idToken = await current.getIdToken();
        if (!idToken) return null;
        // Strictly use ONLY the token acquired for this exact flowId (never cross-reuse youtube_read for youtube_manage)
        const flowToken = flowTokensRef.current.get(flowId) || null;
        const res = await fetch(`/api/workspace/oauth/flows/${encodeURIComponent(flowId)}/test`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
            ...(flowToken ? { 'X-Google-Access-Token': flowToken } : {}),
          },
          body: JSON.stringify(flowToken ? { accessToken: flowToken } : {}),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.card) {
          const testedCard = data.card as GoogleOAuthFlowCard;
          setOauthFlows((prev) => {
            const next = { ...prev, [flowId]: testedCard };
            syncAggregateStateFromFlows(next);
            return next;
          });
          if (testedCard.status !== 'CONNECTED' && testedCard.errorMessage) {
            setAuthError(testedCard.errorMessage);
            setOauthDiagnostic({
              flowId,
              code: testedCard.errorCode || 'test_failed',
              message: testedCard.errorMessage,
              requestedScopes: sanitizeScopesForLog(testedCard.requestedScopes || []),
              timestamp: new Date().toISOString(),
            });
          }
          return testedCard;
        }
      } catch {
        // Ignore transient network errors
      }
      return null;
    },
    [syncAggregateStateFromFlows]
  );

  const refreshGoogleFlow = useCallback(
    async (flowId: GoogleOAuthFlowId): Promise<{ reauthRequired: boolean; card: GoogleOAuthFlowCard | null }> => {
      const current = auth.currentUser;
      if (!current) return { reauthRequired: true, card: null };
      try {
        const idToken = await current.getIdToken();
        if (!idToken) return { reauthRequired: true, card: null };
        const res = await fetch(`/api/workspace/oauth/flows/${encodeURIComponent(flowId)}/refresh`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({}),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.card) {
          setOauthFlows((prev) => {
            const next = { ...prev, [flowId]: data.card };
            syncAggregateStateFromFlows(next);
            return next;
          });
          return {
            reauthRequired: Boolean(data.reauthRequired),
            card: data.card as GoogleOAuthFlowCard,
          };
        }
      } catch {
        // Fallback
      }
      return { reauthRequired: true, card: null };
    },
    [syncAggregateStateFromFlows]
  );

  const disconnectGoogleFlow = useCallback(
    async (flowId: GoogleOAuthFlowId | 'all') => {
      if (flowId === 'all') {
        flowTokensRef.current.clear();
        setWorkspaceAccessToken(null);
      } else {
        flowTokensRef.current.delete(flowId);
        const remaining = Array.from(flowTokensRef.current.values());
        setWorkspaceAccessToken(remaining[0] || null);
      }

      const current = auth.currentUser;
      if (current) {
        try {
          const idToken = await current.getIdToken();
          if (idToken) {
            await fetch(`/api/workspace/oauth/flows/${encodeURIComponent(flowId)}/disconnect`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({}),
            });
          }
        } catch {
          // Proceed with local cleanup
        }
      }

      await refreshOAuthFlows();
    },
    [refreshOAuthFlows]
  );

  const connectGoogleWorkspace = useCallback(
    async (flowOrScopes?: GoogleOAuthFlowId | readonly string[]) => {
      let targetFlow: GoogleOAuthFlowId = 'google_drive';
      let customScopes: readonly string[] | undefined;

      if (typeof flowOrScopes === 'string') {
        targetFlow = flowOrScopes;
      } else if (Array.isArray(flowOrScopes) && flowOrScopes.length > 0) {
        try {
          targetFlow = resolveFlowIdFromScopes(flowOrScopes);
          customScopes = flowOrScopes;
        } catch (err: any) {
          const msg = err?.message || 'Blocked invalid combined Google OAuth scope request.';
          setAuthError(msg);
          setOauthDiagnostic({
            flowId: 'google_drive',
            code: 'OAUTH_INVALID_SCOPE_COMBINATION',
            message: msg,
            requestedScopes: sanitizeScopesForLog(flowOrScopes),
            timestamp: new Date().toISOString(),
          });
          return { token: null, scopes: [], email: null };
        }
      }

      const res = await connectGoogleFlow(targetFlow, customScopes);
      return {
        token: res.token,
        scopes: res.scopes,
        email: res.email,
      };
    },
    [connectGoogleFlow]
  );

  const disconnectGoogleWorkspace = useCallback(async () => {
    await disconnectGoogleFlow('all');
  }, [disconnectGoogleFlow]);

  const clearWorkspaceAccessToken = useCallback(() => {
    flowTokensRef.current.clear();
    setWorkspaceAccessToken(null);
    setWorkspaceGrantedScopes([]);
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    setOauthDiagnostic(null);
    try {
      flowTokensRef.current.clear();
      setWorkspaceAccessToken(null);
      setWorkspaceGrantedScopes([]);
      setWorkspaceConnectedEmail(null);
      setOauthFlows(buildDefaultFlowMap());
      await signOut(auth);
      setUser(null);
    } catch (error: any) {
      setAuthError(error?.message || 'Failed to sign out.');
    }
  }, []);

  // Retrieve Firebase ID Token strictly in-memory (never persisted to localStorage)
  const getIdToken = useCallback(async (forceRefresh = false): Promise<string | null> => {
    const current = auth.currentUser;
    if (!current) return null;
    try {
      return await current.getIdToken(forceRefresh);
    } catch {
      return null;
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authError,
        clearAuthError: () => setAuthError(null),
        oauthDiagnostic,
        clearOAuthDiagnostic: () => setOauthDiagnostic(null),
        signInWithGoogle,
        signOutUser,
        getIdToken,
        workspaceAccessToken,
        workspaceGrantedScopes,
        workspaceConnectedEmail,
        workspaceConnecting: Boolean(connectingFlowId),
        connectingFlowId,
        oauthFlows,
        cloudOAuthConfig,
        refreshOAuthFlows,
        verifyOAuthClientConfig,
        connectGoogleFlow,
        testGoogleFlow,
        refreshGoogleFlow,
        disconnectGoogleFlow,
        connectGoogleWorkspace,
        disconnectGoogleWorkspace,
        clearWorkspaceAccessToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}

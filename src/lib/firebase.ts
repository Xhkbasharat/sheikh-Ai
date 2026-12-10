import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  assertValidOAuthScopeCombination,
  GOOGLE_OAUTH_FLOW_DEFINITIONS,
} from '../config/googleOAuthFlows';
import type { GoogleOAuthFlowId } from '../types/database';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
const firestoreDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const db = firestoreDatabaseId
  ? getFirestore(app, firestoreDatabaseId)
  : getFirestore(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      displayName?: string | null;
      email?: string | null;
      photoUrl?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof window === 'undefined') return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function createBasicGoogleAuthProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    prompt: 'select_account',
  });
  return provider;
}

export function createScopedGoogleProvider(
  flowId: GoogleOAuthFlowId,
  scopesOverride?: readonly string[],
  loginHint?: string | null
): GoogleAuthProvider {
  const def = GOOGLE_OAUTH_FLOW_DEFINITIONS[flowId];
  const rawScopes = scopesOverride && scopesOverride.length > 0 ? scopesOverride : def.scopes;
  const validatedScopes = assertValidOAuthScopeCombination(rawScopes, flowId);

  const provider = new GoogleAuthProvider();
  const customParams: Record<string, string> = {};
  if (flowId !== 'google_basic') {
    for (const scope of validatedScopes) {
      if (scope === 'openid' || scope === 'email' || scope === 'profile') continue;
      provider.addScope(scope);
    }
    // IMPORTANT: Never set include_granted_scopes=true across isolated flows,
    // so Google never re-combines youtube.readonly + youtube.force-ssl or Drive + YouTube.
    customParams.prompt = loginHint ? 'consent' : 'consent select_account';
    customParams.include_granted_scopes = 'false';
    if (loginHint && loginHint.trim()) {
      customParams.login_hint = loginHint.trim();
    }
  } else {
    customParams.prompt = 'select_account';
  }
  provider.setCustomParameters(customParams);
  return provider;
}

export async function registerWebPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  } catch (err) {
    console.warn('Service Worker registration failed:', err);
    return null;
  }
}

export async function requestFcmWebPushToken(): Promise<{
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  fcmToken: string | null;
  reason?: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      supported: false,
      permission: 'unsupported',
      fcmToken: null,
      reason: 'Browser Notification API is unavailable in this environment.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      supported: true,
      permission,
      fcmToken: null,
      reason: 'Notification permission was not granted by the browser.',
    };
  }

  const swReg = await registerWebPushServiceWorker();

  try {
    const { isSupported, getMessaging, getToken } = await import('firebase/messaging');
    const fcmSupported = await isSupported();
    if (!fcmSupported) {
      return {
        supported: false,
        permission,
        fcmToken: null,
        reason: 'Firebase Cloud Messaging is not supported in this browser context; browser Notification API will still alert when active.',
      };
    }

    const vapidKey = (firebaseConfig as Record<string, unknown>).vapidKey as string | undefined;
    if (!vapidKey) {
      return {
        supported: true,
        permission,
        fcmToken: null,
        reason: 'Browser permission granted and Service Worker registered. Native browser notifications and in-app SSE alerts are active; Web Push VAPID is not enabled.',
      };
    }

    const messaging = getMessaging(app);
    const fcmToken = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: swReg || undefined,
    });

    return {
      supported: true,
      permission,
      fcmToken: fcmToken || null,
      reason: fcmToken ? undefined : 'FCM did not return a device registration token.',
    };
  } catch (err: any) {
    return {
      supported: true,
      permission,
      fcmToken: null,
      reason: err?.message || 'Unable to acquire FCM Web Push token.',
    };
  }
}

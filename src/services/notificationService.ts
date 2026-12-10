import {
  nextNumericId,
  requireUserUid,
  toDate,
  toIso,
  toIsoOrNull,
  userCol,
} from '../lib/firestore.ts';
import { adminMessaging } from '../lib/firebase-admin.ts';
import { getZonedDateParts } from './scheduleEngine.ts';
import type { PushDeviceTokenItem, UserNotificationItem } from '../types/database.ts';

type NotificationListener = (notif: UserNotificationItem) => void;
const liveSubscribers = new Map<number, Set<NotificationListener>>();

// Deduplication cooldown window (120 seconds) per user/category/title
const recentNotificationFingerprints = new Map<string, { item: UserNotificationItem; at: number }>();
const DEDUPE_WINDOW_MS = 120_000;

export type NotificationPriority = 'critical' | 'high' | 'normal' | 'low';

export function subscribeUserNotifications(userId: number, listener: NotificationListener): () => void {
  let set = liveSubscribers.get(userId);
  if (!set) {
    set = new Set();
    liveSubscribers.set(userId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      liveSubscribers.delete(userId);
    }
  };
}

function emitLiveNotification(userId: number, item: UserNotificationItem) {
  const set = liveSubscribers.get(userId);
  if (!set) return;
  for (const listener of set) {
    try {
      listener(item);
    } catch {
      // Ignore closed stream listener
    }
  }
}

export function isFcmAdminReady(): boolean {
  return Boolean(adminMessaging);
}

function isWithinQuietHours(
  quietStart: string | null | undefined,
  quietEnd: string | null | undefined,
  timeZone: string,
  now: Date = new Date()
): boolean {
  if (!quietStart || !quietEnd) return false;
  const startM = quietStart.match(/^(\d{2}):(\d{2})$/);
  const endM = quietEnd.match(/^(\d{2}):(\d{2})$/);
  if (!startM || !endM) return false;

  const startMin = Number(startM[1]) * 60 + Number(startM[2]);
  const endMin = Number(endM[1]) * 60 + Number(endM[2]);
  const parts = getZonedDateParts(now, timeZone);
  const currMin = parts.hour * 60 + parts.minute;

  if (startMin <= endMin) {
    return currMin >= startMin && currMin < endMin;
  }
  return currMin >= startMin || currMin < endMin;
}

function mapNotificationRow(row: Record<string, any>): UserNotificationItem {
  return {
    id: Number(row.id),
    category: (row.category || 'task_complete') as UserNotificationItem['category'],
    title: String(row.title || ''),
    message: String(row.message || ''),
    severity: (row.severity || 'info') as UserNotificationItem['severity'],
    isRead: Boolean(row.isRead),
    requiresApproval: Boolean(row.requiresApproval),
    approvalStatus: (row.approvalStatus || 'none') as UserNotificationItem['approvalStatus'],
    relatedJobId: row.relatedJobId ?? null,
    relatedWorkflowId: row.relatedWorkflowId ?? null,
    pushDeliveryStatus: row.pushDeliveryStatus ?? null,
    pushDeliveryDetails: row.pushDeliveryDetails ?? null,
    metadataJson: row.metadataJson || {},
    createdAt: toIso(row.createdAt),
  };
}

export async function dispatchNotification(
  userId: number,
  input: {
    category: UserNotificationItem['category'];
    title: string;
    message: string;
    severity?: UserNotificationItem['severity'];
    priority?: NotificationPriority;
    speakAloud?: boolean;
    voiceAnnouncement?: string;
    requiresApproval?: boolean;
    relatedJobId?: number | null;
    relatedWorkflowId?: number | null;
    metadataJson?: Record<string, unknown>;
    bypassQuietHours?: boolean;
    bypassDedupe?: boolean;
  }
): Promise<UserNotificationItem> {
  const fingerprint = `${userId}:${input.category}:${input.title.trim().toLowerCase()}`;
  const prev = recentNotificationFingerprints.get(fingerprint);
  if (!input.bypassDedupe && prev && Date.now() - prev.at < DEDUPE_WINDOW_MS) {
    return prev.item;
  }

  const uid = await requireUserUid(userId);
  const prefsSnap = await userCol(uid, 'proactivePreferences').doc('default').get();
  const prefs = prefsSnap.exists ? prefsSnap.data() : undefined;

  const priority: NotificationPriority =
    input.priority || (input.severity === 'error' || input.requiresApproval ? 'high' : 'normal');
  const inAppEnabled = prefs?.inAppNotificationsEnabled ?? prefs?.inAppEnabled ?? true;
  const webEnabled = prefs?.webPushEnabled ?? prefs?.pushEnabled ?? true;
  const androidEnabled = prefs?.androidPushEnabled ?? prefs?.pushEnabled ?? true;
  const quietActive =
    priority !== 'critical' &&
    !input.bypassQuietHours &&
    !input.requiresApproval &&
    Boolean(prefs?.quietHoursEnabled ?? true) &&
    isWithinQuietHours(prefs?.quietHoursStart, prefs?.quietHoursEnd, prefs?.timezone || 'UTC');

  let pushDeliveryStatus: string = 'not_sent';
  let pushDeliveryDetails: string | null = null;

  const allowedPlatforms: string[] = [];
  if (webEnabled) allowedPlatforms.push('web');
  if (androidEnabled) allowedPlatforms.push('android');

  if (quietActive) {
    pushDeliveryStatus = 'skipped_preference';
    pushDeliveryDetails = 'Suppressed external push delivery during configured Quiet Hours.';
  } else if (allowedPlatforms.length === 0) {
    pushDeliveryStatus = 'skipped_preference';
    pushDeliveryDetails = 'Both Web Push and Android Push are disabled in user notification preferences.';
  } else {
    const tokensSnap = await userCol(uid, 'pushDeviceTokens').get();
    const tokens = tokensSnap.docs
      .map((d) => ({ ref: d.ref, ...d.data() }))
      .filter((t: any) => Boolean(t.isActive) && allowedPlatforms.includes(String(t.platform)));

    if (tokens.length === 0) {
      pushDeliveryStatus = 'not_sent';
      pushDeliveryDetails = 'No active Web or Android FCM device tokens registered for this account.';
    } else if (!adminMessaging) {
      pushDeliveryStatus = 'fcm_unavailable';
      pushDeliveryDetails = 'Firebase Admin Messaging is not initialized on server.';
    } else {
      try {
        const tokenStrings = tokens.map((t: any) => String(t.token));
        const batchResp = await adminMessaging.sendEachForMulticast({
          tokens: tokenStrings,
          notification: {
            title: input.title.slice(0, 120),
            body: input.message.slice(0, 400),
          },
          data: {
            category: input.category,
            severity: input.severity || 'info',
            requiresApproval: String(Boolean(input.requiresApproval)),
            url: '/',
          },
          android: {
            priority: input.severity === 'error' || input.requiresApproval ? 'high' : 'normal',
          },
          webpush: {
            fcmOptions: {
              link: '/',
            },
          },
        });

        const invalidTokenIds: number[] = [];
        const now = new Date();

        for (let i = 0; i < batchResp.responses.length; i++) {
          const r = batchResp.responses[i];
          const row: any = tokens[i];
          if (r.success) {
            await row.ref.set(
              { lastDeliveryStatus: 'delivered', lastDeliveryAt: now, updatedAt: now },
              { merge: true }
            );
          } else {
            const code = r.error?.code || 'unknown';
            const isInvalid =
              code === 'messaging/registration-token-not-registered' ||
              code === 'messaging/invalid-registration-token' ||
              code === 'messaging/invalid-argument';
            if (isInvalid) {
              invalidTokenIds.push(Number(row.id));
            }
            await row.ref.set(
              {
                isActive: !isInvalid,
                lastDeliveryStatus: `failed:${code}`,
                lastDeliveryAt: now,
                updatedAt: now,
              },
              { merge: true }
            );
          }
        }

        if (batchResp.successCount === tokens.length) {
          pushDeliveryStatus = 'fcm_sent';
          pushDeliveryDetails = `Delivered via FCM to ${batchResp.successCount}/${tokens.length} registered device(s).`;
        } else if (batchResp.successCount > 0) {
          pushDeliveryStatus = 'fcm_partial';
          pushDeliveryDetails = `Delivered to ${batchResp.successCount}/${tokens.length} device(s); ${invalidTokenIds.length} invalid token(s) deactivated.`;
        } else {
          pushDeliveryStatus = 'fcm_unavailable';
          const firstErr = batchResp.responses[0]?.error?.message || 'FCM rejected registered token(s).';
          pushDeliveryDetails = `FCM delivery returned 0/${tokens.length}: ${firstErr}`;
        }
      } catch (err: any) {
        pushDeliveryStatus = 'fcm_unavailable';
        pushDeliveryDetails = `FCM transport error: ${err?.message || 'Unable to reach FCM endpoint'}`;
      }
    }
  }

  const notifId = nextNumericId();
  const now = new Date();
  const docData = {
    id: notifId,
    uid,
    userId,
    category: input.category,
    title: input.title.slice(0, 180),
    message: input.message.slice(0, 2000),
    severity: input.severity || 'info',
    isRead: !inAppEnabled,
    requiresApproval: Boolean(input.requiresApproval),
    approvalStatus: input.requiresApproval ? 'pending' : 'none',
    relatedJobId: input.relatedJobId ?? null,
    relatedWorkflowId: input.relatedWorkflowId ?? null,
    pushDeliveryStatus,
    pushDeliveryDetails,
    metadataJson: {
      ...(input.metadataJson || {}),
      priority,
      speakAloud: Boolean(input.speakAloud),
      voiceAnnouncement: input.voiceAnnouncement || (input.speakAloud ? `${input.title}. ${input.message}` : undefined),
    },
    createdAt: now,
  };

  await userCol(uid, 'userNotifications').doc(String(notifId)).set(docData);

  const mapped = mapNotificationRow(docData);
  recentNotificationFingerprints.set(fingerprint, { item: mapped, at: Date.now() });
  if (recentNotificationFingerprints.size > 300) {
    const oldestKey = recentNotificationFingerprints.keys().next().value;
    if (oldestKey) recentNotificationFingerprints.delete(oldestKey);
  }
  if (inAppEnabled && !quietActive) {
    emitLiveNotification(userId, mapped);
  }
  return mapped;
}

export async function dispatchSystemAlert(
  userId: number | null | undefined,
  event: {
    kind: 'update_available' | 'security_warning' | 'device_disconnected' | 'integration_failed' | 'task_completed';
    title: string;
    message: string;
    voiceAnnouncement?: string;
    priority?: NotificationPriority;
  }
): Promise<UserNotificationItem | null> {
  if (!userId) return null;
  const severity: UserNotificationItem['severity'] =
    event.kind === 'security_warning' || event.kind === 'integration_failed'
      ? 'error'
      : event.kind === 'device_disconnected'
      ? 'warning'
      : event.kind === 'task_completed'
      ? 'success'
      : 'info';
  return dispatchNotification(userId, {
    category: event.kind === 'task_completed' ? 'task_complete' : event.kind === 'integration_failed' ? 'failure' : 'system',
    title: event.title,
    message: event.message,
    severity,
    priority: event.priority || (event.kind === 'security_warning' ? 'critical' : 'high'),
    speakAloud: true,
    voiceAnnouncement: event.voiceAnnouncement || `Sir, ${event.title}.`,
    metadataJson: { alertKind: event.kind },
  }).catch(() => null);
}

export async function registerDevicePushToken(
  userId: number,
  input: { token: string; platform: 'web' | 'android'; deviceLabel?: string }
): Promise<PushDeviceTokenItem> {
  const cleanToken = input.token.trim();
  if (cleanToken.length < 16) {
    throw new Error('A valid FCM registration token is required (minimum 16 characters).');
  }

  const uid = await requireUserUid(userId);
  const col = userCol(uid, 'pushDeviceTokens');
  const existingSnap = await col.where('token', '==', cleanToken).limit(1).get();
  const now = new Date();

  let row: Record<string, any>;
  if (!existingSnap.empty) {
    const existingDoc = existingSnap.docs[0];
    const existingData = existingDoc.data();
    const patch = {
      platform: input.platform,
      deviceLabel: (input.deviceLabel || existingData.deviceLabel || 'Device').slice(0, 80),
      isActive: true,
      updatedAt: now,
    };
    await existingDoc.ref.set(patch, { merge: true });
    row = { ...existingData, ...patch };
  } else {
    const id = nextNumericId();
    row = {
      id,
      uid,
      userId,
      platform: input.platform,
      token: cleanToken,
      deviceLabel: (input.deviceLabel || (input.platform === 'android' ? 'Android Device' : 'Web Browser')).slice(0, 80),
      isActive: true,
      lastDeliveryStatus: null,
      lastDeliveryAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await col.doc(String(id)).set(row);
  }

  return formatPushToken(row);
}

export async function unregisterDevicePushToken(userId: number, tokenId: number): Promise<boolean> {
  const uid = await requireUserUid(userId);
  const ref = userCol(uid, 'pushDeviceTokens').doc(String(tokenId));
  const snap = await ref.get();
  if (!snap.exists) return false;
  await ref.delete();
  return true;
}

export async function listDevicePushTokens(userId: number): Promise<PushDeviceTokenItem[]> {
  const uid = await requireUserUid(userId);
  const snap = await userCol(uid, 'pushDeviceTokens').get();
  const rows = snap.docs
    .map((d) => d.data())
    .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime())
    .slice(0, 20);
  return rows.map(formatPushToken);
}

function formatPushToken(row: Record<string, any>): PushDeviceTokenItem {
  const t = String(row.token || '');
  const tokenPreview = t.length > 18 ? `${t.slice(0, 8)}...${t.slice(-6)}` : '****';
  return {
    id: Number(row.id),
    platform: (row.platform || 'web') as 'web' | 'android',
    tokenPreview,
    deviceLabel: String(row.deviceLabel || 'Device'),
    isActive: Boolean(row.isActive),
    lastDeliveryStatus: row.lastDeliveryStatus ?? null,
    lastDeliveryAt: toIsoOrNull(row.lastDeliveryAt),
    createdAt: toIso(row.createdAt),
  };
}

export async function listUserNotifications(userId: number, limit = 50): Promise<UserNotificationItem[]> {
  const uid = await requireUserUid(userId);
  const snap = await userCol(uid, 'userNotifications').get();
  const rows = snap.docs
    .map((d) => d.data())
    .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime())
    .slice(0, limit);
  return rows.map(mapNotificationRow);
}

export async function markNotificationRead(userId: number, notificationId: number): Promise<boolean> {
  const uid = await requireUserUid(userId);
  const ref = userCol(uid, 'userNotifications').doc(String(notificationId));
  const snap = await ref.get();
  if (!snap.exists) return false;
  await ref.set({ isRead: true }, { merge: true });
  return true;
}

export async function markAllNotificationsRead(userId: number): Promise<void> {
  const uid = await requireUserUid(userId);
  const snap = await userCol(uid, 'userNotifications').get();
  for (const d of snap.docs) {
    if (!d.data().isRead) {
      await d.ref.set({ isRead: true }, { merge: true });
    }
  }
}

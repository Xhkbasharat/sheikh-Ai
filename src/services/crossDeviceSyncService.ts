import {
  adminAuth,
  adminDb,
} from '../lib/firebase-admin.ts';
import {
  deleteSubcollectionDocs,
  getUserByNumericId,
  nextNumericId,
  requireUserUid,
  toDate,
  toDateOrNull,
  userCol,
  userDocRef,
} from '../lib/firestore.ts';

export type DevicePlatform = 'web' | 'desktop' | 'android';

export interface SyncEventPayload {
  type: 'sync_update' | 'device_revoked';
  syncVersion: number;
  sourceDeviceId: string;
  updatedAt: string;
}

type SyncListener = (event: SyncEventPayload) => void;
const syncSubscribers = new Map<number, Set<SyncListener>>();

export function subscribeUserSync(userId: number, listener: SyncListener): () => void {
  let set = syncSubscribers.get(userId);
  if (!set) {
    set = new Set();
    syncSubscribers.set(userId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      syncSubscribers.delete(userId);
    }
  };
}

function broadcastSyncEvent(userId: number, payload: SyncEventPayload) {
  const listeners = syncSubscribers.get(userId);
  if (!listeners) return;
  for (const fn of listeners) {
    try {
      fn(payload);
    } catch {
      // Ignore closed SSE stream listeners
    }
  }
}

export function mergeByIdAndTimestamp<T extends { id?: string; updatedAt?: string }>(
  existing: T[],
  incoming: T[]
): T[] {
  const byId = new Map<string, T>();
  for (const item of existing) {
    if (item?.id) byId.set(String(item.id), item);
  }
  for (const item of incoming) {
    if (!item?.id) continue;
    const id = String(item.id);
    const prev = byId.get(id);
    if (!prev) {
      byId.set(id, item);
      continue;
    }
    const prevTs = prev.updatedAt ? Date.parse(prev.updatedAt) : 0;
    const nextTs = item.updatedAt ? Date.parse(item.updatedAt) : Date.now();
    if (!Number.isFinite(prevTs) || nextTs >= prevTs) {
      byId.set(id, item);
    }
  }
  return Array.from(byId.values()).slice(0, 100);
}

function mapDeviceDoc(data: Record<string, any>) {
  return {
    id: Number(data.id),
    userId: Number(data.userId),
    deviceId: String(data.deviceId),
    platform: (data.platform || 'web') as DevicePlatform,
    deviceName: String(data.deviceName || 'Terminal'),
    appVersion: String(data.appVersion || '4.8.0'),
    isActive: data.isActive !== false,
    pushEnabled: Boolean(data.pushEnabled),
    lastIp: data.lastIp ?? null,
    sessionExpiresAt: toDateOrNull(data.sessionExpiresAt),
    lastSyncAt: toDate(data.lastSyncAt),
    createdAt: toDate(data.createdAt),
  };
}

export async function registerOrHeartbeatDevice(
  userId: number,
  input: {
    deviceId: string;
    platform: DevicePlatform;
    deviceName?: string;
    appVersion?: string;
    pushEnabled?: boolean;
    ip?: string;
  }
) {
  const uid = await requireUserUid(userId);
  const safeDeviceId = String(input.deviceId || 'web_default').slice(0, 120);
  const safePlatform: DevicePlatform = ['web', 'desktop', 'android'].includes(input.platform)
    ? input.platform
    : 'web';
  const now = new Date();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const existingSnap = await userCol(uid, 'userDevices').where('deviceId', '==', safeDeviceId).limit(1).get();
  if (!existingSnap.empty) {
    const doc = existingSnap.docs[0];
    const prev = doc.data();
    const patch = {
      platform: safePlatform,
      deviceName: String(input.deviceName || prev.deviceName || `${safePlatform.toUpperCase()} Terminal`).slice(0, 80),
      appVersion: String(input.appVersion || prev.appVersion || '4.8.0').slice(0, 32),
      isActive: true,
      ...(typeof input.pushEnabled === 'boolean' ? { pushEnabled: input.pushEnabled } : {}),
      ...(input.ip ? { lastIp: input.ip.slice(0, 64) } : {}),
      sessionExpiresAt: expiresAt,
      lastSyncAt: now,
    };
    await doc.ref.set(patch, { merge: true });
    return mapDeviceDoc({ ...prev, ...patch });
  }

  const id = nextNumericId();
  const record = {
    id,
    uid,
    userId,
    deviceId: safeDeviceId,
    platform: safePlatform,
    deviceName: String(input.deviceName || `${safePlatform.toUpperCase()} Terminal`).slice(0, 80),
    appVersion: String(input.appVersion || '4.8.0').slice(0, 32),
    isActive: true,
    pushEnabled: Boolean(input.pushEnabled),
    lastIp: input.ip ? input.ip.slice(0, 64) : null,
    sessionExpiresAt: expiresAt,
    lastSyncAt: now,
    createdAt: now,
  };
  await userCol(uid, 'userDevices').doc(String(id)).set(record);
  return mapDeviceDoc(record);
}

export async function listUserDevices(userId: number) {
  const uid = await requireUserUid(userId);
  const snap = await userCol(uid, 'userDevices').get();
  return snap.docs
    .map((d) => mapDeviceDoc(d.data()))
    .sort((a, b) => b.lastSyncAt.getTime() - a.lastSyncAt.getTime())
    .slice(0, 20);
}

export async function revokeUserDevice(userId: number, deviceId: string) {
  const uid = await requireUserUid(userId);
  const snap = await userCol(uid, 'userDevices').where('deviceId', '==', deviceId).get();
  if (snap.empty) return null;

  const updatedRows = [];
  for (const doc of snap.docs) {
    await doc.ref.set({ isActive: false }, { merge: true });
    updatedRows.push(mapDeviceDoc({ ...doc.data(), isActive: false }));
  }

  const first = updatedRows[0];
  const logId = nextNumericId();
  await userCol(uid, 'workspaceAuditLogs')
    .doc(String(logId))
    .set({
      id: logId,
      uid,
      userId,
      module: 'security',
      action: 'DEVICE_SESSION_REVOKED',
      target: deviceId,
      status: 'revoked',
      details: `Revoked cross-device session for device "${first.deviceName}" (${first.platform}).`,
      createdAt: new Date(),
    });

  broadcastSyncEvent(userId, {
    type: 'device_revoked',
    syncVersion: Date.now(),
    sourceDeviceId: deviceId,
    updatedAt: new Date().toISOString(),
  });

  return first;
}

export async function pullSyncSnapshot(userId: number) {
  const uid = await requireUserUid(userId);
  const [
    userRow,
    stateSnap,
    devicesSnap,
    memoriesSnap,
    notificationsSnap,
    tasksSnap,
    workflowsSnap,
    jobsSnap,
    connectionsSnap,
    proactivePrefsSnap,
    pushTokensSnap,
    knowledgeDocsSnap,
  ] = await Promise.all([
    getUserByNumericId(userId),
    userCol(uid, 'syncedUserState').doc('default').get(),
    userCol(uid, 'userDevices').get(),
    userCol(uid, 'memories').get(),
    userCol(uid, 'userNotifications').get(),
    userCol(uid, 'orchestratorTasks').get(),
    userCol(uid, 'automationWorkflows').get(),
    userCol(uid, 'backgroundJobs').get(),
    userCol(uid, 'workspaceConnections').get(),
    userCol(uid, 'proactivePreferences').doc('default').get(),
    userCol(uid, 'pushDeviceTokens').get(),
    userCol(uid, 'knowledgeDocuments').get(),
  ]);

  const stateRow = stateSnap.exists ? stateSnap.data() || null : null;

  const devices = devicesSnap.docs
    .map((d) => mapDeviceDoc(d.data()))
    .sort((a, b) => b.lastSyncAt.getTime() - a.lastSyncAt.getTime());

  const mappedDevices = devices.map((d) => ({
    id: d.id,
    deviceId: d.deviceId,
    platform: d.platform,
    deviceName: d.deviceName,
    appVersion: d.appVersion,
    pushTokenRegistered: Boolean(d.pushEnabled),
    lastActiveAt: d.lastSyncAt.toISOString(),
    expiresAt: (d.sessionExpiresAt ?? new Date(Date.now() + 7 * 86400_000)).toISOString(),
    revoked: !d.isActive,
    isActive: d.isActive,
    lastSyncAt: d.lastSyncAt.toISOString(),
  }));

  const memoryRows = memoriesSnap.docs.map((d) => d.data());
  const notificationRows = notificationsSnap.docs
    .map((d) => d.data())
    .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime())
    .slice(0, 30);

  const agentTaskRows = tasksSnap.docs
    .map((d) => d.data())
    .sort((a, b) => toDate(b.updatedAt).getTime() - toDate(a.updatedAt).getTime())
    .slice(0, 15);

  const automationRows = workflowsSnap.docs
    .map((d) => d.data())
    .sort((a, b) => toDate(b.updatedAt).getTime() - toDate(a.updatedAt).getTime())
    .slice(0, 20);

  const jobRows = jobsSnap.docs.map((d) => d.data()).slice(0, 20);
  const connectionRows = connectionsSnap.docs.map((d) => d.data());
  const proactivePrefs = proactivePrefsSnap.exists ? proactivePrefsSnap.data() : null;
  const pushTokens = pushTokensSnap.docs.map((d) => d.data());

  const messagesMap = (stateRow?.messagesJson ?? {}) as Record<string, Array<Record<string, unknown>>>;

  return {
    profile: userRow
      ? {
          uid: userRow.uid,
          email: userRow.email,
          displayName: userRow.displayName,
          memoryEnabled: userRow.memoryEnabled,
          retentionDays: userRow.retentionDays,
        }
      : null,
    syncVersion: Number(stateRow?.syncVersion ?? 1),
    lastUpdatedByDeviceId: stateRow?.lastUpdatedByDeviceId ?? null,
    updatedAt: toDate(stateRow?.updatedAt).toISOString(),
    preferences: stateRow?.preferencesJson ?? {},
    conversations: stateRow?.conversationsJson ?? [],
    messagesByConv: messagesMap,
    messages: messagesMap,
    tasks: stateRow?.tasksJson ?? [],
    proactivePreferences: proactivePrefs
      ? {
          ...proactivePrefs,
          updatedAt: toDate(proactivePrefs.updatedAt).toISOString(),
        }
      : null,
    memorySummary: {
      total: memoryRows.length,
      approved: memoryRows.filter((m) => m.consentStatus === 'approved').length,
      pending: memoryRows.filter((m) => m.consentStatus === 'pending').length,
    },
    notifications: notificationRows.map((n) => ({
      ...n,
      id: Number(n.id),
      createdAt: toDate(n.createdAt).toISOString(),
    })),
    orchestratorTasks: agentTaskRows.map((t) => ({
      id: Number(t.id),
      title: t.title,
      objective: t.objective,
      status: t.status,
      progressPercent: Number(t.progressPercent ?? 0),
      assignedAgentSlugs: Array.isArray(t.assignedAgentSlugs) ? t.assignedAgentSlugs : [],
      updatedAt: toDate(t.updatedAt).toISOString(),
    })),
    automations: automationRows.map((w) => ({
      id: Number(w.id),
      name: w.name,
      status: w.status,
      triggerType: w.triggerType,
      actionType: w.actionType,
      lastOutcome: w.lastOutcome ?? null,
    })),
    backgroundJobsCount: jobRows.filter((j) => j.status === 'active').length,
    connectedApps: connectionRows.map((c) => ({
      service: c.service,
      status: c.status,
      accountEmail: c.accountEmail ?? null,
      grantedScopes: Array.isArray(c.grantedScopes) ? c.grantedScopes : [],
      lastSuccessfulAt: toDateOrNull(c.lastSuccessfulAt)?.toISOString() ?? null,
    })),
    devices: mappedDevices,
    serverCounts: {
      memories: memoryRows.length,
      unreadNotifications: notificationRows.filter((n) => !n.isRead).length,
      knowledgeDocuments: knowledgeDocsSnap.size,
      orchestratorTasks: agentTaskRows.length,
    },
    registeredPushDevices: pushTokens.length,
  };
}

export async function revokeAllUserSessions(userId: number, firebaseUid: string) {
  const uid = await requireUserUid(userId);
  const devicesSnap = await userCol(uid, 'userDevices').get();
  if (!devicesSnap.empty) {
    const batch = adminDb.batch();
    for (const d of devicesSnap.docs) {
      batch.set(d.ref, { isActive: false }, { merge: true });
    }
    await batch.commit();
  }

  const logId = nextNumericId();
  await userCol(uid, 'workspaceAuditLogs')
    .doc(String(logId))
    .set({
      id: logId,
      uid,
      userId,
      module: 'security',
      action: 'ALL_SESSIONS_REVOKED',
      target: firebaseUid,
      status: 'revoked',
      details: 'User triggered global session & refresh-token revocation across all devices.',
      createdAt: new Date(),
    });

  try {
    await adminAuth.revokeRefreshTokens(firebaseUid);
  } catch {
    // Non-fatal in preview environments lacking IAM token revocation permission
  }

  broadcastSyncEvent(userId, {
    type: 'device_revoked',
    syncVersion: Date.now(),
    sourceDeviceId: 'all',
    updatedAt: new Date().toISOString(),
  });
  return { revokedAll: true, revokedAt: new Date().toISOString() };
}

export async function pushSyncDelta(
  userId: number,
  input: {
    deviceId: string;
    platform?: DevicePlatform;
    deviceName?: string;
    appVersion?: string;
    ip?: string;
    preferences?: Record<string, unknown>;
    conversations?: Array<Record<string, unknown>>;
    messages?: Record<string, Array<Record<string, unknown>>>;
    messagesByConv?: Record<string, Array<Record<string, unknown>>>;
    tasks?: Array<Record<string, unknown>>;
  }
) {
  await registerOrHeartbeatDevice(userId, {
    deviceId: input.deviceId,
    platform: input.platform || 'web',
    deviceName: input.deviceName,
    appVersion: input.appVersion,
    ip: input.ip,
  });

  const uid = await requireUserUid(userId);
  const ref = userCol(uid, 'syncedUserState').doc('default');
  const snap = await ref.get();
  const prev = snap.exists ? snap.data() || null : null;

  const mergedPrefs = {
    ...(prev?.preferencesJson || {}),
    ...(input.preferences || {}),
  };

  const mergedConversations = Array.isArray(input.conversations)
    ? mergeByIdAndTimestamp(
        (prev?.conversationsJson || []) as Array<{ id?: string; updatedAt?: string }>,
        input.conversations as Array<{ id?: string; updatedAt?: string }>
      )
    : prev?.conversationsJson || [];

  const mergedMessages: Record<string, Array<Record<string, unknown>>> = {
    ...(prev?.messagesJson || {}),
  };
  const incomingMsgBuckets = input.messagesByConv || input.messages;
  if (incomingMsgBuckets && typeof incomingMsgBuckets === 'object') {
    for (const [convId, incomingList] of Object.entries(incomingMsgBuckets)) {
      if (!Array.isArray(incomingList)) continue;
      const existingList = (mergedMessages[convId] || []) as Array<{ id?: string; timestamp?: string }>;
      const msgMap = new Map<string, Record<string, unknown>>();
      for (const m of existingList) {
        if (m?.id) msgMap.set(String(m.id), m);
      }
      for (const m of incomingList) {
        if (m?.id) msgMap.set(String(m.id), m);
      }
      mergedMessages[convId] = Array.from(msgMap.values()).slice(-120);
    }
  }

  const mergedTasks = Array.isArray(input.tasks)
    ? mergeByIdAndTimestamp(
        (prev?.tasksJson || []) as Array<{ id?: string; updatedAt?: string }>,
        input.tasks.map((t) => ({ ...t, updatedAt: (t.updatedAt as string) || (t.createdAt as string) })) as Array<{
          id?: string;
          updatedAt?: string;
        }>
      )
    : prev?.tasksJson || [];

  const nextVersion = Number(prev?.syncVersion ?? 0) + 1;
  const now = new Date();

  await ref.set(
    {
      id: prev?.id || nextNumericId(),
      uid,
      userId,
      preferencesJson: mergedPrefs,
      conversationsJson: mergedConversations,
      messagesJson: mergedMessages,
      tasksJson: mergedTasks,
      syncVersion: nextVersion,
      lastUpdatedByDeviceId: input.deviceId,
      updatedAt: now,
    },
    { merge: true }
  );

  const event: SyncEventPayload = {
    type: 'sync_update',
    syncVersion: nextVersion,
    sourceDeviceId: input.deviceId,
    updatedAt: now.toISOString(),
  };
  broadcastSyncEvent(userId, event);

  return {
    syncVersion: nextVersion,
    updatedAt: now.toISOString(),
    preferences: mergedPrefs,
    conversations: mergedConversations,
    messagesByConv: mergedMessages,
    tasks: mergedTasks,
    devices: [],
    conversationsCount: mergedConversations.length,
    tasksCount: mergedTasks.length,
  };
}

export async function deleteUserAccountCompletely(
  userId: number,
  firebaseUid: string,
  options: { deleteFirebaseAuth?: boolean } = {}
) {
  const uid = (await requireUserUid(userId).catch(() => firebaseUid)) || firebaseUid;
  const userRef = userDocRef(uid);
  const subcollections = await userRef.listCollections();
  for (const col of subcollections) {
    await deleteSubcollectionDocs(uid, col.id);
  }
  await userRef.delete().catch(() => {});

  try {
    await adminAuth.revokeRefreshTokens(firebaseUid);
    if (options.deleteFirebaseAuth) {
      await adminAuth.deleteUser(firebaseUid);
    }
  } catch (err: any) {
    // Non-fatal if Firebase Admin credentials lack user-delete IAM permission in preview
    console.warn('[AccountDelete] Firebase token revocation/delete note:', err?.message || err);
  }

  return {
    deleted: true,
    firebaseUid,
    deletedAt: new Date().toISOString(),
  };
}


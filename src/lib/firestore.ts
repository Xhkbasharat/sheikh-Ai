import { Timestamp } from 'firebase-admin/firestore';
import {
  adminDb,
  rawAdminDb,
  isPermissionDeniedError,
  isAdminDbPermissionDenied,
  markAdminDbPermissionDenied,
} from './firebase-admin.ts';

export { isPermissionDeniedError, isAdminDbPermissionDenied };

export interface UserProfileDoc {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  memoryEnabled: boolean;
  autoExtractEnabled: boolean;
  autoSummarizeEnabled: boolean;
  retentionDays: number;
  createdAt: Date;
  updatedAt: Date;
}

let lastGeneratedId = 0;
let seqCounter = 0;

/**
 * Generates collision-free positive integers (< Number.MAX_SAFE_INTEGER) so existing REST API
 * contracts expecting numeric integer IDs continue working seamlessly in Firestore.
 */
export function nextNumericId(): number {
  seqCounter = (seqCounter + 1) % 1000;
  let candidate = Date.now() * 1000 + seqCounter;
  if (candidate <= lastGeneratedId) {
    candidate = lastGeneratedId + 1;
  }
  lastGeneratedId = candidate;
  return candidate;
}

const uidByNumericId = new Map<number, string>();
const numericIdByUid = new Map<string, number>();

export function registerUserMapping(numericId: number, uid: string) {
  if (numericId > 0 && uid) {
    uidByNumericId.set(numericId, uid);
    numericIdByUid.set(uid, numericId);
  }
}

export function usersCol() {
  return adminDb.collection('users');
}

export function userDocRef(uid: string) {
  return adminDb.collection('users').doc(uid);
}

export function userCol(uid: string, subcollection: string) {
  return userDocRef(uid).collection(subcollection);
}

export function agentsCol() {
  return adminDb.collection('agents');
}

export function toolsCol() {
  return adminDb.collection('tools');
}

export function toDate(val: unknown, fallback = new Date()): Date {
  if (val instanceof Date) return val;
  if (val instanceof Timestamp) return val.toDate();
  if (val && typeof (val as any).toDate === 'function') {
    return (val as any).toDate();
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return fallback;
}

export function toDateOrNull(val: unknown): Date | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val;
  if (val instanceof Timestamp) return val.toDate();
  if (val && typeof (val as any).toDate === 'function') {
    return (val as any).toDate();
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

export function toIso(val: unknown): string {
  return toDate(val).toISOString();
}

export function toIsoOrNull(val: unknown): string | null {
  const d = toDateOrNull(val);
  return d ? d.toISOString() : null;
}

export function stripUndefined<T extends Record<string, any>>(obj: T): T {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

export function safeScreenshotUrl(dataUrl?: string | null): string | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  // Guard Firestore 1MB document limit cleanly
  if (dataUrl.length > 350_000) {
    return null;
  }
  return dataUrl;
}

export function cosineSimilarity(
  a: number[] | null | undefined,
  b: number[] | null | undefined
): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] || 0;
    const vb = b[i] || 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export function isTransientDbConnectionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  const code = (err as any)?.code ?? (err as any)?.cause?.code;
  if (code === 14 || code === 'UNAVAILABLE' || code === 'DEADLINE_EXCEEDED' || code === 'ECONNRESET') {
    return true;
  }
  return /UNAVAILABLE|DEADLINE_EXCEEDED|ECONNRESET|socket hang up|offline/i.test(msg);
}

function mapUserDoc(data: Record<string, any>, fallbackUid: string): UserProfileDoc {
  const uid = String(data.uid || fallbackUid);
  const id = Number(data.id || nextNumericId());
  registerUserMapping(id, uid);
  return {
    id,
    uid,
    email: String(data.email || `${uid}@firebase.local`),
    displayName: data.displayName ?? null,
    memoryEnabled: data.memoryEnabled !== false,
    autoExtractEnabled: data.autoExtractEnabled !== false,
    autoSummarizeEnabled: data.autoSummarizeEnabled !== false,
    retentionDays: Number(data.retentionDays || 365),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string
): Promise<UserProfileDoc> {
  const ref = userDocRef(uid);
  const snap = await ref.get();
  const now = new Date();
  const safeEmail = email || `${uid}@firebase.local`;

  if (snap.exists) {
    const existingData = snap.data() || {};
    const updates: Record<string, any> = {
      email: safeEmail,
      updatedAt: now,
    };
    if (displayName) {
      updates.displayName = displayName;
    }
    if (!existingData.id) {
      updates.id = numericIdByUid.get(uid) || nextNumericId();
    }
    await ref.set(updates, { merge: true });
    return mapUserDoc({ ...existingData, ...updates }, uid);
  }

  const newId = numericIdByUid.get(uid) || nextNumericId();
  const fresh: Record<string, any> = {
    id: newId,
    uid,
    email: safeEmail,
    displayName: displayName || null,
    memoryEnabled: true,
    autoExtractEnabled: true,
    autoSummarizeEnabled: true,
    retentionDays: 365,
    createdAt: now,
    updatedAt: now,
  };
  await ref.set(fresh);
  return mapUserDoc(fresh, uid);
}

export async function resolveUserUid(userId: number): Promise<string | null> {
  const cached = uidByNumericId.get(userId);
  if (cached) return cached;

  const snap = await usersCol().where('id', '==', userId).limit(1).get();
  if (snap.empty) return null;

  const doc = snap.docs[0];
  const uid = String(doc.data()?.uid || doc.id);
  registerUserMapping(userId, uid);
  return uid;
}

export async function requireUserUid(userId: number): Promise<string> {
  const uid = await resolveUserUid(userId);
  if (!uid) {
    throw new Error(`User profile #${userId} not found.`);
  }
  return uid;
}

export async function getUserByNumericId(userId: number): Promise<UserProfileDoc | null> {
  const uid = await resolveUserUid(userId);
  if (!uid) return null;
  const snap = await userDocRef(uid).get();
  if (!snap.exists) return null;
  return mapUserDoc(snap.data() || {}, uid);
}

export async function updateUserProfile(
  userId: number,
  patch: Partial<
    Pick<
      UserProfileDoc,
      'displayName' | 'memoryEnabled' | 'autoExtractEnabled' | 'autoSummarizeEnabled' | 'retentionDays'
    >
  >
): Promise<UserProfileDoc | null> {
  const uid = await resolveUserUid(userId);
  if (!uid) return null;
  const ref = userDocRef(uid);
  const cleanPatch = stripUndefined({
    ...patch,
    updatedAt: new Date(),
  });
  await ref.set(cleanPatch, { merge: true });
  const updated = await ref.get();
  return updated.exists ? mapUserDoc(updated.data() || {}, uid) : null;
}

export async function listAllUsers(): Promise<UserProfileDoc[]> {
  const snap = await usersCol().get();
  return snap.docs.map((d: any) => mapUserDoc(d.data() || {}, d.id));
}

export async function deleteSubcollectionDocs(uid: string, subcollection: string): Promise<number> {
  const snap = await userCol(uid, subcollection).get();
  if (snap.empty) return 0;

  let deleted = 0;
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = adminDb.batch();
    const chunk = snap.docs.slice(i, i + 400);
    for (const d of chunk) {
      batch.delete(d.ref);
    }
    await batch.commit();
    deleted += chunk.length;
  }
  return deleted;
}

export async function testFirestoreConnection(): Promise<{
  connected: boolean;
  latencyMs: number;
  error?: string;
  mode?: 'cloud_firestore' | 'local_fallback';
}> {
  const start = Date.now();
  if (isAdminDbPermissionDenied()) {
    return {
      connected: true,
      latencyMs: Date.now() - start,
      mode: 'local_fallback',
      error: 'Admin SDK Firestore IAM role not granted; per-UID local workspace persistence active.',
    };
  }
  try {
    await rawAdminDb.collection('test').doc('connection').get();
    return {
      connected: true,
      latencyMs: Date.now() - start,
      mode: 'cloud_firestore',
    };
  } catch (err: any) {
    if (isPermissionDeniedError(err)) {
      markAdminDbPermissionDenied(err);
      return {
        connected: true,
        latencyMs: Date.now() - start,
        mode: 'local_fallback',
        error: 'Admin SDK Firestore IAM role not granted; per-UID local workspace persistence active.',
      };
    }
    return {
      connected: false,
      latencyMs: Date.now() - start,
      error: err?.message || 'Firestore unreachable',
    };
  }
}

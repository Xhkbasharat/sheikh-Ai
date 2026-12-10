import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import { getMessaging, Messaging } from 'firebase-admin/messaging';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { createLocalCollectionRef, createLocalDocRef } from './localFallbackStore.ts';

const adminApp = getApps().length
  ? getApps()[0]
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

export { adminApp };
export const adminAuth = getAuth(adminApp);

const firestoreDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
const rawAdminDb = firestoreDatabaseId
  ? getFirestore(adminApp, firestoreDatabaseId)
  : getFirestore(adminApp);

try {
  rawAdminDb.settings({ ignoreUndefinedProperties: true });
} catch {
  // Settings already applied on reload
}

let permissionDeniedFlag = false;
let permissionNoticeLogged = false;

export function isPermissionDeniedError(err: unknown): boolean {
  const code = (err as any)?.code ?? (err as any)?.cause?.code;
  const msg = err instanceof Error ? err.message : String(err || '');
  if (
    code === 7 ||
    code === 5 ||
    code === 'PERMISSION_DENIED' ||
    code === 'permission-denied' ||
    code === 'NOT_FOUND'
  ) {
    return true;
  }
  return /PERMISSION_DENIED|Missing or insufficient permissions|7 PERMISSION_DENIED|5 NOT_FOUND/i.test(msg);
}

export function isAdminDbPermissionDenied(): boolean {
  return permissionDeniedFlag;
}

export function markAdminDbPermissionDenied(err: unknown) {
  permissionDeniedFlag = true;
  if (!permissionNoticeLogged) {
    permissionNoticeLogged = true;
    const msg = err instanceof Error ? err.message : String(err || 'PERMISSION_DENIED');
    console.warn(
      `[Firestore Admin] Cloud Firestore admin access unavailable (${msg}). Routing authenticated per-UID persistence to local workspace cache while keeping Firebase ID token verification active.`
    );
  }
}

function wrapDocRef(realRef: any, colPath: string, docId: string): any {
  const localRef = createLocalDocRef(colPath, docId);
  return {
    id: docId,
    path: `${colPath}/${docId}`,
    _realRef: realRef,
    _localRef: localRef,
    async get() {
      if (permissionDeniedFlag) return localRef.get();
      try {
        return await realRef.get();
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          markAdminDbPermissionDenied(err);
          return localRef.get();
        }
        throw err;
      }
    },
    async set(data: Record<string, any>, options?: { merge?: boolean }) {
      if (permissionDeniedFlag) return localRef.set(data, options);
      try {
        return options ? await realRef.set(data, options) : await realRef.set(data);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          markAdminDbPermissionDenied(err);
          return localRef.set(data, options);
        }
        throw err;
      }
    },
    async update(data: Record<string, any>) {
      if (permissionDeniedFlag) return localRef.update(data);
      try {
        return await realRef.update(data);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          markAdminDbPermissionDenied(err);
          return localRef.update(data);
        }
        throw err;
      }
    },
    async delete() {
      if (permissionDeniedFlag) return localRef.delete();
      try {
        return await realRef.delete();
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          markAdminDbPermissionDenied(err);
          return localRef.delete();
        }
        throw err;
      }
    },
    collection(subName: string) {
      return wrapCollectionRef(realRef.collection(subName), `${colPath}/${docId}/${subName}`);
    },
  };
}

function wrapQuery(realQuery: any, localQuery: any): any {
  return {
    where(field: string, op: any, value: any) {
      return wrapQuery(realQuery.where(field, op, value), localQuery.where(field, op, value));
    },
    orderBy(field: string, dir?: 'asc' | 'desc') {
      return wrapQuery(realQuery.orderBy(field, dir), localQuery.orderBy(field, dir));
    },
    limit(n: number) {
      return wrapQuery(realQuery.limit(n), localQuery.limit(n));
    },
    async get() {
      if (permissionDeniedFlag) return localQuery.get();
      try {
        return await realQuery.get();
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          markAdminDbPermissionDenied(err);
          return localQuery.get();
        }
        throw err;
      }
    },
  };
}

function wrapCollectionRef(realCol: any, colPath: string): any {
  const localCol = createLocalCollectionRef(colPath);
  const queryWrapper = wrapQuery(realCol, localCol);
  return {
    ...queryWrapper,
    path: colPath,
    doc(docId?: string) {
      const id = docId || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      return wrapDocRef(realCol.doc(id), colPath, id);
    },
    async add(data: Record<string, any>) {
      if (permissionDeniedFlag) return localCol.add(data);
      try {
        return await realCol.add(data);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          markAdminDbPermissionDenied(err);
          return localCol.add(data);
        }
        throw err;
      }
    },
  };
}

const resilientAdminDb = {
  collection(colPath: string) {
    return wrapCollectionRef(rawAdminDb.collection(colPath), colPath);
  },
  doc(docPath: string) {
    const parts = docPath.split('/');
    const docId = parts.pop() || 'doc';
    const colPath = parts.join('/');
    return wrapDocRef(rawAdminDb.doc(docPath), colPath, docId);
  },
  batch() {
    const ops: Array<{
      type: 'set' | 'update' | 'delete';
      ref: any;
      data?: Record<string, any>;
      opts?: { merge?: boolean };
    }> = [];
    return {
      set(ref: any, data: Record<string, any>, opts?: { merge?: boolean }) {
        ops.push({ type: 'set', ref, data, opts });
        return this;
      },
      update(ref: any, data: Record<string, any>) {
        ops.push({ type: 'update', ref, data });
        return this;
      },
      delete(ref: any) {
        ops.push({ type: 'delete', ref });
        return this;
      },
      async commit() {
        if (ops.length === 0) return;
        const execLocal = async () => {
          for (const op of ops) {
            const target = op.ref?._localRef || op.ref;
            if (op.type === 'set') await target.set(op.data || {}, op.opts);
            else if (op.type === 'update') await target.update(op.data || {});
            else await target.delete();
          }
        };
        if (permissionDeniedFlag) {
          await execLocal();
          return;
        }
        try {
          const b = rawAdminDb.batch();
          for (const op of ops) {
            const target = op.ref?._realRef || op.ref;
            if (op.type === 'set') {
              if (op.opts) b.set(target, op.data || {}, op.opts);
              else b.set(target, op.data || {});
            } else if (op.type === 'update') {
              b.update(target, op.data || {});
            } else {
              b.delete(target);
            }
          }
          await b.commit();
        } catch (err) {
          if (isPermissionDeniedError(err)) {
            markAdminDbPermissionDenied(err);
            await execLocal();
            return;
          }
          throw err;
        }
      },
    };
  },
  async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const runLocal = async () => {
      const writes: Array<() => Promise<void>> = [];
      const result = await fn({
        get: (ref: any) => (ref?._localRef || ref).get(),
        set: (ref: any, data: Record<string, any>, opts?: { merge?: boolean }) => {
          const target = ref?._localRef || ref;
          writes.push(() => target.set(data, opts));
        },
        update: (ref: any, data: Record<string, any>) => {
          const target = ref?._localRef || ref;
          writes.push(() => target.update(data));
        },
        delete: (ref: any) => {
          const target = ref?._localRef || ref;
          writes.push(() => target.delete());
        },
      });
      for (const w of writes) await w();
      return result;
    };

    if (permissionDeniedFlag) {
      return runLocal();
    }
    try {
      return await rawAdminDb.runTransaction(async (tx) => {
        return fn({
          get: (ref: any) => tx.get(ref?._realRef || ref),
          set: (ref: any, data: Record<string, any>, opts?: { merge?: boolean }) => {
            const target = ref?._realRef || ref;
            if (opts) tx.set(target, data, opts);
            else tx.set(target, data);
          },
          update: (ref: any, data: Record<string, any>) => {
            tx.update(ref?._realRef || ref, data);
          },
          delete: (ref: any) => {
            tx.delete(ref?._realRef || ref);
          },
        });
      });
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        markAdminDbPermissionDenied(err);
        return runLocal();
      }
      throw err;
    }
  },
  settings(opts: any) {
    try {
      rawAdminDb.settings(opts);
    } catch {
      // ignore
    }
  },
};

export const adminDb = resilientAdminDb as unknown as Firestore;

export { rawAdminDb };

let messagingInstance: Messaging | null = null;
try {
  messagingInstance = getMessaging(adminApp);
} catch {
  messagingInstance = null;
}

export const adminMessaging = messagingInstance;

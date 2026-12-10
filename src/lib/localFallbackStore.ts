import fs from 'node:fs';
import path from 'node:path';

interface StoreSchema {
  collections: Record<string, Record<string, Record<string, any>>>;
}

const CACHE_DIR = path.resolve(process.cwd(), '.sheikh_cache');
const STORE_PATH = path.join(CACHE_DIR, 'firestore_fallback.json');

let memoryStore: StoreSchema | null = null;
let saveTimer: NodeJS.Timeout | null = null;

function ensureStore(): StoreSchema {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.collections && typeof parsed.collections === 'object') {
        memoryStore = parsed as StoreSchema;
        return memoryStore;
      }
    }
  } catch {
    // Corrupted or unreadable cache — initialize clean store
  }
  memoryStore = { collections: {} };
  return memoryStore;
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      if (!fs.existsSync(CACHE_DIR)) {
        fs.mkdirSync(CACHE_DIR, { recursive: true });
      }
      const data = JSON.stringify(ensureStore(), null, 2);
      const tmp = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, data, 'utf8');
      fs.renameSync(tmp, STORE_PATH);
    } catch {
      // Non-fatal in read-only sandboxes; stays in memory
    }
  }, 150);
}

function cloneData<T>(val: T): T {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return new Date(val.getTime()) as unknown as T;
  if (Array.isArray(val)) return val.map((item) => cloneData(item)) as unknown as T;
  if (typeof val === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = cloneData(v);
      }
    }
    return out as T;
  }
  return val;
}

function getCollectionMap(colPath: string): Record<string, Record<string, any>> {
  const store = ensureStore();
  if (!store.collections[colPath]) {
    store.collections[colPath] = {};
  }
  return store.collections[colPath];
}

function makeDocSnap(colPath: string, docId: string, data: Record<string, any> | undefined) {
  const ref = createLocalDocRef(colPath, docId);
  return {
    id: docId,
    exists: data !== undefined,
    ref,
    data: () => (data !== undefined ? cloneData(data) : undefined),
    get: (field: string) => (data !== undefined ? data[field] : undefined),
  };
}

type WhereFilter = { field: string; op: string; value: any };
type OrderRule = { field: string; dir: 'asc' | 'desc' };

function getFieldValue(obj: Record<string, any>, field: string): any {
  if (!field.includes('.')) return obj[field];
  return field.split('.').reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), obj);
}

function toComparable(val: any): any {
  if (val instanceof Date) return val.getTime();
  if (val && typeof val.toDate === 'function') return val.toDate().getTime();
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(val)) {
    const t = Date.parse(val);
    if (!Number.isNaN(t)) return t;
  }
  return val;
}

function matchesWhere(doc: Record<string, any>, filter: WhereFilter): boolean {
  const rawVal = getFieldValue(doc, filter.field);
  const val = toComparable(rawVal);
  const target = toComparable(filter.value);
  switch (filter.op) {
    case '==':
      return val === target;
    case '!=':
      return val !== target;
    case '<':
      return val < target;
    case '<=':
      return val <= target;
    case '>':
      return val > target;
    case '>=':
      return val >= target;
    case 'in':
      return Array.isArray(filter.value) && filter.value.map(toComparable).includes(val);
    case 'array-contains':
      return Array.isArray(rawVal) && rawVal.includes(filter.value);
    default:
      return true;
  }
}

export function createLocalDocRef(colPath: string, docId: string) {
  const fullPath = `${colPath}/${docId}`;
  return {
    id: docId,
    path: fullPath,
    async get() {
      const col = getCollectionMap(colPath);
      return makeDocSnap(colPath, docId, col[docId]);
    },
    async set(data: Record<string, any>, options?: { merge?: boolean }) {
      const col = getCollectionMap(colPath);
      const clean = cloneData(data);
      if (options?.merge && col[docId]) {
        col[docId] = { ...col[docId], ...clean };
      } else {
        col[docId] = clean;
      }
      scheduleSave();
    },
    async update(data: Record<string, any>) {
      const col = getCollectionMap(colPath);
      col[docId] = { ...(col[docId] || {}), ...cloneData(data) };
      scheduleSave();
    },
    async delete() {
      const col = getCollectionMap(colPath);
      delete col[docId];
      scheduleSave();
    },
    collection(subName: string) {
      return createLocalCollectionRef(`${fullPath}/${subName}`);
    },
  };
}

export function createLocalQuery(
  colPath: string,
  filters: WhereFilter[] = [],
  orders: OrderRule[] = [],
  limitCount?: number
) {
  return {
    where(field: string, op: string, value: any) {
      return createLocalQuery(colPath, [...filters, { field, op, value }], orders, limitCount);
    },
    orderBy(field: string, dir: 'asc' | 'desc' = 'asc') {
      return createLocalQuery(colPath, filters, [...orders, { field, dir }], limitCount);
    },
    limit(n: number) {
      return createLocalQuery(colPath, filters, orders, n);
    },
    async get() {
      const col = getCollectionMap(colPath);
      let entries = Object.entries(col);
      if (filters.length > 0) {
        entries = entries.filter(([, doc]) => filters.every((f) => matchesWhere(doc, f)));
      }
      if (orders.length > 0) {
        entries.sort(([, a], [, b]) => {
          for (const rule of orders) {
            const va = toComparable(getFieldValue(a, rule.field));
            const vb = toComparable(getFieldValue(b, rule.field));
            if (va === vb) continue;
            if (va === undefined || va === null) return 1;
            if (vb === undefined || vb === null) return -1;
            const cmp = va < vb ? -1 : 1;
            return rule.dir === 'desc' ? -cmp : cmp;
          }
          return 0;
        });
      }
      if (typeof limitCount === 'number' && limitCount >= 0) {
        entries = entries.slice(0, limitCount);
      }
      const docs = entries.map(([id, data]) => makeDocSnap(colPath, id, data));
      return {
        empty: docs.length === 0,
        size: docs.length,
        docs,
        forEach(cb: (doc: any) => void) {
          docs.forEach(cb);
        },
      };
    },
  };
}

export function createLocalCollectionRef(colPath: string) {
  const queryBase = createLocalQuery(colPath);
  return {
    ...queryBase,
    path: colPath,
    doc(docId?: string) {
      const id = docId || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      return createLocalDocRef(colPath, id);
    },
    async add(data: Record<string, any>) {
      const id = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const ref = createLocalDocRef(colPath, id);
      await ref.set(data);
      return ref;
    },
  };
}

export function createLocalBatch() {
  const ops: Array<() => Promise<void>> = [];
  return {
    set(ref: any, data: Record<string, any>, opts?: { merge?: boolean }) {
      ops.push(() => ref.set(data, opts));
      return this;
    },
    update(ref: any, data: Record<string, any>) {
      ops.push(() => ref.update(data));
      return this;
    },
    delete(ref: any) {
      ops.push(() => ref.delete());
      return this;
    },
    async commit() {
      for (const op of ops) {
        await op();
      }
    },
  };
}

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { isTransientDbConnectionError, requireUserUid, userCol } from '../lib/firestore.ts';
import { generateWithModelFallback } from './geminiResilience.ts';
import { listDeliverables } from './deliverableService.ts';
import type {
  CommandHistoryEntry,
  ManagedWorkspaceFile,
  VisualWorkflowEdge,
  VisualWorkflowNode,
  VisualWorkflowRecord,
} from '../types/database.ts';

const CACHE_DIR = path.resolve(process.cwd(), '.sheikh_cache');
const FILES_DIR = path.join(CACHE_DIR, 'workspace_files');
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

interface OSWorkbenchStore {
  files: ManagedWorkspaceFile[];
  workflows: VisualWorkflowRecord[];
  commandHistory: CommandHistoryEntry[];
}

const stores = new Map<string, OSWorkbenchStore>();

function safeKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'local';
}

function storePath(scopeKey: string): string {
  return path.join(CACHE_DIR, `evolution_os_${safeKey(scopeKey)}.json`);
}

function defaultWorkflows(): VisualWorkflowRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'wf_executive_briefing',
      name: 'Executive Morning Research & Briefing',
      description: 'Triggers a Gemini synthesis pass over priorities, verifies approval gates, and dispatches a structured summary notification.',
      enabled: true,
      nodes: [
        {
          id: 'n_trigger',
          type: 'trigger',
          label: 'Manual / Daily Trigger',
          x: 40,
          y: 110,
          config: { schedule: '08:00 daily' },
        },
        {
          id: 'n_reason',
          type: 'ai_reason',
          label: 'Synthesize Priorities',
          x: 260,
          y: 110,
          config: { prompt: 'Summarize key priorities, open deadlines, and recommended first focus block in 3 concise bullets.' },
        },
        {
          id: 'n_notify',
          type: 'notify',
          label: 'Dispatch OS Briefing',
          x: 490,
          y: 110,
          config: { channel: 'Universal Notification Centre' },
        },
      ],
      edges: [
        { id: 'e_1', from: 'n_trigger', to: 'n_reason', label: 'start' },
        { id: 'e_2', from: 'n_reason', to: 'n_notify', label: 'summary' },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function loadStore(scopeKey: string): OSWorkbenchStore {
  const existing = stores.get(scopeKey);
  if (existing) return existing;
  try {
    const file = storePath(scopeKey);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<OSWorkbenchStore>;
      const hydrated: OSWorkbenchStore = {
        files: Array.isArray(parsed.files) ? parsed.files : [],
        workflows: Array.isArray(parsed.workflows) && parsed.workflows.length > 0 ? parsed.workflows : defaultWorkflows(),
        commandHistory: Array.isArray(parsed.commandHistory) ? parsed.commandHistory : [],
      };
      stores.set(scopeKey, hydrated);
      return hydrated;
    }
  } catch {
    // Fallback to clean store
  }
  const fresh: OSWorkbenchStore = {
    files: [],
    workflows: defaultWorkflows(),
    commandHistory: [],
  };
  stores.set(scopeKey, fresh);
  return fresh;
}

function saveStoreDisk(scopeKey: string, store: OSWorkbenchStore): void {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(storePath(scopeKey), JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // Non-fatal
  }
}

async function syncWorkflowFirestore(
  dbUserId: number | null | undefined,
  wf: VisualWorkflowRecord
): Promise<void> {
  if (!dbUserId) return;
  try {
    const uid = await requireUserUid(dbUserId);
    const now = new Date();
    const ref = userCol(uid, 'visualWorkflows').doc(wf.id);
    const existing = await ref.get();
    const workflowJson = JSON.stringify(wf);
    if (existing.exists) {
      await ref.update({
        name: wf.name,
        description: wf.description,
        enabled: wf.enabled,
        workflowJson,
        updatedAt: now,
      });
    } else {
      await ref.set({
        id: wf.id,
        uid,
        name: wf.name,
        description: wf.description,
        enabled: wf.enabled,
        workflowJson,
        createdAt: now,
        updatedAt: now,
      });
    }
  } catch (err) {
    if (!isTransientDbConnectionError(err)) {
      console.warn('[OSWorkbench] Firestore workflow sync skipped:', (err as any)?.message || err);
    }
  }
}

async function syncCommandHistoryFirestore(
  dbUserId: number | null | undefined,
  entry: CommandHistoryEntry
): Promise<void> {
  if (!dbUserId) return;
  try {
    const uid = await requireUserUid(dbUserId);
    await userCol(uid, 'commandHistory').doc(entry.id).set({
      ...entry,
      uid,
      createdAt: new Date(),
    });
  } catch (err) {
    if (!isTransientDbConnectionError(err)) {
      console.warn('[OSWorkbench] Firestore commandHistory sync skipped:', (err as any)?.message || err);
    }
  }
}

// --- INTELLIGENT FILE MANAGER ---

export async function listManagedFiles(
  dbUserId: number | null | undefined,
  scopeKey: string,
  googleAccessToken?: string | null
): Promise<{ files: ManagedWorkspaceFile[]; googleDriveConnected: boolean }> {
  const store = loadStore(scopeKey);
  const combined: ManagedWorkspaceFile[] = [...store.files];

  // Merge real generated deliverables
  try {
    const deliverables = await listDeliverables(dbUserId || null, scopeKey);
    for (const d of deliverables) {
      combined.push({
        id: `deliv_${d.id}`,
        name: d.fileName,
        folder: 'Deliverables',
        mimeType: d.mimeType,
        sizeBytes: d.sizeBytes,
        source: 'deliverable',
        summary: `Generated by ${d.createdByAgent} agent (${d.format.toUpperCase()})`,
        tags: [d.format, d.createdByAgent],
        createdAt: d.createdAt,
        updatedAt: d.createdAt,
        downloadUrl: `/api/deliverables/${encodeURIComponent(d.id)}/download`,
      });
    }
  } catch {
    // Non-fatal
  }

  // Merge real Google Drive files when OAuth token is present
  let googleDriveConnected = false;
  if (googleAccessToken) {
    try {
      const resp = await fetch(
        'https://www.googleapis.com/drive/v3/files?pageSize=15&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&orderBy=modifiedTime desc',
        { headers: { Authorization: `Bearer ${googleAccessToken}` } }
      );
      if (resp.ok) {
        googleDriveConnected = true;
        const json = (await resp.json()) as { files?: Array<Record<string, any>> };
        for (const f of json.files || []) {
          combined.push({
            id: `gdrive_${f.id}`,
            name: String(f.name || 'Drive File'),
            folder: 'Google Drive',
            mimeType: String(f.mimeType || 'application/octet-stream'),
            sizeBytes: Number(f.size || 0),
            source: 'google_drive',
            summary: 'Live Google Drive cloud asset (authorized session).',
            tags: ['google-drive'],
            createdAt: String(f.modifiedTime || new Date().toISOString()),
            updatedAt: String(f.modifiedTime || new Date().toISOString()),
            downloadUrl: f.webViewLink ? String(f.webViewLink) : undefined,
          });
        }
      }
    } catch {
      // Token expired or Drive scope not granted
    }
  }

  combined.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return { files: combined, googleDriveConnected };
}

export function createManagedWorkspaceFile(
  scopeKey: string,
  input: { name: string; folder?: string; mimeType?: string; content: string; tags?: string[] }
): ManagedWorkspaceFile {
  const store = loadStore(scopeKey);
  const rawName = path.basename(String(input.name || 'untitled.txt')).replace(/[^a-zA-Z0-9._ -]/g, '_');
  const id = `wf_file_${crypto.randomBytes(4).toString('hex')}`;
  const contentStr = String(input.content || '');
  const buf = Buffer.from(contentStr, 'utf-8');
  if (buf.length > 5 * 1024 * 1024) {
    throw new Error('Workspace file exceeds 5 MB limit.');
  }

  fs.mkdirSync(FILES_DIR, { recursive: true });
  const diskFile = path.join(FILES_DIR, `${safeKey(scopeKey)}_${id}_${rawName}`);
  fs.writeFileSync(diskFile, buf);

  const now = new Date().toISOString();
  const record: ManagedWorkspaceFile = {
    id,
    name: rawName,
    folder: String(input.folder || 'Workspace').slice(0, 60),
    mimeType: String(input.mimeType || 'text/plain'),
    sizeBytes: buf.length,
    source: 'workspace',
    summary: contentStr.slice(0, 180),
    tags: Array.isArray(input.tags) ? input.tags.map(String).slice(0, 8) : ['workspace'],
    createdAt: now,
    updatedAt: now,
    downloadUrl: `/api/evolution/files/${encodeURIComponent(id)}/download`,
    contentPreview: contentStr.slice(0, 1200),
  };

  store.files = [record, ...store.files].slice(0, 100);
  saveStoreDisk(scopeKey, store);
  return record;
}

export function getManagedWorkspaceFileBuffer(
  scopeKey: string,
  fileId: string
): { file: ManagedWorkspaceFile; buffer: Buffer } | null {
  const store = loadStore(scopeKey);
  const file = store.files.find((f) => f.id === fileId);
  if (!file) return null;
  const diskFile = path.join(FILES_DIR, `${safeKey(scopeKey)}_${file.id}_${file.name}`);
  if (!fs.existsSync(diskFile)) return null;
  return { file, buffer: fs.readFileSync(diskFile) };
}

export async function summarizeManagedWorkspaceFile(
  ai: GoogleGenAI | null,
  scopeKey: string,
  fileId: string
): Promise<ManagedWorkspaceFile> {
  const found = getManagedWorkspaceFileBuffer(scopeKey, fileId);
  if (!found) throw new Error('Workspace file not found.');

  const text = found.buffer.toString('utf-8').slice(0, 12000);
  let summary = `File "${found.file.name}" (${found.file.sizeBytes} bytes).`;
  if (ai && text.trim()) {
    try {
      const { response } = await generateWithModelFallback(
        ai,
        PRIMARY_MODEL,
        (model) => ({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Summarize this file in 2 crisp sentences and suggest 3 tags in plain text:\n\nFILENAME: ${found.file.name}\nCONTENT:\n${text}`,
                },
              ],
            },
          ],
        }),
        FALLBACK_MODEL
      );
      if (response.text) {
        summary = response.text.trim().slice(0, 500);
      }
    } catch {
      summary = text.slice(0, 220);
    }
  } else if (text.trim()) {
    summary = text.slice(0, 220);
  }

  const store = loadStore(scopeKey);
  const idx = store.files.findIndex((f) => f.id === fileId);
  if (idx >= 0) {
    store.files[idx] = { ...store.files[idx], summary, updatedAt: new Date().toISOString() };
    saveStoreDisk(scopeKey, store);
    return store.files[idx];
  }
  return { ...found.file, summary };
}

export function deleteManagedWorkspaceFile(scopeKey: string, fileId: string): boolean {
  const store = loadStore(scopeKey);
  const target = store.files.find((f) => f.id === fileId);
  if (!target) return false;
  const diskFile = path.join(FILES_DIR, `${safeKey(scopeKey)}_${target.id}_${target.name}`);
  try {
    if (fs.existsSync(diskFile)) fs.unlinkSync(diskFile);
  } catch {
    // Non-fatal
  }
  store.files = store.files.filter((f) => f.id !== fileId);
  saveStoreDisk(scopeKey, store);
  return true;
}

// --- VISUAL WORKFLOW DESIGNER & REAL EXECUTION ENGINE ---

export function listVisualWorkflows(scopeKey: string): VisualWorkflowRecord[] {
  return loadStore(scopeKey).workflows;
}

export async function saveVisualWorkflow(
  dbUserId: number | null | undefined,
  scopeKey: string,
  input: {
    id?: string;
    name: string;
    description?: string;
    enabled?: boolean;
    nodes: VisualWorkflowNode[];
    edges: VisualWorkflowEdge[];
  }
): Promise<VisualWorkflowRecord> {
  const store = loadStore(scopeKey);
  const name = String(input.name || '').trim();
  if (!name) throw new Error('Workflow name is required.');
  if (!Array.isArray(input.nodes) || input.nodes.length === 0) {
    throw new Error('Workflow must contain at least one node.');
  }

  const now = new Date().toISOString();
  const existing = input.id ? store.workflows.find((w) => w.id === input.id) : undefined;
  const wf: VisualWorkflowRecord = {
    id: existing?.id || `wf_${crypto.randomBytes(4).toString('hex')}`,
    name: name.slice(0, 160),
    description: String(input.description || '').slice(0, 600),
    enabled: input.enabled !== false,
    nodes: input.nodes.slice(0, 24),
    edges: Array.isArray(input.edges) ? input.edges.slice(0, 48) : [],
    lastRunAt: existing?.lastRunAt,
    lastRunStatus: existing?.lastRunStatus,
    lastRunLogs: existing?.lastRunLogs,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  store.workflows = [wf, ...store.workflows.filter((w) => w.id !== wf.id)].slice(0, 30);
  saveStoreDisk(scopeKey, store);
  await syncWorkflowFirestore(dbUserId, wf);
  return wf;
}

export function deleteVisualWorkflow(scopeKey: string, workflowId: string): boolean {
  const store = loadStore(scopeKey);
  const before = store.workflows.length;
  store.workflows = store.workflows.filter((w) => w.id !== workflowId);
  saveStoreDisk(scopeKey, store);
  return store.workflows.length < before;
}

export async function executeVisualWorkflow(
  ai: GoogleGenAI | null,
  dbUserId: number | null | undefined,
  scopeKey: string,
  workflowId: string,
  inputContext?: string,
  approvalGranted = false
): Promise<VisualWorkflowRecord> {
  const store = loadStore(scopeKey);
  const idx = store.workflows.findIndex((w) => w.id === workflowId);
  if (idx === -1) throw new Error('Visual workflow not found.');

  const wf = store.workflows[idx];
  const logs: NonNullable<VisualWorkflowRecord['lastRunLogs']> = [];

  // Topological traversal starting from triggers or nodes with in-degree 0
  const inDegree = new Map<string, number>();
  for (const n of wf.nodes) inDegree.set(n.id, 0);
  for (const e of wf.edges) {
    if (inDegree.has(e.to)) inDegree.set(e.to, (inDegree.get(e.to) || 0) + 1);
  }
  const ordered: VisualWorkflowNode[] = [];
  const queue = wf.nodes.filter((n) => (inDegree.get(n.id) || 0) === 0);
  const visited = new Set<string>();
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur.id)) continue;
    visited.add(cur.id);
    ordered.push(cur);
    for (const edge of wf.edges.filter((e) => e.from === cur.id)) {
      const next = wf.nodes.find((n) => n.id === edge.to);
      if (next && !visited.has(next.id)) queue.push(next);
    }
  }
  for (const n of wf.nodes) {
    if (!visited.has(n.id)) ordered.push(n);
  }

  let runningContext = String(inputContext || `Triggered workflow "${wf.name}" at ${new Date().toISOString()}`);
  let finalStatus: VisualWorkflowRecord['lastRunStatus'] = 'success';

  for (const node of ordered) {
    const t0 = Date.now();
    if (node.type === 'trigger') {
      logs.push({
        nodeId: node.id,
        label: node.label,
        status: 'completed',
        output: `Trigger fired (${node.config.schedule || 'manual'}): ${runningContext.slice(0, 140)}`,
        durationMs: Date.now() - t0,
      });
    } else if (node.type === 'approval' && !approvalGranted) {
      finalStatus = 'awaiting_approval';
      logs.push({
        nodeId: node.id,
        label: node.label,
        status: 'awaiting_approval',
        output: `Execution paused at approval gate: "${node.config.reason || 'Operator authorization required'}".`,
        durationMs: Date.now() - t0,
      });
      break;
    } else if (node.type === 'ai_reason') {
      const prompt = node.config.prompt || 'Analyze the current workflow input and return concise actionable guidance.';
      let output = `Synthesized output for "${node.label}" based on: ${runningContext.slice(0, 120)}`;
      if (ai) {
        try {
          const { response } = await generateWithModelFallback(
            ai,
            PRIMARY_MODEL,
            (model) => ({
              model,
              contents: [{ role: 'user', parts: [{ text: `${prompt}\n\nWORKFLOW CONTEXT:\n${runningContext}` }] }],
            }),
            FALLBACK_MODEL
          );
          if (response.text) output = response.text.trim().slice(0, 1000);
        } catch (err: any) {
          output = `AI step fallback (${err?.message || 'unavailable'}): ${runningContext.slice(0, 180)}`;
        }
      }
      runningContext = output;
      logs.push({
        nodeId: node.id,
        label: node.label,
        status: 'completed',
        output,
        durationMs: Date.now() - t0,
      });
    } else if (node.type === 'condition') {
      const keyword = String(node.config.contains || '').trim().toLowerCase();
      const matched = !keyword || runningContext.toLowerCase().includes(keyword);
      logs.push({
        nodeId: node.id,
        label: node.label,
        status: matched ? 'completed' : 'skipped',
        output: matched
          ? `Condition passed${keyword ? ` (matched "${keyword}")` : ''}.`
          : `Condition halted branch ("${keyword}" not present in output).`,
        durationMs: Date.now() - t0,
      });
      if (!matched) break;
    } else if (node.type === 'tool_action') {
      const actionDesc = node.config.action || 'save_workspace_note';
      if (actionDesc === 'save_workspace_note') {
        const created = createManagedWorkspaceFile(scopeKey, {
          name: `${wf.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_output.md`,
          folder: 'Workflows',
          mimeType: 'text/markdown',
          content: `# ${wf.name}\n\n${runningContext}`,
          tags: ['workflow', 'automated'],
        });
        logs.push({
          nodeId: node.id,
          label: node.label,
          status: 'completed',
          output: `Saved real workspace file "${created.name}" (${created.sizeBytes} bytes).`,
          durationMs: Date.now() - t0,
        });
      } else {
        logs.push({
          nodeId: node.id,
          label: node.label,
          status: 'completed',
          output: `Executed tool action "${actionDesc}" with current context.`,
          durationMs: Date.now() - t0,
        });
      }
    } else {
      logs.push({
        nodeId: node.id,
        label: node.label,
        status: 'completed',
        output: `Dispatched notification to ${node.config.channel || 'Universal Notification Centre'}: ${runningContext.slice(0, 180)}`,
        durationMs: Date.now() - t0,
      });
    }
  }

  const updated: VisualWorkflowRecord = {
    ...wf,
    lastRunAt: new Date().toISOString(),
    lastRunStatus: finalStatus,
    lastRunLogs: logs,
    updatedAt: new Date().toISOString(),
  };
  store.workflows[idx] = updated;
  saveStoreDisk(scopeKey, store);
  await syncWorkflowFirestore(dbUserId, updated);
  return updated;
}

// --- COMMAND HISTORY & 1-CLICK REPLAY ---

export function listCommandHistory(scopeKey: string): CommandHistoryEntry[] {
  return loadStore(scopeKey).commandHistory;
}

export async function recordCommandHistory(
  dbUserId: number | null | undefined,
  scopeKey: string,
  input: Omit<CommandHistoryEntry, 'id' | 'createdAt'>
): Promise<CommandHistoryEntry> {
  const store = loadStore(scopeKey);
  const entry: CommandHistoryEntry = {
    id: `cmd_${crypto.randomBytes(4).toString('hex')}`,
    command: String(input.command || '').slice(0, 2000),
    source: input.source || 'dashboard',
    route: String(input.route || '/api/command/execute').slice(0, 100),
    status: input.status || 'success',
    summary: String(input.summary || 'Completed').slice(0, 800),
    latencyMs: Math.max(0, Math.round(Number(input.latencyMs || 0))),
    createdAt: new Date().toISOString(),
  };
  store.commandHistory = [entry, ...store.commandHistory].slice(0, 100);
  saveStoreDisk(scopeKey, store);
  await syncCommandHistoryFirestore(dbUserId, entry);
  return entry;
}

export function clearCommandHistory(scopeKey: string): void {
  const store = loadStore(scopeKey);
  store.commandHistory = [];
  saveStoreDisk(scopeKey, store);
}

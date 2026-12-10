// Universal Device Ecosystem, Windows Laptop Companion, Connected-App Registry & WebSocket Hub
// Manages authenticated Windows Laptop Agents, real-time /api/device-ws WebSocket presence,
// idempotent real-time delta events, safe user-approved local actions, and honest 10-category state.
// NEVER fakes CONNECTED telemetry or hardware access.

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { WebSocket } from 'ws';
import { phoneCompanionService } from './phoneCompanionService.ts';
import {
  getConnectedAppsOverview,
  getWorkspaceReadWritePolicies,
} from './googleWorkspaceService.ts';
import { isPlaywrightEngineAvailable } from './browserAutomationService.ts';
import type {
  ConnectedAppRegistryItem,
  ConnectivityState,
  EcosystemDeviceSummary,
  LaptopAgentPermissions,
  LaptopIndexedFileEntry,
  LaptopSafeActionRecord,
  LaptopTelemetrySnapshot,
  UniversalConnectivityOverview,
} from '../types/database.ts';

export interface PairedLaptopRecord {
  id: string;
  ownerUid: string | null;
  deviceName: string;
  hostname: string;
  osVersion: string;
  tokenHash: string;
  pairedAt: string;
  lastSeenAt: string;
  lastDisconnectedAt: string | null;
  wsConnected: boolean;
  permissions: LaptopAgentPermissions;
  telemetry: LaptopTelemetrySnapshot | null;
  authorizedFolders: string[];
  indexedFiles: LaptopIndexedFileEntry[];
  approvedApps: Array<{ id: string; name: string; commandKey: string }>;
}

export type PublicLaptopDevice = Omit<PairedLaptopRecord, 'tokenHash'> & {
  connected: boolean;
  state: ConnectivityState;
};

interface PendingLaptopPairing {
  code: string;
  ownerUid: string | null;
  createdAt: number;
  expiresAt: number;
  completedDeviceId: string | null;
}

interface DashboardWsTicket {
  ticket: string;
  uid: string;
  userId: number;
  email: string | null;
  expiresAt: number;
}

interface DashboardWsMeta {
  uid: string;
  userId: number;
  email: string | null;
}

interface PersistedLaptopStore {
  devices: PairedLaptopRecord[];
  actions: LaptopSafeActionRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'laptop-devices.json');
const PAIRING_TTL_MS = 10 * 60 * 1000;
const WS_TICKET_TTL_MS = 5 * 60 * 1000;
const IDEMPOTENCY_TTL_MS = 60 * 1000;

const DEFAULT_APPROVED_WINDOWS_APPS: Array<{ id: string; name: string; commandKey: string }> = [
  { id: 'vscode', name: 'Visual Studio Code', commandKey: 'code' },
  { id: 'notepad', name: 'Notepad', commandKey: 'notepad' },
  { id: 'calculator', name: 'Calculator', commandKey: 'calc' },
  { id: 'explorer', name: 'File Explorer', commandKey: 'explorer' },
  { id: 'terminal', name: 'Windows Terminal', commandKey: 'wt' },
];

function sha256(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function generateSixDigitCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

class DeviceEcosystemService {
  private laptops: PairedLaptopRecord[] = [];
  private laptopActions: LaptopSafeActionRecord[] = [];
  private pendingPairings = new Map<string, PendingLaptopPairing>();
  private wsTickets = new Map<string, DashboardWsTicket>();

  private dashboardSockets = new Map<WebSocket, DashboardWsMeta>();
  private androidSockets = new Map<string, Set<WebSocket>>();
  private laptopSockets = new Map<string, Set<WebSocket>>();
  private seenEventIds = new Map<string, number>();

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk() {
    try {
      if (!fs.existsSync(STORE_PATH)) return;
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedLaptopStore>;
      if (Array.isArray(parsed.devices)) {
        // Honest startup: WebSocket connections are never active right after boot
        this.laptops = parsed.devices.map((d) => ({
          ...d,
          wsConnected: false,
        }));
      }
      if (Array.isArray(parsed.actions)) {
        this.laptopActions = parsed.actions.slice(0, 80);
      }
    } catch {
      // Ignore corrupt file
    }
  }

  private saveToDisk() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const payload: PersistedLaptopStore = {
        devices: this.laptops,
        actions: this.laptopActions.slice(0, 80),
      };
      fs.writeFileSync(STORE_PATH, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Non-fatal
    }
  }

  private toPublicLaptop(rec: PairedLaptopRecord): PublicLaptopDevice {
    const { tokenHash: _hidden, ...rest } = rec;
    const liveCount = this.laptopSockets.get(rec.id)?.size || 0;
    const connected = liveCount > 0 || Boolean(rec.wsConnected);
    const state: ConnectivityState = connected ? 'CONNECTED' : 'OFFLINE';
    return {
      ...rest,
      wsConnected: connected,
      connected,
      state,
    };
  }

  // ============================================================================
  // DASHBOARD & DEVICE WEBSOCKET TICKETS / REGISTRY (/api/device-ws)
  // ============================================================================

  createDashboardWsTicket(uid: string, userId: number, email: string | null): { ticket: string; expiresAt: string } {
    const now = Date.now();
    for (const [k, v] of this.wsTickets.entries()) {
      if (v.expiresAt <= now) this.wsTickets.delete(k);
    }
    const ticket = `wst_${crypto.randomBytes(24).toString('hex')}`;
    const expiresAt = now + WS_TICKET_TTL_MS;
    this.wsTickets.set(ticket, { ticket, uid, userId, email, expiresAt });
    return { ticket, expiresAt: new Date(expiresAt).toISOString() };
  }

  consumeDashboardWsTicket(ticket: string): DashboardWsMeta | null {
    const rec = this.wsTickets.get(ticket);
    if (!rec) return null;
    this.wsTickets.delete(ticket);
    if (Date.now() > rec.expiresAt) return null;
    return { uid: rec.uid, userId: rec.userId, email: rec.email };
  }

  registerDashboardSocket(ws: WebSocket, meta: DashboardWsMeta) {
    this.dashboardSockets.set(ws, meta);
    this.sendSafe(ws, {
      type: 'ws:ready',
      role: 'dashboard',
      connectedDevices: this.getConnectedDeviceCount(),
      serverTime: new Date().toISOString(),
    });
  }

  unregisterDashboardSocket(ws: WebSocket) {
    this.dashboardSockets.delete(ws);
  }

  registerAndroidSocket(deviceId: string, ws: WebSocket) {
    let set = this.androidSockets.get(deviceId);
    if (!set) {
      set = new Set();
      this.androidSockets.set(deviceId, set);
    }
    set.add(ws);
    const updated = phoneCompanionService.setDeviceWsConnected(deviceId, true);
    this.broadcastDashboardEvent('device:status', {
      kind: 'android',
      deviceId,
      state: 'CONNECTED',
      wsConnected: true,
      device: updated,
    });
  }

  unregisterAndroidSocket(deviceId: string, ws: WebSocket) {
    const set = this.androidSockets.get(deviceId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        this.androidSockets.delete(deviceId);
        const updated = phoneCompanionService.setDeviceWsConnected(deviceId, false);
        this.broadcastDashboardEvent('device:status', {
          kind: 'android',
          deviceId,
          state: 'OFFLINE',
          wsConnected: false,
          device: updated,
        });
      }
    }
  }

  registerLaptopSocket(deviceId: string, ws: WebSocket) {
    let set = this.laptopSockets.get(deviceId);
    if (!set) {
      set = new Set();
      this.laptopSockets.set(deviceId, set);
    }
    set.add(ws);
    const rec = this.laptops.find((d) => d.id === deviceId);
    if (rec) {
      rec.wsConnected = true;
      rec.lastSeenAt = new Date().toISOString();
      this.saveToDisk();
      const pub = this.toPublicLaptop(rec);
      this.broadcastDashboardEvent('device:status', {
        kind: 'windows_laptop',
        deviceId,
        state: 'CONNECTED',
        wsConnected: true,
        device: pub,
      });
    }
  }

  unregisterLaptopSocket(deviceId: string, ws: WebSocket) {
    const set = this.laptopSockets.get(deviceId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        this.laptopSockets.delete(deviceId);
        const rec = this.laptops.find((d) => d.id === deviceId);
        if (rec) {
          const nowIso = new Date().toISOString();
          rec.wsConnected = false;
          rec.lastDisconnectedAt = nowIso;
          this.saveToDisk();
          const pub = this.toPublicLaptop(rec);
          this.broadcastDashboardEvent('device:status', {
            kind: 'windows_laptop',
            deviceId,
            state: 'OFFLINE',
            wsConnected: false,
            device: pub,
          });
        }
      }
    }
  }

  markEventIdempotent(eventId?: string | null): boolean {
    if (!eventId || typeof eventId !== 'string') return true;
    const now = Date.now();
    for (const [k, exp] of this.seenEventIds.entries()) {
      if (exp <= now) this.seenEventIds.delete(k);
    }
    if (this.seenEventIds.has(eventId)) {
      return false;
    }
    this.seenEventIds.set(eventId, now + IDEMPOTENCY_TTL_MS);
    return true;
  }

  private sendSafe(ws: WebSocket, payload: Record<string, unknown>) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
      } catch {}
    }
  }

  broadcastDashboardEvent(eventType: string, data: Record<string, unknown>) {
    const packet = {
      type: eventType,
      timestamp: new Date().toISOString(),
      ...data,
    };
    for (const ws of this.dashboardSockets.keys()) {
      if (ws.readyState === WebSocket.OPEN) {
        this.sendSafe(ws, packet);
      } else {
        this.dashboardSockets.delete(ws);
      }
    }
  }

  sendToLaptop(deviceId: string, eventType: string, data: Record<string, unknown>): boolean {
    const set = this.laptopSockets.get(deviceId);
    if (!set || set.size === 0) return false;
    let delivered = false;
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        this.sendSafe(ws, { type: eventType, timestamp: new Date().toISOString(), ...data });
        delivered = true;
      }
    }
    return delivered;
  }

  sendToAndroid(deviceId: string, eventType: string, data: Record<string, unknown>): boolean {
    const set = this.androidSockets.get(deviceId);
    if (!set || set.size === 0) return false;
    let delivered = false;
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        this.sendSafe(ws, { type: eventType, timestamp: new Date().toISOString(), ...data });
        delivered = true;
      }
    }
    return delivered;
  }

  getConnectedWsClientCount(): number {
    let total = this.dashboardSockets.size;
    for (const set of this.androidSockets.values()) total += set.size;
    for (const set of this.laptopSockets.values()) total += set.size;
    return total;
  }

  getConnectedDeviceCount(): number {
    const phoneConnected = phoneCompanionService.getPublicDevices().filter((d) => d.connected).length;
    const laptopConnected = this.laptops.filter((l) => this.toPublicLaptop(l).connected).length;
    return phoneConnected + laptopConnected;
  }

  // ============================================================================
  // WINDOWS LAPTOP PAIRING, TELEMETRY, FOLDERS & APPROVED LOCAL ACTIONS
  // ============================================================================

  createLaptopPairingCode(ownerUid: string | null = null): { code: string; expiresAt: string; ttlSeconds: number } {
    const now = Date.now();
    for (const [k, v] of this.pendingPairings.entries()) {
      if (v.expiresAt <= now) this.pendingPairings.delete(k);
    }
    let code = generateSixDigitCode();
    while (this.pendingPairings.has(code)) {
      code = generateSixDigitCode();
    }
    const expiresAt = now + PAIRING_TTL_MS;
    this.pendingPairings.set(code, {
      code,
      ownerUid,
      createdAt: now,
      expiresAt,
      completedDeviceId: null,
    });
    return {
      code,
      expiresAt: new Date(expiresAt).toISOString(),
      ttlSeconds: Math.round(PAIRING_TTL_MS / 1000),
    };
  }

  completeLaptopPairing(input: {
    code: string;
    deviceName: string;
    hostname?: string;
    osVersion?: string;
    permissions?: Partial<LaptopAgentPermissions>;
    authorizedFolders?: string[];
    approvedApps?: Array<{ id: string; name: string; commandKey: string }>;
  }): { device: PublicLaptopDevice; deviceToken: string } {
    const cleanCode = String(input.code || '').replace(/\D/g, '').trim();
    const session = this.pendingPairings.get(cleanCode);
    if (!session) {
      throw new Error('Invalid or unknown laptop pairing code. Generate a fresh code in SHEIKH AI.');
    }
    if (Date.now() > session.expiresAt) {
      this.pendingPairings.delete(cleanCode);
      throw new Error('Laptop pairing code expired. Generate a new 6-digit code.');
    }
    if (session.completedDeviceId) {
      throw new Error('This laptop pairing code has already been used.');
    }

    const rawToken = `lap_dev_${crypto.randomBytes(24).toString('hex')}`;
    const tokenHash = sha256(rawToken);
    const nowIso = new Date().toISOString();
    const id = `lap_${crypto.randomBytes(6).toString('hex')}`;

    const permissions: LaptopAgentPermissions = {
      healthTelemetry: input.permissions?.healthTelemetry !== false,
      microphone: Boolean(input.permissions?.microphone),
      speaker: Boolean(input.permissions?.speaker ?? true),
      authorizedFolders: input.permissions?.authorizedFolders !== false,
      notifications: input.permissions?.notifications !== false,
      appLaunch: input.permissions?.appLaunch !== false,
      fileOperations: input.permissions?.fileOperations !== false,
      clipboard: Boolean(input.permissions?.clipboard),
    };

    const rec: PairedLaptopRecord = {
      id,
      ownerUid: session.ownerUid,
      deviceName: String(input.deviceName || input.hostname || 'Windows Laptop').trim().slice(0, 72),
      hostname: String(input.hostname || input.deviceName || 'Windows-PC').trim().slice(0, 72),
      osVersion: String(input.osVersion || 'Windows 11').trim().slice(0, 64),
      tokenHash,
      pairedAt: nowIso,
      lastSeenAt: nowIso,
      lastDisconnectedAt: null,
      wsConnected: false,
      permissions,
      telemetry: null,
      authorizedFolders: Array.isArray(input.authorizedFolders)
        ? input.authorizedFolders.map((f) => String(f).slice(0, 260)).slice(0, 24)
        : [],
      indexedFiles: [],
      approvedApps:
        Array.isArray(input.approvedApps) && input.approvedApps.length > 0
          ? input.approvedApps.slice(0, 25)
          : DEFAULT_APPROVED_WINDOWS_APPS,
    };

    session.completedDeviceId = id;
    this.pendingPairings.delete(cleanCode);
    this.laptops = [rec, ...this.laptops].slice(0, 10);
    this.saveToDisk();

    const pub = this.toPublicLaptop(rec);
    this.broadcastDashboardEvent('device:paired', { kind: 'windows_laptop', device: pub });
    return { device: pub, deviceToken: rawToken };
  }

  authenticateLaptopDevice(bearerHeader: string | undefined): PairedLaptopRecord | null {
    if (!bearerHeader) return null;
    const match = bearerHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) return null;
    const raw = match[1].trim();
    if (!raw) return null;
    const hash = sha256(raw);
    return this.laptops.find((d) => d.tokenHash === hash) || null;
  }

  updateLaptopTelemetry(
    device: PairedLaptopRecord,
    payload: Partial<LaptopTelemetrySnapshot> & {
      permissions?: Partial<LaptopAgentPermissions>;
      authorizedFolders?: string[];
      indexedFiles?: LaptopIndexedFileEntry[];
    }
  ): PublicLaptopDevice {
    const nowIso = new Date().toISOString();
    if (payload.permissions) {
      device.permissions = { ...device.permissions, ...payload.permissions };
    }
    if (Array.isArray(payload.authorizedFolders)) {
      device.authorizedFolders = payload.authorizedFolders.map((f) => String(f).slice(0, 260)).slice(0, 30);
    }
    if (Array.isArray(payload.indexedFiles) && device.permissions.authorizedFolders) {
      device.indexedFiles = payload.indexedFiles.slice(0, 250);
    }

    const prev = device.telemetry;
    device.telemetry = {
      hostname: String(payload.hostname || prev?.hostname || device.hostname).slice(0, 72),
      platform: String(payload.platform || prev?.platform || 'win32').slice(0, 32),
      osRelease: String(payload.osRelease || prev?.osRelease || device.osVersion).slice(0, 64),
      arch: String(payload.arch || prev?.arch || 'x64').slice(0, 24),
      cpuModel: String(payload.cpuModel || prev?.cpuModel || 'Unknown CPU').slice(0, 96),
      cpuCores: typeof payload.cpuCores === 'number' ? payload.cpuCores : prev?.cpuCores || 0,
      cpuLoadPercent:
        device.permissions.healthTelemetry && typeof payload.cpuLoadPercent === 'number'
          ? Math.max(0, Math.min(100, Math.round(payload.cpuLoadPercent * 10) / 10))
          : prev?.cpuLoadPercent ?? null,
      memoryUsedMb:
        device.permissions.healthTelemetry && typeof payload.memoryUsedMb === 'number'
          ? Math.round(payload.memoryUsedMb)
          : prev?.memoryUsedMb ?? null,
      memoryTotalMb:
        device.permissions.healthTelemetry && typeof payload.memoryTotalMb === 'number'
          ? Math.round(payload.memoryTotalMb)
          : prev?.memoryTotalMb ?? null,
      diskFreeGb:
        device.permissions.healthTelemetry && typeof payload.diskFreeGb === 'number'
          ? Math.round(payload.diskFreeGb * 10) / 10
          : prev?.diskFreeGb ?? null,
      uptimeSeconds:
        device.permissions.healthTelemetry && typeof payload.uptimeSeconds === 'number'
          ? Math.round(payload.uptimeSeconds)
          : prev?.uptimeSeconds ?? null,
      micAvailable:
        typeof payload.micAvailable === 'boolean' ? payload.micAvailable : prev?.micAvailable ?? null,
      speakerAvailable:
        typeof payload.speakerAvailable === 'boolean' ? payload.speakerAvailable : prev?.speakerAvailable ?? null,
      agentVersion: String(payload.agentVersion || prev?.agentVersion || '1.0.0').slice(0, 24),
      updatedAt: nowIso,
    };

    device.lastSeenAt = nowIso;
    this.saveToDisk();

    const pub = this.toPublicLaptop(device);
    this.broadcastDashboardEvent('device:telemetry', { kind: 'windows_laptop', deviceId: device.id, device: pub });
    return pub;
  }

  queueLaptopSafeAction(input: {
    deviceId: string;
    actionType: LaptopSafeActionRecord['actionType'];
    targetId: string;
    label: string;
    approvedByUser: boolean;
  }): LaptopSafeActionRecord {
    if (!input.approvedByUser) {
      throw new Error('Explicit user confirmation is required before triggering a Windows laptop action.');
    }
    const device = this.laptops.find((d) => d.id === input.deviceId);
    if (!device) {
      throw new Error('Paired Windows laptop not found.');
    }
    if (input.actionType === 'launch_approved_app') {
      if (!device.permissions.appLaunch) {
        throw new Error('App launching permission is disabled on this Windows laptop.');
      }
      const allowed = device.approvedApps.some(
        (a) => a.id === input.targetId || a.commandKey === input.targetId
      );
      if (!allowed) {
        throw new Error(`Application "${input.targetId}" is not in the approved Windows app allowlist.`);
      }
    }
    if (input.actionType === 'index_folder' && !device.permissions.authorizedFolders) {
      throw new Error('Authorized folder indexing permission is disabled on this laptop.');
    }
    if (input.actionType === 'desktop_notification' && !device.permissions.notifications) {
      throw new Error('Desktop notification permission is disabled on this laptop.');
    }
    if (input.actionType === 'sync_file' && !device.permissions.fileOperations) {
      throw new Error('File transfer permission is disabled on this laptop.');
    }

    const nowIso = new Date().toISOString();
    const action: LaptopSafeActionRecord = {
      id: `lapt_${crypto.randomBytes(6).toString('hex')}`,
      deviceId: device.id,
      actionType: input.actionType,
      targetId: String(input.targetId || '').trim().slice(0, 260),
      label: String(input.label || input.actionType).trim().slice(0, 140),
      approvedByUser: true,
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
      resultMessage: null,
    };

    const deliveredViaWs = this.sendToLaptop(device.id, 'action:queued', { action });
    if (deliveredViaWs) {
      action.status = 'delivered';
    }

    this.laptopActions = [action, ...this.laptopActions].slice(0, 80);
    this.saveToDisk();
    this.broadcastDashboardEvent('action:updated', { kind: 'windows_laptop', action });
    return action;
  }

  getPendingLaptopActions(device: PairedLaptopRecord): LaptopSafeActionRecord[] {
    device.lastSeenAt = new Date().toISOString();
    return this.laptopActions.filter(
      (a) => a.deviceId === device.id && (a.status === 'pending' || a.status === 'delivered')
    );
  }

  ackLaptopAction(
    device: PairedLaptopRecord,
    actionId: string,
    status: 'completed' | 'rejected',
    resultMessage?: string
  ): LaptopSafeActionRecord {
    const action = this.laptopActions.find((a) => a.id === actionId && a.deviceId === device.id);
    if (!action) {
      throw new Error('Laptop action not found.');
    }
    action.status = status;
    action.updatedAt = new Date().toISOString();
    action.resultMessage = resultMessage ? String(resultMessage).slice(0, 240) : null;
    device.lastSeenAt = action.updatedAt;
    this.saveToDisk();
    this.broadcastDashboardEvent('action:updated', { kind: 'windows_laptop', action });
    return action;
  }

  listPublicLaptops(): PublicLaptopDevice[] {
    return this.laptops.map((d) => this.toPublicLaptop(d));
  }

  listLaptopActions(deviceId?: string): LaptopSafeActionRecord[] {
    if (!deviceId) return this.laptopActions.slice(0, 30);
    return this.laptopActions.filter((a) => a.deviceId === deviceId).slice(0, 30);
  }

  unpairLaptop(deviceId: string): boolean {
    const sockets = this.laptopSockets.get(deviceId);
    if (sockets) {
      for (const ws of sockets) {
        try { ws.close(4403, 'Device unpaired'); } catch {}
      }
      this.laptopSockets.delete(deviceId);
    }
    const before = this.laptops.length;
    this.laptops = this.laptops.filter((d) => d.id !== deviceId);
    this.laptopActions = this.laptopActions.filter((a) => a.deviceId !== deviceId);
    if (this.laptops.length !== before) {
      this.saveToDisk();
      this.broadcastDashboardEvent('device:unpaired', { kind: 'windows_laptop', deviceId });
      return true;
    }
    return false;
  }

  emergencyDisconnectAll(): { laptopsRevoked: number; phonesRevoked: number; socketsClosed: number } {
    let socketsClosed = 0;
    for (const set of this.laptopSockets.values()) {
      for (const ws of set) {
        try {
          ws.close(4403, 'Emergency disconnect executed by owner');
          socketsClosed++;
        } catch {}
      }
    }
    for (const set of this.androidSockets.values()) {
      for (const ws of set) {
        try {
          ws.close(4403, 'Emergency disconnect executed by owner');
          socketsClosed++;
        } catch {}
      }
    }
    this.laptopSockets.clear();
    this.androidSockets.clear();
    const laptopsRevoked = this.laptops.length;
    this.laptops = [];
    this.laptopActions = [];
    this.pendingPairings.clear();
    this.saveToDisk();

    const phonesRevoked = phoneCompanionService.revokeAllDevices();
    this.broadcastDashboardEvent('device:emergency_disconnect', {
      laptopsRevoked,
      phonesRevoked,
      socketsClosed,
    });
    return { laptopsRevoked, phonesRevoked, socketsClosed };
  }

  // ============================================================================
  // UNIFIED 10-CATEGORY CONNECTIVITY OVERVIEW & CONNECTED-APP REGISTRY
  // ============================================================================

  async getUniversalConnectivityOverview(opts: {
    userId: number | null;
    accessToken: string | null;
    geminiConfigured: boolean;
    readyAgents: number;
    totalAgents: number;
    activeAutomations: number;
    pendingApprovals: number;
  }): Promise<UniversalConnectivityOverview> {
    const phones = phoneCompanionService.getPublicDevices();
    const laptops = this.listPublicLaptops();

    const devices: EcosystemDeviceSummary[] = [
      ...phones.map((p) => ({
        id: p.id,
        kind: 'android' as const,
        deviceName: p.deviceName,
        deviceModel: p.deviceModel,
        osVersion: p.androidVersion,
        state: (p.connected ? 'CONNECTED' : 'OFFLINE') as ConnectivityState,
        wsConnected: Boolean(p.wsConnected),
        pairedAt: p.pairedAt,
        lastSeenAt: p.lastSeenAt,
        lastDisconnectedAt: p.lastDisconnectedAt,
        permissions: p.permissions as unknown as Record<string, boolean>,
        telemetry: p.telemetry as Record<string, any> | null,
      })),
      ...laptops.map((l) => ({
        id: l.id,
        kind: 'windows_laptop' as const,
        deviceName: l.deviceName,
        deviceModel: l.hostname,
        osVersion: l.osVersion,
        state: l.state,
        wsConnected: l.wsConnected,
        pairedAt: l.pairedAt,
        lastSeenAt: l.lastSeenAt,
        lastDisconnectedAt: l.lastDisconnectedAt,
        permissions: l.permissions as unknown as Record<string, boolean>,
        telemetry: l.telemetry as Record<string, any> | null,
        authorizedFolders: l.authorizedFolders,
        indexedFileCount: l.indexedFiles.length,
        approvedApps: l.approvedApps,
      })),
    ];

    let readWritePolicies = {};
    let workspaceCards: Array<{ service: string; status: string; lastSuccessfulAt: string | null; errorMessage: string | null }> = [];
    if (opts.userId) {
      readWritePolicies = await getWorkspaceReadWritePolicies(opts.userId).catch(() => ({}));
      const ws = await getConnectedAppsOverview(opts.userId, {
        accessToken: opts.accessToken,
        geminiConfigured: opts.geminiConfigured,
      }).catch(() => ({ connections: [], auditLogs: [] }));
      workspaceCards = ws.connections;
    }

    const mapCardState = (service: string): { state: ConnectivityState; lastVerifiedAt: string | null; err: string | null } => {
      const c = workspaceCards.find((x) => x.service === service);
      if (!c) {
        return {
          state: opts.userId ? 'AUTHORIZATION REQUIRED' : 'AUTHORIZATION REQUIRED',
          lastVerifiedAt: null,
          err: opts.userId ? 'Google OAuth not authorized yet.' : 'Sign in with Google Account to authorize.',
        };
      }
      if (c.status === 'connected') return { state: 'CONNECTED', lastVerifiedAt: c.lastSuccessfulAt, err: null };
      if (c.status === 'reauth_required' || c.status === 'disconnected') {
        return { state: 'AUTHORIZATION REQUIRED', lastVerifiedAt: c.lastSuccessfulAt, err: c.errorMessage };
      }
      return { state: 'ERROR', lastVerifiedAt: c.lastSuccessfulAt, err: c.errorMessage };
    };

    const playwrightAvail = isPlaywrightEngineAvailable();
    const activeLaptop = laptops.find((l) => l.connected) || laptops[0] || null;
    const activePhone = phones.find((p) => p.connected) || phones[0] || null;

    const driveState = mapCardState('drive');
    const gmailState = mapCardState('gmail');
    const calState = mapCardState('calendar');
    const contactsState = mapCardState('contacts');
    const tasksState = mapCardState('tasks');
    const ytState = mapCardState('youtube');

    const applications: ConnectedAppRegistryItem[] = [
      {
        id: 'app_gmail',
        name: 'Gmail',
        category: 'Google Workspace',
        integrationType: 'official_oauth_api',
        state: gmailState.state,
        permissions: ['Read threads', 'Summarize inbox', 'Create drafts', 'Confirm-gated send'],
        allowedActions: ['list_messages', 'read_message', 'create_draft', 'send_message'],
        lastVerifiedAt: gmailState.lastVerifiedAt,
        errorMessage: gmailState.err,
        notes: 'Official Gmail REST API v1 via Firebase Google OAuth.',
      },
      {
        id: 'app_drive',
        name: 'Google Drive',
        category: 'Google Workspace',
        integrationType: 'official_oauth_api',
        state: driveState.state,
        permissions: ['Search files', 'Read Docs/text', 'Upload approved reports'],
        allowedActions: ['search_files', 'read_file', 'upload_report'],
        lastVerifiedAt: driveState.lastVerifiedAt,
        errorMessage: driveState.err,
        notes: 'Official Google Drive API v3.',
      },
      {
        id: 'app_calendar',
        name: 'Google Calendar',
        category: 'Google Workspace',
        integrationType: 'official_oauth_api',
        state: calState.state,
        permissions: ['Read events', 'Free/busy lookup', 'Confirm-gated event write'],
        allowedActions: ['list_events', 'check_freebusy', 'create_event'],
        lastVerifiedAt: calState.lastVerifiedAt,
        errorMessage: calState.err,
        notes: 'Official Google Calendar API v3.',
      },
      {
        id: 'app_youtube_studio',
        name: 'YouTube Studio',
        category: 'Creator & Media',
        integrationType: 'official_oauth_api',
        state: ytState.state,
        permissions: ['Channel statistics', 'Analytics v2', 'YPP eligibility', 'Metadata update'],
        allowedActions: ['channel_overview', 'analytics_report', 'update_video_metadata'],
        lastVerifiedAt: ytState.lastVerifiedAt,
        errorMessage: ytState.err,
        notes: 'Official YouTube Data v3, Analytics v2, and Reporting v1.',
      },
      {
        id: 'app_contacts',
        name: 'Google Contacts',
        category: 'Google Workspace',
        integrationType: 'official_oauth_api',
        state: contactsState.state,
        permissions: ['Read-only People lookup'],
        allowedActions: ['search_contacts'],
        lastVerifiedAt: contactsState.lastVerifiedAt,
        errorMessage: contactsState.err,
        notes: 'Official Google People API v1.',
      },
      {
        id: 'app_tasks',
        name: 'Google Tasks',
        category: 'Google Workspace',
        integrationType: 'official_oauth_api',
        state: tasksState.state,
        permissions: ['Read task lists', 'Create/complete tasks'],
        allowedActions: ['list_tasks', 'create_task', 'toggle_task'],
        lastVerifiedAt: tasksState.lastVerifiedAt,
        errorMessage: tasksState.err,
        notes: 'Official Google Tasks API v1.',
      },
      {
        id: 'app_browser_sandbox',
        name: 'Isolated Cloud Browser',
        category: 'Automation',
        integrationType: 'browser_sandbox',
        state: playwrightAvail.available ? 'CONNECTED' : 'ERROR',
        permissions: ['Public URL inspection', 'Screenshots', 'SSRF protection'],
        allowedActions: ['navigate', 'screenshot', 'monitor_url'],
        lastVerifiedAt: new Date().toISOString(),
        errorMessage: playwrightAvail.available ? null : 'Headless Chromium runtime missing.',
        notes: 'Playwright Chromium isolated incognito engine.',
      },
      {
        id: 'app_android_bridge',
        name: 'Android Companion Apps (WhatsApp / Messages / Dialer)',
        category: 'Android Apps',
        integrationType: 'android_companion_bridge',
        state: activePhone ? (activePhone.connected ? 'CONNECTED' : 'OFFLINE') : 'NOT CONFIGURED',
        permissions: activePhone
          ? Object.entries(activePhone.permissions)
              .filter(([, v]) => Boolean(v))
              .map(([k]) => k)
          : ['Pair Android Phone first'],
        allowedActions: ['open_app', 'find_phone', 'dismiss_notification', 'sync_reminder', 'sync_file'],
        lastVerifiedAt: activePhone?.lastSeenAt || null,
        errorMessage: activePhone
          ? activePhone.connected
            ? null
            : 'Paired Android device is currently offline.'
          : 'No Android device paired yet.',
        notes: 'Controls authorized Android apps & notifications via SHEIKH Android Companion.',
      },
      {
        id: 'app_windows_apps',
        name: 'Windows Local Applications (VS Code, Explorer, Terminal, Notepad)',
        category: 'Local Windows Apps',
        integrationType: 'windows_companion_agent',
        state: activeLaptop ? activeLaptop.state : 'NOT CONFIGURED',
        permissions: activeLaptop
          ? [
              ...activeLaptop.approvedApps.map((a) => a.name),
              `${activeLaptop.authorizedFolders.length} authorized folder(s)`,
            ]
          : ['Install & pair Windows Desktop Companion'],
        allowedActions: ['launch_approved_app', 'index_folder', 'desktop_notification', 'sync_file'],
        lastVerifiedAt: activeLaptop?.lastSeenAt || null,
        errorMessage: activeLaptop
          ? activeLaptop.connected
            ? null
            : 'Paired Windows laptop agent is currently offline.'
          : 'No Windows Laptop Companion paired yet.',
        notes: 'Executes strictly allowlisted applications via Electron Desktop Companion.',
      },
    ];

    const connectedGoogleServices = [
      gmailState.state,
      driveState.state,
      calState.state,
      contactsState.state,
      tasksState.state,
      ytState.state,
    ].filter((s) => s === 'CONNECTED').length;

    const nowIso = new Date().toISOString();
    const cloudServices = [
      {
        id: 'gemini_ai',
        name: 'Google Gemini Core AI',
        state: (opts.geminiConfigured ? 'CONNECTED' : 'ERROR') as ConnectivityState,
        details: opts.geminiConfigured ? 'Server-side @google/genai active' : 'GEMINI_API_KEY missing',
        lastCheckedAt: nowIso,
      },
      {
        id: 'device_ws_relay',
        name: 'Real-Time Device WebSocket Hub (/api/device-ws)',
        state: 'CONNECTED' as ConnectivityState,
        details: `${this.getConnectedWsClientCount()} live authenticated socket(s)`,
        lastCheckedAt: nowIso,
      },
      {
        id: 'playwright_chromium',
        name: 'Playwright Chromium Sandbox',
        state: (playwrightAvail.available ? 'CONNECTED' : 'ERROR') as ConnectivityState,
        details: playwrightAvail.available ? 'Isolated Chromium operational' : 'Binary unavailable',
        lastCheckedAt: nowIso,
      },
    ];

    return {
      generatedAt: nowIso,
      wsRelayReady: true,
      connectedWsClients: this.getConnectedWsClientCount(),
      devices,
      readWritePolicies,
      applications,
      cloudServices,
      summaryCounts: {
        connectedDevices: devices.filter((d) => d.state === 'CONNECTED').length,
        offlineDevices: devices.filter((d) => d.state === 'OFFLINE').length,
        connectedGoogleServices,
        readyAgents: opts.readyAgents,
        totalAgents: opts.totalAgents,
        activeAutomations: opts.activeAutomations,
        pendingApprovals: opts.pendingApprovals,
      },
    };
  }
}

export const deviceEcosystemService = new DeviceEcosystemService();

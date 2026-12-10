// Authenticated Android Phone Companion Bridge Service
// Persists paired devices with SHA-256 hashed tokens, manages short-lived pairing codes,
// streams live battery/connectivity/authorized notification events via SSE,
// and queues safe, explicit user-approved actions.
// NEVER fabricates device telemetry, battery levels, calls, or messages.

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Response } from 'express';

export interface CompanionPermissions {
  battery: boolean;
  connectivity: boolean;
  notifications: boolean;
  calls: boolean;
  messages: boolean;
  safeActions: boolean;
  camera?: boolean;
  microphone?: boolean;
  clipboard?: boolean;
  files?: boolean;
}

export interface CompanionTelemetry {
  batteryPercent: number | null;
  isCharging: boolean | null;
  chargingType: 'ac' | 'usb' | 'wireless' | 'none' | 'unknown';
  networkType: 'wifi' | '5g' | '4g' | '3g' | 'offline' | 'unknown';
  wifiSsid: string | null;
  signalStrengthDbm: number | null;
  isOnline: boolean;
  deviceModel: string;
  androidVersion: string;
  appVersion: string;
  updatedAt: string;
}

export interface CompanionNotification {
  id: string;
  deviceId: string;
  kind: 'call' | 'message' | 'system';
  appName: string;
  packageName: string | null;
  sender: string;
  callerNumber: string | null;
  title: string;
  body: string;
  timestamp: string;
  dismissed: boolean;
  canDismiss: boolean;
  announced: boolean;
}

export interface CompanionSafeAction {
  id: string;
  deviceId: string;
  actionType: 'dismiss_notification' | 'open_app' | 'find_phone' | 'sync_reminder' | 'clipboard_sync' | 'sync_file';
  targetId: string; // notificationId, packageName, 'ring', reminder text, or clipboard/file payload
  label: string;
  approvedByUser: boolean;
  status: 'pending' | 'delivered' | 'completed' | 'rejected' | 'expired';
  createdAt: string;
  updatedAt: string;
  resultMessage: string | null;
}

export interface CompanionSharedFile {
  id: string;
  deviceId: string;
  deviceName: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  direction: 'phone_to_pc' | 'pc_to_phone';
  dataBase64: string;
  createdAt: string;
}

export type PublicCompanionSharedFile = Omit<CompanionSharedFile, 'dataBase64'>;

export interface PairedCompanionDevice {
  id: string;
  deviceName: string;
  deviceModel: string;
  androidVersion: string;
  platform: 'android_native' | 'android_web_bridge';
  tokenHash: string;
  pairedAt: string;
  lastSeenAt: string;
  lastDisconnectedAt?: string | null;
  wsConnected?: boolean;
  ownerUid?: string | null;
  permissions: CompanionPermissions;
  telemetry: CompanionTelemetry | null;
}

export interface PublicCompanionDevice extends Omit<PairedCompanionDevice, 'tokenHash'> {
  connected: boolean;
  wsConnected: boolean;
  lastDisconnectedAt: string | null;
}

interface PendingPairingSession {
  code: string;
  createdAt: number;
  expiresAt: number;
  completedDeviceId: string | null;
}

interface PersistedCompanionStore {
  devices: PairedCompanionDevice[];
  notifications: CompanionNotification[];
  actions: CompanionSafeAction[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'companion-devices.json');
const PAIRING_TTL_MS = 10 * 60 * 1000; // 10 minutes
const ONLINE_THRESHOLD_MS = 90 * 1000; // 90 seconds since last HTTP heartbeat when no WS is attached

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function generatePairingCode(): string {
  // 6-digit numeric pairing code using crypto RNG
  const num = crypto.randomInt(100000, 999999);
  return String(num);
}

class PhoneCompanionService {
  private devices: PairedCompanionDevice[] = [];
  private notifications: CompanionNotification[] = [];
  private actions: CompanionSafeAction[] = [];
  private sharedFiles: CompanionSharedFile[] = [];
  private pendingPairings: Map<string, PendingPairingSession> = new Map();
  private sseClients: Set<Response> = new Set();

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk() {
    try {
      if (!fs.existsSync(STORE_PATH)) return;
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedCompanionStore>;
      if (Array.isArray(parsed.devices)) {
        // Never assume a device persisted on disk has an active WebSocket after server restart
        this.devices = parsed.devices.map((d) => ({ ...d, wsConnected: false }));
      }
      if (Array.isArray(parsed.notifications)) this.notifications = parsed.notifications.slice(0, 120);
      if (Array.isArray(parsed.actions)) this.actions = parsed.actions.slice(0, 60);
    } catch {
      // Ignore corrupt store and start clean
    }
  }

  private saveToDisk() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const payload: PersistedCompanionStore = {
        devices: this.devices,
        notifications: this.notifications.slice(0, 120),
        actions: this.actions.slice(0, 60),
      };
      fs.writeFileSync(STORE_PATH, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Non-fatal in read-only filesystems
    }
  }

  private toPublicDevice(d: PairedCompanionDevice): PublicCompanionDevice {
    const { tokenHash: _hidden, ...rest } = d;
    const wsConnected = Boolean(d.wsConnected);
    const lastMs = Date.parse(d.lastSeenAt || d.pairedAt);
    const discMs = d.lastDisconnectedAt ? Date.parse(d.lastDisconnectedAt) : 0;
    const httpAlive =
      Number.isFinite(lastMs) &&
      Date.now() - lastMs <= ONLINE_THRESHOLD_MS &&
      (!discMs || lastMs > discMs);
    const connected = wsConnected || httpAlive;
    return {
      ...rest,
      connected,
      wsConnected,
      lastDisconnectedAt: d.lastDisconnectedAt || null,
    };
  }

  private broadcast(event: string, data: unknown) {
    const serialized = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of this.sseClients) {
      if (client.writableEnded) {
        this.sseClients.delete(client);
        continue;
      }
      try {
        client.write(serialized);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }

  registerSseClient(res: Response) {
    this.sseClients.add(res);
    res.on('close', () => {
      this.sseClients.delete(res);
    });
    // Send authoritative initial snapshot immediately
    res.write(
      `event: snapshot\ndata: ${JSON.stringify(this.getDashboardSnapshot())}\n\n`
    );
  }

  private toPublicFile(file: CompanionSharedFile): PublicCompanionSharedFile {
    const { dataBase64: _ignored, ...rest } = file;
    return rest;
  }

  getDashboardSnapshot() {
    return {
      devices: this.devices.map((d) => this.toPublicDevice(d)),
      notifications: this.notifications.filter((n) => !n.dismissed).slice(0, 50),
      actions: this.actions.slice(0, 25),
      sharedFiles: this.sharedFiles.map((f) => this.toPublicFile(f)).slice(0, 16),
      serverTime: new Date().toISOString(),
    };
  }

  createPairingCode(): { code: string; expiresAt: string; ttlSeconds: number } {
    const now = Date.now();
    // Prune expired pairing sessions
    for (const [k, v] of this.pendingPairings.entries()) {
      if (v.expiresAt <= now) this.pendingPairings.delete(k);
    }

    let code = generatePairingCode();
    while (this.pendingPairings.has(code)) {
      code = generatePairingCode();
    }
    const expiresAt = now + PAIRING_TTL_MS;
    this.pendingPairings.set(code, {
      code,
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

  completePairing(input: {
    code: string;
    deviceName: string;
    deviceModel?: string;
    androidVersion?: string;
    platform?: 'android_native' | 'android_web_bridge';
    permissions?: Partial<CompanionPermissions>;
  }): { device: PublicCompanionDevice; deviceToken: string } {
    const cleanCode = String(input.code || '').replace(/\D/g, '').trim();
    const session = this.pendingPairings.get(cleanCode);
    if (!session) {
      throw new Error('Invalid or unknown pairing code. Generate a fresh code in SHEIKH AI.');
    }
    if (Date.now() > session.expiresAt) {
      this.pendingPairings.delete(cleanCode);
      throw new Error('Pairing code expired. Please generate a new 6-digit pairing code.');
    }
    if (session.completedDeviceId) {
      throw new Error('This pairing code has already been used.');
    }

    const rawToken = `shk_dev_${crypto.randomBytes(24).toString('hex')}`;
    const tokenHash = sha256(rawToken);
    const nowIso = new Date().toISOString();
    const id = `dev_${crypto.randomBytes(6).toString('hex')}`;

    const permissions: CompanionPermissions = {
      battery: Boolean(input.permissions?.battery),
      connectivity: Boolean(input.permissions?.connectivity),
      notifications: Boolean(input.permissions?.notifications),
      calls: Boolean(input.permissions?.calls),
      messages: Boolean(input.permissions?.messages),
      safeActions: Boolean(input.permissions?.safeActions),
      camera: Boolean(input.permissions?.camera),
      microphone: Boolean(input.permissions?.microphone),
      clipboard: Boolean(input.permissions?.clipboard),
      files: Boolean(input.permissions?.files ?? true),
    };

    const record: PairedCompanionDevice = {
      id,
      deviceName: String(input.deviceName || 'Android Device').trim().slice(0, 64) || 'Android Device',
      deviceModel: String(input.deviceModel || 'Android').trim().slice(0, 64) || 'Android',
      androidVersion: String(input.androidVersion || 'Android').trim().slice(0, 32) || 'Android',
      platform: input.platform === 'android_native' ? 'android_native' : 'android_web_bridge',
      tokenHash,
      pairedAt: nowIso,
      lastSeenAt: nowIso,
      lastDisconnectedAt: null,
      wsConnected: false,
      permissions,
      telemetry: null,
    };

    session.completedDeviceId = id;
    this.pendingPairings.delete(cleanCode);

    this.devices = [record, ...this.devices].slice(0, 12);
    this.saveToDisk();

    const pub = this.toPublicDevice(record);
    this.broadcast('device:paired', { device: pub });
    this.broadcast('snapshot', this.getDashboardSnapshot());

    return { device: pub, deviceToken: rawToken };
  }

  authenticateDevice(bearerHeader: string | undefined): PairedCompanionDevice | null {
    if (!bearerHeader) return null;
    const match = bearerHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) return null;
    const rawToken = match[1].trim();
    if (!rawToken) return null;
    const hash = sha256(rawToken);
    return this.devices.find((d) => d.tokenHash === hash) || null;
  }

  updateTelemetry(
    device: PairedCompanionDevice,
    payload: Partial<CompanionTelemetry> & { permissions?: Partial<CompanionPermissions> }
  ): PublicCompanionDevice {
    const nowIso = new Date().toISOString();
    if (payload.permissions) {
      device.permissions = {
        ...device.permissions,
        ...payload.permissions,
      };
    }

    const prev = device.telemetry;
    const batteryVal =
      typeof payload.batteryPercent === 'number' && Number.isFinite(payload.batteryPercent)
        ? Math.max(0, Math.min(100, Math.round(payload.batteryPercent)))
        : prev?.batteryPercent ?? null;

    device.telemetry = {
      batteryPercent: device.permissions.battery ? batteryVal : null,
      isCharging:
        device.permissions.battery && typeof payload.isCharging === 'boolean'
          ? payload.isCharging
          : device.permissions.battery
          ? prev?.isCharging ?? null
          : null,
      chargingType:
        device.permissions.battery && payload.chargingType
          ? payload.chargingType
          : prev?.chargingType || 'unknown',
      networkType:
        device.permissions.connectivity && payload.networkType
          ? payload.networkType
          : device.permissions.connectivity
          ? prev?.networkType || 'unknown'
          : 'unknown',
      wifiSsid:
        device.permissions.connectivity && payload.wifiSsid !== undefined
          ? payload.wifiSsid
            ? String(payload.wifiSsid).slice(0, 64)
            : null
          : prev?.wifiSsid ?? null,
      signalStrengthDbm:
        device.permissions.connectivity && typeof payload.signalStrengthDbm === 'number'
          ? payload.signalStrengthDbm
          : prev?.signalStrengthDbm ?? null,
      isOnline: typeof payload.isOnline === 'boolean' ? payload.isOnline : true,
      deviceModel: String(payload.deviceModel || device.deviceModel).slice(0, 64),
      androidVersion: String(payload.androidVersion || device.androidVersion).slice(0, 32),
      appVersion: String(payload.appVersion || prev?.appVersion || '1.0.0').slice(0, 24),
      updatedAt: nowIso,
    };
    device.lastSeenAt = nowIso;
    this.saveToDisk();

    const pub = this.toPublicDevice(device);
    this.broadcast('device:telemetry', { device: pub });
    return pub;
  }

  ingestNotification(
    device: PairedCompanionDevice,
    input: {
      id?: string;
      kind: 'call' | 'message' | 'system';
      appName: string;
      packageName?: string | null;
      sender: string;
      callerNumber?: string | null;
      title?: string;
      body?: string;
      canDismiss?: boolean;
    }
  ): CompanionNotification {
    // Respect explicit device permission gates
    if (input.kind === 'call' && !device.permissions.calls && !device.permissions.notifications) {
      throw new Error('Call notification permission has not been granted on the paired device.');
    }
    if (input.kind === 'message' && !device.permissions.messages && !device.permissions.notifications) {
      throw new Error('Message notification permission has not been granted on the paired device.');
    }
    if (input.kind === 'system' && !device.permissions.notifications) {
      throw new Error('Notification access has not been granted on the paired device.');
    }

    const nowIso = new Date().toISOString();
    device.lastSeenAt = nowIso;

    const notifId =
      input.id && String(input.id).trim()
        ? String(input.id).trim().slice(0, 80)
        : `notif_${crypto.randomBytes(6).toString('hex')}`;

    // Idempotency guard: avoid duplicate notifications on reconnect
    const existing = this.notifications.find((n) => n.id === notifId && n.deviceId === device.id);
    if (existing) {
      return existing;
    }

    const notif: CompanionNotification = {
      id: notifId,
      deviceId: device.id,
      kind: input.kind === 'call' || input.kind === 'message' ? input.kind : 'system',
      appName: String(input.appName || 'Android').trim().slice(0, 48),
      packageName: input.packageName ? String(input.packageName).trim().slice(0, 96) : null,
      sender: String(input.sender || 'Unknown').trim().slice(0, 80),
      callerNumber: input.callerNumber ? String(input.callerNumber).trim().slice(0, 32) : null,
      title: String(input.title || input.sender || 'Notification').trim().slice(0, 120),
      body: String(input.body || '').trim().slice(0, 400),
      timestamp: nowIso,
      dismissed: false,
      canDismiss: input.canDismiss !== false,
      announced: false,
    };

    this.notifications = [notif, ...this.notifications].slice(0, 120);
    this.saveToDisk();

    this.broadcast('notification:new', {
      notification: notif,
      deviceName: device.deviceName,
    });
    return notif;
  }

  queueSafeAction(input: {
    deviceId: string;
    actionType: 'dismiss_notification' | 'open_app' | 'find_phone' | 'sync_reminder' | 'clipboard_sync' | 'sync_file';
    targetId: string;
    label: string;
    approvedByUser: boolean;
  }): CompanionSafeAction {
    if (!input.approvedByUser) {
      throw new Error('User approval is strictly required before queuing a phone action.');
    }
    const device = this.devices.find((d) => d.id === input.deviceId);
    if (!device) {
      throw new Error('Paired Android device not found.');
    }
    if (input.actionType === 'clipboard_sync' && !device.permissions.clipboard) {
      throw new Error('Clipboard sync permission is disabled on this Android device.');
    }
    if (input.actionType === 'sync_file' && device.permissions.files === false) {
      throw new Error('File transfer permission is disabled on this Android device.');
    }
    if (!device.permissions.safeActions) {
      throw new Error('Safe remote actions are disabled in this device’s companion permissions.');
    }

    const nowIso = new Date().toISOString();
    const action: CompanionSafeAction = {
      id: `act_${crypto.randomBytes(6).toString('hex')}`,
      deviceId: device.id,
      actionType: input.actionType,
      targetId: String(input.targetId || '').trim().slice(0, 160),
      label: String(input.label || input.actionType).trim().slice(0, 140),
      approvedByUser: true,
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
      resultMessage: null,
    };

    if (input.actionType === 'dismiss_notification') {
      const targetNotif = this.notifications.find(
        (n) => n.id === action.targetId && n.deviceId === device.id
      );
      if (targetNotif) {
        targetNotif.dismissed = true;
      }
    }

    this.actions = [action, ...this.actions].slice(0, 60);
    this.saveToDisk();
    this.broadcast('action:updated', { action });
    this.broadcast('snapshot', this.getDashboardSnapshot());
    return action;
  }

  getPendingActionsForDevice(device: PairedCompanionDevice): CompanionSafeAction[] {
    device.lastSeenAt = new Date().toISOString();
    return this.actions.filter((a) => a.deviceId === device.id && a.status === 'pending');
  }

  acknowledgeAction(
    device: PairedCompanionDevice,
    actionId: string,
    status: 'completed' | 'rejected',
    resultMessage?: string
  ): CompanionSafeAction {
    const action = this.actions.find((a) => a.id === actionId && a.deviceId === device.id);
    if (!action) {
      throw new Error('Action not found for this device.');
    }
    action.status = status;
    action.updatedAt = new Date().toISOString();
    action.resultMessage = resultMessage ? String(resultMessage).slice(0, 200) : null;
    device.lastSeenAt = action.updatedAt;
    this.saveToDisk();
    this.broadcast('action:updated', { action });
    return action;
  }

  addSharedFile(input: {
    deviceId: string;
    name: string;
    mimeType: string;
    dataBase64: string;
    direction: 'phone_to_pc' | 'pc_to_phone';
  }): PublicCompanionSharedFile {
    const device = this.devices.find((d) => d.id === input.deviceId);
    if (!device) {
      throw new Error('No matching paired Android device found for file transfer.');
    }
    const cleanB64 = String(input.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!cleanB64) {
      throw new Error('Empty file payload.');
    }
    const sizeBytes = Math.floor((cleanB64.length * 3) / 4);
    if (sizeBytes > 2 * 1024 * 1024) {
      throw new Error('Shared companion file exceeds the 2 MB instant relay limit.');
    }
    const entry: CompanionSharedFile = {
      id: `cfile_${crypto.randomBytes(6).toString('hex')}`,
      deviceId: device.id,
      deviceName: device.deviceName,
      name: String(input.name || 'shared-file').trim().slice(0, 120) || 'shared-file',
      mimeType: String(input.mimeType || 'application/octet-stream').trim().slice(0, 80),
      sizeBytes,
      direction: input.direction,
      dataBase64: cleanB64,
      createdAt: new Date().toISOString(),
    };
    device.lastSeenAt = entry.createdAt;
    this.sharedFiles = [entry, ...this.sharedFiles].slice(0, 12);
    const pub = this.toPublicFile(entry);
    this.broadcast('file:shared', { file: pub });
    this.broadcast('snapshot', this.getDashboardSnapshot());
    return pub;
  }

  listSharedFiles(deviceId?: string): PublicCompanionSharedFile[] {
    const filtered = deviceId ? this.sharedFiles.filter((f) => f.deviceId === deviceId) : this.sharedFiles;
    return filtered.map((f) => this.toPublicFile(f));
  }

  getSharedFileById(id: string): CompanionSharedFile | null {
    return this.sharedFiles.find((f) => f.id === id) || null;
  }

  deleteSharedFile(id: string): boolean {
    const before = this.sharedFiles.length;
    this.sharedFiles = this.sharedFiles.filter((f) => f.id !== id);
    if (this.sharedFiles.length !== before) {
      this.broadcast('snapshot', this.getDashboardSnapshot());
      return true;
    }
    return false;
  }

  setDeviceWsConnected(deviceId: string, connected: boolean): PublicCompanionDevice | null {
    const device = this.devices.find((d) => d.id === deviceId);
    if (!device) return null;
    const nowIso = new Date().toISOString();
    device.wsConnected = connected;
    if (connected) {
      device.lastSeenAt = nowIso;
    } else {
      device.lastDisconnectedAt = nowIso;
    }
    this.saveToDisk();
    const pub = this.toPublicDevice(device);
    this.broadcast('device:telemetry', { device: pub });
    this.broadcast('snapshot', this.getDashboardSnapshot());
    return pub;
  }

  getPublicDevices(): PublicCompanionDevice[] {
    return this.devices.map((d) => this.toPublicDevice(d));
  }

  unpairDevice(deviceId: string): boolean {
    const before = this.devices.length;
    this.devices = this.devices.filter((d) => d.id !== deviceId);
    this.notifications = this.notifications.filter((n) => n.deviceId !== deviceId);
    this.actions = this.actions.filter((a) => a.deviceId !== deviceId);
    this.sharedFiles = this.sharedFiles.filter((f) => f.deviceId !== deviceId);
    if (this.devices.length !== before) {
      this.saveToDisk();
      this.broadcast('device:unpaired', { deviceId });
      this.broadcast('snapshot', this.getDashboardSnapshot());
      return true;
    }
    return false;
  }

  revokeAllDevices(): number {
    const count = this.devices.length;
    this.devices = [];
    this.notifications = [];
    this.actions = [];
    this.sharedFiles = [];
    this.pendingPairings.clear();
    this.saveToDisk();
    this.broadcast('snapshot', this.getDashboardSnapshot());
    return count;
  }
}

export const phoneCompanionService = new PhoneCompanionService();

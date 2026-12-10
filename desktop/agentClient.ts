// Windows & Cross-Platform Laptop Companion Agent Client
// Handles authenticated HTTPS pairing, persistent WSS (/api/device-ws) telemetry,
// real CPU/RAM/disk telemetry, strict path.resolve() folder confinement,
// and strictly allowlisted user-approved app execution with shell: false.

import os from 'os';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import WebSocket from 'ws';

export interface LaptopAgentPermissionsConfig {
  healthTelemetry: boolean;
  microphone: boolean;
  speaker: boolean;
  authorizedFolders: boolean;
  notifications: boolean;
  appLaunch: boolean;
  fileOperations: boolean;
  clipboard: boolean;
}

export interface LaptopAgentStoredConfig {
  serverUrl: string;
  deviceName: string;
  deviceId: string | null;
  encryptedTokenBase64?: string | null;
  plainToken?: string | null;
  authorizedFolders: string[];
  permissions: LaptopAgentPermissionsConfig;
}

export interface AgentIndexedFile {
  folderPath: string;
  relativePath: string;
  name: string;
  sizeBytes: number;
  modifiedAt: string;
}

export interface LaptopAgentStatus {
  paired: boolean;
  wsConnected: boolean;
  state: 'CONNECTED' | 'CONNECTING' | 'AUTHORIZATION REQUIRED' | 'OFFLINE' | 'ERROR';
  serverUrl: string;
  deviceName: string;
  deviceId: string | null;
  authorizedFolders: string[];
  indexedFileCount: number;
  permissions: LaptopAgentPermissionsConfig;
  lastError: string | null;
  lastSyncedAt: string | null;
}

interface CryptoStorageAdapter {
  isEncryptionAvailable(): boolean;
  encryptString(plain: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

const APPROVED_COMMAND_MAP: Record<string, { win32: [string, string[]]; linux: [string, string[]]; darwin: [string, string[]] }> = {
  notepad: {
    win32: ['notepad.exe', []],
    linux: ['gedit', []],
    darwin: ['open', ['-a', 'TextEdit']],
  },
  calc: {
    win32: ['calc.exe', []],
    linux: ['gnome-calculator', []],
    darwin: ['open', ['-a', 'Calculator']],
  },
  explorer: {
    win32: ['explorer.exe', []],
    linux: ['xdg-open', [os.homedir()]],
    darwin: ['open', [os.homedir()]],
  },
  code: {
    win32: ['code', []],
    linux: ['code', []],
    darwin: ['open', ['-a', 'Visual Studio Code']],
  },
  wt: {
    win32: ['wt.exe', []],
    linux: ['x-terminal-emulator', []],
    darwin: ['open', ['-a', 'Terminal']],
  },
};

export const DEFAULT_AGENT_PERMISSIONS: LaptopAgentPermissionsConfig = {
  healthTelemetry: true,
  microphone: false,
  speaker: true,
  authorizedFolders: true,
  notifications: true,
  appLaunch: true,
  fileOperations: true,
  clipboard: false,
};

export function resolveInsideAuthorizedFolders(targetPath: string, authorizedFolders: string[]): string | null {
  const candidate = path.resolve(targetPath);
  for (const folder of authorizedFolders) {
    const base = path.resolve(folder);
    const prefix = base.endsWith(path.sep) ? base : `${base}${path.sep}`;
    if (candidate === base || candidate.startsWith(prefix)) {
      return candidate;
    }
  }
  return null;
}

export class LaptopCompanionAgent {
  private configPath: string;
  private config: LaptopAgentStoredConfig;
  private deviceToken: string | null = null;
  private ws: WebSocket | null = null;
  private wsConnected = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private telemetryTimer: NodeJS.Timeout | null = null;
  private stopped = false;
  private lastError: string | null = null;
  private lastSyncedAt: string | null = null;
  private indexedFiles: AgentIndexedFile[] = [];
  private safeStorage: CryptoStorageAdapter | null;
  private onNotify?: (title: string, body: string) => void;
  private onStatusChange?: (status: LaptopAgentStatus) => void;

  constructor(options: {
    configDir: string;
    defaultServerUrl: string;
    safeStorage?: CryptoStorageAdapter | null;
    onNotify?: (title: string, body: string) => void;
    onStatusChange?: (status: LaptopAgentStatus) => void;
  }) {
    this.configPath = path.join(options.configDir, 'laptop-agent-config.json');
    this.safeStorage = options.safeStorage || null;
    this.onNotify = options.onNotify;
    this.onStatusChange = options.onStatusChange;
    this.config = {
      serverUrl: options.defaultServerUrl.replace(/\/+$/, ''),
      deviceName: os.hostname() || 'Windows Laptop',
      deviceId: null,
      authorizedFolders: [],
      permissions: { ...DEFAULT_AGENT_PERMISSIONS },
    };
    this.loadConfig();
  }

  private loadConfig() {
    try {
      if (!fs.existsSync(this.configPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.configPath, 'utf8')) as Partial<LaptopAgentStoredConfig>;
      if (raw.serverUrl) this.config.serverUrl = String(raw.serverUrl).replace(/\/+$/, '');
      if (raw.deviceName) this.config.deviceName = String(raw.deviceName);
      if (raw.deviceId) this.config.deviceId = String(raw.deviceId);
      if (Array.isArray(raw.authorizedFolders)) {
        this.config.authorizedFolders = raw.authorizedFolders.map((f) => path.resolve(String(f)));
      }
      if (raw.permissions) {
        this.config.permissions = { ...DEFAULT_AGENT_PERMISSIONS, ...raw.permissions };
      }
      if (raw.encryptedTokenBase64 && this.safeStorage?.isEncryptionAvailable()) {
        this.deviceToken = this.safeStorage.decryptString(Buffer.from(raw.encryptedTokenBase64, 'base64'));
      } else if (raw.plainToken) {
        this.deviceToken = String(raw.plainToken);
      }
    } catch {
      this.deviceToken = null;
    }
  }

  private saveConfig() {
    try {
      const dir = path.dirname(this.configPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const persisted: LaptopAgentStoredConfig = {
        ...this.config,
        encryptedTokenBase64: null,
        plainToken: null,
      };
      if (this.deviceToken) {
        if (this.safeStorage?.isEncryptionAvailable()) {
          persisted.encryptedTokenBase64 = this.safeStorage.encryptString(this.deviceToken).toString('base64');
        } else {
          persisted.plainToken = this.deviceToken;
        }
      }
      fs.writeFileSync(this.configPath, JSON.stringify(persisted, null, 2), { mode: 0o600 });
    } catch {}
  }

  getStatus(): LaptopAgentStatus {
    const state: LaptopAgentStatus['state'] = !this.deviceToken
      ? 'AUTHORIZATION REQUIRED'
      : this.wsConnected
      ? 'CONNECTED'
      : this.lastError
      ? 'ERROR'
      : 'OFFLINE';

    return {
      paired: Boolean(this.deviceToken),
      wsConnected: this.wsConnected,
      state,
      serverUrl: this.config.serverUrl,
      deviceName: this.config.deviceName,
      deviceId: this.config.deviceId,
      authorizedFolders: this.config.authorizedFolders,
      indexedFileCount: this.indexedFiles.length,
      permissions: this.config.permissions,
      lastError: this.lastError,
      lastSyncedAt: this.lastSyncedAt,
    };
  }

  private emitStatus() {
    this.onStatusChange?.(this.getStatus());
  }

  setServerUrl(url: string) {
    this.config.serverUrl = url.trim().replace(/\/+$/, '');
    this.saveConfig();
    this.emitStatus();
  }

  setPermissions(patch: Partial<LaptopAgentPermissionsConfig>) {
    this.config.permissions = { ...this.config.permissions, ...patch };
    this.saveConfig();
    this.sendTelemetryNow().catch(() => {});
    this.emitStatus();
  }

  addAuthorizedFolder(folderPath: string) {
    const resolved = path.resolve(folderPath);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      throw new Error(`Folder does not exist: ${resolved}`);
    }
    if (!this.config.authorizedFolders.includes(resolved)) {
      this.config.authorizedFolders.push(resolved);
      this.saveConfig();
    }
    this.indexAuthorizedFolders();
    this.sendTelemetryNow().catch(() => {});
    this.emitStatus();
    return this.config.authorizedFolders;
  }

  removeAuthorizedFolder(folderPath: string) {
    const resolved = path.resolve(folderPath);
    this.config.authorizedFolders = this.config.authorizedFolders.filter((f) => f !== resolved);
    this.saveConfig();
    this.indexAuthorizedFolders();
    this.sendTelemetryNow().catch(() => {});
    this.emitStatus();
    return this.config.authorizedFolders;
  }

  indexAuthorizedFolders(): AgentIndexedFile[] {
    if (!this.config.permissions.authorizedFolders) {
      this.indexedFiles = [];
      return [];
    }
    const items: AgentIndexedFile[] = [];
    for (const root of this.config.authorizedFolders) {
      if (!fs.existsSync(root)) continue;
      const walk = (dir: string, depth: number) => {
        if (depth > 2 || items.length >= 200) return;
        let entries: fs.Dirent[] = [];
        try {
          entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const ent of entries) {
          if (items.length >= 200) break;
          if (ent.name.startsWith('.')) continue;
          const full = path.join(dir, ent.name);
          if (!resolveInsideAuthorizedFolders(full, [root])) continue;
          if (ent.isDirectory()) {
            walk(full, depth + 1);
          } else if (ent.isFile()) {
            try {
              const st = fs.statSync(full);
              items.push({
                folderPath: root,
                relativePath: path.relative(root, full),
                name: ent.name,
                sizeBytes: st.size,
                modifiedAt: st.mtime.toISOString(),
              });
            } catch {}
          }
        }
      };
      walk(root, 0);
    }
    this.indexedFiles = items;
    return items;
  }

  private collectTelemetryPayload() {
    const cpus = os.cpus();
    const totalMemMb = Math.round(os.totalmem() / (1024 * 1024));
    const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
    const load1m = os.loadavg()[0] || 0;
    const cpuLoadPercent =
      cpus.length > 0 ? Math.min(100, Math.round(((load1m / cpus.length) * 100) * 10) / 10) : null;

    let diskFreeGb: number | null = null;
    try {
      const target = this.config.authorizedFolders[0] || os.homedir();
      if (typeof (fs as any).statfsSync === 'function') {
        const st = (fs as any).statfsSync(target);
        diskFreeGb = Math.round(((Number(st.bavail) * Number(st.bsize)) / (1024 * 1024 * 1024)) * 10) / 10;
      }
    } catch {}

    return {
      hostname: os.hostname(),
      platform: process.platform,
      osRelease: `${os.type()} ${os.release()}`,
      arch: os.arch(),
      cpuModel: cpus[0]?.model || 'Host CPU',
      cpuCores: cpus.length,
      cpuLoadPercent: this.config.permissions.healthTelemetry ? cpuLoadPercent : null,
      memoryUsedMb: this.config.permissions.healthTelemetry ? totalMemMb - freeMemMb : null,
      memoryTotalMb: this.config.permissions.healthTelemetry ? totalMemMb : null,
      diskFreeGb: this.config.permissions.healthTelemetry ? diskFreeGb : null,
      uptimeSeconds: this.config.permissions.healthTelemetry ? Math.round(os.uptime()) : null,
      micAvailable: this.config.permissions.microphone,
      speakerAvailable: this.config.permissions.speaker,
      agentVersion: '4.9.0',
      permissions: this.config.permissions,
      authorizedFolders: this.config.authorizedFolders,
      indexedFiles: this.indexedFiles,
    };
  }

  async pairWithCode(input: { serverUrl: string; code: string; deviceName?: string }): Promise<LaptopAgentStatus> {
    const cleanServer = input.serverUrl.trim().replace(/\/+$/, '');
    const cleanCode = input.code.replace(/\D/g, '').trim();
    if (!cleanServer.startsWith('http://') && !cleanServer.startsWith('https://')) {
      throw new Error('Server URL must begin with https:// or http://');
    }
    if (cleanCode.length !== 6) {
      throw new Error('Enter a valid 6-digit pairing code.');
    }

    const res = await fetch(`${cleanServer}/api/devices/laptop/pair/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: cleanCode,
        deviceName: input.deviceName?.trim() || os.hostname() || 'Windows Laptop',
        hostname: os.hostname(),
        osVersion: `${os.type()} ${os.release()} (${os.arch()})`,
        permissions: this.config.permissions,
        authorizedFolders: this.config.authorizedFolders,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || !data.deviceToken) {
      throw new Error(data?.error || `Pairing failed (HTTP ${res.status})`);
    }

    this.config.serverUrl = cleanServer;
    this.config.deviceName = data.device?.deviceName || this.config.deviceName;
    this.config.deviceId = data.device?.id || null;
    this.deviceToken = String(data.deviceToken);
    this.lastError = null;
    this.saveConfig();
    this.indexAuthorizedFolders();
    this.start();
    return this.getStatus();
  }

  disconnect() {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.telemetryTimer) {
      clearInterval(this.telemetryTimer);
      this.telemetryTimer = null;
    }
    try {
      this.ws?.close(1000, 'Disconnected by user');
    } catch {}
    this.ws = null;
    this.wsConnected = false;
    this.deviceToken = null;
    this.config.deviceId = null;
    this.saveConfig();
    this.emitStatus();
  }

  start() {
    this.stopped = false;
    if (!this.deviceToken || !this.config.serverUrl) {
      this.emitStatus();
      return;
    }
    this.indexAuthorizedFolders();
    this.openWebSocket();

    if (this.telemetryTimer) clearInterval(this.telemetryTimer);
    this.telemetryTimer = setInterval(() => {
      this.sendTelemetryNow().catch(() => {});
    }, 15000);
  }

  stopSocketOnly() {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.telemetryTimer) clearInterval(this.telemetryTimer);
    try {
      this.ws?.close(1000, 'Agent shutdown');
    } catch {}
    this.ws = null;
    this.wsConnected = false;
  }

  private openWebSocket() {
    if (this.stopped || !this.deviceToken) return;
    const wsBase = this.config.serverUrl.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
    const url = `${wsBase}/api/device-ws?role=windows_laptop&token=${encodeURIComponent(this.deviceToken)}`;

    try {
      this.ws?.close();
    } catch {}

    const ws = new WebSocket(url, {
      headers: { Authorization: `Bearer ${this.deviceToken}` },
    });
    this.ws = ws;

    ws.on('open', () => {
      this.wsConnected = true;
      this.lastError = null;
      this.sendTelemetryNow().catch(() => {});
      this.emitStatus();
    });

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'action:queued' && msg.action) {
          await this.handleQueuedAction(msg.action);
        }
      } catch {}
    });

    ws.on('close', (code) => {
      this.wsConnected = false;
      this.ws = null;
      if (code === 4401 || code === 4403) {
        this.deviceToken = null;
        this.config.deviceId = null;
        this.lastError = 'Device token revoked or unpaired in SHEIKH AI.';
        this.saveConfig();
        this.emitStatus();
        return;
      }
      this.emitStatus();
      if (!this.stopped) {
        this.reconnectTimer = setTimeout(() => this.openWebSocket(), 4000);
      }
    });

    ws.on('error', (err) => {
      this.lastError = err.message;
      this.emitStatus();
    });
  }

  async sendTelemetryNow() {
    if (!this.deviceToken) return;
    const payload = this.collectTelemetryPayload();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'telemetry',
          eventId: crypto.randomUUID(),
          payload,
        })
      );
      this.lastSyncedAt = new Date().toISOString();
      this.emitStatus();
      return;
    }

    const res = await fetch(`${this.config.serverUrl}/api/devices/laptop/telemetry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.deviceToken}`,
      },
      body: JSON.stringify(payload),
    });
    if (res.status === 401) {
      this.deviceToken = null;
      this.saveConfig();
      this.emitStatus();
      return;
    }
    if (res.ok) {
      this.lastSyncedAt = new Date().toISOString();
    }
  }

  private async handleQueuedAction(action: {
    id: string;
    actionType: string;
    targetId: string;
    label: string;
    approvedByUser: boolean;
  }) {
    let status: 'completed' | 'rejected' = 'completed';
    let resultMessage = '';

    if (!action.approvedByUser) {
      status = 'rejected';
      resultMessage = 'Blocked unapproved action.';
    } else if (action.actionType === 'index_folder') {
      const files = this.indexAuthorizedFolders();
      await this.sendTelemetryNow();
      resultMessage = `Indexed ${files.length} file(s) inside ${this.config.authorizedFolders.length} authorized folder(s).`;
    } else if (action.actionType === 'desktop_notification') {
      if (!this.config.permissions.notifications) {
        status = 'rejected';
        resultMessage = 'Desktop notifications disabled in laptop permissions.';
      } else {
        this.onNotify?.('SHEIKH AI Desktop', action.targetId || action.label);
        resultMessage = 'Delivered desktop notification.';
      }
    } else if (action.actionType === 'launch_approved_app') {
      if (!this.config.permissions.appLaunch) {
        status = 'rejected';
        resultMessage = 'App launch disabled in laptop permissions.';
      } else {
        const spec = APPROVED_COMMAND_MAP[action.targetId];
        if (!spec) {
          status = 'rejected';
          resultMessage = `Blocked non-allowlisted command: ${action.targetId}`;
        } else {
          const plat = process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'linux';
          const [cmd, cmdArgs] = spec[plat];
          await new Promise<void>((resolve) => {
            execFile(cmd, cmdArgs, { shell: false, windowsHide: false }, (err) => {
              if (err) {
                status = 'rejected';
                resultMessage = `Could not launch ${cmd}: ${err.message}`;
              } else {
                resultMessage = `Launched allowlisted app (${cmd}).`;
              }
              resolve();
            });
          });
        }
      }
    } else if (action.actionType === 'sync_file') {
      if (!this.config.permissions.fileOperations || this.config.authorizedFolders.length === 0) {
        status = 'rejected';
        resultMessage = 'Enable file operations and add an authorized folder first.';
      } else {
        const safeBase = path.basename(action.targetId || 'sheikh-transfer.txt').replace(/[\\/:*?"<>|]/g, '_');
        const dest = resolveInsideAuthorizedFolders(
          path.join(this.config.authorizedFolders[0], safeBase),
          this.config.authorizedFolders
        );
        if (!dest) {
          status = 'rejected';
          resultMessage = 'Destination escaped authorized folder boundary.';
        } else {
          fs.writeFileSync(dest, `SHEIKH AI approved transfer marker: ${action.label}\nCreated: ${new Date().toISOString()}\n`);
          this.indexAuthorizedFolders();
          resultMessage = `Saved approved transfer marker inside ${dest}`;
        }
      }
    } else {
      resultMessage = `Acknowledged ${action.actionType}`;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'action:ack',
          eventId: crypto.randomUUID(),
          actionId: action.id,
          status,
          resultMessage,
        })
      );
    }
  }
}

import { SyncSnapshot, UserDeviceItem } from '../types/database';

const DEVICE_ID_STORAGE_KEY = 'sheikh_ai_device_id';
const OFFLINE_QUEUE_KEY = 'sheikh_ai_sync_offline_queue_v1';

export type SyncPlatform = 'web' | 'desktop' | 'android';

export interface SyncPushDelta {
  preferences?: Record<string, unknown>;
  conversations?: Array<Record<string, unknown>>;
  messagesByConv?: Record<string, Array<Record<string, unknown>>>;
  tasks?: Array<Record<string, unknown>>;
}

declare global {
  interface Window {
    sheikhDesktop?: {
      isElectron?: boolean;
      platform?: string;
      appVersion?: string;
      openExternal?: (url: string) => Promise<void>;
    };
  }
}

export function detectClientPlatform(): SyncPlatform {
  if (typeof window !== 'undefined' && window.sheikhDesktop?.isElectron) {
    return 'desktop';
  }
  return 'web';
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 6) return existing;
    const generated = `dev_${detectClientPlatform()}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `dev_${detectClientPlatform()}_${Date.now()}`;
  }
}

export function getDeviceLabel(): string {
  if (typeof window === 'undefined') return 'SHEIKH AI Client';
  if (window.sheikhDesktop?.isElectron) {
    return `SHEIKH AI Desktop (${window.sheikhDesktop.platform || navigator.platform || 'OS'})`;
  }
  const ua = navigator.userAgent || '';
  if (ua.includes('Mac')) return 'Web Console (macOS)';
  if (ua.includes('Windows')) return 'Web Console (Windows)';
  if (ua.includes('Linux')) return 'Web Console (Linux)';
  return 'Web Browser Console';
}

function readOfflineQueue(): SyncPushDelta[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(queue: SyncPushDelta[]) {
  try {
    if (queue.length === 0) {
      localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue.slice(-20)));
    }
  } catch {
    // Ignore storage quota issues
  }
}

export const syncClient = {
  getOfflineQueueCount(): number {
    return readOfflineQueue().length;
  },

  async registerDevice(token: string): Promise<UserDeviceItem | null> {
    const deviceId = getOrCreateDeviceId();
    const res = await fetch('/api/sync/device', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        deviceId,
        platform: detectClientPlatform(),
        deviceName: getDeviceLabel(),
        appVersion: window.sheikhDesktop?.appVersion || '4.8.0',
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.device || null;
  },

  async pullSnapshot(token: string): Promise<SyncSnapshot | null> {
    const res = await fetch('/api/sync/snapshot', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    return res.json();
  },

  async pushDelta(token: string | null, delta: SyncPushDelta): Promise<{ queuedOffline: boolean; snapshot?: SyncSnapshot }> {
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    if (!token || offline) {
      const queue = readOfflineQueue();
      queue.push(delta);
      writeOfflineQueue(queue);
      return { queuedOffline: true };
    }

    try {
      const res = await fetch('/api/sync/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          deviceId: getOrCreateDeviceId(),
          platform: detectClientPlatform(),
          ...delta,
        }),
      });
      if (!res.ok) {
        const queue = readOfflineQueue();
        queue.push(delta);
        writeOfflineQueue(queue);
        return { queuedOffline: true };
      }
      const snapshot = (await res.json()) as SyncSnapshot;
      return { queuedOffline: false, snapshot };
    } catch {
      const queue = readOfflineQueue();
      queue.push(delta);
      writeOfflineQueue(queue);
      return { queuedOffline: true };
    }
  },

  async flushOfflineQueue(token: string): Promise<SyncSnapshot | null> {
    const queue = readOfflineQueue();
    if (queue.length === 0) return null;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return null;

    // Merge queued deltas cleanly
    const combined: SyncPushDelta = {
      preferences: {},
      conversations: [],
      messagesByConv: {},
      tasks: [],
    };

    for (const item of queue) {
      if (item.preferences) {
        combined.preferences = { ...combined.preferences, ...item.preferences };
      }
      if (Array.isArray(item.conversations)) {
        combined.conversations!.push(...item.conversations);
      }
      if (item.messagesByConv) {
        for (const [k, v] of Object.entries(item.messagesByConv)) {
          combined.messagesByConv![k] = [...(combined.messagesByConv![k] || []), ...v];
        }
      }
      if (Array.isArray(item.tasks)) {
        combined.tasks!.push(...item.tasks);
      }
    }

    const res = await fetch('/api/sync/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        deviceId: getOrCreateDeviceId(),
        platform: detectClientPlatform(),
        ...combined,
      }),
    });

    if (res.ok) {
      writeOfflineQueue([]);
      return res.json();
    }
    return null;
  },

  async revokeDevice(token: string, deviceId: string): Promise<boolean> {
    const res = await fetch(`/api/sync/devices/${encodeURIComponent(deviceId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok;
  },

  subscribeToSyncStream(
    token: string,
    onEvent: (event: { syncVersion?: number; sourceDeviceId?: string; sourcePlatform?: string; updatedAt?: string }) => void,
    signal: AbortSignal
  ) {
    (async () => {
      try {
        const res = await fetch('/api/sync/stream', {
          headers: { Authorization: `Bearer ${token}` },
          signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const lines = frame.split('\n');
            let eventType = '';
            let dataStr = '';
            for (const line of lines) {
              if (line.startsWith('event:')) eventType = line.slice(6).trim();
              else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (eventType === 'sync_update' && dataStr) {
              try {
                const payload = JSON.parse(dataStr);
                if (payload.sourceDeviceId !== getOrCreateDeviceId()) {
                  onEvent(payload);
                }
              } catch {
                // Ignore parse glitch
              }
            }
          }
        }
      } catch {
        // Ignore abort / reconnect
      }
    })();
  },
};

// Frontend Client & Live SSE Subscription for the Authenticated Android Phone Companion Bridge

export interface CompanionPermissionsClient {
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

export interface CompanionTelemetryClient {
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

export interface CompanionNotificationClient {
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

export interface CompanionSafeActionClient {
  id: string;
  deviceId: string;
  actionType: 'dismiss_notification' | 'open_app' | 'find_phone' | 'sync_reminder' | 'clipboard_sync' | 'sync_file';
  targetId: string;
  label: string;
  approvedByUser: boolean;
  status: 'pending' | 'delivered' | 'completed' | 'rejected' | 'expired';
  createdAt: string;
  updatedAt: string;
  resultMessage: string | null;
}

export interface CompanionSharedFileClient {
  id: string;
  deviceId: string;
  deviceName: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  direction: 'phone_to_pc' | 'pc_to_phone';
  createdAt: string;
}

export interface PairedDeviceClient {
  id: string;
  deviceName: string;
  deviceModel: string;
  androidVersion: string;
  platform: 'android_native' | 'android_web_bridge';
  pairedAt: string;
  lastSeenAt: string;
  lastDisconnectedAt?: string | null;
  wsConnected?: boolean;
  connected: boolean;
  permissions: CompanionPermissionsClient;
  telemetry: CompanionTelemetryClient | null;
}

export interface CompanionDashboardSnapshot {
  devices: PairedDeviceClient[];
  notifications: CompanionNotificationClient[];
  actions: CompanionSafeActionClient[];
  sharedFiles?: CompanionSharedFileClient[];
  serverTime: string;
}

export const phoneCompanionApi = {
  async getSnapshot(): Promise<CompanionDashboardSnapshot> {
    const res = await fetch('/api/companion/snapshot', { credentials: 'include' });
    if (!res.ok) throw new Error(`Failed to fetch phone companion status (HTTP ${res.status})`);
    return (await res.json()) as CompanionDashboardSnapshot;
  },

  async createPairingCode(): Promise<{ code: string; expiresAt: string; ttlSeconds: number }> {
    const res = await fetch('/api/companion/pair/init', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Could not create pairing code (HTTP ${res.status})`);
    }
    return await res.json();
  },

  async completePairing(payload: {
    code: string;
    deviceName: string;
    deviceModel?: string;
    androidVersion?: string;
    platform?: 'android_native' | 'android_web_bridge';
    permissions: CompanionPermissionsClient;
  }): Promise<{ device: PairedDeviceClient; deviceToken: string }> {
    const res = await fetch('/api/companion/pair/complete', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Pairing failed (HTTP ${res.status})`);
    }
    return await res.json();
  },

  async pushTelemetry(
    deviceToken: string,
    payload: Partial<CompanionTelemetryClient> & { permissions?: Partial<CompanionPermissionsClient> }
  ): Promise<{ device: PairedDeviceClient }> {
    const res = await fetch('/api/companion/telemetry', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${deviceToken}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Telemetry sync failed (HTTP ${res.status})`);
    }
    return await res.json();
  },

  async pushNotification(
    deviceToken: string,
    payload: {
      kind: 'call' | 'message' | 'system';
      appName: string;
      packageName?: string;
      sender: string;
      callerNumber?: string;
      title?: string;
      body?: string;
      canDismiss?: boolean;
    }
  ): Promise<{ notification: CompanionNotificationClient }> {
    const res = await fetch('/api/companion/notifications', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${deviceToken}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Notification push failed (HTTP ${res.status})`);
    }
    return await res.json();
  },

  async queueSafeAction(payload: {
    deviceId: string;
    actionType: 'dismiss_notification' | 'open_app' | 'find_phone' | 'sync_reminder' | 'clipboard_sync' | 'sync_file';
    targetId: string;
    label: string;
    approvedByUser: boolean;
  }): Promise<{ action: CompanionSafeActionClient }> {
    const res = await fetch('/api/companion/actions', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Action request failed (HTTP ${res.status})`);
    }
    return await res.json();
  },

  async shareFileFromPc(payload: {
    deviceId: string;
    name: string;
    mimeType: string;
    dataBase64: string;
  }): Promise<{ file: CompanionSharedFileClient }> {
    const res = await fetch('/api/companion/files', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, direction: 'pc_to_phone' }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `File share failed (HTTP ${res.status})`);
    }
    return await res.json();
  },

  async shareFileFromPhone(
    deviceToken: string,
    payload: {
      name: string;
      mimeType: string;
      dataBase64: string;
    }
  ): Promise<{ file: CompanionSharedFileClient }> {
    const res = await fetch('/api/companion/files', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${deviceToken}`,
      },
      body: JSON.stringify({ ...payload, direction: 'phone_to_pc' }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Phone file upload failed (HTTP ${res.status})`);
    }
    return await res.json();
  },

  async listFilesForPhone(deviceToken: string): Promise<{ files: CompanionSharedFileClient[] }> {
    const res = await fetch('/api/companion/files', {
      headers: { Authorization: `Bearer ${deviceToken}` },
    });
    if (!res.ok) throw new Error(`File list fetch failed (HTTP ${res.status})`);
    return await res.json();
  },

  async deleteSharedFile(fileId: string): Promise<void> {
    const res = await fetch(`/api/companion/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Delete failed (HTTP ${res.status})`);
    }
  },

  async pollPendingActions(deviceToken: string): Promise<{ actions: CompanionSafeActionClient[] }> {
    const res = await fetch('/api/companion/actions/pending', {
      headers: { Authorization: `Bearer ${deviceToken}` },
    });
    if (!res.ok) throw new Error(`Action poll failed (HTTP ${res.status})`);
    return await res.json();
  },

  async ackAction(
    deviceToken: string,
    actionId: string,
    status: 'completed' | 'rejected',
    resultMessage?: string
  ): Promise<void> {
    await fetch(`/api/companion/actions/${encodeURIComponent(actionId)}/ack`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${deviceToken}`,
      },
      body: JSON.stringify({ status, resultMessage }),
    });
  },

  async unpairDevice(deviceId: string): Promise<void> {
    const res = await fetch(`/api/companion/devices/${encodeURIComponent(deviceId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Unpair failed (HTTP ${res.status})`);
    }
  },

  subscribeEvents(handlers: {
    onSnapshot?: (snapshot: CompanionDashboardSnapshot) => void;
    onTelemetry?: (device: PairedDeviceClient) => void;
    onNotification?: (notification: CompanionNotificationClient, deviceName: string) => void;
    onActionUpdated?: (action: CompanionSafeActionClient) => void;
    onFileShared?: (file: CompanionSharedFileClient) => void;
    onError?: () => void;
  }): () => void {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
      return () => {};
    }
    const es = new EventSource('/api/companion/events');
    es.addEventListener('snapshot', (ev) => {
      try {
        handlers.onSnapshot?.(JSON.parse((ev as MessageEvent).data));
      } catch {}
    });
    es.addEventListener('device:telemetry', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data);
        if (parsed?.device) handlers.onTelemetry?.(parsed.device);
      } catch {}
    });
    es.addEventListener('notification:new', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data);
        if (parsed?.notification) {
          handlers.onNotification?.(parsed.notification, parsed.deviceName || 'Android Phone');
        }
      } catch {}
    });
    es.addEventListener('action:updated', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data);
        if (parsed?.action) handlers.onActionUpdated?.(parsed.action);
      } catch {}
    });
    es.addEventListener('file:shared', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data);
        if (parsed?.file) handlers.onFileShared?.(parsed.file);
      } catch {}
    });
    es.onerror = () => {
      handlers.onError?.();
    };
    return () => {
      es.close();
    };
  },
};

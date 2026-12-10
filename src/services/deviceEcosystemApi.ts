import type {
  LaptopSafeActionRecord,
  UniversalConnectivityOverview,
} from '../types/database';

async function apiJson<T>(url: string, idToken?: string | null, googleAccessToken?: string | null, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    ...(googleAccessToken ? { 'X-Google-Access-Token': googleAccessToken } : {}),
    ...((init.headers as Record<string, string>) || {}),
  };
  const res = await fetch(url, { ...init, headers, credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const deviceEcosystemApi = {
  getOverview(idToken?: string | null, googleAccessToken?: string | null): Promise<UniversalConnectivityOverview> {
    return apiJson('/api/devices/overview', idToken, googleAccessToken);
  },

  initLaptopPairing(idToken: string): Promise<{ code: string; expiresAt: string; ttlSeconds: number }> {
    return apiJson('/api/devices/laptop/pair/init', idToken, null, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  queueLaptopAction(
    idToken: string,
    payload: {
      deviceId: string;
      actionType: LaptopSafeActionRecord['actionType'];
      targetId: string;
      label: string;
      approvedByUser: boolean;
    }
  ): Promise<{ action: LaptopSafeActionRecord }> {
    return apiJson('/api/devices/laptop/actions', idToken, null, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  unpairLaptop(idToken: string, deviceId: string): Promise<{ unpaired: boolean }> {
    return apiJson(`/api/devices/laptop/${encodeURIComponent(deviceId)}`, idToken, null, {
      method: 'DELETE',
    });
  },

  emergencyDisconnect(idToken: string): Promise<{
    disconnected: boolean;
    laptopsRevoked: number;
    phonesRevoked: number;
    socketsClosed: number;
  }> {
    return apiJson('/api/devices/emergency-disconnect', idToken, null, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  async connectDashboardWebSocket(
    idToken: string,
    onEvent: (event: { type: string; [key: string]: any }) => void,
    onStateChange?: (connected: boolean) => void
  ): Promise<() => void> {
    if (typeof window === 'undefined') return () => {};
    let closedByCaller = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = async () => {
      if (closedByCaller) return;
      try {
        const { ticket } = await apiJson<{ ticket: string; expiresAt: string }>(
          '/api/devices/ws-ticket',
          idToken,
          null,
          { method: 'POST', body: JSON.stringify({}) }
        );
        if (closedByCaller) return;
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${proto}//${window.location.host}/api/device-ws?role=dashboard&ticket=${encodeURIComponent(ticket)}`);

        ws.onopen = () => {
          onStateChange?.(true);
          if (pingTimer) window.clearInterval(pingTimer);
          pingTimer = window.setInterval(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25000);
        };

        ws.onmessage = (ev) => {
          try {
            const parsed = JSON.parse(String(ev.data || '{}'));
            onEvent(parsed);
          } catch {}
        };

        ws.onclose = () => {
          onStateChange?.(false);
          if (pingTimer) {
            window.clearInterval(pingTimer);
            pingTimer = null;
          }
          if (!closedByCaller) {
            reconnectTimer = window.setTimeout(connect, 5000);
          }
        };
      } catch {
        onStateChange?.(false);
        if (!closedByCaller) {
          reconnectTimer = window.setTimeout(connect, 8000);
        }
      }
    };

    await connect();

    return () => {
      closedByCaller = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      try {
        ws?.close(1000, 'Unsubscribed');
      } catch {}
    };
  },
};

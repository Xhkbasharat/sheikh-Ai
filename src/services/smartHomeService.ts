import { validatePublicHttpUrl } from './promptInjectionGuard.ts';
import type { SmartHomeEntity, SmartHomeStatus } from '../types/database.ts';

interface HomeAssistantSession {
  baseUrl: string;
  token: string;
  connectedAt: string;
}

// Ephemeral in-memory session cache only (never persisted to disk or .env)
const smartHomeSessions = new Map<string, HomeAssistantSession>();

const SAFETY_SENSITIVE_DOMAINS = new Set(['lock', 'alarm_control_panel', 'cover', 'valve']);

function isSafetySensitiveEntity(entityId: string, friendlyName: string): boolean {
  const domain = entityId.split('.')[0] || '';
  if (SAFETY_SENSITIVE_DOMAINS.has(domain)) return true;
  return /\b(lock|alarm|garage|door|gate|oven|heater|security|siren)\b/i.test(friendlyName);
}

function inferRoom(entityId: string, attributes: Record<string, any>): string {
  if (typeof attributes.area === 'string' && attributes.area.trim()) return attributes.area.trim();
  const name = String(attributes.friendly_name || entityId);
  const match = name.match(/^(Living Room|Bedroom|Kitchen|Office|Study|Garage|Hallway|Bathroom|Garden|Studio|Entrance)\b/i);
  if (match) return match[1];
  return 'General';
}

export function disconnectSmartHome(sessionKey: string) {
  smartHomeSessions.delete(sessionKey);
  return { disconnected: true };
}

export async function connectSmartHomeSession(
  sessionKey: string,
  params: { baseUrl: string; accessToken: string }
): Promise<SmartHomeStatus> {
  const parsed = validatePublicHttpUrl(params.baseUrl.trim());
  const cleanBase = parsed.origin;
  const token = String(params.accessToken || '').trim();
  if (!token || token.length < 10) {
    throw new Error('A valid Home Assistant Long-Lived Access Token is required.');
  }

  const cfgRes = await fetch(`${cleanBase}/api/config`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(8000),
  });

  if (!cfgRes.ok) {
    throw new Error(`Home Assistant returned HTTP ${cfgRes.status}. Verify base URL and Long-Lived Access Token.`);
  }

  smartHomeSessions.set(sessionKey, {
    baseUrl: cleanBase,
    token,
    connectedAt: new Date().toISOString(),
  });

  return getSmartHomeStatus(sessionKey);
}

export async function getSmartHomeStatus(sessionKey: string): Promise<SmartHomeStatus> {
  const sess = smartHomeSessions.get(sessionKey);
  if (!sess) {
    return {
      configured: false,
      connected: false,
      baseUrl: null,
      locationName: null,
      version: null,
      entityCount: 0,
      entities: [],
      setupInstruction:
        'Connect an authorized Home Assistant instance by entering your HTTPS Home Assistant Base URL and Long-Lived Access Token. Credentials stay strictly in server RAM for your active session.',
    };
  }

  try {
    const [cfgRes, statesRes] = await Promise.all([
      fetch(`${sess.baseUrl}/api/config`, {
        headers: { Authorization: `Bearer ${sess.token}` },
        signal: AbortSignal.timeout(8000),
      }),
      fetch(`${sess.baseUrl}/api/states`, {
        headers: { Authorization: `Bearer ${sess.token}` },
        signal: AbortSignal.timeout(8000),
      }),
    ]);

    if (!cfgRes.ok || !statesRes.ok) {
      return {
        configured: true,
        connected: false,
        baseUrl: sess.baseUrl,
        entityCount: 0,
        entities: [],
        error: `Home Assistant hub unreachable or token rejected (HTTP ${statesRes.status || cfgRes.status}).`,
        setupInstruction: 'Verify your Home Assistant URL is reachable from the cloud runtime and the token is valid.',
      };
    }

    const cfg = await cfgRes.json();
    const rawStates = (await statesRes.json()) as Array<Record<string, any>>;

    const supportedDomains = new Set([
      'light',
      'switch',
      'climate',
      'lock',
      'alarm_control_panel',
      'scene',
      'fan',
      'media_player',
      'cover',
      'sensor',
    ]);

    const entities: SmartHomeEntity[] = rawStates
      .filter((s) => supportedDomains.has(String(s.entity_id || '').split('.')[0]))
      .slice(0, 120)
      .map((s) => {
        const entityId = String(s.entity_id);
        const domain = entityId.split('.')[0];
        const attrs = (s.attributes || {}) as Record<string, any>;
        const name = String(attrs.friendly_name || entityId);
        return {
          entityId,
          domain,
          name,
          room: inferRoom(entityId, attrs),
          state: String(s.state || 'unknown'),
          attributes: attrs,
          safetySensitive: isSafetySensitiveEntity(entityId, name),
          lastChanged: s.last_changed ? String(s.last_changed) : undefined,
        };
      });

    return {
      configured: true,
      connected: true,
      baseUrl: sess.baseUrl,
      locationName: String(cfg.location_name || 'Authorized Home'),
      version: String(cfg.version || 'Home Assistant'),
      entityCount: entities.length,
      entities,
      setupInstruction: 'Connected to authorized Home Assistant REST API.',
    };
  } catch (err: any) {
    return {
      configured: true,
      connected: false,
      baseUrl: sess.baseUrl,
      entityCount: 0,
      entities: [],
      error: err?.message || 'Unable to query Home Assistant REST API.',
      setupInstruction: 'Check your Home Assistant URL accessibility or reconnect session.',
    };
  }
}

export async function invokeSmartHomeService(
  sessionKey: string,
  params: {
    entityId: string;
    service: string;
    domain?: string;
    serviceData?: Record<string, unknown>;
    confirmSafetyAction?: boolean;
  }
): Promise<{ executed: boolean; requiresConfirmation?: boolean; warning?: string; updatedState?: unknown }> {
  const sess = smartHomeSessions.get(sessionKey);
  if (!sess) {
    throw new Error('Smart Home is not connected. Connect a Home Assistant hub first.');
  }

  const entityId = String(params.entityId || '').trim();
  if (!entityId.includes('.')) throw new Error('Valid entityId (e.g., light.desk) is required.');
  const domain = String(params.domain || entityId.split('.')[0]).trim();
  const service = String(params.service || 'toggle').trim();

  if (!/^[a-z0-9_]+$/.test(domain) || !/^[a-z0-9_]+$/.test(service)) {
    throw new Error('Invalid Home Assistant domain or service name.');
  }

  if (isSafetySensitiveEntity(entityId, entityId) && !params.confirmSafetyAction) {
    return {
      executed: false,
      requiresConfirmation: true,
      warning: `Safety-sensitive device action (${domain}.${service} on ${entityId}) requires explicit user confirmation.`,
    };
  }

  const res = await fetch(`${sess.baseUrl}/api/services/${domain}/${service}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sess.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      entity_id: entityId,
      ...(params.serviceData || {}),
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    throw new Error(`Home Assistant service call failed with HTTP ${res.status}.`);
  }

  const updatedState = await res.json().catch(() => ({}));
  return {
    executed: true,
    updatedState,
  };
}

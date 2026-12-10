import React, { useEffect, useState } from 'react';
import {
  Home,
  Power,
  Lightbulb,
  Lock,
  Thermometer,
  RefreshCw,
  ShieldAlert,
  Unplug,
} from 'lucide-react';
import type { AIExpressionMood, SmartHomeEntity, SmartHomeStatus, ThemePresetId } from '../types/database';
import { osModulesApi } from '../services/osModulesApi';
import { audioService } from '../services/audio';
import { ConfirmActionModal } from '../components/ConfirmActionModal';
import { EnvironmentIntelCard } from '../components/EnvironmentIntelCard';

interface SmartHomeViewProps {
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
  onApplyAdaptiveMode?: (recommendation: {
    themePreset: ThemePresetId;
    aiMood: AIExpressionMood;
    coreBrightness: number;
    rationale: string;
  }) => void;
}

export const SmartHomeView: React.FC<SmartHomeViewProps> = ({ onNotify, onApplyAdaptiveMode }) => {
  const [status, setStatus] = useState<SmartHomeStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [baseUrl, setBaseUrl] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<string>('ALL');
  const [error, setError] = useState<string | null>(null);

  const [pendingSafetyAction, setPendingSafetyAction] = useState<{
    entity: SmartHomeEntity;
    service: string;
    warning: string;
  } | null>(null);
  const [executingSafety, setExecutingSafety] = useState(false);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const s = await osModulesApi.getSmartHomeStatus();
      setStatus(s);
    } catch (err: any) {
      setError(err?.message || 'Unable to check Smart Home status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!baseUrl.trim() || !accessToken.trim()) return;
    setConnecting(true);
    setError(null);
    audioService.playActivate();
    try {
      const res = await osModulesApi.connectSmartHome(baseUrl.trim(), accessToken.trim());
      setStatus(res);
      setAccessToken('');
      audioService.playSuccess();
      onNotify?.('Home Assistant Connected', `Loaded ${res.entityCount} real entities.`, 'success');
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to Home Assistant instance.');
      audioService.playAlert();
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    await osModulesApi.disconnectSmartHome().catch(() => {});
    audioService.playDeactivate();
    await loadStatus();
  };

  const triggerEntityAction = async (entity: SmartHomeEntity, service: string, confirmed = false) => {
    setError(null);
    try {
      const res = await osModulesApi.invokeSmartHomeAction({
        entityId: entity.entityId,
        domain: entity.domain,
        service,
        confirmSafetyAction: confirmed,
      });
      if (res.requiresConfirmation && !confirmed) {
        setPendingSafetyAction({
          entity,
          service,
          warning: res.warning || `Safety-sensitive command "${entity.domain}.${service}" requires confirmation.`,
        });
        return;
      }
      audioService.playSuccess();
      onNotify?.('Device Command Sent', `${entity.name} -> ${service}`, 'success');
      await loadStatus();
    } catch (err: any) {
      setError(err?.message || 'Device command failed.');
      audioService.playAlert();
    }
  };

  const rooms = status?.entities
    ? ['ALL', ...Array.from(new Set(status.entities.map((e) => e.room || 'General')))]
    : ['ALL'];

  const visibleEntities = (status?.entities || []).filter((e) =>
    selectedRoom === 'ALL' ? true : (e.room || 'General') === selectedRoom
  );

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      <div className="titanium-panel p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)] shrink-0">
            <Home size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-[var(--sheikh-text-strong)]">Smart Home & IoT Control</h2>
            <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
              Connects to your real Home Assistant instance over HTTPS with in-memory session credentials and safety gates for locks & alarms.
            </p>
          </div>
        </div>
        {status?.connected && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadStatus}
              className="px-3 py-2 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs font-mono text-[var(--sheikh-text)] flex items-center gap-1.5"
            >
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              className="px-3 py-2 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs font-mono text-rose-300 flex items-center gap-1.5"
            >
              <Unplug size={13} />
              <span>Disconnect</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">{error}</div>
      )}

      <EnvironmentIntelCard onApplyAdaptiveMode={onApplyAdaptiveMode} />

      {loading && !status ? (
        <div className="titanium-panel p-10 rounded-2xl text-center text-xs font-mono text-[var(--sheikh-text-muted)]">
          Checking Home Assistant bridge status...
        </div>
      ) : !status?.connected ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleConnect} className="titanium-panel p-6 rounded-2xl space-y-4 text-xs">
            <div className="pb-2 border-b border-[var(--sheikh-border)]">
              <h3 className="text-sm font-bold text-[var(--sheikh-text-strong)]">Connect Home Assistant Instance</h3>
              <p className="text-[var(--sheikh-text-muted)] mt-0.5">
                Credentials remain strictly in server session RAM and are never written to disk or `.env`.
              </p>
            </div>
            <div>
              <label className="block font-mono text-[11px] text-[var(--sheikh-text-muted)] mb-1">
                Home Assistant URL
              </label>
              <input
                type="url"
                required
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://home.example.com:8123"
                className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-lg p-2.5 text-[var(--sheikh-text-strong)] outline-hidden"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] text-[var(--sheikh-text-muted)] mb-1">
                Long-Lived Access Token
              </label>
              <input
                type="password"
                required
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="eyJhbGciOiJIUzI1NiIs..."
                className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-lg p-2.5 font-mono text-[var(--sheikh-text-strong)] outline-hidden"
              />
            </div>
            <button
              type="submit"
              disabled={connecting || !baseUrl.trim() || !accessToken.trim()}
              className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] hover:opacity-90 disabled:opacity-40 text-slate-950 font-semibold font-mono"
            >
              {connecting ? 'Connecting...' : 'Connect Real Home Assistant Hub'}
            </button>
          </form>

          <div className="titanium-panel p-6 rounded-2xl space-y-3 text-xs">
            <div className="flex items-center gap-2 text-amber-300 font-semibold">
              <ShieldAlert size={16} />
              <span>Honest IoT Readiness Policy</span>
            </div>
            <p className="text-[var(--sheikh-text)] leading-relaxed">{status?.setupInstruction}</p>
            <div className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] font-mono text-[11px] text-[var(--sheikh-text-muted)] space-y-1">
              <div>• No simulated rooms or fake IoT switches are fabricated.</div>
              <div>• SSRF protection blocks link-local metadata endpoints.</div>
              <div>• Locks, alarms, valves, and garage covers require explicit modal confirmation.</div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="titanium-panel p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <span className="font-semibold text-[var(--sheikh-text-strong)]">
                {status.locationName || 'Connected Home Hub'}
              </span>{' '}
              <span className="font-mono text-[var(--sheikh-text-muted)]">
                · HA v{status.version || 'Live'} · {status.entityCount} entities
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {rooms.map((rm) => (
                <button
                  key={rm}
                  type="button"
                  onClick={() => setSelectedRoom(rm)}
                  className={`px-2.5 py-1 rounded-lg font-mono text-[11px] border ${
                    selectedRoom === rm
                      ? 'bg-[var(--sheikh-accent)]/15 border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)]'
                      : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)]'
                  }`}
                >
                  {rm}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleEntities.map((ent) => (
              <div
                key={ent.entityId}
                className="titanium-panel p-4 rounded-xl flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)]">
                      {ent.domain} · {ent.room}
                    </div>
                    <div className="text-sm font-semibold text-[var(--sheikh-text-strong)] truncate">{ent.name}</div>
                    <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)] truncate">{ent.entityId}</div>
                  </div>
                  <span className="p-2 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[var(--sheikh-accent)] shrink-0">
                    {ent.domain === 'lock' ? (
                      <Lock size={15} />
                    ) : ent.domain === 'climate' ? (
                      <Thermometer size={15} />
                    ) : ent.domain === 'light' ? (
                      <Lightbulb size={15} />
                    ) : (
                      <Power size={15} />
                    )}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[var(--sheikh-border)] text-xs">
                  <span className="font-mono text-[11px] uppercase text-[var(--sheikh-text)]">
                    State: <strong>{ent.state}</strong>
                  </span>
                  <div className="flex items-center gap-1.5">
                    {ent.domain === 'lock' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => triggerEntityAction(ent, 'lock')}
                          className="px-2.5 py-1 rounded bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[11px] font-mono"
                        >
                          Lock
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerEntityAction(ent, 'unlock')}
                          className="px-2.5 py-1 rounded bg-amber-950/40 border border-amber-500/40 text-amber-300 text-[11px] font-mono"
                        >
                          Unlock
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          triggerEntityAction(
                            ent,
                            ent.domain === 'scene' || ent.domain === 'script' ? 'turn_on' : 'toggle'
                          )
                        }
                        className="px-3 py-1 rounded bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] text-[11px] font-mono hover:bg-[var(--sheikh-accent)]/25"
                      >
                        {ent.domain === 'scene' ? 'Activate' : 'Toggle'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmActionModal
        isOpen={Boolean(pendingSafetyAction)}
        title={`Confirm ${pendingSafetyAction?.entity.name || 'Device'} Action`}
        description={pendingSafetyAction?.warning || 'Confirm safety-sensitive Home Assistant command.'}
        impactSummary={
          pendingSafetyAction
            ? `Entity: ${pendingSafetyAction.entity.entityId}\nService: ${pendingSafetyAction.entity.domain}.${pendingSafetyAction.service}`
            : undefined
        }
        confirmLabel="Execute Verified Command"
        danger
        isProcessing={executingSafety}
        onCancel={() => setPendingSafetyAction(null)}
        onConfirm={async () => {
          if (!pendingSafetyAction) return;
          setExecutingSafety(true);
          await triggerEntityAction(pendingSafetyAction.entity, pendingSafetyAction.service, true);
          setExecutingSafety(false);
          setPendingSafetyAction(null);
        }}
      />
    </div>
  );
};

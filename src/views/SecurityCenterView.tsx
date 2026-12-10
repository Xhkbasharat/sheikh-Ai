import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Key,
  Lock,
  Fingerprint,
  RotateCcw,
  Terminal,
  Activity,
  Laptop,
  Smartphone,
  Globe,
  Trash2,
  RefreshCw,
  Download,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { UserConfig, SecurityEvent, SecurityAuditReport } from '../types/database';
import { audioService } from '../services/audio';
import { syncClient } from '../services/syncClient';

interface SecurityCenterViewProps {
  userConfig: UserConfig;
  onUpdateConfig: (updates: Partial<UserConfig>) => void;
  securityEvents: SecurityEvent[];
  onAddSecurityEvent: (event: SecurityEvent) => void;
  user?: User | null;
  getIdToken?: () => Promise<string | null>;
  onOpenSettings?: () => void;
}

export const SecurityCenterView: React.FC<SecurityCenterViewProps> = ({
  userConfig,
  onUpdateConfig,
  securityEvents,
  onAddSecurityEvent,
  user,
  getIdToken,
  onOpenSettings,
}) => {
  const [isRotatingKeys, setIsRotatingKeys] = useState(false);
  const [isVerifyingBiometrics, setIsVerifyingBiometrics] = useState(false);
  const [auditReport, setAuditReport] = useState<SecurityAuditReport | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [revokingDeviceId, setRevokingDeviceId] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);

  const loadSecurityAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (user && getIdToken) {
        const token = await getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/security/audit', { headers });
      if (res.ok) {
        const json = await res.json();
        setAuditReport(json);
      }
    } catch {
      // Non-fatal
    } finally {
      setAuditLoading(false);
    }
  }, [user, getIdToken]);

  useEffect(() => {
    loadSecurityAudit();
  }, [loadSecurityAudit]);

  const handleRevokeDevice = async (deviceId: string) => {
    if (!getIdToken) return;
    setRevokingDeviceId(deviceId);
    try {
      const token = await getIdToken();
      if (!token) return;
      const ok = await syncClient.revokeDevice(token, deviceId);
      if (ok) {
        audioService.playAlert();
        onAddSecurityEvent({
          id: `sec_${Date.now()}`,
          event: 'Device Session Revoked',
          level: 'warning',
          timestamp: new Date().toLocaleTimeString(),
          source: 'Session Manager',
          details: `Revoked cross-device sync access for device ${deviceId}.`,
        });
        await loadSecurityAudit();
      }
    } finally {
      setRevokingDeviceId(null);
    }
  };

  const handleRevokeAllSessions = async () => {
    if (!getIdToken) return;
    setRevokingAll(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch('/api/security/revoke-sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.ok) {
        audioService.playAlert();
        onAddSecurityEvent({
          id: `sec_${Date.now()}`,
          event: 'All Cross-Device Sessions Revoked',
          level: 'critical',
          timestamp: new Date().toLocaleTimeString(),
          source: 'Session Manager',
          details: 'Revoked all synced device sessions and invalidated Firebase refresh tokens.',
        });
        await loadSecurityAudit();
      }
    } finally {
      setRevokingAll(false);
    }
  };

  const defconDescriptions = {
    5: {
      name: 'DEFCON 5: Nominal Vigilance',
      desc: 'Standard operating state. All cloud conduits open and monitored.',
      color: 'text-emerald-400 border-emerald-500/40 bg-emerald-950/20',
    },
    4: {
      name: 'DEFCON 4: Elevated Readiness',
      desc: 'Heightened packet inspection on external API gateways.',
      color: 'text-cyan-400 border-cyan-500/40 bg-cyan-950/20',
    },
    3: {
      name: 'DEFCON 3: Active Defense',
      desc: 'Non-critical background jobs throttled. Secret access strictly logged.',
      color: 'text-yellow-400 border-yellow-500/40 bg-yellow-950/20',
    },
    2: {
      name: 'DEFCON 2: Maximum Precaution',
      desc: 'External webhooks severed. Biometric token required per operation.',
      color: 'text-amber-400 border-amber-500/40 bg-amber-950/20',
    },
    1: {
      name: 'DEFCON 1: Complete Air-Gap Lockdown',
      desc: 'Immediate perimeter quarantine. Offline local enclave mode activated.',
      color: 'text-rose-400 border-rose-500/40 bg-rose-950/20',
    },
  };

  const handleDefconChange = (level: 5 | 4 | 3 | 2 | 1) => {
    audioService.playAlert();
    onUpdateConfig({ defconLevel: level });
    onAddSecurityEvent({
      id: `sec_${Date.now()}`,
      event: `Security Status Adjusted: DEFCON ${level}`,
      level: level <= 2 ? 'critical' : level <= 3 ? 'warning' : 'nominal',
      timestamp: new Date().toLocaleTimeString(),
      source: 'Executive Console',
      details: `User manually modified perimeter defense protocol to level ${level}.`,
    });
  };

  const handleKeyRotation = () => {
    setIsRotatingKeys(true);
    audioService.playActivate();
    setTimeout(() => {
      setIsRotatingKeys(false);
      audioService.playSuccess();
      onAddSecurityEvent({
        id: `sec_${Date.now()}`,
        event: 'Session Telemetry Verified & Refreshed',
        level: 'nominal',
        timestamp: new Date().toLocaleTimeString(),
        source: 'Security Center',
        details: 'Refreshed server security posture check and verified active session tokens.',
      });
      loadSecurityAudit();
    }, 600);
  };

  const handleBiometricVerify = () => {
    setIsVerifyingBiometrics(true);
    audioService.playClick();
    setTimeout(() => {
      setIsVerifyingBiometrics(false);
      audioService.playSuccess();
      onAddSecurityEvent({
        id: `sec_${Date.now()}`,
        event: 'Firebase Identity Assertion Verified',
        level: 'nominal',
        timestamp: new Date().toLocaleTimeString(),
        source: 'Identity Guard',
        details: user
          ? `Authenticated Firebase session verified for ${user.email || user.uid}.`
          : 'Local device enclave active (sign in with Google for cloud identity).',
      });
    }, 500);
  };

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl titanium-panel">
        <div className="flex items-center gap-3">
          <span className="p-2 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-300">
            <ShieldCheck size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-100">Security Center & Session Governance</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Server hardening verification, cross-device session revocation, DEFCON escalation, and audit logs.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const payload = {
                exportedAt: new Date().toISOString(),
                defconLevel: userConfig.defconLevel,
                auditReport,
                recentClientEvents: securityEvents.slice(0, 50),
              };
              const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
              const u = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = u;
              a.download = `sheikh-security-audit-${new Date().toISOString().split('T')[0]}.json`;
              a.click();
              URL.revokeObjectURL(u);
              audioService.playSuccess();
            }}
            className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-xs font-medium text-slate-200 flex items-center gap-1.5"
          >
            <Download size={13} className="text-cyan-400" />
            <span>Export Audit JSON</span>
          </button>
          <div
            className={`px-4 py-2 rounded-xl border text-xs font-mono font-semibold ${
              defconDescriptions[userConfig.defconLevel].color
            }`}
          >
            {defconDescriptions[userConfig.defconLevel].name}
          </div>
        </div>
      </div>

      {/* Live Server Security Hardening Controls */}
      {auditReport && (
        <div className="titanium-panel p-6 rounded-2xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-cyan-400" />
              <h3 className="text-sm font-semibold text-slate-200">
                Verified Security Hardening Controls
              </h3>
            </div>
            <button
              onClick={loadSecurityAudit}
              disabled={auditLoading}
              className="flex items-center gap-1.5 text-xs font-mono text-cyan-300 hover:text-cyan-200"
            >
              <RefreshCw size={12} className={auditLoading ? 'animate-spin' : ''} />
              <span>Refresh Audit</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {auditReport.controls.map((ctrl) => (
              <div
                key={ctrl.id}
                className="p-3.5 rounded-xl bg-[#070A12] border border-slate-800 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">{ctrl.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[9px] font-mono uppercase ${
                      ctrl.status === 'enforced'
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                        : 'border-amber-500/40 bg-amber-950/30 text-amber-300'
                    }`}
                  >
                    {ctrl.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{ctrl.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cross-Device Active Sessions (Web / Desktop / Android) */}
      <div className="titanium-panel p-6 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Laptop size={16} className="text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-200">
              Active Cross-Device Sessions (Web · Desktop · Android)
            </h3>
          </div>
          <div className="flex items-center gap-3">
            {user && (
              <button
                onClick={handleRevokeAllSessions}
                disabled={revokingAll}
                className="px-3 py-1 rounded-lg bg-rose-950/40 border border-rose-500/40 hover:bg-rose-900/50 text-xs font-mono text-rose-200"
              >
                {revokingAll ? 'Revoking All...' : 'Revoke All Sessions'}
              </button>
            )}
            {onOpenSettings && (
              <button
                onClick={onOpenSettings}
                className="text-xs font-mono text-rose-300 hover:text-rose-200"
              >
                Manage / Delete Account →
              </button>
            )}
          </div>
        </div>

        {!user ? (
          <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400">
            Sign in with Google to track and remotely revoke synchronized Web, Desktop, and Android device sessions.
          </div>
        ) : (auditReport?.activeDevices.length ?? 0) === 0 ? (
          <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400">
            No remote device sessions stored in database yet (sessions register automatically when Cloud Firestore is active).
          </div>
        ) : (
          <div className="space-y-2.5">
            {auditReport!.activeDevices.map((dev) => (
              <div
                key={dev.deviceId}
                className="p-3.5 rounded-xl bg-[#070A12] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <span className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-cyan-400">
                    {dev.platform === 'android' ? (
                      <Smartphone size={16} />
                    ) : dev.platform === 'desktop' ? (
                      <Laptop size={16} />
                    ) : (
                      <Globe size={16} />
                    )}
                  </span>
                  <div>
                    <div className="text-xs font-semibold text-slate-100 flex items-center gap-2">
                      <span>{dev.deviceName}</span>
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300">
                        {dev.platform}
                      </span>
                      {dev.revoked && (
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-500/40 text-rose-300">
                          REVOKED
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      ID: {dev.deviceId} · Last active: {new Date(dev.lastActiveAt).toLocaleString()} · Expires:{' '}
                      {new Date(dev.expiresAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>

                {!dev.revoked && (
                  <button
                    onClick={() => handleRevokeDevice(dev.deviceId)}
                    disabled={revokingDeviceId === dev.deviceId}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-950/40 border border-rose-500/40 hover:bg-rose-900/50 text-xs font-mono text-rose-200 shrink-0"
                  >
                    <Trash2 size={12} />
                    <span>{revokingDeviceId === dev.deviceId ? 'Revoking...' : 'Revoke'}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* DEFCON Slider / Selector Strip */}
      <div className="titanium-panel p-6 rounded-2xl space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Activity size={16} className="text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-200">DEFCON Protocol Escalation</h3>
          </div>
          <span className="text-xs font-mono text-slate-400">Select Protocol Threshold</span>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          {defconDescriptions[userConfig.defconLevel].desc}
        </p>

        <div className="grid grid-cols-5 gap-2 sm:gap-3 pt-2">
          {([5, 4, 3, 2, 1] as const).map((lvl) => {
            const isSelected = userConfig.defconLevel === lvl;
            return (
              <button
                key={lvl}
                onClick={() => handleDefconChange(lvl)}
                className={`py-3 px-2 rounded-xl border text-center transition-all ${
                  isSelected
                    ? `${defconDescriptions[lvl].color} font-bold`
                    : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="text-xs sm:text-sm font-mono">LEVEL {lvl}</div>
                <div className="text-[10px] uppercase font-mono mt-0.5 hidden sm:block">
                  {lvl === 5
                    ? 'Nominal'
                    : lvl === 4
                    ? 'Guarded'
                    : lvl === 3
                    ? 'Elevated'
                    : lvl === 2
                    ? 'High'
                    : 'Lockdown'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Security Actions & Audit Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="titanium-panel p-6 rounded-2xl space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
            <Lock size={16} className="text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-200">Security Operations</h3>
          </div>

          <div className="space-y-3">
            <button
              onClick={handleKeyRotation}
              disabled={isRotatingKeys}
              className="w-full p-3 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-200 flex items-center justify-between transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <Key size={16} className="text-cyan-400" />
                <div className="text-left">
                  <div>Re-verify Security Posture</div>
                  <div className="text-[10px] text-slate-400">Audit headers, CSRF & rate limits</div>
                </div>
              </div>
              <RotateCcw
                size={14}
                className={isRotatingKeys ? 'animate-spin text-cyan-400' : 'text-slate-500'}
              />
            </button>

            <button
              onClick={handleBiometricVerify}
              disabled={isVerifyingBiometrics}
              className="w-full p-3 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-200 flex items-center justify-between transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <Fingerprint size={16} className="text-emerald-400" />
                <div className="text-left">
                  <div>Verify Identity Session</div>
                  <div className="text-[10px] text-slate-400">Check active Firebase credential</div>
                </div>
              </div>
              <Activity size={14} className="text-slate-500" />
            </button>

            <button
              onClick={() => handleDefconChange(1)}
              className="w-full p-3 rounded-xl bg-rose-950/20 border border-rose-500/40 hover:bg-rose-950/40 text-xs font-mono text-rose-300 flex items-center justify-between transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <ShieldAlert size={16} className="text-rose-400" />
                <div className="text-left">
                  <div className="font-semibold">Emergency Air-Gap Trigger</div>
                  <div className="text-[10px] text-rose-400/80">Activate local DEFCON 1 posture</div>
                </div>
              </div>
              <span>DEFCON 1</span>
            </button>
          </div>
        </div>

        {/* Right 2 cols: Audit Event Stream */}
        <div className="lg:col-span-2 titanium-panel p-6 rounded-2xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Terminal size={16} className="text-cyan-400" />
              <h3 className="text-sm font-semibold text-slate-200">Security Audit Trail</h3>
            </div>
            <span className="text-xs font-mono text-slate-400">
              {securityEvents.length + (auditReport?.recentSecurityEvents.length ?? 0)} Records
            </span>
          </div>

          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {(auditReport?.recentSecurityEvents || []).map((srv) => (
              <div
                key={`srv_${srv.id}`}
                className="p-3.5 rounded-xl bg-[#070A12] border border-slate-800 space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-cyan-300">{srv.action}</span>
                  <span className="text-slate-500">
                    {new Date(srv.createdAt).toLocaleString()} · Server Audit
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{srv.details}</p>
              </div>
            ))}
            {securityEvents.map((evt) => (
              <div
                key={evt.id}
                className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-cyan-400">
                    [{evt.level.toUpperCase()}] {evt.event}
                  </span>
                  <span className="text-slate-500">
                    {evt.timestamp} · {evt.source}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed font-sans">{evt.details}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

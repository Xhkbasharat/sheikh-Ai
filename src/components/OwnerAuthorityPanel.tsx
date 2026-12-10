import React, { useState } from 'react';
import {
  KeyRound,
  Lock,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserCheck,
  Loader2,
  CheckCircle2,
  Ban,
  Radar,
} from 'lucide-react';
import {
  authorityApi,
  AuthorityStatusPayload,
  OwnerPermissionsMatrix,
} from '../services/authorityApi';
import type { CommandRiskAssessment } from '../types/database';

interface OwnerAuthorityPanelProps {
  status: AuthorityStatusPayload;
  onStatusChange: (next: AuthorityStatusPayload) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

const PERMISSION_ROWS: Array<{
  key: keyof OwnerPermissionsMatrix;
  label: string;
  desc: string;
  sensitive?: boolean;
}> = [
  { key: 'aiBehavior', label: 'AI Core & Reasoning', desc: 'Allow Gemini intelligence routing & analytical replies' },
  { key: 'voiceControl', label: 'Continuous Voice Control', desc: 'Voice commands, speech detection & spoken confirmations' },
  { key: 'microphoneAccess', label: 'Microphone Permission', desc: 'Allow microphone activation for live voice interaction' },
  { key: 'cameraAccess', label: 'Camera & Vision Access', desc: 'Allow local webcam preview, Vision Control & gestures' },
  { key: 'phoneCompanion', label: 'Android Phone Companion', desc: 'Allow paired phone telemetry, alerts & safe actions' },
  { key: 'memoryWrite', label: 'Memory Vault Writes', desc: 'Save preferences, decisions & episodic memories' },
  { key: 'automations', label: 'Background Automations', desc: 'Run approved reminders, monitors & scheduled jobs' },
  { key: 'notifications', label: 'Intelligent Notifications', desc: 'Deliver system, security, update & device status alerts' },
  { key: 'voiceNotifications', label: 'Voice Alerts Aloud', desc: 'Speak critical updates & disconnect warnings naturally' },
  {
    key: 'phoneCallingEnabled',
    label: 'Phone Calling (Confirm Required)',
    desc: 'Disabled by default; never dials without explicit owner confirmation',
    sensitive: true,
  },
  { key: 'selfImprovementAnalysis', label: 'Self-Improvement Advisor', desc: 'Analyze latency & errors to draft improvement proposals' },
  { key: 'softwareUpdatesEnabled', label: 'Self-Update Engine', desc: 'Prepare & apply owner-approved configuration/module updates' },
];

export const OwnerAuthorityPanel: React.FC<OwnerAuthorityPanelProps> = ({
  status,
  onStatusChange,
  onNotify,
}) => {
  const [passcodeInput, setPasscodeInput] = useState('');
  const [currentPasscodeInput, setCurrentPasscodeInput] = useState('');
  const [unlockPasscode, setUnlockPasscode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [riskCommandInput, setRiskCommandInput] = useState('');
  const [riskAssessment, setRiskAssessment] = useState<CommandRiskAssessment | null>(null);

  const handleEvaluateRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!riskCommandInput.trim()) return;
    setBusy('risk');
    try {
      const res = await authorityApi.assessRisk(riskCommandInput);
      setRiskAssessment(res.assessment);
    } catch (err: any) {
      onNotify?.('Risk Evaluation Failed', err?.message || 'Could not evaluate command risk.', 'alert');
    } finally {
      setBusy(null);
    }
  };

  const runAction = async (label: string, fn: () => Promise<{ status: AuthorityStatusPayload; message?: string }>) => {
    setBusy(label);
    try {
      const res = await fn();
      onStatusChange(res.status);
      onNotify?.('Owner Authority', res.message || `${label} completed, Sir.`, 'success');
    } catch (err: any) {
      onNotify?.('Authority Action Blocked', err?.message || 'Verification required.', 'alert');
    } finally {
      setBusy(null);
    }
  };

  const handleTogglePermission = async (key: keyof OwnerPermissionsMatrix, value: boolean) => {
    setBusy(`perm:${key}`);
    try {
      const res = await authorityApi.updatePermissions({ [key]: value });
      onStatusChange(res.status);
      onNotify?.('Permission Updated', `${key} set to ${value ? 'ENABLED' : 'DISABLED'}.`, 'info');
    } catch (err: any) {
      onNotify?.('Permission Blocked', err?.message || 'Unlock Owner Control Mode first.', 'alert');
    } finally {
      setBusy(null);
    }
  };

  const handleSetPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcodeInput.trim()) return;
    await runAction('Owner Passcode Update', async () => {
      const res = await authorityApi.setupPasscode(passcodeInput.trim(), currentPasscodeInput.trim() || undefined);
      setPasscodeInput('');
      setCurrentPasscodeInput('');
      return { status: res.status, message: 'Owner Master Passcode saved and session verified, Sir.' };
    });
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction('Unlock Owner Mode', async () => {
      const res = await authorityApi.unlock(unlockPasscode.trim() || undefined);
      setUnlockPasscode('');
      return { status: res.status, message: res.message };
    });
  };

  return (
    <div className="space-y-6">
      {/* Row 1: Owner Verification & System Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 titanium-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--sheikh-border)] pb-3">
            <div className="flex items-center gap-2">
              <UserCheck size={16} className="text-[var(--sheikh-accent)]" />
              <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                Owner Authentication &amp; Master Lock
              </h2>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-md border text-[10px] font-mono uppercase ${
                status.isOwnerVerified
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
              }`}
            >
              {status.isOwnerVerified ? 'Owner Verified' : status.passcodeConfigured ? 'Verification Required' : 'Setup Needed'}
            </span>
          </div>

          <div className="text-xs text-[var(--sheikh-text-muted)] space-y-1">
            <div>
              Owner Account:{' '}
              <span className="font-mono text-[var(--sheikh-text-strong)]">
                {status.ownerEmail || 'Local Owner Session'}
              </span>
            </div>
            <div>
              Active Passcode Protection:{' '}
              <span className="font-mono text-[var(--sheikh-text-strong)]">
                {status.passcodeConfigured ? 'Configured (scrypt hash)' : 'Not set yet'}
              </span>
            </div>
          </div>

          {status.passcodeConfigured && !status.isOwnerVerified && (
            <form onSubmit={handleUnlock} className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={unlockPasscode}
                onChange={(e) => setUnlockPasscode(e.target.value)}
                placeholder="Enter Master Passcode to unlock..."
                className="flex-1 rounded-xl bg-[var(--sheikh-surface-solid)] border border-amber-500/40 px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
              />
              <button
                type="submit"
                disabled={Boolean(busy)}
                className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                {busy === 'Unlock Owner Mode' ? <Loader2 size={13} className="animate-spin" /> : <Unlock size={13} />}
                <span>Verify Owner</span>
              </button>
            </form>
          )}

          <form onSubmit={handleSetPasscode} className="space-y-2.5 pt-2 border-t border-[var(--sheikh-border)]">
            <div className="text-[11px] font-mono uppercase text-[var(--sheikh-text-muted)] flex items-center gap-1.5">
              <KeyRound size={12} className="text-[var(--sheikh-accent)]" />
              <span>{status.passcodeConfigured ? 'Rotate Master Passcode' : 'Claim First-Run Owner Passcode'}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {status.passcodeConfigured && !status.isOwnerVerified && (
                <input
                  type="password"
                  value={currentPasscodeInput}
                  onChange={(e) => setCurrentPasscodeInput(e.target.value)}
                  placeholder="Current passcode"
                  className="rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
                />
              )}
              <input
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="New passcode (min 4 chars)"
                className="rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
              />
            </div>
            <button
              type="submit"
              disabled={passcodeInput.trim().length < 4 || Boolean(busy)}
              className="px-3.5 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {status.passcodeConfigured ? 'Update Passcode' : 'Set Owner Passcode'}
            </button>
          </form>
        </div>

        {/* Emergency Stop, Lock, Restart & Session Revocation */}
        <div className="lg:col-span-6 titanium-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--sheikh-border)] pb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert size={16} className="text-[var(--sheikh-accent)]" />
              <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                System Lock, Emergency Stop &amp; Sessions
              </h2>
            </div>
            <span className="text-[11px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
              v{status.currentVersion}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => runAction('Lock SHEIKH AI', () => authorityApi.lock())}
              className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-left space-y-1 transition-colors"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                <Lock size={14} />
                <span>Lock SHEIKH AI</span>
              </div>
              <p className="text-[11px] text-slate-300">
                Suspend commands &amp; require owner unlock immediately.
              </p>
            </button>

            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() =>
                runAction(status.emergencyStopped ? 'Resume Operations' : 'Emergency Stop', () =>
                  status.emergencyStopped ? authorityApi.resumeOperations() : authorityApi.emergencyStop('Owner console stop')
                )
              }
              className={`p-3 rounded-xl border text-left space-y-1 transition-colors ${
                status.emergencyStopped
                  ? 'border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20'
                  : 'border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20'
              }`}
            >
              <div
                className={`flex items-center gap-2 text-xs font-semibold ${
                  status.emergencyStopped ? 'text-emerald-300' : 'text-rose-200'
                }`}
              >
                {status.emergencyStopped ? <CheckCircle2 size={14} /> : <Ban size={14} />}
                <span>{status.emergencyStopped ? 'Resume All Systems' : 'Stop All Active Tasks'}</span>
              </div>
              <p className="text-[11px] text-slate-300">
                {status.emergencyStopped
                  ? 'Clear emergency halt and restore authorized tasks.'
                  : 'Immediately halt automations, voice playback, and pipelines.'}
              </p>
            </button>

            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => runAction('Soft Restart', () => authorityApi.restartRuntime())}
              className="p-3 rounded-xl border border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] hover:border-[var(--sheikh-accent)]/50 text-left space-y-1 transition-colors"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sheikh-text-strong)]">
                <RefreshCw size={14} className="text-[var(--sheikh-accent)]" />
                <span>Restart SHEIKH AI</span>
              </div>
              <p className="text-[11px] text-[var(--sheikh-text-muted)]">
                Refresh runtime state cleanly while preserving verified history.
              </p>
            </button>

            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() =>
                runAction('Revoke Other Sessions', async () => {
                  const res = await authorityApi.revokeOtherSessions();
                  return { status: res.status, message: 'All other owner tokens invalidated, Sir.' };
                })
              }
              className="p-3 rounded-xl border border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] hover:border-rose-400/50 text-left space-y-1 transition-colors"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sheikh-text-strong)]">
                <Power size={14} className="text-rose-400" />
                <span>Revoke Other Sessions</span>
              </div>
              <p className="text-[11px] text-[var(--sheikh-text-muted)]">
                Rotate token epoch and sign out any stale Master Control tabs.
              </p>
            </button>
          </div>
        </div>
      </div>

      {/* Row 2: Granular Permissions Matrix */}
      <div className="titanium-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--sheikh-border)] pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-[var(--sheikh-accent)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                Owner Permission Boundaries Matrix
              </h2>
              <p className="text-xs text-[var(--sheikh-text-muted)]">
                SHEIKH AI cannot expand its own permissions or override any disabled toggle below.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {PERMISSION_ROWS.map((row) => {
            const enabled = Boolean(status.permissions[row.key]);
            const isUpdating = busy === `perm:${row.key}`;
            return (
              <label
                key={row.key}
                className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                  enabled
                    ? 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/40'
                    : 'bg-rose-950/15 border-rose-500/30'
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-semibold text-[var(--sheikh-text-strong)] flex items-center gap-1.5">
                    <span className="truncate">{row.label}</span>
                    {row.sensitive && (
                      <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 shrink-0">
                        Gated
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--sheikh-text-muted)] leading-snug">{row.desc}</p>
                </div>
                <div className="shrink-0 pt-0.5">
                  {isUpdating ? (
                    <Loader2 size={15} className="animate-spin text-[var(--sheikh-accent)]" />
                  ) : (
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => handleTogglePermission(row.key, e.target.checked)}
                      className="accent-cyan-400 w-4 h-4 cursor-pointer"
                    />
                  )}
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Row 3: Command Risk Engine & Permission Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="titanium-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 border-b border-[var(--sheikh-border)] pb-2.5">
            <ShieldAlert size={16} className="text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                Command Risk Engine
              </h2>
              <p className="text-xs text-[var(--sheikh-text-muted)]">
                Inspect how SHEIKH AI classifies risk, auth requirements, and confirmation gates before execution.
              </p>
            </div>
          </div>
          <form onSubmit={handleEvaluateRisk} className="flex gap-2">
            <input
              type="text"
              value={riskCommandInput}
              onChange={(e) => setRiskCommandInput(e.target.value)}
              placeholder='Test a command (e.g. "Apply approved update", "Open calendar")'
              className="flex-1 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
            />
            <button
              type="submit"
              disabled={busy === 'risk' || !riskCommandInput.trim()}
              className="px-3.5 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs shrink-0 disabled:opacity-50"
            >
              {busy === 'risk' ? 'Scoring...' : 'Assess Risk'}
            </button>
          </form>
          {riskAssessment && (
            <div className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono uppercase text-[11px] font-semibold text-[var(--sheikh-text-strong)]">
                  Risk: {riskAssessment.riskLevel.toUpperCase()} ({riskAssessment.riskScore}/100)
                </span>
                <span className="text-[10px] font-mono text-[var(--sheikh-accent)]">{riskAssessment.category}</span>
              </div>
              <p className="text-[11px] text-[var(--sheikh-text-muted)]">{riskAssessment.reason}</p>
              <div className="flex flex-wrap gap-3 text-[10px] font-mono text-slate-300 pt-1">
                <span>Owner Auth: {riskAssessment.requiresOwnerAuth ? 'REQUIRED' : 'Optional'}</span>
                <span>Confirmation Gate: {riskAssessment.requiresConfirmation ? 'REQUIRED' : 'Standard'}</span>
                <span>System Lock: {riskAssessment.blockedByLock ? 'BLOCKED' : 'Clear'}</span>
              </div>
            </div>
          )}
        </div>

        <div className="titanium-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--sheikh-border)] pb-2.5">
            <div className="flex items-center gap-2">
              <Radar size={16} className="text-cyan-400" />
              <div>
                <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                  Permission Radar
                </h2>
                <p className="text-xs text-[var(--sheikh-text-muted)]">
                  Real-time boundary telemetry across device hardware, sensitive actions, and updates.
                </p>
              </div>
            </div>
            {status.permissionRadar && (
              <span className="text-[11px] font-mono text-cyan-300 tabular-nums shrink-0">
                {status.permissionRadar.enabledCount}/{status.permissionRadar.totalCapabilities} Active
              </span>
            )}
          </div>
          {status.permissionRadar ? (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
                  <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">RESTRICTED</div>
                  <div className="text-sm font-bold text-slate-200 tabular-nums">
                    {status.permissionRadar.restrictedCount}
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
                  <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">CRITICAL ARMED</div>
                  <div className="text-sm font-bold text-amber-300 tabular-nums">
                    {status.permissionRadar.criticalUnlockedCount}
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
                  <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">VERIFIED</div>
                  <div className="text-sm font-bold text-emerald-300">
                    {status.permissionRadar.ownerVerified ? 'YES' : 'NO'}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                {status.permissionRadar.entries.map((entry) => (
                  <div
                    key={entry.key}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="truncate text-[var(--sheikh-text)]">{entry.label}</span>
                    <span
                      className={`font-mono text-[10px] shrink-0 ${
                        entry.enabled
                          ? entry.sensitivity === 'critical'
                            ? 'text-amber-300'
                            : 'text-emerald-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {entry.enabled ? 'ON' : 'OFF'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-[var(--sheikh-text-muted)]">
              Permission Radar telemetry refreshes with Owner Authority status.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

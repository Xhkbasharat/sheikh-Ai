import React, { useState } from 'react';
import {
  Check,
  FileCode2,
  GitBranch,
  History,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  authorityApi,
  AuthorityStatusPayload,
  UpdatePolicyMode,
} from '../services/authorityApi';

interface SoftwareUpdateCenterPanelProps {
  status: AuthorityStatusPayload;
  onStatusChange: (next: AuthorityStatusPayload) => void;
  onAfterApply?: () => Promise<void> | void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

const QUICK_UPDATE_REQUESTS = [
  'Improve voice response speed and concise delivery',
  'Update your command center design with electric blue glow',
  'Harden your security module and require approval for writes',
  'Add a new telemetry setting widget',
];

export const SoftwareUpdateCenterPanel: React.FC<SoftwareUpdateCenterPanelProps> = ({
  status,
  onStatusChange,
  onAfterApply,
  onNotify,
}) => {
  const [requestText, setRequestText] = useState('');
  const [targetArea, setTargetArea] = useState<string>('');
  const [selfDevModuleName, setSelfDevModuleName] = useState('mission_telemetry_card');
  const [selfDevInstruction, setSelfDevInstruction] = useState('');
  const [selfDevCodeOverride, setSelfDevCodeOverride] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const handlePropose = async (e?: React.FormEvent, overrideText?: string) => {
    if (e) e.preventDefault();
    const prompt = (overrideText ?? requestText).trim();
    if (!prompt || busy) return;
    setBusy('propose');
    try {
      const res = await authorityApi.proposeUpdate(prompt, targetArea || undefined);
      onStatusChange(res.status);
      if (!overrideText) setRequestText('');
      onNotify?.(
        res.proposal.status === 'applied' ? 'Update Applied' : 'Update Proposal Prepared',
        `${res.proposal.title} (${res.proposal.inspectedFiles.length} real files inspected).`,
        'success'
      );
      if (res.proposal.status === 'applied') {
        await onAfterApply?.();
      }
    } catch (err: any) {
      onNotify?.('Update Planner Notice', err?.message || 'Unable to prepare update.', 'alert');
    } finally {
      setBusy(null);
    }
  };

  const handleApprove = async (proposalId: string) => {
    setBusy(`approve:${proposalId}`);
    try {
      const res = await authorityApi.applyUpdate(proposalId);
      onStatusChange(res.status);
      await onAfterApply?.();
      onNotify?.('Update Applied & Verified', `${res.proposal.title} -> v${res.status.currentVersion}`, 'success');
    } catch (err: any) {
      onNotify?.('Update Failed', err?.message || 'Verification failed; checkpoint preserved.', 'alert');
    } finally {
      setBusy(null);
    }
  };

  const handleReject = async (proposalId: string) => {
    setBusy(`reject:${proposalId}`);
    try {
      const res = await authorityApi.rejectUpdate(proposalId);
      onStatusChange(res.status);
      onNotify?.('Proposal Rejected', res.proposal.title, 'info');
    } catch (err: any) {
      onNotify?.('Action Failed', err?.message || 'Unable to reject proposal.', 'alert');
    } finally {
      setBusy(null);
    }
  };

  const handleRollback = async (proposalId?: string) => {
    setBusy(`rollback:${proposalId || 'latest'}`);
    try {
      const res = await authorityApi.rollbackUpdate(proposalId);
      onStatusChange(res.status);
      await onAfterApply?.();
      onNotify?.('Checkpoint Restored', res.message, 'success');
    } catch (err: any) {
      onNotify?.('Rollback Error', err?.message || 'No reversible backup found.', 'alert');
    } finally {
      setBusy(null);
    }
  };

  const handlePolicyChange = async (policy: UpdatePolicyMode) => {
    setBusy('policy');
    try {
      const res = await authorityApi.setUpdatePolicy(policy);
      onStatusChange(res.status);
      onNotify?.('Update Policy Saved', `Policy set to ${policy}.`, 'info');
    } catch (err: any) {
      onNotify?.('Policy Update Blocked', err?.message || 'Owner verification required.', 'alert');
    } finally {
      setBusy(null);
    }
  };

  const handleAnalyzeImprovements = async () => {
    setBusy('analyze');
    try {
      const res = await authorityApi.analyzeImprovements({
        frontendErrorsCount: 0,
        voiceLatencyMs: null,
        phoneConnectedCount: 0,
      });
      onStatusChange(res.status);
      onNotify?.(
        'Self-Improvement Scan Complete',
        res.suggestions.length === 0
          ? 'All monitored subsystems look healthy, Sir.'
          : `${res.suggestions.length} improvement suggestion(s) drafted for review.`,
        'info'
      );
    } catch (err: any) {
      onNotify?.('Analysis Failed', err?.message || 'Unable to run self-improvement scan.', 'alert');
    } finally {
      setBusy(null);
    }
  };

  const handleStageSelfDev = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!selfDevInstruction.trim() && !selfDevCodeOverride.trim()) || !selfDevModuleName.trim()) return;
    setBusy('stage_self_dev');
    try {
      const res = await authorityApi.stageSelfDevCode({
        targetModuleName: selfDevModuleName.trim(),
        instruction: selfDevInstruction.trim() || `Custom module ${selfDevModuleName}`,
        codeOverride: selfDevCodeOverride.trim() || undefined,
      });
      onStatusChange(res.status);
      onNotify?.(
        res.proposal.verificationResult?.passed ? 'Self-Dev Module Validated & Staged' : 'Self-Dev Check Blocked',
        `${res.proposal.targetFilePath || res.proposal.title} — ${
          res.proposal.verificationResult?.passed ? 'awaiting owner approval' : 'failed sandbox syntax/security scan'
        }.`,
        res.proposal.verificationResult?.passed ? 'success' : 'alert'
      );
      if (res.proposal.verificationResult?.passed) {
        setSelfDevInstruction('');
        setSelfDevCodeOverride('');
      }
    } catch (err: any) {
      onNotify?.('Self-Dev Stage Failed', err?.message || 'Unable to stage module.', 'alert');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Version & Policy Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 titanium-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitBranch size={16} className="text-[var(--sheikh-accent)]" />
              <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Software Version &amp; Release Notes</h2>
            </div>
            <span className="px-2.5 py-0.5 rounded-md bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/35 text-xs font-mono text-[var(--sheikh-accent)] tabular-nums">
              v{status.currentVersion}
            </span>
          </div>
          <ul className="space-y-1.5 text-xs text-[var(--sheikh-text-muted)]">
            {status.releaseNotes.map((note, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="text-[var(--sheikh-accent)] mt-0.5">•</span>
                <span>{note}</span>
              </li>
            ))}
          </ul>
          <div className="pt-2 border-t border-[var(--sheikh-border)]">
            <label className="text-[11px] font-mono text-[var(--sheikh-text-muted)] block mb-1">
              Owner Update Authorization Policy
            </label>
            <select
              value={status.updatePolicy}
              disabled={Boolean(busy)}
              onChange={(e) => handlePolicyChange(e.target.value as UpdatePolicyMode)}
              className="w-full rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
            >
              <option value="manual_approval">Require Owner Approval for Every Update (Recommended)</option>
              <option value="auto_download_notify">Auto-Stage &amp; Notify Only</option>
              <option value="auto_apply_low_risk">Auto-Apply Low-Risk Config Tuning (Approve Code/Security)</option>
            </select>
          </div>
        </div>

        {/* Controlled Natural-Language Self-Update Staging */}
        <div className="lg:col-span-7 titanium-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wrench size={16} className="text-[var(--sheikh-accent)]" />
              <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                Prepare Controlled System Update
              </h2>
            </div>
            <button
              type="button"
              onClick={handleAnalyzeImprovements}
              disabled={Boolean(busy)}
              className="px-3 py-1.5 rounded-lg border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/50 text-[11px] font-mono text-[var(--sheikh-accent)] flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {busy === 'analyze' ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
              <span>Run Improvement Scan</span>
            </button>
          </div>
          <p className="text-xs text-[var(--sheikh-text-muted)]">
            SHEIKH AI inspects real source modules, builds a diff preview &amp; risk report, creates a recoverable backup, verifies syntax/rules, and awaits your approval.
          </p>

          <form onSubmit={(e) => handlePropose(e)} className="space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={targetArea}
                onChange={(e) => setTargetArea(e.target.value)}
                className="sm:w-44 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2.5 text-xs text-[var(--sheikh-text-strong)]"
              >
                <option value="">Auto-Detect Area</option>
                <option value="voice">Voice System</option>
                <option value="command_center">Command Center</option>
                <option value="security">Security &amp; Auth</option>
                <option value="phone">Phone Companion</option>
                <option value="camera">Camera &amp; Vision</option>
                <option value="notifications">Notifications</option>
                <option value="settings">Settings &amp; Master Control</option>
              </select>
              <input
                type="text"
                value={requestText}
                onChange={(e) => setRequestText(e.target.value)}
                placeholder='Describe improvement (e.g., "Improve voice response speed")...'
                className="flex-1 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/40 px-3.5 py-2.5 text-xs text-[var(--sheikh-text-strong)]"
              />
              <button
                type="submit"
                disabled={requestText.trim().length < 4 || Boolean(busy)}
                className="px-4 py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 disabled:opacity-45 flex items-center gap-1.5"
              >
                {busy === 'propose' ? <Loader2 size={13} className="animate-spin" /> : <FileCode2 size={13} />}
                <span>Inspect &amp; Stage</span>
              </button>
            </div>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_UPDATE_REQUESTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={Boolean(busy)}
                onClick={() => handlePropose(undefined, q)}
                className="px-2.5 py-1 rounded-md bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/45 text-[11px] text-[var(--sheikh-text)]"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Authorized Self-Development Studio (Live Extension Module Staging & Rollback) */}
      <div className="titanium-panel rounded-2xl p-5 space-y-3.5 border-cyan-500/25">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--sheikh-border)] pb-2.5">
          <div className="flex items-center gap-2">
            <FileCode2 size={16} className="text-[var(--sheikh-accent)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                Self-Development Studio (Sandboxed TSX Extensions)
              </h2>
              <p className="text-[11px] text-[var(--sheikh-text-muted)]">
                Draft TypeScript/React modules under src/extensions/, verify with esbuild + security scanner, deploy on approval, or roll back atomically.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-emerald-400 shrink-0">ESBUILD + BACKUP GUARD</span>
        </div>

        <form onSubmit={handleStageSelfDev} className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={selfDevModuleName}
              onChange={(e) => setSelfDevModuleName(e.target.value)}
              placeholder="Module slug (e.g. orbit_status_card)"
              className="rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs font-mono text-[var(--sheikh-text-strong)]"
            />
            <input
              type="text"
              value={selfDevInstruction}
              onChange={(e) => setSelfDevInstruction(e.target.value)}
              placeholder="Describe the TSX component feature to build..."
              className="sm:col-span-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)]"
            />
          </div>
          <textarea
            rows={2}
            value={selfDevCodeOverride}
            onChange={(e) => setSelfDevCodeOverride(e.target.value)}
            placeholder="Optional: paste exact TypeScript/TSX override code to test in sandbox directly..."
            className="w-full rounded-xl bg-[#020611] border border-slate-800 px-3 py-2 text-[11px] font-mono text-slate-200"
          />
          <button
            type="submit"
            disabled={Boolean(busy) || (!selfDevInstruction.trim() && !selfDevCodeOverride.trim()) || !selfDevModuleName.trim()}
            className="px-4 py-2 rounded-xl bg-[var(--sheikh-accent)]/20 border border-[var(--sheikh-accent)]/50 text-[var(--sheikh-accent)] font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            {busy === 'stage_self_dev' ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
            <span>Generate, Compile-Check &amp; Stage Module</span>
          </button>
        </form>
      </div>

      {/* Self-Improvement Suggestions Queue (Never Auto-Applied) */}
      {status.suggestions.length > 0 && (
        <div className="titanium-panel rounded-2xl p-5 space-y-3 border-amber-500/30">
          <div className="text-xs font-mono uppercase text-amber-300 flex items-center gap-1.5">
            <AlertTriangle size={13} />
            <span>Self-Improvement Recommendations (Authorization Required)</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {status.suggestions.map((sug) => (
              <div
                key={sug.id}
                className="p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">
                    [{sug.area.toUpperCase()}] {sug.title}
                  </div>
                  <p className="text-[11px] text-[var(--sheikh-text-muted)]">{sug.finding}</p>
                  <p className="text-[11px] text-[var(--sheikh-accent)]">{sug.recommendedAction}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handlePropose(undefined, `${sug.title}: ${sug.recommendedAction}`)}
                  className="self-start px-3 py-1 rounded-lg border border-[var(--sheikh-accent)]/45 text-[11px] font-mono text-[var(--sheikh-accent)]"
                >
                  Prepare Update Proposal
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Staged & Applied Update Proposals */}
      <div className="titanium-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--sheikh-border)] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
              Pending &amp; Staged Updates ({status.updateProposals.length})
            </h2>
            <p className="text-xs text-[var(--sheikh-text-muted)]">
              Review inspected source files, risk tier, and unified diff before approving deployment.
            </p>
          </div>
          {status.updateProposals.some((p) => p.status === 'applied') && (
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => handleRollback()}
              className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs font-mono flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCcw size={13} />
              <span>Rollback Latest</span>
            </button>
          )}
        </div>

        {status.updateProposals.length === 0 ? (
          <div className="text-xs text-[var(--sheikh-text-muted)] py-6 text-center">
            No update proposals staged yet. Describe an improvement above or say &ldquo;Prepare an update for your voice system&rdquo;.
          </div>
        ) : (
          <div className="space-y-3">
            {status.updateProposals.map((p) => (
              <div
                key={p.id}
                className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase ${
                          p.riskTier === 'high'
                            ? 'bg-rose-500/15 text-rose-300 border border-rose-500/35'
                            : p.riskTier === 'medium'
                            ? 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                        }`}
                      >
                        {p.riskTier} risk
                      </span>
                      <span className="px-2 py-0.5 rounded bg-sky-500/10 border border-sky-400/25 text-[10px] font-mono uppercase text-sky-300">
                        {p.status.replace('_', ' ')}
                      </span>
                      {p.versionTag && (
                        <span className="text-[10px] font-mono text-emerald-300">v{p.versionTag}</span>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">{p.title}</h3>
                    <p className="text-xs text-[var(--sheikh-text-muted)]">{p.explanation}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {p.status === 'pending_approval' && (
                      <>
                        <button
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() => handleReject(p.id)}
                          className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 flex items-center gap-1"
                        >
                          <X size={13} />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() => handleApprove(p.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
                        >
                          {busy === `approve:${p.id}` ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Check size={13} />
                          )}
                          <span>Approve &amp; Apply</span>
                        </button>
                      </>
                    )}
                    {p.status === 'applied' && (
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => handleRollback(p.id)}
                        className="px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-300 text-xs font-mono flex items-center gap-1"
                      >
                        <RotateCcw size={12} />
                        <span>Restore Backup</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Real Inspected Source Files */}
                {p.inspectedFiles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                    <span className="text-sky-300">Inspected:</span>
                    {p.inspectedFiles.map((f) => (
                      <span
                        key={f.path}
                        className="px-2 py-0.5 rounded bg-black/30 border border-[var(--sheikh-border)]"
                      >
                        {f.path} ({f.lines}L)
                      </span>
                    ))}
                  </div>
                )}

                {/* Unified Diff Preview */}
                <pre className="p-3 rounded-lg bg-[#020611] border border-slate-800 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-44">
                  {p.diffPreview}
                </pre>

                {/* Verification Results */}
                {p.verificationResult && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {p.verificationResult.checks.map((chk, idx) => (
                      <span
                        key={idx}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono ${
                          chk.passed
                            ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                            : 'bg-rose-500/10 text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        <ShieldCheck size={11} />
                        {chk.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Update History & Backups */}
      {status.updateHistory.length > 0 && (
        <div className="titanium-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono uppercase text-[var(--sheikh-accent)]">
            <History size={14} />
            <span>Update History &amp; Backup Checkpoints ({status.updateHistory.length})</span>
          </div>
          <div className="divide-y divide-[var(--sheikh-border)] border border-[var(--sheikh-border)] rounded-xl overflow-hidden">
            {status.updateHistory.map((h) => (
              <div
                key={h.id}
                className="p-3 bg-[var(--sheikh-surface-solid)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold text-[var(--sheikh-text-strong)] truncate">{h.title}</div>
                  <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)] tabular-nums">
                    v{h.versionFrom} → v{h.versionTo} · {h.status.toUpperCase()}
                    {h.backupId ? ` · backup: ${h.backupId}` : ''} · {new Date(h.timestamp).toLocaleString()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

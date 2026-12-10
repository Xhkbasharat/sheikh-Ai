import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Code2,
  Download,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
  XCircle,
  ArrowUpRight,
} from 'lucide-react';
import { evolutionApi } from '../services/evolutionApi';
import type {
  AppChangeProposalRecord,
  DiagnosticReportRecord,
  NavigationTab,
} from '../types/database';

interface DiagnosticsAndChangeViewProps {
  workspaceAccessToken: string | null;
  onRefreshMasterControl: () => Promise<void>;
  onNavigate: (tab: NavigationTab) => void;
  onNotify: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

type EngineTab = 'diagnostics' | 'change_engine';

export const DiagnosticsAndChangeView: React.FC<DiagnosticsAndChangeViewProps> = ({
  workspaceAccessToken,
  onRefreshMasterControl,
  onNavigate,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<EngineTab>('diagnostics');
  const [busy, setBusy] = useState(false);

  const [reports, setReports] = useState<DiagnosticReportRecord[]>([]);
  const [proposals, setProposals] = useState<AppChangeProposalRecord[]>([]);
  const [frontendErrors, setFrontendErrors] = useState<
    Array<{ id: string; message: string; source: string; stack?: string; tab?: string; timestamp: string }>
  >([]);

  // Change Engine Form
  const [changeType, setChangeType] = useState<AppChangeProposalRecord['changeType']>('component');
  const [changeTitle, setChangeTitle] = useState('');
  const [changeTargetPath, setChangeTargetPath] = useState('');
  const [changeInstruction, setChangeInstruction] = useState('');

  const loadBundle = async () => {
    try {
      const b = await evolutionApi.getDiagnosticsBundle();
      setReports(b.reports || []);
      setProposals(b.proposals || []);
      setFrontendErrors(b.frontendErrors || []);
    } catch {
      // Non-fatal
    }
  };

  useEffect(() => {
    loadBundle();
  }, []);

  const handleRunDiagnostics = async () => {
    setBusy(true);
    try {
      const res = await evolutionApi.runSelfDiagnostics(workspaceAccessToken);
      setReports((prev) => [res.report, ...prev]);
      onNotify(
        'Self-Diagnostics Complete',
        `Health Score ${res.report.healthScore}/100 (${res.report.overallStatus.toUpperCase()}).`,
        res.report.overallStatus === 'healthy' ? 'success' : 'info'
      );
    } catch (err: any) {
      onNotify('Diagnostics Error', err?.message || 'Audit failed.', 'alert');
    } finally {
      setBusy(false);
    }
  };

  const handleProposeChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changeInstruction.trim()) return;
    setBusy(true);
    try {
      const res = await evolutionApi.proposeAppChange({
        title: changeTitle || undefined,
        changeType,
        targetPath: changeTargetPath || undefined,
        instruction: changeInstruction,
      });
      setProposals((prev) => [res.proposal, ...prev]);
      setChangeTitle('');
      setChangeTargetPath('');
      setChangeInstruction('');
      onNotify(
        res.proposal.sandboxValidation.passed ? 'Sandbox Validation Passed' : 'Sandbox Blocked Unsafe Code',
        res.proposal.sandboxValidation.testSummary,
        res.proposal.sandboxValidation.passed ? 'success' : 'alert'
      );
    } catch (err: any) {
      onNotify('Change Engine Error', err?.message || 'Proposal generation failed.', 'alert');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPatch = (p: AppChangeProposalRecord) => {
    const blob = new Blob([`${p.diffPreview}\n\n/* FULL GENERATED SOURCE: ${p.targetPath} */\n${p.generatedCode}`], {
      type: 'text/plain',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${p.id}.patch`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const latestReport = reports[0] || null;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-14">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--sheikh-border)] pb-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-[var(--sheikh-accent)]">
            SHEIKH AI · Sections E &amp; G Autonomous Governance
          </div>
          <h1 className="text-2xl font-bold text-[var(--sheikh-text-strong)] tracking-tight mt-0.5">
            Self-Diagnostics &amp; Sandboxed Change Engine
          </h1>
          <p className="text-xs text-[var(--sheikh-text-muted)] mt-1">
            Live infrastructure &amp; frontend health diagnostics, repair planning, and sandboxed TypeScript + security-validated application evolution with backup &amp; rollback.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
          <button
            type="button"
            onClick={() => onNavigate('master_control')}
            className="px-3.5 py-2.5 rounded-xl border border-[var(--sheikh-border)] bg-[var(--sheikh-surface-solid)] hover:border-[var(--sheikh-accent)]/50 text-[var(--sheikh-text)] text-xs font-medium flex items-center gap-1.5"
          >
            <Wrench size={13} />
            <span>Software Update Center</span>
            <ArrowUpRight size={13} />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleRunDiagnostics}
            className="px-4 py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center gap-2"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            <span>Run Full Self-Diagnostics</span>
          </button>
        </div>
      </div>

      {/* Mode Switch */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('diagnostics')}
          className={`px-4 py-2 rounded-xl text-xs font-medium border flex items-center gap-2 ${
            activeTab === 'diagnostics'
              ? 'bg-[var(--sheikh-accent)] text-slate-950 border-[var(--sheikh-accent)] font-semibold'
              : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text)]'
          }`}
        >
          <Activity size={14} />
          <span>Self-Diagnostics &amp; Repair Plans</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('change_engine')}
          className={`px-4 py-2 rounded-xl text-xs font-medium border flex items-center gap-2 ${
            activeTab === 'change_engine'
              ? 'bg-[var(--sheikh-accent)] text-slate-950 border-[var(--sheikh-accent)] font-semibold'
              : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text)]'
          }`}
        >
          <Code2 size={14} />
          <span>Application Change Engine ({proposals.length})</span>
        </button>
      </div>

      {/* TAB 1: SELF-DIAGNOSTICS */}
      {activeTab === 'diagnostics' && (
        <div className="space-y-6">
          {!latestReport ? (
            <div className="titanium-panel p-8 rounded-2xl border border-[var(--sheikh-border)] text-center space-y-3">
              <Activity size={24} className="mx-auto text-[var(--sheikh-accent)]" />
              <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Ready for Live System Audit</div>
              <p className="text-xs text-[var(--sheikh-text-muted)] max-w-lg mx-auto">
                Click &ldquo;Run Full Self-Diagnostics&rdquo; to probe Express backend health, Cloud Firestore, Gemini AI API, navigation module integrity, frontend runtime errors, and credential configuration.
              </p>
            </div>
          ) : (
            <>
              {/* Score Header */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="titanium-panel p-4 rounded-xl border border-[var(--sheikh-border)]">
                  <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">Overall Health Score</div>
                  <div className="text-3xl font-mono font-bold text-[var(--sheikh-accent)] tabular-nums mt-1">
                    {latestReport.healthScore} / 100
                  </div>
                  <div className="text-xs text-[var(--sheikh-text-muted)] mt-1 uppercase font-mono">{latestReport.overallStatus}</div>
                </div>
                <div className="titanium-panel p-4 rounded-xl border border-[var(--sheikh-border)]">
                  <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">Checks Passed / Total</div>
                  <div className="text-3xl font-mono font-bold text-emerald-400 tabular-nums mt-1">
                    {latestReport.checks.filter((c) => c.status === 'healthy').length} / {latestReport.checks.length}
                  </div>
                  <div className="text-xs text-[var(--sheikh-text-muted)] mt-1">Live verified probes</div>
                </div>
                <div className="titanium-panel p-4 rounded-xl border border-[var(--sheikh-border)]">
                  <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">Captured Frontend Errors</div>
                  <div className="text-3xl font-mono font-bold text-amber-400 tabular-nums mt-1">
                    {frontendErrors.length}
                  </div>
                  <div className="text-xs text-[var(--sheikh-text-muted)] mt-1">Session runtime error buffer</div>
                </div>
              </div>

              {/* Diagnostic Check Matrix */}
              <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-3">
                <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">Diagnostic Probe Matrix</div>
                <div className="divide-y divide-[var(--sheikh-border)] border border-[var(--sheikh-border)] rounded-xl overflow-hidden">
                  {latestReport.checks.map((chk) => (
                    <div key={chk.id} className="p-3.5 bg-[var(--sheikh-bg)]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          {chk.status === 'healthy' ? (
                            <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                          ) : chk.status === 'error' ? (
                            <XCircle size={14} className="text-rose-400 shrink-0" />
                          ) : (
                            <AlertTriangle size={14} className="text-amber-400 shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{chk.name}</span>
                          <span className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">{chk.category}</span>
                        </div>
                        <p className="text-xs text-[var(--sheikh-text-muted)]">{chk.detail}</p>
                        {chk.remediationHint && (
                          <div className="text-[11px] font-mono text-amber-300">Hint: {chk.remediationHint}</div>
                        )}
                      </div>
                      <div className="text-right font-mono text-[11px] shrink-0">
                        <div
                          className={
                            chk.status === 'healthy'
                              ? 'text-emerald-400'
                              : chk.status === 'error'
                              ? 'text-rose-400'
                              : 'text-amber-400'
                          }
                        >
                          {chk.status.replace('_', ' ').toUpperCase()}
                        </div>
                        {typeof chk.latencyMs === 'number' && (
                          <div className="text-[10px] text-[var(--sheikh-text-muted)] tabular-nums">{chk.latencyMs}ms</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Repair Plan */}
              {latestReport.repairPlan.length > 0 && (
                <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-mono uppercase text-amber-400 flex items-center gap-1.5">
                      <Wrench size={13} />
                      <span>Generated Repair Plan (Requires Explicit Operator Approval)</span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {latestReport.repairPlan.map((step, idx) => (
                      <div key={idx} className="p-3.5 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">
                            <span className="font-mono text-amber-400 mr-2">[{step.priority}]</span>
                            {step.target}
                          </div>
                          <div className="text-xs text-[var(--sheikh-text-muted)]">{step.issue}</div>
                          <div className="text-xs text-[var(--sheikh-accent)]">Fix: {step.proposedFix}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('change_engine');
                            setChangeTitle(`Repair: ${step.target}`);
                            setChangeInstruction(`Fix diagnostic issue on ${step.target}: ${step.proposedFix}`);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-[var(--sheikh-accent)]/50 text-[var(--sheikh-accent)] text-xs shrink-0"
                        >
                          Draft Sandboxed Fix
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Frontend Error Telemetry */}
          {frontendErrors.length > 0 && (
            <div className="titanium-panel p-5 rounded-2xl border border-rose-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-mono uppercase text-rose-400">Captured Frontend Runtime Errors</div>
                <button
                  type="button"
                  onClick={async () => {
                    await evolutionApi.clearFrontendErrors();
                    setFrontendErrors([]);
                  }}
                  className="text-xs text-slate-400 hover:text-rose-400 flex items-center gap-1"
                >
                  <Trash2 size={12} />
                  <span>Clear Buffer</span>
                </button>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {frontendErrors.map((fe) => (
                  <div key={fe.id} className="p-3 rounded-lg bg-slate-950 border border-rose-500/20 text-xs font-mono">
                    <div className="text-rose-300">{fe.message}</div>
                    <div className="text-[10px] text-slate-500 mt-1">{fe.source} · {fe.timestamp}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SANDBOXED APPLICATION CHANGE ENGINE */}
      {activeTab === 'change_engine' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleProposeChange} className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="text-sm font-semibold text-[var(--sheikh-text-strong)] flex items-center gap-2">
              <ShieldCheck size={16} className="text-[var(--sheikh-accent)]" />
              <span>Propose Sandboxed App Change</span>
            </div>
            <p className="text-[11px] text-[var(--sheikh-text-muted)]">
              Every proposal runs TypeScript syntax verification and static security scanning (blocking eval, shell exec, and unsafe DOM sinks) before approval. Production server files are never auto-mutated.
            </p>
            <select
              value={changeType}
              onChange={(e) => setChangeType(e.target.value as AppChangeProposalRecord['changeType'])}
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            >
              <option value="component">New / Modified React Component</option>
              <option value="module">New Workspace Module</option>
              <option value="navigation">Navigation Entry Update</option>
              <option value="migration">Database Schema Migration Spec</option>
              <option value="api_integration">External API Adapter</option>
            </select>
            <input
              value={changeTitle}
              onChange={(e) => setChangeTitle(e.target.value)}
              placeholder="Proposal title (optional)"
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            />
            <input
              value={changeTargetPath}
              onChange={(e) => setChangeTargetPath(e.target.value)}
              placeholder="Target path (optional, auto-assigned)"
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs font-mono"
            />
            <textarea
              rows={4}
              value={changeInstruction}
              onChange={(e) => setChangeInstruction(e.target.value)}
              placeholder="Describe the component, module, navigation entry, migration, or API integration to generate & validate..."
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={busy || !changeInstruction.trim()}
              className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Code2 size={14} />}
              <span>Generate &amp; Validate in Sandbox</span>
            </button>
          </form>

          <div className="lg:col-span-2 space-y-4">
            {proposals.length === 0 ? (
              <div className="titanium-panel p-8 rounded-2xl border border-[var(--sheikh-border)] text-center text-xs text-[var(--sheikh-text-muted)]">
                Submit a change instruction on the left to generate code, run automated sandbox security &amp; TypeScript checks, review the diff, and deploy or export patches safely.
              </div>
            ) : (
              proposals.map((p) => (
                <div key={p.id} className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)]">{p.changeType}</span>
                        <span className="text-sm font-semibold text-[var(--sheikh-text-strong)]">{p.title}</span>
                      </div>
                      <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)]">{p.targetPath}</div>
                      <p className="text-xs text-[var(--sheikh-text)] mt-1">{p.summary}</p>
                    </div>
                    <span
                      className={`text-[10px] font-mono uppercase px-2.5 py-1 rounded-lg border shrink-0 ${
                        p.status === 'approved_deployed'
                          ? 'border-emerald-500/50 text-emerald-300 bg-emerald-500/10'
                          : p.status === 'rejected'
                          ? 'border-rose-500/50 text-rose-300 bg-rose-500/10'
                          : p.status === 'rolled_back'
                          ? 'border-amber-500/50 text-amber-300 bg-amber-500/10'
                          : 'border-cyan-500/50 text-cyan-300 bg-cyan-500/10'
                      }`}
                    >
                      {p.status.replace('_', ' ')}
                    </span>
                  </div>

                  {/* Sandbox Validation Banner */}
                  <div
                    className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                      p.sandboxValidation.passed
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                    }`}
                  >
                    {p.sandboxValidation.passed ? <ShieldCheck size={15} className="shrink-0 mt-0.5" /> : <ShieldAlert size={15} className="shrink-0 mt-0.5" />}
                    <div>
                      <div className="font-medium">{p.sandboxValidation.testSummary}</div>
                      {p.sandboxValidation.blockedPatterns.length > 0 && (
                        <div className="text-[11px] font-mono mt-1">
                          Blocked: {p.sandboxValidation.blockedPatterns.join(', ')}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Diff Preview */}
                  <pre className="p-3 rounded-xl bg-[#050912] border border-slate-800 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-52">
                    {p.diffPreview}
                  </pre>

                  {/* Governance Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {p.status === 'validated' && p.sandboxValidation.passed && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const res = await evolutionApi.approveAppChange(p.id);
                            setProposals((prev) => prev.map((x) => (x.id === p.id ? res.proposal : x)));
                            await onRefreshMasterControl();
                            onNotify('Change Approved & Deployed', `Activated "${res.proposal.title}" with rollback snapshot.`, 'success');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs"
                      >
                        Approve &amp; Deploy Safely
                      </button>
                    )}

                    {p.deployedTargetTab && p.status === 'approved_deployed' && (
                      <button
                        type="button"
                        onClick={() => onNavigate(p.deployedTargetTab!)}
                        className="px-3 py-1.5 rounded-lg border border-emerald-400/50 text-emerald-300 text-xs flex items-center gap-1"
                      >
                        <span>Open Deployed Module</span>
                        <ArrowUpRight size={12} />
                      </button>
                    )}

                    {p.status === 'approved_deployed' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const res = await evolutionApi.rollbackAppChange(p.id);
                            setProposals((prev) => prev.map((x) => (x.id === p.id ? res.proposal : x)));
                            await onRefreshMasterControl();
                            onNotify('Rolled Back', `Restored pre-deployment backup for "${p.title}".`, 'info');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg border border-amber-400/50 text-amber-300 text-xs flex items-center gap-1"
                      >
                        <RotateCcw size={12} />
                        <span>Rollback Backup</span>
                      </button>
                    )}

                    {p.status === 'validated' && (
                      <button
                        type="button"
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const res = await evolutionApi.rejectAppChange(p.id);
                            setProposals((prev) => prev.map((x) => (x.id === p.id ? res.proposal : x)));
                            onNotify('Proposal Rejected', `Rejected "${p.title}".`, 'info');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-300 text-xs"
                      >
                        Reject
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDownloadPatch(p)}
                      className="px-3 py-1.5 rounded-lg border border-[var(--sheikh-border)] text-xs flex items-center gap-1 ml-auto"
                    >
                      <Download size={12} />
                      <span>Export .Patch</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

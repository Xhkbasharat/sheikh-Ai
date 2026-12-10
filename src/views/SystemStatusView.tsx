import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  RefreshCw,
  Cpu,
  Database,
  Globe,
  ShieldCheck,
  Bot,
  Laptop,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  ListChecks,
  Lock,
  Server,
  Mic,
  Trash2,
  Gauge,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  AdminObservabilityReport,
  FeatureTrackerReport,
  FeatureTrackerStatus,
  NavigationTab,
  SubsystemHealthItem,
  SystemStatusReport,
  UniversalWorkspaceLaunch,
} from '../types/database';
import { osModulesApi } from '../services/osModulesApi';
import {
  FullDeviceDiagnosticsReport,
  DeviceConnectionStatus,
  runLiveDeviceDiagnostics,
} from '../services/deviceDiagnostics';
import { voiceDiagnosticsStore, type VoiceDiagSnapshot } from '../services/voiceDiagnosticsStore';
import { LatencyAndHardwarePanel, type ServerReliabilityPayload } from '../components/LatencyAndHardwarePanel';

interface SystemStatusViewProps {
  user: User | null;
  getIdToken: () => Promise<string | null>;
  workspaceAccessToken: string | null;
  onNavigate: (tab: NavigationTab) => void;
  launchRequest?: UniversalWorkspaceLaunch | null;
}

const STATUS_BADGE: Record<SubsystemHealthItem['status'], string> = {
  online: 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300',
  degraded: 'border-amber-500/40 bg-amber-950/30 text-amber-300',
  offline: 'border-rose-500/40 bg-rose-950/30 text-rose-300',
  unconfigured: 'border-slate-700 bg-slate-900/70 text-slate-300',
  disconnected: 'border-slate-700 bg-slate-900/70 text-slate-300',
};

const DEVICE_DIAG_BADGE: Record<DeviceConnectionStatus, string> = {
  Connected: 'border-emerald-500/45 bg-emerald-950/35 text-emerald-300',
  Available: 'border-cyan-500/45 bg-cyan-950/35 text-cyan-200',
  'Permission required': 'border-amber-500/45 bg-amber-950/35 text-amber-200',
  Disconnected: 'border-slate-700 bg-slate-900/80 text-slate-400',
  Error: 'border-rose-500/45 bg-rose-950/35 text-rose-300',
};

export const SystemStatusView: React.FC<SystemStatusViewProps> = ({
  user,
  getIdToken,
  workspaceAccessToken,
  onNavigate,
  launchRequest,
}) => {
  const [activeTab, setActiveTab] = useState<'health' | 'perf_hw' | 'gemini' | 'tracker' | 'observability' | 'voice_diag'>(
    launchRequest?.workspace === 'status' && launchRequest.subMode === 'observability'
      ? 'observability'
      : launchRequest?.workspace === 'status' && launchRequest.subMode === 'diagnostics'
      ? 'perf_hw'
      : 'health'
  );
  const [voiceDiag, setVoiceDiag] = useState<VoiceDiagSnapshot>(() => voiceDiagnosticsStore.getSnapshot());
  const [report, setReport] = useState<SystemStatusReport | null>(null);
  const [geminiReport, setGeminiReport] = useState<{
    provider: string;
    configured: boolean;
    reachable: boolean | null;
    latencyMs: number | null;
    error: string | null;
    probedAt?: string | null;
    primaryModel: string;
    fallbackModel: string;
    models: Array<{
      id: string;
      label: string;
      capability: string;
      tier: string;
      notes: string;
    }>;
    usage: Array<{
      model: string;
      requests: number;
      failures: number;
      avgLatencyMs: number;
    }>;
    reliability?: ServerReliabilityPayload;
    checkedAt: string;
  } | null>(null);
  const [probingGemini, setProbingGemini] = useState(false);
  const [verifyPrompt, setVerifyPrompt] = useState('');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    primaryModel: string;
    verifierModel: string;
    synthesizedAnswer: string;
    totalLatencyMs: number;
  } | null>(null);
  const [trackerReport, setTrackerReport] = useState<FeatureTrackerReport | null>(null);
  const [trackerFilter, setTrackerFilter] = useState<'ALL' | FeatureTrackerStatus>('ALL');
  const [obsReport, setObsReport] = useState<AdminObservabilityReport | null>(null);
  const [obsRestrictedMsg, setObsRestrictedMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deviceDiag, setDeviceDiag] = useState<FullDeviceDiagnosticsReport | null>(null);

  const loadGeminiEngine = useCallback(async (probeLive = false) => {
    setProbingGemini(true);
    try {
      const res = await fetch(`/api/gemini/models${probeLive ? '?probe=1' : ''}`);
      const data = await res.json();
      if (res.ok) setGeminiReport(data);
    } catch {
      // keep previous snapshot
    } finally {
      setProbingGemini(false);
    }
  }, []);

  const runGeminiVerify = async () => {
    const q = verifyPrompt.trim();
    if (!q || verifyLoading) return;
    setVerifyLoading(true);
    setVerifyResult(null);
    try {
      const res = await fetch('/api/gemini/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: q }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setVerifyResult(data);
      loadGeminiEngine(false);
    } catch (err: any) {
      setError(err?.message || 'Gemini dual-model verification failed.');
    } finally {
      setVerifyLoading(false);
    }
  };

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = {};
      if (user) {
        const token = await getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      if (workspaceAccessToken) {
        headers['x-google-access-token'] = workspaceAccessToken;
      }
      const res = await fetch('/api/system/status', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setReport(data);

      osModulesApi
        .getFeatureTracker(workspaceAccessToken)
        .then(setTrackerReport)
        .catch(() => {});

      osModulesApi
        .getAdminObservability()
        .then((obs) => {
          setObsReport(obs);
          setObsRestrictedMsg(null);
        })
        .catch((err: any) => {
          setObsReport(null);
          setObsRestrictedMsg(
            err?.message || 'Admin observability is restricted to the authorized operator account.'
          );
        });
    } catch (err: any) {
      setError(err?.message || 'Unable to probe backend subsystems.');
    } finally {
      setLoading(false);
    }
  }, [user, getIdToken, workspaceAccessToken]);

  useEffect(() => {
    loadStatus();
    loadGeminiEngine(true);
    runLiveDeviceDiagnostics(true).then(setDeviceDiag).catch(() => {});
  }, [loadStatus, loadGeminiEngine]);

  useEffect(() => {
    if (launchRequest?.workspace === 'status' && launchRequest.subMode === 'observability') {
      setActiveTab('observability');
    } else if (launchRequest?.workspace === 'status' && launchRequest.subMode === 'diagnostics') {
      setActiveTab('perf_hw');
    }
  }, [launchRequest?.id]);

  useEffect(() => {
    return voiceDiagnosticsStore.subscribe(setVoiceDiag);
  }, []);

  const formatUptime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h}h ${m}m ${s}s`;
  };

  const onlineCount = report?.subsystems.filter((s) => s.status === 'online').length ?? 0;
  const totalCount = report?.subsystems.length ?? 0;

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl titanium-panel">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-300">
            <Activity size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-100">System Status & Diagnostic Probe</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Live server-side verification across Gemini AI, Cloud Firestore, Vector Memory, Workspace OAuth, Browser Engine, Push, and Sync.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {report && (
            <span
              className={`px-3 py-1.5 rounded-lg border text-xs font-mono uppercase ${
                report.overallStatus === 'operational'
                  ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-950/30 text-amber-300'
              }`}
            >
              {report.overallStatus === 'operational' ? 'CORE OPERATIONAL' : 'DEGRADED SUBSYSTEMS'}
            </span>
          )}
          <button
            onClick={() => {
              loadStatus();
              runLiveDeviceDiagnostics(true).then(setDeviceDiag).catch(() => {});
            }}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-xs font-mono text-slate-200 transition-colors"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin text-cyan-400' : ''} />
            <span>{loading ? 'Probing...' : 'Re-Probe'}</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('health')}
          className={`px-3.5 py-2 rounded-lg text-xs font-mono border flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            activeTab === 'health'
              ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300 font-semibold'
              : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Activity size={14} />
          <span>Subsystem Health</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('perf_hw')}
          className={`px-3.5 py-2 rounded-lg text-xs font-mono border flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            activeTab === 'perf_hw'
              ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300 font-semibold'
              : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Gauge size={14} />
          <span>Latency &amp; Hardware Test</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('gemini')}
          className={`px-3.5 py-2 rounded-lg text-xs font-mono border flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            activeTab === 'gemini'
              ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300 font-semibold'
              : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Cpu size={14} />
          <span>Google Gemini Engine ({geminiReport ? geminiReport.models.length : 10} Models)</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('tracker')}
          className={`px-3.5 py-2 rounded-lg text-xs font-mono border flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            activeTab === 'tracker'
              ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300 font-semibold'
              : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <ListChecks size={14} />
          <span>Feature Completion Tracker</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('observability')}
          className={`px-3.5 py-2 rounded-lg text-xs font-mono border flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            activeTab === 'observability'
              ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300 font-semibold'
              : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Server size={14} />
          <span>Admin Observability</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('voice_diag')}
          className={`px-3.5 py-2 rounded-lg text-xs font-mono border flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            activeTab === 'voice_diag'
              ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300 font-semibold'
              : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Mic size={14} />
          <span>Voice Pipeline Diagnostics ({voiceDiag.entries.length})</span>
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle size={15} />
          <span>{error}</span>
        </div>
      )}

      {activeTab === 'health' && report && (
        <>
          {/* Summary KPI Grid */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="p-4 rounded-xl titanium-panel space-y-1">
              <div className="text-[10px] font-mono text-slate-400 uppercase">Verified Online</div>
              <div className="text-xl font-bold font-mono tabular-nums text-cyan-300">
                {onlineCount}/{totalCount}
              </div>
              <div className="text-[11px] text-slate-500">Live Subsystem Probes</div>
            </div>

            <div className="p-4 rounded-xl titanium-panel space-y-1">
              <div className="text-[10px] font-mono text-slate-400 uppercase">Specialist Agents</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-100">
                {report.agents.specialistCount}
              </div>
              <div className="text-[11px] text-slate-500">{report.agents.toolCount} registered tools</div>
            </div>

            <div className="p-4 rounded-xl titanium-panel space-y-1">
              <div className="text-[10px] font-mono text-slate-400 uppercase">Synced Devices</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-100">
                {report.sync.activeDevicesCount}
              </div>
              <div className="text-[11px] text-slate-500 font-mono">v{report.sync.syncVersion} state</div>
            </div>

            <div className="p-4 rounded-xl titanium-panel space-y-1">
              <div className="text-[10px] font-mono text-slate-400 uppercase">Response Cache</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-100">
                {report.performance.cacheEntries}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {report.performance.cacheHits} hits / {report.performance.cacheMisses} misses
              </div>
            </div>

            <div className="p-4 rounded-xl titanium-panel space-y-1">
              <div className="text-[10px] font-mono text-slate-400 uppercase">Server Uptime</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-100">
                {formatUptime(report.uptimeSeconds)}
              </div>
              <div className="text-[11px] text-slate-500 font-mono uppercase">{report.environment}</div>
            </div>
          </div>

          <LatencyAndHardwarePanel
            reliability={geminiReport?.reliability || null}
            onRefreshServerMetrics={() => loadGeminiEngine(false)}
            compactLatencyOnly={true}
          />

          {/* Live Hardware, Voice & Connected Devices Matrix */}
          {deviceDiag && (
            <div className="titanium-panel p-6 rounded-2xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <Laptop size={16} className="text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-200">
                    Real-Time Device, Hardware & Voice Diagnostics
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  {deviceDiag.summary.connectedOrAvailable}/{deviceDiag.summary.total} ready ·{' '}
                  {new Date(deviceDiag.checkedAt).toLocaleTimeString()}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {deviceDiag.items.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-[#070A12] border border-slate-800 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-mono uppercase text-slate-500">{item.category}</div>
                        <div className="text-xs font-semibold text-white mt-0.5">{item.name}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono shrink-0 ${
                          DEVICE_DIAG_BADGE[item.status]
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">{item.detail}</p>
                    {item.actionHint && (
                      <div className="text-[10px] text-amber-300/90 font-mono">{item.actionHint}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Subsystems Matrix */}
          <div className="titanium-panel p-6 rounded-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Cpu size={16} className="text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-200">Subsystem Verification Matrix</h3>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                Probed at {new Date(report.timestamp).toLocaleTimeString()}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {report.subsystems.map((sub) => (
                <div
                  key={sub.id}
                  className="p-4 rounded-xl bg-[#070A12] border border-slate-800 flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                        {sub.category}
                      </div>
                      <div className="text-sm font-semibold text-slate-100 mt-0.5">{sub.name}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase shrink-0 ${STATUS_BADGE[sub.status]}`}
                    >
                      {sub.status}
                    </span>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">{sub.detail}</p>

                  {sub.latencyMs !== undefined && (
                    <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                      Probe latency: {sub.latencyMs}ms
                    </div>
                  )}

                  {sub.setupInstruction && (
                    <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 text-[11px] text-amber-200/90 leading-relaxed">
                      <span className="font-mono font-semibold text-amber-300">Setup Required: </span>
                      {sub.setupInstruction}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Split: Quick Links + Recent Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="titanium-panel p-6 rounded-2xl space-y-3">
              <h3 className="text-sm font-semibold text-slate-200 pb-2 border-b border-slate-800">
                Service Calibration Links
              </h3>
              <button
                onClick={() => onNavigate('connections')}
                className="w-full p-3 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-cyan-500/40 text-left text-xs flex items-center justify-between"
              >
                <span className="flex items-center gap-2 text-slate-200">
                  <Globe size={14} className="text-cyan-400" />
                  Google Workspace OAuth
                </span>
                <span className="font-mono text-[10px] text-slate-400">Configure →</span>
              </button>
              <button
                onClick={() => onNavigate('security')}
                className="w-full p-3 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-cyan-500/40 text-left text-xs flex items-center justify-between"
              >
                <span className="flex items-center gap-2 text-slate-200">
                  <ShieldCheck size={14} className="text-cyan-400" />
                  Active Devices & Security Audit
                </span>
                <span className="font-mono text-[10px] text-slate-400">Inspect →</span>
              </button>
              <button
                onClick={() => onNavigate('agents')}
                className="w-full p-3 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-cyan-500/40 text-left text-xs flex items-center justify-between"
              >
                <span className="flex items-center gap-2 text-slate-200">
                  <Bot size={14} className="text-cyan-400" />
                  16-Agent Orchestrator Engine
                </span>
                <span className="font-mono text-[10px] text-slate-400">Open →</span>
              </button>
            </div>

            <div className="lg:col-span-2 titanium-panel p-6 rounded-2xl space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <Clock size={15} className="text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-200">Recent Subsystem Activity</h3>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  Rate-limit blocked: {report.performance.rateLimitedRequests}
                </span>
              </div>

              {report.recentActivity.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 font-mono">
                  {report.authenticated
                    ? 'No recent server audit activity recorded yet.'
                    : 'Sign in with Google to view persistent cross-service audit activity.'}
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {report.recentActivity.map((act, idx) => (
                    <div
                      key={`${act.timestamp}_${idx}`}
                      className="p-3 rounded-xl bg-[#070A12] border border-slate-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {act.status === 'success' || act.status === 'completed' ? (
                          <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                        ) : (
                          <XCircle size={14} className="text-amber-400 shrink-0" />
                        )}
                        <div className="truncate">
                          <span className="font-mono text-cyan-300 uppercase text-[10px] mr-2">
                            [{act.source}]
                          </span>
                          <span className="text-slate-200">{act.action}</span>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {new Date(act.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {activeTab === 'tracker' && (
        <div className="space-y-4">
          {trackerReport ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {(Object.entries(trackerReport.summaryCounts) as Array<[FeatureTrackerStatus, number]>).map(
                  ([statusLabel, count]) => (
                    <button
                      key={statusLabel}
                      type="button"
                      onClick={() => setTrackerFilter(trackerFilter === statusLabel ? 'ALL' : statusLabel)}
                      className={`p-3.5 rounded-xl titanium-panel text-left border transition-colors ${
                        trackerFilter === statusLabel ? 'border-cyan-400' : ''
                      }`}
                    >
                      <div className="text-[10px] font-mono text-slate-400 line-clamp-1">{statusLabel}</div>
                      <div className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-1">{count}</div>
                    </button>
                  )
                )}
              </div>

              <div className="titanium-panel p-5 rounded-2xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-100">Live Feature Completion Matrix</h3>
                  {trackerFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setTrackerFilter('ALL')}
                      className="text-xs font-mono text-cyan-400 hover:underline"
                    >
                      Show All ({trackerReport.features.length})
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-[10px] font-mono uppercase text-slate-400">
                        <th className="py-2 pr-3">Module</th>
                        <th className="py-2 pr-3">Capability</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Backend / UI</th>
                        <th className="py-2">Live Runtime Evidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {trackerReport.features
                        .filter((f) => trackerFilter === 'ALL' || f.status === trackerFilter)
                        .map((item) => (
                          <tr key={item.id}>
                            <td className="py-2.5 pr-3 font-semibold text-slate-100 whitespace-nowrap">{item.module}</td>
                            <td className="py-2.5 pr-3 text-slate-300">{item.capability}</td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-mono whitespace-nowrap ${
                                  item.status === 'Fully implemented and verified'
                                    ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                                    : item.status === 'Implemented but awaiting credentials'
                                    ? 'border-amber-500/40 bg-amber-950/30 text-amber-300'
                                    : 'border-slate-700 bg-slate-900 text-slate-300'
                                }`}
                              >
                                {item.status}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300 whitespace-nowrap tabular-nums">
                              {item.backendVerified ? 'BE ✓' : 'BE –'} / {item.uiVerified ? 'UI ✓' : 'UI –'}
                            </td>
                            <td className="py-2.5 text-slate-400">
                              {item.evidence}
                              {item.requirementNote ? (
                                <div className="text-[11px] text-amber-300/90 mt-0.5">{item.requirementNote}</div>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="titanium-panel p-8 rounded-2xl text-center text-xs font-mono text-slate-400">
              Probing feature readiness matrix...
            </div>
          )}
        </div>
      )}

      {activeTab === 'observability' && (
        <div className="space-y-4">
          {report && (
            <div className="titanium-panel p-5 rounded-2xl space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <h3 className="text-sm font-semibold text-slate-100">
                  Live Subsystem Probe Latency Chart (ms)
                </h3>
                <span className="text-[11px] font-mono text-cyan-300 tabular-nums">
                  {onlineCount}/{totalCount} online · {formatUptime(report.uptimeSeconds)} uptime
                </span>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={report.subsystems.map((s) => ({
                      name: s.name.split(' ')[0],
                      latencyMs: s.latencyMs ?? 0,
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} />
                    <YAxis stroke="#94a3b8" fontSize={10} unit="ms" />
                    <Tooltip contentStyle={{ backgroundColor: '#07090F', borderColor: '#334155', fontSize: '11px' }} />
                    <Bar dataKey="latencyMs" name="Latency (ms)" fill="#00E5FF" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {obsReport ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="titanium-panel p-4 rounded-xl">
                  <div className="text-[10px] font-mono uppercase text-slate-400">API Requests</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-cyan-300 mt-1">
                    {obsReport.apiMetrics.totalRequests}
                  </div>
                </div>
                <div className="titanium-panel p-4 rounded-xl">
                  <div className="text-[10px] font-mono uppercase text-slate-400">Error Responses</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-amber-300 mt-1">
                    {obsReport.apiMetrics.errorResponses}
                  </div>
                </div>
                <div className="titanium-panel p-4 rounded-xl">
                  <div className="text-[10px] font-mono uppercase text-slate-400">Avg Latency</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                    {obsReport.apiMetrics.avgLatencyMs} ms
                  </div>
                </div>
                <div className="titanium-panel p-4 rounded-xl">
                  <div className="text-[10px] font-mono uppercase text-slate-400">Firestore Latency</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-emerald-300 mt-1">
                    {obsReport.providers.firestoreLatencyMs} ms
                  </div>
                </div>
                <div className="titanium-panel p-4 rounded-xl">
                  <div className="text-[10px] font-mono uppercase text-slate-400">Live Voice Sessions</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                    {obsReport.activeLiveSessions}
                  </div>
                </div>
              </div>

              {obsReport.apiMetrics.routesBreakdown.length > 0 && (
                <div className="titanium-panel p-5 rounded-2xl space-y-3">
                  <h3 className="text-sm font-semibold text-slate-100 pb-2 border-b border-slate-800">
                    Endpoint Request Volume &amp; Latency Chart
                  </h3>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={obsReport.apiMetrics.routesBreakdown.slice(0, 10)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="route" stroke="#94a3b8" fontSize={10} />
                        <YAxis stroke="#94a3b8" fontSize={10} />
                        <Tooltip contentStyle={{ backgroundColor: '#07090F', borderColor: '#334155', fontSize: '11px' }} />
                        <Bar dataKey="count" name="Requests" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="avgMs" name="Avg ms" fill="#34d399" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="titanium-panel p-5 rounded-2xl space-y-3">
                  <h3 className="text-sm font-semibold text-slate-100 pb-2 border-b border-slate-800">
                    Top Route Telemetry
                  </h3>
                  <div className="space-y-1.5 max-h-72 overflow-y-auto text-xs font-mono">
                    {obsReport.apiMetrics.routesBreakdown.map((r) => (
                      <div key={r.route} className="p-2.5 rounded-lg bg-[#070A12] border border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-slate-200 truncate">{r.route}</span>
                        <span className="text-slate-400 tabular-nums shrink-0">
                          {r.count} req · {r.avgMs}ms · {r.errors} err
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="titanium-panel p-5 rounded-2xl space-y-3">
                  <h3 className="text-sm font-semibold text-slate-100 pb-2 border-b border-slate-800">
                    Recent Sanitized Error Ring Buffer
                  </h3>
                  {obsReport.recentErrors.length === 0 ? (
                    <div className="py-8 text-center text-xs font-mono text-emerald-300">
                      Zero server errors logged in active runtime ring buffer.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-72 overflow-y-auto text-xs font-mono">
                      {obsReport.recentErrors.map((errItem, idx) => (
                        <div key={idx} className="p-2.5 rounded-lg bg-rose-950/30 border border-rose-500/30">
                          <div className="flex items-center justify-between text-rose-300">
                            <span>HTTP {errItem.status} · {errItem.route}</span>
                            <span className="text-[10px]">{new Date(errItem.timestamp).toLocaleTimeString()}</span>
                          </div>
                          <div className="text-[11px] text-slate-300 mt-0.5">{errItem.message}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="titanium-panel p-8 rounded-2xl flex items-center gap-3 text-xs text-slate-300">
              <Lock size={18} className="text-amber-400 shrink-0" />
              <div>
                <div className="font-semibold text-slate-100">Operator-Restricted Observability Console</div>
                <p className="text-slate-400 mt-1">
                  {obsRestrictedMsg || 'Sign in with authorized operator credentials (xhkbasharat786@gmail.com) to inspect API latency, rate-limit counters, and sanitized error logs.'}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'gemini' && (
        <div className="space-y-5">
          <div className="titanium-panel p-5 rounded-2xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Google Gemini Exclusive Intelligence Registry
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Centralized Google Gemini model configuration with automatic fallback ({geminiReport?.primaryModel || 'gemini-4-hydrogen'} → {geminiReport?.fallbackModel || 'gemini-3.1-flash-lite'}). No external AI keys required.
                </p>
              </div>
              <button
                type="button"
                onClick={() => loadGeminiEngine(true)}
                disabled={probingGemini}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-500/40 text-xs font-mono text-cyan-200 transition-colors shrink-0"
              >
                <RefreshCw size={13} className={probingGemini ? 'animate-spin' : ''} />
                <span>{probingGemini ? 'Testing Gemini...' : 'Live Probe Gemini API'}</span>
              </button>
            </div>

            {geminiReport && (
              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-800/80 text-xs font-mono">
                <span
                  className={`px-2.5 py-1 rounded-lg border ${
                    !geminiReport.configured
                      ? STATUS_BADGE.unconfigured
                      : geminiReport.reachable === true
                      ? STATUS_BADGE.online
                      : geminiReport.reachable === false
                      ? STATUS_BADGE.offline
                      : STATUS_BADGE.degraded
                  }`}
                >
                  {!geminiReport.configured
                    ? 'UNCONFIGURED (GEMINI_API_KEY MISSING)'
                    : geminiReport.reachable === true
                    ? `GEMINI VERIFIED ONLINE${geminiReport.latencyMs !== null ? ` · ${geminiReport.latencyMs}ms` : ''}`
                    : geminiReport.reachable === false
                    ? 'GEMINI CONNECTION FAILED'
                    : 'AWAITING LIVE PROBE'}
                </span>
                {geminiReport.probedAt && (
                  <span className="text-[11px] text-slate-400">
                    Last verified: {new Date(geminiReport.probedAt).toLocaleTimeString()}
                  </span>
                )}
              </div>
            )}

            {geminiReport?.error && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{geminiReport.error}</span>
              </div>
            )}
          </div>

          {geminiReport && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {geminiReport.models.map((m) => (
                <div key={m.id} className="titanium-panel p-4 rounded-xl space-y-2 border border-slate-800/80">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-100">{m.label}</div>
                    <span className="px-2 py-0.5 rounded-md border border-cyan-500/30 bg-cyan-950/30 text-[10px] font-mono uppercase text-cyan-300">
                      {m.tier}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-cyan-300">{m.id}</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{m.notes}</p>
                </div>
              ))}
            </div>
          )}

          {geminiReport && geminiReport.usage.length > 0 && (
            <div className="titanium-panel p-5 rounded-2xl space-y-3">
              <h3 className="text-sm font-semibold text-slate-100">Session Gemini Telemetry</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2 pr-3">Model</th>
                      <th className="py-2 pr-3">Calls</th>
                      <th className="py-2">Avg Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-slate-200">
                    {geminiReport.usage.map((u) => (
                      <tr key={u.model}>
                        <td className="py-2 pr-3 text-cyan-300">{u.model}</td>
                        <td className="py-2 pr-3">{u.requests} ({u.failures} fail)</td>
                        <td className="py-2">{u.avgLatencyMs}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Dual-Model Gemini Self-Verification */}
          <div className="titanium-panel p-5 rounded-2xl space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Gemini Dual-Model Independent Audit
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Answers with Gemini 4 Hydrogen and independently audits factual accuracy with Gemini 3.1 Flash-Lite using your existing Gemini connection.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={verifyPrompt}
                onChange={(e) => setVerifyPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') runGeminiVerify();
                }}
                placeholder="Ask a complex question to verify with dual Gemini models..."
                className="flex-1 bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 outline-hidden"
              />
              <button
                type="button"
                onClick={runGeminiVerify}
                disabled={verifyLoading || !verifyPrompt.trim()}
                className="px-4 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-xs font-semibold text-cyan-200 disabled:opacity-40 whitespace-nowrap"
              >
                {verifyLoading ? 'Auditing...' : 'Run Gemini Audit'}
              </button>
            </div>
            {verifyResult && (
              <div className="rounded-xl bg-[#050c1d] border border-cyan-400/20 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-cyan-300">
                  <span>Primary: {verifyResult.primaryModel} · Verifier: {verifyResult.verifierModel}</span>
                  <span>{verifyResult.totalLatencyMs}ms</span>
                </div>
                <div className="text-xs text-slate-100 whitespace-pre-wrap leading-relaxed border-t border-slate-800 pt-2">
                  {verifyResult.synthesizedAnswer}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'perf_hw' && (
        <LatencyAndHardwarePanel
          reliability={geminiReport?.reliability || null}
          onRefreshServerMetrics={() => loadGeminiEngine(false)}
        />
      )}

      {activeTab === 'voice_diag' && (
        <div className="space-y-4">
          <LatencyAndHardwarePanel
            reliability={geminiReport?.reliability || null}
            onRefreshServerMetrics={() => loadGeminiEngine(false)}
            compactLatencyOnly={true}
          />
          <div className="titanium-panel p-5 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Real-Time Voice Pipeline Diagnostics
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Captures genuine runtime timestamps for microphone capture, SpeechRecognition slots, HTTP status, Gemini latency, TTS playback, and exact failed stages.
                </p>
              </div>
              <button
                type="button"
                onClick={() => voiceDiagnosticsStore.clear()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-xs font-mono text-slate-300"
              >
                <Trash2 size={12} />
                <span>Clear Trace</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-[10px] font-mono uppercase text-slate-400">Lifecycle Stage</div>
                <div className="text-cyan-300 font-mono font-semibold mt-1 truncate">{voiceDiag.currentStage}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-[10px] font-mono uppercase text-slate-400">Command ID</div>
                <div className="text-slate-200 font-mono mt-1 truncate">{voiceDiag.activeCommandId || '—'}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-[10px] font-mono uppercase text-slate-400">Mic Track</div>
                <div className="text-slate-200 mt-1 truncate" title={voiceDiag.micTrackLabel || ''}>
                  {voiceDiag.micTrackLabel || 'Not initialized'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-[10px] font-mono uppercase text-slate-400">Backend HTTP</div>
                <div
                  className={`font-mono font-semibold mt-1 ${
                    voiceDiag.lastHttpStatus && voiceDiag.lastHttpStatus < 400
                      ? 'text-emerald-300'
                      : voiceDiag.lastHttpStatus
                      ? 'text-rose-300'
                      : 'text-slate-400'
                  }`}
                >
                  {voiceDiag.lastHttpStatus ?? '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-[10px] font-mono uppercase text-slate-400">Gemini Latency</div>
                <div className="text-slate-200 font-mono mt-1">
                  {voiceDiag.lastGeminiLatencyMs !== null ? `${voiceDiag.lastGeminiLatencyMs}ms` : '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                <div className="text-[10px] font-mono uppercase text-slate-400">Last Final Transcript</div>
                <div className="text-slate-200 mt-1 truncate" title={voiceDiag.lastTranscript || ''}>
                  {voiceDiag.lastTranscript || '—'}
                </div>
              </div>
            </div>

            {voiceDiag.lastError && (
              <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-300" />
                <div>
                  <span className="font-mono font-semibold uppercase">
                    Failed Stage: {voiceDiag.lastFailedStage || 'UNKNOWN'} —{' '}
                  </span>
                  <span>{voiceDiag.lastError}</span>
                </div>
              </div>
            )}

            <div className="overflow-x-auto max-h-[380px] overflow-y-auto rounded-xl border border-slate-800 bg-[#050914]">
              {voiceDiag.entries.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No voice pipeline events recorded yet. Activate microphone capture or issue a voice command to inspect live events.
                </div>
              ) : (
                <table className="w-full text-left text-[11px] font-mono">
                  <thead className="bg-slate-900/90 text-slate-400 sticky top-0 border-b border-slate-800">
                    <tr>
                      <th className="py-2 px-3">Time</th>
                      <th className="py-2 px-3">Event</th>
                      <th className="py-2 px-3">Stage</th>
                      <th className="py-2 px-3">Cmd ID</th>
                      <th className="py-2 px-3">HTTP / Latency</th>
                      <th className="py-2 px-3">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {voiceDiag.entries.map((entry) => (
                      <tr key={entry.id} className={entry.isError ? 'bg-rose-950/25 text-rose-200' : 'text-slate-300'}>
                        <td className="py-1.5 px-3 whitespace-nowrap text-slate-400">
                          {entry.isoTime.slice(11, 23)}
                        </td>
                        <td className="py-1.5 px-3 whitespace-nowrap text-cyan-300">{entry.event}</td>
                        <td className="py-1.5 px-3 whitespace-nowrap">{entry.stage}</td>
                        <td className="py-1.5 px-3 whitespace-nowrap text-slate-400">
                          {entry.commandId ? entry.commandId.slice(-8) : '—'}
                        </td>
                        <td className="py-1.5 px-3 whitespace-nowrap">
                          {entry.httpStatus ? `HTTP ${entry.httpStatus}` : ''}
                          {entry.httpStatus && entry.latencyMs !== null && entry.latencyMs !== undefined ? ' · ' : ''}
                          {entry.latencyMs !== null && entry.latencyMs !== undefined ? `${entry.latencyMs}ms` : ''}
                          {!entry.httpStatus && (entry.latencyMs === null || entry.latencyMs === undefined) ? '—' : ''}
                        </td>
                        <td className="py-1.5 px-3 max-w-md truncate" title={entry.detail}>
                          {entry.detail}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

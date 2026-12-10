import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  Link2,
  Loader2,
  Monitor,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import type {
  AIOrbState,
  BrowserActionLogItem,
  BrowserMonitorItem,
  BrowserSessionRecord,
  SystemNotification,
} from '../types/database';
import { computerWorkspaceApi } from '../services/computerWorkspaceApi';
import { osModulesApi } from '../services/osModulesApi';
import { ConfirmActionModal } from '../components/ConfirmActionModal';
import { WorkspaceOperatorPanel } from '../components/WorkspaceOperatorPanel';
import { audioService } from '../services/audio';

interface ComputerControlViewProps {
  user: User | null;
  authLoading: boolean;
  onSignIn: () => Promise<User | null>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  onOrbStateChange: (state: AIOrbState) => void;
  onNotify: (title: string, message: string, type: SystemNotification['type']) => void;
  initialUrl?: string;
}

type BrowserToolMode = 'workspace' | 'workflow' | 'navigate' | 'compare' | 'form' | 'monitors';

export const ComputerControlView: React.FC<ComputerControlViewProps> = ({
  user,
  authLoading,
  onSignIn,
  getIdToken,
  onOrbStateChange,
  onNotify,
  initialUrl,
}) => {
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [engineAvailable, setEngineAvailable] = useState<boolean>(true);
  const [engineMode, setEngineMode] = useState<string>('playwright_chromium');
  const [session, setSession] = useState<BrowserSessionRecord | null>(null);
  const [actionLogs, setActionLogs] = useState<BrowserActionLogItem[]>([]);
  const [monitors, setMonitors] = useState<BrowserMonitorItem[]>([]);

  const [toolMode, setToolMode] = useState<BrowserToolMode>('workflow');

  // Interactive Command Inputs
  const [workflowPrompt, setWorkflowPrompt] = useState('');
  const [urlInput, setUrlInput] = useState(initialUrl || 'https://example.com');

  useEffect(() => {
    if (initialUrl) {
      setUrlInput(initialUrl);
      setToolMode('navigate');
    }
  }, [initialUrl]);
  const [compareUrls, setCompareUrls] = useState('https://react.dev\nhttps://vuejs.org');
  const [compareCriteria, setCompareCriteria] = useState('Core architecture, developer ergonomics, and documentation clarity');
  const [formUrl, setFormUrl] = useState('');
  const [formFieldsText, setFormFieldsText] = useState('q=Gemini Live API');

  // Active inspection / report state
  const [inspectedPage, setInspectedPage] = useState<{
    url: string;
    title: string;
    screenshotDataUrl: string | null;
    readableText: string;
    headings: string[];
    links: Array<{ text: string; href: string }>;
    injectionWarnings: string[];
    blockedReason: string | null;
    aiSummary?: string;
  } | null>(null);
  const [reportMarkdown, setReportMarkdown] = useState<string>('');
  const [formPreviewResult, setFormPreviewResult] = useState<any>(null);
  const [uiInspection, setUiInspection] = useState<{
    url: string;
    title: string;
    elements: Array<{ role: string; label: string; selectorHint: string; rect: { x: number; y: number; w: number; h: number } }>;
    visionSummary: string;
  } | null>(null);

  // Explicit human confirmation modal
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    title: string;
    description: string;
    impactSummary: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadBrowserState = async () => {
    const token = await getIdToken();
    if (!token) return;
    setLoading(true);
    try {
      const state = await computerWorkspaceApi.getBrowserState(token);
      setEngineAvailable(state.engineAvailable);
      setEngineMode(state.engineMode);
      setSession(state.session);
      setActionLogs(state.actionLogs);
      setMonitors(state.monitors);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load Browser Automation status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      loadBrowserState();
    } else {
      setSession(null);
      setActionLogs([]);
      setMonitors([]);
      setInspectedPage(null);
      setReportMarkdown('');
    }
  }, [user?.uid]);

  const handleNavigate = async (targetUrl?: string) => {
    const token = await getIdToken();
    if (!token) return;
    const url = (targetUrl || urlInput).trim();
    if (!url) return;

    setErrorMsg(null);
    setBusyAction('Navigating Chromium...');
    onOrbStateChange('executing');
    try {
      const res = await computerWorkspaceApi.navigate(token, url, `Open and inspect ${url}`);
      setInspectedPage({
        url: res.url,
        title: res.title,
        screenshotDataUrl: res.screenshotDataUrl,
        readableText: res.readableText,
        headings: res.headings || [],
        links: res.links || [],
        injectionWarnings: res.injectionWarnings || [],
        blockedReason: res.blockedReason || null,
        aiSummary: res.aiSummary || '',
      });
      if (res.aiSummary) setReportMarkdown(res.aiSummary);
      setUrlInput(res.url);
      audioService.playSuccess();
      await loadBrowserState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Navigation failed.');
      audioService.playAlert();
    } finally {
      setBusyAction(null);
      onOrbStateChange('idle');
    }
  };

  const handleCaptureScreenshot = async () => {
    const token = await getIdToken();
    if (!token) return;
    setErrorMsg(null);
    setBusyAction('Capturing live PNG...');
    onOrbStateChange('executing');
    try {
      const res = await computerWorkspaceApi.captureScreenshot(token);
      setInspectedPage((prev) =>
        prev
          ? { ...prev, url: res.url, title: res.title, screenshotDataUrl: res.screenshotDataUrl }
          : {
              url: res.url,
              title: res.title,
              screenshotDataUrl: res.screenshotDataUrl,
              readableText: '',
              headings: [],
              links: [],
              injectionWarnings: [],
              blockedReason: null,
            }
      );
      audioService.playSuccess();
      await loadBrowserState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Screenshot capture failed.');
    } finally {
      setBusyAction(null);
      onOrbStateChange('idle');
    }
  };

  const handleInspectUiElements = async () => {
    setErrorMsg(null);
    setBusyAction('Inspecting DOM & Vision UI Elements...');
    onOrbStateChange('executing');
    try {
      const res = await osModulesApi.inspectComputerElements(urlInput.trim() || undefined);
      setUiInspection({
        url: res.url,
        title: res.title,
        elements: res.elements || [],
        visionSummary: res.visionSummary,
      });
      if (res.screenshotDataUrl) {
        setInspectedPage((prev) =>
          prev
            ? { ...prev, url: res.url, title: res.title, screenshotDataUrl: res.screenshotDataUrl }
            : {
                url: res.url,
                title: res.title,
                screenshotDataUrl: res.screenshotDataUrl,
                readableText: '',
                headings: [],
                links: [],
                injectionWarnings: [],
                blockedReason: null,
              }
        );
      }
      audioService.playSuccess();
      await loadBrowserState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'UI element inspection failed.');
      audioService.playAlert();
    } finally {
      setBusyAction(null);
      onOrbStateChange('idle');
    }
  };

  const handleRunWorkflow = async (overrideObjective?: string) => {
    const token = await getIdToken();
    if (!token) return;
    const objective = (overrideObjective || workflowPrompt).trim();
    if (!objective) return;

    setErrorMsg(null);
    setBusyAction('Running Gemini Vision + Chromium Workflow...');
    onOrbStateChange('executing');
    try {
      const res = await computerWorkspaceApi.runWorkflow(token, objective);
      setReportMarkdown(res.reportMarkdown || '');
      audioService.playSuccess();
      onNotify(
        'Browser Workflow Complete',
        `Visited ${res.visitedPages?.length || 0} page(s) and synthesized verified report.`,
        'success'
      );
      await loadBrowserState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Workflow execution failed.');
      audioService.playAlert();
    } finally {
      setBusyAction(null);
      onOrbStateChange('idle');
    }
  };

  const handleCompareSites = async () => {
    const token = await getIdToken();
    if (!token) return;
    const urls = compareUrls
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (urls.length < 2) {
      setErrorMsg('Enter at least 2 public URLs (one per line) to compare.');
      return;
    }

    setErrorMsg(null);
    setBusyAction('Inspecting & Comparing Sites...');
    onOrbStateChange('executing');
    try {
      const res = await computerWorkspaceApi.compareSites(token, urls, compareCriteria);
      setReportMarkdown(res.comparisonMarkdown || '');
      const lastGood = [...(res.inspections || [])].reverse().find((i) => i.screenshotDataUrl);
      if (lastGood) {
        setInspectedPage({
          url: lastGood.url,
          title: lastGood.title,
          screenshotDataUrl: lastGood.screenshotDataUrl,
          readableText: lastGood.readableText || '',
          headings: lastGood.headings || [],
          links: lastGood.links || [],
          injectionWarnings: lastGood.injectionWarnings || [],
          blockedReason: lastGood.blockedReason || null,
        });
      }
      audioService.playSuccess();
      await loadBrowserState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Site comparison failed.');
    } finally {
      setBusyAction(null);
      onOrbStateChange('idle');
    }
  };

  const parseFormFields = () =>
    formFieldsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.includes('='))
      .map((line) => {
        const idx = line.indexOf('=');
        return { name: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() };
      });

  const handleFormPreview = async () => {
    const token = await getIdToken();
    if (!token) return;
    const fields = parseFormFields();
    if (fields.length === 0) {
      setErrorMsg('Enter form fields as name=value lines (e.g. q=TypeScript).');
      return;
    }

    setErrorMsg(null);
    setBusyAction('Filling Form in Preview Mode...');
    onOrbStateChange('executing');
    try {
      const res = await computerWorkspaceApi.fillForm(token, {
        url: formUrl.trim() || undefined,
        fields,
        confirmSubmit: false,
      });
      setFormPreviewResult(res);
      setInspectedPage((prev) => ({
        url: res.url,
        title: res.title,
        screenshotDataUrl: res.screenshotDataUrl,
        readableText: prev?.readableText || '',
        headings: prev?.headings || [],
        links: prev?.links || [],
        injectionWarnings: prev?.injectionWarnings || [],
        blockedReason: null,
      }));
      await loadBrowserState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Form preview failed.');
    } finally {
      setBusyAction(null);
      onOrbStateChange('idle');
    }
  };

  const triggerConfirmedFormSubmit = () => {
    const fields = parseFormFields();
    setConfirmModal({
      open: true,
      title: 'Confirm Browser Form Submission',
      description:
        'You are authorizing SHEIKH AI to click the Submit button on the target webpage using the previewed field values.',
      impactSummary: `Target URL: ${formUrl || session?.currentUrl || 'Active Page'}\nFields:\n${fields
        .map((f) => `- ${f.name} = ${f.value}`)
        .join('\n')}`,
      confirmLabel: 'Submit Form',
      onConfirm: async () => {
        const token = await getIdToken();
        if (!token) return;
        setBusyAction('Submitting Confirmed Form...');
        try {
          const res = await computerWorkspaceApi.fillForm(token, {
            url: formUrl.trim() || undefined,
            fields,
            confirmSubmit: true,
          });
          setFormPreviewResult(res);
          audioService.playSuccess();
          await loadBrowserState();
        } catch (err: any) {
          setErrorMsg(err?.message || 'Confirmed form submission failed.');
        } finally {
          setBusyAction(null);
          setConfirmModal(null);
        }
      },
    });
  };

  const handleDownloadFile = async () => {
    const token = await getIdToken();
    if (!token) return;
    const url = urlInput.trim();
    if (!url) return;

    setErrorMsg(null);
    setBusyAction('Downloading Public Document...');
    try {
      const res = await computerWorkspaceApi.downloadPublicFile(token, url);
      const byteCharacters = atob(res.base64Data);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const blob = new Blob([new Uint8Array(byteNumbers)], { type: res.contentType });
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = res.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(blobUrl);

      if (res.textPreview) {
        setReportMarkdown(`### Downloaded File Preview: ${res.fileName}\n\n\`\`\`\n${res.textPreview}\n\`\`\``);
      }
      audioService.playSuccess();
      await loadBrowserState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Download failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleMonitorUrl = async (targetUrl?: string) => {
    const token = await getIdToken();
    if (!token) return;
    const url = (targetUrl || urlInput).trim();
    if (!url) return;

    setErrorMsg(null);
    setBusyAction('Checking Page Content Hash...');
    try {
      const res = await computerWorkspaceApi.monitorUrl(token, url);
      onNotify(
        res.monitor.changeDetected ? 'Website Change Detected' : 'Monitor Verified',
        res.monitor.changeDetected
          ? `Content hash changed on ${res.monitor.url}`
          : `No changes detected on ${res.monitor.url}`,
        res.monitor.changeDetected ? 'alert' : 'info'
      );
      audioService.playSuccess();
      await loadBrowserState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Monitor check failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleStopExecution = async () => {
    const token = await getIdToken();
    if (!token) return;
    await computerWorkspaceApi.stopExecution(token);
    setBusyAction(null);
    onOrbStateChange('idle');
    await loadBrowserState();
  };

  const handleTerminateSession = async () => {
    const token = await getIdToken();
    if (!token) return;
    await computerWorkspaceApi.terminateSession(token);
    setInspectedPage(null);
    setFormPreviewResult(null);
    onOrbStateChange('idle');
    audioService.playDeactivate();
    await loadBrowserState();
  };

  if (authLoading) {
    return (
      <div className="titanium-panel rounded-2xl p-10 flex items-center justify-center gap-3 text-slate-300">
        <Loader2 className="animate-spin text-cyan-400" size={20} />
        <span className="text-sm font-mono">Verifying operator credentials...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="space-y-6 pb-12">
        <div className="titanium-panel rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-950/70 border border-cyan-500/30 text-cyan-300 flex items-center justify-center shrink-0">
              <Monitor size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">Complete Computer &amp; Workspace Operator</h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed max-w-2xl">
                Local Workspace Operator is active below under your Owner Authority perimeter. Sign in with Google to also unlock isolated Playwright Chromium browser sessions and website monitors.
              </p>
            </div>
          </div>
          <button
            onClick={() => onSignIn()}
            className="px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-all whitespace-nowrap shrink-0"
          >
            Unlock Browser Automation (Google)
          </button>
        </div>

        <WorkspaceOperatorPanel onNotify={onNotify} />
      </div>
    );
  }

  const activeShot = inspectedPage?.screenshotDataUrl || session?.latestScreenshotDataUrl || null;

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Session Controls */}
      <div className="titanium-panel rounded-2xl p-5 md:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-300 shrink-0">
            <Monitor size={20} />
          </div>
          <div>
            <h2 className="text-lg md:text-xl font-bold text-slate-100">
              Computer Control & Browser Operator
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-400 mt-1">
              <span>
                Engine:{' '}
                <strong className={engineAvailable ? 'text-emerald-400' : 'text-amber-400'}>
                  {engineMode === 'playwright_chromium' ? 'Playwright Chromium (Isolated)' : 'Unavailable'}
                </strong>
              </span>
              <span>·</span>
              <span>
                Session:{' '}
                <strong
                  className={
                    session?.status === 'active'
                      ? 'text-cyan-300'
                      : session?.status === 'awaiting_approval'
                      ? 'text-amber-300'
                      : session?.status === 'terminated' || session?.status === 'stopped'
                      ? 'text-rose-300'
                      : 'text-slate-300'
                  }
                >
                  {(session?.status || 'idle').toUpperCase()}
                </strong>
              </span>
              {session?.currentUrl && (
                <>
                  <span>·</span>
                  <span className="truncate max-w-xs text-slate-300">{session.currentUrl}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadBrowserState}
            disabled={loading}
            className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-500 text-xs font-mono text-slate-200 flex items-center gap-1.5"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
          <button
            onClick={handleStopExecution}
            className="px-3 py-2 rounded-lg bg-amber-950/50 border border-amber-500/40 hover:bg-amber-900/60 text-xs font-mono text-amber-300 flex items-center gap-1.5"
          >
            <Square size={12} fill="currentColor" />
            Stop Execution
          </button>
          <button
            onClick={handleTerminateSession}
            className="px-3 py-2 rounded-lg bg-rose-950/50 border border-rose-500/40 hover:bg-rose-900/60 text-xs font-mono text-rose-300 flex items-center gap-1.5"
          >
            <Trash2 size={13} />
            Terminate Session
          </button>
        </div>
      </div>

      {/* Security Guard Notice & Error Banner */}
      {!engineAvailable && (
        <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2.5">
          <AlertTriangle size={16} className="shrink-0 text-amber-400" />
          <span>
            Headless Chromium binary was not detected on the server host. Real screenshots require an active Playwright browser binary.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert size={16} className="text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-rose-300 hover:text-white text-xs font-mono">
            Dismiss
          </button>
        </div>
      )}

      {inspectedPage?.blockedReason && (
        <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2.5">
          <ShieldAlert size={16} className="text-amber-400 shrink-0" />
          <div>
            <strong className="font-semibold">Access Gate Respected:</strong> {inspectedPage.blockedReason}
          </div>
        </div>
      )}

      {inspectedPage && inspectedPage.injectionWarnings.length > 0 && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/50 text-xs text-rose-200 flex items-center gap-2.5">
          <ShieldAlert size={16} className="text-rose-400 shrink-0" />
          <div>
            <strong className="font-semibold">Prompt-Injection Attempt Sanitized:</strong>{' '}
            {inspectedPage.injectionWarnings.join(' · ')}
          </div>
        </div>
      )}

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        {(
          [
            { id: 'workflow', label: 'Browser Tasks & AI Operator', icon: <Terminal size={14} /> },
            { id: 'workspace', label: 'Workspace & File Operator', icon: <Monitor size={14} /> },
            { id: 'navigate', label: 'Direct URL & Screenshot', icon: <Globe size={14} /> },
            { id: 'compare', label: 'Compare Websites', icon: <Layers size={14} /> },
            { id: 'form', label: 'Form Fill (Approval Gated)', icon: <FileText size={14} /> },
            { id: 'monitors', label: `Page Monitors (${monitors.length})`, icon: <Eye size={14} /> },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              audioService.playClick();
              setToolMode(tab.id);
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-all whitespace-nowrap shrink-0 ${
              toolMode === tab.id
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/40'
                : 'bg-slate-900/60 text-slate-400 border border-slate-800 hover:text-slate-200'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {toolMode === 'workspace' ? (
        <WorkspaceOperatorPanel onNotify={onNotify} />
      ) : (
      /* Main Split Workspace: Controls + Live Browser Viewport */
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left 5 Cols: Command Execution Controls */}
        <div className="xl:col-span-5 space-y-5">
          {toolMode === 'workflow' && (
            <div className="titanium-panel rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">Autonomous Browser Directive</h3>
                <span className="text-[11px] font-mono text-cyan-400">Gemini Vision + Playwright</span>
              </div>
              <textarea
                rows={3}
                value={workflowPrompt}
                onChange={(e) => setWorkflowPrompt(e.target.value)}
                placeholder="e.g., Open https://playwright.dev and summarize its core automation capabilities..."
                className="w-full rounded-xl bg-[#070B13] border border-slate-800 focus:border-cyan-400 p-3 text-xs text-slate-100 placeholder:text-slate-500 outline-hidden"
              />
              <button
                onClick={() => handleRunWorkflow()}
                disabled={Boolean(busyAction) || !workflowPrompt.trim()}
                className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 transition-all"
              >
                {busyAction ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} fill="currentColor" />}
                <span>{busyAction || 'Execute Browser Workflow'}</span>
              </button>

              <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  Preset Operator Directives
                </div>
                {[
                  'Open https://example.com and extract key page structure and links',
                  'Compare three laptops for software engineering and prepare a report',
                  'Find the official documentation for Playwright TypeScript',
                  'Research Anthropic and summarize its primary products and safety focus',
                ].map((preset) => (
                  <button
                    key={preset}
                    onClick={() => {
                      setWorkflowPrompt(preset);
                      handleRunWorkflow(preset);
                    }}
                    disabled={Boolean(busyAction)}
                    className="w-full text-left px-3 py-2 rounded-lg bg-slate-900/70 border border-slate-800 hover:border-cyan-500/40 text-[11px] text-slate-300 hover:text-cyan-200 transition-colors"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          {toolMode === 'navigate' && (
            <div className="titanium-panel rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-100">Direct Public URL Navigation</h3>
              <div className="space-y-2">
                <label className="text-[11px] font-mono text-slate-400">Authorized Public URL</label>
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full rounded-xl bg-[#070B13] border border-slate-800 focus:border-cyan-400 px-3 py-2.5 text-xs text-slate-100 font-mono outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => handleNavigate()}
                  disabled={Boolean(busyAction)}
                  className="py-2.5 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Globe size={14} />
                  <span>Open & Inspect</span>
                </button>
                <button
                  onClick={handleCaptureScreenshot}
                  disabled={Boolean(busyAction)}
                  className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium flex items-center justify-center gap-1.5 border border-slate-700"
                >
                  <Camera size={14} />
                  <span>Capture PNG</span>
                </button>
                <button
                  onClick={handleDownloadFile}
                  disabled={Boolean(busyAction)}
                  className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 border border-slate-700"
                >
                  <Download size={14} />
                  <span>Download File</span>
                </button>
                <button
                  onClick={() => handleMonitorUrl()}
                  disabled={Boolean(busyAction)}
                  className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 border border-slate-700"
                >
                  <Eye size={14} />
                  <span>Monitor Changes</span>
                </button>
                <button
                  onClick={handleInspectUiElements}
                  disabled={Boolean(busyAction)}
                  className="col-span-2 py-2.5 px-3 rounded-xl bg-indigo-950/50 hover:bg-indigo-900/60 text-indigo-200 text-xs font-medium flex items-center justify-center gap-1.5 border border-indigo-500/40"
                >
                  <ShieldCheck size={14} />
                  <span>Inspect UI Elements & Vision Layout</span>
                </button>
              </div>
            </div>
          )}

          {toolMode === 'compare' && (
            <div className="titanium-panel rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-100">Compare Across Websites</h3>
              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-slate-400">Public URLs (2–4, one per line)</label>
                <textarea
                  rows={4}
                  value={compareUrls}
                  onChange={(e) => setCompareUrls(e.target.value)}
                  className="w-full rounded-xl bg-[#070B13] border border-slate-800 focus:border-cyan-400 p-3 text-xs font-mono text-slate-100 outline-hidden"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-slate-400">Comparison Criteria</label>
                <input
                  type="text"
                  value={compareCriteria}
                  onChange={(e) => setCompareCriteria(e.target.value)}
                  className="w-full rounded-xl bg-[#070B13] border border-slate-800 focus:border-cyan-400 px-3 py-2 text-xs text-slate-100 outline-hidden"
                />
              </div>
              <button
                onClick={handleCompareSites}
                disabled={Boolean(busyAction)}
                className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold flex items-center justify-center gap-2"
              >
                {busyAction ? <Loader2 size={14} className="animate-spin" /> : <Layers size={14} />}
                <span>Inspect & Compare Sites</span>
              </button>
            </div>
          )}

          {toolMode === 'form' && (
            <div className="titanium-panel rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">Approval-Gated Form Filling</h3>
                <span className="text-[11px] font-mono text-amber-300">No auto-submit</span>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-slate-400">Target Page URL (optional if already open)</label>
                <input
                  type="url"
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  placeholder={session?.currentUrl || 'https://duckduckgo.com'}
                  className="w-full rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs font-mono text-slate-100 outline-hidden"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-slate-400">Fields (name=value per line; password fields blocked)</label>
                <textarea
                  rows={3}
                  value={formFieldsText}
                  onChange={(e) => setFormFieldsText(e.target.value)}
                  className="w-full rounded-xl bg-[#070B13] border border-slate-800 p-3 text-xs font-mono text-slate-100 outline-hidden"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleFormPreview}
                  disabled={Boolean(busyAction)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium border border-slate-700"
                >
                  Fill Preview Only
                </button>
                <button
                  onClick={triggerConfirmedFormSubmit}
                  disabled={Boolean(busyAction)}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
                >
                  Approve & Submit
                </button>
              </div>
              {formPreviewResult && (
                <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 text-[11px] font-mono text-slate-300 space-y-1">
                  <div>
                    Status:{' '}
                    {formPreviewResult.submitted
                      ? 'Submitted after explicit confirmation'
                      : 'Preview filled — awaiting user approval'}
                  </div>
                  {(formPreviewResult.filledFields || []).map((f: any, i: number) => (
                    <div key={i} className="text-slate-400">
                      {f.name}: {f.matched ? `filled ("${f.value}")` : 'input selector not matched on page'}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {toolMode === 'monitors' && (
            <div className="titanium-panel rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">Website Change Monitors</h3>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">{monitors.length} tracked</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://example.com"
                  className="flex-1 rounded-xl bg-[#070B13] border border-slate-800 px-3 py-2 text-xs font-mono text-slate-100 outline-hidden"
                />
                <button
                  onClick={() => handleMonitorUrl()}
                  disabled={Boolean(busyAction)}
                  className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
                >
                  Add / Check
                </button>
              </div>
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {monitors.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No website monitors registered yet. Add a public URL above to record its baseline SHA-256 content hash.
                  </p>
                ) : (
                  monitors.map((m) => (
                    <div key={m.id} className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-200 truncate">{m.title || m.url}</span>
                        <span
                          className={`text-[10px] font-mono ${
                            m.changeDetected ? 'text-amber-300' : 'text-emerald-400'
                          }`}
                        >
                          {m.changeDetected ? 'CHANGED' : 'UNCHANGED'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">{m.url}</div>
                      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
                        <span>SHA256: {m.lastContentHash.slice(0, 12)}</span>
                        <button
                          onClick={() => handleMonitorUrl(m.url)}
                          className="text-cyan-400 hover:text-cyan-300"
                        >
                          Re-check Now
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Action History Timeline */}
          <div className="titanium-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300">
                Execution Action Timeline
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {actionLogs.length} steps
              </span>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {actionLogs.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  No browser actions executed in this session yet.
                </p>
              ) : (
                actionLogs.map((log) => (
                  <div key={log.id} className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800/80 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span className="text-cyan-300 uppercase">
                        #{log.stepNumber} · {log.actionType}
                      </span>
                      <span
                        className={
                          log.status === 'success'
                            ? 'text-emerald-400'
                            : log.status === 'blocked' || log.status === 'failed'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }
                      >
                        {log.status} · {log.durationMs}ms
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug">{log.details}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right 7 Cols: Live Real Screenshot, Extracted Content, Links & Report */}
        <div className="xl:col-span-7 space-y-5">
          {/* Real Headless Chromium Screenshot Frame */}
          <div className="titanium-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Camera size={15} className="text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Real Browser Screenshot Capture
                </h3>
              </div>
              {inspectedPage?.url || session?.currentUrl ? (
                <a
                  href={inspectedPage?.url || session?.currentUrl || '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] font-mono text-cyan-400 hover:text-cyan-300 flex items-center gap-1 truncate max-w-xs"
                >
                  <span>{inspectedPage?.url || session?.currentUrl}</span>
                  <ExternalLink size={11} />
                </a>
              ) : (
                <span className="text-[11px] font-mono text-slate-500">No active page</span>
              )}
            </div>

            {activeShot ? (
              <div className="rounded-xl overflow-hidden border border-slate-800 bg-black">
                <img
                  src={activeShot}
                  alt={inspectedPage?.title || session?.pageTitle || 'Captured browser page'}
                  className="w-full h-auto max-h-[380px] object-contain"
                />
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-800 bg-[#070B13] py-14 text-center space-y-2">
                <Globe size={28} className="mx-auto text-slate-600" />
                <p className="text-xs text-slate-400">
                  No real PNG screenshot captured yet. Open a public URL or execute a browser workflow to view live browser output.
                </p>
              </div>
            )}
          </div>

          {/* Synthesized Report or Extracted Page Details */}
          {reportMarkdown && (
            <div className="titanium-panel rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5">
                <CheckCircle2 size={15} className="text-emerald-400" />
                <h3 className="text-sm font-semibold text-slate-100">Verified Browser Analysis & Report</h3>
              </div>
              <div className="prose prose-invert prose-xs max-w-none text-slate-200 leading-relaxed">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{reportMarkdown}</ReactMarkdown>
              </div>
            </div>
          )}

          {inspectedPage && (
            <div className="titanium-panel rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  Extracted DOM Content & Links
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  {inspectedPage.links.length} outbound links
                </span>
              </div>

              {inspectedPage.links.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                  {inspectedPage.links.slice(0, 14).map((lnk, idx) => (
                    <button
                      key={`${lnk.href}-${idx}`}
                      onClick={() => handleNavigate(lnk.href)}
                      disabled={Boolean(busyAction)}
                      className="px-2.5 py-1 rounded bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-[11px] text-cyan-300 flex items-center gap-1 max-w-[230px] truncate"
                      title={`Follow link: ${lnk.href}`}
                    >
                      <Link2 size={11} className="shrink-0" />
                      <span className="truncate">{lnk.text || lnk.href}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="p-3 rounded-xl bg-[#070B13] border border-slate-800 text-xs text-slate-300 max-h-52 overflow-y-auto whitespace-pre-wrap font-sans leading-relaxed">
                {inspectedPage.readableText || 'No readable text extracted from this page.'}
              </div>
            </div>
          )}

          {uiInspection && (
            <div className="titanium-panel rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <h3 className="text-sm font-semibold text-slate-100">Visual UI Element Inspector</h3>
                <span className="text-[11px] font-mono tabular-nums text-cyan-400">
                  {uiInspection.elements.length} interactive controls detected
                </span>
              </div>
              {uiInspection.visionSummary && (
                <p className="text-xs text-slate-300 leading-relaxed bg-[#070B13] border border-slate-800 rounded-xl p-3">
                  {uiInspection.visionSummary}
                </p>
              )}
              <div className="max-h-60 overflow-y-auto border border-slate-800 rounded-xl divide-y divide-slate-800/70">
                {uiInspection.elements.map((el, idx) => (
                  <div
                    key={`${el.selectorHint}-${idx}`}
                    className="px-3 py-2 flex items-center justify-between gap-3 text-[11px] bg-[#070B13]"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-cyan-300 mr-2">{el.role}</span>
                      <span className="text-slate-200 truncate">{el.label}</span>
                      <div className="font-mono text-[10px] text-slate-500 truncate">{el.selectorHint}</div>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                      ({el.rect.x}, {el.rect.y}) {el.rect.w}×{el.rect.h}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      )}

      {confirmModal && (
        <ConfirmActionModal
          isOpen={confirmModal.open}
          title={confirmModal.title}
          description={confirmModal.description}
          impactSummary={confirmModal.impactSummary}
          confirmLabel={confirmModal.confirmLabel}
          danger={confirmModal.danger}
          isProcessing={Boolean(busyAction)}
          onCancel={() => setConfirmModal(null)}
          onConfirm={confirmModal.onConfirm}
        />
      )}
    </div>
  );
};

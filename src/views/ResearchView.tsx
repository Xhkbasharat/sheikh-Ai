import React, { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Compass,
  Search,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Download,
  RotateCcw,
  ArrowRight,
  Globe,
  ExternalLink,
  HelpCircle,
  Brain,
  Link2,
  Plus,
  X,
  BookmarkPlus,
} from 'lucide-react';
import {
  AdvancedResearchReport,
  NavigationTab,
  ResearchDossier,
  ResearchMode,
  UniversalWorkspaceLaunch,
} from '../types/database';
import { User } from 'firebase/auth';
import { studioApi } from '../services/studioApi';
import { audioService } from '../services/audio';
import { intelligenceApi } from '../services/intelligenceApi';
import { db } from '../services/storage';

interface ResearchViewProps {
  dossiers: ResearchDossier[];
  onSynthesizeResearch: (topic: string, focusAreas: string[]) => Promise<ResearchDossier>;
  user?: User | null;
  getIdToken?: () => Promise<string | null>;
  onNavigate?: (tab: NavigationTab) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
  launchRequest?: UniversalWorkspaceLaunch | null;
  onResultReady?: (summary: string, title?: string) => void;
}

const RESEARCH_MODES: Array<{ id: ResearchMode; label: string; desc: string }> = [
  { id: 'deep_research', label: 'Deep Grounded Research', desc: 'Live Google Search + multi-source synthesis' },
  { id: 'fact_check', label: 'Fact Verification', desc: 'Claim verification against primary sources' },
  { id: 'source_comparison', label: 'Multi-Source Compare', desc: 'Contrast consensus vs divergent viewpoints' },
  { id: 'academic', label: 'Academic Mode', desc: 'Methodology, peer-reviewed evidence & gaps' },
  { id: 'url_analysis', label: 'URL Context Inspection', desc: 'Extract and analyze specific public URLs' },
];

export const ResearchView: React.FC<ResearchViewProps> = ({
  dossiers,
  onSynthesizeResearch,
  user,
  getIdToken,
  onNavigate,
  onNotify,
  launchRequest,
  onResultReady,
}) => {
  const [topic, setTopic] = useState('');
  const [mode, setMode] = useState<ResearchMode>('deep_research');
  const [selectedFocus, setSelectedFocus] = useState<string[]>([
    'Technical Feasibility',
    'Risk Profile & Countermeasures',
  ]);
  const [urlInput, setUrlInput] = useState('');
  const [urls, setUrls] = useState<string[]>([]);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isSavingVault, setIsSavingVault] = useState(false);
  const [synthError, setSynthError] = useState<string | null>(null);

  const [reports, setReports] = useState<AdvancedResearchReport[]>([]);
  const [activeReport, setActiveReport] = useState<AdvancedResearchReport | null>(null);
  const [activeLegacyDossier, setActiveLegacyDossier] = useState<ResearchDossier | null>(
    dossiers[0] || null
  );
  const lastLaunchIdRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (!launchRequest || launchRequest.workspace !== 'research') return;
    if (lastLaunchIdRef.current === launchRequest.id) return;
    lastLaunchIdRef.current = launchRequest.id;

    const nextMode: ResearchMode =
      launchRequest.subMode === 'source_comparison' ||
      launchRequest.subMode === 'fact_check' ||
      launchRequest.subMode === 'academic' ||
      launchRequest.subMode === 'url_analysis'
        ? launchRequest.subMode
        : 'deep_research';
    setMode(nextMode);
    setTopic(launchRequest.prompt);

    if (launchRequest.preloadedResearch) {
      setReports((prev) => [launchRequest.preloadedResearch!, ...prev]);
      setActiveReport(launchRequest.preloadedResearch);
      setActiveLegacyDossier(null);
      onResultReady?.(launchRequest.preloadedResearch.executiveSummary, launchRequest.preloadedResearch.topic);
      return;
    }

    if (launchRequest.autoExecute && launchRequest.prompt.trim()) {
      setIsSynthesizing(true);
      setSynthError(null);
      (async () => {
        try {
          const token = getIdToken ? await getIdToken() : null;
          const report = await studioApi.runAdvancedResearch(token, {
            topic: launchRequest.prompt.trim(),
            mode: nextMode,
            focusAreas: selectedFocus,
            urls: [],
          });
          setReports((prev) => [report, ...prev]);
          setActiveReport(report);
          setActiveLegacyDossier(null);
          onResultReady?.(report.executiveSummary, report.topic);
          audioService.playSuccess();
        } catch (err: any) {
          setSynthError(err?.message || 'Grounded research synthesis failed.');
        } finally {
          setIsSynthesizing(false);
        }
      })();
    }
  }, [launchRequest?.id]);

  useEffect(() => {
    if (!user || !getIdToken) return;
    let mounted = true;
    (async () => {
      const token = await getIdToken();
      if (!token || !mounted) return;
      studioApi
        .listResearchReports(token)
        .then((list) => {
          if (mounted && list.length > 0) {
            setReports(list);
            setActiveReport((prev) => prev || list[0]);
          }
        })
        .catch(() => {});
    })();
    return () => {
      mounted = false;
    };
  }, [user?.uid]);

  const focusOptions = [
    'Technical Feasibility',
    'Market Capital Allocation',
    'Risk Profile & Countermeasures',
    'Architectural Scalability',
    'Regulatory & Compliance',
    'Competitive Benchmark',
  ];

  const toggleFocus = (opt: string) => {
    if (selectedFocus.includes(opt)) {
      setSelectedFocus(selectedFocus.filter((f) => f !== opt));
    } else {
      setSelectedFocus([...selectedFocus, opt]);
    }
  };

  const addUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      setSynthError('URLs must begin with http:// or https://');
      return;
    }
    if (!urls.includes(trimmed) && urls.length < 5) {
      setUrls([...urls, trimmed]);
      setUrlInput('');
      setSynthError(null);
    }
  };

  const handleSynthesize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || isSynthesizing) return;

    setIsSynthesizing(true);
    setSynthError(null);
    audioService.playActivate();

    try {
      const token = getIdToken ? await getIdToken() : null;
      const report = await studioApi.runAdvancedResearch(token, {
        topic: topic.trim(),
        mode,
        focusAreas: selectedFocus,
        urls,
      });
      setReports((prev) => [report, ...prev]);
      setActiveReport(report);
      setActiveLegacyDossier(null);
      audioService.playSuccess();
    } catch (err: any) {
      // Fallback gracefully if user explicitly expects legacy endpoint, otherwise surface error
      try {
        if (mode === 'deep_research' && urls.length === 0) {
          const legacy = await onSynthesizeResearch(topic.trim(), selectedFocus);
          setActiveLegacyDossier(legacy);
          setActiveReport(null);
          audioService.playSuccess();
          return;
        }
      } catch {}
      setSynthError(err?.message || 'Grounded research synthesis failed.');
      audioService.playAlert();
    } finally {
      setIsSynthesizing(false);
    }
  };

  const handleExportReport = (report: AdvancedResearchReport, format: 'json' | 'md') => {
    const content =
      format === 'json'
        ? JSON.stringify(report, null, 2)
        : report.reportMarkdown ||
          `# ${report.topic}\n\n## Executive Summary\n${report.executiveSummary}`;
    const blob = new Blob([content], {
      type: format === 'json' ? 'application/json' : 'text/markdown',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sheikh_research_${report.topic.replace(/\W+/g, '_').toLowerCase().slice(0, 40)}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportLegacy = (dossier: ResearchDossier) => {
    const dataStr =
      'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(dossier, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute(
      'download',
      `sheikh_research_${dossier.topic.replace(/\s+/g, '_').toLowerCase()}.json`
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl titanium-panel">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-300">
            <Compass size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-100">Grounded Research & Verification Engine</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Live Google Search grounding, direct URL inspection, source comparison, and epistemic claim separation.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('search')}
              className="text-xs font-mono text-cyan-300 px-3 py-1.5 rounded-lg bg-cyan-950/50 border border-cyan-500/40 hover:border-cyan-400 flex items-center gap-1.5"
            >
              <Search size={13} />
              <span>Open Universal Search</span>
            </button>
          )}
          <span className="text-xs font-mono text-cyan-400 px-3 py-1.5 rounded bg-slate-900 border border-slate-800 flex items-center gap-1.5">
            <Globe size={13} />
            <span>Google Search + URL Context Grounded</span>
          </span>
        </div>
      </div>

      {/* Query & Mode Formulation */}
      <div className="p-6 rounded-2xl titanium-panel space-y-4">
        <form onSubmit={handleSynthesize} className="space-y-4">
          {/* Mode Selector */}
          <div>
            <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-400 block mb-2">
              Research Methodology Mode
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {RESEARCH_MODES.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => {
                    audioService.playClick();
                    setMode(m.id);
                  }}
                  className={`text-left p-2.5 rounded-xl border transition-all ${
                    mode === m.id
                      ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-200'
                      : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-semibold">{m.label}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Topic Input */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Research Objective / Claim to Verify / Investigation Vector
            </label>
            <div className="relative">
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. 'Compare NIST post-quantum cryptography standards ML-KEM vs ML-DSA adoption timelines'..."
                className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/40 rounded-xl px-4 py-3 pl-11 text-xs text-slate-100 placeholder:text-slate-500 outline-hidden"
              />
              <Search size={16} className="absolute left-3.5 top-3.5 text-cyan-400" />
            </div>
          </div>

          {/* Optional Target URLs */}
          <div className="space-y-2">
            <label className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
              <Link2 size={12} className="text-cyan-400" />
              <span>Specific Public URLs to Inspect (Optional, up to 5 — SSRF protected)</span>
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addUrl();
                  }
                }}
                placeholder="https://example.org/specification"
                className="flex-1 bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 outline-hidden"
              />
              <button
                type="button"
                onClick={addUrl}
                className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-xs font-mono text-cyan-300 flex items-center gap-1"
              >
                <Plus size={13} />
                <span>Add URL</span>
              </button>
            </div>
            {urls.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {urls.map((u) => (
                  <span
                    key={u}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-[11px] font-mono text-cyan-300"
                  >
                    <span className="truncate max-w-xs">{u}</span>
                    <button
                      type="button"
                      onClick={() => setUrls(urls.filter((x) => x !== u))}
                      className="text-slate-400 hover:text-rose-400"
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Focus Vectors */}
          <div>
            <span className="text-[11px] font-mono text-slate-400 block mb-1.5">
              Strategic Focus Vectors:
            </span>
            <div className="flex flex-wrap gap-2">
              {focusOptions.map((opt) => {
                const isSelected = selectedFocus.includes(opt);
                return (
                  <button
                    type="button"
                    key={opt}
                    onClick={() => toggleFocus(opt)}
                    className={`text-[11px] font-mono px-3 py-1.5 rounded-lg border transition-all ${
                      isSelected
                        ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300 font-semibold'
                        : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {isSelected ? '✓ ' : '+ '} {opt}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={!topic.trim() || isSynthesizing}
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs flex items-center gap-2 transition-all shadow-md font-mono"
            >
              {isSynthesizing ? (
                <>
                  <RotateCcw size={14} className="animate-spin" />
                  <span>GATHERING LIVE EVIDENCE & SYNTHESIZING...</span>
                </>
              ) : (
                <>
                  <Sparkles size={14} />
                  <span>EXECUTE GROUNDED RESEARCH</span>
                </>
              )}
            </button>
          </div>

          {synthError && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle size={15} className="text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-rose-100">Research Synthesis Error</div>
                <div className="font-mono text-[11px] mt-0.5">{synthError}</div>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Archives & Active Report Reader */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Saved Grounded Reports + Legacy Dossiers */}
        <div className="titanium-panel p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <span className="text-xs font-semibold text-slate-200">Research Archives</span>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {reports.length + dossiers.length} Reports
            </span>
          </div>

          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
            {reports.map((rep, idx) => {
              const selected = activeReport === rep;
              return (
                <div
                  key={`rep-${rep.id ?? idx}`}
                  onClick={() => {
                    audioService.playClick();
                    setActiveReport(rep);
                    setActiveLegacyDossier(null);
                  }}
                  className={`p-3 rounded-xl cursor-pointer transition-all ${
                    selected
                      ? 'bg-cyan-950/40 border border-cyan-500/40 text-cyan-200'
                      : 'bg-slate-900/60 border border-slate-800/80 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="text-[10px] font-mono uppercase text-cyan-400">{rep.mode.replace('_', ' ')}</div>
                  <div className="text-xs font-semibold line-clamp-1 mt-0.5">{rep.topic}</div>
                  <div className="text-[10px] font-mono text-slate-400 mt-1 tabular-nums">
                    {rep.citations.length} citations · {rep.createdAt.split('T')[0]}
                  </div>
                </div>
              );
            })}

            {dossiers.map((d) => {
              const selected = !activeReport && activeLegacyDossier?.id === d.id;
              return (
                <div
                  key={d.id}
                  onClick={() => {
                    audioService.playClick();
                    setActiveLegacyDossier(d);
                    setActiveReport(null);
                  }}
                  className={`p-3 rounded-xl cursor-pointer transition-all ${
                    selected
                      ? 'bg-cyan-950/40 border border-cyan-500/40 text-cyan-200'
                      : 'bg-slate-900/60 border border-slate-800/80 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="text-[10px] font-mono uppercase text-slate-400">Dossier Archive</div>
                  <div className="text-xs font-semibold line-clamp-1 mt-0.5">{d.topic}</div>
                  <div className="text-[10px] font-mono text-slate-400 mt-1">{d.createdAt}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Center & Right: Active Research Reader */}
        <div className="lg:col-span-2 titanium-panel p-6 rounded-2xl space-y-5">
          {activeReport ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-800">
                <div>
                  <span className="text-[10px] font-mono text-cyan-400 uppercase tracking-widest">
                    GROUNDED RESEARCH BRIEF · {activeReport.mode.replace('_', ' ').toUpperCase()} · {activeReport.modelUsed}
                  </span>
                  <h3 className="text-base font-bold text-slate-100 mt-1">{activeReport.topic}</h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isSavingVault}
                    onClick={async () => {
                      setIsSavingVault(true);
                      const md = activeReport.reportMarkdown || activeReport.executiveSummary;
                      try {
                        if (user) {
                          await intelligenceApi.saveToKnowledgeVault({
                            title: `Research: ${activeReport.topic}`,
                            query: activeReport.topic,
                            summaryMarkdown: md,
                            results: activeReport.citations.map((c, idx) => ({
                              id: `cit_${idx}`,
                              platform: 'google',
                              platformLabel: 'Google Search',
                              title: c.title,
                              url: c.uri,
                              description: '',
                              sourceName: c.domain || 'Web Source',
                              contentType: 'article',
                              verifiedApiBacked: true,
                            })),
                          });
                        } else {
                          db.saveKnowledgeDoc({
                            id: `k_res_${Date.now()}`,
                            title: `Research: ${activeReport.topic}`,
                            category: 'Intelligence',
                            snippet: (activeReport.executiveSummary || md).slice(0, 160),
                            tags: ['research', activeReport.mode],
                            updatedAt: new Date().toISOString().split('T')[0],
                            content: md,
                          });
                        }
                        audioService.playSuccess();
                        onNotify?.('Saved to Knowledge Vault', `"${activeReport.topic}" archived for RAG retrieval.`, 'success');
                      } catch (err: any) {
                        onNotify?.('Save Failed', err?.message || 'Unable to save to Knowledge Vault.', 'alert');
                      } finally {
                        setIsSavingVault(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-cyan-950/60 border border-cyan-500/40 hover:border-cyan-400 text-xs font-mono text-cyan-300 flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <BookmarkPlus size={13} />
                    <span>{isSavingVault ? 'Saving...' : 'Save to Knowledge Vault'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportReport(activeReport, 'md')}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-300 flex items-center gap-1.5"
                  >
                    <Download size={13} />
                    <span>Markdown</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportReport(activeReport, 'json')}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-300 flex items-center gap-1.5"
                  >
                    <Download size={13} />
                    <span>JSON</span>
                  </button>
                </div>
              </div>

              {/* 01. Executive Summary */}
              <div className="space-y-2">
                <h4 className="text-xs font-mono uppercase text-cyan-400 tracking-wider">
                  01. Executive Synthesis
                </h4>
                <div className="text-xs text-slate-200 leading-relaxed bg-[#07090F] p-4 rounded-xl border border-slate-800">
                  {activeReport.executiveSummary}
                </div>
              </div>

              {/* 02. Epistemic Integrity Triad */}
              <div className="grid grid-cols-1 gap-4">
                <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-500/30 space-y-2">
                  <div className="text-xs font-mono uppercase text-emerald-400 flex items-center gap-1.5">
                    <Globe size={14} />
                    <span>02A. Retrieved Information (Grounded Web & URL Evidence)</span>
                  </div>
                  {activeReport.retrievedFacts.length === 0 ? (
                    <div className="text-xs text-slate-400">No directly grounded web claims extracted.</div>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-slate-200">
                      {activeReport.retrievedFacts.map((fact, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 size={13} className="text-emerald-400 shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{fact}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-sky-950/20 border border-sky-500/30 space-y-2">
                  <div className="text-xs font-mono uppercase text-sky-400 flex items-center gap-1.5">
                    <Brain size={14} />
                    <span>02B. Model Background Knowledge (Context & Frameworks)</span>
                  </div>
                  {activeReport.modelKnowledge.length === 0 ? (
                    <div className="text-xs text-slate-400">All findings relied strictly on live retrieved sources.</div>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-slate-200">
                      {activeReport.modelKnowledge.map((item, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <ArrowRight size={13} className="text-sky-400 shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/30 space-y-2">
                  <div className="text-xs font-mono uppercase text-amber-400 flex items-center gap-1.5">
                    <HelpCircle size={14} />
                    <span>02C. Uncertain, Unverified, or Conflicting Conclusions</span>
                  </div>
                  {activeReport.uncertainConclusions.length === 0 ? (
                    <div className="text-xs text-slate-400">No significant source contradictions flagged.</div>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-amber-100">
                      {activeReport.uncertainConclusions.map((item, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <AlertTriangle size={13} className="text-amber-400 shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Grounded Source Citations */}
              {activeReport.citations.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-mono uppercase text-cyan-400 tracking-wider">
                    03. Grounded Source Citations ({activeReport.citations.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeReport.citations.map((cit, idx) => (
                      <a
                        key={idx}
                        href={cit.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-cyan-500/40 transition-all flex items-start justify-between gap-2 group"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-200 group-hover:text-cyan-300 truncate">
                            {cit.title}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                            {cit.domain || cit.uri}
                          </div>
                        </div>
                        <ExternalLink size={13} className="text-cyan-400 shrink-0 mt-0.5" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Full Markdown Synthesis */}
              {activeReport.reportMarkdown && (
                <div className="space-y-2">
                  <h4 className="text-xs font-mono uppercase text-cyan-400 tracking-wider">
                    04. Comprehensive Research Report
                  </h4>
                  <div className="prose prose-invert prose-sm max-w-none bg-[#07090F] p-5 rounded-xl border border-slate-800 text-xs leading-relaxed">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{activeReport.reportMarkdown}</ReactMarkdown>
                  </div>
                </div>
              )}
            </>
          ) : activeLegacyDossier ? (
            <>
              <div className="flex items-start justify-between pb-3 border-b border-slate-800">
                <div>
                  <span className="text-[10px] font-mono text-cyan-400 uppercase tracking-widest">
                    EXECUTIVE RESEARCH BRIEF · {activeLegacyDossier.createdAt}
                  </span>
                  <h3 className="text-base font-bold text-slate-100 mt-1">{activeLegacyDossier.topic}</h3>
                </div>
                <button
                  onClick={() => handleExportLegacy(activeLegacyDossier)}
                  className="p-2 text-slate-400 hover:text-cyan-300 rounded-lg hover:bg-slate-800 transition-colors"
                  title="Export Report JSON"
                >
                  <Download size={16} />
                </button>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-mono uppercase text-cyan-400 tracking-wider">
                  01. Executive Synthesis
                </h4>
                <p className="text-xs text-slate-200 leading-relaxed bg-[#07090F] p-4 rounded-xl border border-slate-800">
                  {activeLegacyDossier.executiveSummary}
                </p>
              </div>

              {activeLegacyDossier.keyFindings && activeLegacyDossier.keyFindings.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-mono uppercase text-cyan-400 tracking-wider">
                    02. Key Strategic Findings
                  </h4>
                  <div className="space-y-2">
                    {activeLegacyDossier.keyFindings.map((finding, idx) => (
                      <div key={idx} className="p-3 rounded-lg bg-slate-900/60 border border-slate-800/90 text-xs text-slate-300 flex items-start gap-2.5">
                        <CheckCircle2 size={14} className="text-cyan-400 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">{finding}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeLegacyDossier.strategicRecommendations && activeLegacyDossier.strategicRecommendations.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-mono uppercase text-emerald-400 tracking-wider">
                    03. Strategic Action Directives
                  </h4>
                  <div className="space-y-2">
                    {activeLegacyDossier.strategicRecommendations.map((rec, idx) => (
                      <div key={idx} className="p-3 rounded-lg bg-emerald-950/20 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2.5">
                        <ArrowRight size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">{rec}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="h-64 flex flex-col items-center justify-center text-center text-slate-400">
              <Compass size={36} className="text-slate-600 mb-2" />
              <p className="text-xs">Enter a topic or claim above to run grounded multi-source research.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

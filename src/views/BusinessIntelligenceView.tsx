import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Briefcase,
  RotateCcw,
  Download,
  Copy,
  Check,
  Sparkles,
  Info,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import type { BusinessReport, UniversalWorkspaceLaunch } from '../types/database';
import { osModulesApi } from '../services/osModulesApi';
import { audioService } from '../services/audio';

interface BusinessIntelligenceViewProps {
  launchRequest?: UniversalWorkspaceLaunch | null;
  onResultReady?: (summary: string, title?: string) => void;
}

export const BusinessIntelligenceView: React.FC<BusinessIntelligenceViewProps> = ({
  launchRequest,
  onResultReady,
}) => {
  const [topic, setTopic] = useState('Enterprise AI Workflow Automation Platform');
  const [industry, setIndustry] = useState('B2B SaaS');
  const [budgetContext, setBudgetContext] = useState('Seed / $1.5M ARR target');
  const [report, setReport] = useState<BusinessReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastLaunchIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!launchRequest || launchRequest.workspace !== 'business') return;
    if (lastLaunchIdRef.current === launchRequest.id) return;
    lastLaunchIdRef.current = launchRequest.id;

    setTopic(launchRequest.prompt);
    if (launchRequest.autoExecute && launchRequest.prompt.trim()) {
      setLoading(true);
      setError(null);
      osModulesApi
        .analyzeBusiness({ topic: launchRequest.prompt.trim() })
        .then((res) => {
          setReport(res.report);
          onResultReady?.(res.report.executiveSummaryMarkdown.slice(0, 300), res.report.topic);
          audioService.playSuccess();
        })
        .catch((err: any) => setError(err?.message || 'Business intelligence analysis failed.'))
        .finally(() => setLoading(false));
    }
  }, [launchRequest?.id]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return;
    setLoading(true);
    setError(null);
    audioService.playActivate();
    try {
      const res = await osModulesApi.analyzeBusiness({
        topic: topic.trim(),
        industry: industry.trim() || undefined,
        budgetContext: budgetContext.trim() || undefined,
      });
      setReport(res.report);
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Business intelligence analysis failed.');
      audioService.playAlert();
    } finally {
      setLoading(false);
    }
  };

  const formatMarkdownExport = (rep: BusinessReport) =>
    `# Business & Strategy Report: ${rep.topic}\n\n${rep.executiveSummaryMarkdown}\n\n## Assumptions\n${rep.assumptions.map((a) => `- ${a}`).join('\n')}\n\n## Presentation Outline\n${rep.presentationOutline.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n`;

  const handleDownloadMd = () => {
    if (!report) return;
    const blob = new Blob([formatMarkdownExport(report)], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `business-strategy-${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      <div className="titanium-panel p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)] shrink-0">
            <Briefcase size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-[var(--sheikh-text-strong)]">Business & Strategy Intelligence</h2>
            <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
              Executive briefings, competitor positioning matrices, 4-quadrant SWOT analysis, KPI benchmarks with explicit assumptions, and slide outlines.
            </p>
          </div>
        </div>
        {report && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(formatMarkdownExport(report));
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-xs font-mono text-[var(--sheikh-text)] flex items-center gap-1.5"
            >
              {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
              <span>{copied ? 'Copied' : 'Copy Outline'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadMd}
              className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs font-mono flex items-center gap-1.5"
            >
              <Download size={13} />
              <span>Export .MD</span>
            </button>
          </div>
        )}
      </div>

      <form onSubmit={handleAnalyze} className="titanium-panel p-6 rounded-2xl grid grid-cols-1 md:grid-cols-4 gap-3 items-end text-xs">
        <div className="md:col-span-2">
          <label className="block font-mono text-[11px] text-[var(--sheikh-text-muted)] mb-1">Strategic Topic / Venture</label>
          <input
            type="text"
            required
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-xl p-2.5 text-[var(--sheikh-text-strong)] outline-hidden"
          />
        </div>
        <div>
          <label className="block font-mono text-[11px] text-[var(--sheikh-text-muted)] mb-1">Industry</label>
          <input
            type="text"
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
            className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-xl p-2.5 text-[var(--sheikh-text-strong)] outline-hidden"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !topic.trim()}
          className="py-2.5 px-4 rounded-xl bg-[var(--sheikh-accent)] hover:opacity-90 disabled:opacity-40 text-slate-950 font-semibold font-mono flex items-center justify-center gap-1.5"
        >
          {loading ? <RotateCcw size={13} className="animate-spin" /> : <Sparkles size={13} />}
          <span>{loading ? 'Analyzing...' : 'Synthesize Strategy'}</span>
        </button>
        <div className="md:col-span-4">
          <label className="block font-mono text-[11px] text-[var(--sheikh-text-muted)] mb-1">Scale / Budget Context</label>
          <input
            type="text"
            value={budgetContext}
            onChange={(e) => setBudgetContext(e.target.value)}
            className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-xl p-2 text-[var(--sheikh-text-strong)] outline-hidden"
          />
        </div>
      </form>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">{error}</div>
      )}

      {report && (
        <div className="space-y-6">
          <div className="titanium-panel p-6 rounded-2xl space-y-3">
            <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">Executive Briefing</div>
            <div className="prose prose-sm dark:prose-invert max-w-none text-xs leading-relaxed">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{report.executiveSummaryMarkdown}</ReactMarkdown>
            </div>
          </div>

          {/* 4-Quadrant SWOT */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            {(
              [
                { title: 'Strengths', items: report.swot.strengths, cls: 'text-emerald-400' },
                { title: 'Weaknesses', items: report.swot.weaknesses, cls: 'text-amber-400' },
                { title: 'Opportunities', items: report.swot.opportunities, cls: 'text-cyan-400' },
                { title: 'Threats', items: report.swot.threats, cls: 'text-rose-400' },
              ] as const
            ).map((q) => (
              <div key={q.title} className="titanium-panel p-4 rounded-xl space-y-2">
                <div className={`font-mono uppercase text-[11px] font-semibold ${q.cls}`}>{q.title}</div>
                <ul className="space-y-1 text-[var(--sheikh-text)] list-disc pl-4">
                  {q.items.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* Competitors & KPI Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="titanium-panel p-5 rounded-2xl space-y-3">
              <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)] pb-2 border-b border-[var(--sheikh-border)]">
                Competitor Positioning Matrix
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--sheikh-border)] text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">
                      <th className="py-2 pr-2">Competitor</th>
                      <th className="py-2 pr-2">Positioning</th>
                      <th className="py-2 pr-2">Strengths</th>
                      <th className="py-2">Gaps</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sheikh-border)]/60">
                    {report.competitors.map((c, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-2 font-semibold text-[var(--sheikh-text-strong)]">{c.name}</td>
                        <td className="py-2 pr-2 text-[var(--sheikh-text)]">{c.positioning}</td>
                        <td className="py-2 pr-2 text-emerald-400">{c.strengths}</td>
                        <td className="py-2 text-amber-300">{c.gaps}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="titanium-panel p-5 rounded-2xl space-y-3">
              <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)] pb-2 border-b border-[var(--sheikh-border)]">
                KPI Benchmark Comparison (Baseline vs Target)
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.kpis}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="metric" stroke="#94a3b8" fontSize={10} />
                    <YAxis stroke="#94a3b8" fontSize={10} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                    <Bar dataKey="baseline" name="Baseline" fill="#64748b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="target" name="Target" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Assumptions & Presentation Outline */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className="titanium-panel p-5 rounded-2xl space-y-2">
              <div className="text-xs font-mono uppercase text-amber-300 flex items-center gap-1.5">
                <Info size={14} /> Explicit Modeling Assumptions
              </div>
              <ul className="space-y-1 text-[var(--sheikh-text)] list-disc pl-4">
                {report.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>

            <div className="titanium-panel p-5 rounded-2xl space-y-2">
              <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">Presentation Deck Outline</div>
              <ol className="space-y-1 text-[var(--sheikh-text)] list-decimal pl-4">
                {report.presentationOutline.map((slide, i) => (
                  <li key={i}>{slide}</li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

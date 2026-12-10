import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  BarChart3,
  UploadCloud,
  RotateCcw,
  Sparkles,
  Download,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Minus,
  Info,
  FileSpreadsheet,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { DatasetAnalysisResult, UniversalWorkspaceLaunch } from '../types/database';
import { studioApi } from '../services/studioApi';
import { audioService } from '../services/audio';

interface DataAnalysisViewProps {
  getIdToken?: () => Promise<string | null>;
  launchRequest?: UniversalWorkspaceLaunch | null;
  onResultReady?: (summary: string, title?: string) => void;
}

const SAMPLE_CSV = `month,revenue_usd,operating_cost_usd,active_customers,churn_rate_pct,region
2026-01,142000,88000,1240,2.4,North America
2026-02,151500,90200,1315,2.1,North America
2026-03,164000,93000,1410,1.9,Europe
2026-04,159000,95500,1395,2.3,Europe
2026-05,178000,97200,1520,1.7,Asia-Pacific
2026-06,192500,101000,1640,1.6,North America
2026-07,485000,104500,1710,1.5,North America
2026-08,205000,106000,1785,1.8,Europe`;

export const DataAnalysisView: React.FC<DataAnalysisViewProps> = ({
  getIdToken,
  launchRequest,
  onResultReady,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState('');
  const [sheetName, setSheetName] = useState('');
  const [question, setQuestion] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DatasetAnalysisResult | null>(null);
  const [chartTypeOverride, setChartTypeOverride] = useState<'auto' | 'bar' | 'line' | 'area' | 'pie'>('auto');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastLaunchIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!launchRequest || launchRequest.workspace !== 'data') return;
    if (lastLaunchIdRef.current === launchRequest.id) return;
    lastLaunchIdRef.current = launchRequest.id;

    const attachedFile = (launchRequest.attachments || []).find((a) => Boolean(a.file))?.file || null;
    if (attachedFile) {
      setFile(attachedFile);
    }
    if (launchRequest.prompt) {
      setQuestion(launchRequest.prompt);
    }
    if (!launchRequest.autoExecute) return;

    let cancelled = false;
    setIsRunning(true);
    setError(null);
    audioService.playActivate();

    (async () => {
      try {
        const token = getIdToken ? await getIdToken() : null;
        const res = attachedFile
          ? await studioApi.analyzeDataset(token, {
              file: attachedFile,
              question: launchRequest.prompt || undefined,
            })
          : await studioApi.createChartFromPrompt(token, launchRequest.prompt || 'Create a performance trend chart');
        if (cancelled) return;
        setResult(res);
        setChartTypeOverride('auto');
        onResultReady?.(`Generated ${res.charts.length} interactive chart(s) for "${res.title}" (${res.rowCount} rows).`, res.title);
        audioService.playSuccess();
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message || 'Unable to generate chart.');
          audioService.playAlert();
        }
      } finally {
        if (!cancelled) setIsRunning(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [launchRequest?.id]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file && !rawText.trim()) {
      setError('Upload a CSV, XLSX, TSV, or JSON file or paste dataset rows below.');
      return;
    }

    setIsRunning(true);
    setError(null);
    audioService.playActivate();

    try {
      const token = getIdToken ? await getIdToken() : null;
      const res = await studioApi.analyzeDataset(token, {
        file,
        rawText: rawText.trim() || undefined,
        sheetName: sheetName.trim() || undefined,
        question: question.trim() || undefined,
      });
      setResult(res);
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Dataset analysis failed.');
      audioService.playAlert();
    } finally {
      setIsRunning(false);
    }
  };

  const handleLoadSample = () => {
    setFile(null);
    setRawText(SAMPLE_CSV);
    setQuestion('Identify revenue outliers, growth trend slope, and cost-to-revenue efficiency.');
    audioService.playClick();
  };

  const handleExport = (format: 'json' | 'md') => {
    if (!result) return;
    const content =
      format === 'json'
        ? JSON.stringify(result, null, 2)
        : `# Data Analysis Report: ${result.title}\n\nRows: ${result.rowCount} | Columns: ${result.columnCount}\n\n${result.insightsMarkdown}\n\n## Methodology\n${result.methodologyNotes}\n`;
    const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sheikh_data_analysis.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl titanium-panel">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-300">
            <BarChart3 size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-100">Data Analysis Agent Studio</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Deterministic statistics, IQR/z-score outlier detection, interactive Recharts visualization, and Gemini insights.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLoadSample}
          className="px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-xs font-mono text-cyan-300"
        >
          Load Sample Financial Dataset
        </button>
      </div>

      {/* Upload & Query Form */}
      <form onSubmit={handleAnalyze} className="titanium-panel p-6 rounded-2xl space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) {
                setFile(f);
                audioService.playClick();
              }
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer flex flex-col items-center justify-center transition-all ${
              isDragging
                ? 'border-cyan-400 bg-cyan-950/20'
                : 'border-slate-700/80 hover:border-cyan-500/50 bg-[#07090F]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.tsv,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setFile(f);
                e.target.value = '';
              }}
            />
            <UploadCloud size={26} className="text-cyan-400 mb-2" />
            {file ? (
              <div className="text-xs font-mono text-cyan-300 flex items-center gap-1.5">
                <FileSpreadsheet size={14} />
                <span>
                  {file.name} ({(file.size / 1024).toFixed(1)} KB)
                </span>
              </div>
            ) : (
              <>
                <div className="text-xs font-semibold text-slate-200">Drop CSV, XLSX, TSV, or JSON</div>
                <div className="text-[10px] font-mono text-slate-400 mt-1">Click to choose dataset file (up to 25 MB)</div>
              </>
            )}
          </div>

          <div>
            <label className="text-[11px] font-mono text-slate-400 block mb-1">
              Or Paste Raw CSV / JSON Rows Directly
            </label>
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              spellCheck={false}
              placeholder="col_a,col_b,col_c&#10;10,20,30&#10;12,24,28..."
              className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl p-3 text-xs font-mono text-slate-100 outline-hidden"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="text-[11px] font-mono text-slate-400 block mb-1">
              Analytical Question (Optional)
            </label>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. Which metrics show abnormal spikes, and what cleaning steps are recommended?"
              className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl px-4 py-2.5 text-xs text-slate-100 outline-hidden"
            />
          </div>

          <div>
            <label className="text-[11px] font-mono text-slate-400 block mb-1">
              XLSX Sheet Name (Optional)
            </label>
            <input
              type="text"
              value={sheetName}
              onChange={(e) => setSheetName(e.target.value)}
              placeholder={result?.sheetNames?.join(', ') || 'Default: first sheet'}
              className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl px-4 py-2.5 text-xs text-slate-100 outline-hidden"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isRunning || (!file && !rawText.trim())}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center gap-2"
          >
            {isRunning ? (
              <>
                <RotateCcw size={14} className="animate-spin" />
                <span>COMPUTING STATISTICS & INSIGHTS...</span>
              </>
            ) : (
              <>
                <Sparkles size={14} />
                <span>EXECUTE DATA ANALYSIS</span>
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle size={14} className="text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </form>

      {/* Results Dashboard */}
      {result && (
        <div className="space-y-6">
          {/* KPI Bar */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="titanium-panel p-4 rounded-xl">
              <div className="text-[10px] font-mono uppercase text-slate-400">Dataset Rows</div>
              <div className="text-2xl font-bold font-mono text-cyan-300 mt-1 tabular-nums">
                {result.rowCount.toLocaleString()}
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">{result.fileName}</div>
            </div>
            <div className="titanium-panel p-4 rounded-xl">
              <div className="text-[10px] font-mono uppercase text-slate-400">Columns Profiled</div>
              <div className="text-2xl font-bold font-mono text-slate-100 mt-1 tabular-nums">
                {result.columnCount}
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                {result.columnStats.filter((c) => c.type === 'numeric').length} numeric ·{' '}
                {result.columnStats.filter((c) => c.type === 'categorical').length} categorical
              </div>
            </div>
            <div className="titanium-panel p-4 rounded-xl">
              <div className="text-[10px] font-mono uppercase text-slate-400">Anomalies / Outliers</div>
              <div className="text-2xl font-bold font-mono text-amber-300 mt-1 tabular-nums">
                {result.outliers.length}
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5">IQR + |z| &ge; 2.5</div>
            </div>
            <div className="titanium-panel p-4 rounded-xl flex flex-col justify-between">
              <div className="text-[10px] font-mono uppercase text-slate-400">Export Report</div>
              <div className="flex items-center gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => handleExport('md')}
                  className="flex-1 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-[11px] font-mono text-slate-200 flex items-center justify-center gap-1"
                >
                  <Download size={12} />
                  <span>MD</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('json')}
                  className="flex-1 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-[11px] font-mono text-slate-200 flex items-center justify-center gap-1"
                >
                  <Download size={12} />
                  <span>JSON</span>
                </button>
              </div>
            </div>
          </div>

          {/* Interactive Recharts Visualizations */}
          {result.charts.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-400">
                    Interactive Chart Type
                  </span>
                  {(['auto', 'bar', 'line', 'area', 'pie'] as const).map((ct) => (
                    <button
                      key={ct}
                      type="button"
                      onClick={() => setChartTypeOverride(ct)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono uppercase border transition-colors ${
                        chartTypeOverride === ct
                          ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200 font-semibold'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {ct}
                    </button>
                  ))}
                </div>
                {result.assumptions?.[0] && (
                  <span className="text-[11px] font-mono text-amber-300/90 px-2.5 py-1 rounded-lg bg-slate-900/80 border border-slate-800">
                    {result.assumptions[0]}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {result.charts.map((chart, idx) => {
                  const effectiveType = chartTypeOverride === 'auto' ? chart.chartType : chartTypeOverride;
                  const PIE_COLORS = ['#00E5FF', '#34d399', '#f59e0b', '#a78bfa', '#fb7185', '#38bdf8'];
                  const primaryY = chart.yKeys[0] || 'value';
                  return (
                    <div key={idx} className="titanium-panel p-5 rounded-2xl space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-mono uppercase tracking-wider text-cyan-400">
                          {chart.title}
                        </div>
                        <span className="text-[10px] font-mono uppercase text-slate-400">{effectiveType}</span>
                      </div>
                      <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          {effectiveType === 'line' ? (
                            <LineChart data={chart.data}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                              <XAxis dataKey={chart.xKey} stroke="#94a3b8" fontSize={10} />
                              <YAxis stroke="#94a3b8" fontSize={10} />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: '#07090F',
                                  borderColor: '#334155',
                                  fontSize: '11px',
                                }}
                              />
                              <Legend wrapperStyle={{ fontSize: '11px' }} />
                              {chart.yKeys.map((yk, yIdx) => (
                                <Line
                                  key={yk}
                                  type="monotone"
                                  dataKey={yk}
                                  stroke={yIdx === 0 ? '#00E5FF' : yIdx === 1 ? '#34d399' : '#f59e0b'}
                                  strokeWidth={2}
                                  dot={{ r: 3 }}
                                />
                              ))}
                            </LineChart>
                          ) : effectiveType === 'area' ? (
                            <AreaChart data={chart.data}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                              <XAxis dataKey={chart.xKey} stroke="#94a3b8" fontSize={10} />
                              <YAxis stroke="#94a3b8" fontSize={10} />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: '#07090F',
                                  borderColor: '#334155',
                                  fontSize: '11px',
                                }}
                              />
                              <Legend wrapperStyle={{ fontSize: '11px' }} />
                              {chart.yKeys.map((yk, yIdx) => (
                                <Area
                                  key={yk}
                                  type="monotone"
                                  dataKey={yk}
                                  stroke={yIdx === 0 ? '#00E5FF' : yIdx === 1 ? '#34d399' : '#f59e0b'}
                                  fill={yIdx === 0 ? '#00E5FF' : yIdx === 1 ? '#34d399' : '#f59e0b'}
                                  fillOpacity={0.22}
                                  strokeWidth={2}
                                />
                              ))}
                            </AreaChart>
                          ) : effectiveType === 'pie' ? (
                            <PieChart>
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: '#07090F',
                                  borderColor: '#334155',
                                  fontSize: '11px',
                                }}
                              />
                              <Legend wrapperStyle={{ fontSize: '11px' }} />
                              <Pie
                                data={chart.data.slice(0, 8)}
                                dataKey={primaryY}
                                nameKey={chart.xKey}
                                cx="50%"
                                cy="50%"
                                outerRadius={84}
                                label
                              >
                                {chart.data.slice(0, 8).map((_entry, cIdx) => (
                                  <Cell key={`cell-${cIdx}`} fill={PIE_COLORS[cIdx % PIE_COLORS.length]} />
                                ))}
                              </Pie>
                            </PieChart>
                          ) : (
                            <BarChart data={chart.data}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                              <XAxis dataKey={chart.xKey} stroke="#94a3b8" fontSize={10} />
                              <YAxis stroke="#94a3b8" fontSize={10} />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: '#07090F',
                                  borderColor: '#334155',
                                  fontSize: '11px',
                                }}
                              />
                              <Legend wrapperStyle={{ fontSize: '11px' }} />
                              {chart.yKeys.map((yk, yIdx) => (
                                <Bar
                                  key={yk}
                                  dataKey={yk}
                                  fill={yIdx === 0 ? '#00E5FF' : yIdx === 1 ? '#38bdf8' : '#34d399'}
                                  radius={[4, 4, 0, 0]}
                                />
                              ))}
                            </BarChart>
                          )}
                        </ResponsiveContainer>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Column Statistics Table */}
          <div className="titanium-panel p-5 rounded-2xl space-y-3">
            <div className="text-xs font-mono uppercase tracking-wider text-cyan-400">
              Deterministic Column Statistics
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-900/70 text-slate-300 border-b border-slate-800">
                  <tr>
                    <th className="px-3 py-2">Column</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Valid / Missing</th>
                    <th className="px-3 py-2">Min / Max</th>
                    <th className="px-3 py-2">Mean / Median</th>
                    <th className="px-3 py-2">StdDev / IQR</th>
                    <th className="px-3 py-2">Trend / Top Values</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-slate-200 tabular-nums">
                  {result.columnStats.map((col) => (
                    <tr key={col.column} className="hover:bg-slate-900/40">
                      <td className="px-3 py-2 font-semibold text-cyan-300">{col.column}</td>
                      <td className="px-3 py-2 text-[11px] uppercase text-slate-400">{col.type}</td>
                      <td className="px-3 py-2">
                        {col.count} / <span className={col.missing > 0 ? 'text-amber-300' : 'text-slate-400'}>{col.missing}</span>
                      </td>
                      {col.type === 'numeric' ? (
                        <>
                          <td className="px-3 py-2">{col.min} .. {col.max}</td>
                          <td className="px-3 py-2">{col.mean} / {col.median}</td>
                          <td className="px-3 py-2">{col.stdDev} / {col.iqr}</td>
                          <td className="px-3 py-2">
                            <span className="inline-flex items-center gap-1">
                              {col.trendDirection === 'upward' && <TrendingUp size={13} className="text-emerald-400" />}
                              {col.trendDirection === 'downward' && <TrendingDown size={13} className="text-rose-400" />}
                              {col.trendDirection === 'flat' && <Minus size={13} className="text-slate-400" />}
                              <span>{col.trendDirection} ({col.trendSlope})</span>
                            </span>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-3 py-2 text-slate-500">—</td>
                          <td className="px-3 py-2 text-slate-500">—</td>
                          <td className="px-3 py-2 text-slate-400">{col.uniqueValues} unique</td>
                          <td className="px-3 py-2 text-[11px] text-slate-300">
                            {col.topValues.slice(0, 3).map((tv) => `${tv.value} (${tv.count})`).join(', ')}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Outliers & Cleaning Suggestions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="titanium-panel p-5 rounded-2xl space-y-3">
              <div className="text-xs font-mono uppercase tracking-wider text-amber-400">
                Detected Outliers ({result.outliers.length})
              </div>
              {result.outliers.length === 0 ? (
                <div className="text-xs text-slate-400 py-4">No statistical outliers flagged across numeric columns.</div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {result.outliers.map((o, idx) => (
                    <div key={idx} className="p-3 rounded-lg bg-[#07090F] border border-slate-800 text-xs flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-amber-300">Row {o.rowIndex}</span> ·{' '}
                        <span className="font-semibold text-slate-200">{o.column}</span> ={' '}
                        <span className="font-mono text-cyan-300 tabular-nums">{o.value}</span>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">{o.reason}</div>
                      </div>
                      <span className="text-[11px] font-mono text-amber-300 tabular-nums shrink-0">
                        z={o.zScore}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="titanium-panel p-5 rounded-2xl space-y-3">
              <div className="text-xs font-mono uppercase tracking-wider text-cyan-400">
                Data Cleaning Recommendations
              </div>
              <div className="space-y-2">
                {result.cleaningSuggestions.map((s, idx) => (
                  <div key={idx} className="p-3 rounded-lg bg-[#07090F] border border-slate-800 text-xs text-slate-200 leading-relaxed">
                    {s}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Gemini Business Insights + Methodology & Assumptions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 titanium-panel p-6 rounded-2xl space-y-3">
              <div className="text-xs font-mono uppercase tracking-wider text-cyan-400">
                Executive Analytical Insights
              </div>
              <div className="prose prose-invert prose-sm max-w-none bg-[#07090F] p-5 rounded-xl border border-slate-800 text-xs leading-relaxed">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.insightsMarkdown}</ReactMarkdown>
              </div>
            </div>

            <div className="titanium-panel p-6 rounded-2xl space-y-3">
              <div className="text-xs font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <Info size={14} />
                <span>Methodology & Assumptions</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed bg-[#07090F] p-3.5 rounded-xl border border-slate-800">
                {result.methodologyNotes}
              </p>
              <div className="space-y-1.5">
                {result.assumptions.map((a, idx) => (
                  <div key={idx} className="text-[11px] text-slate-300 bg-slate-900/60 p-2.5 rounded-lg border border-slate-800">
                    • {a}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

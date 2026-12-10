import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpDown,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  MapPin,
  Maximize2,
  Play,
  Sparkles,
  Square,
  Table as TableIcon,
  Volume2,
  X,
} from 'lucide-react';
import type { KnowledgeDoc, NavigationTab, VisualImageItem, VisualResponsePayload } from '../types/database';
import { audioService } from '../services/audio';
import { VoiceWaveformVisualizer } from './VoiceWaveformVisualizer';

interface VisualResponseRendererProps {
  payload: VisualResponsePayload;
  onNavigate?: (tab: NavigationTab) => void;
  onSaveToKnowledgeVault?: (doc: KnowledgeDoc) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

const PIE_COLORS = ['#00e5ff', '#38bdf8', '#eab308', '#818cf8', '#34d399', '#f472b6'];

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

async function downloadSvgAsPng(svgMarkup: string, fileName: string) {
  const img = new Image();
  const url = svgToDataUrl(svgMarkup);
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('SVG rasterization failed'));
    img.src = url;
  });
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1000;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = fileName.replace(/\.svg$/i, '') + '.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);
  }, 'image/png');
}

function downloadTextBlob(content: string, fileName: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const VisualResponseRenderer: React.FC<VisualResponseRendererProps> = ({
  payload,
  onNavigate,
  onSaveToKnowledgeVault,
  onNotify,
}) => {
  const [lightboxImg, setLightboxImg] = useState<VisualImageItem | null>(null);
  const [chartTypeOverride, setChartTypeOverride] = useState<'area' | 'bar' | 'line' | 'pie' | null>(null);
  const [tableFilter, setTableFilter] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [showCodePreview, setShowCodePreview] = useState(Boolean(payload.code?.runnableHtml));
  const [copiedCode, setCopiedCode] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [savedCardIds, setSavedCardIds] = useState<Record<string, boolean>>({});
  const [showDocPreview, setShowDocPreview] = useState(true);

  const activeChartType = chartTypeOverride || payload.chart?.chartType || 'area';

  const filteredTableRows = useMemo(() => {
    if (!payload.table) return [];
    const q = tableFilter.trim().toLowerCase();
    let rows = payload.table.rows.filter((row) => {
      if (!q) return true;
      return Object.values(row).some((v) => String(v ?? '').toLowerCase().includes(q));
    });
    if (sortCol) {
      rows = [...rows].sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        const an = Number(av);
        const bn = Number(bv);
        if (Number.isFinite(an) && Number.isFinite(bn)) {
          return sortAsc ? an - bn : bn - an;
        }
        return sortAsc
          ? String(av ?? '').localeCompare(String(bv ?? ''))
          : String(bv ?? '').localeCompare(String(av ?? ''));
      });
    }
    return rows;
  }, [payload.table, tableFilter, sortCol, sortAsc]);

  const handleToggleAudioBrief = () => {
    if (isSpeaking) {
      audioService.stopSpeaking();
      setIsSpeaking(false);
      return;
    }
    const text = payload.spokenSummary || payload.headline;
    setIsSpeaking(true);
    audioService.speak(text, { rate: 1.0, pitch: 1.0 });
    const unsub = audioService.onSpeakingChange((speaking) => {
      if (!speaking) {
        setIsSpeaking(false);
        unsub();
      }
    });
  };

  const handleSaveCard = (title: string, summary: string, url: string, id: string) => {
    const content = `${summary}\n\nSource: ${url}`;
    onSaveToKnowledgeVault?.({
      id: `kv_vis_${Date.now()}_${id.slice(-4)}`,
      title: title.slice(0, 120),
      category: 'Intelligence',
      snippet: summary.slice(0, 160),
      content,
      fileSize: `${Math.max(1, Math.round(content.length / 1024))} KB`,
      updatedAt: new Date().toISOString().split('T')[0],
      tags: ['visual-research', 'verified-source'],
    });
    setSavedCardIds((prev) => ({ ...prev, [id]: true }));
    audioService.playSuccess();
    onNotify?.('Saved to Knowledge Vault', title, 'success');
  };

  const exportTableCsv = () => {
    if (!payload.table) return;
    const cols = payload.table.columns;
    const csvLines = [
      cols.map((c) => `"${c.replace(/"/g, '""')}"`).join(','),
      ...filteredTableRows.map((r) =>
        cols.map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(',')
      ),
    ];
    downloadTextBlob(csvLines.join('\n'), `${payload.table.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, 'text/csv');
  };

  return (
    <div className="space-y-4 text-left animate-in fade-in duration-300">
      {/* Header + Audio Waveform Briefing Bar */}
      <div className="rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-accent)]/35 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--sheikh-accent)]">
              <Sparkles size={12} />
              <span>Visual Intelligence Output</span>
              <span className="text-[var(--sheikh-text-muted)]">·</span>
              <span className="text-[var(--sheikh-text-muted)]">{payload.modelUsed}</span>
              <span className="text-[var(--sheikh-text-muted)]">·</span>
              <span className="text-[var(--sheikh-text-muted)] tabular-nums">{payload.latencyMs} ms</span>
            </div>
            <h3 className="text-base md:text-lg font-bold text-[var(--sheikh-text-strong)] mt-1">
              {payload.headline}
            </h3>
          </div>

          {/* Audio Player + Waveform Button */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleAudioBrief}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono flex items-center gap-1.5 border transition-colors ${
                isSpeaking
                  ? 'bg-[var(--sheikh-accent)] text-slate-950 border-[var(--sheikh-accent)] font-semibold'
                  : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text)] hover:border-[var(--sheikh-accent)]/60'
              }`}
            >
              {isSpeaking ? <Square size={12} /> : <Volume2 size={13} />}
              <span>{isSpeaking ? 'Stop Audio' : 'Play Audio Brief'}</span>
            </button>
          </div>
        </div>

        {/* Animated Voice Waveform Bar when Audio Brief plays */}
        {isSpeaking && (
          <div className="rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 px-3 py-2 flex items-center gap-3">
            <span className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)] shrink-0">VOICE SYNTH</span>
            <VoiceWaveformVisualizer active={isSpeaking} audioLevel={0.62} mode="speaking" height={28} />
          </div>
        )}

        {/* Live Execution Step Timeline */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--sheikh-border)]">
          {payload.executionSteps.map((step, i) => (
            <div
              key={step.id}
              className="flex items-center gap-1.5 text-[10px] font-mono px-2 py-1 rounded-md bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]"
              title={step.detail}
            >
              {step.status === 'completed' ? (
                <CheckCircle2 size={11} className="text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle size={11} className="text-amber-400 shrink-0" />
              )}
              <span className="text-[var(--sheikh-text)]">
                {i + 1}. {step.label}
              </span>
              {typeof step.durationMs === 'number' && step.durationMs > 0 && (
                <span className="text-[var(--sheikh-text-muted)] tabular-nums">{step.durationMs}ms</span>
              )}
            </div>
          ))}
        </div>

        {/* Executive Summary Markdown */}
        <div className="prose prose-invert prose-xs max-w-none text-xs md:text-sm text-[var(--sheikh-text)] leading-relaxed">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{payload.summaryMarkdown}</ReactMarkdown>
        </div>
      </div>

      {/* Honest Capability Notices (e.g. Paid Image / Veo Video Engine Status) */}
      {payload.capabilityNotices.length > 0 && (
        <div className="space-y-2">
          {payload.capabilityNotices.map((notice, idx) => (
            <div
              key={idx}
              className="rounded-xl bg-amber-950/25 border border-amber-500/35 px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={14} className="text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-amber-200">{notice.capability}</div>
                  <p className="text-[11px] text-amber-100/80 mt-0.5">{notice.detail}</p>
                </div>
              </div>
              {onNavigate && notice.capability.toLowerCase().includes('video') && (
                <button
                  type="button"
                  onClick={() => onNavigate('creative_lab')}
                  className="px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[11px] font-mono shrink-0 hover:bg-amber-400/30"
                >
                  Open Video Studio
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 1. VISUAL IMAGE & VECTOR ARTWORK GALLERY */}
      {payload.images.length > 0 && (
        <div className="rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sheikh-text-strong)]">
              <ImageIcon size={15} className="text-[var(--sheikh-accent)]" />
              <span>Visual Media &amp; Generated Graphics ({payload.images.length})</span>
            </div>
          </div>

          <div className={`grid gap-3 ${payload.images.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
            {payload.images.map((img) => {
              const displaySrc = img.svgMarkup ? svgToDataUrl(img.svgMarkup) : img.src;
              return (
                <div
                  key={img.id}
                  className="group rounded-xl overflow-hidden bg-[#060a14] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/50 transition-all"
                >
                  <div className="relative aspect-[16/10] bg-[#04070f] flex items-center justify-center overflow-hidden">
                    {displaySrc && (
                      <img
                        src={displaySrc}
                        alt={img.title}
                        className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setLightboxImg(img)}
                      className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-black/75 border border-white/15 text-slate-100 hover:border-[var(--sheikh-accent)] transition-colors"
                      title="Expand full-size visual preview"
                    >
                      <Maximize2 size={13} />
                    </button>
                  </div>
                  <div className="p-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--sheikh-border)]">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate">
                        {img.title}
                      </div>
                      {img.caption && (
                        <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)] truncate">
                          {img.caption}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {img.svgMarkup && (
                        <>
                          <button
                            type="button"
                            onClick={() => downloadSvgAsPng(img.svgMarkup!, img.downloadName || 'sheikh-visual.png')}
                            className="px-2 py-1 rounded-md bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-[10px] font-mono flex items-center gap-1"
                          >
                            <Download size={11} />
                            <span>PNG</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadTextBlob(img.svgMarkup!, img.downloadName || 'sheikh-visual.svg', 'image/svg+xml')
                            }
                            className="px-2 py-1 rounded-md border border-[var(--sheikh-border)] text-[10px] font-mono text-[var(--sheikh-text)] hover:border-[var(--sheikh-accent)]"
                          >
                            SVG
                          </button>
                        </>
                      )}
                      {img.sourceUrl && (
                        <a
                          href={img.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2 py-1 rounded-md border border-[var(--sheikh-border)] text-[10px] font-mono text-[var(--sheikh-accent)] flex items-center gap-1"
                        >
                          <span>Source</span>
                          <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. PLAYABLE VIDEO PLAYERS & EMBEDS */}
      {payload.videos.length > 0 && (
        <div className="rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sheikh-text-strong)]">
            <Film size={15} className="text-[var(--sheikh-accent)]" />
            <span>Playable Video Previews ({payload.videos.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {payload.videos.map((vid) => (
              <div key={vid.id} className="rounded-xl overflow-hidden border border-[var(--sheikh-border)] bg-[#060a14]">
                {vid.provider === 'youtube' && vid.embedUrl ? (
                  <div className="aspect-video w-full bg-black">
                    <iframe
                      src={vid.embedUrl}
                      title={vid.title}
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : vid.provider === 'html5_video' && vid.videoUrl ? (
                  <video src={vid.videoUrl} controls className="w-full aspect-video bg-black" />
                ) : (
                  <div className="p-4 text-xs text-[var(--sheikh-text-muted)] space-y-2">
                    <div className="font-semibold text-amber-300">{vid.title}</div>
                    <p>{vid.detail}</p>
                  </div>
                )}
                <div className="p-2.5 flex items-center justify-between gap-2 text-xs border-t border-[var(--sheikh-border)]">
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--sheikh-text-strong)] truncate">{vid.title}</div>
                    {vid.author && <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">{vid.author}</div>}
                  </div>
                  {vid.watchUrl && (
                    <a
                      href={vid.watchUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] font-mono text-[var(--sheikh-accent)] flex items-center gap-1 shrink-0"
                    >
                      <span>Watch</span>
                      <ExternalLink size={10} />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. ANIMATED INTERACTIVE CHARTS & KPI DASHBOARD */}
      {payload.chart && (
        <div className="rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{payload.chart.title}</div>
              {payload.chart.subtitle && (
                <div className="text-[11px] text-[var(--sheikh-text-muted)]">{payload.chart.subtitle}</div>
              )}
            </div>
            <div className="flex items-center gap-1 bg-[var(--sheikh-surface-solid)] p-0.5 rounded-lg border border-[var(--sheikh-border)]">
              {(['area', 'bar', 'line', 'pie'] as const).map((ct) => (
                <button
                  key={ct}
                  type="button"
                  onClick={() => setChartTypeOverride(ct)}
                  className={`px-2 py-1 rounded-md text-[10px] font-mono uppercase transition-colors ${
                    activeChartType === ct
                      ? 'bg-[var(--sheikh-accent)] text-slate-950 font-semibold'
                      : 'text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)]'
                  }`}
                >
                  {ct}
                </button>
              ))}
            </div>
          </div>

          {payload.chart.kpis && payload.chart.kpis.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {payload.chart.kpis.map((k, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]"
                >
                  <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">{k.label}</div>
                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <span className="text-base font-bold text-[var(--sheikh-text-strong)] tabular-nums">{k.value}</span>
                    {k.delta && <span className="text-[11px] font-mono text-emerald-400">{k.delta}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="w-full h-64 bg-[#060a14] rounded-xl p-3 border border-[var(--sheikh-border)]">
            <ResponsiveContainer width="100%" height="100%">
              {activeChartType === 'bar' ? (
                <BarChart data={payload.chart.data}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey={payload.chart.xKey} stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0b1222', borderColor: '#1e293b', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {payload.chart.series.map((s) => (
                    <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[5, 5, 0, 0]} />
                  ))}
                </BarChart>
              ) : activeChartType === 'line' ? (
                <LineChart data={payload.chart.data}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey={payload.chart.xKey} stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0b1222', borderColor: '#1e293b', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {payload.chart.series.map((s) => (
                    <Line
                      key={s.key}
                      type="monotone"
                      dataKey={s.key}
                      name={s.label}
                      stroke={s.color}
                      strokeWidth={2.5}
                      dot={{ r: 3.5 }}
                    />
                  ))}
                </LineChart>
              ) : activeChartType === 'pie' ? (
                <PieChart>
                  <Tooltip contentStyle={{ backgroundColor: '#0b1222', borderColor: '#1e293b', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Pie
                    data={payload.chart.data}
                    dataKey={payload.chart.series[0]?.key || 'primary'}
                    nameKey={payload.chart.xKey}
                    cx="50%"
                    cy="50%"
                    outerRadius={82}
                    label
                  >
                    {payload.chart.data.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                </PieChart>
              ) : (
                <AreaChart data={payload.chart.data}>
                  <defs>
                    <linearGradient id="sheikhChartGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#00e5ff" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#00e5ff" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey={payload.chart.xKey} stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0b1222', borderColor: '#1e293b', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {payload.chart.series.map((s, idx) => (
                    <Area
                      key={s.key}
                      type="monotone"
                      dataKey={s.key}
                      name={s.label}
                      stroke={s.color}
                      strokeWidth={2.2}
                      fill={idx === 0 ? 'url(#sheikhChartGrad)' : 'transparent'}
                    />
                  ))}
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* 4. INTERACTIVE LIVE MAP & ROUTE VISUALIZATION */}
      {payload.map && (
        <div className="rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sheikh-text-strong)]">
              <MapPin size={15} className="text-[var(--sheikh-accent)]" />
              <span>{payload.map.title}</span>
              {payload.map.distanceKm !== null && payload.map.distanceKm !== undefined && (
                <span className="text-[11px] font-mono text-[var(--sheikh-accent)]">
                  · {payload.map.distanceKm.toLocaleString()} km direct
                </span>
              )}
            </div>
            <a
              href={payload.map.externalMapUrl}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1 rounded-lg bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] text-[11px] font-mono flex items-center gap-1"
            >
              <span>Open Live Route / Map</span>
              <ExternalLink size={11} />
            </a>
          </div>

          <div className="rounded-xl overflow-hidden border border-[var(--sheikh-border)] h-64 bg-[#070d1a]">
            <iframe
              src={payload.map.embedUrl}
              title={payload.map.title}
              className="w-full h-full border-0"
              loading="lazy"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            {payload.map.locations.map((loc, idx) => (
              <div key={idx} className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)]">
                <div className="font-semibold text-[var(--sheikh-text-strong)]">{loc.name}</div>
                <div className="text-[var(--sheikh-text-muted)] truncate">{loc.displayName}</div>
                <div className="font-mono text-[10px] text-[var(--sheikh-accent)] mt-0.5 tabular-nums">
                  {loc.lat.toFixed(4)}° N, {loc.lon.toFixed(4)}° E
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. INTERACTIVE SORTABLE & FILTERABLE DATA TABLE */}
      {payload.table && payload.table.rows.length > 0 && (
        <div className="rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sheikh-text-strong)]">
              <TableIcon size={15} className="text-[var(--sheikh-accent)]" />
              <span>{payload.table.title}</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
                placeholder="Filter rows..."
                className="px-2.5 py-1 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[11px] text-[var(--sheikh-text-strong)] outline-hidden w-36"
              />
              <button
                type="button"
                onClick={exportTableCsv}
                className="px-2.5 py-1 rounded-lg border border-[var(--sheikh-border)] text-[10px] font-mono text-[var(--sheikh-accent)] flex items-center gap-1 hover:border-[var(--sheikh-accent)]"
              >
                <Download size={11} />
                <span>CSV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[var(--sheikh-border)]">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-[var(--sheikh-surface-solid)] text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">
                <tr>
                  {payload.table.columns.map((col) => (
                    <th key={col} className="px-3 py-2 border-b border-[var(--sheikh-border)]">
                      <button
                        type="button"
                        onClick={() => {
                          if (sortCol === col) setSortAsc(!sortAsc);
                          else {
                            setSortCol(col);
                            setSortAsc(true);
                          }
                        }}
                        className="flex items-center gap-1 hover:text-[var(--sheikh-accent)]"
                      >
                        <span>{col}</span>
                        <ArrowUpDown size={10} />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sheikh-border)]">
                {filteredTableRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[var(--sheikh-accent)]/5">
                    {payload.table!.columns.map((col) => (
                      <td key={col} className="px-3 py-2 text-[var(--sheikh-text)] tabular-nums">
                        {String(row[col] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. CODE PREVIEW & LIVE RUNNABLE SANDBOX */}
      {payload.code && (
        <div className="rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sheikh-text-strong)]">
              <Code2 size={15} className="text-[var(--sheikh-accent)]" />
              <span>{payload.code.title}</span>
              <span className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">
                · {payload.code.language}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {payload.code.runnableHtml && (
                <button
                  type="button"
                  onClick={() => setShowCodePreview((p) => !p)}
                  className="px-2.5 py-1 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-[10px] font-mono flex items-center gap-1"
                >
                  <Play size={11} />
                  <span>{showCodePreview ? 'Hide Live Preview' : 'Run Live Sandbox'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(payload.code!.code);
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 1600);
                }}
                className="px-2.5 py-1 rounded-lg border border-[var(--sheikh-border)] text-[10px] font-mono text-[var(--sheikh-text)] flex items-center gap-1"
              >
                {copiedCode ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                <span>{copiedCode ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {showCodePreview && payload.code.runnableHtml && (
            <div className="rounded-xl overflow-hidden border border-[var(--sheikh-accent)]/40 bg-white">
              <iframe
                srcDoc={payload.code.runnableHtml}
                title={`${payload.code.title} Sandbox Preview`}
                sandbox="allow-scripts"
                className="w-full h-72 border-0"
              />
            </div>
          )}

          <pre className="p-3.5 rounded-xl bg-[#040812] border border-slate-800 text-[11px] font-mono text-cyan-100 overflow-x-auto max-h-64">
            <code>{payload.code.code}</code>
          </pre>
        </div>
      )}

      {/* 7. DOCUMENT & DOWNLOADABLE FILE PREVIEW */}
      {payload.document && (
        <div className="rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sheikh-text-strong)]">
              <FileText size={15} className="text-[var(--sheikh-accent)]" />
              <span>{payload.document.title}</span>
              <span className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">({payload.document.fileName})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowDocPreview((p) => !p)}
                className="px-2.5 py-1 rounded-lg border border-[var(--sheikh-border)] text-[10px] font-mono text-[var(--sheikh-text)]"
              >
                {showDocPreview ? 'Collapse Preview' : 'Preview Document'}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextBlob(payload.document!.content, payload.document!.fileName, 'text/markdown;charset=utf-8')
                }
                className="px-2.5 py-1 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-[10px] font-mono flex items-center gap-1"
              >
                <Download size={11} />
                <span>Download .MD</span>
              </button>
            </div>
          </div>
          {showDocPreview && (
            <div className="p-3.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] prose prose-invert prose-xs max-w-none text-xs max-h-64 overflow-y-auto">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{payload.document.content}</ReactMarkdown>
            </div>
          )}
        </div>
      )}

      {/* 8. VISUAL RESEARCH CARDS WITH THUMBNAILS, CITATIONS & SAVE TO KNOWLEDGE VAULT */}
      {payload.researchCards.length > 0 && (
        <div className="rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sheikh-text-strong)]">
              <Globe size={15} className="text-[var(--sheikh-accent)]" />
              <span>Verified Live Sources &amp; Citations ({payload.researchCards.length})</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {payload.researchCards.map((card) => (
              <div
                key={card.id}
                className="rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/45 transition-all overflow-hidden flex flex-col justify-between"
              >
                <div className="flex gap-3 p-3">
                  {card.thumbnailUrl && (
                    <img
                      src={card.thumbnailUrl}
                      alt={card.title}
                      className="w-20 h-16 rounded-lg object-cover border border-[var(--sheikh-border)] shrink-0 bg-slate-950"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-[var(--sheikh-accent)]">
                      <span>{card.platform}</span>
                      <span className="text-[var(--sheikh-text-muted)]">·</span>
                      <span className="text-[var(--sheikh-text-muted)] truncate">{card.sourceName}</span>
                    </div>
                    <a
                      href={card.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-[var(--sheikh-text-strong)] hover:text-[var(--sheikh-accent)] line-clamp-2 mt-0.5 block"
                    >
                      {card.title}
                    </a>
                    <p className="text-[11px] text-[var(--sheikh-text-muted)] line-clamp-2 mt-1">
                      {card.summary}
                    </p>
                  </div>
                </div>
                <div className="px-3 py-2 border-t border-[var(--sheikh-border)] flex items-center justify-between text-[10px] font-mono">
                  <a
                    href={card.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[var(--sheikh-accent)] hover:underline flex items-center gap-1"
                  >
                    <span>Open Source</span>
                    <ExternalLink size={10} />
                  </a>
                  {onSaveToKnowledgeVault && (
                    <button
                      type="button"
                      disabled={Boolean(savedCardIds[card.id])}
                      onClick={() => handleSaveCard(card.title, card.summary, card.url, card.id)}
                      className="text-[var(--sheikh-text)] hover:text-[var(--sheikh-accent)] flex items-center gap-1 disabled:text-emerald-400"
                    >
                      {savedCardIds[card.id] ? <Check size={11} /> : <BookmarkPlus size={11} />}
                      <span>{savedCardIds[card.id] ? 'Saved' : 'Save to Vault'}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fullscreen Image Lightbox Modal */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxImg(null)}
        >
          <div
            className="max-w-4xl w-full rounded-2xl bg-[#070b14] border border-[var(--sheikh-accent)]/40 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--sheikh-border)]">
              <span className="text-sm font-semibold text-white truncate">{lightboxImg.title}</span>
              <button
                type="button"
                onClick={() => setLightboxImg(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 flex items-center justify-center bg-[#04070e] max-h-[75vh]">
              <img
                src={lightboxImg.svgMarkup ? svgToDataUrl(lightboxImg.svgMarkup) : lightboxImg.src}
                alt={lightboxImg.title}
                className="max-h-[68vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

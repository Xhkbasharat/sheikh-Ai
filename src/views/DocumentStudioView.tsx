import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  FileSpreadsheet,
  UploadCloud,
  FileText,
  X,
  RotateCcw,
  Sparkles,
  Download,
  AlertTriangle,
  ShieldAlert,
  Languages,
  Table2,
  Bookmark,
} from 'lucide-react';
import { DocumentAnalysisResult, DocumentTaskMode, UniversalWorkspaceLaunch } from '../types/database';
import { studioApi } from '../services/studioApi';
import { audioService } from '../services/audio';

const DOCUMENT_MODES: Array<{ id: DocumentTaskMode; label: string; desc: string }> = [
  { id: 'summarize', label: 'Summarize', desc: 'Executive overview preserving structure & citations' },
  { id: 'extract_structured', label: 'Extract Structured Data', desc: 'Schema-typed JSON & key attribute extraction' },
  { id: 'qa', label: 'Document Q&A', desc: 'Answer targeted questions strictly from text' },
  { id: 'translate', label: 'Translate', desc: 'Translate documents preserving sections & tables' },
  { id: 'compare', label: 'Compare Files', desc: 'Diff agreements, contradictions & gaps across 2+ files' },
  { id: 'extract_tables', label: 'Extract Tables', desc: 'Parse & merge spreadsheet and embedded tables' },
  { id: 'generate_report', label: 'Executive Report', desc: 'Board-ready briefing synthesized from documents' },
  { id: 'key_findings', label: 'Key Findings', desc: 'Prioritized insights, risks & recommendations' },
];

interface DocumentStudioViewProps {
  launchRequest?: UniversalWorkspaceLaunch | null;
  onResultReady?: (summary: string, title?: string) => void;
}

export const DocumentStudioView: React.FC<DocumentStudioViewProps> = ({ launchRequest, onResultReady }) => {
  const [files, setFiles] = useState<File[]>([]);
  const [mode, setMode] = useState<DocumentTaskMode>('summarize');
  const [prompt, setPrompt] = useState('');
  const [targetLanguage, setTargetLanguage] = useState('Spanish');
  const [isDragging, setIsDragging] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DocumentAnalysisResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastLaunchIdRef = useRef<string | null>(null);

  useEffect(() => {
    const primary = files[0];
    if (!primary) {
      setPreviewUrl(null);
      setTextPreview(null);
      return;
    }
    const ext = primary.name.split('.').pop()?.toLowerCase() || '';
    if (ext === 'pdf' || primary.type === 'application/pdf') {
      const objUrl = URL.createObjectURL(primary);
      setPreviewUrl(objUrl);
      setTextPreview(null);
      return () => URL.revokeObjectURL(objUrl);
    }
    setPreviewUrl(null);
    if (['txt', 'md', 'csv', 'tsv', 'json'].includes(ext)) {
      primary
        .text()
        .then((txt) => setTextPreview(txt.slice(0, 6000)))
        .catch(() => setTextPreview(null));
    } else {
      setTextPreview(null);
    }
  }, [files]);

  useEffect(() => {
    if (!launchRequest || launchRequest.workspace !== 'documents') return;
    if (lastLaunchIdRef.current === launchRequest.id) return;
    lastLaunchIdRef.current = launchRequest.id;

    if (launchRequest.prompt) setPrompt(launchRequest.prompt);
    const attachedFiles = (launchRequest.attachments || [])
      .map((a) => a.file)
      .filter((f): f is File => Boolean(f));
    if (attachedFiles.length > 0) {
      setFiles(attachedFiles.slice(0, 5));
      if (launchRequest.autoExecute) {
        setIsRunning(true);
        setError(null);
        studioApi
          .analyzeDocuments({
            mode: 'summarize',
            prompt: launchRequest.prompt || '',
            targetLanguage,
            files: attachedFiles.slice(0, 5),
          })
          .then((res) => {
            setResult(res);
            onResultReady?.(res.outputMarkdown.slice(0, 320), attachedFiles[0]?.name);
            audioService.playSuccess();
          })
          .catch((err: any) => setError(err?.message || 'Document analysis failed.'))
          .finally(() => setIsRunning(false));
      }
    }
  }, [launchRequest?.id]);

  const appendFiles = (list: FileList | null) => {
    if (!list) return;
    const incoming = Array.from(list);
    setFiles((prev) => [...prev, ...incoming].slice(0, 5));
    audioService.playClick();
  };

  const removeFile = (idx: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) {
      setError('Upload at least one PDF, DOCX, XLSX, CSV, PPTX, or TXT document.');
      return;
    }

    setIsRunning(true);
    setError(null);
    audioService.playActivate();

    try {
      const res = await studioApi.analyzeDocuments({
        mode,
        prompt: prompt.trim(),
        targetLanguage,
        files,
      });
      setResult(res);
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Document intelligence analysis failed.');
      audioService.playAlert();
    } finally {
      setIsRunning(false);
    }
  };

  const handleDownloadReport = (format: 'md' | 'json') => {
    if (!result) return;
    const content =
      format === 'json'
        ? JSON.stringify(result, null, 2)
        : `# Document Intelligence Report (${result.mode})\n\n${result.outputMarkdown}`;
    const mime = format === 'json' ? 'application/json' : 'text/markdown';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sheikh_document_${result.mode}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl titanium-panel">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-300">
            <FileSpreadsheet size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-100">Document Intelligence Studio</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Parse, compare, translate, and extract structured tables & findings from PDF, DOCX, XLSX, CSV, PPTX, and TXT.
            </p>
          </div>
        </div>
        <span className="text-xs font-mono text-cyan-400 px-3 py-1 rounded bg-slate-900 border border-slate-800">
          Page & Section Citation Engine
        </span>
      </div>

      {/* Upload & Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleAnalyze} className="titanium-panel p-5 rounded-2xl space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              appendFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-all ${
              isDragging
                ? 'border-cyan-400 bg-cyan-950/20'
                : 'border-slate-700/80 hover:border-cyan-500/50 bg-[#07090F]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.xlsx,.csv,.tsv,.pptx,.txt,.md,.json"
              className="hidden"
              onChange={(e) => {
                appendFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <UploadCloud size={24} className="mx-auto text-cyan-400 mb-1.5" />
            <div className="text-xs font-semibold text-slate-200">Add Documents (Up to 5)</div>
            <div className="text-[10px] font-mono text-slate-400 mt-1">
              PDF · DOCX · XLSX · CSV · PPTX · TXT (Max 25 MB)
            </div>
          </div>

          {files.length > 0 && (
            <div className="space-y-1.5">
              {files.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-900/70 border border-slate-800 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText size={13} className="text-cyan-400 shrink-0" />
                    <span className="truncate text-slate-200">{f.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                      {(f.size / 1024).toFixed(1)} KB
                    </span>
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      className="text-slate-400 hover:text-rose-400"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div>
            <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-400 block mb-2">
              Operation Mode
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {DOCUMENT_MODES.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => {
                    audioService.playClick();
                    setMode(m.id);
                  }}
                  className={`text-left p-2 rounded-lg border transition-all ${
                    mode === m.id
                      ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-200'
                      : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="text-[11px] font-semibold">{m.label}</div>
                  <div className="text-[10px] text-slate-400 line-clamp-1">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {mode === 'translate' && (
            <div>
              <label className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5 mb-1">
                <Languages size={12} className="text-cyan-400" />
                <span>Target Translation Language</span>
              </label>
              <input
                type="text"
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                placeholder="e.g. Arabic, Spanish, French, Urdu, Japanese"
                className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-lg p-2 text-xs text-slate-100 outline-hidden"
              />
            </div>
          )}

          <div>
            <label className="text-[11px] font-mono text-slate-400 block mb-1">
              Question or Extraction Instructions
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                mode === 'qa'
                  ? 'Ask a specific question about the uploaded documents...'
                  : 'Optional instructions (e.g. focus on financial terms, SLA clauses, or KPI tables)...'
              }
              className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl p-2.5 text-xs text-slate-100 outline-hidden"
            />
          </div>

          <button
            type="submit"
            disabled={isRunning || files.length === 0}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center justify-center gap-2"
          >
            {isRunning ? (
              <>
                <RotateCcw size={14} className="animate-spin" />
                <span>PROCESSING DOCUMENTS...</span>
              </>
            ) : (
              <>
                <Sparkles size={14} />
                <span>EXECUTE DOCUMENT ANALYSIS</span>
              </>
            )}
          </button>

          {error && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle size={14} className="text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </form>

        {/* Results Pane */}
        <div className="lg:col-span-2 titanium-panel p-6 rounded-2xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-400">
                Document Intelligence Report
              </span>
              {result && (
                <div className="text-[11px] font-mono text-slate-400 mt-0.5 tabular-nums">
                  {result.documents.length} Document(s) · {result.modelUsed} · {result.latencyMs} ms
                </div>
              )}
            </div>
            {result && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadReport('md')}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-300 flex items-center gap-1.5"
                >
                  <Download size={13} />
                  <span>Markdown</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadReport('json')}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-300 flex items-center gap-1.5"
                >
                  <Download size={13} />
                  <span>JSON</span>
                </button>
              </div>
            )}
          </div>

          {result ? (
            <div className="space-y-5">
              {/* Document metadata strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {result.documents.map((doc, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs flex items-center justify-between"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-200 truncate">{doc.fileName}</div>
                      <div className="text-[10px] font-mono text-slate-400 tabular-nums mt-0.5">
                        {doc.extension.toUpperCase()} · {doc.pageCount} page(s)/section(s) · {(doc.sizeBytes / 1024).toFixed(1)} KB
                      </div>
                    </div>
                    {doc.injectionWarnings.length > 0 && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-amber-300">
                        Sanitized
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {result.warnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <ShieldAlert size={14} className="text-amber-400" />
                    <span>Security & Parsing Warnings</span>
                  </div>
                  {result.warnings.map((w, i) => (
                    <div key={i} className="text-[11px] font-mono">• {w}</div>
                  ))}
                </div>
              )}

              {/* Visual Document / PDF Preview */}
              {(previewUrl || textPreview) && files[0] && (
                <div className="rounded-xl border border-cyan-500/25 bg-[#07090F] overflow-hidden">
                  <div className="px-4 py-2 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between text-[11px] font-mono">
                    <span className="text-cyan-300 flex items-center gap-1.5">
                      <FileText size={13} />
                      <span>Visual Document Preview — {files[0].name}</span>
                    </span>
                    <span className="text-slate-400">{(files[0].size / 1024).toFixed(1)} KB</span>
                  </div>
                  {previewUrl ? (
                    <iframe
                      title={`PDF Preview: ${files[0].name}`}
                      src={previewUrl}
                      className="w-full h-[360px] bg-white border-0"
                    />
                  ) : (
                    <pre className="p-4 text-[11px] font-mono text-slate-300 max-h-60 overflow-y-auto whitespace-pre-wrap">
                      {textPreview}
                    </pre>
                  )}
                </div>
              )}

              {/* Primary Markdown Output */}
              <div className="prose prose-invert prose-sm max-w-none bg-[#07090F] p-5 rounded-xl border border-slate-800 text-xs leading-relaxed">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.outputMarkdown}</ReactMarkdown>
              </div>

              {/* Extracted Tables */}
              {result.extractedTables && result.extractedTables.length > 0 && (
                <div className="space-y-3">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                    <Table2 size={14} />
                    <span>Extracted Tables ({result.extractedTables.length})</span>
                  </div>
                  {result.extractedTables.map((tbl, tIdx) => (
                    <div key={tIdx} className="rounded-xl border border-slate-800 bg-[#07090F] overflow-hidden">
                      <div className="px-4 py-2 bg-slate-900/80 border-b border-slate-800 text-xs font-semibold text-slate-200">
                        {tbl.title}
                      </div>
                      <div className="overflow-x-auto max-h-64">
                        <table className="w-full text-left text-[11px] font-mono">
                          <thead className="bg-slate-900/50 text-cyan-300 border-b border-slate-800">
                            <tr>
                              {tbl.headers.map((h, hIdx) => (
                                <th key={hIdx} className="px-3 py-2 whitespace-nowrap">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70 text-slate-300">
                            {tbl.rows.slice(0, 40).map((row, rIdx) => (
                              <tr key={rIdx} className="hover:bg-slate-900/40">
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-3 py-1.5 whitespace-nowrap">{cell}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Structured JSON */}
              {result.structuredData && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-400">
                    Structured JSON Payload
                  </div>
                  <pre className="bg-[#07090F] p-4 rounded-xl border border-slate-800 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-72">
                    {JSON.stringify(result.structuredData, null, 2)}
                  </pre>
                </div>
              )}

              {/* Citations */}
              {result.citations && result.citations.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                    <Bookmark size={13} />
                    <span>Document Citations</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {result.citations.map((c, idx) => (
                      <div
                        key={idx}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300"
                      >
                        <span className="text-cyan-300">{c.documentName}</span> · {c.pageOrSection}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="h-96 flex flex-col items-center justify-center text-center text-slate-400">
              <FileSpreadsheet size={36} className="text-slate-600 mb-3" />
              <p className="text-xs font-medium text-slate-300">Upload Documents to Begin Intelligence Extraction</p>
              <p className="text-[11px] text-slate-400 max-w-md mt-1">
                Preserves page numbers, slide indices, and spreadsheet structures with zero ungrounded fabrication.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

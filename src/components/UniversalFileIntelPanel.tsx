import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { expansionApi, UniversalIndexedFileDto } from '../services/expansionApi';

interface UniversalFileIntelPanelProps {
  onNotify: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

export const UniversalFileIntelPanel: React.FC<UniversalFileIntelPanelProps> = ({ onNotify }) => {
  const [indexedFiles, setIndexedFiles] = useState<UniversalIndexedFileDto[]>([]);
  const [question, setQuestion] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [answer, setAnswer] = useState('');
  const [citations, setCitations] = useState<
    Array<{ fileId: string; fileName: string; sectionTitle: string; pageNumber: number | null; snippet: string }>
  >([]);
  const [busy, setBusy] = useState<string | null>(null);

  const loadFiles = async () => {
    try {
      const res = await expansionApi.listUniversalFiles();
      setIndexedFiles(res.files);
    } catch {
      // non-fatal
    }
  };

  useEffect(() => {
    loadFiles();
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setBusy(`Parsing & indexing ${files.length} file(s)...`);
    try {
      const res = await expansionApi.uploadUniversalFiles(files);
      setIndexedFiles(res.files);
      onNotify(
        'Universal File Index Updated',
        `Analyzed ${res.uploaded.length} file(s) with Gemini document & visual intelligence.`,
        'success'
      );
    } catch (err: any) {
      onNotify('File Ingestion Error', err?.message || 'Unable to parse uploaded files.', 'alert');
    } finally {
      setBusy(null);
      e.target.value = '';
    }
  };

  const handleQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setBusy('Synthesizing cross-file answer...');
    try {
      const res = await expansionApi.queryUniversalFiles(
        question.trim(),
        selectedIds.length > 0 ? selectedIds : undefined
      );
      setAnswer(res.answer);
      setCitations(res.citations);
    } catch (err: any) {
      onNotify('File Query Failed', err?.message || 'Unable to answer file question.', 'alert');
    } finally {
      setBusy(null);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--sheikh-border)] pb-3">
        <div>
          <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
            Universal File Intelligence Hub
          </div>
          <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
            Upload PDF, DOCX, XLSX/CSV, PPTX, source code, or images for full extraction and cross-file Gemini Q&amp;A.
          </p>
        </div>
        <label className="px-3.5 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0">
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
          <span>Upload Files (Max 5)</span>
          <input
            type="file"
            multiple
            accept=".pdf,.docx,.xlsx,.xls,.csv,.tsv,.pptx,.txt,.md,.json,.ts,.tsx,.js,.jsx,.py,.sql,.html,.css,.png,.jpg,.jpeg,.webp,.gif"
            onChange={handleUpload}
            className="hidden"
          />
        </label>
      </div>

      {/* Cross-File Question Bar */}
      <form onSubmit={handleQuery} className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-2.5 text-[var(--sheikh-text-muted)]" />
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              selectedIds.length > 0
                ? `Ask across ${selectedIds.length} selected file(s)...`
                : 'Ask a question across all analyzed documents, spreadsheets, slides, and images...'
            }
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] text-xs"
          />
        </div>
        <button
          type="submit"
          disabled={Boolean(busy) || !question.trim()}
          className="px-4 py-2 rounded-xl bg-[var(--sheikh-accent)]/20 border border-[var(--sheikh-accent)]/50 text-[var(--sheikh-accent)] font-semibold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
        >
          <Sparkles size={13} />
          <span>Analyze &amp; Answer</span>
        </button>
      </form>

      {answer && (
        <div className="p-4 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-accent)]/30 space-y-3">
          <div className="prose prose-invert prose-xs max-w-none text-[var(--sheikh-text)] leading-relaxed">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer}</ReactMarkdown>
          </div>
          {citations.length > 0 && (
            <div className="pt-2 border-t border-[var(--sheikh-border)] space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--sheikh-text-muted)]">
                Verified Citations ({citations.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {citations.slice(0, 4).map((c, idx) => (
                  <div key={`${c.fileId}-${idx}`} className="p-2 rounded-lg bg-slate-950/60 border border-[var(--sheikh-border)] text-[11px]">
                    <div className="font-mono text-[var(--sheikh-accent)] truncate">
                      {c.fileName} · {c.sectionTitle}
                      {c.pageNumber ? ` (p.${c.pageNumber})` : ''}
                    </div>
                    <div className="text-[var(--sheikh-text-muted)] line-clamp-2 mt-0.5">{c.snippet}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Indexed Files Grid */}
      {indexedFiles.length > 0 && (
        <div className="divide-y divide-[var(--sheikh-border)] border border-[var(--sheikh-border)] rounded-xl overflow-hidden">
          {indexedFiles.map((file) => {
            const isSelected = selectedIds.includes(file.id);
            return (
              <div key={file.id} className="p-3.5 bg-[var(--sheikh-bg)]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(file.id)}
                      className="accent-cyan-400"
                      title="Restrict search to selected files"
                    />
                    {file.kind === 'image' ? (
                      <ImageIcon size={14} className="text-violet-300 shrink-0" />
                    ) : file.kind === 'spreadsheet' ? (
                      <FileSpreadsheet size={14} className="text-emerald-300 shrink-0" />
                    ) : (
                      <FileText size={14} className="text-cyan-300 shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-[var(--sheikh-text-strong)] truncate">
                      {file.fileName}
                    </span>
                    <span className="text-[10px] font-mono text-[var(--sheikh-text-muted)] tabular-nums shrink-0">
                      {file.kind.toUpperCase()} · {file.pageCount}p · {(file.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--sheikh-text-muted)] line-clamp-2">{file.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await expansionApi.deleteUniversalFile(file.id);
                    setIndexedFiles((prev) => prev.filter((x) => x.id !== file.id));
                    setSelectedIds((prev) => prev.filter((x) => x !== file.id));
                  }}
                  className="p-1.5 rounded-lg border border-[var(--sheikh-border)] text-slate-400 hover:text-rose-400 self-start sm:self-center shrink-0"
                  title="Remove from File Intelligence Index"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

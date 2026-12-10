import React, { useState, useMemo, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import hljs from 'highlight.js';
import {
  Code2,
  Play,
  Copy,
  Check,
  Download,
  RotateCcw,
  AlertTriangle,
  GitCompare,
  Terminal,
  ShieldCheck,
} from 'lucide-react';
import { CodingAssistantResult, CodingTaskMode, UniversalWorkspaceLaunch } from '../types/database';
import { studioApi } from '../services/studioApi';
import { audioService } from '../services/audio';

const LANGUAGES = [
  'typescript',
  'kotlin',
  'python',
  'javascript',
  'react',
  'sql',
  'html',
  'css',
  'java',
  'go',
  'rust',
  'bash',
];

const CODING_MODES: Array<{ id: CodingTaskMode; label: string }> = [
  { id: 'generate', label: 'Generate Code' },
  { id: 'explain', label: 'Explain Code' },
  { id: 'debug', label: 'Debug Bug' },
  { id: 'error_analysis', label: 'Error Analysis' },
  { id: 'refactor', label: 'Refactor Cleanly' },
  { id: 'optimize', label: 'Optimize Performance' },
  { id: 'documentation', label: 'Documentation' },
  { id: 'api_examples', label: 'API Examples' },
  { id: 'sql_generate', label: 'SQL Generation' },
  { id: 'compare', label: 'Compare Code' },
];

function highlightSafe(code: string, lang: string): string {
  if (!code) return '';
  const mappedLang = lang === 'react' ? 'tsx' : lang;
  try {
    if (hljs.getLanguage(mappedLang)) {
      return hljs.highlight(code, { language: mappedLang }).value;
    }
    return hljs.highlightAuto(code).value;
  } catch {
    return code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}

interface CodingStudioViewProps {
  launchRequest?: UniversalWorkspaceLaunch | null;
  onResultReady?: (summary: string, title?: string) => void;
}

export const CodingStudioView: React.FC<CodingStudioViewProps> = ({ launchRequest, onResultReady }) => {
  const [language, setLanguage] = useState('typescript');
  const [mode, setMode] = useState<CodingTaskMode>('generate');
  const [prompt, setPrompt] = useState('');
  const [inputCode, setInputCode] = useState('');
  const [secondaryCode, setSecondaryCode] = useState('');
  const [errorTrace, setErrorTrace] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CodingAssistantResult | null>(null);
  const [editableOutputCode, setEditableOutputCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [showSandboxPreview, setShowSandboxPreview] = useState(false);
  const lastLaunchIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!launchRequest || launchRequest.workspace !== 'coding') return;
    if (lastLaunchIdRef.current === launchRequest.id) return;
    lastLaunchIdRef.current = launchRequest.id;

    const requestedLang = String(launchRequest.extractedParams?.language || 'typescript').toLowerCase();
    const resolvedLang = LANGUAGES.includes(requestedLang) ? requestedLang : 'typescript';
    setLanguage(resolvedLang);
    setMode('generate');
    setPrompt(launchRequest.prompt);

    if (launchRequest.autoExecute && launchRequest.prompt.trim()) {
      setIsRunning(true);
      setError(null);
      studioApi
        .runCodingAssist({
          mode: 'generate',
          language: resolvedLang,
          prompt: launchRequest.prompt.trim(),
          inputCode: '',
        })
        .then((res) => {
          setResult(res);
          setEditableOutputCode(res.primaryCode || '');
          onResultReady?.(res.explanationMarkdown.slice(0, 300), res.suggestedFileName);
          audioService.playSuccess();
        })
        .catch((err: any) => setError(err?.message || 'Coding assistant request failed.'))
        .finally(() => setIsRunning(false));
    }
  }, [launchRequest?.id]);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() && !inputCode.trim()) {
      setError('Enter a coding prompt or paste source code.');
      return;
    }

    setIsRunning(true);
    setError(null);
    audioService.playActivate();

    try {
      const res = await studioApi.runCodingAssist({
        mode,
        language,
        prompt: prompt.trim(),
        inputCode,
        secondaryCode: mode === 'compare' ? secondaryCode : undefined,
        errorTrace: mode === 'debug' || mode === 'error_analysis' ? errorTrace : undefined,
      });
      setResult(res);
      setEditableOutputCode(res.primaryCode || '');
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Coding assistant request failed.');
      audioService.playAlert();
    } finally {
      setIsRunning(false);
    }
  };

  const highlightedPrimaryHtml = useMemo(
    () => highlightSafe(editableOutputCode, result?.language || language),
    [editableOutputCode, result?.language, language]
  );

  const highlightedComparisonHtml = useMemo(
    () => highlightSafe(result?.comparisonCode || '', result?.language || language),
    [result?.comparisonCode, result?.language, language]
  );

  const canPreviewInSandbox =
    ['html', 'css', 'javascript'].includes((result?.language || language).toLowerCase()) &&
    editableOutputCode.trim().length > 0;

  const sandboxSrcDoc = useMemo(() => {
    const lang = (result?.language || language).toLowerCase();
    const code = editableOutputCode;
    if (lang === 'html') return code;
    if (lang === 'css') {
      return `<!DOCTYPE html><html><head><style>${code}</style></head><body style="background:#0b101b;color:#e2e8f0;font-family:sans-serif;padding:16px;"><div class="preview-box">CSS Preview Container</div><button>Sample Button</button></body></html>`;
    }
    return `<!DOCTYPE html><html><body style="background:#0b101b;color:#e2e8f0;font-family:monospace;padding:16px;"><pre id="out"></pre><script>const _log=[];console.log=(...a)=>{_log.push(a.map(x=>typeof x==='object'?JSON.stringify(x,null,2):String(x)).join(' '));document.getElementById('out').textContent=_log.join('\\n');};try{${code}}catch(e){document.getElementById('out').textContent='Error: '+e.message;}</script></body></html>`;
  }, [editableOutputCode, result?.language, language]);

  const handleCopy = async () => {
    if (!editableOutputCode) return;
    await navigator.clipboard.writeText(editableOutputCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadCode = () => {
    if (!editableOutputCode) return;
    const blob = new Blob([editableOutputCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result?.suggestedFileName || `snippet.${language}`;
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
            <Code2 size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-100">Coding Assistant Studio</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Generate, debug, refactor, optimize, document, and compare code across 11 languages & frameworks.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-mono text-emerald-300 px-3 py-1.5 rounded bg-emerald-950/30 border border-emerald-500/30">
          <ShieldCheck size={14} />
          <span>Isolated Client-Only HTML/JS Sandbox</span>
        </div>
      </div>

      {/* Controls & Editor */}
      <form onSubmit={handleRun} className="titanium-panel p-6 rounded-2xl space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-[11px] font-mono uppercase text-cyan-400 block mb-1.5">Language / Stack</label>
            <div className="flex flex-wrap gap-1.5">
              {LANGUAGES.map((lang) => (
                <button
                  type="button"
                  key={lang}
                  onClick={() => {
                    audioService.playClick();
                    setLanguage(lang);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-all ${
                    language === lang
                      ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300 font-semibold'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lang.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[11px] font-mono uppercase text-cyan-400 block mb-1.5">Engineering Task Mode</label>
            <div className="flex flex-wrap gap-1.5">
              {CODING_MODES.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => {
                    audioService.playClick();
                    setMode(m.id);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-all ${
                    mode === m.id
                      ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300 font-semibold'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="text-[11px] font-mono text-slate-400 block mb-1">
            Engineering Objective / Prompt
          </label>
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. 'Build a thread-safe rate limiter in TypeScript with sliding window and unit test usage'..."
            className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl px-4 py-2.5 text-xs text-slate-100 outline-hidden"
          />
        </div>

        <div className={`grid grid-cols-1 ${mode === 'compare' ? 'lg:grid-cols-2' : ''} gap-4`}>
          <div>
            <label className="text-[11px] font-mono text-slate-400 block mb-1">
              Source Code Input {mode === 'generate' || mode === 'sql_generate' ? '(Optional Schema / Context)' : ''}
            </label>
            <textarea
              rows={7}
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value)}
              spellCheck={false}
              placeholder="Paste existing code, SQL schema, or starter implementation..."
              className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl p-3 text-xs font-mono text-slate-100 outline-hidden"
            />
          </div>

          {mode === 'compare' && (
            <div>
              <label className="text-[11px] font-mono text-slate-400 block mb-1">
                Secondary Implementation (Code B to Compare)
              </label>
              <textarea
                rows={7}
                value={secondaryCode}
                onChange={(e) => setSecondaryCode(e.target.value)}
                spellCheck={false}
                placeholder="Paste the second implementation here to run a side-by-side comparison..."
                className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl p-3 text-xs font-mono text-slate-100 outline-hidden"
              />
            </div>
          )}
        </div>

        {(mode === 'debug' || mode === 'error_analysis') && (
          <div>
            <label className="text-[11px] font-mono text-rose-300 flex items-center gap-1.5 mb-1">
              <Terminal size={12} />
              <span>Runtime Error Message / Stack Trace</span>
            </label>
            <textarea
              rows={3}
              value={errorTrace}
              onChange={(e) => setErrorTrace(e.target.value)}
              spellCheck={false}
              placeholder="Paste full exception message or stack trace..."
              className="w-full bg-[#07090F] border border-slate-800 focus:border-rose-400 rounded-xl p-3 text-xs font-mono text-rose-200 outline-hidden"
            />
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <span className="text-[11px] font-mono text-slate-400">
            Note: Server never executes submitted user code.
          </span>
          <button
            type="submit"
            disabled={isRunning}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center gap-2"
          >
            {isRunning ? (
              <>
                <RotateCcw size={14} className="animate-spin" />
                <span>SYNTHESIZING CODE...</span>
              </>
            ) : (
              <>
                <Code2 size={14} />
                <span>EXECUTE CODING ASSISTANT</span>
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

      {/* Output & Side-by-Side / Editable Syntax View */}
      {result && (
        <div className="space-y-6">
          <div className="titanium-panel p-6 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-400">
                  Generated Output · {result.suggestedFileName}
                </span>
                <div className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                  Model: {result.modelUsed} · Latency: {result.latencyMs} ms
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canPreviewInSandbox && (
                  <button
                    type="button"
                    onClick={() => setShowSandboxPreview((v) => !v)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 text-xs font-mono flex items-center gap-1.5"
                  >
                    <Play size={13} />
                    <span>{showSandboxPreview ? 'Hide Sandbox Preview' : 'Preview HTML/JS Sandbox'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-300 flex items-center gap-1.5"
                >
                  {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                  <span>{copied ? 'Copied' : 'Copy Code'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCode}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-300 flex items-center gap-1.5"
                >
                  <Download size={13} />
                  <span>Download</span>
                </button>
              </div>
            </div>

            {result.warnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/30 text-xs text-amber-200 space-y-1">
                {result.warnings.map((w, i) => (
                  <div key={i} className="font-mono text-[11px]">• {w}</div>
                ))}
              </div>
            )}

            {/* Syntax-Highlighted Primary + Side-by-Side Comparison */}
            <div className={`grid grid-cols-1 ${result.comparisonCode ? 'lg:grid-cols-2' : ''} gap-4`}>
              <div className="space-y-2">
                <div className="text-[11px] font-mono text-cyan-400 uppercase tracking-wider">
                  Syntax-Highlighted Code ({result.language})
                </div>
                <pre className="p-4 rounded-xl bg-[#07090F] border border-slate-800 text-xs font-mono overflow-x-auto max-h-[420px]">
                  <code
                    className="hljs"
                    dangerouslySetInnerHTML={{ __html: highlightedPrimaryHtml }}
                  />
                </pre>
              </div>

              {result.comparisonCode && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                    <GitCompare size={13} />
                    <span>Reference / Original Code Comparison</span>
                  </div>
                  <pre className="p-4 rounded-xl bg-[#07090F] border border-slate-800 text-xs font-mono overflow-x-auto max-h-[420px]">
                    <code
                      className="hljs"
                      dangerouslySetInnerHTML={{ __html: highlightedComparisonHtml }}
                    />
                  </pre>
                </div>
              )}
            </div>

            {/* Editable Workspace Buffer */}
            <div className="space-y-2">
              <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
                Editable Code Buffer (Updates Syntax Highlight & Sandbox Preview Live)
              </div>
              <textarea
                rows={6}
                value={editableOutputCode}
                onChange={(e) => setEditableOutputCode(e.target.value)}
                spellCheck={false}
                className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl p-3 text-xs font-mono text-slate-200 outline-hidden"
              />
            </div>

            {showSandboxPreview && canPreviewInSandbox && (
              <div className="space-y-2">
                <div className="text-[11px] font-mono text-emerald-400 uppercase tracking-wider">
                  Isolated Browser Sandbox Preview (allow-scripts, no same-origin privileges)
                </div>
                <iframe
                  title="Code Sandbox Preview"
                  sandbox="allow-scripts"
                  srcDoc={sandboxSrcDoc}
                  className="w-full h-72 rounded-xl border border-slate-800 bg-[#0b101b]"
                />
              </div>
            )}

            {/* Engineering Explanation */}
            <div className="space-y-2">
              <div className="text-[11px] font-mono text-cyan-400 uppercase tracking-wider">
                Architectural Explanation & Review
              </div>
              <div className="prose prose-invert prose-sm max-w-none bg-[#07090F] p-5 rounded-xl border border-slate-800 text-xs leading-relaxed">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.explanationMarkdown}</ReactMarkdown>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

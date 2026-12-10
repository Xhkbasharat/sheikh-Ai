import React, { useEffect, useState } from 'react';
import {
  Languages,
  ArrowLeftRight,
  Copy,
  Check,
  Volume2,
  Trash2,
  RotateCcw,
  FileText,
  Mic,
} from 'lucide-react';
import type { TranslationRecord } from '../types/database';
import { osModulesApi } from '../services/osModulesApi';
import { audioService } from '../services/audio';

interface TranslatorViewProps {
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

const LANGUAGES = [
  'English',
  'Urdu',
  'Hindi',
  'Arabic',
  'Kashmiri',
  'Spanish',
  'French',
  'German',
  'Mandarin Chinese',
  'Japanese',
  'Turkish',
  'Portuguese',
];

export const TranslatorView: React.FC<TranslatorViewProps> = ({ onNotify }) => {
  const [sourceLanguage, setSourceLanguage] = useState('auto');
  const [targetLanguage, setTargetLanguage] = useState('Urdu');
  const [mode, setMode] = useState<'text' | 'document' | 'voice'>('text');
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [detectedLanguage, setDetectedLanguage] = useState<string | null>(null);
  const [history, setHistory] = useState<TranslationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    osModulesApi
      .listTranslations()
      .then((res) => setHistory(res.history || []))
      .catch(() => {});
  }, []);

  const handleTranslate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!sourceText.trim()) return;
    setLoading(true);
    setError(null);
    audioService.playActivate();
    try {
      const res = await osModulesApi.translateText({
        text: sourceText.trim(),
        sourceLanguage,
        targetLanguage,
        mode,
      });
      setTranslatedText(res.record.translatedText);
      setDetectedLanguage(res.record.detectedLanguage || null);
      setHistory((prev) => [res.record, ...prev]);
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Neural translation failed.');
      audioService.playAlert();
    } finally {
      setLoading(false);
    }
  };

  const handleSwapLanguages = () => {
    if (sourceLanguage === 'auto') {
      setSourceLanguage(targetLanguage);
      setTargetLanguage(detectedLanguage || 'English');
    } else {
      const prevSrc = sourceLanguage;
      setSourceLanguage(targetLanguage);
      setTargetLanguage(prevSrc);
    }
    if (translatedText) {
      setSourceText(translatedText);
      setTranslatedText(sourceText);
    }
    audioService.playClick();
  };

  const handleVoiceDictate = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Browser SpeechRecognition is unavailable in this browser.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    setListening(true);
    setMode('voice');
    rec.onresult = (ev: any) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || '';
      if (spoken) setSourceText(spoken);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const handleDelete = async (id: number) => {
    await osModulesApi.deleteTranslation(id).catch(() => {});
    setHistory((prev) => prev.filter((h) => h.id !== id));
  };

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      <div className="titanium-panel p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)] shrink-0">
            <Languages size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-[var(--sheikh-text-strong)]">Universal Real-Time Translator</h2>
            <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
              Auto-detecting neural translation across text, uploaded documents, and live voice dictation with Gemini TTS playback.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {(['text', 'document', 'voice'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono border capitalize whitespace-nowrap ${
                mode === m
                  ? 'bg-[var(--sheikh-accent)]/15 border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] font-semibold'
                  : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)]'
              }`}
            >
              {m} Mode
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">{error}</div>
      )}

      {/* Side-by-side Translation Stage */}
      <form onSubmit={handleTranslate} className="titanium-panel p-6 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <select
              value={sourceLanguage}
              onChange={(e) => setSourceLanguage(e.target.value)}
              className="flex-1 bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2.5 text-xs text-[var(--sheikh-text-strong)]"
            >
              <option value="auto">Auto-Detect Language</option>
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleSwapLanguages}
              className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-[var(--sheikh-accent)]"
              title="Swap languages"
            >
              <ArrowLeftRight size={14} />
            </button>
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="flex-1 bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2.5 text-xs text-[var(--sheikh-text-strong)]"
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label className="px-3 py-2 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-xs font-mono text-[var(--sheikh-text)] flex items-center gap-1.5 cursor-pointer">
              <FileText size={13} />
              <span>Load .TXT/.MD</span>
              <input
                type="file"
                accept=".txt,.md,.csv,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setMode('document');
                    f.text().then(setSourceText);
                  }
                }}
              />
            </label>
            <button
              type="button"
              onClick={handleVoiceDictate}
              className={`px-3 py-2 rounded-lg border text-xs font-mono flex items-center gap-1.5 ${
                listening
                  ? 'bg-rose-950/50 border-rose-500 text-rose-300'
                  : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text)]'
              }`}
            >
              <Mic size={13} />
              <span>{listening ? 'Listening...' : 'Dictate'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--sheikh-text-muted)]">
              <span>Source Text {detectedLanguage ? `(Detected: ${detectedLanguage})` : ''}</span>
              <span className="tabular-nums">{sourceText.length} chars</span>
            </div>
            <textarea
              rows={8}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="Enter or paste text, upload a document, or dictate via voice..."
              className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] focus:border-[var(--sheikh-accent)] rounded-xl p-3.5 text-sm text-[var(--sheikh-text-strong)] outline-hidden"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--sheikh-text-muted)]">
              <span>Translated Output ({targetLanguage})</span>
              <div className="flex items-center gap-2">
                {translatedText && (
                  <>
                    <button
                      type="button"
                      onClick={() => audioService.speakWithGeminiTTS({ text: translatedText })}
                      className="text-[var(--sheikh-accent)] hover:underline flex items-center gap-1"
                    >
                      <Volume2 size={12} />
                      <span>Listen</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(translatedText);
                        setCopied(true);
                        onNotify?.('Copied', 'Translated text copied.', 'info');
                        setTimeout(() => setCopied(false), 1500);
                      }}
                      className="text-[var(--sheikh-text)] hover:text-[var(--sheikh-accent)] flex items-center gap-1"
                    >
                      {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
            <textarea
              rows={8}
              readOnly
              value={translatedText}
              placeholder="Translation output will appear here..."
              className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-xl p-3.5 text-sm text-[var(--sheikh-text-strong)] outline-hidden"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || !sourceText.trim()}
          className="w-full py-3 rounded-xl bg-[var(--sheikh-accent)] hover:opacity-90 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center justify-center gap-2"
        >
          {loading ? <RotateCcw size={14} className="animate-spin" /> : <Languages size={14} />}
          <span>{loading ? 'TRANSLATING...' : `TRANSLATE TO ${targetLanguage.toUpperCase()}`}</span>
        </button>
      </form>

      {/* Translation History */}
      <div className="titanium-panel p-5 rounded-2xl space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-[var(--sheikh-border)]">
          <span className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">Persistent Translation History</span>
          <span className="text-xs font-mono text-[var(--sheikh-text-muted)] tabular-nums">{history.length} saved</span>
        </div>
        {history.length === 0 ? (
          <div className="py-6 text-center text-xs text-[var(--sheikh-text-muted)]">No translation history yet.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-72 overflow-y-auto pr-1">
            {history.map((item) => (
              <div
                key={item.id}
                onClick={() => {
                  setSourceText(item.sourceText);
                  setTranslatedText(item.translatedText);
                  setTargetLanguage(item.targetLanguage);
                  setDetectedLanguage(item.detectedLanguage || null);
                }}
                className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/40 cursor-pointer flex items-start justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-mono text-[var(--sheikh-accent)] uppercase">
                    {item.detectedLanguage || item.sourceLanguage} → {item.targetLanguage} ({item.mode})
                  </div>
                  <div className="font-medium text-[var(--sheikh-text-strong)] truncate mt-0.5">{item.sourceText}</div>
                  <div className="text-[11px] text-[var(--sheikh-text-muted)] truncate mt-0.5">{item.translatedText}</div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(item.id);
                  }}
                  className="text-[var(--sheikh-text-muted)] hover:text-rose-400 shrink-0"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

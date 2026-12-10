import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Brain,
  Loader2,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { expansionApi, PerfectRecallItemDto } from '../services/expansionApi';

interface PerfectRecallPanelProps {
  onNavigateWorkspace?: (workspace: string, prompt?: string) => void;
}

export const PerfectRecallPanel: React.FC<PerfectRecallPanelProps> = ({ onNavigateWorkspace }) => {
  const [entries, setEntries] = useState<PerfectRecallItemDto[]>([]);
  const [predictions, setPredictions] = useState<
    Array<{
      id: string;
      title: string;
      rationale: string;
      recommendedWorkspace: string;
      suggestedPrompt: string;
      confidence: number;
    }>
  >([]);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [matches, setMatches] = useState<
    Array<{ id: string; sourceKind: string; title: string; snippet: string; timestamp: string }>
  >([]);
  const [newContent, setNewContent] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newKind, setNewKind] = useState<PerfectRecallItemDto['kind']>('decision');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [eRes, pRes] = await Promise.all([
        expansionApi.listRecallEntries(),
        expansionApi.getPredictiveRecall(),
      ]);
      setEntries(eRes.entries);
      setPredictions(pRes.predictions);
    } catch {
      // non-fatal
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleRecallQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setBusy('query');
    setNotice(null);
    try {
      const res = await expansionApi.queryPerfectRecall(question.trim());
      setAnswer(res.answer);
      setMatches(res.matches);
    } catch (err: any) {
      setNotice(err?.message || 'Recall query failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setBusy('store');
    setNotice(null);
    try {
      const res = await expansionApi.storeRecallEntry({
        kind: newKind,
        title: newTitle.trim() || undefined,
        content: newContent.trim(),
      });
      setEntries((prev) => [res.entry, ...prev]);
      setNewTitle('');
      setNewContent('');
      if (res.supersededEntry) {
        setNotice(`Saved updated entry; supersedes prior note "${res.supersededEntry.title}".`);
      }
      const pRes = await expansionApi.getPredictiveRecall().catch(() => null);
      if (pRes) setPredictions(pRes.predictions);
    } catch (err: any) {
      setNotice(err?.message || 'Unable to store memory (check Owner Memory Write permission).');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="titanium-panel rounded-2xl p-5 border border-cyan-500/25 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <Brain size={17} className="text-cyan-300" />
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Perfect Recall &amp; Cross-System Memory Search
              </h3>
              <p className="text-[11px] text-slate-400">
                Searches Recall entries, uploaded documents, command audit history, Digital Twin, and Cloud Vault in one query.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-cyan-300 shrink-0">
            {entries.length} local recall items
          </span>
        </div>

        {notice && (
          <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200">
            {notice}
          </div>
        )}

        <form onSubmit={handleRecallQuery} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-500" />
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder='Ask anything (e.g., "What did we decide about voice speed?" or "Find Q4 cloud spend")'
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#070B13] border border-slate-800 focus:border-cyan-400 text-xs text-slate-100 outline-hidden"
            />
          </div>
          <button
            type="submit"
            disabled={Boolean(busy) || !question.trim()}
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            {busy === 'query' ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
            <span>Recall Everything</span>
          </button>
        </form>

        {answer && (
          <div className="p-4 rounded-xl bg-[#070B13] border border-cyan-500/30 space-y-2.5">
            <div className="prose prose-invert prose-xs max-w-none text-slate-200 leading-relaxed">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer}</ReactMarkdown>
            </div>
            {matches.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-slate-800">
                {matches.slice(0, 4).map((m) => (
                  <div key={m.id} className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px]">
                    <div className="font-mono text-cyan-300 truncate">
                      [{m.sourceKind.replace(/_/g, ' ').toUpperCase()}] {m.title}
                    </div>
                    <div className="text-slate-400 line-clamp-2 mt-0.5">{m.snippet}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Quick Store + Stored Items */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
          <form onSubmit={handleStore} className="lg:col-span-5 p-4 rounded-xl bg-[#070B13] border border-slate-800 space-y-2.5">
            <div className="text-xs font-semibold text-slate-200">Save Fact, Decision, Preference, or Learning</div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as PerfectRecallItemDto['kind'])}
                className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-slate-200"
              >
                <option value="decision">Decision</option>
                <option value="preference">Preference</option>
                <option value="fact">Fact</option>
                <option value="project">Project</option>
                <option value="learning">Learning</option>
                <option value="person">Person / Contact</option>
              </select>
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Short title (optional)"
                className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-slate-100"
              />
            </div>
            <textarea
              rows={2}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Write what SHEIKH AI should remember across all modules..."
              className="w-full rounded-lg bg-slate-900 border border-slate-700 p-2.5 text-xs text-slate-100"
            />
            <button
              type="submit"
              disabled={Boolean(busy) || newContent.trim().length < 3}
              className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Plus size={13} />
              <span>Store to Perfect Recall</span>
            </button>
          </form>

          <div className="lg:col-span-7 space-y-2 max-h-60 overflow-y-auto pr-1">
            {entries.length === 0 ? (
              <div className="p-6 rounded-xl bg-[#070B13] border border-slate-800 text-center text-xs text-slate-400">
                No local recall notes saved yet. Add a decision, preference, or learning note on the left, or use voice (&ldquo;Remember that...&rdquo;).
              </div>
            ) : (
              entries.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-xl bg-[#070B13] border border-slate-800 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono uppercase text-cyan-300">{entry.kind}</span>
                      <span className="text-xs font-semibold text-slate-100 truncate">{entry.title}</span>
                      {entry.pinned && <span className="text-[10px] font-mono text-amber-300">PINNED</span>}
                    </div>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">{entry.content}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await expansionApi.togglePinRecall(entry.id);
                          setEntries((prev) => prev.map((x) => (x.id === entry.id ? res.entry : x)));
                        } catch (err: any) {
                          setNotice(err?.message || 'Permission blocked');
                        }
                      }}
                      className={`p-1.5 rounded-lg border border-slate-800 ${
                        entry.pinned ? 'text-amber-300' : 'text-slate-500 hover:text-slate-200'
                      }`}
                      title="Pin priority memory"
                    >
                      <Pin size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await expansionApi.deleteRecallEntry(entry.id);
                          setEntries((prev) => prev.filter((x) => x.id !== entry.id));
                        } catch (err: any) {
                          setNotice(err?.message || 'Permission blocked');
                        }
                      }}
                      className="p-1.5 rounded-lg border border-slate-800 text-slate-500 hover:text-rose-400"
                      title="Forget memory"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Predictive Personal Intelligence Strip */}
      {predictions.length > 0 && (
        <div className="titanium-panel rounded-2xl p-5 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300">
              Predictive Personal Intelligence Suggestions
            </h3>
            <span className="text-[11px] font-mono text-slate-500">Contextual next actions</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {predictions.map((p) => (
              <div key={p.id} className="p-3.5 rounded-xl bg-[#070B13] border border-slate-800 flex flex-col justify-between gap-2.5">
                <div>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-cyan-300 tabular-nums">
                    <span className="uppercase">{p.recommendedWorkspace.replace(/_/g, ' ')}</span>
                    <span>{Math.round(p.confidence * 100)}% fit</span>
                  </div>
                  <div className="text-xs font-semibold text-slate-100 mt-1">{p.title}</div>
                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{p.rationale}</p>
                </div>
                {onNavigateWorkspace && (
                  <button
                    type="button"
                    onClick={() => onNavigateWorkspace(p.recommendedWorkspace, p.suggestedPrompt)}
                    className="w-full py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-cyan-200 font-medium"
                  >
                    Open Workspace
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

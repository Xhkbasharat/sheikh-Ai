import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  BookOpen,
  Plus,
  Trash2,
  Search,
  UploadCloud,
  FolderPlus,
  Sparkles,
  Download,
  RotateCcw,
  AlertTriangle,
  ShieldAlert,
  Database,
  LogIn,
  FileText,
  X,
  Network,
} from 'lucide-react';
import {
  KnowledgeCollectionItem,
  KnowledgeDoc,
  KnowledgeDocumentItem,
  KnowledgeRagAnswer,
  KnowledgeSearchMatch,
  KnowledgeVaultOverview,
} from '../types/database';
import { User } from 'firebase/auth';
import { studioApi } from '../services/studioApi';
import { osModulesApi } from '../services/osModulesApi';
import { audioService } from '../services/audio';

interface KnowledgeVaultViewProps {
  docs: KnowledgeDoc[];
  onSaveDoc: (doc: KnowledgeDoc) => void;
  onDeleteDoc: (id: string) => void;
  user?: User | null;
  onSignIn?: () => void;
  getIdToken?: () => Promise<string | null>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const KnowledgeVaultView: React.FC<KnowledgeVaultViewProps> = ({
  docs,
  onSaveDoc,
  onDeleteDoc,
  user,
  onSignIn,
  getIdToken,
}) => {
  // Cloud Firestore Vector Vault state
  const [overview, setOverview] = useState<KnowledgeVaultOverview | null>(null);
  const [loadingVault, setLoadingVault] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [selectedCollectionId, setSelectedCollectionId] = useState<number | null>(null);

  // Collection creation
  const [newCollectionName, setNewCollectionName] = useState('');
  const [creatingCollection, setCreatingCollection] = useState(false);

  // Upload state
  const [isDragging, setIsDragging] = useState(false);
  const [retentionDays, setRetentionDays] = useState(365);
  const [uploading, setUploading] = useState(false);

  // Search & RAG Q&A
  const [ragQuery, setRagQuery] = useState('');
  const [ragLoading, setRagLoading] = useState(false);
  const [ragAnswer, setRagAnswer] = useState<KnowledgeRagAnswer | null>(null);
  const [semanticMatches, setSemanticMatches] = useState<KnowledgeSearchMatch[] | null>(null);

  // Document Inspector
  const [inspectedCloudDoc, setInspectedCloudDoc] = useState<KnowledgeDocumentItem | null>(null);

  // Interactive Knowledge Graph state
  const [showGraph, setShowGraph] = useState(false);
  const [graphLoading, setGraphLoading] = useState(false);
  const [graphData, setGraphData] = useState<{
    nodes: Array<{ id: string; label: string; kind: 'collection' | 'document'; group: string; meta: string }>;
    edges: Array<{ source: string; target: string; relation: string; weight: number }>;
  } | null>(null);
  const [selectedGraphNode, setSelectedGraphNode] = useState<{
    id: string;
    label: string;
    kind: 'collection' | 'document';
    group: string;
    meta: string;
  } | null>(null);

  // Local fallback state
  const [searchQuery, setSearchQuery] = useState('');
  const [activeLocalDoc, setActiveLocalDoc] = useState<KnowledgeDoc | null>(null);
  const [isCreateLocalOpen, setIsCreateLocalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<KnowledgeDoc['category']>('Strategic');
  const [newSnippet, setNewSnippet] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newTags, setNewTags] = useState('Core, Intelligence');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadCloudOverview = async () => {
    if (!user || !getIdToken) {
      setOverview(null);
      return;
    }
    setLoadingVault(true);
    setVaultError(null);
    try {
      const token = await getIdToken();
      if (!token) return;
      const data = await studioApi.getKnowledgeOverview(token);
      setOverview(data);
    } catch (err: any) {
      setVaultError(err?.message || 'Unable to load Knowledge Vault.');
    } finally {
      setLoadingVault(false);
    }
  };

  useEffect(() => {
    loadCloudOverview();
  }, [user?.uid]);

  const handleToggleKnowledgeGraph = async () => {
    const next = !showGraph;
    setShowGraph(next);
    if (next && !graphData) {
      setGraphLoading(true);
      try {
        const g = await osModulesApi.getKnowledgeGraph();
        setGraphData(g);
        setSelectedGraphNode(g.nodes[0] || null);
      } catch (err: any) {
        setVaultError(err?.message || 'Unable to compute knowledge graph.');
      } finally {
        setGraphLoading(false);
      }
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCollectionName.trim() || !getIdToken) return;
    setCreatingCollection(true);
    setVaultError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required.');
      await studioApi.createKnowledgeCollection(token, { name: newCollectionName.trim() });
      setNewCollectionName('');
      audioService.playSuccess();
      await loadCloudOverview();
    } catch (err: any) {
      setVaultError(err?.message || 'Failed to create collection.');
    } finally {
      setCreatingCollection(false);
    }
  };

  const handleDeleteCollection = async (id: number) => {
    if (!getIdToken) return;
    try {
      const token = await getIdToken();
      if (!token) return;
      await studioApi.deleteKnowledgeCollection(token, id);
      if (selectedCollectionId === id) setSelectedCollectionId(null);
      await loadCloudOverview();
    } catch (err: any) {
      setVaultError(err?.message || 'Failed to delete collection.');
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !getIdToken) return;
    setUploading(true);
    setVaultError(null);
    audioService.playActivate();

    try {
      const token = await getIdToken();
      if (!token) throw new Error('Sign in required to index into Cloud Firestore Knowledge Vault.');
      for (const file of Array.from(fileList)) {
        await studioApi.uploadKnowledgeDocument(token, {
          file,
          collectionId: selectedCollectionId,
          retentionDays,
        });
      }
      audioService.playSuccess();
      await loadCloudOverview();
    } catch (err: any) {
      setVaultError(err?.message || 'Document upload and indexing failed.');
      audioService.playAlert();
    } finally {
      setUploading(false);
    }
  };

  const handleInspectCloudDoc = async (doc: KnowledgeDocumentItem) => {
    setInspectedCloudDoc(doc);
    if (!getIdToken) return;
    try {
      const token = await getIdToken();
      if (!token) return;
      const full = await studioApi.getKnowledgeDocumentDetail(token, doc.id);
      setInspectedCloudDoc(full);
    } catch {}
  };

  const handleDeleteCloudDoc = async (id: number) => {
    if (!getIdToken) return;
    try {
      const token = await getIdToken();
      if (!token) return;
      await studioApi.deleteKnowledgeDocument(token, id);
      if (inspectedCloudDoc?.id === id) setInspectedCloudDoc(null);
      audioService.playClick();
      await loadCloudOverview();
    } catch (err: any) {
      setVaultError(err?.message || 'Failed to delete document.');
    }
  };

  const handleAskRag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ragQuery.trim() || !getIdToken) return;
    setRagLoading(true);
    setVaultError(null);
    audioService.playActivate();

    try {
      const token = await getIdToken();
      if (!token) throw new Error('Sign in required for RAG retrieval.');
      const answer = await studioApi.askKnowledgeRag(token, ragQuery.trim(), selectedCollectionId);
      setRagAnswer(answer);
      setSemanticMatches(answer.matches);
      audioService.playSuccess();
    } catch (err: any) {
      setVaultError(err?.message || 'RAG retrieval failed.');
      audioService.playAlert();
    } finally {
      setRagLoading(false);
    }
  };

  const handleSemanticSearchOnly = async () => {
    if (!ragQuery.trim() || !getIdToken) return;
    setRagLoading(true);
    setVaultError(null);
    try {
      const token = await getIdToken();
      if (!token) return;
      const matches = await studioApi.searchKnowledge(token, ragQuery.trim(), selectedCollectionId);
      setSemanticMatches(matches);
      setRagAnswer(null);
    } catch (err: any) {
      setVaultError(err?.message || 'Semantic search failed.');
    } finally {
      setRagLoading(false);
    }
  };

  const handleExportCloudVault = async () => {
    if (!getIdToken) return;
    try {
      const token = await getIdToken();
      if (!token) return;
      const payload = await studioApi.exportKnowledgeVault(token);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sheikh_knowledge_vault_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setVaultError(err?.message || 'Export failed.');
    }
  };

  // Local fallback handlers
  const filteredLocalDocs = docs.filter((d) => {
    if (
      searchQuery &&
      !d.title.toLowerCase().includes(searchQuery.toLowerCase()) &&
      !d.snippet.toLowerCase().includes(searchQuery.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const handleCreateLocal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const doc: KnowledgeDoc = {
      id: `doc_${Date.now()}`,
      title: newTitle.trim(),
      category: newCategory,
      snippet: newSnippet.trim() || newContent.slice(0, 100),
      content: newContent.trim(),
      tags: newTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      updatedAt: new Date().toISOString().split('T')[0],
      fileSize: `${Math.max(1, Math.round(new Blob([newContent]).size / 1024))} KB`,
    };
    onSaveDoc(doc);
    audioService.playSuccess();
    setNewTitle('');
    setNewSnippet('');
    setNewContent('');
    setIsCreateLocalOpen(false);
  };

  const cloudReady = Boolean(user && overview?.dbAvailable);
  const cloudDocs = (overview?.documents || []).filter((d) =>
    selectedCollectionId ? d.collectionId === selectedCollectionId : true
  );
  const usedPct = overview?.storageStats.maxStorageBytes
    ? Math.min(
        100,
        Math.round((overview.storageStats.totalBytes / overview.storageStats.maxStorageBytes) * 100)
      )
    : 0;

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl titanium-panel">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-300">
            <BookOpen size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-100">Personal Knowledge Vault & Semantic RAG</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Persistent Cloud Firestore 768-dim vector document indexing, cited Q&A ([Document · Page/Section]), collections, and retention controls.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cloudReady && (
            <>
              <button
                type="button"
                onClick={handleToggleKnowledgeGraph}
                className={`px-3.5 py-2 rounded-xl border text-xs font-mono flex items-center gap-1.5 whitespace-nowrap ${
                  showGraph
                    ? 'bg-cyan-950/60 border-cyan-500/50 text-cyan-300'
                    : 'bg-slate-900 border-slate-800 hover:border-cyan-500/40 text-slate-200'
                }`}
              >
                <Network size={14} />
                <span>{showGraph ? 'Hide Knowledge Graph' : 'Knowledge Graph'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportCloudVault}
                className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download size={14} />
                <span>Export JSON</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              audioService.playClick();
              setIsCreateLocalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 text-slate-950 font-semibold text-xs transition-all shadow-md"
          >
            <Plus size={15} />
            <span>Quick Local Note</span>
          </button>
        </div>
      </div>

      {/* Auth / DB Status Notice */}
      {!user && (
        <div className="p-4 rounded-xl bg-slate-900/80 border border-cyan-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-300">
            <span className="font-semibold text-cyan-300">Sign in required for Persistent Cloud Firestore Knowledge Vault:</span>{' '}
            Your personal indexed PDFs, DOCX, spreadsheets, vector chunks, and RAG Q&A are isolated per user account. Local quick dossiers below remain available offline.
          </div>
          {onSignIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs font-mono flex items-center gap-1.5 shrink-0"
            >
              <LogIn size={14} />
              <span>Sign In with Google</span>
            </button>
          )}
        </div>
      )}

      {user && overview && !overview.dbAvailable && (
        <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2.5">
          <Database size={16} className="text-amber-400 shrink-0" />
          <span>
            Cloud Firestore is currently unreachable from this sandbox environment. Local quick dossiers remain active below; cloud upload & semantic search activate automatically when Firestore is reachable.
          </span>
        </div>
      )}

      {vaultError && (
        <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle size={14} className="text-rose-400 shrink-0" />
            <span>{vaultError}</span>
          </div>
          <button type="button" onClick={() => setVaultError(null)} className="text-rose-300 hover:text-white">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Persistent Cloud RAG Workspace */}
      {cloudReady && overview && (
        <div className="space-y-6">
          {/* Storage & Indexing Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="titanium-panel p-4 rounded-xl">
              <div className="text-[10px] font-mono uppercase text-slate-400">Indexed Documents</div>
              <div className="text-2xl font-bold font-mono text-cyan-300 mt-1 tabular-nums">
                {overview.storageStats.totalDocuments}
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                {overview.collections.length} Collection(s)
              </div>
            </div>
            <div className="titanium-panel p-4 rounded-xl">
              <div className="text-[10px] font-mono uppercase text-slate-400">Vector Chunks</div>
              <div className="text-2xl font-bold font-mono text-slate-100 mt-1 tabular-nums">
                {overview.storageStats.totalChunks}
              </div>
              <div className="text-[11px] font-mono text-emerald-400 mt-0.5 tabular-nums">
                {overview.storageStats.vectorIndexedChunks} embedded (768d)
              </div>
            </div>
            <div className="titanium-panel p-4 rounded-xl col-span-2">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-400">
                <span>Vault Storage Quota</span>
                <span className="tabular-nums text-cyan-300">
                  {formatBytes(overview.storageStats.totalBytes)} /{' '}
                  {formatBytes(overview.storageStats.maxStorageBytes)} ({usedPct}%)
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-900 rounded-md overflow-hidden border border-slate-800 mt-2.5">
                <div
                  className="h-full bg-gradient-to-r from-cyan-500 to-sky-400 transition-all"
                  style={{ width: `${usedPct}%` }}
                />
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-2">
                Max 25 MB per file · Retention enforced automatically
              </div>
            </div>
          </div>

          {/* RAG Q&A + Semantic Search Bar */}
          <div className="titanium-panel p-6 rounded-2xl space-y-4">
            <div className="text-xs font-mono uppercase tracking-wider text-cyan-400">
              Semantic Search & Grounded Knowledge Q&A
            </div>
            <form onSubmit={handleAskRag} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={ragQuery}
                  onChange={(e) => setRagQuery(e.target.value)}
                  placeholder="Ask a question across your personal documents (cites Document Title & Page/Section)..."
                  className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-xl px-4 py-2.5 pl-10 text-xs text-slate-100 outline-hidden"
                />
                <Search size={15} className="absolute left-3.5 top-3 text-cyan-400" />
              </div>
              <button
                type="submit"
                disabled={ragLoading || !ragQuery.trim()}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 disabled:opacity-40 text-slate-950 font-semibold text-xs font-mono flex items-center justify-center gap-1.5"
              >
                {ragLoading ? <RotateCcw size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span>Ask Vault RAG</span>
              </button>
              <button
                type="button"
                disabled={ragLoading || !ragQuery.trim()}
                onClick={handleSemanticSearchOnly}
                className="px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-500/40 disabled:opacity-40 text-xs font-mono text-slate-200"
              >
                Vector Search
              </button>
            </form>

            {ragAnswer && (
              <div className="space-y-4 pt-2">
                <div className="prose prose-invert prose-sm max-w-none bg-[#07090F] p-5 rounded-xl border border-slate-800 text-xs leading-relaxed">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{ragAnswer.answerMarkdown}</ReactMarkdown>
                </div>
                {ragAnswer.citations.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-mono uppercase text-cyan-400">
                      Grounded Passage Citations ({ragAnswer.citations.length})
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {ragAnswer.citations.map((c, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-cyan-300 truncate">{c.documentTitle}</span>
                            <span className="text-[10px] font-mono text-emerald-400 tabular-nums shrink-0">
                              {Math.round(c.similarity * 100)}% match
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {c.pageNumber ? `Page ${c.pageNumber}` : ''}
                            {c.pageNumber && c.sectionTitle ? ' · ' : ''}
                            {c.sectionTitle || 'Document Body'}
                          </div>
                          <p className="text-[11px] text-slate-300 line-clamp-2">{c.excerpt}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {!ragAnswer && semanticMatches && (
              <div className="space-y-2 pt-2">
                <div className="text-[11px] font-mono uppercase text-cyan-400">
                  Top Semantic Chunk Matches ({semanticMatches.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {semanticMatches.map((m) => (
                    <div key={m.chunkId} className="p-3 rounded-xl bg-[#07090F] border border-slate-800 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-cyan-300 truncate">{m.documentTitle}</span>
                        <span className="text-[10px] font-mono text-emerald-400 tabular-nums">
                          {Math.round(m.similarity * 100)}%
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {m.pageNumber ? `Page ${m.pageNumber}` : m.sectionTitle || `Chunk #${m.chunkIndex + 1}`}
                      </div>
                      <p className="text-[11px] text-slate-300 line-clamp-3">{m.content}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Collections + Upload + Document Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* Collections Sidebar */}
            <div className="titanium-panel p-5 rounded-2xl space-y-4">
              <div className="text-xs font-mono uppercase tracking-wider text-cyan-400">
                Collections
              </div>
              <form onSubmit={handleCreateCollection} className="flex gap-1.5">
                <input
                  type="text"
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  placeholder="New collection..."
                  className="flex-1 bg-[#07090F] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-hidden"
                />
                <button
                  type="submit"
                  disabled={creatingCollection || !newCollectionName.trim()}
                  className="p-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950"
                  title="Create Collection"
                >
                  <FolderPlus size={15} />
                </button>
              </form>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCollectionId(null)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono flex items-center justify-between ${
                    selectedCollectionId === null
                      ? 'bg-cyan-950/60 border border-cyan-500/40 text-cyan-200'
                      : 'bg-slate-900/60 border border-slate-800 text-slate-300'
                  }`}
                >
                  <span>All Documents</span>
                  <span className="tabular-nums">{overview.documents.length}</span>
                </button>
                {overview.collections.map((col: KnowledgeCollectionItem) => (
                  <div
                    key={col.id}
                    className={`px-3 py-2 rounded-lg text-xs font-mono flex items-center justify-between border ${
                      selectedCollectionId === col.id
                        ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-200'
                        : 'bg-slate-900/60 border-slate-800 text-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedCollectionId(col.id)}
                      className="flex-1 text-left truncate"
                    >
                      {col.name} ({col.documentCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCollection(col.id)}
                      className="text-slate-500 hover:text-rose-400 ml-2"
                      title="Delete collection"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Upload Dropzone & Cloud Documents */}
            <div className="lg:col-span-3 space-y-5">
              <div className="titanium-panel p-5 rounded-2xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-mono uppercase tracking-wider text-cyan-400">
                    Ingest & Embed File into Personal Vault
                  </span>
                  <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                    <span>Retention:</span>
                    <select
                      value={retentionDays}
                      onChange={(e) => setRetentionDays(Number(e.target.value))}
                      className="bg-[#07090F] border border-slate-800 rounded px-2 py-1 text-slate-200"
                    >
                      <option value={30}>30 Days</option>
                      <option value={90}>90 Days</option>
                      <option value={365}>365 Days</option>
                      <option value={1825}>5 Years</option>
                    </select>
                  </div>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    handleUploadFiles(e.dataTransfer.files);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
                    isDragging
                      ? 'border-cyan-400 bg-cyan-950/20'
                      : 'border-slate-700/80 hover:border-cyan-500/50 bg-[#07090F]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.docx,.xlsx,.csv,.tsv,.pptx,.txt,.md,.json,.png,.jpg,.jpeg,.webp,.gif"
                    className="hidden"
                    onChange={(e) => {
                      handleUploadFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  {uploading ? (
                    <div className="flex flex-col items-center gap-2 text-cyan-300">
                      <RotateCcw size={24} className="animate-spin" />
                      <span className="text-xs font-mono">Parsing / OCR & computing 768d embeddings...</span>
                    </div>
                  ) : (
                    <>
                      <UploadCloud size={26} className="mx-auto text-cyan-400 mb-1.5" />
                      <div className="text-xs font-semibold text-slate-200">
                        Drop PDF, DOCX, XLSX, CSV, PPTX, TXT, or Images (Vision OCR) to index into Cloud Firestore
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-1">
                        Prompt-injection scanned · SHA-256 duplicate protection · Per-user isolation · Max 25 MB/file
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Cloud Documents Grid */}
              {loadingVault ? (
                <div className="p-8 text-center text-xs font-mono text-slate-400">
                  Synchronizing Knowledge Vault...
                </div>
              ) : cloudDocs.length === 0 ? (
                <div className="titanium-panel p-8 rounded-2xl text-center text-xs text-slate-400">
                  No cloud documents in this collection yet. Drag a file above to build your personal RAG index.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {cloudDocs.map((doc) => (
                    <div
                      key={doc.id}
                      className="p-5 rounded-2xl titanium-panel hover:border-cyan-500/30 transition-all flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-cyan-300 border border-cyan-500/20">
                            {doc.fileExtension.toUpperCase()} · {doc.status.toUpperCase()}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                            {formatBytes(doc.fileSizeBytes)} · {doc.chunkCount} chunks
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-slate-100 line-clamp-1">{doc.title}</h3>
                        <p className="text-xs text-slate-300 mt-1.5 line-clamp-3 leading-relaxed">
                          {doc.summary || doc.contentPreview}
                        </p>
                        {doc.injectionWarnings.length > 0 && (
                          <div className="mt-2 text-[10px] font-mono text-amber-300 flex items-center gap-1">
                            <ShieldAlert size={12} />
                            <span>{doc.injectionWarnings.length} injection warning(s)</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-[11px] font-mono">
                        <button
                          type="button"
                          onClick={() => handleInspectCloudDoc(doc)}
                          className="text-cyan-400 hover:text-cyan-300 font-semibold"
                        >
                          Inspect Document →
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCloudDoc(doc.id)}
                          className="text-slate-400 hover:text-rose-400 p-1"
                          title="Delete Document"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {showGraph && (
            <div className="titanium-panel p-6 rounded-2xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <Network size={16} className="text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-100">Interactive Knowledge Graph</h3>
                </div>
                {graphData && (
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {graphData.nodes.length} nodes · {graphData.edges.length} links
                  </span>
                )}
              </div>

              {graphLoading ? (
                <div className="py-10 text-center text-xs font-mono text-slate-400">
                  Building semantic collection & document relationship graph...
                </div>
              ) : !graphData || graphData.nodes.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 font-mono">
                  Upload documents or create collections to visualize Knowledge Graph links.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
                  <div className="lg:col-span-2 bg-[#07090F] border border-slate-800 rounded-xl p-3 overflow-hidden">
                    {(() => {
                      const nodes = graphData.nodes.slice(0, 28);
                      const cx = 320;
                      const cy = 175;
                      const pos = new Map<string, { x: number; y: number }>();
                      nodes.forEach((n, idx) => {
                        const ring = n.kind === 'collection' ? 75 : 140;
                        const angle = (idx / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2;
                        pos.set(n.id, {
                          x: cx + Math.cos(angle) * ring,
                          y: cy + Math.sin(angle) * (ring * 0.85),
                        });
                      });
                      return (
                        <svg viewBox="0 0 640 350" className="w-full h-72 select-none">
                          {graphData.edges.map((edge, idx) => {
                            const s = pos.get(edge.source);
                            const t = pos.get(edge.target);
                            if (!s || !t) return null;
                            return (
                              <line
                                key={idx}
                                x1={s.x}
                                y1={s.y}
                                x2={t.x}
                                y2={t.y}
                                stroke={edge.relation === 'in_collection' ? '#22d3ee44' : '#818cf844'}
                                strokeWidth={Math.min(3, Math.max(1, edge.weight))}
                              />
                            );
                          })}
                          {nodes.map((node) => {
                            const p = pos.get(node.id)!;
                            const isSelected = selectedGraphNode?.id === node.id;
                            return (
                              <g
                                key={node.id}
                                onClick={() => setSelectedGraphNode(node)}
                                className="cursor-pointer"
                              >
                                <circle
                                  cx={p.x}
                                  cy={p.y}
                                  r={node.kind === 'collection' ? 14 : 9}
                                  fill={node.kind === 'collection' ? '#0891b2' : '#4f46e5'}
                                  stroke={isSelected ? '#67e8f9' : '#0f172a'}
                                  strokeWidth={isSelected ? 3 : 1.5}
                                />
                                <text
                                  x={p.x}
                                  y={p.y + (node.kind === 'collection' ? 25 : 19)}
                                  textAnchor="middle"
                                  fill="#cbd5e1"
                                  fontSize="9"
                                  fontFamily="monospace"
                                >
                                  {node.label.slice(0, 16)}
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      );
                    })()}
                  </div>

                  <div className="p-4 rounded-xl bg-[#07090F] border border-slate-800 space-y-2 text-xs">
                    <div className="text-[10px] font-mono uppercase text-cyan-400">Selected Graph Node</div>
                    {selectedGraphNode ? (
                      <>
                        <div className="text-sm font-semibold text-slate-100">{selectedGraphNode.label}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          Type: {selectedGraphNode.kind} · Group: {selectedGraphNode.group}
                        </div>
                        <p className="text-xs text-slate-300 pt-1">{selectedGraphNode.meta}</p>
                      </>
                    ) : (
                      <p className="text-slate-400">Click any node in the graph to inspect relationships.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Local Quick Dossiers Corpus (Always preserved) */}
      <div className="space-y-4 pt-2">
        <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-3">
          <div className="relative w-full max-w-md">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter local quick dossiers by title or keyword..."
              className="w-full bg-[#07090F] border border-slate-800 focus:border-cyan-400 rounded-lg px-3 py-1.5 pl-8 text-xs text-slate-200 outline-hidden"
            />
            <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
          </div>
          <span className="text-xs font-mono text-slate-400 hidden sm:inline tabular-nums">
            {filteredLocalDocs.length} Local Dossiers
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredLocalDocs.map((doc) => (
            <div
              key={doc.id}
              className="p-5 rounded-2xl titanium-panel hover:border-cyan-500/30 transition-all space-y-3 flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-cyan-400 border border-cyan-500/20">
                    {doc.category}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                    {doc.fileSize || '32 KB'}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-slate-100 group-hover:text-cyan-300 transition-colors line-clamp-1">
                  {doc.title}
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed mt-2 line-clamp-3">{doc.snippet}</p>
              </div>

              <div>
                <div className="flex flex-wrap gap-1 my-3">
                  {doc.tags.map((tag, idx) => (
                    <span
                      key={idx}
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-[11px] font-mono">
                  <button
                    onClick={() => {
                      audioService.playClick();
                      setActiveLocalDoc(doc);
                    }}
                    className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1 font-semibold"
                  >
                    Inspect Dossier →
                  </button>
                  <button
                    onClick={() => {
                      audioService.playClick();
                      onDeleteDoc(doc.id);
                    }}
                    className="text-slate-400 hover:text-rose-400 p-1"
                    title="Delete Document"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Cloud Document Inspector Modal */}
      {inspectedCloudDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="titanium-panel p-6 rounded-2xl max-w-3xl w-full border border-cyan-500/30 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <span className="text-[10px] font-mono text-cyan-400 uppercase tracking-wider">
                  {inspectedCloudDoc.fileName} · {formatBytes(inspectedCloudDoc.fileSizeBytes)} · {inspectedCloudDoc.chunkCount} chunks
                </span>
                <h3 className="text-base font-semibold text-slate-100 mt-0.5">
                  {inspectedCloudDoc.title}
                </h3>
              </div>
              <button
                onClick={() => setInspectedCloudDoc(null)}
                className="text-slate-400 hover:text-slate-200"
              >
                ✕
              </button>
            </div>

            {inspectedCloudDoc.summary && (
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-xs text-slate-200">
                <div className="text-[10px] font-mono text-cyan-400 uppercase mb-1">Summary</div>
                {inspectedCloudDoc.summary}
              </div>
            )}

            <div className="max-h-[50vh] overflow-y-auto pr-2 text-xs text-slate-200 leading-relaxed font-mono whitespace-pre-wrap bg-[#07090F] p-4 rounded-xl border border-slate-800">
              {inspectedCloudDoc.rawExtractedText || inspectedCloudDoc.contentPreview}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-800 text-xs font-mono">
              <span className="text-slate-400">
                Indexed {inspectedCloudDoc.createdAt.split('T')[0]} · Retention {inspectedCloudDoc.retentionDays}d
              </span>
              <button
                onClick={() => setInspectedCloudDoc(null)}
                className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Local Inspect Document Modal */}
      {activeLocalDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="titanium-panel p-6 rounded-2xl max-w-2xl w-full border border-cyan-500/30 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <span className="text-[10px] font-mono text-cyan-400 uppercase tracking-wider">
                  [{activeLocalDoc.category}] {activeLocalDoc.fileSize}
                </span>
                <h3 className="text-base font-semibold text-slate-100 mt-0.5">
                  {activeLocalDoc.title}
                </h3>
              </div>
              <button
                onClick={() => setActiveLocalDoc(null)}
                className="text-slate-400 hover:text-slate-200"
              >
                ✕
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto pr-2 space-y-3 text-xs text-slate-200 leading-relaxed font-sans whitespace-pre-wrap bg-[#07090F] p-4 rounded-xl border border-slate-800">
              {activeLocalDoc.content}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-800 text-xs font-mono">
              <span className="text-slate-400">Last updated {activeLocalDoc.updatedAt}</span>
              <button
                onClick={() => setActiveLocalDoc(null)}
                className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold"
              >
                Close Dossier
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Local Quick Note Modal */}
      {isCreateLocalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="titanium-panel p-6 rounded-2xl max-w-lg w-full border border-cyan-500/30 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <FileText size={16} className="text-cyan-400" />
                <span>Create Local Quick Dossier</span>
              </h3>
              <button
                onClick={() => setIsCreateLocalOpen(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateLocal} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Document Title</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Distributed Compute Cluster Specs..."
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as any)}
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 focus:border-cyan-400 outline-hidden"
                  >
                    <option value="Strategic">Strategic</option>
                    <option value="Technical">Technical</option>
                    <option value="Operations">Operations</option>
                    <option value="Intelligence">Intelligence</option>
                    <option value="Security">Security</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">Tags (comma-separated)</label>
                  <input
                    type="text"
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                    placeholder="AI, Infra, Security"
                    className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 focus:border-cyan-400 outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Summary Snippet</label>
                <input
                  type="text"
                  value={newSnippet}
                  onChange={(e) => setNewSnippet(e.target.value)}
                  placeholder="Short 1-line description..."
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2 text-slate-100 focus:border-cyan-400 outline-hidden"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Full Document Content</label>
                <textarea
                  rows={5}
                  required
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder="Paste Markdown, text, or specifications..."
                  className="w-full bg-[#07090F] border border-slate-800 rounded-lg p-2.5 text-slate-100 focus:border-cyan-400 outline-hidden font-mono text-[11px]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCreateLocalOpen(false)}
                  className="px-4 py-2 rounded-lg text-slate-400 hover:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold"
                >
                  Save Quick Dossier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

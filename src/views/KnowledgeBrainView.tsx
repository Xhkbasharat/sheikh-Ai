import React, { useEffect, useMemo, useState } from 'react';
import {
  Brain,
  Plus,
  Sparkles,
  Loader2,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  GitBranch,
  RefreshCw,
} from 'lucide-react';
import {
  BrainNeuron,
  BrainSynapse,
  KnowledgeBrainScene,
} from '../components/three/KnowledgeBrainScene';
import { evolutionApi } from '../services/evolutionApi';
import type {
  KnowledgeDoc,
  KnowledgeGraphEdge,
  KnowledgeGraphNode,
  MemoryItem,
  NavigationTab,
  TaskItem,
  VaultMemoryItem,
} from '../types/database';

interface KnowledgeBrainViewProps {
  memories: MemoryItem[];
  vaultMemories?: VaultMemoryItem[];
  knowledgeDocs: KnowledgeDoc[];
  tasks: TaskItem[];
  onNavigate: (tab: NavigationTab) => void;
  onNotify: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

type LayerFilter = 'all' | 'graph' | 'memory' | 'document' | 'task';

export const KnowledgeBrainView: React.FC<KnowledgeBrainViewProps> = ({
  memories,
  vaultMemories = [],
  knowledgeDocs,
  tasks,
  onNavigate,
  onNotify,
}) => {
  const [graphNodes, setGraphNodes] = useState<KnowledgeGraphNode[]>([]);
  const [graphEdges, setGraphEdges] = useState<KnowledgeGraphEdge[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [layerFilter, setLayerFilter] = useState<LayerFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [showPulses, setShowPulses] = useState(true);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [resetTrigger, setResetTrigger] = useState(0);

  // Add Node / Extract Entity forms
  const [newLabel, setNewLabel] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newKind, setNewKind] = useState<KnowledgeGraphNode['kind']>('concept');
  const [extractInput, setExtractInput] = useState('');

  const loadGraph = async () => {
    setLoading(true);
    try {
      const bundle = await evolutionApi.getIntelligenceBundle();
      setGraphNodes(Array.isArray(bundle.nodes) ? bundle.nodes : []);
      setGraphEdges(Array.isArray(bundle.edges) ? bundle.edges : []);
    } catch (err: any) {
      onNotify('Knowledge Brain', err?.message || 'Unable to sync neural graph from server.', 'alert');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGraph();
  }, []);

  const { allNeurons, allSynapses } = useMemo(() => {
    const neurons: BrainNeuron[] = [];
    const synapses: BrainSynapse[] = [];

    for (const n of graphNodes) {
      neurons.push({
        id: `g_${n.id}`,
        label: n.label,
        layer: 'graph',
        summary: n.summary || `${n.kind} concept node`,
        meta: `Graph · ${n.kind}`,
      });
    }
    for (const e of graphEdges) {
      synapses.push({
        sourceId: `g_${e.sourceId}`,
        targetId: `g_${e.targetId}`,
        relation: e.relation,
      });
    }

    const safeMemories = Array.isArray(memories) ? memories : [];
    safeMemories.slice(0, 14).forEach((m) => {
      neurons.push({
        id: `mem_${m.id}`,
        label: m.content.length > 42 ? `${m.content.slice(0, 39)}...` : m.content,
        layer: 'memory',
        summary: m.content,
        meta: `Memory · ${m.category}`,
      });
    });

    const safeVault = Array.isArray(vaultMemories) ? vaultMemories : [];
    safeVault.slice(0, 12).forEach((vm) => {
      neurons.push({
        id: `vmem_${vm.id}`,
        label: vm.title || vm.content.slice(0, 40),
        layer: 'memory',
        summary: vm.content,
        meta: `Vault · ${vm.category}`,
      });
    });

    const safeDocs = Array.isArray(knowledgeDocs) ? knowledgeDocs : [];
    safeDocs.slice(0, 14).forEach((doc) => {
      neurons.push({
        id: `doc_${doc.id}`,
        label: doc.title,
        layer: 'document',
        summary: doc.snippet || doc.content.slice(0, 220),
        meta: `Document · ${doc.category}`,
      });
    });

    const safeTasks = Array.isArray(tasks) ? tasks : [];
    safeTasks.slice(0, 12).forEach((t) => {
      neurons.push({
        id: `task_${t.id}`,
        label: t.title,
        layer: 'task',
        summary: t.description || `Status: ${t.status} · Priority: ${t.priority}`,
        meta: `Task · ${t.status}`,
      });
    });

    // Discover real keyword overlaps across layers to form meaningful cross-layer synapses
    const tokenize = (s: string) =>
      new Set(
        s
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 4)
      );
    const tokensById = new Map<string, Set<string>>();
    neurons.forEach((n) => tokensById.set(n.id, tokenize(`${n.label} ${n.summary}`)));

    for (let i = 0; i < neurons.length; i++) {
      let linksForNode = 0;
      const setA = tokensById.get(neurons[i].id)!;
      for (let j = i + 1; j < neurons.length && linksForNode < 2; j++) {
        if (neurons[i].layer === neurons[j].layer && neurons[i].layer === 'graph') continue;
        const setB = tokensById.get(neurons[j].id)!;
        let overlap = 0;
        for (const w of setA) {
          if (setB.has(w)) {
            overlap++;
            if (overlap >= 1) break;
          }
        }
        if (overlap >= 1) {
          synapses.push({
            sourceId: neurons[i].id,
            targetId: neurons[j].id,
            relation: 'semantic_link',
          });
          linksForNode++;
        }
      }
    }

    return { allNeurons: neurons, allSynapses: synapses };
  }, [graphNodes, graphEdges, memories, vaultMemories, knowledgeDocs, tasks]);

  const visibleNeurons = useMemo(
    () => (layerFilter === 'all' ? allNeurons : allNeurons.filter((n) => n.layer === layerFilter)),
    [allNeurons, layerFilter]
  );

  const visibleIdSet = useMemo(() => new Set(visibleNeurons.map((n) => n.id)), [visibleNeurons]);
  const visibleSynapses = useMemo(
    () => allSynapses.filter((s) => visibleIdSet.has(s.sourceId) && visibleIdSet.has(s.targetId)),
    [allSynapses, visibleIdSet]
  );

  const selectedNeuron = useMemo(
    () => visibleNeurons.find((n) => n.id === selectedId) || visibleNeurons[0] || null,
    [visibleNeurons, selectedId]
  );

  const connectedNeurons = useMemo(() => {
    if (!selectedNeuron) return [];
    const connectedIds = new Set<string>();
    for (const s of visibleSynapses) {
      if (s.sourceId === selectedNeuron.id) connectedIds.add(s.targetId);
      else if (s.targetId === selectedNeuron.id) connectedIds.add(s.sourceId);
    }
    return visibleNeurons.filter((n) => connectedIds.has(n.id));
  }, [selectedNeuron, visibleSynapses, visibleNeurons]);

  const handleAddConcept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim() || busy) return;
    setBusy(true);
    try {
      const connectGraphId =
        selectedNeuron && selectedNeuron.id.startsWith('g_')
          ? selectedNeuron.id.slice(2)
          : graphNodes[0]?.id;
      const res = await evolutionApi.addGraphNode({
        label: newLabel.trim(),
        kind: newKind,
        summary: newSummary.trim() || `${newKind} added to personal Knowledge Brain`,
        connectToNodeId: connectGraphId,
        relation: 'connected_to',
      });
      await loadGraph();
      if (res?.node?.id) setSelectedId(`g_${res.node.id}`);
      setNewLabel('');
      setNewSummary('');
      onNotify('Neuron Synthesized', `Added "${newLabel.trim()}" into your 3D Knowledge Brain.`, 'success');
    } catch (err: any) {
      onNotify('Knowledge Brain', err?.message || 'Unable to add concept node.', 'alert');
    } finally {
      setBusy(false);
    }
  };

  const handleExtractEntities = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extractInput.trim() || busy) return;
    setBusy(true);
    try {
      await evolutionApi.extractGraphFromText(extractInput.trim());
      await loadGraph();
      setExtractInput('');
      onNotify('Neural Extraction Complete', 'Extracted entities and synaptic links into your Knowledge Brain.', 'success');
    } catch (err: any) {
      onNotify('Extraction Error', err?.message || 'Unable to extract entities.', 'alert');
    } finally {
      setBusy(false);
    }
  };

  const layerTargetTab = (layer: BrainNeuron['layer']): NavigationTab => {
    if (layer === 'memory') return 'memory';
    if (layer === 'document') return 'knowledge';
    if (layer === 'task') return 'tasks';
    return 'intelligence_hub';
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono tracking-[0.2em] uppercase text-cyan-300/80">
            Neural Knowledge Topology
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-1">
            3D Knowledge Brain
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Every saved memory, knowledge document, active task, and concept graph node unified into a living, interactive 3D neural network.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-300 font-mono tabular-nums">
          <span>{allNeurons.length} Neurons</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>{allSynapses.length} Synapses</span>
          <button
            type="button"
            onClick={loadGraph}
            disabled={loading}
            className="ml-2 p-2 rounded-xl border border-slate-700/80 bg-[#070E1D] text-slate-300 hover:text-cyan-300 hover:border-cyan-400/40 transition-colors"
            title="Refresh Knowledge Brain"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Full-Bleed 3D Neural Network Viewport */}
      <div className="relative w-full h-[520px] sm:h-[580px] rounded-2xl overflow-hidden border border-cyan-400/20 bg-[#040611] shadow-[0_24px_80px_-24px_rgba(99,102,241,0.28)]">
        <KnowledgeBrainScene
          neurons={visibleNeurons}
          synapses={visibleSynapses}
          selectedNeuronId={selectedNeuron?.id || null}
          onSelectNeuron={(n) => {
            setSelectedId(n.id);
            setAutoRotate(false);
          }}
          autoRotate={autoRotate}
          showPulses={showPulses}
          resetTrigger={resetTrigger}
        />

        {/* Quiet Legend Overlay (no backdrop-blur over WebGL) */}
        <div className="pointer-events-none absolute top-4 left-4 z-10 px-3.5 py-2 rounded-xl bg-[#050A18]/90 border border-slate-700/70 text-[11px] text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-cyan-300 font-medium">Graph</span>
          <span aria-hidden="true">·</span>
          <span className="text-amber-300 font-medium">Memories</span>
          <span aria-hidden="true">·</span>
          <span className="text-indigo-300 font-medium">Documents</span>
          <span aria-hidden="true">·</span>
          <span className="text-emerald-300 font-medium">Tasks</span>
        </div>

        {/* Collapsible Bottom Control Dock */}
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-10 max-w-[95%]">
          <div className="rounded-xl bg-[#050A18]/92 border border-cyan-400/25 shadow-2xl px-3 py-2 flex items-center gap-2 flex-wrap justify-center">
            <button
              type="button"
              onClick={() => setDockExpanded((v) => !v)}
              className="px-2 py-1 rounded-lg text-[11px] font-medium text-cyan-200 hover:bg-cyan-400/10 flex items-center gap-1 whitespace-nowrap"
            >
              {dockExpanded ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
              <span>Cortex Controls</span>
            </button>

            {dockExpanded && (
              <>
                <span className="h-4 w-px bg-slate-700/80" aria-hidden="true" />
                {(['all', 'graph', 'memory', 'document', 'task'] as LayerFilter[]).map((layer) => (
                  <button
                    key={layer}
                    type="button"
                    onClick={() => setLayerFilter(layer)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize whitespace-nowrap transition-colors ${
                      layerFilter === layer
                        ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/40'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {layer === 'all' ? 'All Layers' : layer}
                  </button>
                ))}
                <span className="h-4 w-px bg-slate-700/80" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => setShowPulses((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap ${
                    showPulses
                      ? 'bg-indigo-400/20 text-indigo-200 border border-indigo-400/35'
                      : 'text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  Synaptic Pulses
                </button>
                <button
                  type="button"
                  onClick={() => setAutoRotate((v) => !v)}
                  className="px-2.5 py-1 rounded-lg text-[11px] text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                >
                  {autoRotate ? 'Pause Orbit' : 'Resume Orbit'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetTrigger((n) => n + 1);
                    setAutoRotate(true);
                  }}
                  className="px-2 py-1 rounded-lg text-[11px] text-slate-300 hover:text-white hover:bg-slate-800 flex items-center gap-1 whitespace-nowrap"
                >
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Inspector + Live Synthesis Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Selected Neuron Inspector */}
        <div className="lg:col-span-5 rounded-2xl border border-cyan-400/20 bg-[#070C1A]/85 p-6 space-y-4">
          {selectedNeuron ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-cyan-300/90 font-mono">{selectedNeuron.meta || selectedNeuron.layer}</div>
                  <h2 className="text-lg font-semibold text-white mt-1">{selectedNeuron.label}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(layerTargetTab(selectedNeuron.layer))}
                  className="px-3 py-1.5 rounded-lg border border-cyan-400/30 text-cyan-200 hover:bg-cyan-400/10 text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <span>Open Source</span>
                  <ArrowUpRight size={13} />
                </button>
              </div>

              <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
                {selectedNeuron.summary}
              </p>

              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                  <GitBranch size={13} className="text-cyan-400" />
                  <span>Connected Neurons ({connectedNeurons.length})</span>
                </div>
                {connectedNeurons.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No direct cross-links yet. Add a concept or run AI extraction on the right to link related knowledge.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {connectedNeurons.slice(0, 6).map((cn) => (
                      <button
                        key={cn.id}
                        type="button"
                        onClick={() => setSelectedId(cn.id)}
                        className="w-full text-left px-3 py-2 rounded-lg bg-slate-900/60 hover:bg-cyan-400/10 text-xs text-slate-200 flex items-center justify-between gap-2 transition-colors"
                      >
                        <span className="truncate">{cn.label}</span>
                        <span className="text-[10px] font-mono text-slate-400 capitalize">{cn.layer}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-6 text-center space-y-2">
              <Brain size={24} className="mx-auto text-cyan-400/70" />
              <p className="text-sm text-slate-300">Select any neuron in the 3D cortex to inspect it.</p>
            </div>
          )}
        </div>

        {/* Add Node & AI Entity Extractor */}
        <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-6">
          <form
            onSubmit={handleAddConcept}
            className="rounded-2xl border border-slate-800/90 bg-[#060B17]/80 p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold text-white">Add Connected Concept</h3>
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Concept, person, or project name..."
              className="w-full px-3 py-2 rounded-xl bg-[#0A1124] border border-slate-700/80 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400"
            />
            <select
              value={newKind}
              onChange={(e) => setNewKind(e.target.value as KnowledgeGraphNode['kind'])}
              className="w-full px-3 py-2 rounded-xl bg-[#0A1124] border border-slate-700/80 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
            >
              <option value="concept">Concept</option>
              <option value="project">Project</option>
              <option value="person">Person</option>
              <option value="organization">Organization</option>
              <option value="goal">Goal</option>
              <option value="tool">Tool</option>
            </select>
            <textarea
              rows={2}
              value={newSummary}
              onChange={(e) => setNewSummary(e.target.value)}
              placeholder="Short summary or context..."
              className="w-full px-3 py-2 rounded-xl bg-[#0A1124] border border-slate-700/80 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400 resize-none"
            />
            <button
              type="submit"
              disabled={busy || !newLabel.trim()}
              className="w-full py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
              <span>Add Neuron</span>
            </button>
          </form>

          <form
            onSubmit={handleExtractEntities}
            className="rounded-2xl border border-slate-800/90 bg-[#060B17]/80 p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold text-white">AI Knowledge Extractor</h3>
            <p className="text-xs text-slate-400">
              Paste meeting notes, ideas, or research text and Gemini will synthesize connected 3D neurons automatically.
            </p>
            <textarea
              rows={4}
              value={extractInput}
              onChange={(e) => setExtractInput(e.target.value)}
              placeholder="Paste notes, research findings, or project decisions..."
              className="w-full px-3 py-2 rounded-xl bg-[#0A1124] border border-slate-700/80 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400 resize-none"
            />
            <button
              type="submit"
              disabled={busy || !extractInput.trim()}
              className="w-full py-2 rounded-xl border border-cyan-400/40 bg-cyan-400/10 hover:bg-cyan-400/20 disabled:opacity-50 text-cyan-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              <span>Extract Into 3D Brain</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

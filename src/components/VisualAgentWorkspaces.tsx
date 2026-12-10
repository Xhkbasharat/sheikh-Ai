import React, { useState } from 'react';
import {
  Bot,
  Code2,
  Compass,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Loader2,
  PieChart,
  Play,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Zap,
  Clock,
  ArrowUpRight,
} from 'lucide-react';
import { evolutionApi } from '../services/evolutionApi';
import { VisualResponseRenderer } from './VisualResponseRenderer';
import type {
  DiagnosticReportRecord,
  KnowledgeDoc,
  NavigationTab,
  VisualResponsePayload,
} from '../types/database';

interface AgentWorkspaceSpec {
  id: string;
  name: string;
  role: string;
  description: string;
  accent: string;
  badgeText: string;
  statusLabel: string;
  statusReady: boolean;
  defaultPrompt: string;
  quickPrompts: string[];
  linkedTab: NavigationTab;
  icon: React.ReactNode;
}

const AGENT_WORKSPACES: AgentWorkspaceSpec[] = [
  {
    id: 'research',
    name: 'Research Agent',
    role: 'Live Multi-Source Intelligence & Citations',
    description: 'Searches real web, news, and Wikipedia sources, builds visual source cards, and synthesizes verified findings.',
    accent: 'from-sky-500/20 to-cyan-500/10 border-sky-400/35',
    badgeText: 'GROUNDED WEB',
    statusLabel: 'ONLINE',
    statusReady: true,
    defaultPrompt: 'Research recent breakthroughs in humanoid robotics and AI chip architectures with verified sources',
    quickPrompts: [
      'Research global renewable energy breakthroughs 2026',
      'Compare latest multimodal AI models with verified sources',
    ],
    linkedTab: 'research',
    icon: <Compass size={18} className="text-sky-300" />,
  },
  {
    id: 'browser',
    name: 'Browser Agent',
    role: 'Web Reconnaissance & Interactive Maps',
    description: 'Inspects live web pages, retrieves real geographic coordinates/routes via OpenStreetMap, and extracts structured web intel.',
    accent: 'from-cyan-500/20 to-teal-500/10 border-cyan-400/35',
    badgeText: 'WEB + GEO',
    statusLabel: 'ONLINE',
    statusReady: true,
    defaultPrompt: 'Map route from Dubai to Abu Dhabi with key landmarks',
    quickPrompts: [
      'Map Tokyo Shibuya and key tech districts',
      'Search official NASA Artemis mission updates',
    ],
    linkedTab: 'computer',
    icon: <Globe size={18} className="text-cyan-300" />,
  },
  {
    id: 'coding',
    name: 'Coding Agent',
    role: 'Architecture, Algorithms & Live Sandboxed UI',
    description: 'Generates clean production code and live-runnable interactive HTML/CSS/JS widgets with instant sandbox execution.',
    accent: 'from-indigo-500/20 to-sky-500/10 border-indigo-400/35',
    badgeText: 'LIVE SANDBOX',
    statusLabel: 'ONLINE',
    statusReady: true,
    defaultPrompt: 'Build an interactive futuristic dark-mode Compound Growth Calculator widget',
    quickPrompts: [
      'Build an interactive Pomodoro focus timer widget',
      'Build a live color palette & contrast checker tool',
    ],
    linkedTab: 'coding',
    icon: <Code2 size={18} className="text-indigo-300" />,
  },
  {
    id: 'image_creative',
    name: 'Image & Creative Agent',
    role: 'Vector Artwork, Emblems & Visual Concepts',
    description: 'Generates custom scalable SVG illustrations, holographic emblems, and diagrams with instant high-res PNG/SVG export.',
    accent: 'from-amber-500/20 to-sky-500/10 border-amber-400/35',
    badgeText: 'SVG + PNG',
    statusLabel: 'ONLINE',
    statusReady: true,
    defaultPrompt: 'Create a sleek futuristic titanium AI command crest with electric blue rings and gold accents',
    quickPrompts: [
      'Design a futuristic orbital space station blueprint illustration',
      'Create a minimalist luxury geometric monogram emblem',
    ],
    linkedTab: 'multimodal',
    icon: <ImageIcon size={18} className="text-amber-300" />,
  },
  {
    id: 'video',
    name: 'Video Agent',
    role: 'Playable Video Discovery & Motion Storyboards',
    description: 'Finds real playable YouTube videos inline and drafts cinematic motion storyboards. Cloud Veo rendering requires a paid key.',
    accent: 'from-rose-500/20 to-sky-500/10 border-rose-400/35',
    badgeText: 'VIDEO PLAYER',
    statusLabel: 'YOUTUBE LIVE',
    statusReady: true,
    defaultPrompt: 'Find playable videos explaining quantum computing and futuristic robotics',
    quickPrompts: [
      'Find videos on autonomous robotics engineering demos',
      'Create a 30-second product launch video storyboard',
    ],
    linkedTab: 'creative_lab',
    icon: <Film size={18} className="text-rose-300" />,
  },
  {
    id: 'data_analysis',
    name: 'Data Analysis Agent',
    role: 'Interactive Charts, KPIs & Sortable Datasets',
    description: 'Transforms strategic questions into animated Recharts visualizations, KPI dashboards, and downloadable CSV tables.',
    accent: 'from-emerald-500/20 to-cyan-500/10 border-emerald-400/35',
    badgeText: 'RECHARTS + CSV',
    statusLabel: 'ONLINE',
    statusReady: true,
    defaultPrompt: 'Chart quarterly enterprise AI adoption, latency reduction, and cost savings across 2025-2026',
    quickPrompts: [
      'Compare cloud GPU efficiency across 5 architectures in a sortable table',
      'Visualize monthly SaaS revenue growth vs churn KPIs',
    ],
    linkedTab: 'finance',
    icon: <PieChart size={18} className="text-emerald-300" />,
  },
  {
    id: 'document',
    name: 'Document Agent',
    role: 'Executive Briefings, Reports & Decks',
    description: 'Drafts structured executive memos, technical specifications, and downloadable Markdown reports ready for export.',
    accent: 'from-slate-400/20 to-sky-500/10 border-slate-300/35',
    badgeText: 'DOCS + EXPORT',
    statusLabel: 'ONLINE',
    statusReady: true,
    defaultPrompt: 'Write an executive strategy dossier for deploying an autonomous personal AI operating system',
    quickPrompts: [
      'Create a product launch checklist and risk register document',
      'Draft an investor one-pager with executive milestones',
    ],
    linkedTab: 'knowledge',
    icon: <FileText size={18} className="text-slate-200" />,
  },
  {
    id: 'personal_assistant',
    name: 'Personal Assistant',
    role: 'Schedule, Priorities & Daily Execution',
    description: 'Synthesizes structured daily schedules, priority matrices, and executive checklists linked to Personal Life Manager.',
    accent: 'from-sky-400/20 to-indigo-500/10 border-sky-300/35',
    badgeText: 'DAILY OPS',
    statusLabel: 'ONLINE',
    statusReady: true,
    defaultPrompt: 'Build a structured high-focus executive daily schedule table with deep work blocks and health habits',
    quickPrompts: [
      'Plan a balanced 5-day productivity sprint table',
      'Create a travel packing & pre-flight checklist document',
    ],
    linkedTab: 'life',
    icon: <UserCheck size={18} className="text-sky-200" />,
  },
  {
    id: 'automation',
    name: 'Automation Agent',
    role: 'Visual Workflow Design & Routine Triggers',
    description: 'Designs multi-step automation blueprints, trigger conditions, and safety-gated operational playbooks.',
    accent: 'from-violet-500/20 to-sky-500/10 border-violet-400/35',
    badgeText: 'WORKFLOWS',
    statusLabel: 'ONLINE',
    statusReady: true,
    defaultPrompt: 'Design an automated morning executive briefing workflow blueprint with safety approval gates',
    quickPrompts: [
      'Create an automated research-to-report pipeline specification',
      'Build a structured alert escalation matrix table',
    ],
    linkedTab: 'os_workbench',
    icon: <Zap size={18} className="text-violet-300" />,
  },
  {
    id: 'security',
    name: 'Security Agent',
    role: 'Real-Time System Health, Diagnostics & Guardrails',
    description: 'Runs live backend diagnostics across AI core, persistence, and safety sandboxes to verify platform integrity.',
    accent: 'from-emerald-500/20 to-amber-500/10 border-emerald-400/35',
    badgeText: 'LIVE AUDIT',
    statusLabel: 'ONLINE',
    statusReady: true,
    defaultPrompt: 'Run live security and subsystem health audit across SHEIKH AI runtime',
    quickPrompts: [
      'Audit API safety gates and data privacy compliance',
      'Generate an AI governance & approval policy checklist',
    ],
    linkedTab: 'diagnostics_engine',
    icon: <ShieldCheck size={18} className="text-emerald-300" />,
  },
];

interface AgentRunRecord {
  id: string;
  agentId: string;
  prompt: string;
  headline: string;
  timestamp: string;
  payload?: VisualResponsePayload;
  diagnostics?: DiagnosticReportRecord;
}

interface VisualAgentWorkspacesProps {
  onNavigate: (tab: NavigationTab) => void;
  onNotify: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
  onSaveToKnowledgeVault?: (doc: KnowledgeDoc) => void;
}

export const VisualAgentWorkspaces: React.FC<VisualAgentWorkspacesProps> = ({
  onNavigate,
  onNotify,
  onSaveToKnowledgeVault,
}) => {
  const [selectedId, setSelectedId] = useState<string>('research');
  const [promptInput, setPromptInput] = useState<string>(AGENT_WORKSPACES[0].defaultPrompt);
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<AgentRunRecord[]>([]);

  const activeAgent = AGENT_WORKSPACES.find((a) => a.id === selectedId) || AGENT_WORKSPACES[0];
  const activeHistory = history.filter((h) => h.agentId === activeAgent.id);
  const latestRun = activeHistory[0] || null;

  const selectAgent = (agent: AgentWorkspaceSpec) => {
    setSelectedId(agent.id);
    setPromptInput(agent.defaultPrompt);
  };

  const executeAgentTask = async (overridePrompt?: string) => {
    const query = (overridePrompt ?? promptInput).trim();
    if (!query || running) return;
    setRunning(true);
    try {
      if (activeAgent.id === 'security' && /\b(audit|diagnostic|health|probe|scan)\b/i.test(query)) {
        const { report: diag } = await evolutionApi.runSelfDiagnostics();
        const record: AgentRunRecord = {
          id: `run_${Date.now()}`,
          agentId: activeAgent.id,
          prompt: query,
          headline: `Live Audit · Health Score ${diag.healthScore}/100 (${diag.overallStatus})`,
          timestamp: new Date().toLocaleTimeString(),
          diagnostics: diag,
        };
        setHistory((prev) => [record, ...prev]);
        onNotify('Security Audit Complete', record.headline, 'success');
      } else {
        const { visual: payload } = await evolutionApi.generateVisualResponse(query, activeAgent.id);
        const record: AgentRunRecord = {
          id: `run_${Date.now()}`,
          agentId: activeAgent.id,
          prompt: query,
          headline: payload.headline,
          timestamp: new Date().toLocaleTimeString(),
          payload,
        };
        setHistory((prev) => [record, ...prev]);
        onNotify(`${activeAgent.name} Complete`, payload.headline, 'success');
      }
    } catch (err: any) {
      onNotify(`${activeAgent.name} Error`, err?.message || 'Execution failed.', 'alert');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 10 Specialist Agent Selector Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {AGENT_WORKSPACES.map((agent) => {
          const isSelected = agent.id === activeAgent.id;
          const runCount = history.filter((h) => h.agentId === agent.id).length;
          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => selectAgent(agent)}
              className={`p-3 rounded-xl border text-left transition-all bg-gradient-to-br ${agent.accent} ${
                isSelected
                  ? 'ring-2 ring-[var(--sheikh-accent)] shadow-lg -translate-y-0.5'
                  : 'opacity-85 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="w-8 h-8 rounded-lg bg-slate-950/75 border border-white/10 flex items-center justify-center shrink-0">
                  {agent.icon}
                </span>
                <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-950/70 border border-white/10 text-emerald-300">
                  {agent.statusLabel}
                </span>
              </div>
              <div className="text-xs font-semibold text-white truncate">{agent.name}</div>
              <div className="text-[10px] text-slate-300 line-clamp-1 mt-0.5">{agent.role}</div>
              <div className="flex items-center justify-between mt-2 text-[9px] font-mono text-slate-400">
                <span>{agent.badgeText}</span>
                {runCount > 0 && <span className="text-[var(--sheikh-accent)]">{runCount} run(s)</span>}
              </div>
            </button>
          );
        })}
      </div>

      {/* Dedicated Active Specialist Workspace */}
      <div className="titanium-panel-glow rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--sheikh-border)] pb-3.5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/40 flex items-center justify-center">
              {activeAgent.icon}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-[var(--sheikh-text-strong)]">{activeAgent.name}</h3>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)]">
                  {activeAgent.badgeText}
                </span>
              </div>
              <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">{activeAgent.description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(activeAgent.linkedTab)}
            className="px-3 py-1.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/55 text-xs font-mono text-[var(--sheikh-accent)] inline-flex items-center gap-1.5"
          >
            Open Dedicated Module
            <ArrowUpRight size={13} />
          </button>
        </div>

        {/* Agent Command Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeAgentTask();
          }}
          className="space-y-2.5"
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              placeholder={`Direct ${activeAgent.name}...`}
              className="flex-1 bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/40 focus:border-[var(--sheikh-accent)] rounded-xl px-4 py-2.5 text-sm text-[var(--sheikh-text-strong)] outline-hidden"
            />
            <button
              type="submit"
              disabled={running || !promptInput.trim()}
              className="px-5 py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50 shrink-0"
            >
              {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
              <span>{running ? 'Executing...' : `Run ${activeAgent.name}`}</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {activeAgent.quickPrompts.map((qp) => (
              <button
                key={qp}
                type="button"
                onClick={() => {
                  setPromptInput(qp);
                  executeAgentTask(qp);
                }}
                className="text-[11px] px-2.5 py-1 rounded-md bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/50 text-[var(--sheikh-text)] hover:text-[var(--sheikh-accent)] transition-colors"
              >
                {qp}
              </button>
            ))}
          </div>
        </form>

        {/* Live Output Stage */}
        {running && (
          <div className="p-4 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 flex items-center gap-3 text-xs">
            <Loader2 size={16} className="text-[var(--sheikh-accent)] animate-spin shrink-0" />
            <span className="text-[var(--sheikh-text-strong)]">
              {activeAgent.name} is synthesizing live visual deliverables...
            </span>
          </div>
        )}

        {latestRun?.diagnostics && !running && (
          <div className="rounded-xl bg-[var(--sheikh-surface-solid)] border border-emerald-500/35 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sheikh-border)] pb-2.5">
              <div className="text-sm font-bold text-emerald-300">{latestRun.headline}</div>
              <span className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">{latestRun.timestamp}</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {latestRun.diagnostics.checks.map((chk) => (
                <div
                  key={chk.id}
                  className="p-3 rounded-lg bg-slate-950/65 border border-[var(--sheikh-border)] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{chk.name}</span>
                      <span
                        className={`text-[10px] font-mono uppercase ${
                          chk.status === 'healthy'
                            ? 'text-emerald-400'
                            : chk.status === 'warning' || chk.status === 'awaiting_credentials'
                            ? 'text-amber-300'
                            : 'text-rose-400'
                        }`}
                      >
                        {chk.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--sheikh-text-muted)]">{chk.detail}</div>
                    {chk.latencyMs !== undefined && (
                      <div className="text-[10px] font-mono text-[var(--sheikh-accent)]">{chk.latencyMs}ms</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

        {latestRun?.payload && !running && (
          <VisualResponseRenderer
            payload={latestRun.payload}
            onNavigate={onNavigate}
            onSaveToKnowledgeVault={onSaveToKnowledgeVault}
            onNotify={onNotify}
          />
        )}

        {!latestRun && !running && (
          <div className="p-6 rounded-xl bg-[var(--sheikh-surface-solid)]/60 border border-dashed border-[var(--sheikh-border)] text-center space-y-1.5">
            <Sparkles size={20} className="mx-auto text-[var(--sheikh-accent)]" />
            <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">
              {activeAgent.name} Ready for Live Execution
            </div>
            <p className="text-[11px] text-[var(--sheikh-text-muted)] max-w-md mx-auto">
              Run the default prompt or enter any directive above to render real visual outputs, charts, maps, runnable code, or verified research cards.
            </p>
          </div>
        )}

        {/* Per-Agent Task History */}
        {activeHistory.length > 1 && (
          <div className="pt-3 border-t border-[var(--sheikh-border)] space-y-2">
            <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--sheikh-text-muted)] flex items-center gap-1.5">
              <Clock size={12} />
              Recent {activeAgent.name} Runs ({activeHistory.length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {activeHistory.slice(1, 5).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setHistory((prev) => [item, ...prev.filter((r) => r.id !== item.id)]);
                  }}
                  className="p-2.5 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)]/45 text-left transition-colors"
                >
                  <div className="text-xs font-medium text-[var(--sheikh-text-strong)] truncate">{item.headline}</div>
                  <div className="text-[10px] font-mono text-[var(--sheikh-text-muted)] truncate mt-0.5">
                    {item.timestamp} · {item.prompt}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

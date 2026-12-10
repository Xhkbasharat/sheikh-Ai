import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  LayoutDashboard,
  MessageSquare,
  Mic,
  Sparkles,
  FileSpreadsheet,
  Code2,
  BarChart3,
  Bot,
  Monitor,
  Globe,
  CheckSquare,
  Zap,
  Database,
  BookOpen,
  Compass,
  Activity,
  ShieldCheck,
  Settings,
  Plus,
  X,
  CornerDownLeft,
  Youtube,
  Share2,
  HeartHandshake,
  Palette,
  Sun,
  UserCheck,
  Target,
  Radio,
  Mic2,
  Languages,
  Home,
  CalendarClock,
  Wallet,
  Briefcase,
  Sliders,
  Brain,
  Box,
  Layers,
  Wand2,
  Wrench,
  MapPin,
  Gamepad2,
} from 'lucide-react';
import { NavigationTab } from '../types/database';
import { THEME_PRESETS } from '../config/themes';
import { useTheme } from '../contexts/ThemeContext';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTab: (tab: NavigationTab) => void;
  onNewConversation: () => void;
  onToggleVoice: () => void;
}

interface PaletteItem {
  id: string;
  label: string;
  category: 'Navigation' | 'Quick Action' | 'Theme';
  shortcut?: string;
  icon: React.ReactNode;
  action: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  onSelectTab,
  onNewConversation,
  onToggleVoice,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { setThemePreset, toggleThemeMode, resetAppearance } = useTheme();

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const items: PaletteItem[] = [
    {
      id: 'act_new_chat',
      label: 'Start New Conversation',
      category: 'Quick Action',
      icon: <Plus size={15} />,
      action: () => {
        onNewConversation();
        onSelectTab('chat');
      },
    },
    {
      id: 'act_voice_toggle',
      label: 'Toggle Live Voice Core',
      category: 'Quick Action',
      shortcut: '⌘⇧V',
      icon: <Mic size={15} />,
      action: () => onToggleVoice(),
    },
    {
      id: 'act_toggle_mode',
      label: 'Toggle Light / Dark Mode',
      category: 'Quick Action',
      icon: <Sun size={15} />,
      action: () => toggleThemeMode(),
    },
    {
      id: 'act_reset_theme',
      label: 'Return to Default Appearance (Luxury Black Titanium)',
      category: 'Theme',
      icon: <Palette size={15} />,
      action: () => resetAppearance(),
    },
    { id: 'tab_command', label: 'AI Command Center', category: 'Navigation', shortcut: 'Alt+1', icon: <LayoutDashboard size={15} />, action: () => onSelectTab('command') },
    { id: 'tab_spatial_command', label: '3D Command Room (Living Avatar & Spatial HUD)', category: 'Navigation', icon: <Box size={15} />, action: () => onSelectTab('spatial_command') },
    { id: 'tab_maps_explorer', label: 'Google Maps Explorer (Places · Routes · Maps Grounding)', category: 'Navigation', icon: <MapPin size={15} />, action: () => onSelectTab('maps_explorer') },
    { id: 'tab_game_arena', label: '3D Game Arena (Orbital Sentinel Three.js Arcade)', category: 'Navigation', icon: <Gamepad2 size={15} />, action: () => onSelectTab('game_arena') },
    { id: 'tab_global_intelligence', label: 'Global Intelligence (Interactive 3D Globe & Live Feeds)', category: 'Navigation', icon: <Globe size={15} />, action: () => onSelectTab('global_intelligence') },
    { id: 'tab_knowledge_brain', label: 'Knowledge Brain (Interactive 3D Neural Network)', category: 'Navigation', icon: <Brain size={15} />, action: () => onSelectTab('knowledge_brain') },
    { id: 'tab_intelligence_hub', label: 'Agent & Module Hub (22 Modules · Deep Planner · Replay)', category: 'Navigation', icon: <Layers size={15} />, action: () => onSelectTab('intelligence_hub') },
    { id: 'tab_os_workbench', label: 'Personal OS Workbench (Notifications · Files · Visual Workflows · Replay)', category: 'Navigation', icon: <Layers size={15} />, action: () => onSelectTab('os_workbench') },
    { id: 'tab_creative_lab', label: 'AI Video Director & Creative Lab (Video · 3D · App Factory)', category: 'Navigation', icon: <Wand2 size={15} />, action: () => onSelectTab('creative_lab') },
    { id: 'tab_diagnostics_engine', label: 'Self-Diagnostics & Application Change Engine', category: 'Navigation', icon: <Wrench size={15} />, action: () => onSelectTab('diagnostics_engine') },
    { id: 'tab_master_control', label: 'Master Control Center (Self-Customization & 3D Studio)', category: 'Navigation', icon: <Sliders size={15} />, action: () => onSelectTab('master_control') },
    { id: 'tab_twin', label: 'AI Digital Twin (Profile & Pattern Learning)', category: 'Navigation', icon: <UserCheck size={15} />, action: () => onSelectTab('twin') },
    { id: 'tab_missions', label: 'Autonomous Project & Mission Control', category: 'Navigation', icon: <Target size={15} />, action: () => onSelectTab('missions') },
    { id: 'tab_liveintel', label: 'Live Intelligence Centre (Weather · HN · Wiki · Reddit)', category: 'Navigation', icon: <Radio size={15} />, action: () => onSelectTab('liveintel') },
    { id: 'tab_search', label: 'Universal Platform Search', category: 'Navigation', icon: <Search size={15} />, action: () => onSelectTab('search') },
    { id: 'tab_youtube', label: 'YouTube Intelligence', category: 'Navigation', icon: <Youtube size={15} />, action: () => onSelectTab('youtube') },
    { id: 'tab_social', label: 'Social Intelligence (Reddit · Facebook · Instagram)', category: 'Navigation', icon: <Share2 size={15} />, action: () => onSelectTab('social') },
    { id: 'tab_chat', label: 'AI Chat', category: 'Navigation', shortcut: 'Alt+2', icon: <MessageSquare size={15} />, action: () => onSelectTab('chat') },
    { id: 'tab_voice', label: 'Voice Studio', category: 'Navigation', shortcut: 'Alt+3', icon: <Mic size={15} />, action: () => onSelectTab('voice') },
    { id: 'tab_personality', label: 'AI Personality & Emotional Intelligence Studio', category: 'Navigation', icon: <HeartHandshake size={15} />, action: () => onSelectTab('personality') },
    { id: 'tab_appearance', label: 'Appearance & 8-Theme Studio', category: 'Navigation', icon: <Palette size={15} />, action: () => onSelectTab('appearance') },
    { id: 'tab_multimodal', label: 'Multimodal & Creative Studio (SVG · Decks · Copy)', category: 'Navigation', shortcut: 'Alt+4', icon: <Sparkles size={15} />, action: () => onSelectTab('multimodal') },
    { id: 'tab_documents', label: 'Document Intelligence', category: 'Navigation', shortcut: 'Alt+5', icon: <FileSpreadsheet size={15} />, action: () => onSelectTab('documents') },
    { id: 'tab_coding', label: 'Coding Studio', category: 'Navigation', shortcut: 'Alt+6', icon: <Code2 size={15} />, action: () => onSelectTab('coding') },
    { id: 'tab_data', label: 'Data Analysis', category: 'Navigation', shortcut: 'Alt+7', icon: <BarChart3 size={15} />, action: () => onSelectTab('data') },
    { id: 'tab_meetings', label: 'Meeting Intelligence & Transcription', category: 'Navigation', icon: <Mic2 size={15} />, action: () => onSelectTab('meetings') },
    { id: 'tab_translator', label: 'Universal Real-Time Translator', category: 'Navigation', icon: <Languages size={15} />, action: () => onSelectTab('translator') },
    { id: 'tab_agents', label: 'AI Agents Orchestrator (16 Specialists)', category: 'Navigation', shortcut: 'Alt+8', icon: <Bot size={15} />, action: () => onSelectTab('agents') },
    { id: 'tab_life', label: 'Personal Life & Schedule Manager', category: 'Navigation', icon: <CalendarClock size={15} />, action: () => onSelectTab('life') },
    { id: 'tab_finance', label: 'Personal Finance & Spend Intelligence', category: 'Navigation', icon: <Wallet size={15} />, action: () => onSelectTab('finance') },
    { id: 'tab_business', label: 'Business & Strategy Intelligence', category: 'Navigation', icon: <Briefcase size={15} />, action: () => onSelectTab('business') },
    { id: 'tab_smarthome', label: 'Smart Home & IoT Control (Home Assistant)', category: 'Navigation', icon: <Home size={15} />, action: () => onSelectTab('smarthome') },
    { id: 'tab_status', label: 'System Status, Feature Tracker & Observability', category: 'Navigation', shortcut: 'Alt+9', icon: <Activity size={15} />, action: () => onSelectTab('status') },
    { id: 'tab_computer', label: 'Computer Control (Browser)', category: 'Navigation', icon: <Monitor size={15} />, action: () => onSelectTab('computer') },
    { id: 'tab_connections', label: 'Connected Apps (Google Workspace & Meta)', category: 'Navigation', icon: <Globe size={15} />, action: () => onSelectTab('connections') },
    { id: 'tab_tasks', label: 'Task Manager', category: 'Navigation', icon: <CheckSquare size={15} />, action: () => onSelectTab('tasks') },
    { id: 'tab_automation', label: 'Automation & Reminders', category: 'Navigation', icon: <Zap size={15} />, action: () => onSelectTab('automation') },
    { id: 'tab_memory', label: 'Memory Vault', category: 'Navigation', icon: <Database size={15} />, action: () => onSelectTab('memory') },
    { id: 'tab_knowledge', label: 'Knowledge Vault (RAG & Graph)', category: 'Navigation', icon: <BookOpen size={15} />, action: () => onSelectTab('knowledge') },
    { id: 'tab_research', label: 'Research Engine', category: 'Navigation', icon: <Compass size={15} />, action: () => onSelectTab('research') },
    { id: 'tab_security', label: 'Security Center & Sessions', category: 'Navigation', icon: <ShieldCheck size={15} />, action: () => onSelectTab('security') },
    { id: 'tab_settings', label: 'System Settings & Account', category: 'Navigation', icon: <Settings size={15} />, action: () => onSelectTab('settings') },
    ...THEME_PRESETS.map((preset) => ({
      id: `theme_${preset.id}`,
      label: `Activate Theme: ${preset.name}`,
      category: 'Theme' as const,
      icon: <Palette size={15} />,
      action: () => setThemePreset(preset.id),
    })),
  ];

  const filtered = items.filter((item) =>
    item.label.toLowerCase().includes(query.trim().toLowerCase()) ||
    item.category.toLowerCase().includes(query.trim().toLowerCase())
  );

  const clampedIdx = Math.min(selectedIndex, Math.max(0, filtered.length - 1));

  const runItem = (item?: PaletteItem) => {
    if (!item) return;
    item.action();
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runItem(filtered[clampedIdx]);
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/75 backdrop-blur-xs" onClick={onClose}>
      <div
        className="w-full max-w-xl rounded-2xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--sheikh-border)]">
          <Search size={16} className="text-[var(--sheikh-accent)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Jump to workspace, search engine, or switch among 8 themes..."
            className="flex-1 bg-transparent text-sm text-[var(--sheikh-text-strong)] placeholder:text-[var(--sheikh-text-muted)] outline-hidden"
          />
          <button
            onClick={onClose}
            className="p-1 text-[var(--sheikh-text-muted)] hover:text-[var(--sheikh-text-strong)] rounded-md"
            aria-label="Close command palette"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs font-mono text-[var(--sheikh-text-muted)]">
              No matching command or module found.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === clampedIdx;
              return (
                <button
                  key={item.id}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => runItem(item)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-colors ${
                    active
                      ? 'bg-[var(--sheikh-accent)]/15 border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-text-strong)]'
                      : 'border border-transparent text-[var(--sheikh-text)] hover:bg-[var(--sheikh-accent)]/8'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className={active ? 'text-[var(--sheikh-accent)]' : 'text-[var(--sheikh-text-muted)]'}>{item.icon}</span>
                    <span className="font-medium">{item.label}</span>
                    <span className="text-[10px] font-mono text-[var(--sheikh-text-muted)]">{item.category}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.shortcut && (
                      <kbd className="px-1.5 py-0.5 rounded bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] text-[10px] font-mono text-[var(--sheikh-text-muted)]">
                        {item.shortcut}
                      </kbd>
                    )}
                    {active && <CornerDownLeft size={12} className="text-[var(--sheikh-accent)]" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--sheikh-border)] bg-[var(--sheikh-bg)] flex items-center justify-between text-[10px] font-mono text-[var(--sheikh-text-muted)]">
          <span>↑↓ Navigate · Enter Execute · Esc Close</span>
          <span>SHEIKH AI Command Palette</span>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Box,
  Brain,
  Briefcase,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Code2,
  Compass,
  Database,
  FileSpreadsheet,
  Film,
  FolderKanban,
  Gamepad2,
  Globe,
  HeartHandshake,
  Home,
  Languages,
  Layers,
  MapPin,
  MessageSquare,
  Mic,
  Mic2,
  Monitor,
  Palette,
  Plus,
  Radio,
  Search,
  Settings as SettingsIcon,
  Share2,
  ShieldCheck,
  Sliders,
  Sparkles,
  Target,
  UserCheck,
  Wallet,
  Wand2,
  Wrench,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import { Conversation, MasterControlState, NavigationTab } from '../types/database';
import { audioService } from '../services/audio';

interface SidebarProps {
  currentTab: NavigationTab;
  onSelectTab: (tab: NavigationTab) => void;
  conversations: Conversation[];
  activeConversationId: string;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenCommandPalette?: () => void;
  masterControlState?: MasterControlState;
  customAgentsCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewConversation,
  isMobileOpen,
  onCloseMobile,
  onOpenCommandPalette,
  masterControlState,
  customAgentsCount = 0,
}) => {
  const [showAllModules, setShowAllModules] = useState(false);

  useEffect(() => {
    if (!isMobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMobileOpen, onCloseMobile]);

  if (!isMobileOpen) return null;

  const disabledModules = new Set(masterControlState?.visual.disabledModules || []);
  const totalAgentCount = 20 + customAgentsCount;
  const customPages = masterControlState?.customPages || [];

  const coreWorkspaceItems: Array<{ id: NavigationTab; label: string; icon: React.ReactNode; badge?: string }> = [
    { id: 'command', label: 'AI Core Command', icon: <Sparkles size={16} /> },
    { id: 'media_hub', label: 'Media & Live Search', icon: <Film size={16} />, badge: 'LIVE' },
    { id: 'research', label: 'Research Lab', icon: <Compass size={16} /> },
    { id: 'creative_lab', label: 'Video & App Studio', icon: <Wand2 size={16} /> },
    { id: 'multimodal', label: 'Visual & Presentation Studio', icon: <Layers size={16} /> },
    { id: 'documents', label: 'Document Intelligence', icon: <FileSpreadsheet size={16} /> },
    { id: 'coding', label: 'Coding Studio', icon: <Code2 size={16} /> },
    { id: 'data', label: 'Data Analysis', icon: <BarChart3 size={16} /> },
    { id: 'global_intelligence', label: 'Global Intelligence', icon: <Globe size={16} />, badge: '3D' },
    { id: 'maps_explorer', label: 'Google Maps Explorer', icon: <MapPin size={16} /> },
    { id: 'business', label: 'Business Intelligence', icon: <Briefcase size={16} /> },
    { id: 'life', label: 'Personal Life & Schedule', icon: <CalendarClock size={16} /> },
    { id: 'os_workbench', label: 'Files & Workflows', icon: <Activity size={16} /> },
    { id: 'connections', label: 'Connectivity Center', icon: <Globe size={16} />, badge: 'HUB' },
    { id: 'agents', label: 'AI Agents', icon: <Bot size={16} />, badge: String(totalAgentCount) },
    { id: 'security', label: 'Security Center', icon: <ShieldCheck size={16} /> },
    { id: 'game_arena', label: '3D Game Arena', icon: <Gamepad2 size={16} />, badge: '3D' },
  ];
  const coreWorkspaces = coreWorkspaceItems.filter((item) => !disabledModules.has(item.id));

  const additionalWorkspaces: Array<{ id: NavigationTab; label: string; icon: React.ReactNode }> = [
    { id: 'chat', label: 'AI Chat', icon: <MessageSquare size={15} /> },
    { id: 'voice', label: 'Voice Studio', icon: <Mic size={15} /> },
    { id: 'search', label: 'Universal Search', icon: <Search size={15} /> },
    { id: 'spatial_command', label: '3D Command Room', icon: <Box size={15} /> },
    { id: 'knowledge_brain', label: 'Knowledge Brain 3D', icon: <Brain size={15} /> },
    { id: 'missions', label: 'Mission Control', icon: <Target size={15} /> },
    { id: 'intelligence_hub', label: 'Agent & Module Hub', icon: <Layers size={15} /> },
    { id: 'computer', label: 'Computer Intelligence', icon: <Monitor size={15} /> },
    { id: 'knowledge', label: 'Knowledge Vault', icon: <BookOpen size={15} /> },
    { id: 'memory', label: 'Memory Vault', icon: <Database size={15} /> },
    { id: 'tasks', label: 'Tasks Board', icon: <CheckSquare size={15} /> },
    { id: 'automation', label: 'Proactive Automation', icon: <Zap size={15} /> },
    { id: 'finance', label: 'Finance Intelligence', icon: <Wallet size={15} /> },
    { id: 'meetings', label: 'Meeting Intelligence', icon: <Mic2 size={15} /> },
    { id: 'translator', label: 'Universal Translator', icon: <Languages size={15} /> },
    { id: 'youtube', label: 'YouTube Intel', icon: <Youtube size={15} /> },
    { id: 'social', label: 'Social Intel', icon: <Share2 size={15} /> },
    { id: 'liveintel', label: 'Live Intelligence', icon: <Radio size={15} /> },
    { id: 'smarthome', label: 'Smart Home', icon: <Home size={15} /> },
    { id: 'twin', label: 'AI Digital Twin', icon: <UserCheck size={15} /> },
    { id: 'master_control', label: 'Master Control', icon: <Sliders size={15} /> },
    { id: 'personality', label: 'AI Personality', icon: <HeartHandshake size={15} /> },
    { id: 'appearance', label: 'Appearance Studio', icon: <Palette size={15} /> },
    { id: 'status', label: 'System Status', icon: <Activity size={15} /> },
    { id: 'diagnostics_engine', label: 'Diagnostics & Change', icon: <Wrench size={15} /> },
    { id: 'settings', label: 'Settings', icon: <SettingsIcon size={15} /> },
  ];

  const handleNavClick = (tab: NavigationTab) => {
    audioService.playClick();
    onSelectTab(tab);
    onCloseMobile();
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Subtle dark backdrop */}
      <div
        onClick={onCloseMobile}
        className="fixed inset-0 bg-[#01040c]/75 backdrop-blur-xs transition-opacity"
      />

      {/* Minimal Collapsible Slide-Over Drawer */}
      <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-[#040d1e] border-r border-sky-400/18 text-slate-200 flex flex-col shadow-[20px_0_60px_-15px_rgba(0,0,0,0.9)] select-none">
        <div className="h-14 px-4 border-b border-sky-400/12 flex items-center justify-between">
          <span className="text-xs font-semibold tracking-[0.16em] text-sky-200 uppercase">
            Workspaces
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close drawer"
          >
            <X size={16} />
          </button>
        </div>

        {onOpenCommandPalette && (
          <div className="px-3 pt-3">
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenCommandPalette();
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[#07152e] border border-sky-400/16 hover:border-sky-400/40 text-xs text-slate-300 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Search size={13} className="text-sky-400" />
                <span>Quick Jump</span>
              </span>
              <kbd className="text-[10px] font-mono text-slate-400">⌘K</kbd>
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          <div className="space-y-0.5">
            {coreWorkspaces.map((item) => {
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors ${
                    isActive
                      ? 'bg-sky-400/15 text-sky-200 border border-sky-400/30 font-medium'
                      : 'text-slate-300 hover:text-white hover:bg-sky-400/8 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={isActive ? 'text-sky-300' : 'text-slate-400'}>{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && (
                    <span className="text-[10px] font-mono text-sky-300/75">{item.badge}</span>
                  )}
                </button>
              );
            })}
          </div>

          {customPages.length > 0 && (
            <div className="pt-2 border-t border-sky-400/12 space-y-1">
              <div className="px-3 text-[10px] font-mono uppercase tracking-wider text-sky-300/70">
                Custom Workspaces
              </div>
              {customPages.map((pg) => {
                const targetTab = `custom:${pg.slug}` as NavigationTab;
                return (
                  <button
                    key={pg.slug}
                    type="button"
                    onClick={() => handleNavClick(targetTab)}
                    className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs text-slate-300 hover:text-white hover:bg-sky-400/8"
                  >
                    <FolderKanban size={15} className="text-sky-400 shrink-0" />
                    <span className="truncate">{pg.title}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Expandable All Additional Studios & Settings */}
          <div className="pt-2 border-t border-sky-400/12 space-y-1">
            <button
              type="button"
              onClick={() => setShowAllModules((prev) => !prev)}
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-[11px] font-medium text-slate-400 hover:text-sky-200 transition-colors"
            >
              <span>All Studios &amp; System ({additionalWorkspaces.length})</span>
              {showAllModules ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>

            {showAllModules && (
              <div className="space-y-0.5 pt-1">
                {additionalWorkspaces.map((item) => {
                  const isActive = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs transition-colors ${
                        isActive
                          ? 'bg-sky-400/15 text-sky-200 font-medium'
                          : 'text-slate-400 hover:text-white hover:bg-sky-400/8'
                      }`}
                    >
                      <span>{item.icon}</span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Conversations */}
          {conversations.length > 0 && (
            <div className="pt-2 border-t border-sky-400/12 space-y-1">
              <div className="flex items-center justify-between px-3">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  Recent Sessions
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onNewConversation();
                    onSelectTab('chat');
                    onCloseMobile();
                  }}
                  className="p-1 rounded hover:bg-sky-400/10 text-slate-400 hover:text-sky-300"
                  title="New Chat Session"
                >
                  <Plus size={13} />
                </button>
              </div>
              {conversations.slice(0, 4).map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    onSelectConversation(conv.id);
                    onSelectTab('chat');
                    onCloseMobile();
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-lg text-[11px] truncate block transition-colors ${
                    currentTab === 'chat' && activeConversationId === conv.id
                      ? 'text-sky-300 bg-sky-400/12'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-sky-400/8'
                  }`}
                >
                  {conv.title}
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};

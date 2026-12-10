import React from 'react';
import {
  Activity,
  Bell,
  Compass,
  Film,
  Home,
  Layers,
  LayoutGrid,
  Lock,
  LogIn,
  Maximize2,
  Menu,
  Minimize2,
  Monitor,
  Settings,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  AIExpressionMood,
  NavigationTab,
  SubsystemState,
  SystemNotification,
  SystemStatusReport,
  UserConfig,
} from '../types/database';
import { audioService } from '../services/audio';

export type RealConnectionBadgeState = 'Connected' | 'Checking' | 'Disconnected' | 'Not configured' | 'Error';

export function mapSubsystemToBadge(
  sub?: SubsystemState | null,
  loading?: boolean,
  fetchError?: boolean
): RealConnectionBadgeState {
  if (fetchError) return 'Error';
  if (loading && !sub) return 'Checking';
  if (!sub) return 'Disconnected';
  if (sub === 'online') return 'Connected';
  if (sub === 'unconfigured') return 'Not configured';
  if (sub === 'degraded') return 'Error';
  return 'Disconnected';
}

export function badgeStyleClass(badge: RealConnectionBadgeState): string {
  switch (badge) {
    case 'Connected':
      return 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200';
    case 'Checking':
      return 'bg-sky-500/15 border-sky-400/35 text-sky-200';
    case 'Not configured':
      return 'bg-amber-500/15 border-amber-400/40 text-amber-200';
    case 'Error':
      return 'bg-rose-500/15 border-rose-400/45 text-rose-200';
    case 'Disconnected':
    default:
      return 'bg-slate-800/70 border-slate-600/40 text-slate-300';
  }
}

interface TopNavItem {
  id: string;
  label: string;
  tab: NavigationTab;
  matchTabs: NavigationTab[];
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const TOP_NAV_ITEMS: TopNavItem[] = [
  { id: 'command', label: 'Command', tab: 'command', matchTabs: ['command'], icon: Home },
  {
    id: 'workspace',
    label: 'Workspace',
    tab: 'os_workbench',
    matchTabs: ['os_workbench', 'documents', 'chat', 'agents'],
    icon: LayoutGrid,
  },
  {
    id: 'projects',
    label: 'Projects',
    tab: 'tasks',
    matchTabs: ['tasks', 'coding', 'missions'],
    icon: Layers,
  },
  {
    id: 'devices',
    label: 'Devices',
    tab: 'connections',
    matchTabs: ['connections', 'status', 'phone_companion', 'camera_vision'],
    icon: Monitor,
  },
  {
    id: 'research',
    label: 'Research',
    tab: 'research',
    matchTabs: ['research', 'knowledge_brain', 'global_intelligence'],
    icon: Compass,
  },
  {
    id: 'studio',
    label: 'Studio',
    tab: 'creative_lab',
    matchTabs: ['creative_lab', 'media_hub', 'voice'],
    icon: Film,
  },
  {
    id: 'system',
    label: 'System',
    tab: 'master_control',
    matchTabs: ['master_control', 'security', 'settings'],
    icon: Activity,
  },
];

interface HeaderHUDProps {
  userConfig: UserConfig;
  notifications: SystemNotification[];
  onOpenNotifications: () => void;
  isListening?: boolean;
  onToggleVoice?: () => void;
  onToggleMobileMenu: () => void;
  isMobileMenuOpen: boolean;
  onNavigate: (tab: NavigationTab) => void;
  currentTab?: NavigationTab;
  authUser?: User | null;
  onSignIn?: () => void;
  pendingMemoryCount?: number;
  onOpenCommandPalette?: () => void;
  syncVersion?: number;
  isSyncingNow?: boolean;
  queuedSyncCount?: number;
  aiMood?: AIExpressionMood;
  systemStatus?: SystemStatusReport | null;
  systemStatusLoading?: boolean;
  systemStatusError?: boolean;
  activeWorkspaceLabel?: string | null;
  isWorkspaceExpanded?: boolean;
  onToggleWorkspaceExpand?: () => void;
  onCloseWorkspace?: () => void;
  isSystemLocked?: boolean;
  pendingUpdatesCount?: number;
  onOpenOwnerControl?: () => void;
  geminiOnline?: boolean;
  voicePipelineState?: string;
  isProcessing?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

export const HeaderHUD: React.FC<HeaderHUDProps> = ({
  userConfig,
  notifications,
  onOpenNotifications,
  isListening = false,
  onToggleMobileMenu,
  isMobileMenuOpen,
  onNavigate,
  currentTab = 'command',
  authUser,
  onSignIn,
  activeWorkspaceLabel = null,
  isWorkspaceExpanded = false,
  onToggleWorkspaceExpand,
  onCloseWorkspace,
  isSystemLocked = false,
  pendingUpdatesCount = 0,
  onOpenOwnerControl,
  geminiOnline,
  voicePipelineState,
  isProcessing = false,
  isFullscreen = false,
  onToggleFullscreen,
}) => {
  const unreadCount = notifications.filter((n) => !n.read).length;

  const currentSystemState = (() => {
    if (isSystemLocked) {
      return { label: 'Locked', dot: 'bg-amber-400', cls: 'border-amber-400/30 bg-[#0d1118] text-amber-200' };
    }
    if (voicePipelineState === 'ERROR') {
      return { label: 'Attention', dot: 'bg-rose-400', cls: 'border-rose-400/35 bg-[#120d11] text-rose-200' };
    }
    if (voicePipelineState === 'SPEAKING') {
      return { label: 'Speaking', dot: 'bg-sky-300 animate-pulse', cls: 'border-sky-300/35 bg-[#0c1118] text-sky-200' };
    }
    if (voicePipelineState === 'PROCESSING' || isProcessing) {
      return { label: 'Processing', dot: 'bg-[#d4b26a] animate-pulse', cls: 'border-[#d4b26a]/35 bg-[#0f1116] text-[#ebd29a]' };
    }
    if (
      voicePipelineState === 'LISTENING' ||
      voicePipelineState === 'SPEECH_DETECTED' ||
      voicePipelineState === 'TRANSCRIBING' ||
      isListening
    ) {
      return { label: 'Listening', dot: 'bg-cyan-400 animate-pulse', cls: 'border-cyan-400/35 bg-[#0b1219] text-cyan-200' };
    }
    return { label: 'Ready', dot: 'bg-emerald-400', cls: 'border-slate-400/22 bg-[#0c1017] text-slate-200' };
  })();

  const geminiBadge =
    geminiOnline === true
      ? { label: 'Gemini Online', dot: 'bg-emerald-400', cls: 'border-slate-400/22 bg-[#0c1017] text-slate-200' }
      : geminiOnline === false
      ? { label: 'Gemini Offline', dot: 'bg-rose-400', cls: 'border-rose-400/35 bg-[#120d11] text-rose-200' }
      : { label: 'Gemini Checking', dot: 'bg-sky-400 animate-pulse', cls: 'border-slate-400/22 bg-[#0c1017] text-slate-300' };

  return (
    <header className="h-14 border-b border-slate-400/15 bg-[#05070a]/95 px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-3 sticky top-0 z-30 select-none shrink-0">
      {/* Zone 1: Menu Drawer Toggle + SHEIKH AI Crown Brand */}
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        <button
          type="button"
          onClick={() => {
            audioService.playClick();
            onToggleMobileMenu();
          }}
          className="w-8 h-8 flex items-center justify-center rounded-xl text-slate-300 hover:text-slate-100 hover:bg-white/6 transition-colors shrink-0"
          aria-label="Toggle workspaces drawer"
          title="Workspaces & Settings"
        >
          {isMobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
        </button>

        <button
          type="button"
          onClick={() => {
            audioService.playClick();
            onNavigate('command');
          }}
          className="flex items-center gap-2.5 text-left group whitespace-nowrap shrink-0"
          title="Return to SHEIKH AI Command Center"
        >
          {/* Luxury Brushed Steel & Champagne Gold Crown Emblem */}
          <span className="w-8 h-8 rounded-xl bg-gradient-to-b from-[#161c26] to-[#0a0d13] border border-slate-400/28 group-hover:border-[#d4b26a]/55 flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors shrink-0">
            <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 text-[#d4b26a]" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 17h16l-1.5-8.5-4 3.5L12 5l-2.5 7-4-3.5L4 17z" />
              <path d="M6 20h12" />
            </svg>
          </span>
          <div className="leading-none">
            <div
              className="text-sm sm:text-[15px] font-bold tracking-[0.18em] text-slate-100 group-hover:text-white transition-colors whitespace-nowrap"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              SHEIKH AI
            </div>
            <div className="hidden sm:block text-[8px] tracking-[0.22em] text-slate-400 uppercase mt-0.5 font-medium">
              Executive Command System
            </div>
          </div>
        </button>
      </div>

      {/* Zone 2: Center Bridge Navigation (Single-row Desktop Nav) */}
      <nav aria-label="Primary Spaceship Bridge Navigation" className="hidden lg:flex items-center justify-center gap-0.5 xl:gap-2 min-w-0 flex-1">
        {TOP_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.matchTabs.includes(currentTab);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                audioService.playClick();
                onNavigate(item.tab);
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 px-2.5 xl:px-3.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'text-slate-100'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/4'
              }`}
            >
              <Icon size={14} className={active ? 'text-cyan-300' : 'text-slate-400'} />
              <span>{item.label}</span>
              {active && (
                <span
                  className="absolute bottom-0 inset-x-2.5 h-[1.5px] rounded-full bg-gradient-to-r from-cyan-400/75 via-sky-300/90 to-[#d4b26a]/85"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Compact Active Workspace Indicator on smaller viewports */}
      {activeWorkspaceLabel && (
        <div className="flex lg:hidden items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#0b0f16] border border-slate-400/22 min-w-0">
          <span className="text-xs font-medium text-slate-100 truncate max-w-[120px] sm:max-w-[200px]">
            {activeWorkspaceLabel}
          </span>
          {onToggleWorkspaceExpand && (
            <button
              type="button"
              onClick={onToggleWorkspaceExpand}
              className="p-0.5 rounded text-slate-400 hover:text-slate-100"
              title={isWorkspaceExpanded ? 'Standard layout' : 'Expand workspace'}
            >
              {isWorkspaceExpanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            </button>
          )}
          {onCloseWorkspace && (
            <button
              type="button"
              onClick={onCloseWorkspace}
              className="p-0.5 rounded text-slate-400 hover:text-white"
              title="Return to Command Center"
            >
              <X size={12} />
            </button>
          )}
        </div>
      )}

      {/* Zone 3: System State, Gemini Connection Status, Notifications, Compact Settings */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Current System State */}
        <button
          type="button"
          onClick={() => {
            audioService.playClick();
            onNavigate(isSystemLocked ? 'master_control' : 'status');
          }}
          data-top-system-state={currentSystemState.label}
          className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors hover:border-slate-300/35 ${currentSystemState.cls}`}
          title="Current AI Core System State"
        >
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${currentSystemState.dot}`} />
          <span>{currentSystemState.label}</span>
        </button>

        {/* Gemini Connection Status */}
        <button
          type="button"
          onClick={() => {
            audioService.playClick();
            onNavigate('status');
          }}
          data-top-gemini-status={geminiBadge.label}
          className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors hover:border-slate-300/35 ${geminiBadge.cls}`}
          title="Google Gemini Provider Status"
        >
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${geminiBadge.dot}`} />
          <span>{geminiBadge.label}</span>
        </button>

        {/* Notifications Bell */}
        <button
          type="button"
          onClick={() => {
            audioService.playClick();
            onOpenNotifications();
          }}
          className="relative w-8 h-8 flex items-center justify-center rounded-xl text-slate-300 hover:text-slate-100 hover:bg-white/6 transition-colors shrink-0"
          title="Notifications"
          aria-label="Open notifications"
        >
          <Bell size={16} />
          {unreadCount > 0 && (
            <span className="absolute top-0.5 right-0.5 min-w-[14px] h-3.5 px-1 rounded-full bg-[#d4b26a] text-slate-950 text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {/* Settings */}
        <button
          type="button"
          onClick={() => {
            audioService.playClick();
            onNavigate('settings');
          }}
          className="w-8 h-8 flex items-center justify-center rounded-xl text-slate-300 hover:text-slate-100 hover:bg-white/6 transition-colors shrink-0"
          title="Settings"
          aria-label="Open Settings"
        >
          <Settings size={16} />
        </button>

        {/* Master Owner Lock / Shield */}
        <button
          type="button"
          onClick={() => {
            audioService.playClick();
            if (onOpenOwnerControl) onOpenOwnerControl();
            else onNavigate('master_control');
          }}
          className={`relative w-8 h-8 flex items-center justify-center rounded-xl transition-colors shrink-0 ${
            isSystemLocked
              ? 'text-amber-300 bg-amber-500/12 border border-amber-400/30 hover:bg-amber-500/20'
              : 'text-slate-300 hover:text-slate-100 hover:bg-white/6'
          }`}
          title={isSystemLocked ? 'System Locked — Owner Control' : 'Master Owner Authority & Updates'}
          aria-label="Open Master Owner Authority"
        >
          {isSystemLocked ? <Lock size={15} /> : <ShieldCheck size={16} />}
          {pendingUpdatesCount > 0 && !isSystemLocked && (
            <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-cyan-400" />
          )}
        </button>

        {/* Account / Sign-In */}
        {authUser ? (
          <button
            type="button"
            onClick={() => {
              audioService.playClick();
              onNavigate('memory');
            }}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-400/22 bg-[#0c1017] hover:border-slate-300/40 text-xs text-slate-200 whitespace-nowrap shrink-0 transition-colors"
            title={`Signed in as ${authUser.email || authUser.displayName}`}
          >
            {authUser.photoURL ? (
              <img
                src={authUser.photoURL}
                alt={authUser.displayName || 'User'}
                referrerPolicy="no-referrer"
                className="w-4 h-4 rounded-full object-cover"
              />
            ) : (
              <UserCheck size={13} className="text-[#d4b26a]" />
            )}
            <span className="hidden xl:inline max-w-[80px] truncate">
              {authUser.displayName?.split(' ')[0] || userConfig.name}
            </span>
          </button>
        ) : (
          onSignIn && (
            <button
              type="button"
              onClick={() => {
                audioService.playClick();
                onSignIn();
              }}
              className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-xl border border-slate-400/22 bg-[#0c1017] hover:border-slate-300/40 text-[11px] text-slate-200 hover:text-white whitespace-nowrap shrink-0 transition-colors"
              title="Sign in with Google"
            >
              <LogIn size={12} />
              <span className="hidden xl:inline">Sign In</span>
            </button>
          )
        )}

        {/* Fullscreen / Expand Toggle */}
        {onToggleFullscreen && (
          <button
            type="button"
            onClick={() => {
              audioService.playClick();
              onToggleFullscreen();
            }}
            className="hidden sm:flex w-8 h-8 items-center justify-center rounded-xl text-slate-300 hover:text-slate-100 hover:bg-white/6 transition-colors shrink-0"
            title={isFullscreen ? 'Exit Full-Screen' : 'Enter Full-Screen'}
            aria-label={isFullscreen ? 'Exit Full-Screen' : 'Enter Full-Screen'}
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        )}
      </div>
    </header>
  );
};

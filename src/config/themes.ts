import type {
  AIExpressionMood,
  AppearanceSettings,
  ThemeMode,
  ThemePresetId,
  VoiceSpeakingStyle,
} from '../types/database';

export interface ThemePresetDefinition {
  id: ThemePresetId;
  name: string;
  tagline: string;
  darkAccent: string;
  lightAccent: string;
  secondaryAccent: string;
  swatchGradient: string;
  orbPrimaryRgb: string;
  orbSecondaryRgb: string;
  keywords: string[];
}

export const THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: 'luxury_black_titanium',
    name: 'Luxury Black Titanium',
    tagline: 'Precision anodized obsidian with crisp electric sky highlights.',
    darkAccent: '#38BDF8',
    lightAccent: '#0284C7',
    secondaryAccent: '#94A3B8',
    swatchGradient: 'linear-gradient(135deg, #06080D 0%, #1E293B 55%, #38BDF8 100%)',
    orbPrimaryRgb: '56, 189, 248',
    orbSecondaryRgb: '148, 163, 184',
    keywords: ['luxury black', 'titanium', 'black titanium', 'default', 'standard', 'reset appearance'],
  },
  {
    id: 'electric_blue_intelligence',
    name: 'Electric Blue Intelligence',
    tagline: 'High-luminance sapphire telemetry with cobalt atmospheric depth.',
    darkAccent: '#00E5FF',
    lightAccent: '#0369A1',
    secondaryAccent: '#3B82F6',
    swatchGradient: 'linear-gradient(135deg, #040914 0%, #0A2558 55%, #00E5FF 100%)',
    orbPrimaryRgb: '0, 229, 255',
    orbSecondaryRgb: '59, 130, 246',
    keywords: ['electric blue', 'blue theme', 'blue', 'cobalt', 'cyan blue'],
  },
  {
    id: 'platinum_silver',
    name: 'Platinum Silver',
    tagline: 'Brushed metallic graphite and crisp monochrome silver restraint.',
    darkAccent: '#E2E8F0',
    lightAccent: '#334155',
    secondaryAccent: '#94A3B8',
    swatchGradient: 'linear-gradient(135deg, #0B0D12 0%, #334155 55%, #E2E8F0 100%)',
    orbPrimaryRgb: '226, 232, 240',
    orbSecondaryRgb: '148, 163, 184',
    keywords: ['platinum', 'silver', 'metallic', 'chrome', 'monochrome'],
  },
  {
    id: 'cyberpunk_neon',
    name: 'Cyberpunk Neon',
    tagline: 'High-contrast ultraviolet twilight paired with neon cyan and crimson.',
    darkAccent: '#22D3EE',
    lightAccent: '#0891B2',
    secondaryAccent: '#F43F5E',
    swatchGradient: 'linear-gradient(135deg, #080612 0%, #3B0764 50%, #F43F5E 100%)',
    orbPrimaryRgb: '34, 211, 238',
    orbSecondaryRgb: '244, 63, 94',
    keywords: ['cyberpunk', 'neon', 'synthwave', 'vibrant'],
  },
  {
    id: 'deep_space',
    name: 'Deep Space',
    tagline: 'Orbital indigo void with starfield sapphire and indigo resonance.',
    darkAccent: '#60A5FA',
    lightAccent: '#1D4ED8',
    secondaryAccent: '#818CF8',
    swatchGradient: 'linear-gradient(135deg, #03050C 0%, #172554 55%, #818CF8 100%)',
    orbPrimaryRgb: '96, 165, 250',
    orbSecondaryRgb: '129, 140, 248',
    keywords: ['deep space', 'space', 'cosmic', 'orbital', 'astronomy'],
  },
  {
    id: 'minimal_professional',
    name: 'Minimal Professional',
    tagline: 'Architectural slate canvas with calm emerald executive clarity.',
    darkAccent: '#10B981',
    lightAccent: '#047857',
    secondaryAccent: '#94A3B8',
    swatchGradient: 'linear-gradient(135deg, #090A0D 0%, #1F2937 55%, #10B981 100%)',
    orbPrimaryRgb: '16, 185, 129',
    orbSecondaryRgb: '148, 163, 184',
    keywords: ['minimal', 'professional', 'executive clean', 'minimalist', 'calm green'],
  },
  {
    id: 'midnight_purple',
    name: 'Midnight Purple',
    tagline: 'Velvet obsidian violet accented with luminescent amethyst.',
    darkAccent: '#A855F7',
    lightAccent: '#7E22CE',
    secondaryAccent: '#38BDF8',
    swatchGradient: 'linear-gradient(135deg, #080512 0%, #3B0764 55%, #A855F7 100%)',
    orbPrimaryRgb: '168, 85, 247',
    orbSecondaryRgb: '56, 189, 248',
    keywords: ['midnight purple', 'purple', 'violet', 'amethyst'],
  },
  {
    id: 'holographic_interface',
    name: 'Holographic Interface',
    tagline: 'Translucent prism glass with teal-aqua spectral refraction.',
    darkAccent: '#2DD4BF',
    lightAccent: '#0D9488',
    secondaryAccent: '#38BDF8',
    swatchGradient: 'linear-gradient(135deg, #050910 0%, #134E4A 50%, #2DD4BF 100%)',
    orbPrimaryRgb: '45, 212, 191',
    orbSecondaryRgb: '56, 189, 248',
    keywords: ['holographic', 'futuristic', 'prism', 'holo', 'sci-fi'],
  },
];

export interface WallpaperPreset {
  id: string;
  name: string;
  description: string;
  cssBackground: string;
}

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  {
    id: 'none',
    name: 'Clean Canvas',
    description: 'Pure theme surface with optional ambient grid.',
    cssBackground: 'none',
  },
  {
    id: 'orbital_mesh',
    name: 'Orbital Horizon',
    description: 'Layered radial atmospheric gradient.',
    cssBackground:
      'radial-gradient(circle at 18% 15%, rgba(var(--sheikh-accent-rgb), 0.18), transparent 45%), radial-gradient(circle at 82% 80%, rgba(59, 130, 246, 0.14), transparent 50%)',
  },
  {
    id: 'prism_beam',
    name: 'Spectral Prism',
    description: 'Soft diagonal architectural light wash.',
    cssBackground:
      'linear-gradient(125deg, rgba(var(--sheikh-accent-rgb), 0.14) 0%, transparent 45%, rgba(168, 85, 247, 0.1) 100%)',
  },
  {
    id: 'titanium_lattice',
    name: 'Brushed Carbon',
    description: 'Fine directional carbon-weave texture.',
    cssBackground:
      'repeating-linear-gradient(45deg, rgba(var(--sheikh-accent-rgb), 0.03) 0px, rgba(var(--sheikh-accent-rgb), 0.03) 1px, transparent 1px, transparent 14px)',
  },
];

export const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  themePreset: 'luxury_black_titanium',
  mode: 'dark',
  accentColor: '#38BDF8',
  brightness: 100,
  visualIntensity: 70,
  animatedBackground: true,
  glassmorphism: true,
  reducedMotion: false,
  wallpaperId: 'orbital_mesh',
  customWallpaperUrl: '',
};

export interface AIExpressionMoodMeta {
  id: AIExpressionMood;
  label: string;
  summary: string;
  primaryRgb: string;
  secondaryRgb: string;
  pulseSpeed: number;
  sparkles: boolean;
  defaultStyle: VoiceSpeakingStyle;
  promptCue: string;
}

export const AI_EXPRESSION_MOODS: AIExpressionMoodMeta[] = [
  {
    id: 'happy',
    label: 'Happy',
    summary: 'Warm, upbeat, and welcoming energy for positive exchanges.',
    primaryRgb: '52, 211, 153',
    secondaryRgb: '56, 189, 248',
    pulseSpeed: 1.25,
    sparkles: true,
    defaultStyle: 'casual',
    promptCue: 'Respond with warm, upbeat clarity while remaining concise and helpful.',
  },
  {
    id: 'excited',
    label: 'Excited',
    summary: 'Energetic brilliance for breakthroughs, discoveries, and wins.',
    primaryRgb: '250, 204, 21',
    secondaryRgb: '34, 211, 238',
    pulseSpeed: 1.75,
    sparkles: true,
    defaultStyle: 'casual',
    promptCue: 'Express constructive enthusiasm and momentum around discoveries and milestones.',
  },
  {
    id: 'curious',
    label: 'Curious',
    summary: 'Inquisitive focus tuned for exploration and open research.',
    primaryRgb: '45, 212, 191',
    secondaryRgb: '129, 140, 248',
    pulseSpeed: 1.35,
    sparkles: false,
    defaultStyle: 'focused',
    promptCue: 'Ask incisive follow-ups and highlight intriguing threads across sources.',
  },
  {
    id: 'focused',
    label: 'Focused',
    summary: 'Laser-calibrated precision for deep analysis and complex tasks.',
    primaryRgb: '56, 189, 248',
    secondaryRgb: '37, 99, 235',
    pulseSpeed: 1.0,
    sparkles: false,
    defaultStyle: 'focused',
    promptCue: 'Keep answers structured, high-signal, and rigorously organized.',
  },
  {
    id: 'serious',
    label: 'Serious',
    summary: 'Measured, disciplined tone for security, compliance, and high-stakes decisions.',
    primaryRgb: '148, 163, 184',
    secondaryRgb: '56, 189, 248',
    pulseSpeed: 0.75,
    sparkles: false,
    defaultStyle: 'professional',
    promptCue: 'Adopt a steady, formal, security-conscious tone with zero fluff.',
  },
  {
    id: 'calm',
    label: 'Calm',
    summary: 'Unflappable, serene cadence built for clarity under pressure.',
    primaryRgb: '96, 165, 250',
    secondaryRgb: '167, 243, 208',
    pulseSpeed: 0.65,
    sparkles: false,
    defaultStyle: 'professional',
    promptCue: 'Maintain a composed, reassuring, unhurried cadence.',
  },
  {
    id: 'empathetic',
    label: 'Empathetic',
    summary: 'Supportive, respectful listening without overstepping honest AI boundaries.',
    primaryRgb: '244, 114, 182',
    secondaryRgb: '167, 139, 250',
    pulseSpeed: 0.72,
    sparkles: false,
    defaultStyle: 'casual',
    promptCue: 'Acknowledge the user perspective thoughtfully and supportively while remaining honest as an AI assistant.',
  },
  {
    id: 'confident',
    label: 'Confident',
    summary: 'Decisive executive poise backed by verified evidence.',
    primaryRgb: '34, 211, 238',
    secondaryRgb: '16, 185, 129',
    pulseSpeed: 1.15,
    sparkles: false,
    defaultStyle: 'professional',
    promptCue: 'Deliver clear, decisive recommendations grounded explicitly in verified data.',
  },
  {
    id: 'playful',
    label: 'Playful',
    summary: 'Light, inventive wit ideal for creative brainstorming.',
    primaryRgb: '192, 132, 252',
    secondaryRgb: '251, 146, 60',
    pulseSpeed: 1.5,
    sparkles: true,
    defaultStyle: 'casual',
    promptCue: 'Bring subtle wit and imaginative flair while keeping the core answer accurate.',
  },
  {
    id: 'thoughtful',
    label: 'Thoughtful',
    summary: 'Reflective synthesis weighing nuances, trade-offs, and second-order effects.',
    primaryRgb: '129, 140, 248',
    secondaryRgb: '56, 189, 248',
    pulseSpeed: 0.85,
    sparkles: false,
    defaultStyle: 'focused',
    promptCue: 'Weigh trade-offs carefully, examine assumptions, and present balanced reasoning.',
  },
  {
    id: 'concerned',
    label: 'Concerned',
    summary: 'Attentive caution when errors, risks, or policy boundaries arise.',
    primaryRgb: '245, 158, 11',
    secondaryRgb: '239, 68, 68',
    pulseSpeed: 1.1,
    sparkles: false,
    defaultStyle: 'professional',
    promptCue: 'Flag risks, errors, or missing preconditions transparently and propose concrete remediation steps.',
  },
  {
    id: 'celebratory',
    label: 'Celebratory',
    summary: 'Radiant completion pulse marking shipped milestones and saved research.',
    primaryRgb: '16, 185, 129',
    secondaryRgb: '250, 204, 21',
    pulseSpeed: 1.85,
    sparkles: true,
    defaultStyle: 'casual',
    promptCue: 'Highlight completed milestones clearly with celebratory momentum.',
  },
];

export function getThemePresetMeta(id?: ThemePresetId | string): ThemePresetDefinition {
  return THEME_PRESETS.find((t) => t.id === id) || THEME_PRESETS[0];
}

export function getMoodMeta(id?: AIExpressionMood | string): AIExpressionMoodMeta {
  return AI_EXPRESSION_MOODS.find((m) => m.id === id) || AI_EXPRESSION_MOODS.find((m) => m.id === 'focused')!;
}

export function parseVoiceAppearanceCommand(input: string): {
  matched: boolean;
  themePreset?: ThemePresetId;
  mode?: ThemeMode;
  resetToDefault?: boolean;
  mood?: AIExpressionMood;
  speakingStyle?: VoiceSpeakingStyle;
  accentColor?: string;
  visualIntensity?: number;
  visualIntensityDelta?: number;
  reducedMotion?: boolean;
  cinematic?: boolean;
  summary?: string;
} {
  const lower = input.toLowerCase().trim();
  const isAppearanceVerb =
    /\b(theme|appearance|mode|interface|look|visual|color|style|mood|voice|cinematic|animation|intensity|motion|command\s+center|glow|neon)\b/.test(lower) ||
    /\b(switch to|activate|make the interface|make the command center|return to default|enable|turn on|increase|decrease|boost|reduce|lower)\b/.test(lower);

  if (!isAppearanceVerb) {
    return { matched: false };
  }

  // Default reset check
  if (
    lower.includes('default appearance') ||
    lower.includes('reset appearance') ||
    lower.includes('default theme') ||
    lower.includes('luxury black')
  ) {
    const isLight = lower.includes('light mode') || lower.includes('day mode');
    return {
      matched: true,
      resetToDefault: !isLight && !lower.includes('luxury black'),
      themePreset: 'luxury_black_titanium',
      mode: isLight ? 'light' : 'dark',
      visualIntensity: 75,
      reducedMotion: false,
      summary: 'Activated Luxury Black Titanium appearance.',
    };
  }

  // Light / Dark mode check
  let mode: ThemeMode | undefined;
  if (lower.includes('light mode') || lower.includes('day mode') || lower.includes('bright mode')) {
    mode = 'light';
  } else if (lower.includes('dark mode') || lower.includes('night mode')) {
    mode = 'dark';
  }

  // Match 8 themes
  let matchedTheme: ThemePresetDefinition | undefined;
  for (const preset of THEME_PRESETS) {
    if (preset.keywords.some((k) => lower.includes(k))) {
      matchedTheme = preset;
      break;
    }
  }

  // Named color override when no full preset matched (e.g. "Change the theme to gold")
  let accentColor: string | undefined;
  if (!matchedTheme && /\b(theme|color|accent|glow)\b/.test(lower)) {
    for (const [colorName, hex] of Object.entries(NAMED_COLOR_HEX_MAP)) {
      if (new RegExp(`\\b${colorName}\\b`, 'i').test(lower)) {
        accentColor = hex;
        break;
      }
    }
  }

  // Cinematic mode directive ("Make the command center more cinematic")
  let cinematic = false;
  let visualIntensity: number | undefined;
  let visualIntensityDelta: number | undefined;
  let reducedMotion: boolean | undefined;

  if (/\b(more\s+cinematic|cinematic\s+mode|make\s+.*\s+cinematic|ultra\s+neon)\b/i.test(lower)) {
    cinematic = true;
    mode = 'dark';
    visualIntensity = 96;
    reducedMotion = false;
  }

  // Animation intensity directives ("Increase the animation intensity", "Decrease animation intensity")
  if (/\b(increase|boost|raise|maximize|higher|more)\b.*\b(animation|intensity|energy|particles|glow|motion)\b/i.test(lower)) {
    visualIntensityDelta = 25;
    reducedMotion = false;
  } else if (/\b(decrease|lower|calm|subtle|less)\b.*\b(animation|intensity|energy|particles|glow)\b/i.test(lower)) {
    visualIntensityDelta = -25;
  } else if (/\b(reduce\s+motion|reduced\s+motion|battery\s+saver|low\s+motion)\b/i.test(lower)) {
    reducedMotion = true;
    visualIntensity = 35;
  } else if (/\b(restore\s+motion|enable\s+animation|full\s+motion)\b/i.test(lower)) {
    reducedMotion = false;
    visualIntensity = 80;
  }

  // Match expressive mood if explicitly requested
  let matchedMood: AIExpressionMood | undefined;
  for (const moodMeta of AI_EXPRESSION_MOODS) {
    if (
      lower.includes(`mood ${moodMeta.id}`) ||
      lower.includes(`be ${moodMeta.id}`) ||
      lower.includes(`${moodMeta.id} mood`) ||
      lower.includes(`feel ${moodMeta.id}`)
    ) {
      matchedMood = moodMeta.id;
      break;
    }
  }

  let speakingStyle: VoiceSpeakingStyle | undefined;
  if (lower.includes('professional style') || lower.includes('professional voice')) speakingStyle = 'professional';
  else if (lower.includes('casual style') || lower.includes('casual voice')) speakingStyle = 'casual';
  else if (lower.includes('focused style') || lower.includes('focused voice')) speakingStyle = 'focused';

  if (
    !matchedTheme &&
    !accentColor &&
    !mode &&
    !matchedMood &&
    !speakingStyle &&
    !cinematic &&
    visualIntensity === undefined &&
    visualIntensityDelta === undefined &&
    reducedMotion === undefined
  ) {
    return { matched: false };
  }

  const parts: string[] = [];
  if (matchedTheme) parts.push(`Theme switched to ${matchedTheme.name}`);
  else if (accentColor) parts.push(`Accent color updated to ${accentColor}`);
  if (cinematic) parts.push('Cinematic 3D command center atmosphere enabled');
  if (visualIntensityDelta && visualIntensityDelta > 0) parts.push('Animation intensity increased');
  if (visualIntensityDelta && visualIntensityDelta < 0) parts.push('Animation intensity decreased');
  if (reducedMotion === true) parts.push('Reduced motion mode enabled');
  if (mode && !cinematic) parts.push(`${mode === 'light' ? 'Light' : 'Dark'} mode enabled`);
  if (matchedMood) parts.push(`Expression mood set to ${matchedMood}`);
  if (speakingStyle) parts.push(`Speaking style set to ${speakingStyle}`);

  return {
    matched: true,
    themePreset: matchedTheme?.id,
    accentColor,
    mode,
    mood: matchedMood,
    speakingStyle,
    visualIntensity,
    visualIntensityDelta,
    reducedMotion,
    cinematic,
    summary: parts.join('. ') + '.',
  };
}

export const NAMED_COLOR_HEX_MAP: Record<string, string> = {
  gold: '#FACC15',
  golden: '#FACC15',
  amber: '#F59E0B',
  emerald: '#10B981',
  green: '#10B981',
  cyan: '#00E5FF',
  'electric blue': '#00E5FF',
  blue: '#38BDF8',
  sapphire: '#3B82F6',
  crimson: '#F43F5E',
  red: '#EF4444',
  ruby: '#E11D48',
  purple: '#A855F7',
  violet: '#8B5CF6',
  amethyst: '#A855F7',
  pink: '#EC4899',
  rose: '#FB7185',
  platinum: '#E2E8F0',
  silver: '#CBD5E1',
  white: '#F8FAFC',
  teal: '#2DD4BF',
  orange: '#FB923C',
};

export function resolveNamedColorHex(text: string): string | null {
  const hexMatch = text.match(/#([0-9a-fA-F]{6})\b/);
  if (hexMatch) return `#${hexMatch[1].toUpperCase()}`;
  const lower = text.toLowerCase();
  const sortedKeys = Object.keys(NAMED_COLOR_HEX_MAP).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    if (new RegExp(`\\b${key}\\b`, 'i').test(lower)) {
      return NAMED_COLOR_HEX_MAP[key];
    }
  }
  return null;
}

export function getDefaultAvatarConfig(): import('../types/database').AvatarConfig {
  return {
    eyeColor: '#00E5FF',
    chassisFinish: 'black_titanium',
    characterStyle: 'cartoon_chibi',
    faceStyle: 'classic_cute',
    accessory: 'none',
    animationSpeed: 1.0,
    animationIntensity: 1.0,
    ringCount: 3,
    showParticles: true,
    showHoloPanels: true,
    showEnergyWaves: true,
    qualityPreset: 'auto',
    backgroundMode: 'nebula_grid',
    forcedState: null,
  };
}

export function getDefaultDashboardWidgets(): import('../types/database').DashboardWidgetConfig[] {
  return [
    { id: 'quick_actions', title: 'Quick Actions & Status', enabled: true, order: 0, size: 'compact' },
    { id: 'tasks', title: 'Active Tasks', enabled: true, order: 1, size: 'compact' },
    { id: 'agents', title: 'Specialist Agents', enabled: true, order: 2, size: 'compact' },
    { id: 'live_intel', title: 'Live Internet Intel', enabled: true, order: 3, size: 'compact' },
    { id: 'finance', title: 'Finance Snapshot', enabled: true, order: 4, size: 'compact' },
    { id: 'weather', title: 'Local Weather & Telemetry', enabled: false, order: 5, size: 'compact' },
    { id: 'calendar', title: 'Agenda & Reminders', enabled: false, order: 6, size: 'compact' },
    { id: 'habits', title: 'Habits & Life Goals', enabled: false, order: 7, size: 'compact' },
    { id: 'memory', title: 'Memory Core Highlights', enabled: false, order: 8, size: 'compact' },
    { id: 'research', title: 'Research Queue', enabled: false, order: 9, size: 'wide' },
  ];
}

export function getDefaultMasterControlState(): import('../types/database').MasterControlState {
  const now = new Date().toISOString();
  return {
    version: 1,
    personalization: {
      assistantName: 'SHEIKH AI',
      userTitle: 'Commander',
      personalityPreset: 'jarvis_executive',
      tone: 'jarvis',
      mood: 'focused',
      behaviorStyle: 'balanced',
      welcomeGreeting: 'Welcome back, Commander. All neural subsystems stand ready.',
      preferredLanguage: 'en',
    },
    visual: {
      themePreset: 'luxury_black_titanium',
      mode: 'dark',
      accentColor: '#38BDF8',
      buttonGlow: 'standard',
      panelStyle: 'titanium_glass',
      sidebarStyle: 'solid',
      holographicEnvironment: 'standard',
      layoutPreset: 'command_left',
      typographyScale: 'standard',
      reducedMotion: false,
      widgets: getDefaultDashboardWidgets(),
      disabledModules: [],
    },
    avatar: getDefaultAvatarConfig(),
    voice: {
      voiceEnabled: true,
      liveVoiceName: 'Charon',
      speakingStyle: 'professional',
      speechRate: 1.0,
      speechPitch: 1.0,
      outputVolume: 0.9,
      wakeWordEnabled: false,
      wakeWordPhrase: 'Hey Sheikh',
      autoSpeakResponse: true,
    },
    intelligence: {
      defaultModel: 'gemini-3.1-flash-lite',
      thinkingDepth: 'MEDIUM',
      searchGroundingEnabled: true,
      memoryLearningEnabled: true,
      agentCollaborationMode: 'multi_specialist',
      responseVerbosity: 'balanced',
      requireApprovalForAllWrites: false,
    },
    authority: {
      globalPaused: false,
      automationsDisabled: false,
      agentsPaused: false,
      externalConnectionsRevoked: false,
      requireApprovalOverride: false,
      lastKillSwitchAt: null,
      killSwitchReason: null,
    },
    customPages: [],
    updatedAt: now,
  };
}


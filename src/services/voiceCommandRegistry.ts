// Universal App, UI, Hardware & Connected-Device Voice Command Registry
// Central single source of truth for deterministic <10ms voice & command-bar actions.

import type { NavigationTab, VoiceLanguageCode } from '../types/database';

export type UniversalVoiceAction =
  | { type: 'stop_listening' }
  | { type: 'mute_audio' }
  | { type: 'unmute_audio' }
  | { type: 'repeat_last' }
  | { type: 'switch_language'; language: 'auto' | VoiceLanguageCode }
  | { type: 'navigate'; tab: NavigationTab; subMode?: string; prompt?: string; autoExecute?: boolean; announcement: string }
  | { type: 'close_settings'; announcement: string }
  | { type: 'open_device_controls'; announcement: string }
  | { type: 'set_cinema_mode'; enabled: boolean; announcement: string }
  | { type: 'set_fullscreen'; enabled: boolean; announcement: string }
  | { type: 'adjust_core_brightness'; delta?: number; absolute?: number; announcement: string }
  | { type: 'apply_appearance'; directive: string }
  | { type: 'open_camera'; prompt: string; announcement: string }
  | { type: 'toggle_gestures'; enabled: boolean; announcement: string }
  | { type: 'connect_phone'; announcement: string }
  | { type: 'check_phone_battery' }
  | { type: 'disconnect_phone' }
  | { type: 'find_phone' }
  | { type: 'show_connected_devices' }
  | { type: 'show_previous_task' }
  | { type: 'open_owner_control' }
  | { type: 'lock_system' }
  | { type: 'restart_system' }
  | { type: 'emergency_stop' }
  | {
      type: 'set_permission';
      permission: 'cameraAccess' | 'microphoneAccess' | 'notifications' | 'voiceNotifications' | 'automations';
      enabled: boolean;
      announcement: string;
    }
  | { type: 'open_update_center' }
  | { type: 'propose_update'; requestText: string }
  | { type: 'apply_approved_update' }
  | { type: 'undo_last_change' }
  | { type: 'show_system_activity' }
  | { type: 'authority_query'; query: string }
  | { type: 'change_personality'; directive: string }
  | { type: 'change_voice_style'; directive: string }
  | { type: 'memory_directive'; action: 'remember' | 'delete'; content: string }
  | { type: 'generate_daily_briefing'; announcement: string }
  | { type: 'recall_query'; question: string }
  | { type: 'check_environment'; city?: string }
  | { type: 'apply_adaptive_environment'; focusIntent: 'auto' | 'coding' | 'research' | 'night' | 'executive' }
  | { type: 'save_macro'; name: string; steps: string[] }
  | { type: 'run_macro'; nameOrId: string }
  | { type: 'reality_check'; prompt: string }
  | {
      type: 'earth_action';
      action: 'explore_location' | 'set_layer' | 'reset_global';
      query?: string;
      layer?: 'location' | 'weather' | 'earthquakes' | 'satellites' | 'news' | 'analytics' | 'timespace';
    };

export function matchUniversalVoiceCommand(rawInput: string): UniversalVoiceAction | null {
  const raw = String(rawInput || '').trim();
  if (!raw) return null;
  const lower = raw
    .toLowerCase()
    .replace(/^(?:hey\s+sheikh|sheikh\s+ai|sheikh|jarvis|ok\s+sheikh|please)\s*[,:]?\s*/i, '')
    .trim();

  if (!lower) return null;

  // 0. Master Owner Authority, Lock, Emergency Stop & Self-Update Voice Commands
  if (/^(lock\s+(sheikh\s+ai|the\s+system|system|assistant)|engage\s+system\s+lock)$/i.test(lower)) {
    return { type: 'lock_system' };
  }
  if (/^(restart\s+(sheikh\s+ai|the\s+system|system)|soft\s+restart)$/i.test(lower)) {
    return { type: 'restart_system' };
  }
  if (/^(stop\s+all\s+active\s+tasks|emergency\s+stop|halt\s+all\s+tasks|abort\s+all\s+tasks)$/i.test(lower)) {
    return { type: 'emergency_stop' };
  }
  if (/^(enter\s+owner\s+control(\s+mode)?|open\s+owner\s+control(\s+mode)?|open\s+master\s+(control|authority))$/i.test(lower)) {
    return { type: 'open_owner_control' };
  }
  if (/\b(show|check|open|view)\s+(my\s+)?(pending\s+updates|software\s+updates?|update\s+center|available\s+updates?)\b/i.test(lower)) {
    return { type: 'open_update_center' };
  }
  if (/^(?:prepare|create|stage|draft)\s+(?:an?\s+)?update(?:\s+for|\s+to)?\s+(.+)$/i.test(lower)) {
    return { type: 'propose_update', requestText: raw };
  }
  if (/^(apply(\s+the)?\s+approved\s+update|install(\s+the)?\s+approved\s+update|deploy(\s+the)?\s+approved\s+update)$/i.test(lower)) {
    return { type: 'apply_approved_update' };
  }
  if (/^(undo(\s+the)?\s+last\s+(change|update)|roll\s*back(\s+the)?\s+last\s+(change|update))$/i.test(lower)) {
    return { type: 'undo_last_change' };
  }
  if (/\b(show|view|open)\s+(recent\s+)?(system\s+activity|audit\s+log|activity\s+log)\b/i.test(lower)) {
    return { type: 'show_system_activity' };
  }
  if (
    /^(what\s+did\s+you\s+change|show\s+my\s+last\s+commands|what\s+updates\s+are\s+pending|which\s+permissions\s+are\s+enabled|what\s+permissions\s+are\s+active)\??$/i.test(
      lower
    )
  ) {
    return { type: 'authority_query', query: raw };
  }
  if (/\b(disable|revoke|turn\s+off|block)\s+(my\s+|the\s+)?camera(\s+access|\s+permission)?\b/i.test(lower)) {
    return {
      type: 'set_permission',
      permission: 'cameraAccess',
      enabled: false,
      announcement: 'Camera access disabled, Sir.',
    };
  }
  if (/\b(enable|allow|restore)\s+(my\s+|the\s+)?camera(\s+access|\s+permission)\b/i.test(lower)) {
    return {
      type: 'set_permission',
      permission: 'cameraAccess',
      enabled: true,
      announcement: 'Camera access enabled, Sir.',
    };
  }
  if (/\b(disable|revoke|turn\s+off|block)\s+(my\s+|the\s+)?mic(rophone)?(\s+access|\s+permission)\b/i.test(lower)) {
    return {
      type: 'set_permission',
      permission: 'microphoneAccess',
      enabled: false,
      announcement: 'Microphone permission disabled, Sir.',
    };
  }
  if (/\b(disable|mute|turn\s+off|silence)\s+(all\s+)?notifications\b/i.test(lower)) {
    return {
      type: 'set_permission',
      permission: 'notifications',
      enabled: false,
      announcement: 'Non-critical notifications muted, Sir.',
    };
  }
  if (/\b(enable|turn\s+on|unmute)\s+(all\s+)?notifications\b/i.test(lower)) {
    return {
      type: 'set_permission',
      permission: 'notifications',
      enabled: true,
      announcement: 'Notifications enabled, Sir.',
    };
  }
  if (/\b(speak|enable\s+voice)\s+notifications(\s+aloud)?\b/i.test(lower)) {
    return {
      type: 'set_permission',
      permission: 'voiceNotifications',
      enabled: true,
      announcement: 'Voice notification announcements enabled, Sir.',
    };
  }
  if (/\b(disable|stop)\s+voice\s+notifications\b/i.test(lower)) {
    return {
      type: 'set_permission',
      permission: 'voiceNotifications',
      enabled: false,
      announcement: 'Voice notification announcements disabled, Sir.',
    };
  }
  if (/^(change\s+(your\s+)?personality(\s+to)?\s+.+|be\s+more\s+(direct|executive|concise|tactical|professional))$/i.test(lower)) {
    return { type: 'change_personality', directive: raw };
  }
  if (/^(make\s+responses\s+shorter|speak\s+more\s+naturally|speak\s+faster|speak\s+slower)$/i.test(lower)) {
    return { type: 'change_voice_style', directive: raw };
  }
  if (/^remember\s+(?:this\s+preference|that)\s*[:,-]?\s*(.+)$/i.test(lower)) {
    return { type: 'memory_directive', action: 'remember', content: raw.replace(/^remember\s+(?:this\s+preference|that)\s*[:,-]?\s*/i, '').trim() };
  }
  if (/^(delete\s+that\s+memory|forget\s+that(\s+preference)?)$/i.test(lower)) {
    return { type: 'memory_directive', action: 'delete', content: raw };
  }

  // 1. Voice / Mic / Playback Controls
  if (/^(stop\s+listening|pause\s+listening|disable\s+mic|turn\s+off\s+(the\s+)?mic(rophone)?)$/i.test(lower)) {
    return { type: 'stop_listening' };
  }
  if (/^(mute(\s+(voice|audio|yourself))?|be\s+quiet|silence)$/i.test(lower)) {
    return { type: 'mute_audio' };
  }
  if (/^(unmute(\s+(voice|audio))?|turn\s+on\s+(the\s+)?voice)$/i.test(lower)) {
    return { type: 'unmute_audio' };
  }
  if (/^(repeat(\s+that)?|say\s+that\s+again|replay(\s+(that|last\s+response))?)$/i.test(lower)) {
    return { type: 'repeat_last' };
  }

  const langSwitchMatch = lower.match(
    /^(?:switch(?:\s+language)?\s+to|speak(?:\s+in)?|talk(?:\s+in)?|change\s+language\s+to)\s+(english|hindi|urdu|kashmiri|auto(?:\s*detect)?)$/i
  );
  if (langSwitchMatch) {
    const picked = langSwitchMatch[1].toLowerCase();
    const language: 'auto' | VoiceLanguageCode = picked.startsWith('hi')
      ? 'hi'
      : picked.startsWith('ur')
      ? 'ur'
      : picked.startsWith('ka')
      ? 'ks'
      : picked.startsWith('en')
      ? 'en'
      : 'auto';
    return { type: 'switch_language', language };
  }

  // 2. Cinema / Hide Everything / Show Panels Mode
  if (
    /\b(hide\s+(all\s+)?(the\s+)?(panels|ui|hud|interface|controls|menus|everything)|show\s+only\s+(the\s+)?(ai\s+)?core|pure\s+core\s+mode|cinema\s+mode|focus\s+on\s+(the\s+)?core)\b/i.test(
      lower
    )
  ) {
    return {
      type: 'set_cinema_mode',
      enabled: true,
      announcement: 'Hiding panels and focusing exclusively on the SHEIKH AI core.',
    };
  }
  if (
    /\b(show\s+(all\s+)?(the\s+)?(panels|ui|hud|interface|controls|menus|everything)|exit\s+(pure\s+core|cinema)\s+mode|restore\s+(the\s+)?(panels|interface|hud))\b/i.test(
      lower
    )
  ) {
    return {
      type: 'set_cinema_mode',
      enabled: false,
      announcement: 'Restoring Spaceship Bridge panels and interface controls.',
    };
  }

  // 3. Fullscreen Mode
  if (/\b(enter|enable|turn\s+on|go|switch\s+to)\s+full\s*-?\s*screen(\s+mode)?\b/i.test(lower)) {
    return {
      type: 'set_fullscreen',
      enabled: true,
      announcement: 'Entering full-screen Spaceship Bridge mode.',
    };
  }
  if (/\b(exit|leave|close|turn\s+off|disable)\s+full\s*-?\s*screen(\s+mode)?\b/i.test(lower)) {
    return {
      type: 'set_fullscreen',
      enabled: false,
      announcement: 'Exiting full-screen mode.',
    };
  }

  // 4. AI Core Brightness Controls
  if (
    /\b(make\s+(the\s+)?(ai\s+)?(core|orb|sphere)\s+brighter|increase\s+(the\s+)?(ai\s+)?(core|orb)\s+brightness|brighten\s+(the\s+)?(ai\s+)?core)\b/i.test(
      lower
    )
  ) {
    return {
      type: 'adjust_core_brightness',
      delta: 0.35,
      announcement: 'Increasing AI core luminosity.',
    };
  }
  if (
    /\b(make\s+(the\s+)?(ai\s+)?(core|orb|sphere)\s+dimmer|dim\s+(the\s+)?(ai\s+)?(core|orb)|decrease\s+(the\s+)?(ai\s+)?(core|orb)\s+brightness)\b/i.test(
      lower
    )
  ) {
    return {
      type: 'adjust_core_brightness',
      delta: -0.3,
      announcement: 'Dimming AI core luminosity.',
    };
  }
  if (/\breset\s+(the\s+)?(ai\s+)?(core|orb)\s+brightness\b/i.test(lower)) {
    return {
      type: 'adjust_core_brightness',
      absolute: 1.0,
      announcement: 'Reset AI core brightness to default calibration.',
    };
  }

  // 5. Return to Command Center / Close Settings
  if (
    /\b(return|go\s+back|back|navigate|go|open)\s+(to\s+)?(the\s+)?(main\s+)?(command\s+center|bridge|home(\s+screen)?|main\s+screen|ai\s+core)\b/i.test(
      lower
    ) ||
    /^(home|command\s+center|main\s+screen|close\s+panel|close\s+workspace)$/i.test(lower)
  ) {
    return {
      type: 'navigate',
      tab: 'command',
      announcement: 'Returned to the Spaceship Bridge command center, Sir.',
    };
  }
  if (/^close\s+settings$/i.test(lower)) {
    return {
      type: 'close_settings',
      announcement: 'Settings closed, Sir.',
    };
  }

  // 6. Hand Gesture Controls
  if (/\b(turn\s+on|enable|start|activate)\s+(hand\s+)?gesture(\s+control|s)?\b/i.test(lower)) {
    return {
      type: 'toggle_gestures',
      enabled: true,
      announcement: 'Activating local camera hand gesture control, Sir.',
    };
  }
  if (/\b(turn\s+off|disable|stop|deactivate)\s+(hand\s+)?gesture(\s+control|s)?\b/i.test(lower)) {
    return {
      type: 'toggle_gestures',
      enabled: false,
      announcement: 'Hand gesture control turned off and camera released, Sir.',
    };
  }

  // 7. Camera Control ("Open camera", "Open my camera", "Start webcam")
  if (
    /\b(open|start|launch|enable|turn\s+on|show)\s+(my\s+|the\s+)?(camera|webcam|live\s+camera)\b/i.test(lower) ||
    /\b(camera\s+kholo|कैमरा\s+खोलो|کیمرہ\s+کھولو)\b/i.test(raw)
  ) {
    return {
      type: 'open_camera',
      prompt: raw,
      announcement: 'Opening Camera Studio, Sir.',
    };
  }

  // 8. Android Phone Companion Commands (Connect, Battery, Disconnect, Find My Phone)
  if (/\b(disconnect|unpair|unlink|remove)\s+(my\s+|the\s+)?(android\s+)?phone\b/i.test(lower)) {
    return { type: 'disconnect_phone' };
  }
  if (/\b(check|what'?s|tell\s+me|get|show)\s+(my\s+|the\s+)?phone\s*(battery|charge|power)(\s+level|\s+percentage|\s+status)?\b/i.test(lower)) {
    return { type: 'check_phone_battery' };
  }
  if (/\b(find|ring|ping|locate)\s+(my\s+)?(android\s+)?phone\b/i.test(lower)) {
    return { type: 'find_phone' };
  }
  if (/\b(connect|pair|link|setup|open)\s+(my\s+|the\s+)?(android\s+)?phone(\s+companion)?\b/i.test(lower)) {
    return {
      type: 'connect_phone',
      announcement: 'Opening Android Phone Companion pairing, Sir.',
    };
  }
  if (/\b(show|check|view|open)\s+(my\s+)?connected\s+devices\b/i.test(lower)) {
    return { type: 'show_connected_devices' };
  }

  // 9. Previous Task Recall
  if (/\b(show|open|repeat|what\s+was|resume)\s+(my\s+)?(previous|last)\s+(task|command|action|request)\b/i.test(lower)) {
    return { type: 'show_previous_task' };
  }

  // 10. Specific Workspace Navigation (Settings, Voice, Personalization, History, Documents, Creative, Research, Status)
  if (/\b(open|show|go\s+to)\s+(my\s+)?device\s+settings\b/i.test(lower)) {
    return {
      type: 'open_device_controls',
      announcement: 'Opening device and camera controls, Sir.',
    };
  }
  if (/\b(open|show|go\s+to)\s+(my\s+)?voice\s+settings\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'voice',
      announcement: 'Opening Voice Studio, Sir.',
    };
  }
  if (/\b(open|show|go\s+to)\s+(my\s+)?(personalization|appearance|themes?)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'appearance',
      announcement: 'Opening Appearance Studio, Sir.',
    };
  }
  if (/\b(open|show|go\s+to)\s+(my\s+)?(history|past\s+conversations|chat\s+history)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'chat',
      announcement: 'Opening conversation history, Sir.',
    };
  }
  if (/\b(open|show|go\s+to)\s+(my\s+)?(system\s+status|diagnostics|health)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'status',
      announcement: 'Opening System Status, Sir.',
    };
  }
  if (/\b(create|make|start|new|open)\s+(a\s+|my\s+)?document(s|\s+studio)?\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'documents',
      subMode: 'create',
      prompt: raw,
      announcement: 'Opening Document Intelligence, Sir.',
    };
  }
  if (/\b(open|show|launch)\s+(my\s+)?(creative\s+studio|creative\s+lab|video\s+studio|media\s+studio)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'creative_lab',
      announcement: 'Opening Creative Studio, Sir.',
    };
  }
  if (/\b(open|show|go\s+to)\s+(the\s+|my\s+)?research(\s+lab|\s+workspace)?\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'research',
      subMode: 'deep_research',
      announcement: 'Opening Research Lab, Sir.',
    };
  }
  if (/\b(open|show|go\s+to)\s+(the\s+|my\s+)?settings\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'settings',
      announcement: 'Opening settings, Sir.',
    };
  }

  // 10b. Complete 25-Capability Voice Navigation & Execution Coverage
  if (/\b(give\s+me\s+(my\s+)?(daily|morning|executive)\s+briefing|generate\s+(my\s+)?(daily|executive)\s+briefing|morning\s+briefing|executive\s+briefing)\b/i.test(lower)) {
    return {
      type: 'generate_daily_briefing',
      announcement: 'Preparing your Daily Executive Briefing, Sir.',
    };
  }
  if (/^(?:recall|what\s+did\s+(?:we|i)\s+decide(?:\s+about)?|search\s+(?:my\s+)?recall\s+(?:for)?)\s+(.+)$/i.test(lower)) {
    return { type: 'recall_query', question: raw };
  }
  if (/\b(show|check|open|what\s+(?:are|is)\s+(?:my|the))\s+(?:predictive\s+(?:intelligence|insights|suggestions)|predictions|what\s+should\s+i\s+focus\s+on\s+next)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'intelligence_hub',
      subMode: 'predictive',
      announcement: 'Opening Predictive Personal Intelligence, Sir.',
    };
  }
  if (/\b(open|show|go\s+to)\s+(the\s+|my\s+)?(memory\s+vault|perfect\s+recall|memories)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'memory',
      announcement: 'Opening Perfect Recall & Memory Vault, Sir.',
    };
  }
  if (/\b(open|show|launch|inspect)\s+(the\s+|my\s+)?(computer\s+operator|workspace\s+operator|project\s+files|codebase\s+operator|browser\s+operator)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'computer',
      subMode: 'workspace',
      announcement: 'Opening Computer & Workspace Operator, Sir.',
    };
  }
  if (/\b(open|show|run)\s+(the\s+|my\s+)?(security\s+shield|security\s+center|security\s+scan)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'security',
      announcement: 'Opening Personal Security Shield, Sir.',
    };
  }
  if (/\b(open|show|launch)\s+(the\s+)?(world\s+(intelligence\s+)?globe|global\s+intelligence|world\s+map)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'global_intelligence',
      announcement: 'Opening World Intelligence Globe, Sir.',
    };
  }
  if (/\b(open|show|launch)\s+(the\s+|my\s+)?(project\s+command(\s+system)?|mission\s+control|missions)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'missions',
      announcement: 'Opening Project Command & Mission Control, Sir.',
    };
  }
  if (/\b(open|show|launch)\s+(the\s+|my\s+)?(self[\s-]+dev(elopment)?(\s+studio)?|extension\s+studio)\b/i.test(lower)) {
    return {
      type: 'open_update_center',
    };
  }
  if (/\b(what\s+is\s+(my|the)\s+environment|check\s+(the\s+)?(weather|environment)|environment\s+(status|intelligence))\b/i.test(lower)) {
    const cityMatch = lower.match(/\b(?:in|for)\s+([a-z\s]{2,32})$/i);
    return {
      type: 'check_environment',
      city: cityMatch ? cityMatch[1].trim() : undefined,
    };
  }
  if (/\b(open|show|go\s+to)\s+(my\s+|the\s+)?(smart\s+home|environment\s+intelligence|iot)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'smarthome',
      announcement: 'Opening Environment & Smart Home Control, Sir.',
    };
  }

  if (/\b(open|show|launch)\s+(the\s+|my\s+)?(universal\s+)?translator\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'translator',
      announcement: 'Opening Universal Translator, Sir.',
    };
  }
  if (/\b(open|show|go\s+to)\s+(my\s+|the\s+)?(financial\s+command(\s+center)?|finance(\s+tracker)?)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'finance',
      announcement: 'Opening Financial Command Center, Sir.',
    };
  }
  if (/\b(open|run|show|launch)\s+(a\s+|the\s+|my\s+)?(what[\s-]+if\s+simulation(\s+engine)?|scenario\s+(lab|simulation)|simulation\s+(lab|engine))\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'creative_lab',
      subMode: 'simulation',
      prompt: raw,
      announcement: 'Opening What-If Simulation Engine, Sir.',
    };
  }
  if (/\b(open|show|launch)\s+(my\s+|the\s+)?(meeting\s+intelligence|meetings)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'meetings',
      announcement: 'Opening Meeting Intelligence, Sir.',
    };
  }
  if (/\b(open|show|search|launch)\s+(my\s+|the\s+)?(universal\s+file(\s+intelligence)?|file\s+(hub|manager|intelligence)|os\s+workbench)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'os_workbench',
      subMode: 'files',
      announcement: 'Opening Universal File Intelligence Hub, Sir.',
    };
  }
  if (/\b(open|show|continue)\s+(my\s+|the\s+)?(background\s+(tasks?|continuity)|automations?)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'automation',
      announcement: 'Opening Background Task Continuity & Briefing Studio, Sir.',
    };
  }
  if (/\b(open|show|go\s+to)\s+(my\s+|the\s+)?(life\s+(manager|scheduler)|daily\s+schedule)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'life',
      announcement: 'Opening Intelligent Life Scheduler, Sir.',
    };
  }
  if (/\b(open|show|launch)\s+(the\s+)?(spatial\s+navigation|3d\s+command(\s+room)?|command\s+room)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'spatial_command',
      announcement: 'Opening Spatial Command Navigation, Sir.',
    };
  }
  if (/\b(open|show|launch)\s+(the\s+)?(knowledge\s+brain|maps?\s+explorer)\b/i.test(lower)) {
    const isMaps = /\bmaps?\b/i.test(lower);
    return {
      type: 'navigate',
      tab: isMaps ? 'maps_explorer' : 'knowledge_brain',
      announcement: isMaps ? 'Opening Spatial Maps Explorer, Sir.' : 'Opening 3D Knowledge Brain, Sir.',
    };
  }
  if (/\b(open|show|start)\s+(my\s+|a\s+)?(personal\s+)?learning(\s+(intelligence|track|studio))?\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'creative_lab',
      subMode: 'learning',
      prompt: raw,
      announcement: 'Opening Personal Learning Intelligence, Sir.',
    };
  }
  if (/\b(open|show|view)\s+(my\s+)?(personal\s+)?digital\s+twin\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'twin',
      announcement: 'Opening Personal Digital Twin, Sir.',
    };
  }
  if (/\b(enable\s+adaptive\s+(mode|environment)|adapt\s+(the\s+)?environment(?:\s+for\s+(coding|research|night|executive|focus))?)\b/i.test(lower)) {
    const focusIntent: 'auto' | 'coding' | 'research' | 'night' | 'executive' =
      /\bcoding|dev\b/i.test(lower)
        ? 'coding'
        : /\bresearch\b/i.test(lower)
          ? 'research'
          : /\bnight|calm\b/i.test(lower)
            ? 'night'
            : /\bexec|focus\b/i.test(lower)
              ? 'executive'
              : 'auto';
    return { type: 'apply_adaptive_environment', focusIntent };
  }

  // 11. Batch 3 Intelligence & Authority Voice Directives
  const saveMacroMatch = raw.match(/^(?:hey\s+sheikh[,\s]+)?(?:save|create)\s+(?:voice\s+)?macro\s+([^:]+):\s*(.+)$/i);
  if (saveMacroMatch) {
    const macroName = saveMacroMatch[1].trim();
    const steps = saveMacroMatch[2]
      .split(/\s*(?:,|;|->|\bthen\b)\s*/i)
      .map((s) => s.trim())
      .filter(Boolean);
    if (macroName && steps.length > 0) {
      return { type: 'save_macro', name: macroName, steps };
    }
  }
  const runMacroMatch = lower.match(/^(?:run|execute|trigger)\s+(?:voice\s+)?macro\s+(.+)$/i);
  if (runMacroMatch) {
    return { type: 'run_macro', nameOrId: runMacroMatch[1].trim() };
  }
  const realityMatch = lower.match(/^(?:reality\s+check|verify\s+claim|double\s+check\s+claim)\s+(.+)$/i);
  if (realityMatch) {
    return { type: 'reality_check', prompt: realityMatch[1].trim() };
  }
  if (/\b(open|show|launch)\s+(my\s+|the\s+)?(voice\s+macros?|parallel\s+(thinking|decision)|reality\s+check)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'intelligence_hub',
      subMode: 'macros_verify',
      announcement: 'Opening Voice Macros, Reality Check, and Parallel Decision Matrix, Sir.',
    };
  }
  if (/\b(open|show|launch)\s+(my\s+|the\s+)?(personal\s+expertise|opportunity\s+radar|information\s+radar|conversation[\s-]+to[\s-]+action)\b/i.test(lower)) {
    return {
      type: 'navigate',
      tab: 'intelligence_hub',
      subMode: 'expertise_radar',
      announcement: 'Opening Expertise Engine, Opportunity Radar, and Conversation-to-Action, Sir.',
    };
  }
  if (/\b(open|show|check)\s+(my\s+|the\s+)?(permission\s+radar|command\s+risk(\s+engine)?)\b/i.test(lower)) {
    return { type: 'open_owner_control' };
  }

  // 12. Theme / Appearance Voice Directives ("Change my theme to blue", "Switch to midnight purple")
  if (
    /\b(change\s+(my\s+|the\s+|your\s+)?(theme|appearance|color|design)|switch\s+(theme\s+)?to\s+(dark|light|blue|purple|violet|gold|platinum|neon|cyberpunk|holographic))\b/i.test(
      lower
    )
  ) {
    return {
      type: 'apply_appearance',
      directive: raw,
    };
  }

  // 13. Living Earth Intelligence Core Commands
  if (
    /^(?:return\s+to\s+global\s+view|zoom\s+out(?:\s+to\s+(?:full\s+)?earth|\s+to\s+global\s+view)?|reset\s+(?:the\s+)?earth(?:\s+view)?|show\s+(?:the\s+)?full\s+earth|global\s+overview)$/i.test(
      lower
    )
  ) {
    return { type: 'earth_action', action: 'reset_global' };
  }

  if (/\b(show|display|open|view)\s+(the\s+)?(global\s+weather|earth\s+weather|weather\s+(conditions|alerts)\s+on\s+earth|severe\s+weather\s+alerts)\b/i.test(lower)) {
    return { type: 'earth_action', action: 'set_layer', layer: 'weather' };
  }
  if (/\b(display|show|view|check)\s+(the\s+)?(earthquakes?|seismic\s+activity|natural\s+disasters?)\b/i.test(lower)) {
    return { type: 'earth_action', action: 'set_layer', layer: 'earthquakes' };
  }
  if (/\b(show|display|open|track)\s+(the\s+)?(available\s+)?(satellites?|satellite\s+tracking|orbital\s+tracking|iss|international\s+space\s+station)\b/i.test(lower)) {
    return { type: 'earth_action', action: 'set_layer', layer: 'satellites' };
  }
  if (/\b(show|display|open|explore)\s+(the\s+)?(world'?s?\s+time\s*zones?|global\s+time\s*zones?|time\s+and\s+space(\s+view)?|day\s+and\s+night\s+boundary|solar\s+terminator)\b/i.test(lower)) {
    return { type: 'earth_action', action: 'set_layer', layer: 'timespace' };
  }
  if (/\b(show|display|open)\s+(the\s+)?(global\s+news|world\s+news|news\s+on\s+earth)\b/i.test(lower)) {
    return { type: 'earth_action', action: 'set_layer', layer: 'news' };
  }
  if (/\b(show|open|display)\s+(the\s+)?global\s+analytics\b/i.test(lower)) {
    return { type: 'earth_action', action: 'set_layer', layer: 'analytics', query: raw };
  }
  if (/^compare\s+[a-z\s]{2,25}\s+(?:and|vs\.?|with)\s+[a-z\s]{2,25}(?:\s+analytics)?$/i.test(lower)) {
    return { type: 'earth_action', action: 'set_layer', layer: 'analytics', query: raw };
  }

  const earthPlaceMatch =
    lower.match(
      /^(?:show\s+me|take\s+me\s+to|fly\s+to|zoom\s+(?:in(?:to)?|to)|explore(?:\s+the)?|locate(?:\s+the)?|show\s+(?:the\s+)?location\s+of)\s+([a-z0-9\s,'-]{2,48})$/i
    ) ||
    lower.match(/^show\s+([a-z\s,'-]{2,36})'s\s+location$/i) ||
    lower.match(/^show\s+(india|japan|china|kashmir|srinagar|new york|london|tokyo|dubai|paris|europe|middle east|the middle east|asia|africa|australia|usa|united states|uk|united kingdom|saudi arabia|germany|france|pakistan|russia|ukraine|brazil|canada|singapore)$/i);

  if (earthPlaceMatch) {
    const candidate = earthPlaceMatch[1]
      .replace(/\s+(?:on\s+(?:the\s+)?(?:globe|earth|map))$/i, '')
      .trim();
    const nonPlaces =
      /\b(my|your|messages|email|inbox|tasks|calendar|notes|memories|memory|camera|battery|devices|settings|history|status|news|weather|earthquakes|satellites|analytics|joke|code|python|javascript|how|why|what|when|who|example|plan|story|poem|images?|photos?|photographs?|pictures?|pics?|wallpapers?|videos?|clips?|footage|music|songs?|audio|sounds?|map|maps|chart|graph|data|more|this|that|world\s+situation|security|agents?|missions?|research)\b/i;
    if (candidate && !nonPlaces.test(candidate)) {
      return { type: 'earth_action', action: 'explore_location', query: candidate };
    }
  }

  return null;
}

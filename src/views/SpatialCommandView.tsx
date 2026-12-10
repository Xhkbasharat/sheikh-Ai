import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  Cpu,
  Eye,
  Hand,
  Sliders,
  Sparkles,
  Sun,
  ArrowUpRight,
} from 'lucide-react';
import { CommandRoomController, type CameraPresetId } from '../components/three/CommandRoomScene';
import type {
  AIExpressionMood,
  AIOrbState,
  AvatarConfig,
  AvatarQualityPreset,
  NavigationTab,
  SpatialDataPoint,
  SpatialEnvironmentPreset,
} from '../types/database';

interface SpatialCommandViewProps {
  avatarConfig?: Partial<AvatarConfig>;
  orbState: AIOrbState;
  setOrbState: (s: AIOrbState) => void;
  aiMood: AIExpressionMood;
  audioLevel: number;
  isListening: boolean;
  onToggleVoice: () => void;
  tasksCount: number;
  agentsCount: number;
  memoriesCount: number;
  docsCount: number;
  onNavigate: (tab: NavigationTab) => void;
  onNotify: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

const ENV_PRESETS: Array<{ id: SpatialEnvironmentPreset; label: string }> = [
  { id: 'titanium_bridge', label: 'Titanium Bridge' },
  { id: 'space_observatory', label: 'Deep Space Observatory' },
  { id: 'royal_gold_sanctum', label: 'Royal Gold Sanctum' },
  { id: 'daylight_lab', label: 'Minimal Daylight Lab' },
];

const CAMERA_PRESETS: Array<{ id: CameraPresetId; label: string }> = [
  { id: 'overview', label: 'Bridge Overview' },
  { id: 'avatar_closeup', label: 'Avatar Focus' },
  { id: 'data_ring', label: '3D Data Ring' },
  { id: 'top_tactical', label: 'Top Tactical' },
];

const AVATAR_STATES: Array<{ id: AIOrbState; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'listening', label: 'Listening' },
  { id: 'thinking', label: 'Thinking' },
  { id: 'speaking', label: 'Speaking' },
  { id: 'happy', label: 'Happy' },
  { id: 'serious', label: 'Serious' },
  { id: 'excited', label: 'Excited' },
];

export const SpatialCommandView: React.FC<SpatialCommandViewProps> = ({
  avatarConfig,
  orbState,
  setOrbState,
  aiMood,
  audioLevel,
  isListening,
  onToggleVoice,
  tasksCount,
  agentsCount,
  memoriesCount,
  docsCount,
  onNavigate,
  onNotify,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<CommandRoomController | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const gestureTimerRef = useRef<number | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [envPreset, setEnvPreset] = useState<SpatialEnvironmentPreset>('titanium_bridge');
  const [quality, setQuality] = useState<AvatarQualityPreset>(avatarConfig?.qualityPreset || 'balanced');
  const [selectedPoint, setSelectedPoint] = useState<SpatialDataPoint | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<SpatialDataPoint | null>(null);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [gestureEnabled, setGestureEnabled] = useState(false);
  const [gestureStatus, setGestureStatus] = useState<string>('Off');

  const dataPoints = useMemo<SpatialDataPoint[]>(
    () => [
      {
        id: 'dp_tasks',
        label: 'Active Tasks',
        category: 'tasks',
        value: Math.max(1, tasksCount),
        maxValue: Math.max(12, tasksCount + 4),
        status: tasksCount > 6 ? 'attention' : 'active',
        detail: `${tasksCount} operational task items tracked in workspace.`,
        targetTab: 'tasks',
      },
      {
        id: 'dp_agents',
        label: 'Specialist Fleet',
        category: 'agents',
        value: agentsCount,
        maxValue: Math.max(24, agentsCount),
        status: 'active',
        detail: `${agentsCount} built-in + custom AI agents online.`,
        targetTab: 'agents',
      },
      {
        id: 'dp_memory',
        label: 'Memory Vault',
        category: 'memory',
        value: Math.max(1, memoriesCount),
        maxValue: Math.max(20, memoriesCount + 5),
        status: 'nominal',
        detail: `${memoriesCount} stored memory entries grounding reasoning.`,
        targetTab: 'memory',
      },
      {
        id: 'dp_docs',
        label: 'Knowledge Vault',
        category: 'missions',
        value: Math.max(1, docsCount),
        maxValue: Math.max(15, docsCount + 4),
        status: 'nominal',
        detail: `${docsCount} indexed documents and briefs available.`,
        targetTab: 'knowledge',
      },
      {
        id: 'dp_workflows',
        label: 'OS Workflows',
        category: 'workflows',
        value: 5,
        maxValue: 10,
        status: 'active',
        detail: 'Visual workflow automation & replay engine ready.',
        targetTab: 'os_workbench',
      },
      {
        id: 'dp_diag',
        label: 'System Health',
        category: 'diagnostics',
        value: 9,
        maxValue: 10,
        status: 'nominal',
        detail: 'Self-diagnostics & sandboxed change engine standing by.',
        targetTab: 'diagnostics_engine',
      },
    ],
    [tasksCount, agentsCount, memoriesCount, docsCount]
  );

  // Mount Three.js 3D Command Room once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ctrl = new CommandRoomController({
      container: el,
      avatarConfig,
      environment: envPreset,
      quality,
      dataPoints,
      onSelectDataPoint: (pt) => setSelectedPoint(pt),
      onHoverDataPoint: (pt) => setHoveredPoint(pt),
    });
    controllerRef.current = ctrl;
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Live prop sync without rebuilding WebGL context
  useEffect(() => {
    controllerRef.current?.applyEnvironment(envPreset);
  }, [envPreset]);

  useEffect(() => {
    controllerRef.current?.setQuality(quality);
  }, [quality]);

  useEffect(() => {
    controllerRef.current?.setAvatarState(orbState, aiMood, audioLevel);
  }, [orbState, aiMood, audioLevel]);

  useEffect(() => {
    controllerRef.current?.setDataPoints(dataPoints);
  }, [dataPoints]);

  // Keyboard navigation controls (Arrow keys / A / D / + / -)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        controllerRef.current?.nudgeOrbit(-0.14, 0);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        controllerRef.current?.nudgeOrbit(0.14, 0);
      } else if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') {
        controllerRef.current?.nudgeOrbit(0, -0.5);
      } else if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') {
        controllerRef.current?.nudgeOrbit(0, 0.5);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Optional Browser Webcam Motion-Gesture Control (graceful degradation)
  const stopCameraGestures = () => {
    if (gestureTimerRef.current) {
      window.clearInterval(gestureTimerRef.current);
      gestureTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    prevFrameRef.current = null;
    setGestureEnabled(false);
    setGestureStatus('Off');
  };

  useEffect(() => () => stopCameraGestures(), []);

  const toggleCameraGestures = async () => {
    if (gestureEnabled) {
      stopCameraGestures();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onNotify('Gesture Control', 'Camera API is unavailable in this browser. Use drag/pinch or WASD/Arrow keys.', 'info');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 96, height: 72 }, audio: false });
      streamRef.current = stream;
      const vid = videoRef.current;
      if (vid) {
        vid.srcObject = stream;
        await vid.play().catch(() => {});
      }
      const canvas = document.createElement('canvas');
      canvas.width = 48;
      canvas.height = 36;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      setGestureEnabled(true);
      setGestureStatus('Active — wave left/right to orbit');

      gestureTimerRef.current = window.setInterval(() => {
        if (!ctx || !videoRef.current || videoRef.current.readyState < 2) return;
        ctx.drawImage(videoRef.current, 0, 0, 48, 36);
        const frame = ctx.getImageData(0, 0, 48, 36).data;
        const prev = prevFrameRef.current;
        if (prev) {
          let leftMotion = 0;
          let rightMotion = 0;
          for (let y = 0; y < 36; y++) {
            for (let x = 0; x < 48; x++) {
              const i = (y * 48 + x) * 4;
              const diff = Math.abs(frame[i] - prev[i]) + Math.abs(frame[i + 1] - prev[i + 1]);
              if (diff > 55) {
                if (x < 24) leftMotion++;
                else rightMotion++;
              }
            }
          }
          if (leftMotion > rightMotion + 14) {
            controllerRef.current?.nudgeOrbit(-0.16, 0);
            setGestureStatus('Gesture: Orbit Left');
          } else if (rightMotion > leftMotion + 14) {
            controllerRef.current?.nudgeOrbit(0.16, 0);
            setGestureStatus('Gesture: Orbit Right');
          }
        }
        prevFrameRef.current = new Uint8ClampedArray(frame);
      }, 160);
    } catch {
      onNotify('Camera Permission Denied', 'Allow camera access for hand gestures, or use mouse drag & WASD keys.', 'info');
      stopCameraGestures();
    }
  };

  return (
    <div className="relative w-full h-[calc(100vh-116px)] min-h-[540px] rounded-2xl overflow-hidden border border-[var(--sheikh-border)] bg-[#050912]">
      {/* Dedicated WebGL 3D Viewport */}
      <div ref={containerRef} className="w-full h-full" aria-label="SHEIKH AI Interactive 3D Command Room" />

      {/* Hidden video element for optional motion gesture capture */}
      <video ref={videoRef} muted playsInline className="hidden" />

      {/* Top Left Minimal Floating Header (Opaque solid surface — zero backdrop-blur over WebGL) */}
      <div className="absolute top-4 left-4 z-10 flex items-center gap-3 px-3.5 py-2 rounded-xl bg-[#0B1120] border border-cyan-500/30 shadow-lg">
        <Compass size={16} className="text-cyan-400 shrink-0" />
        <div>
          <div className="text-xs font-semibold tracking-wide text-slate-100">3D COMMAND ROOM</div>
          <div className="text-[10px] font-mono text-slate-400">
            Drag to orbit · Scroll zoom · Click 3D towers · WASD keys
          </div>
        </div>
      </div>

      {/* Top Right Gesture Quick Action */}
      <div className="absolute top-4 right-4 z-10 flex items-center gap-2">

        <button
          type="button"
          onClick={toggleCameraGestures}
          className={`px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-colors ${
            gestureEnabled
              ? 'bg-amber-400 text-slate-950 border-amber-300 font-semibold'
              : 'bg-[#0B1120] text-slate-200 border-slate-700 hover:border-cyan-400'
          }`}
          title={gestureStatus}
        >
          <Hand size={14} />
          <span>{gestureEnabled ? 'Gestures On' : 'Gestures'}</span>
        </button>
      </div>

      {/* Hover Tooltip for 3D Data Pillars */}
      {hoveredPoint && (!selectedPoint || selectedPoint.id !== hoveredPoint.id) && (
        <div className="absolute top-16 left-4 z-10 px-3 py-1.5 rounded-lg bg-[#0B1120] border border-cyan-500/40 text-xs text-slate-100 pointer-events-none">
          <span className="font-semibold text-cyan-400">{hoveredPoint.label}:</span>{' '}
          <span className="font-mono tabular-nums">{hoveredPoint.value}</span> — Click to inspect
        </div>
      )}

      {/* Selected 3D Data Pillar Inspector Card */}
      {selectedPoint && (
        <div className="absolute top-16 right-4 z-10 w-72 rounded-xl bg-[#0B1120] border border-cyan-500/40 p-4 shadow-xl space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-cyan-400">{selectedPoint.category}</span>
            <button
              type="button"
              onClick={() => setSelectedPoint(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>
          <div className="text-sm font-semibold text-white">{selectedPoint.label}</div>
          <div className="text-2xl font-mono font-bold text-cyan-300 tabular-nums">
            {selectedPoint.value}{' '}
            <span className="text-xs font-normal text-slate-400">/ {selectedPoint.maxValue} scale</span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">{selectedPoint.detail}</p>
          <button
            type="button"
            onClick={() => onNavigate(selectedPoint.targetTab)}
            className="w-full mt-1 px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5"
          >
            <span>Open {selectedPoint.label} Module</span>
            <ArrowUpRight size={14} />
          </button>
        </div>
      )}

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div className="absolute bottom-4 left-4 right-4 z-10 flex flex-col items-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-5xl rounded-xl bg-[#0B1120] border border-slate-700/90 shadow-2xl">
          <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800">
            <div className="flex items-center gap-2 text-xs font-mono text-cyan-400">
              <Sliders size={13} />
              <span>SPATIAL BRIDGE CONTROLS</span>
              {gestureEnabled && <span className="text-amber-300 ml-2">· {gestureStatus}</span>}
            </div>
            <button
              type="button"
              onClick={() => setDockExpanded((v) => !v)}
              className="text-xs font-mono text-slate-300 hover:text-cyan-400 flex items-center gap-1"
            >
              <span>{dockExpanded ? 'Hide Dock' : 'Controls'}</span>
              {dockExpanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>
          </div>

          {dockExpanded && (
            <div className="p-3 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              {/* Camera Presets */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-slate-400">
                  <Camera size={12} className="text-cyan-400" />
                  <span>Camera Angle</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {CAMERA_PRESETS.map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => controllerRef.current?.goToCameraPreset(cam.id)}
                      className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400 text-slate-200 text-[11px] truncate"
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Environment & Lighting */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-slate-400">
                  <Sun size={12} className="text-amber-400" />
                  <span>Environment & Lighting</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ENV_PRESETS.map((env) => (
                    <button
                      key={env.id}
                      type="button"
                      onClick={() => setEnvPreset(env.id)}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] truncate ${
                        envPreset === env.id
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {env.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Avatar Expression & State */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-slate-400">
                  <Sparkles size={12} className="text-cyan-400" />
                  <span>Living Avatar State</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {AVATAR_STATES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setOrbState(st.id)}
                      className={`px-2 py-1 rounded-md border text-[11px] ${
                        orbState === st.id
                          ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-semibold'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Performance Quality */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-slate-400">
                  <Cpu size={12} className="text-cyan-400" />
                  <span>Render Quality</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['ultra', 'balanced', 'battery_saver'] as AvatarQualityPreset[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuality(q)}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] capitalize ${
                        quality === q
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {q === 'battery_saver' ? 'Eco' : q}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-0.5">
                  <span className="flex items-center gap-1">
                    <Eye size={11} />
                    <span>{dataPoints.length} live 3D telemetry nodes</span>
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

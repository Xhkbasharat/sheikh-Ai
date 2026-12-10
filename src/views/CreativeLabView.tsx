import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import JSZip from 'jszip';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Box,
  CheckCircle2,
  Code2,
  Download,
  Film,
  GitBranch,
  GraduationCap,
  LineChart as LineChartIcon,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { evolutionApi } from '../services/evolutionApi';
import { osModulesApi } from '../services/osModulesApi';
import { GeminiMediaStudioPanel } from '../components/GeminiMediaStudioPanel';
import type {
  GeneratedAppProject,
  LearningTrackRecord,
  Procedural3DBlueprint,
  SimulationReport,
  UniversalWorkspaceLaunch,
  VideoProductionProject,
  VisualDiagramPayload,
} from '../types/database';

interface CreativeLabViewProps {
  onNotify: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
  launchRequest?: UniversalWorkspaceLaunch | null;
  onResultReady?: (summary: string, title?: string) => void;
  onSpeakText?: (text: string) => void;
}

type CreativeTab = 'studio3d' | 'video' | 'app_factory' | 'simulation' | 'learning' | 'diagram';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const CreativeLabView: React.FC<CreativeLabViewProps> = ({
  onNotify,
  launchRequest,
  onResultReady,
  onSpeakText,
}) => {
  const [activeTab, setActiveTab] = useState<CreativeTab>('studio3d');
  const [busy, setBusy] = useState(false);

  // Visual Diagram & Interactive Explainer state
  const [diagramPrompt, setDiagramPrompt] = useState('');
  const [diagramKind, setDiagramKind] = useState<'auto' | 'mechanism' | 'flowchart' | 'mindmap' | 'comparison'>('auto');
  const [diagramData, setDiagramData] = useState<VisualDiagramPayload | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);
  const [playingSteps, setPlayingSteps] = useState<boolean>(false);

  // Stored creations
  const [blueprints, setBlueprints] = useState<Procedural3DBlueprint[]>([]);
  const [activeBp, setActiveBp] = useState<Procedural3DBlueprint | null>(null);
  const [prompt3D, setPrompt3D] = useState('');

  const [videos, setVideos] = useState<VideoProductionProject[]>([]);
  const [activeVideo, setActiveVideo] = useState<VideoProductionProject | null>(null);
  const [videoConcept, setVideoConcept] = useState('');
  const [renderingWebm, setRenderingWebm] = useState(false);
  const videoCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [apps, setApps] = useState<GeneratedAppProject[]>([]);
  const [activeApp, setActiveApp] = useState<GeneratedAppProject | null>(null);
  const [appPrompt, setAppPrompt] = useState('');

  const [simulations, setSimulations] = useState<SimulationReport[]>([]);
  const [activeSim, setActiveSim] = useState<SimulationReport | null>(null);
  const [simPrompt, setSimPrompt] = useState('');
  const [simGrowth, setSimGrowth] = useState(9);
  const [simBase, setSimBase] = useState(100);
  const [simVolatility, setSimVolatility] = useState(18);

  const [tracks, setTracks] = useState<LearningTrackRecord[]>([]);
  const [activeTrack, setActiveTrack] = useState<LearningTrackRecord | null>(null);
  const [learnTopic, setLearnTopic] = useState('');
  const [learnLevel, setLearnLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({});
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});

  // Three.js 3D Creation Studio refs
  const threeContainerRef = useRef<HTMLDivElement | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const lastLaunchIdRef = useRef<string | null>(null);

  useEffect(() => {
    evolutionApi
      .getCreativeBundle()
      .then((b) => {
        setBlueprints(b.blueprints3D || []);
        if (b.blueprints3D?.[0]) setActiveBp(b.blueprints3D[0]);
        setVideos(b.videos || []);
        if (b.videos?.[0]) setActiveVideo(b.videos[0]);
        setApps(b.apps || []);
        if (b.apps?.[0]) setActiveApp(b.apps[0]);
        setSimulations(b.simulations || []);
        if (b.simulations?.[0]) setActiveSim(b.simulations[0]);
        setTracks(b.learningTracks || []);
        if (b.learningTracks?.[0]) setActiveTrack(b.learningTracks[0]);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!launchRequest || launchRequest.workspace !== 'creative_lab') return;
    if (lastLaunchIdRef.current === launchRequest.id) return;
    lastLaunchIdRef.current = launchRequest.id;

    const validTabs: CreativeTab[] = ['studio3d', 'video', 'app_factory', 'simulation', 'learning', 'diagram'];
    const target: CreativeTab = validTabs.includes(launchRequest.subMode as CreativeTab)
      ? (launchRequest.subMode as CreativeTab)
      : 'video';
    setActiveTab(target);

    if (!launchRequest.prompt.trim()) return;

    if (target === 'diagram') {
      const requestedKind = String(launchRequest.extractedParams?.diagramKind || 'auto');
      setDiagramPrompt(launchRequest.prompt);
      if (
        requestedKind === 'mechanism' ||
        requestedKind === 'flowchart' ||
        requestedKind === 'mindmap' ||
        requestedKind === 'comparison'
      ) {
        setDiagramKind(requestedKind);
      } else {
        setDiagramKind('auto');
      }
      if (launchRequest.autoExecute) {
        setBusy(true);
        osModulesApi
          .generateVisualDiagram({
            prompt: launchRequest.prompt.trim(),
            kind: requestedKind === 'auto' ? undefined : requestedKind,
          })
          .then((res) => {
            setDiagramData(res.diagram);
            setActiveStepIdx(0);
            setSelectedNodeId(res.diagram.nodes[0]?.id || null);
            setPlayingSteps(true);
            onResultReady?.(res.diagram.summary || res.diagram.title, res.diagram.title);
            if (res.diagram.summary) onSpeakText?.(res.diagram.summary);
          })
          .catch((err: any) => onNotify('Visual Explainer Error', err?.message || 'Diagram generation failed.', 'alert'))
          .finally(() => setBusy(false));
      }
    } else if (target === 'video') {
      setVideoConcept(launchRequest.prompt);
      if (launchRequest.autoExecute) {
        setBusy(true);
        evolutionApi
          .generateVideoProject(launchRequest.prompt.trim())
          .then((res) => {
            setVideos((prev) => [res.project, ...prev]);
            setActiveVideo(res.project);
            onResultReady?.(`Generated ${res.project.scenes.length}-scene storyboard "${res.project.title}".`, res.project.title);
            onNotify('Storyboard Ready', `Generated ${res.project.scenes.length} cinematic scenes.`, 'success');
          })
          .catch((err: any) => onNotify('Video Studio Error', err?.message || 'Storyboard generation failed.', 'alert'))
          .finally(() => setBusy(false));
      }
    } else if (target === 'app_factory') {
      setAppPrompt(launchRequest.prompt);
      if (launchRequest.autoExecute) {
        setBusy(true);
        evolutionApi
          .generateAppProject(launchRequest.prompt.trim())
          .then((res) => {
            setApps((prev) => [res.project, ...prev]);
            setActiveApp(res.project);
            onResultReady?.(`Built live application "${res.project.title}" with ${res.project.files.length} files.`, res.project.title);
            onNotify('App Generated', `Built live preview for "${res.project.title}".`, 'success');
          })
          .catch((err: any) => onNotify('App Factory Error', err?.message || 'App build failed.', 'alert'))
          .finally(() => setBusy(false));
      }
    } else if (target === 'studio3d') {
      setPrompt3D(launchRequest.prompt);
      if (launchRequest.autoExecute) {
        setBusy(true);
        evolutionApi
          .generate3DBlueprint(launchRequest.prompt.trim())
          .then((res) => {
            setBlueprints((prev) => [res.blueprint, ...prev]);
            setActiveBp(res.blueprint);
            onResultReady?.(`Constructed 3D blueprint "${res.blueprint.title}".`, res.blueprint.title);
          })
          .catch((err: any) => onNotify('3D Studio Error', err?.message || 'Failed to build 3D model.', 'alert'))
          .finally(() => setBusy(false));
      }
    }
  }, [launchRequest?.id]);

  // Step-through animation timer for Interactive Visual Diagrams
  useEffect(() => {
    if (!playingSteps || !diagramData || diagramData.steps.length === 0) return;
    const timer = window.setInterval(() => {
      setActiveStepIdx((prev) => (prev + 1) % diagramData.steps.length);
    }, 2400);
    return () => window.clearInterval(timer);
  }, [playingSteps, diagramData]);

  // Mount live Three.js viewport whenever studio3d tab & blueprint are active
  useEffect(() => {
    if (activeTab !== 'studio3d') return;
    const container = threeContainerRef.current;
    if (!container) return;

    const width = Math.max(300, container.clientWidth || 640);
    const height = Math.max(300, container.clientHeight || 380);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const isSw = dbg ? /swiftshader|llvmpipe|software/i.test(String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')) : false;
    renderer.setPixelRatio(isSw ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060b16);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(3.4, 2.8, 4.4);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 1.0, 0);

    scene.add(new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 1.0));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(4, 7, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x00d4ff, 1.2);
    rim.position.set(-5, 4, -4);
    scene.add(rim);

    const grid = new THREE.GridHelper(10, 20, 0x00d4ff, 0x1e293b);
    scene.add(grid);

    const modelGroup = new THREE.Group();
    const parts = activeBp?.parts || [
      { id: 'd1', name: 'Base Pedestal', geometry: 'cylinder', position: [0, 0.15, 0], rotation: [0, 0, 0], scale: [1.4, 0.3, 1.4], color: '#111827', metalness: 0.85, roughness: 0.25 },
      { id: 'd2', name: 'Energy Ring', geometry: 'torus', position: [0, 0.36, 0], rotation: [Math.PI / 2, 0, 0], scale: [1.05, 1.05, 0.14], color: '#00d4ff', metalness: 0.3, roughness: 0.2, emissive: '#00d4ff', emissiveIntensity: 1.1 },
      { id: 'd3', name: 'Core Spire', geometry: 'octahedron', position: [0, 1.25, 0], rotation: [0, 0.4, 0], scale: [0.65, 0.95, 0.65], color: '#38bdf8', metalness: 0.4, roughness: 0.15, emissive: '#0284c7', emissiveIntensity: 0.8 },
      { id: 'd4', name: 'Gold Crown Cap', geometry: 'cone', position: [0, 2.2, 0], rotation: [0, 0, 0], scale: [0.28, 0.42, 0.28], color: '#eab308', metalness: 0.9, roughness: 0.2 },
    ];

    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];

    for (const part of parts) {
      let geo: THREE.BufferGeometry;
      switch (part.geometry) {
        case 'sphere': geo = new THREE.SphereGeometry(0.5, 24, 18); break;
        case 'cylinder': geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 24); break;
        case 'cone': geo = new THREE.ConeGeometry(0.5, 1, 24); break;
        case 'torus': geo = new THREE.TorusGeometry(0.5, 0.15, 14, 36); break;
        case 'octahedron': geo = new THREE.OctahedronGeometry(0.5, 0); break;
        case 'capsule': geo = new THREE.CapsuleGeometry(0.32, 0.6, 8, 16); break;
        default: geo = new THREE.BoxGeometry(1, 1, 1); break;
      }
      geos.push(geo);
      const mat = isSw
        ? new THREE.MeshPhongMaterial({
            color: part.color,
            emissive: part.emissive ? new THREE.Color(part.emissive) : new THREE.Color(0x000000),
            emissiveIntensity: part.emissiveIntensity || 0,
            shininess: Math.round((1 - part.roughness) * 90),
          })
        : new THREE.MeshStandardMaterial({
            color: part.color,
            metalness: part.metalness,
            roughness: part.roughness,
            emissive: part.emissive ? new THREE.Color(part.emissive) : new THREE.Color(0x000000),
            emissiveIntensity: part.emissiveIntensity || 0,
          });
      mats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = part.name;
      mesh.position.set(part.position[0], part.position[1], part.position[2]);
      mesh.rotation.set(part.rotation[0], part.rotation[1], part.rotation[2]);
      mesh.scale.set(part.scale[0], part.scale[1], part.scale[2]);
      modelGroup.add(mesh);
    }

    scene.add(modelGroup);
    modelGroupRef.current = modelGroup;

    let rafId = 0;
    let lastMs = 0;
    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const now = performance.now();
      if (isSw && now - lastMs < 100) return;
      modelGroup.rotation.y += 0.008;
      controls.update();
      renderer.render(scene, camera);
      lastMs = now;
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      controls.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [activeTab, activeBp]);

  const handleExportGLTF = () => {
    if (!modelGroupRef.current) return;
    const exporter = new GLTFExporter();
    exporter.parse(
      modelGroupRef.current,
      (res) => {
        const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'model/gltf+json' });
        triggerDownload(blob, `${(activeBp?.title || 'sheikh_3d_asset').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.gltf`);
        onNotify('GLTF Exported', 'Downloaded real Three.js .gltf 3D asset.', 'success');
      },
      () => onNotify('Export Error', 'GLTF export failed.', 'alert')
    );
  };

  const handleExportOBJ = () => {
    if (!modelGroupRef.current) return;
    const exporter = new OBJExporter();
    const objText = exporter.parse(modelGroupRef.current);
    triggerDownload(
      new Blob([objText], { type: 'text/plain' }),
      `${(activeBp?.title || 'sheikh_3d_asset').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.obj`
    );
    onNotify('OBJ Exported', 'Downloaded real Wavefront .obj 3D mesh.', 'success');
  };

  // Real browser Canvas + MediaRecorder WebM Video Renderer
  const handleRenderWebmVideo = async () => {
    const canvas = videoCanvasRef.current;
    if (!canvas || !activeVideo) return;
    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      onNotify('Unsupported Browser', 'MediaRecorder canvas capture is not supported in this browser.', 'alert');
      return;
    }

    setRenderingWebm(true);
    try {
      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm' });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
      });
      recorder.start();

      const ctx = canvas.getContext('2d')!;
      const scenes = activeVideo.scenes;
      const msPerScene = 1500; // crisp 1.5s preview reel per beat for fast interactive render
      const totalMs = scenes.length * msPerScene;
      const start = performance.now();

      await new Promise<void>((resolve) => {
        const drawFrame = () => {
          const elapsed = performance.now() - start;
          if (elapsed >= totalMs) {
            resolve();
            return;
          }
          const idx = Math.min(scenes.length - 1, Math.floor(elapsed / msPerScene));
          const localProgress = (elapsed % msPerScene) / msPerScene;
          const scene = scenes[idx];

          ctx.fillStyle = '#050912';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          // Kinetic orbital glow
          const grad = ctx.createRadialGradient(
            canvas.width * (0.3 + localProgress * 0.4),
            canvas.height * 0.45,
            20,
            canvas.width * 0.5,
            canvas.height * 0.5,
            canvas.width * 0.65
          );
          grad.addColorStop(0, `${scene.accentHex}55`);
          grad.addColorStop(1, '#05091200');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          // Subtle grid horizon
          ctx.strokeStyle = `${scene.accentHex}33`;
          ctx.lineWidth = 1;
          for (let x = 0; x < canvas.width; x += 64) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvas.height);
            ctx.stroke();
          }

          ctx.fillStyle = scene.accentHex;
          ctx.font = 'bold 14px monospace';
          ctx.fillText(`SCENE 0${scene.sceneNumber} · ${scene.cameraMovement.toUpperCase()}`, 40, 56);

          ctx.fillStyle = '#F8FAFC';
          ctx.font = 'bold 34px system-ui, sans-serif';
          ctx.fillText(scene.title.slice(0, 38), 40, 140);

          ctx.fillStyle = '#CBD5E1';
          ctx.font = '18px system-ui, sans-serif';
          ctx.fillText(scene.caption.slice(0, 62), 40, 185);

          ctx.fillStyle = '#94A3B8';
          ctx.font = '14px system-ui, sans-serif';
          ctx.fillText(scene.narration.slice(0, 76), 40, canvas.height - 64);

          // Progress bar
          ctx.fillStyle = '#1E293B';
          ctx.fillRect(40, canvas.height - 28, canvas.width - 80, 6);
          ctx.fillStyle = scene.accentHex;
          ctx.fillRect(40, canvas.height - 28, (canvas.width - 80) * (elapsed / totalMs), 6);

          requestAnimationFrame(drawFrame);
        };
        requestAnimationFrame(drawFrame);
      });

      recorder.stop();
      const blob = await donePromise;
      triggerDownload(blob, `${activeVideo.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.webm`);
      onNotify('WebM Video Rendered', `Exported real ${(blob.size / 1024).toFixed(0)} KB .webm video reel.`, 'success');
    } catch (err: any) {
      onNotify('Video Render Error', err?.message || 'Unable to record WebM stream.', 'alert');
    } finally {
      setRenderingWebm(false);
    }
  };

  const handleDownloadAppZip = async (project: GeneratedAppProject) => {
    const zip = new JSZip();
    for (const f of project.files) {
      zip.file(f.path, f.content);
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    triggerDownload(blob, `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.zip`);
    onNotify('ZIP Bundle Downloaded', `Exported ${project.files.length} files for "${project.title}".`, 'success');
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-14">
      <div className="border-b border-[var(--sheikh-border)] pb-4">
        <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-[var(--sheikh-accent)]">
          SHEIKH AI · Section D Creative Intelligence
        </div>
        <h1 className="text-2xl font-bold text-[var(--sheikh-text-strong)] tracking-tight mt-0.5">
          Creative Intelligence Lab
        </h1>
        <p className="text-xs text-[var(--sheikh-text-muted)] mt-1">
          3D Creation Studio (.gltf/.obj export), AI Video Production Studio (.webm renderer), App &amp; Website Factory (live sandbox + ZIP), Simulation Lab, and Personal Learning Intelligence.
        </p>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'studio3d' as CreativeTab, label: '3D Creation Studio', icon: <Box size={14} /> },
          { id: 'video' as CreativeTab, label: 'AI Video Studio', icon: <Film size={14} /> },
          { id: 'app_factory' as CreativeTab, label: 'App & Website Factory', icon: <Code2 size={14} /> },
          { id: 'diagram' as CreativeTab, label: 'Visual Diagrams & Explainer', icon: <GitBranch size={14} /> },
          { id: 'simulation' as CreativeTab, label: 'Simulation & Scenario Lab', icon: <LineChartIcon size={14} /> },
          { id: 'learning' as CreativeTab, label: 'Learning Intelligence', icon: <GraduationCap size={14} /> },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium border flex items-center gap-2 transition-colors ${
              activeTab === t.id
                ? 'bg-[var(--sheikh-accent)] text-slate-950 border-[var(--sheikh-accent)] font-semibold'
                : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text)] hover:border-[var(--sheikh-accent)]/50'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: 3D CREATION STUDIO */}
      {activeTab === 'studio3d' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Parametric 3D Asset Generator</div>
            <textarea
              rows={3}
              value={prompt3D}
              onChange={(e) => setPrompt3D(e.target.value)}
              placeholder="e.g., Futuristic luxury drone with twin rotors, titanium body, and glowing cyan sensor ring"
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={busy || !prompt3D.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await evolutionApi.generate3DBlueprint(prompt3D);
                  setBlueprints((prev) => [res.blueprint, ...prev]);
                  setActiveBp(res.blueprint);
                  setPrompt3D('');
                  onNotify('3D Model Built', `Constructed ${res.blueprint.parts.length}-part 3D assembly.`, 'success');
                } catch (err: any) {
                  onNotify('3D Generation Error', err?.message || 'Failed to build 3D blueprint.', 'alert');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              <span>Generate 3D Composite Model</span>
            </button>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--sheikh-border)]">
              <button
                type="button"
                onClick={handleExportGLTF}
                className="py-2 rounded-lg border border-[var(--sheikh-accent)]/50 text-[var(--sheikh-accent)] text-xs font-mono flex items-center justify-center gap-1"
              >
                <Download size={12} />
                <span>Export .GLTF</span>
              </button>
              <button
                type="button"
                onClick={handleExportOBJ}
                className="py-2 rounded-lg border border-[var(--sheikh-border)] text-xs font-mono flex items-center justify-center gap-1 hover:border-[var(--sheikh-accent)]"
              >
                <Download size={12} />
                <span>Export .OBJ</span>
              </button>
            </div>

            {blueprints.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[var(--sheikh-border)]">
                <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">Recent 3D Assets</div>
                {blueprints.slice(0, 5).map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => setActiveBp(bp)}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-xs ${
                      activeBp?.id === bp.id
                        ? 'border-[var(--sheikh-accent)] bg-[var(--sheikh-accent)]/12 text-[var(--sheikh-text-strong)]'
                        : 'border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)]'
                    }`}
                  >
                    {bp.title} ({bp.parts.length} parts)
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-2 titanium-panel p-4 rounded-2xl border border-[var(--sheikh-border)] space-y-3">
            <div className="flex items-center justify-between text-xs font-mono text-[var(--sheikh-accent)]">
              <span>{activeBp ? activeBp.title : 'SHEIKH AI Default Titanium Beacon'}</span>
              <span className="text-[var(--sheikh-text-muted)]">Drag to orbit · Scroll to zoom</span>
            </div>
            <div ref={threeContainerRef} className="w-full h-[380px] rounded-xl overflow-hidden border border-slate-800 bg-[#060b16]" />
            {activeBp && (
              <div className="text-xs text-[var(--sheikh-text-muted)]">{activeBp.description}</div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: AI VIDEO PRODUCTION STUDIO */}
      {activeTab === 'video' && (
        <div className="space-y-6">
          <GeminiMediaStudioPanel initialMode="video" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">AI Director &amp; WebM Renderer</div>
            <textarea
              rows={3}
              value={videoConcept}
              onChange={(e) => setVideoConcept(e.target.value)}
              placeholder="e.g., 20-second futuristic product reveal for SHEIKH AI Spatial Operating System"
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={busy || !videoConcept.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await evolutionApi.generateVideoProject(videoConcept);
                  setVideos((prev) => [res.project, ...prev]);
                  setActiveVideo(res.project);
                  setVideoConcept('');
                  onNotify('Storyboard Ready', `Generated ${res.project.scenes.length} cinematic scenes.`, 'success');
                } catch (err: any) {
                  onNotify('Video Studio Error', err?.message || 'Storyboard generation failed.', 'alert');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Film size={14} />}
              <span>Generate Video Storyboard</span>
            </button>
            <div className="p-3 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] text-[11px] text-[var(--sheikh-text-muted)] space-y-1">
              <div className="font-mono text-emerald-400">Local WebM Renderer: READY</div>
              <div className="font-mono text-amber-400">Cloud Veo (gemini-omni-1.2-flash): Awaiting Paid API Key</div>
            </div>
          </div>

          <div className="lg:col-span-2 titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            {!activeVideo ? (
              <div className="p-8 text-center text-xs text-[var(--sheikh-text-muted)]">
                Enter a video concept to generate a director script, scene breakdown, and downloadable `.webm` motion reel.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">{activeVideo.title}</h3>
                    <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)]">
                      {activeVideo.scenes.length} scenes · {activeVideo.totalDurationSec}s script · {activeVideo.aspectRatio}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={renderingWebm}
                    onClick={handleRenderWebmVideo}
                    className="px-4 py-2 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center gap-1.5"
                  >
                    {renderingWebm ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                    <span>{renderingWebm ? 'Rendering WebM...' : 'Render & Download .WebM'}</span>
                  </button>
                </div>

                <canvas
                  ref={videoCanvasRef}
                  width={720}
                  height={360}
                  className="w-full rounded-xl border border-slate-800 bg-[#050912]"
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {activeVideo.scenes.map((sc) => (
                    <div key={sc.sceneNumber} className="p-3 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span style={{ color: sc.accentHex }}>SCENE 0{sc.sceneNumber} · {sc.durationSec}s</span>
                        <span className="text-[var(--sheikh-text-muted)]">{sc.cameraMovement}</span>
                      </div>
                      <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{sc.title}</div>
                      <div className="text-[11px] text-[var(--sheikh-text-muted)]">{sc.visualDirection}</div>
                      <div className="text-[11px] text-[var(--sheikh-text)] italic">&ldquo;{sc.narration}&rdquo;</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
          </div>
        </div>
      )}

      {/* TAB 3: APP & WEBSITE FACTORY */}
      {activeTab === 'app_factory' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">App &amp; Website Factory</div>
            <textarea
              rows={4}
              value={appPrompt}
              onChange={(e) => setAppPrompt(e.target.value)}
              placeholder="e.g., Executive habit & KPI tracker with interactive charts and quick entry form"
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={busy || !appPrompt.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await evolutionApi.generateAppProject(appPrompt);
                  setApps((prev) => [res.project, ...prev]);
                  setActiveApp(res.project);
                  setAppPrompt('');
                  onNotify('App Generated', `Built live preview & downloadable ZIP for "${res.project.title}".`, 'success');
                } catch (err: any) {
                  onNotify('App Factory Error', err?.message || 'Build failed.', 'alert');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Code2 size={14} />}
              <span>Generate Live Web App</span>
            </button>
            {activeApp && (
              <button
                type="button"
                onClick={() => handleDownloadAppZip(activeApp)}
                className="w-full py-2 rounded-xl border border-[var(--sheikh-accent)] text-[var(--sheikh-accent)] text-xs font-mono flex items-center justify-center gap-1.5"
              >
                <Download size={13} />
                <span>Download Source Bundle (.ZIP)</span>
              </button>
            )}
          </div>

          <div className="lg:col-span-2 titanium-panel p-4 rounded-2xl border border-[var(--sheikh-border)] space-y-3">
            {!activeApp ? (
              <div className="p-8 text-center text-xs text-[var(--sheikh-text-muted)]">
                Describe any website or utility app to render a live sandboxed preview and export the source ZIP.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{activeApp.title}</span>
                  <span className="text-[10px] font-mono text-[var(--sheikh-accent)]">Sandboxed Live Preview · {activeApp.modelUsed}</span>
                </div>
                <iframe
                  title={activeApp.title}
                  sandbox="allow-scripts"
                  srcDoc={activeApp.htmlPreview}
                  className="w-full h-[430px] rounded-xl border border-slate-700 bg-slate-950"
                />
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SIMULATION & SCENARIO LAB */}
      {activeTab === 'simulation' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">What-If Scenario Parameters</div>
            <textarea
              rows={3}
              value={simPrompt}
              onChange={(e) => setSimPrompt(e.target.value)}
              placeholder="e.g., Model 6-quarter SaaS MRR trajectory if we expand into enterprise AI tiers"
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            />
            <div className="space-y-2 text-xs">
              <label className="flex justify-between font-mono">
                <span>Starting Baseline</span>
                <span className="text-[var(--sheikh-accent)] tabular-nums">{simBase}</span>
              </label>
              <input type="range" min={10} max={1000} step={10} value={simBase} onChange={(e) => setSimBase(Number(e.target.value))} className="w-full" />

              <label className="flex justify-between font-mono">
                <span>Growth Rate / Period</span>
                <span className="text-[var(--sheikh-accent)] tabular-nums">{simGrowth}%</span>
              </label>
              <input type="range" min={-10} max={35} value={simGrowth} onChange={(e) => setSimGrowth(Number(e.target.value))} className="w-full" />

              <label className="flex justify-between font-mono">
                <span>Volatility Band</span>
                <span className="text-[var(--sheikh-accent)] tabular-nums">±{simVolatility}%</span>
              </label>
              <input type="range" min={5} max={45} value={simVolatility} onChange={(e) => setSimVolatility(Number(e.target.value))} className="w-full" />
            </div>
            <button
              type="button"
              disabled={busy || !simPrompt.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await evolutionApi.runSimulation({
                    scenarioPrompt: simPrompt,
                    variables: [
                      { name: 'Starting Baseline', value: simBase, unit: 'index' },
                      { name: 'Growth Rate', value: simGrowth, unit: '%' },
                      { name: 'Volatility Band', value: simVolatility, unit: '%' },
                    ],
                    horizonPeriods: 8,
                  });
                  setSimulations((prev) => [res.report, ...prev]);
                  setActiveSim(res.report);
                  onNotify('Simulation Complete', `Modeled ${res.report.timeline.length} periods.`, 'success');
                } catch (err: any) {
                  onNotify('Simulation Error', err?.message || 'Simulation failed.', 'alert');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <LineChartIcon size={14} />}
              <span>Run Scenario Simulation</span>
            </button>
          </div>

          <div className="lg:col-span-2 titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            {!activeSim ? (
              <div className="p-8 text-center text-xs text-[var(--sheikh-text-muted)]">
                Configure scenario variables and run a multi-band Baseline / Optimistic / Conservative forecast.
              </div>
            ) : (
              <>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--sheikh-text-strong)]">{activeSim.title}</h3>
                  <p className="text-xs text-[var(--sheikh-text-muted)] mt-1">{activeSim.summary}</p>
                </div>
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={activeSim.timeline}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="period" stroke="#94a3b8" fontSize={11} />
                      <YAxis stroke="#94a3b8" fontSize={11} />
                      <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                      <Legend />
                      <Line type="monotone" dataKey="optimistic" stroke="#10b981" strokeWidth={2} name="Optimistic" />
                      <Line type="monotone" dataKey="baseline" stroke="#00d4ff" strokeWidth={2.5} name="Baseline" />
                      <Line type="monotone" dataKey="conservative" stroke="#f59e0b" strokeWidth={2} name="Conservative" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--sheikh-accent)]/10 border border-[var(--sheikh-accent)]/30 text-xs text-[var(--sheikh-text-strong)]">
                  <span className="font-mono text-[var(--sheikh-accent)] uppercase mr-2">Recommendation:</span>
                  {activeSim.recommendation}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: PERSONAL LEARNING INTELLIGENCE */}
      {activeTab === 'learning' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">Create Adaptive Learning Track</div>
            <input
              value={learnTopic}
              onChange={(e) => setLearnTopic(e.target.value)}
              placeholder="Topic (e.g., Distributed Systems, Three.js Shaders)"
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            />
            <select
              value={learnLevel}
              onChange={(e) => setLearnLevel(e.target.value as any)}
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs"
            >
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
            <button
              type="button"
              disabled={busy || !learnTopic.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await evolutionApi.createLearningTrack({ topic: learnTopic, level: learnLevel });
                  setTracks((prev) => [res.track, ...prev]);
                  setActiveTrack(res.track);
                  setLearnTopic('');
                  onNotify('Learning Track Created', `Built curriculum, flashcards, and quiz for "${res.track.topic}".`, 'success');
                } catch (err: any) {
                  onNotify('Learning Error', err?.message || 'Failed to create track.', 'alert');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <GraduationCap size={14} />}
              <span>Generate Curriculum &amp; Quiz</span>
            </button>

            {tracks.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[var(--sheikh-border)]">
                {tracks.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => setActiveTrack(tr)}
                    className={`w-full text-left p-2.5 rounded-lg border text-xs flex items-center justify-between ${
                      activeTrack?.id === tr.id
                        ? 'border-[var(--sheikh-accent)] bg-[var(--sheikh-accent)]/12'
                        : 'border-[var(--sheikh-border)]'
                    }`}
                  >
                    <span className="truncate font-medium">{tr.topic}</span>
                    <span className="font-mono text-[11px] text-[var(--sheikh-accent)] tabular-nums">{tr.masteryPercent}%</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-2 titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-5">
            {!activeTrack ? (
              <div className="p-8 text-center text-xs text-[var(--sheikh-text-muted)]">
                Enter any subject on the left to generate an adaptive curriculum, spaced-repetition flashcards, and interactive quizzes.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--sheikh-text-strong)]">{activeTrack.topic}</h3>
                    <div className="text-xs text-[var(--sheikh-text-muted)]">{activeTrack.goal}</div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-lg font-bold text-[var(--sheikh-accent)] tabular-nums">{activeTrack.masteryPercent}%</div>
                    <div className="text-[10px] uppercase text-[var(--sheikh-text-muted)]">Mastery</div>
                  </div>
                </div>

                {/* Modules */}
                <div className="space-y-2">
                  <div className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)]">Curriculum Modules</div>
                  {activeTrack.modules.map((m) => (
                    <div key={m.id} className="p-3 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{m.title}</div>
                        <div className="text-[11px] text-[var(--sheikh-text-muted)] mt-0.5">{m.summary}</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await evolutionApi.updateLearningProgress(activeTrack.id, { toggleModuleId: m.id });
                          setActiveTrack(res.track);
                          setTracks((prev) => prev.map((t) => (t.id === res.track.id ? res.track : t)));
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono shrink-0 flex items-center gap-1 ${
                          m.completed
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'border border-[var(--sheikh-border)] text-[var(--sheikh-text-muted)]'
                        }`}
                      >
                        <CheckCircle2 size={12} />
                        <span>{m.completed ? 'Done' : 'Mark Done'}</span>
                      </button>
                    </div>
                  ))}
                </div>

                {/* Flashcards */}
                <div className="space-y-2">
                  <div className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)]">Active Recall Flashcards (Click to Flip)</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {activeTrack.flashcards.map((fc) => {
                      const flipped = Boolean(flippedCards[fc.id]);
                      return (
                        <div
                          key={fc.id}
                          onClick={() => setFlippedCards((prev) => ({ ...prev, [fc.id]: !prev[fc.id] }))}
                          className="p-3.5 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] cursor-pointer space-y-2"
                        >
                          <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">
                            {flipped ? 'ANSWER' : 'PROMPT'}
                          </div>
                          <div className="text-xs text-[var(--sheikh-text-strong)]">{flipped ? fc.back : fc.front}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Quiz */}
                {activeTrack.quiz.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="text-[10px] font-mono uppercase text-[var(--sheikh-accent)]">Mastery Check Quiz</div>
                    {activeTrack.quiz.map((q) => {
                      const picked = quizAnswers[q.id];
                      return (
                        <div key={q.id} className="p-3.5 rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] space-y-2">
                          <div className="text-xs font-semibold text-[var(--sheikh-text-strong)]">{q.question}</div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {q.options.map((opt, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: idx }))}
                                className={`text-left px-3 py-1.5 rounded-lg border text-xs ${
                                  picked === idx
                                    ? idx === q.correctIndex
                                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                      : 'bg-rose-500/20 border-rose-400 text-rose-200'
                                    : 'border-[var(--sheikh-border)] text-[var(--sheikh-text)]'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                          {picked !== undefined && (
                            <div className="text-[11px] text-[var(--sheikh-text-muted)]">{q.explanation}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
      {/* TAB 6: INTERACTIVE VISUAL DIAGRAMS, MECHANISMS & COMPARISONS */}
      {activeTab === 'diagram' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-4">
            <div>
              <div className="text-sm font-semibold text-[var(--sheikh-text-strong)]">
                Visual Explainer &amp; Diagram Studio
              </div>
              <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
                Generate animated mechanical schematics, interactive flowcharts, mind maps, and comparison matrices.
              </p>
            </div>

            <textarea
              rows={3}
              value={diagramPrompt}
              onChange={(e) => setDiagramPrompt(e.target.value)}
              placeholder="e.g. Explain how an engine works, Draw a microservice deployment flowchart, or Compare PostgreSQL vs MongoDB..."
              className="w-full rounded-xl bg-[var(--sheikh-bg)] border border-[var(--sheikh-border)] px-3 py-2 text-xs text-[var(--sheikh-text-strong)] outline-hidden"
            />

            <div className="grid grid-cols-3 gap-1.5">
              {(['auto', 'mechanism', 'flowchart', 'mindmap', 'comparison'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setDiagramKind(k)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-mono uppercase border transition-colors ${
                    diagramKind === k
                      ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200 font-semibold'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={busy || !diagramPrompt.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await osModulesApi.generateVisualDiagram({
                    prompt: diagramPrompt.trim(),
                    kind: diagramKind === 'auto' ? undefined : diagramKind,
                  });
                  setDiagramData(res.diagram);
                  setActiveStepIdx(0);
                  setSelectedNodeId(res.diagram.nodes[0]?.id || null);
                  setPlayingSteps(true);
                  onResultReady?.(res.diagram.summary || res.diagram.title, res.diagram.title);
                  if (res.diagram.summary) onSpeakText?.(res.diagram.summary);
                } catch (err: any) {
                  onNotify('Visual Diagram Error', err?.message || 'Failed to build diagram.', 'alert');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              <span>Generate Visual Diagram</span>
            </button>

            {diagramData && diagramData.steps.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[var(--sheikh-border)]">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-400">
                    Interactive Cycle ({diagramData.steps.length} Stages)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPlayingSteps((p) => !p)}
                      className="px-2 py-1 rounded-md bg-slate-900 border border-slate-700 text-[11px] font-mono text-cyan-300 flex items-center gap-1"
                    >
                      {playingSteps ? <Pause size={11} /> : <Play size={11} />}
                      <span>{playingSteps ? 'Pause' : 'Animate'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveStepIdx(0)}
                      className="p-1 rounded-md bg-slate-900 border border-slate-700 text-slate-300"
                      title="Reset cycle"
                    >
                      <RotateCcw size={11} />
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  {diagramData.steps.map((st, idx) => (
                    <button
                      key={st.stepNumber}
                      type="button"
                      onClick={() => {
                        setPlayingSteps(false);
                        setActiveStepIdx(idx);
                        const firstNodeId = st.highlightNodeIds?.[0];
                        if (firstNodeId) setSelectedNodeId(firstNodeId);
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors ${
                        activeStepIdx === idx
                          ? 'bg-cyan-950/40 border-cyan-400/60 text-slate-100'
                          : 'bg-[#070B14] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="text-cyan-300 font-semibold">
                          {st.stepNumber}. {st.title}
                        </span>
                        {st.metricLabel && <span className="text-amber-300">{st.metricLabel}</span>}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{st.description}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-8 titanium-panel p-5 rounded-2xl border border-[var(--sheikh-border)] space-y-5">
            {!diagramData ? (
              <div className="h-[420px] flex flex-col items-center justify-center text-center text-xs text-[var(--sheikh-text-muted)] space-y-2">
                <GitBranch size={30} className="text-cyan-400/60" />
                <div className="text-sm font-semibold text-slate-200">
                  Interactive Visual Diagram &amp; Mechanism Workspace
                </div>
                <p className="max-w-md text-slate-400">
                  Ask how something works (e.g. &ldquo;Explain how an engine works&rdquo;), request a flowchart, mind map, or side-by-side comparison.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--sheikh-border)]">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-cyan-400">
                      {diagramData.kind} · {diagramData.modelUsed}
                    </div>
                    <h3 className="text-lg font-semibold text-[var(--sheikh-text-strong)]">{diagramData.title}</h3>
                    <p className="text-xs text-[var(--sheikh-text-muted)]">{diagramData.subtitle}</p>
                  </div>
                </div>

                <p className="text-xs text-slate-200 leading-relaxed bg-[#060913] p-3.5 rounded-xl border border-slate-800">
                  {diagramData.summary}
                </p>

                {/* Animated Mechanism SVG (sandboxed safely via data URI img so SMIL animates cleanly) */}
                {diagramData.svgMarkup && (
                  <div className="rounded-xl border border-cyan-500/30 bg-[#050b16] p-3">
                    <div className="text-[10px] font-mono uppercase text-cyan-300 mb-2">
                      Animated Mechanical / System Schematic
                    </div>
                    <img
                      src={`data:image/svg+xml;utf8,${encodeURIComponent(diagramData.svgMarkup)}`}
                      alt={diagramData.title}
                      className="w-full max-h-[300px] object-contain rounded-lg"
                    />
                  </div>
                )}

                {/* Interactive Node-Edge Flowchart / Mind Map Graph */}
                {diagramData.nodes.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[10px] font-mono uppercase text-cyan-300">
                      Interactive Node Graph (Click Any Node to Inspect)
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-[#040812] p-2 overflow-hidden">
                      <svg viewBox="0 0 720 380" className="w-full h-[290px]">
                        <defs>
                          <marker id="arrowHead" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                            <path d="M0,0 L8,4 L0,8 Z" fill="#38bdf8" />
                          </marker>
                        </defs>
                        {diagramData.edges.map((edge, eIdx) => {
                          const fromN = diagramData.nodes.find((n) => n.id === edge.from);
                          const toN = diagramData.nodes.find((n) => n.id === edge.to);
                          if (!fromN || !toN) return null;
                          const mx = (fromN.x + toN.x) / 2;
                          const my = (fromN.y + toN.y) / 2;
                          return (
                            <g key={`${edge.from}_${edge.to}_${eIdx}`}>
                              <line
                                x1={fromN.x}
                                y1={fromN.y}
                                x2={toN.x}
                                y2={toN.y}
                                stroke="#38bdf8"
                                strokeOpacity={0.55}
                                strokeWidth={2}
                                markerEnd="url(#arrowHead)"
                              />
                              {edge.label && (
                                <text
                                  x={mx}
                                  y={my - 6}
                                  textAnchor="middle"
                                  fill="#94a3b8"
                                  fontSize="9"
                                  fontFamily="monospace"
                                >
                                  {edge.label.slice(0, 20)}
                                </text>
                              )}
                            </g>
                          );
                        })}
                        {diagramData.nodes.map((node) => {
                          const currentStep = diagramData.steps[activeStepIdx];
                          const isStepHighlighted = currentStep?.highlightNodeIds?.includes(node.id);
                          const isSelected = selectedNodeId === node.id;
                          const stroke = isSelected || isStepHighlighted ? '#22d3ee' : node.accent || '#38bdf8';
                          return (
                            <g
                              key={node.id}
                              onClick={() => setSelectedNodeId(node.id)}
                              className="cursor-pointer"
                            >
                              <rect
                                x={node.x - 68}
                                y={node.y - 24}
                                width={136}
                                height={48}
                                rx={10}
                                fill={isSelected || isStepHighlighted ? '#082f49' : '#0b1326'}
                                stroke={stroke}
                                strokeWidth={isSelected || isStepHighlighted ? 2.5 : 1.5}
                              />
                              <text
                                x={node.x}
                                y={node.y + 4}
                                textAnchor="middle"
                                fill="#f8fafc"
                                fontSize="11"
                                fontWeight="600"
                              >
                                {node.label.slice(0, 20)}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>

                    {(() => {
                      const inspected =
                        diagramData.nodes.find((n) => n.id === selectedNodeId) || diagramData.nodes[0];
                      return inspected ? (
                        <div className="p-3 rounded-xl bg-cyan-950/25 border border-cyan-500/35 text-xs">
                          <div className="font-semibold text-cyan-200">
                            {inspected.label}
                            {inspected.category ? ` · ${inspected.category}` : ''}
                          </div>
                          <div className="text-slate-300 mt-0.5">{inspected.detail}</div>
                        </div>
                      ) : null;
                    })()}
                  </div>
                )}

                {/* Structured Comparison Matrix */}
                {diagramData.comparisonHeaders &&
                  diagramData.comparisonRows &&
                  diagramData.comparisonRows.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[10px] font-mono uppercase text-cyan-300">
                        Side-by-Side Comparison Matrix
                      </div>
                      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#060913]">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-900/80 border-b border-slate-800 text-cyan-300 font-mono">
                            <tr>
                              <th className="px-3 py-2">Criterion</th>
                              {diagramData.comparisonHeaders.map((h, i) => (
                                <th key={i} className="px-3 py-2">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70 text-slate-200">
                            {diagramData.comparisonRows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                <td className="px-3 py-2 font-semibold text-slate-100">{row.criterion}</td>
                                {row.values.map((val, vIdx) => (
                                  <td key={vIdx} className="px-3 py-2 text-slate-300">{val}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {diagramData.comparisonVerdict && (
                        <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-500/30 text-xs text-emerald-200">
                          {diagramData.comparisonVerdict}
                        </div>
                      )}
                    </div>
                  )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

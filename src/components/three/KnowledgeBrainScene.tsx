import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface BrainNeuron {
  id: string;
  label: string;
  layer: 'graph' | 'memory' | 'document' | 'task';
  summary: string;
  meta?: string;
}

export interface BrainSynapse {
  sourceId: string;
  targetId: string;
  relation?: string;
}

interface KnowledgeBrainSceneProps {
  neurons: BrainNeuron[];
  synapses: BrainSynapse[];
  selectedNeuronId: string | null;
  onSelectNeuron: (neuron: BrainNeuron) => void;
  autoRotate?: boolean;
  showPulses?: boolean;
  resetTrigger?: number;
}

const LAYER_COLORS: Record<BrainNeuron['layer'], string> = {
  graph: '#22d3ee',    // Electric cyan
  memory: '#fbbf24',   // Controlled metallic gold
  document: '#818cf8', // Subtle indigo-purple
  task: '#34d399',     // Signal emerald
};

export const KnowledgeBrainScene: React.FC<KnowledgeBrainSceneProps> = ({
  neurons,
  synapses,
  selectedNeuronId,
  onSelectNeuron,
  autoRotate = true,
  showPulses = true,
  resetTrigger = 0,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [hovered, setHovered] = useState<{ label: string; layer: string; x: number; y: number } | null>(null);

  const onSelectRef = useRef(onSelectNeuron);
  onSelectRef.current = onSelectNeuron;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const showPulsesRef = useRef(showPulses);
  showPulsesRef.current = showPulses;

  const sceneRefs = useRef<{
    camera?: THREE.PerspectiveCamera;
    targetPos?: THREE.Vector3 | null;
    rebuildNetwork?: (list: BrainNeuron[], links: BrainSynapse[], selId: string | null) => void;
  }>({});

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#040611');
    scene.fog = new THREE.FogExp2('#040611', 0.036);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 1.4, 7.6);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setContextLost(true);
      return;
    }

    const gl = renderer.getContext();
    const rendererStr = String(gl.getParameter(gl.RENDERER) || '');
    const isSoftwareGl = /SwiftShader|llvmpipe|Software|Mesa/i.test(rendererStr);

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 14;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 0.65;

    // Cinematic studio lighting
    scene.add(new THREE.AmbientLight('#94a3b8', 0.55));
    const key = new THREE.DirectionalLight('#e0f2fe', 1.4);
    key.position.set(5, 6, 7);
    scene.add(key);
    const purpleRim = new THREE.PointLight('#a855f7', 1.4, 18);
    purpleRim.position.set(-5, -3, -4);
    scene.add(purpleRim);
    const cyanCore = new THREE.PointLight('#22d3ee', 1.6, 14);
    cyanCore.position.set(0, 0, 0);
    scene.add(cyanCore);

    // Central luminous AI Core Crystal (composite multi-part center)
    const coreGroup = new THREE.Group();
    const coreOcta = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({
        color: '#22d3ee',
        emissive: '#0891b2',
        emissiveIntensity: 1.1,
        metalness: 0.85,
        roughness: 0.12,
      })
    );
    const coreCage = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.68, 1),
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        wireframe: true,
        transparent: true,
        opacity: 0.25,
      })
    );
    const coreHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.012, 10, 64),
      new THREE.MeshStandardMaterial({
        color: '#fbbf24',
        emissive: '#d97706',
        emissiveIntensity: 0.6,
        metalness: 0.9,
        roughness: 0.15,
      })
    );
    coreHalo.rotation.x = Math.PI * 0.42;
    coreGroup.add(coreOcta, coreCage, coreHalo);
    scene.add(coreGroup);

    // Outer translucent cortical containment rings
    const outerShell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(3.55, 1),
      new THREE.MeshBasicMaterial({
        color: '#6366f1',
        wireframe: true,
        transparent: true,
        opacity: 0.07,
      })
    );
    scene.add(outerShell);

    const nodesGroup = new THREE.Group();
    const linesGroup = new THREE.Group();
    const pulsesGroup = new THREE.Group();
    scene.add(nodesGroup);
    scene.add(linesGroup);
    scene.add(pulsesGroup);

    const clickables: THREE.Object3D[] = [];
    const pulseTracks: Array<{ mesh: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3; speed: number; t: number }> = [];

    const rebuildNetwork = (list: BrainNeuron[], links: BrainSynapse[], selId: string | null) => {
      while (nodesGroup.children.length > 0) nodesGroup.remove(nodesGroup.children[0]);
      while (linesGroup.children.length > 0) linesGroup.remove(linesGroup.children[0]);
      while (pulsesGroup.children.length > 0) pulsesGroup.remove(pulsesGroup.children[0]);
      clickables.length = 0;
      pulseTracks.length = 0;

      const posMap = new Map<string, THREE.Vector3>();
      const total = Math.max(list.length, 1);

      // Fibonacci sphere distribution with layer-specific radial shells
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      list.forEach((n, idx) => {
        const yNorm = 1 - (idx / Math.max(total - 1, 1)) * 2;
        const rSlice = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
        const theta = goldenAngle * idx;
        const shellRadius =
          n.layer === 'graph' ? 2.1 : n.layer === 'memory' ? 2.55 : n.layer === 'document' ? 2.95 : 3.2;
        const pos = new THREE.Vector3(
          Math.cos(theta) * rSlice * shellRadius,
          yNorm * shellRadius * 0.82,
          Math.sin(theta) * rSlice * shellRadius
        );
        posMap.set(n.id, pos);

        const isSel = n.id === selId;
        const color = LAYER_COLORS[n.layer] || '#22d3ee';

        const nodeGroup = new THREE.Group();
        nodeGroup.position.copy(pos);

        const geo =
          n.layer === 'document'
            ? new THREE.OctahedronGeometry(isSel ? 0.19 : 0.13, 0)
            : n.layer === 'task'
            ? new THREE.BoxGeometry(isSel ? 0.24 : 0.16, isSel ? 0.24 : 0.16, isSel ? 0.24 : 0.16)
            : new THREE.SphereGeometry(isSel ? 0.17 : 0.115, 16, 16);

        const mesh = new THREE.Mesh(
          geo,
          new THREE.MeshStandardMaterial({
            color: isSel ? '#ffffff' : color,
            emissive: color,
            emissiveIntensity: isSel ? 1.5 : 0.78,
            metalness: 0.45,
            roughness: 0.2,
          })
        );
        mesh.userData = { neuron: n };
        nodeGroup.add(mesh);

        if (isSel) {
          const halo = new THREE.Mesh(
            new THREE.TorusGeometry(0.28, 0.015, 10, 32),
            new THREE.MeshBasicMaterial({ color: '#fbbf24' })
          );
          nodeGroup.add(halo);
        }

        // Hit sphere for smooth clicking
        const hit = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 8, 8),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hit.userData = { neuron: n };
        nodeGroup.add(hit);

        clickables.push(hit, mesh);
        nodesGroup.add(nodeGroup);
      });

      // Build synaptic edges (real edges + radial core tethers for hub clarity)
      const edgePositions: number[] = [];
      const activePairs: Array<[THREE.Vector3, THREE.Vector3]> = [];

      for (const link of links) {
        const pA = posMap.get(link.sourceId);
        const pB = posMap.get(link.targetId);
        if (pA && pB) {
          edgePositions.push(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z);
          activePairs.push([pA, pB]);
        }
      }

      // Tether top nodes to central AI core so every layer visually connects to the brain
      const origin = new THREE.Vector3(0, 0, 0);
      list.slice(0, 24).forEach((n, idx) => {
        const p = posMap.get(n.id);
        if (!p) return;
        if (idx % 2 === 0 || n.id === selId) {
          edgePositions.push(0, 0, 0, p.x, p.y, p.z);
          if (activePairs.length < 18) activePairs.push([origin, p]);
        }
      });

      if (edgePositions.length > 0) {
        const lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgePositions, 3));
        const lineMat = new THREE.LineBasicMaterial({
          color: '#38bdf8',
          transparent: true,
          opacity: 0.28,
        });
        linesGroup.add(new THREE.LineSegments(lineGeo, lineMat));
      }

      // Traveling synaptic signal pulses
      const pulseGeo = new THREE.SphereGeometry(0.036, 8, 8);
      const pulseMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc' });
      const pulseCount = Math.min(activePairs.length, isSoftwareGl ? 10 : 22);
      for (let i = 0; i < pulseCount; i++) {
        const [a, b] = activePairs[i];
        const pm = new THREE.Mesh(pulseGeo, pulseMat);
        pulsesGroup.add(pm);
        pulseTracks.push({
          mesh: pm,
          a,
          b,
          speed: 0.25 + (i % 5) * 0.08,
          t: (i * 0.19) % 1,
        });
      }
    };

    sceneRefs.current = {
      camera,
      targetPos: null,
      rebuildNetwork,
    };

    rebuildNetwork(neurons, synapses, selectedNeuronId);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let lastHover = 0;
    let downPt = { x: 0, y: 0 };

    const getHit = (e: PointerEvent): BrainNeuron | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      return hits[0]?.object?.userData?.neuron || null;
    };

    const onDown = (e: PointerEvent) => {
      downPt = { x: e.clientX, y: e.clientY };
      sceneRefs.current.targetPos = null;
    };
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 6) return;
      const hit = getHit(e);
      if (hit) onSelectRef.current(hit);
    };
    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHover < 45) return;
      lastHover = now;
      const hit = getHit(e);
      if (hit) {
        renderer.domElement.style.cursor = 'pointer';
        const rect = renderer.domElement.getBoundingClientRect();
        setHovered({
          label: hit.label,
          layer: hit.layer,
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHovered(null);
      }
    };

    const onLost = (ev: Event) => {
      ev.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => setContextLost(false);

    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 360);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    const afterDraw = (cb: () => void) => {
      if (isSoftwareGl) {
        requestAnimationFrame(() => requestAnimationFrame(cb));
      } else {
        requestAnimationFrame(cb);
      }
    };

    let disposed = false;
    const clock = new THREE.Clock();

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      controls.autoRotate = autoRotateRef.current && !sceneRefs.current.targetPos;

      coreOcta.rotation.y += dt * 0.7;
      coreOcta.rotation.x += dt * 0.35;
      coreCage.rotation.y -= dt * 0.25;
      coreHalo.rotation.z += dt * 0.4;
      outerShell.rotation.y += dt * 0.04;

      pulsesGroup.visible = showPulsesRef.current;
      if (showPulsesRef.current) {
        for (const p of pulseTracks) {
          p.t = (p.t + dt * p.speed) % 1;
          p.mesh.position.lerpVectors(p.a, p.b, p.t);
        }
      }

      if (sceneRefs.current.targetPos) {
        camera.position.lerp(sceneRefs.current.targetPos, 0.08);
        if (camera.position.distanceTo(sceneRefs.current.targetPos) < 0.08) {
          sceneRefs.current.targetPos = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);
      afterDraw(tick);
    };

    afterDraw(tick);

    return () => {
      disposed = true;
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      controls.dispose();
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    sceneRefs.current.rebuildNetwork?.(neurons, synapses, selectedNeuronId);
  }, [neurons, synapses, selectedNeuronId]);

  useEffect(() => {
    if (resetTrigger > 0) {
      sceneRefs.current.targetPos = new THREE.Vector3(0, 1.4, 7.6);
    }
  }, [resetTrigger]);

  if (contextLost) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#040611] text-slate-300 p-6 text-center">
        <p className="text-sm font-medium text-cyan-300">3D Knowledge Brain Paused</p>
        <p className="text-xs text-slate-400 mt-1">
          WebGL context paused. Inspect your connected nodes and memories in the inspector below.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full" />
      {hovered && (
        <div
          className="pointer-events-none absolute z-20 px-3 py-1.5 rounded-lg bg-[#050A18]/95 border border-cyan-400/35 text-xs text-white shadow-xl"
          style={{
            left: Math.min(hovered.x + 14, 520),
            top: Math.max(hovered.y - 36, 12),
          }}
        >
          <div className="font-semibold text-cyan-200">{hovered.label}</div>
          <div className="text-[10px] uppercase tracking-wider text-slate-400">{hovered.layer}</div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import hologramPortraitUrl from '../../assets/images/jarvis_human_hologram_1794998680557.jpg';
import type { AIExpressionMood, AIOrbState } from '../../types/database';

export interface JarvisHolographicAvatar3DProps {
  orbState: AIOrbState;
  aiMood: AIExpressionMood;
  audioLevel?: number;
  frequencyData?: Uint8Array | null;
  isListening?: boolean;
  className?: string;
}

function createPedestalDialTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);

    // Subtle radial core luminance
    const radial = ctx.createRadialGradient(cx, cy, 24, cx, cy, 480);
    radial.addColorStop(0, 'rgba(56, 189, 248, 0.36)');
    radial.addColorStop(0.32, 'rgba(37, 99, 235, 0.16)');
    radial.addColorStop(0.72, 'rgba(14, 165, 233, 0.08)');
    radial.addColorStop(1, 'rgba(2, 6, 18, 0)');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, size, size);

    // Precision concentric hairline rings
    const ringRadii = [120, 215, 315, 390, 448, 476];
    ringRadii.forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle =
        idx === 4
          ? 'rgba(125, 211, 252, 0.55)'
          : idx === 2
          ? 'rgba(56, 189, 248, 0.42)'
          : 'rgba(148, 197, 255, 0.22)';
      ctx.lineWidth = idx === 4 ? 2.6 : 1.4;
      ctx.stroke();
    });

    // Precision degree ticks around outer bezel
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      const major = i % 10 === 0;
      const mid = i % 5 === 0;
      const r0 = major ? 416 : mid ? 428 : 436;
      const r1 = 446;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.strokeStyle = major
        ? 'rgba(186, 230, 253, 0.72)'
        : mid
        ? 'rgba(56, 189, 248, 0.48)'
        : 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = major ? 2.4 : 1.2;
      ctx.stroke();
    }

    // Calibrated Stark-inspired segmented data arcs
    const arcSpecs = [
      { r: 354, start: 0.15, end: 1.25, w: 6, color: 'rgba(56, 189, 248, 0.5)' },
      { r: 354, start: 2.1, end: 3.4, w: 6, color: 'rgba(125, 211, 252, 0.42)' },
      { r: 354, start: 4.15, end: 5.55, w: 6, color: 'rgba(96, 165, 250, 0.46)' },
      { r: 266, start: 0.6, end: 2.45, w: 3.5, color: 'rgba(186, 230, 253, 0.42)' },
      { r: 266, start: 3.65, end: 5.4, w: 3.5, color: 'rgba(56, 189, 248, 0.36)' },
      { r: 168, start: 0.2, end: 1.7, w: 3, color: 'rgba(125, 211, 252, 0.5)' },
      { r: 168, start: 3.1, end: 4.8, w: 3, color: 'rgba(56, 189, 248, 0.45)' },
    ];
    for (const arc of arcSpecs) {
      ctx.beginPath();
      ctx.arc(cx, cy, arc.r, arc.start, arc.end);
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = arc.w;
      ctx.stroke();
    }

    // Subtle radial cardinal crosshairs
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 124, cy + Math.sin(a) * 124);
      ctx.lineTo(cx + Math.cos(a) * 412, cy + Math.sin(a) * 412);
      ctx.strokeStyle = 'rgba(148, 197, 255, 0.14)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function buildHologramReliefGeometry(): THREE.PlaneGeometry {
  // Subtle anatomical 3D relief plane so the photoreal digital human has real 3D curvature & parallax
  const geo = new THREE.PlaneGeometry(2.38, 3.16, 48, 64);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i); // 0..1 left->right
    const v = uv.getY(i); // 0..1 bottom->top
    const dx = (u - 0.5) * 2.0; // -1..1
    const dyFace = (v - 0.62) / 0.28;
    const dyChest = (v - 0.22) / 0.28;

    // Gentle cranial/facial convexity (nose bridge & forehead curve forward naturally)
    const headProfile = Math.exp(-(dx * dx * 3.1 + dyFace * dyFace * 1.65)) * 0.24;
    const noseCrest = Math.exp(-(dx * dx * 18.0 + Math.pow((v - 0.58) / 0.14, 2))) * 0.055;
    // Broad shoulder curvature receding softly at edges
    const chestProfile = Math.exp(-(dx * dx * 0.85 + dyChest * dyChest * 1.4)) * 0.15;
    const edgeCurve = -0.14 * (dx * dx);

    const z = headProfile + noseCrest + chestProfile + edgeCurve;
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  return geo;
}

const HOLOGRAM_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uBreath;
  uniform float uSpeech;
  uniform float uStateEnergy;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying float vWorldY;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Natural respiratory chest/shoulder expansion (lower 42% of bust)
    float chestMask = smoothstep(0.52, 0.16, uv.y);
    pos.z += chestMask * uBreath * 0.022;
    pos.y += chestMask * uBreath * 0.012;
    pos.x *= 1.0 + chestMask * uBreath * 0.008;

    // Subtle speaking jaw/chin micro-articulation
    float jawDist = length((uv - vec2(0.496, 0.455)) * vec2(5.2, 6.4));
    float jawMask = smoothstep(1.0, 0.0, jawDist);
    pos.y -= jawMask * uSpeech * 0.018;
    pos.z += jawMask * uSpeech * 0.012;

    // Ultra-subtle holographic energy micro-shimmer along outer edge only
    float edgeDist = length((uv - vec2(0.5, 0.52)) * vec2(1.45, 1.1));
    float edgeMask = smoothstep(0.55, 0.98, edgeDist);
    pos.x += sin(uv.y * 34.0 - uTime * 3.2) * 0.0028 * edgeMask * (0.4 + uStateEnergy);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPosition.xyz);
    vWorldY = (modelMatrix * vec4(pos, 1.0)).y;

    gl_Position = projectionMatrix * mvPosition;
  }
`;

const HOLOGRAM_FRAGMENT_SHADER = `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uBlink;
  uniform vec2 uGaze;
  uniform float uSpeech;
  uniform float uListening;
  uniform float uThinking;
  uniform vec3 uAccentColor;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying float vWorldY;

  void main() {
    vec2 uv = vUv;

    // Subtle natural eye micro-saccade UV shift strictly inside iris zones
    vec2 leftEyeCenter = vec2(0.386, 0.654);
    vec2 rightEyeCenter = vec2(0.604, 0.654);
    float dLeft = length((uv - leftEyeCenter) * vec2(16.0, 26.0));
    float dRight = length((uv - rightEyeCenter) * vec2(16.0, 26.0));
    float irisMask = max(smoothstep(1.0, 0.2, dLeft), smoothstep(1.0, 0.2, dRight));
    uv -= uGaze * 0.0042 * irisMask;

    // Subtle speaking lip-area UV articulation
    vec2 mouthCenter = vec2(0.496, 0.476);
    float mouthMask = smoothstep(1.0, 0.0, length((uv - mouthCenter) * vec2(10.5, 22.0)));
    float lowerLipMask = mouthMask * smoothstep(0.486, 0.456, uv.y);
    uv.y += lowerLipMask * uSpeech * 0.0085;

    vec4 tex = texture2D(uMap, uv);
    vec3 col = tex.rgb;

    // Compute luminance for clean pure-void alpha keying (zero hard rectangle borders)
    float luma = dot(col, vec3(0.299, 0.587, 0.114));

    // Anatomical eyelid blink sweep over both eyes
    float leftEyeBand = smoothstep(0.058, 0.015, abs(vUv.x - leftEyeCenter.x));
    float rightEyeBand = smoothstep(0.058, 0.015, abs(vUv.x - rightEyeCenter.x));
    float eyeBand = max(leftEyeBand, rightEyeBand);
    float lidEdge = 0.674 - uBlink * 0.036;
    float lidSweep = smoothstep(lidEdge - 0.006, lidEdge + 0.007, vUv.y) * smoothstep(0.684, 0.664, vUv.y) * eyeBand * uBlink;
    vec3 lidSkinTone = vec3(0.42, 0.46, 0.56);
    col = mix(col, lidSkinTone, lidSweep * 0.86);
    // Subtle natural lash crease line at moving lid edge
    float lashLine = exp(-pow((vUv.y - lidEdge) * 210.0, 2.0)) * eyeBand * uBlink;
    col *= (1.0 - lashLine * 0.42);

    // Subtle living ocular reflection glint when listening or thinking
    float glintL = exp(-pow(length((vUv - (leftEyeCenter + vec2(0.004, 0.004) + uGaze * 0.003)) * vec2(95.0, 125.0)), 2.0));
    float glintR = exp(-pow(length((vUv - (rightEyeCenter + vec2(0.004, 0.004) + uGaze * 0.003)) * vec2(95.0, 125.0)), 2.0));
    col += uAccentColor * (glintL + glintR) * (0.14 + uListening * 0.22 + uThinking * 0.18);

    // Subtle vocal mouth interior shading & cyan holographic vocal resonance when speaking
    float mouthSplit = exp(-pow((vUv.y - 0.476) * 145.0, 2.0)) * smoothstep(0.058, 0.012, abs(vUv.x - 0.496));
    col = mix(col, vec3(0.04, 0.08, 0.14), mouthSplit * uSpeech * 0.58);
    float vocalWave = sin(length((vUv - mouthCenter) * vec2(26.0, 34.0)) - uTime * 11.0) * 0.5 + 0.5;
    col += uAccentColor * mouthMask * vocalWave * uSpeech * 0.11;

    // Cinematic Fresnel holographic rim illumination (preserves natural human face clarity at center)
    float ndotv = clamp(dot(normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.4);
    float faceClearZone = smoothstep(0.42, 0.18, length((vUv - vec2(0.5, 0.58)) * vec2(1.6, 1.25)));
    float holoEdgeStrength = mix(0.52, 0.08, faceClearZone);

    // Refined cinema-grade horizontal scanlines (delicate, high-frequency)
    float scanline = sin(vUv.y * 280.0 - uTime * 1.4) * 0.5 + 0.5;
    col *= 1.0 - (0.045 * (1.0 - faceClearZone * 0.72) * scanline);

    // Travelling vertical thinking / processing holographic light sweep
    float sweepPos = fract(uTime * (0.14 + uThinking * 0.34));
    float sweepBand = exp(-pow((vUv.y - sweepPos) * 14.0, 2.0));
    col += uAccentColor * sweepBand * (0.04 + uThinking * 0.2 + uListening * 0.08);

    // Subtle blue-platinum holographic color harmony on edges & collar
    float lowerHoloFade = smoothstep(0.38, 0.04, vUv.y);
    col = mix(col, col * vec3(0.76, 0.94, 1.15) + uAccentColor * 0.18, lowerHoloFade * 0.55);
    col += uAccentColor * fresnel * (holoEdgeStrength + uListening * 0.25 + uSpeech * 0.22);

    // Alpha composition: crisp subject silhouette, seamless feather into pedestal & dark void
    float subjectMask = smoothstep(0.025, 0.13, luma);
    float radialKeep = smoothstep(1.06, 0.62, length((vUv - vec2(0.5, 0.5)) * vec2(1.92, 1.36)));
    float bottomFeather = smoothstep(0.02, 0.24, vUv.y);
    float topFeather = smoothstep(0.99, 0.9, vUv.y);
    float sideFeather = smoothstep(0.01, 0.14, vUv.x) * smoothstep(0.99, 0.86, vUv.x);

    float alpha = clamp(subjectMask * bottomFeather * topFeather * sideFeather * (0.82 + radialKeep * 0.26), 0.0, 1.0);
    // Keep delicate luminous rim along the silhouette edge
    alpha = max(alpha, fresnel * subjectMask * bottomFeather * 0.45);

    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha * 0.97);
  }
`;

const BEAM_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const BEAM_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColor;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float verticalFade = pow(1.0 - vUv.y, 1.75) * smoothstep(0.0, 0.12, vUv.y);
    float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float rimSoft = smoothstep(0.04, 0.62, ndotv);
    float upwardPulse = 0.82 + 0.18 * sin(vUv.y * 18.0 - uTime * 2.4);
    float alpha = verticalFade * rimSoft * upwardPulse * (0.14 + uIntensity * 0.16);
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export const JarvisHolographicAvatar3D: React.FC<JarvisHolographicAvatar3DProps> = ({
  orbState,
  aiMood,
  audioLevel = 0,
  frequencyData = null,
  isListening = false,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const stateRef = useRef({
    orbState,
    aiMood,
    audioLevel,
    frequencyData,
    isListening,
  });

  useEffect(() => {
    stateRef.current = { orbState, aiMood, audioLevel, frequencyData, isListening };
  }, [orbState, aiMood, audioLevel, frequencyData, isListening]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Detect software WebGL cleanly from GPU renderer string
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param) || '');
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    const width = Math.max(300, container.clientWidth || 720);
    const height = Math.max(300, container.clientHeight || 560);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#020612', 0.048);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.65;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
    camera.position.set(0, 0.22, 5.65);
    camera.lookAt(0, -0.05, 0);

    // Balanced studio 3-point lighting for metallic titanium pedestal & orbital rings
    const hemiLight = new THREE.HemisphereLight('#bae6fd', '#040a18', 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#f0f9ff', 1.55);
    keyLight.position.set(3.2, 4.4, 4.5);
    scene.add(keyLight);

    const cyanRimLight = new THREE.DirectionalLight('#38bdf8', 1.65);
    cyanRimLight.position.set(-3.4, 2.2, -2.8);
    scene.add(cyanRimLight);

    const pedestalPointLight = new THREE.PointLight('#38bdf8', 2.2, 8.5, 1.6);
    pedestalPointLight.position.set(0, -1.55, 0.6);
    scene.add(pedestalPointLight);

    // =========================================================================
    // 1. CIRCULAR HOLOGRAPHIC PROJECTION PEDESTAL (Composite Multi-Part Group)
    // =========================================================================
    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(0, -1.68, 0);
    scene.add(pedestalGroup);

    const titaniumMat = new THREE.MeshPhysicalMaterial({
      color: '#0b182e',
      metalness: 0.9,
      roughness: 0.22,
      clearcoat: 0.6,
      clearcoatRoughness: 0.18,
    });

    const platinumTrimMat = new THREE.MeshPhysicalMaterial({
      color: '#cbd5e1',
      metalness: 0.95,
      roughness: 0.16,
      clearcoat: 0.8,
    });

    const cyanEmitterMat = new THREE.MeshStandardMaterial({
      color: '#7dd3fc',
      emissive: '#0ea5e9',
      emissiveIntensity: 1.4,
      metalness: 0.35,
      roughness: 0.2,
    });

    // Outer stepped circular titanium base
    const baseOuterGeo = new THREE.CylinderGeometry(1.72, 1.92, 0.16, 72);
    const baseOuter = new THREE.Mesh(baseOuterGeo, titaniumMat);
    baseOuter.position.y = -0.09;
    pedestalGroup.add(baseOuter);

    const baseInnerGeo = new THREE.CylinderGeometry(1.32, 1.48, 0.12, 64);
    const baseInner = new THREE.Mesh(baseInnerGeo, titaniumMat);
    baseInner.position.y = 0.01;
    pedestalGroup.add(baseInner);

    // Platinum machined bevel ring
    const bezelRingGeo = new THREE.TorusGeometry(1.74, 0.022, 16, 96);
    const bezelRing = new THREE.Mesh(bezelRingGeo, platinumTrimMat);
    bezelRing.rotation.x = Math.PI / 2;
    bezelRing.position.y = -0.01;
    pedestalGroup.add(bezelRing);

    // Glowing cyan emitter groove ring
    const emitterRingGeo = new THREE.TorusGeometry(1.34, 0.018, 16, 84);
    const emitterRing = new THREE.Mesh(emitterRingGeo, cyanEmitterMat);
    emitterRing.rotation.x = Math.PI / 2;
    emitterRing.position.y = 0.075;
    pedestalGroup.add(emitterRing);

    // Calibrated procedural holographic projection dial disk
    const dialTex = createPedestalDialTexture(maxAniso);
    const dialGeo = new THREE.CircleGeometry(1.68, 72);
    const dialMat = new THREE.MeshBasicMaterial({
      map: dialTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const dialMesh = new THREE.Mesh(dialGeo, dialMat);
    dialMesh.rotation.x = -Math.PI / 2;
    dialMesh.position.y = 0.095;
    pedestalGroup.add(dialMesh);

    // Secondary floating calibrated radar halo just above pedestal
    const radarHaloGeo = new THREE.RingGeometry(1.78, 1.84, 96, 1, 0, Math.PI * 1.65);
    const radarHaloMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const radarHalo = new THREE.Mesh(radarHaloGeo, radarHaloMat);
    radarHalo.rotation.x = -Math.PI / 2;
    radarHalo.position.y = 0.14;
    pedestalGroup.add(radarHalo);

    // Volumetric upward holographic projection beam cone
    const beamGeo = new THREE.CylinderGeometry(1.48, 0.96, 2.75, 48, 1, true);
    const beamUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0.4 },
      uColor: { value: new THREE.Color('#38bdf8') },
    };
    const beamMat = new THREE.ShaderMaterial({
      uniforms: beamUniforms,
      vertexShader: BEAM_VERTEX_SHADER,
      fragmentShader: BEAM_FRAGMENT_SHADER,
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.y = 1.44;
    pedestalGroup.add(beamMesh);

    // =========================================================================
    // 2. REAL-TIME 3D VOICE FREQUENCY VISUALIZER RING (InstancedMesh, 48 bars)
    // =========================================================================
    const barCount = 48;
    const barGeo = new THREE.BoxGeometry(0.036, 0.18, 0.036);
    barGeo.translate(0, 0.09, 0);
    const barMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const eqRingMesh = new THREE.InstancedMesh(barGeo, barMat, barCount);
    eqRingMesh.frustumCulled = false;
    eqRingMesh.position.y = 0.08;
    pedestalGroup.add(eqRingMesh);

    // =========================================================================
    // 3. MULTI-AXIS ANIMATED 3D ORBITAL GYROSCOPE RINGS
    // =========================================================================
    const ringsRoot = new THREE.Group();
    ringsRoot.position.set(0, 0.06, -0.35);
    scene.add(ringsRoot);

    const ringSpecs = [
      { radius: 2.02, tube: 0.009, arc: Math.PI * 2, color: '#38bdf8', opacity: 0.34, rx: 0.22, ry: 0.12 },
      { radius: 1.76, tube: 0.011, arc: Math.PI * 1.38, color: '#7dd3fc', opacity: 0.44, rx: -0.32, ry: 0.45 },
      { radius: 2.26, tube: 0.007, arc: Math.PI * 1.15, color: '#cbd5e1', opacity: 0.24, rx: 0.55, ry: -0.25 },
      { radius: 1.54, tube: 0.008, arc: Math.PI * 0.92, color: '#60a5fa', opacity: 0.36, rx: 0.15, ry: -0.58 },
    ];

    const orbitalRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseOpacity: number }> = [];
    for (const spec of ringSpecs) {
      const g = new THREE.TorusGeometry(spec.radius, spec.tube, 12, 108, spec.arc);
      const m = new THREE.MeshBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: spec.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(g, m);
      mesh.rotation.set(spec.rx, spec.ry, 0);
      ringsRoot.add(mesh);
      orbitalRings.push({ mesh, mat: m, baseOpacity: spec.opacity });
    }

    // Small luminous telemetry orbital nodes riding on the outer rings
    const nodeGeo = new THREE.SphereGeometry(0.028, 10, 10);
    const nodeMat = new THREE.MeshBasicMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
    });
    const nodeA = new THREE.Mesh(nodeGeo, nodeMat);
    nodeA.position.set(2.02, 0, 0);
    orbitalRings[0].mesh.add(nodeA);

    const nodeB = new THREE.Mesh(nodeGeo, nodeMat);
    nodeB.position.set(-1.76, 0, 0);
    orbitalRings[1].mesh.add(nodeB);

    // =========================================================================
    // 4. CENTRAL PHOTOREALISTIC 3D-CURVED LIVING DIGITAL HUMAN HOLOGRAM
    // =========================================================================
    const hologramPivot = new THREE.Group();
    hologramPivot.position.set(0, 0.02, 0.18);
    scene.add(hologramPivot);

    const portraitLoader = new THREE.TextureLoader();
    const portraitTex = portraitLoader.load(hologramPortraitUrl);
    portraitTex.colorSpace = THREE.SRGBColorSpace;
    portraitTex.anisotropy = Math.min(8, maxAniso);

    const holoUniforms = {
      uMap: { value: portraitTex },
      uTime: { value: 0 },
      uBreath: { value: 0 },
      uBlink: { value: 0 },
      uGaze: { value: new THREE.Vector2(0, 0) },
      uSpeech: { value: 0 },
      uListening: { value: 0 },
      uThinking: { value: 0 },
      uStateEnergy: { value: 0.2 },
      uAccentColor: { value: new THREE.Color('#38bdf8') },
    };

    const holoGeo = buildHologramReliefGeometry();
    const holoMat = new THREE.ShaderMaterial({
      uniforms: holoUniforms,
      vertexShader: HOLOGRAM_VERTEX_SHADER,
      fragmentShader: HOLOGRAM_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const holoMesh = new THREE.Mesh(holoGeo, holoMat);
    holoMesh.renderOrder = 4;
    hologramPivot.add(holoMesh);

    // =========================================================================
    // 5. RISING HOLOGRAPHIC LIGHT MOTES (InstancedMesh)
    // =========================================================================
    const particleCount = isSoftwareGl ? 48 : 96;
    const pGeo = new THREE.SphereGeometry(0.015, 6, 6);
    const pMat = new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particlesMesh = new THREE.InstancedMesh(pGeo, pMat, particleCount);
    particlesMesh.frustumCulled = false;
    const particleSeeds = Array.from({ length: particleCount }, (_, i) => ({
      angle: (i / particleCount) * Math.PI * 2 + (i % 7) * 0.35,
      radius: 0.85 + (i % 11) * 0.22,
      yOffset: (i * 0.31) % 3.6,
      riseSpeed: 0.14 + (i % 6) * 0.045,
      orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.08 + (i % 5) * 0.03),
      scale: 0.42 + (i % 4) * 0.26,
    }));
    scene.add(particlesMesh);

    // Pointer tracking for living head turn, gaze & subtle camera parallax
    const pointer = { x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = THREE.MathUtils.clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      pointer.y = THREE.MathUtils.clamp(-(((e.clientY - rect.top) / rect.height) * 2 - 1), -1, 1);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(260, Math.floor(entry.contentRect.width));
      const h = Math.max(260, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      // Keep the digital human generously framed on narrow portrait mobile viewports too
      const isNarrow = w < 520;
      camera.fov = isNarrow ? 39 : 34;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Pre-allocated scratch helpers (zero GC in loop)
    const dummy = new THREE.Object3D();
    const targetAccent = new THREE.Color('#38bdf8');
    const lookTarget = new THREE.Vector3(0, -0.05, 0);

    let blinkTimer = 2.6;
    let blinkProgress = 0;
    let isBlinking = false;
    let saccadeTimer = 1.8;
    let targetSaccadeX = 0;
    let targetSaccadeY = 0;
    let curGazeX = 0;
    let curGazeY = 0;
    let headRotX = 0;
    let headRotY = 0;
    let headRotZ = 0;
    let smoothedSpeech = 0;
    let smoothedListening = 0;
    let smoothedThinking = 0;
    let smoothedCamZ = 5.65;
    let prevTime = performance.now();
    let elapsed = 0;
    let destroyed = false;
    let frameId = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (sync) {
        gl.flush();
        const poll = () => {
          if (destroyed) {
            gl.deleteSync(sync);
            return;
          }
          const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    const tick = () => {
      if (destroyed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      elapsed += dt;

      const {
        orbState: curState,
        audioLevel: curAudio,
        frequencyData: curFreq,
        isListening: listening,
      } = stateRef.current;

      const isSpeaking = curState === 'speaking' || curAudio > 0.04;
      const isThinking = curState === 'thinking' || curState === 'executing' || curState === 'working';
      const isActivelyListening = listening || curState === 'listening';

      // Smooth state energy transitions
      smoothedListening = THREE.MathUtils.damp(smoothedListening, isActivelyListening ? 1 : 0, 5.5, dt);
      smoothedThinking = THREE.MathUtils.damp(smoothedThinking, isThinking ? 1 : 0, 4.5, dt);

      // Voice-reactive speaking intensity
      let speechTarget = 0;
      if (isSpeaking) {
        if (curFreq && curFreq.length > 10) {
          let sum = 0;
          for (let i = 2; i < 16; i++) sum += curFreq[i] || 0;
          speechTarget = Math.min(1, (sum / (14 * 255)) * 2.1);
        } else if (curAudio > 0.02) {
          speechTarget = Math.min(1, curAudio * 1.8);
        } else {
          speechTarget = Math.max(
            0,
            0.35 + Math.sin(elapsed * 12.6) * 0.24 + Math.sin(elapsed * 6.8) * 0.18 + Math.cos(elapsed * 18.4) * 0.12
          );
        }
      }
      smoothedSpeech = THREE.MathUtils.damp(smoothedSpeech, speechTarget, 12, dt);

      // Natural randomized blinking (with realistic fast close / gentle open curve)
      blinkTimer -= dt;
      if (blinkTimer <= 0 && !isBlinking) {
        isBlinking = true;
        blinkProgress = 0;
      }
      let blinkVal = 0;
      if (isBlinking) {
        blinkProgress += dt * 7.2;
        if (blinkProgress < 1) {
          blinkVal = Math.sin(blinkProgress * Math.PI);
        } else {
          isBlinking = false;
          blinkTimer = 2.8 + (Math.sin(elapsed * 11.3) * 0.5 + 0.5) * 3.4;
        }
      }

      // Natural micro-saccades + pointer gaze
      saccadeTimer -= dt;
      if (saccadeTimer <= 0) {
        saccadeTimer = 1.6 + (Math.cos(elapsed * 8.1) * 0.5 + 0.5) * 2.6;
        targetSaccadeX = Math.sin(elapsed * 17.3) * 0.35;
        targetSaccadeY = Math.cos(elapsed * 13.1) * 0.22;
      }
      const gazeGoalX = THREE.MathUtils.clamp(pointer.x * 0.72 + targetSaccadeX, -1, 1);
      const gazeGoalY = THREE.MathUtils.clamp(pointer.y * 0.55 + targetSaccadeY + (isThinking ? 0.22 : 0), -1, 1);
      curGazeX = THREE.MathUtils.damp(curGazeX, gazeGoalX, 8, dt);
      curGazeY = THREE.MathUtils.damp(curGazeY, gazeGoalY, 8, dt);

      // Natural breathing (0.24 Hz) + subtle floating levitation above holographic emitter
      const breath = Math.sin(elapsed * 1.5);
      hologramPivot.position.y = 0.03 + breath * 0.026;

      // Subtle living head tilt & attentive posture
      let targetHeadY = pointer.x * 0.14 + Math.sin(elapsed * 0.42) * 0.025;
      let targetHeadX = -pointer.y * 0.08 + Math.sin(elapsed * 0.31) * 0.015;
      let targetHeadZ = Math.sin(elapsed * 0.35) * 0.014;

      if (isActivelyListening) {
        targetHeadZ += 0.038;
        targetHeadX -= 0.02;
      } else if (isThinking) {
        targetHeadY += 0.07 + Math.sin(elapsed * 0.75) * 0.03;
        targetHeadX -= 0.032;
      } else if (isSpeaking) {
        targetHeadX += Math.sin(elapsed * 2.4) * 0.018;
        targetHeadY += Math.sin(elapsed * 1.3) * 0.032;
      }

      headRotX = THREE.MathUtils.damp(headRotX, targetHeadX, 4.2, dt);
      headRotY = THREE.MathUtils.damp(headRotY, targetHeadY, 4.2, dt);
      headRotZ = THREE.MathUtils.damp(headRotZ, targetHeadZ, 4.0, dt);
      hologramPivot.rotation.set(headRotX, headRotY, headRotZ);

      // State-reactive accent lighting harmony (JARVIS Electric Cyan / Royal Cobalt / Platinum Ice)
      if (isActivelyListening) {
        targetAccent.set('#22d3ee');
      } else if (isSpeaking) {
        targetAccent.set('#7dd3fc');
      } else if (isThinking) {
        targetAccent.set('#60a5fa');
      } else {
        targetAccent.set('#38bdf8');
      }

      holoUniforms.uTime.value = elapsed;
      holoUniforms.uBreath.value = breath;
      holoUniforms.uBlink.value = blinkVal;
      holoUniforms.uGaze.value.set(curGazeX, curGazeY);
      holoUniforms.uSpeech.value = smoothedSpeech;
      holoUniforms.uListening.value = smoothedListening;
      holoUniforms.uThinking.value = smoothedThinking;
      holoUniforms.uStateEnergy.value = Math.max(smoothedListening, smoothedThinking, smoothedSpeech);
      holoUniforms.uAccentColor.value.lerp(targetAccent, dt * 3.5);

      beamUniforms.uTime.value = elapsed;
      beamUniforms.uIntensity.value = 0.35 + smoothedListening * 0.45 + smoothedSpeech * 0.5 + smoothedThinking * 0.35;
      beamUniforms.uColor.value.lerp(targetAccent, dt * 3.5);

      cyanEmitterMat.emissive.lerp(targetAccent, dt * 3.5);
      cyanEmitterMat.emissiveIntensity = 1.15 + smoothedListening * 0.8 + smoothedSpeech * 0.9 + smoothedThinking * 0.5;
      pedestalPointLight.color.lerp(targetAccent, dt * 3.5);
      pedestalPointLight.intensity = 1.85 + smoothedListening * 0.9 + smoothedSpeech * 1.1;

      // Pedestal calibrated dial & radar halo smooth rotation
      const dialSpeed = 0.14 + smoothedThinking * 0.58 + smoothedListening * 0.25;
      dialMesh.rotation.z += dt * dialSpeed;
      radarHalo.rotation.z -= dt * dialSpeed * 1.35;

      // Multi-axis orbital gyroscope rings
      const orbitBoost = 1.0 + smoothedThinking * 2.4 + smoothedListening * 1.1 + smoothedSpeech * 0.8;
      orbitalRings[0].mesh.rotation.z += dt * 0.12 * orbitBoost;
      orbitalRings[1].mesh.rotation.z -= dt * 0.22 * orbitBoost;
      orbitalRings[1].mesh.rotation.y += dt * 0.08 * orbitBoost;
      orbitalRings[2].mesh.rotation.z += dt * 0.09 * orbitBoost;
      orbitalRings[2].mesh.rotation.x = 0.55 + Math.sin(elapsed * 0.35) * 0.08;
      orbitalRings[3].mesh.rotation.z -= dt * 0.31 * orbitBoost;
      orbitalRings[3].mesh.rotation.y -= dt * 0.12 * orbitBoost;

      for (let i = 0; i < orbitalRings.length; i++) {
        orbitalRings[i].mat.opacity =
          orbitalRings[i].baseOpacity + smoothedListening * 0.18 + smoothedThinking * 0.16 + smoothedSpeech * 0.14;
      }

      // 3D Voice Frequency Equalizer Ring around the holographic pedestal
      const eqRadius = 1.54;
      for (let i = 0; i < barCount; i++) {
        const angle = (i / barCount) * Math.PI * 2 + elapsed * 0.08;
        let energy = 0.08 + Math.sin(elapsed * 1.9 + i * 0.45) * 0.04;
        if (curFreq && curFreq.length > 0 && (isActivelyListening || isSpeaking)) {
          const bin = Math.floor((i / barCount) * Math.min(40, curFreq.length));
          energy = Math.max(0.12, (curFreq[bin] / 255) * 2.2);
        } else if (isSpeaking || isActivelyListening) {
          const baseAmp = isSpeaking ? smoothedSpeech : Math.max(0.32, curAudio * 2.4);
          energy = 0.14 + baseAmp * (0.65 + 0.55 * Math.abs(Math.sin(elapsed * 7.5 + i * 0.72)));
        } else if (isThinking) {
          energy = 0.12 + 0.32 * Math.pow(Math.sin(elapsed * 4.2 - i * 0.28) * 0.5 + 0.5, 3);
        }
        dummy.position.set(Math.cos(angle) * eqRadius, 0, Math.sin(angle) * eqRadius);
        dummy.rotation.set(0, -angle, 0);
        dummy.scale.set(1, Math.max(0.12, energy), 1);
        dummy.updateMatrix();
        eqRingMesh.setMatrixAt(i, dummy.matrix);
      }
      eqRingMesh.instanceMatrix.needsUpdate = true;
      barMat.color.lerp(targetAccent, dt * 4);
      barMat.opacity = 0.32 + Math.max(smoothedListening, smoothedSpeech, smoothedThinking * 0.7) * 0.52;

      // Rising subtle holographic light motes
      for (let i = 0; i < particleCount; i++) {
        const s = particleSeeds[i];
        const a = s.angle + elapsed * s.orbitSpeed * (1 + smoothedThinking * 0.8);
        const y = -1.62 + ((s.yOffset + elapsed * s.riseSpeed * (1 + smoothedListening * 0.6)) % 3.55);
        const radiusFade = s.radius * (1.0 + (y + 1.62) * 0.08);
        dummy.position.set(Math.cos(a) * radiusFade, y, Math.sin(a) * radiusFade * 0.65 - 0.2);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(s.scale * (1 - Math.max(0, (y - 1.2) * 0.45)));
        dummy.updateMatrix();
        particlesMesh.setMatrixAt(i, dummy.matrix);
      }
      particlesMesh.instanceMatrix.needsUpdate = true;

      // Smooth cinematic camera choreography (gentle focus pull when listening/speaking)
      const isNarrowViewport = (container.clientWidth || 720) < 520;
      const baseZ = isNarrowViewport ? 6.15 : 5.55;
      const targetCamZ = baseZ - smoothedListening * 0.24 - smoothedSpeech * 0.16 + smoothedThinking * 0.12;
      smoothedCamZ = THREE.MathUtils.damp(smoothedCamZ, targetCamZ, 3.2, dt);
      camera.position.x = THREE.MathUtils.damp(camera.position.x, pointer.x * 0.24, 3.0, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, 0.18 + pointer.y * 0.12, 3.0, dt);
      camera.position.z = smoothedCamZ;
      camera.lookAt(lookTarget);

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    frameId = requestAnimationFrame(tick);

    return () => {
      destroyed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      resizeObserver.disconnect();

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material?.dispose();
        }
      });
      portraitTex.dispose();
      dialTex.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, []);

  if (contextLost) {
    return (
      <div className={`relative flex flex-col items-center justify-center w-full h-full ${className}`}>
        <img
          src={hologramPortraitUrl}
          alt="SHEIKH AI Holographic Human Avatar"
          referrerPolicy="no-referrer"
          className="max-h-[70%] w-auto object-contain opacity-90 [mask-image:radial-gradient(ellipse_at_center,black_52%,transparent_94%)]"
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full select-none ${className}`}
      aria-label="SHEIKH AI Holographic Digital Human"
    />
  );
};

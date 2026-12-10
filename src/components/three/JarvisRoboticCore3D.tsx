import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { AIExpressionMood, AIOrbState, VoicePipelineState } from '../../types/database';
import { computeSolarSubpointClient } from '../../services/livingEarthApi';
import {
  enhanceCloudLayerMaterial,
  enhanceEarthSurfaceMaterial,
  getCachedPlanetaryTextures,
  PLANETARY_ATMOS_FRAGMENT,
  PLANETARY_ATMOS_VERTEX,
  type PlanetaryLodTier,
} from './PlanetaryEarthEngine';

export type LivingCorePhase =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'executing'
  | 'standby'
  | 'success'
  | 'error'
  | 'disconnected';

export type CoreCameraPreset = 'command' | 'orbital' | 'closeup' | 'zenith';

export type EarthLayerMode =
  | 'overview'
  | 'weather'
  | 'earthquakes'
  | 'satellites'
  | 'news'
  | 'timespace'
  | 'analytics';

export interface EarthFocusTarget {
  lat: number;
  lon: number;
  label: string;
  zoomDistance?: number;
  boundaryRings?: Array<Array<[number, number]>>;
  localTimeStr?: string;
  weatherStr?: string;
}

export interface EarthBeaconMarker {
  id: string;
  lat: number;
  lon: number;
  label: string;
  kind: 'earthquake' | 'disaster' | 'weather' | 'news' | 'city';
  magnitude?: number;
  severity?: string;
  url?: string;
}

export interface EarthSatellitePin {
  noradId: number;
  name: string;
  lat: number;
  lon: number;
  altitudeKm: number;
  isRealTelemetry?: boolean;
  groundTrack?: Array<[number, number]>;
}

export interface CoreTelemetrySnapshot {
  geminiOnline?: boolean;
  routerOnline?: boolean;
  latencyMs?: number | null;
  modelName?: string | null;
  activeTasksCount?: number;
  totalTasksCount?: number;
  agentsCount?: number;
  memoryCount?: number;
  pairedPhones?: number;
  micPermission?: string;
  cameraActive?: boolean;
  commandCount?: number;
  language?: string;
  voiceStateLabel?: string;
  earthTargetLabel?: string | null;
  earthTargetCoords?: string | null;
  earthTargetWeather?: string | null;
  earthLayerMode?: EarthLayerMode;
}

const CAMERA_PRESETS: Record<
  CoreCameraPreset,
  { yaw: number; pitch: number; dist: number; fov: number; targetY: number }
> = {
  command: { yaw: 0, pitch: 0.12, dist: 6.75, fov: 41, targetY: -0.26 },
  orbital: { yaw: 0.56, pitch: 0.28, dist: 6.85, fov: 38, targetY: -0.18 },
  closeup: { yaw: -0.22, pitch: 0.08, dist: 4.35, fov: 35, targetY: -0.1 },
  zenith: { yaw: 0.16, pitch: 0.8, dist: 6.95, fov: 40, targetY: -0.16 },
};

export interface JarvisRoboticCore3DProps {
  orbState: AIOrbState;
  aiMood: AIExpressionMood;
  voicePipelineState?: VoicePipelineState;
  audioLevel?: number;
  frequencyData?: Uint8Array | null;
  isListening?: boolean;
  isAgentWorking?: boolean;
  standby?: boolean;
  completionPulseKey?: number;
  themeAccentHex?: string;
  animationIntensity?: number;
  reducedMotion?: boolean;
  performanceMode?: 'high' | 'balanced' | 'eco';
  cameraPreset?: CoreCameraPreset;
  explodedAmount?: number;
  cinemaMode?: boolean;
  coreBrightness?: number;
  gazeOffset?: { x: number; y: number } | null;
  telemetrySnapshot?: CoreTelemetrySnapshot;
  earthFocus?: EarthFocusTarget | null;
  earthLayerMode?: EarthLayerMode;
  earthMarkers?: EarthBeaconMarker[];
  earthSatellites?: EarthSatellitePin[];
  onGlobeLocationClick?: (lat: number, lon: number) => void;
  onGlobeMarkerClick?: (marker: EarthBeaconMarker) => void;
  onSatellitePinClick?: (sat: EarthSatellitePin) => void;
  onCoreInteract?: () => void;
  hideStatusCaption?: boolean;
  className?: string;
}

function resolveLivingPhase(
  orbState: AIOrbState,
  isListening: boolean,
  isAgentWorking: boolean,
  voicePipelineState?: VoicePipelineState,
  standby?: boolean
): LivingCorePhase {
  if (voicePipelineState === 'ERROR') return 'error';
  if (orbState === 'disconnected') return 'disconnected';
  if (orbState === 'error') return 'error';
  if (voicePipelineState === 'SPEAKING' || orbState === 'speaking') return 'speaking';
  if (voicePipelineState === 'PROCESSING' || voicePipelineState === 'TRANSCRIBING') {
    return 'thinking';
  }
  if (voicePipelineState === 'SPEECH_DETECTED' || voicePipelineState === 'LISTENING') {
    return 'listening';
  }
  if (isListening || orbState === 'listening') return 'listening';
  if (isAgentWorking || orbState === 'executing' || orbState === 'working') return 'executing';
  if (orbState === 'thinking' || orbState === 'high_compute') return 'thinking';
  if (standby) return 'standby';
  if (orbState === 'celebrating') return 'success';
  return 'idle';
}

const PHASE_META: Record<LivingCorePhase, { label: string; subtitle: string; accentClass: string }> = {
  idle: {
    label: 'IDLE',
    subtitle: 'Standing by for your command',
    accentClass: 'text-cyan-300/85',
  },
  listening: {
    label: 'LISTENING',
    subtitle: 'Capturing live microphone audio',
    accentClass: 'text-cyan-200',
  },
  thinking: {
    label: 'PROCESSING',
    subtitle: 'Processing with Gemini intelligence',
    accentClass: 'text-sky-200',
  },
  speaking: {
    label: 'SPEAKING',
    subtitle: 'Voice output synchronized with audio',
    accentClass: 'text-cyan-100',
  },
  executing: {
    label: 'EXECUTING',
    subtitle: 'Coordinating active task & agents',
    accentClass: 'text-amber-200',
  },
  standby: {
    label: 'STANDBY',
    subtitle: 'Low-power orbital standby mode',
    accentClass: 'text-sky-300/80',
  },
  success: {
    label: 'SUCCESS',
    subtitle: 'Directive completed',
    accentClass: 'text-emerald-300',
  },
  error: {
    label: 'ERROR',
    subtitle: 'Attention required',
    accentClass: 'text-amber-300',
  },
  disconnected: {
    label: 'DISCONNECTED',
    subtitle: 'Connection interrupted',
    accentClass: 'text-amber-300',
  },
};



const LIGHT_BEAM_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LIGHT_BEAM_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uAudio;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float verticalFade = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.38, 1.0, vUv.y));
    float radial = sin(vUv.x * 3.14159265);
    float scan = 0.84 + 0.16 * sin(vUv.y * 26.0 - uTime * 4.2);
    vec3 col = mix(vec3(0.16, 0.68, 0.96), vec3(0.75, 0.94, 1.0), 1.0 - vUv.y);
    float alpha = verticalFade * radial * scan * uOpacity * (0.28 + uAudio * 0.42);
    gl_FragColor = vec4(col * 1.18, clamp(alpha, 0.0, 0.56));
  }
`;

const FLOOR_GRID_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLOOR_GRID_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uAccent;
  uniform float uIntensity;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float angle = atan(p.y, p.x);
    float ringWave = abs(fract(r * 4.5 - uTime * 0.05) - 0.5);
    float rings = smoothstep(0.024, 0.005, ringWave);

    float spokes = smoothstep(0.014, 0.003, abs(sin(angle * 8.0)));
    float fade = pow(1.0 - r, 2.15) * smoothstep(0.18, 0.36, r);
    float glow = (rings * 0.4 + spokes * 0.12) * fade * uIntensity;
    gl_FragColor = vec4(uAccent * 0.85, clamp(glow * 0.22, 0.0, 0.16));
  }
`;

const VOLUMETRIC_HALO_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const VOLUMETRIC_HALO_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uAudio;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uGold;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float d = length(p);
    float angle = atan(p.y, p.x);

    float coreGlow = exp(-d * d * 4.4);
    float outerHalo = exp(-d * d * 1.8) * (1.0 - smoothstep(0.72, 1.0, d));
    float rays = 0.85 + 0.15 * sin(angle * 6.0 - uTime * 0.45) * cos(angle * 3.0 + uTime * 0.3);

    vec3 col = mix(uPrimary, uSecondary, smoothstep(0.22, 0.78, d));
    col = mix(col, uGold, smoothstep(0.75, 1.0, sin(angle * 3.0 - uTime * 0.38)) * 0.12 * outerHalo);

    float alpha = (coreGlow * 0.09 + outerHalo * 0.07 * rays) * (0.72 + uAudio * 0.3);
    gl_FragColor = vec4(col * (0.8 + uAudio * 0.24), clamp(alpha, 0.0, 0.17));
  }
`;

const EARTH_ATMOS_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const EARTH_ATMOS_FRAGMENT = /* glsl */ `
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPos);
    float rim = pow(clamp(1.0 - abs(dot(N, V)), 0.0, 1.0), 4.6);
    vec3 col = mix(vec3(0.04, 0.28, 0.62), vec3(0.22, 0.72, 0.94), rim);
    gl_FragColor = vec4(col * (0.85 + uIntensity * 0.18), clamp(rim * 0.65, 0.0, 0.68));
  }
`;

const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();
const _themeAccent = new THREE.Color('#38bdf8');
const _cCyan = new THREE.Color('#38bdf8');
const _cCyanWhite = new THREE.Color('#e0f2fe');
const _cEmerald = new THREE.Color('#10b981');
const _cBlue = new THREE.Color('#0284c7');
const _cRayleigh = new THREE.Color('#60a5fa');
const _cTwilight = new THREE.Color('#d49a6a');
const _cSteel = new THREE.Color('#94a3b8');
const _cChampagne = new THREE.Color('#d4b26a');
const _cGold = new THREE.Color('#e2c078');
const _cAmber = new THREE.Color('#d97706');
const _cAmberWarm = new THREE.Color('#eab308');
const _sunDirWorld = new THREE.Vector3(0.6, 0.35, 0.72).normalize();

const CONTINENT_POLYGONS: Array<Array<[number, number]>> = [
  // North America
  [
    [130, 82], [176, 68], [244, 62], [308, 72], [338, 108], [305, 134],
    [296, 166], [264, 198], [244, 212], [228, 232], [242, 248], [218, 242],
    [196, 212], [178, 180], [156, 152], [122, 128],
  ],
  // Greenland
  [[348, 34], [408, 28], [428, 62], [392, 96], [358, 86], [344, 58]],
  // South America
  [
    [252, 248], [296, 254], [342, 288], [360, 326], [338, 368], [312, 412],
    [284, 448], [268, 434], [266, 376], [250, 324], [242, 280],
  ],
  // Europe
  [
    [468, 108], [498, 88], [546, 76], [588, 82], [586, 128], [566, 152],
    [538, 164], [504, 162], [472, 154], [456, 134],
  ],
  // UK & Ireland
  [[454, 108], [468, 106], [470, 128], [456, 130]],
  // Africa
  [
    [458, 174], [516, 168], [562, 184], [596, 224], [624, 250], [608, 296],
    [588, 348], [558, 396], [532, 396], [516, 344], [502, 296], [468, 256],
    [448, 214],
  ],
  // Madagascar
  [[614, 328], [628, 322], [622, 362], [608, 356]],
  // Asia
  [
    [586, 78], [678, 64], [786, 68], [888, 82], [948, 104], [916, 146],
    [872, 176], [858, 208], [824, 238], [788, 244], [752, 254], [724, 232],
    [694, 254], [668, 232], [642, 214], [612, 224], [574, 198], [564, 166],
    [584, 132],
  ],
  // Japan
  [[886, 146], [906, 138], [912, 166], [892, 182], [880, 168]],
  // Indonesia / Maritime SE Asia
  [[768, 272], [818, 274], [848, 288], [824, 304], [776, 294]],
  // Australia
  [[792, 324], [846, 314], [888, 336], [896, 378], [858, 404], [804, 392], [782, 358]],
  // New Zealand
  [[926, 386], [944, 374], [946, 404], [924, 412]],
  // Antarctica subtle polar shelf
  [[60, 474], [280, 466], [520, 470], [780, 468], [970, 474], [1024, 512], [0, 512]],
];



// Geographic lat/lon pairs for 3D network connection arcs around the sphere
const NETWORK_CITIES_LATLON: Array<[number, number]> = [
  [40.7, -74.0], // New York
  [37.7, -122.4], // San Francisco
  [51.5, -0.1], // London
  [48.8, 2.3], // Paris
  [25.2, 55.3], // Dubai
  [28.6, 77.2], // New Delhi
  [1.3, 103.8], // Singapore
  [35.7, 139.7], // Tokyo
  [31.2, 121.5], // Shanghai
  [-23.5, -46.6], // Sao Paulo
  [-33.8, 151.2], // Sydney
  [30.0, 31.2], // Cairo
];

function latLonToVec3(latDeg: number, lonDeg: number, radius: number): THREE.Vector3 {
  const phi = (90 - latDeg) * (Math.PI / 180);
  const theta = (lonDeg + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}



function createMetallicCoreBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#707070';
    ctx.fillRect(0, 0, 512, 256);
    for (let y = 0; y < 256; y += 2) {
      const shade = 104 + ((y * 17) % 24);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, 512, 1);
    }
    ctx.strokeStyle = '#2c2c2c';
    ctx.lineWidth = 2;
    for (let x = 0; x < 512; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 32; y < 256; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 120);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.74)');
    grad.addColorStop(0.5, 'rgba(2, 6, 18, 0.36)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHologramPanelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 160);
    ctx.fillStyle = 'rgba(8, 38, 72, 0.45)';
    ctx.fillRect(6, 6, 244, 148);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(6, 6, 244, 148);

    ctx.fillStyle = 'rgba(34, 211, 238, 0.55)';
    ctx.fillRect(18, 18, 86, 6);
    ctx.fillStyle = 'rgba(125, 211, 252, 0.32)';
    ctx.fillRect(114, 18, 120, 6);

    for (let i = 0; i < 6; i++) {
      const y = 38 + i * 17;
      const w = 70 + ((i * 47) % 130);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.45)' : 'rgba(103, 232, 249, 0.28)';
      ctx.fillRect(18, y, w, 5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

type HoloDisplayKind = 'geo_map' | 'orbital_track' | 'network_links' | 'analytics';

function drawHoloDisplayCanvas(
  canvas: HTMLCanvasElement,
  kind: HoloDisplayKind,
  snap: CoreTelemetrySnapshot,
  phase: LivingCorePhase
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  // Smoked obsidian glass backing
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, 'rgba(7, 13, 22, 0.78)');
  bg.addColorStop(0.5, 'rgba(10, 20, 34, 0.62)');
  bg.addColorStop(1, 'rgba(5, 10, 17, 0.84)');
  ctx.fillStyle = bg;
  ctx.fillRect(8, 8, W - 16, H - 16);

  // Fine grid hairlines
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 24; x < W - 16; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, H - 12);
    ctx.stroke();
  }
  for (let y = 24; y < H - 16; y += 28) {
    ctx.beginPath();
    ctx.moveTo(12, y);
    ctx.lineTo(W - 12, y);
    ctx.stroke();
  }

  // Outer border + restrained champagne-gold corner brackets
  ctx.strokeStyle = phase === 'error' ? 'rgba(217, 119, 6, 0.55)' : 'rgba(56, 189, 248, 0.34)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(8, 8, W - 16, H - 16);

  const corner = (bx: number, by: number, sx: number, sy: number) => {
    ctx.strokeStyle = 'rgba(212, 178, 106, 0.88)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(bx + sx * 22, by);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx, by + sy * 22);
    ctx.stroke();
  };
  corner(8, 8, 1, 1);
  corner(W - 8, 8, -1, 1);
  corner(8, H - 8, 1, -1);
  corner(W - 8, H - 8, -1, -1);

  const titles: Record<HoloDisplayKind, [string, string]> = {
    geo_map: ['GLOBAL GEOGRAPHIC MAP', 'CONTINENTAL PROJECTION // GEMINI LINK'],
    orbital_track: ['ORBITAL & HARDWARE LINK', 'SATELLITE PLANES // DEVICE ACCESS'],
    network_links: ['GLOBAL NETWORK ACTIVITY', 'INTERCONTINENTAL RELAY // MEMORY'],
    analytics: ['SYSTEM INTELLIGENCE', 'REAL-TIME ENGINE // RESPONSE TELEMETRY'],
  };

  ctx.fillStyle = 'rgba(212, 178, 106, 0.94)';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillText(titles[kind][0], 24, 38);

  ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
  ctx.font = '500 10px "JetBrains Mono", monospace';
  ctx.fillText(titles[kind][1], 24, 55);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(24, 65);
  ctx.lineTo(W - 24, 65);
  ctx.stroke();

  const drawRow = (label: string, value: string, y: number, valColor = '#bae6fd') => {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.font = '500 12px "JetBrains Mono", monospace';
    ctx.fillText(label, 24, y);
    ctx.fillStyle = valColor;
    ctx.font = '600 12px "JetBrains Mono", monospace';
    const w = ctx.measureText(value).width;
    ctx.fillText(value, W - 24 - w, y);
  };

  if (kind === 'geo_map') {
    // Stylized geographic map projection with real engine readiness beneath
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.strokeRect(24, 78, W - 48, 182);

    const drawMiniPoly = (pts: Array<[number, number]>) => {
      ctx.beginPath();
      pts.forEach(([px, py], idx) => {
        const mx = 24 + (px / 1024) * (W - 48);
        const my = 78 + (py / 512) * 182;
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.closePath();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.62)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    };
    CONTINENT_POLYGONS.slice(0, -1).forEach(drawMiniPoly);

    // Champagne-gold geodesic relay arcs on map
    ctx.strokeStyle = 'rgba(212, 178, 106, 0.72)';
    ctx.lineWidth = 1.3;
    const mapHubs: Array<[number, number]> = [
      [250, 160],
      [490, 128],
      [620, 200],
      [790, 185],
      [888, 162],
      [845, 365],
    ];
    for (let i = 0; i < mapHubs.length - 1; i++) {
      const [x1, y1] = mapHubs[i];
      const [x2, y2] = mapHubs[i + 1];
      const mx1 = 24 + (x1 / 1024) * (W - 48);
      const my1 = 78 + (y1 / 512) * 182;
      const mx2 = 24 + (x2 / 1024) * (W - 48);
      const my2 = 78 + (y2 / 512) * 182;
      ctx.beginPath();
      ctx.moveTo(mx1, my1);
      ctx.quadraticCurveTo((mx1 + mx2) * 0.5, Math.min(my1, my2) - 18, mx2, my2);
      ctx.stroke();
    }
    mapHubs.forEach(([hx, hy]) => {
      ctx.beginPath();
      ctx.arc(24 + (hx / 1024) * (W - 48), 78 + (hy / 512) * 182, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#d4b26a';
      ctx.fill();
    });

    if (snap.earthTargetLabel) {
      drawRow('TARGET SECTOR', snap.earthTargetLabel.slice(0, 20).toUpperCase(), 292, '#d4b26a');
      drawRow('COORDINATES', snap.earthTargetCoords || 'LOCKED', 320, '#7dd3fc');
      drawRow(
        'ATMOSPHERE',
        (snap.earthTargetWeather || snap.earthLayerMode || 'OVERVIEW').slice(0, 20).toUpperCase(),
        348,
        '#e2e8f0'
      );
    } else {
      drawRow(
        'GEMINI PROVIDER',
        snap.geminiOnline ? 'ONLINE' : 'KEY REQUIRED',
        292,
        snap.geminiOnline ? '#6ee7b7' : '#fcd34d'
      );
      drawRow(
        'COMMAND ROUTER',
        snap.routerOnline ? 'CONNECTED' : 'STANDBY',
        320,
        snap.routerOnline ? '#7dd3fc' : '#94a3b8'
      );
      drawRow(
        'EARTH LAYER',
        (snap.earthLayerMode || 'OVERVIEW').toUpperCase(),
        348,
        '#e2e8f0'
      );
    }
  } else if (kind === 'orbital_track') {
    // Concentric orbital plane tracking diagram + real hardware & device status
    const cx = W * 0.5;
    const cy = 166;
    [76, 56, 36].forEach((r, idx) => {
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.45, r * 0.72, idx === 1 ? -0.35 : 0.25, 0, Math.PI * 2);
      ctx.strokeStyle = idx === 1 ? 'rgba(212, 178, 106, 0.72)' : 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.stroke();

    // Satellite dots along rings
    [
      [cx + 84, cy - 18],
      [cx - 72, cy + 28],
      [cx + 26, cy - 46],
    ].forEach(([sx, sy]) => {
      ctx.beginPath();
      ctx.arc(sx, sy, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#d4b26a';
      ctx.fill();
    });

    const micLabel = (snap.micPermission || 'unknown').toUpperCase();
    drawRow(
      'MICROPHONE',
      micLabel,
      274,
      micLabel === 'GRANTED' ? '#6ee7b7' : micLabel === 'DENIED' ? '#fcd34d' : '#7dd3fc'
    );
    drawRow(
      'CAMERA VISION',
      snap.cameraActive ? 'ACTIVE' : 'OFF (PRIVACY)',
      304,
      snap.cameraActive ? '#d4b26a' : '#94a3b8'
    );
    drawRow(
      'PAIRED PHONES',
      snap.pairedPhones && snap.pairedPhones > 0 ? `${snap.pairedPhones} LINKED` : 'NONE PAIRED',
      334,
      snap.pairedPhones && snap.pairedPhones > 0 ? '#7dd3fc' : '#94a3b8'
    );
    drawRow('ORBITAL MODE', (snap.earthLayerMode || '3 INCLINED PLANES').toUpperCase(), 364, '#e2e8f0');
  } else if (kind === 'network_links') {
    // Global connection arc schematic + real session counts
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
    ctx.strokeRect(24, 78, W - 48, 148);
    const nodes: Array<[number, number]> = [
      [78, 178],
      [146, 118],
      [234, 152],
      [322, 110],
      [394, 174],
      [432, 134],
    ];
    for (let i = 0; i < nodes.length - 1; i++) {
      const [x1, y1] = nodes[i];
      const [x2, y2] = nodes[i + 1];
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.72)' : 'rgba(212, 178, 106, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) * 0.5, Math.min(y1, y2) - 24, x2, y2);
      ctx.stroke();
    }
    nodes.forEach(([nx, ny], idx) => {
      ctx.beginPath();
      ctx.arc(nx, ny, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = idx % 2 === 0 ? '#38bdf8' : '#d4b26a';
      ctx.fill();
    });

    const cmds = snap.commandCount ?? 0;
    const mems = snap.memoryCount ?? 0;
    const activeT = snap.activeTasksCount ?? 0;
    const totalT = snap.totalTasksCount ?? 0;
    const agents = snap.agentsCount ?? 20;

    drawRow('SESSION COMMANDS', String(cmds), 262, '#e2e8f0');
    drawRow('MEMORY RECORDS', String(mems), 292, '#7dd3fc');
    drawRow('ACTIVE TASKS', `${activeT} / ${totalT}`, 322, activeT > 0 ? '#d4b26a' : '#94a3b8');
    drawRow('AGENT ROSTER', `${agents} REGISTERED`, 352, '#bae6fd');
  } else {
    // System Intelligence & Real Engine Telemetry
    const stateStr = (snap.voiceStateLabel || phase).toUpperCase();
    const isErr = phase === 'error' || phase === 'disconnected';
    const ringCx = 104;
    const ringCy = 152;
    ctx.beginPath();
    ctx.arc(ringCx, ringCy, 52, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 7;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(
      ringCx,
      ringCy,
      52,
      -Math.PI * 0.5,
      -Math.PI * 0.5 + Math.PI * (snap.geminiOnline ? 1.68 : 0.6)
    );
    ctx.strokeStyle = isErr ? 'rgba(217, 119, 6, 0.9)' : 'rgba(56, 189, 248, 0.88)';
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(ringCx, ringCy, 36, -Math.PI * 0.3, Math.PI * 1.1);
    ctx.strokeStyle = 'rgba(212, 178, 106, 0.85)';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#f1f5f9';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    const labelW = ctx.measureText(stateStr).width;
    ctx.fillText(stateStr, ringCx - labelW * 0.5, ringCy + 5);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText('CORE STATE', 184, 116);
    ctx.fillStyle = isErr ? '#fcd34d' : '#7dd3fc';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText(stateStr, 184, 134);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText('LAST LATENCY', 184, 166);
    ctx.fillStyle = snap.latencyMs != null ? '#d4b26a' : '#94a3b8';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText(snap.latencyMs != null ? `${snap.latencyMs} MS` : 'AWAITING CMD', 184, 184);

    // Clean model & readiness rows
    drawRow('AI PROVIDER', 'GOOGLE GEMINI', 252, '#bae6fd');
    drawRow(
      'ACTIVE MODEL',
      snap.modelName ? snap.modelName.replace(/^models\//, '').toUpperCase() : 'LOW-LATENCY STREAM',
      284,
      '#e2e8f0'
    );
    drawRow(
      'ENGINE STATUS',
      snap.geminiOnline ? 'READY' : 'UNCONFIGURED',
      316,
      snap.geminiOnline ? '#6ee7b7' : '#fcd34d'
    );
    drawRow('AUDIO STREAM', phase === 'listening' || phase === 'speaking' ? 'ACTIVE' : 'STANDBY', 348, '#7dd3fc');
  }
}

function createCurvedHudPanelGeometry(
  width: number,
  height: number,
  curveRadius: number,
  segW = 24
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, segW, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const angle = x / curveRadius;
    pos.setXYZ(i, curveRadius * Math.sin(angle), y, curveRadius * (1 - Math.cos(angle)));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createCurvedPanelRimGeometry(
  width: number,
  yOffset: number,
  curveRadius: number,
  radiusTube = 0.006
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const segs = 20;
  for (let i = 0; i <= segs; i++) {
    const x = -width * 0.5 + (i / segs) * width;
    const angle = x / curveRadius;
    pts.push(new THREE.Vector3(curveRadius * Math.sin(angle), yOffset, curveRadius * (1 - Math.cos(angle))));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), segs, radiusTube, 6, false);
}



function createBridgeDeckTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bg = ctx.createRadialGradient(512, 512, 36, 512, 512, 512);
    bg.addColorStop(0, '#0c111a');
    bg.addColorStop(0.32, '#06090e');
    bg.addColorStop(0.68, '#030508');
    bg.addColorStop(1, '#020305');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 1024);

    [138, 202, 272, 355, 438, 498].forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(512, 512, r, 0, Math.PI * 2);
      ctx.strokeStyle = idx === 1 ? 'rgba(148, 163, 184, 0.24)' : 'rgba(100, 116, 139, 0.12)';
      ctx.lineWidth = idx === 1 ? 2.2 : 1.2;
      ctx.stroke();
    });

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(512 + Math.cos(a) * 124, 512 + Math.sin(a) * 124);
      ctx.lineTo(512 + Math.cos(a) * 505, 512 + Math.sin(a) * 505);
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(148, 163, 184, 0.15)' : 'rgba(71, 85, 105, 0.1)';
      ctx.lineWidth = i % 4 === 0 ? 1.8 : 1;
      ctx.stroke();
    }

    [0.25, 0.75, 1.25, 1.75].forEach((m) => {
      ctx.beginPath();
      ctx.arc(512, 512, 272, m * Math.PI - 0.14, m * Math.PI + 0.14);
      ctx.strokeStyle = 'rgba(212, 178, 106, 0.36)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildMiniatureSatelliteGroup(
  goldMat: THREE.Material,
  steelMat: THREE.Material,
  solarMat: THREE.Material,
  beaconMat: THREE.Material,
  track: <T extends { dispose: () => void }>(obj: T) => T
): THREE.Group {
  const sat = new THREE.Group();
  const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.022, 0.024)), goldMat);
  const dish = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.004, 0.01, 10)), steelMat);
  dish.position.set(0, -0.014, 0);
  const wingGeo = track(new THREE.BoxGeometry(0.055, 0.003, 0.018));
  const wingL = new THREE.Mesh(wingGeo, solarMat);
  wingL.position.set(-0.044, 0, 0);
  const wingR = new THREE.Mesh(wingGeo, solarMat);
  wingR.position.set(0.044, 0, 0);
  const beacon = new THREE.Mesh(track(new THREE.SphereGeometry(0.006, 6, 6)), beaconMat);
  beacon.position.set(0, 0.016, 0);
  sat.add(body, dish, wingL, wingR, beacon);
  return sat;
}

export const JarvisRoboticCore3D: React.FC<JarvisRoboticCore3DProps> = ({
  orbState,
  aiMood,
  voicePipelineState,
  audioLevel = 0,
  frequencyData = null,
  isListening = false,
  isAgentWorking = false,
  standby = false,
  completionPulseKey = 0,
  themeAccentHex = '#22d3ee',
  animationIntensity = 1.0,
  reducedMotion = false,
  performanceMode = 'high',
  cameraPreset = 'command',
  explodedAmount = 0,
  cinemaMode = false,
  coreBrightness = 1.0,
  gazeOffset = null,
  telemetrySnapshot,
  earthFocus = null,
  earthLayerMode = 'overview',
  earthMarkers = [],
  earthSatellites = [],
  onGlobeLocationClick,
  onGlobeMarkerClick,
  onSatellitePinClick,
  onCoreInteract,
  hideStatusCaption = false,
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const phase = resolveLivingPhase(orbState, isListening, isAgentWorking, voicePipelineState, standby);

  const liveRef = useRef({
    phase,
    aiMood,
    audioLevel,
    frequencyData,
    themeAccentHex,
    animationIntensity,
    reducedMotion,
    coreBrightness,
    gazeOffset,
    cameraPreset,
    explodedAmount,
    telemetrySnapshot: telemetrySnapshot || {},
    telemetryVersion: 1,
    earthFocus: earthFocus as EarthFocusTarget | null,
    earthLayerMode: earthLayerMode as EarthLayerMode,
    earthMarkers: earthMarkers as EarthBeaconMarker[],
    earthSatellites: earthSatellites as EarthSatellitePin[],
    overlayVersion: 1,
    onGlobeLocationClick,
    onGlobeMarkerClick,
    onSatellitePinClick,
    completionFlash: 0,
    interactFlash: 0,
    pointerX: 0,
    pointerY: 0,
    userOrbitYaw: 0,
    userOrbitPitch: 0,
    userZoomOffset: 0,
    suppressNextClick: false,
    handledGlobePick: false,
  });

  useEffect(() => {
    liveRef.current.phase = phase;
    liveRef.current.aiMood = aiMood;
    liveRef.current.audioLevel = audioLevel;
    liveRef.current.frequencyData = frequencyData;
    liveRef.current.themeAccentHex = themeAccentHex || '#22d3ee';
    liveRef.current.animationIntensity = Math.max(0.25, Math.min(2.0, animationIntensity || 1.0));
    liveRef.current.reducedMotion = Boolean(reducedMotion);
    liveRef.current.coreBrightness = Math.max(0.5, Math.min(2.0, coreBrightness || 1.0));
    liveRef.current.gazeOffset = gazeOffset || null;
    liveRef.current.explodedAmount = Math.max(0, Math.min(1, explodedAmount || 0));
    liveRef.current.onGlobeLocationClick = onGlobeLocationClick;
    liveRef.current.onGlobeMarkerClick = onGlobeMarkerClick;
    liveRef.current.onSatellitePinClick = onSatellitePinClick;
  }, [
    phase,
    aiMood,
    audioLevel,
    frequencyData,
    themeAccentHex,
    animationIntensity,
    reducedMotion,
    coreBrightness,
    gazeOffset,
    explodedAmount,
    onGlobeLocationClick,
    onGlobeMarkerClick,
    onSatellitePinClick,
  ]);

  useEffect(() => {
    liveRef.current.earthFocus = earthFocus || null;
    liveRef.current.earthLayerMode = earthLayerMode || 'overview';
    liveRef.current.earthMarkers = earthMarkers || [];
    liveRef.current.earthSatellites = earthSatellites || [];
    liveRef.current.overlayVersion += 1;
    if (earthFocus) {
      liveRef.current.userOrbitYaw = 0;
      liveRef.current.userOrbitPitch = 0;
      liveRef.current.userZoomOffset = 0;
    }
  }, [earthFocus, earthLayerMode, earthMarkers, earthSatellites]);

  useEffect(() => {
    liveRef.current.telemetrySnapshot = telemetrySnapshot || {};
    liveRef.current.telemetryVersion += 1;
  }, [telemetrySnapshot, phase]);

  useEffect(() => {
    liveRef.current.cameraPreset = cameraPreset;
    liveRef.current.userOrbitYaw = 0;
    liveRef.current.userOrbitPitch = 0;
    liveRef.current.userZoomOffset = 0;
  }, [cameraPreset]);

  const prevPulseKeyRef = useRef(completionPulseKey);
  useEffect(() => {
    if (completionPulseKey !== prevPulseKeyRef.current) {
      prevPulseKeyRef.current = completionPulseKey;
      liveRef.current.completionFlash = 1.0;
    }
  }, [completionPulseKey]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
        if (!probeGl) return true;
        const ext = probeGl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probeGl.RENDERER;
        const gpu = String(probeGl.getParameter(param) || '');
        probeGl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    const isEco = performanceMode === 'eco';
    const isBalanced = performanceMode === 'balanced';

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && !isEco,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: isEco ? 'low-power' : 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const getEffectiveDpr = (w: number, h: number) => {
      if (isSoftwareGl) {
        return w * h > 1_100_000 ? 0.68 : 0.9;
      }
      const maxDpr = isEco ? 1 : isBalanced ? 1.5 : 2;
      return Math.min(window.devicePixelRatio || 1, maxDpr);
    };
    const initW = container.clientWidth || 640;
    const initH = Math.max(1, container.clientHeight || 420);
    renderer.setPixelRatio(getEffectiveDpr(initW, initH));
    renderer.setSize(initW, initH);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
    };
    const onContextRestored = () => {
      const w = container.clientWidth || 640;
      const h = Math.max(1, container.clientHeight || 420);
      renderer.setPixelRatio(getEffectiveDpr(w, h));
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x010205);
    scene.fog = new THREE.FogExp2(0x010205, 0.0085);
    const camera = new THREE.PerspectiveCamera(
      36,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 420),
      0.1,
      90
    );
    camera.position.set(0, 0.14, 6.4);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.44;

    // Physical planetary sunlight + restrained bridge architectural lighting
    const hemiLight = new THREE.HemisphereLight(0x94a3b8, 0x020306, 0.2);
    scene.add(hemiLight);

    const sunEarthLight = new THREE.DirectionalLight(0xfffaf0, 2.55);
    sunEarthLight.position.set(4.8, 2.6, 5.4);
    scene.add(sunEarthLight);

    const keyLight = new THREE.PointLight(0x38bdf8, 1.35, 16, 1.75);
    keyLight.position.set(3.2, 2.5, 3.8);
    scene.add(keyLight);

    const fillLight = new THREE.PointLight(0xd4b26a, 0.72, 15, 1.85);
    fillLight.position.set(-3.8, -1.3, 3.0);
    scene.add(fillLight);

    const backRimLight = new THREE.PointLight(0x94a3b8, 1.15, 16, 1.65);
    backRimLight.position.set(-2.1, 2.4, -3.5);
    scene.add(backRimLight);

    const orbitalSunLight = new THREE.DirectionalLight(0xe2e8f0, 0.75);
    orbitalSunLight.position.set(14, 9, 4);
    scene.add(orbitalSunLight);

    const masterGroup = new THREE.Group();
    masterGroup.scale.setScalar(0.92);
    scene.add(masterGroup);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(obj: T): T => {
      disposables.push(obj);
      return obj;
    };

    const lodTier: PlanetaryLodTier = isSoftwareGl || isEco ? 'eco' : isBalanced ? 'balanced' : 'high';
    const planetaryBundle = getCachedPlanetaryTextures(lodTier);
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    planetaryBundle.albedoTex.anisotropy = maxAniso;
    planetaryBundle.normalTex.anisotropy = maxAniso;
    planetaryBundle.emissiveTex.anisotropy = maxAniso;
    planetaryBundle.cloudsTex.anisotropy = maxAniso;

    // =========================================================================
    // LAYER 0: DEEP BLACK SPACE & SPACESHIP BRIDGE PANORAMIC ENVIRONMENT
    // =========================================================================
    const bridgeEnvGroup = new THREE.Group();
    scene.add(bridgeEnvGroup);

    // Subtle deep-space starfield with realistic multi-magnitude blackbody tints
    const starCount = isEco ? 240 : isBalanced ? 420 : 620;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = i * 2.3999632;
      starPositions[i * 3] = (((i * 73) % 64) - 32) + Math.cos(theta) * 1.8;
      starPositions[i * 3 + 1] = (((i * 41) % 32) - 13) + Math.sin(theta) * 1.2;
      starPositions[i * 3 + 2] = -24 - ((i * 19) % 16);

      const mag = 0.42 + ((i * 37) % 100) / 170;
      const tintPick = i % 9;
      if (tintPick === 0) {
        starColors[i * 3] = 0.82 * mag;
        starColors[i * 3 + 1] = 0.9 * mag;
        starColors[i * 3 + 2] = 1.0 * mag;
      } else if (tintPick === 1) {
        starColors[i * 3] = 1.0 * mag;
        starColors[i * 3 + 1] = 0.94 * mag;
        starColors[i * 3 + 2] = 0.84 * mag;
      } else {
        starColors[i * 3] = 0.94 * mag;
        starColors[i * 3 + 1] = 0.96 * mag;
        starColors[i * 3 + 2] = 1.0 * mag;
      }
    }
    const starGeo = track(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starField = new THREE.Points(
      starGeo,
      track(
        new THREE.PointsMaterial({
          size: 0.052,
          vertexColors: true,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        })
      )
    );
    bridgeEnvGroup.add(starField);

    // Sweeping Orbital Planet Earth curved gracefully across panoramic bridge window
    const earthGroup = new THREE.Group();
    earthGroup.position.set(1.2, -31.8, -34.0);
    earthGroup.rotation.z = -0.05;
    bridgeEnvGroup.add(earthGroup);

    const earthMesh = new THREE.Mesh(
      track(new THREE.SphereGeometry(34.0, isEco ? 40 : 72, isEco ? 40 : 72)),
      track(
        new THREE.MeshStandardMaterial({
          map: planetaryBundle.albedoTex,
          normalMap: planetaryBundle.normalTex,
          normalScale: new THREE.Vector2(0.55, 0.55),
          roughnessMap: planetaryBundle.roughnessTex,
          roughness: 0.88,
          metalness: 0.05,
          emissiveMap: planetaryBundle.emissiveTex,
          emissive: 0xffe09c,
          emissiveIntensity: 0.34,
        })
      )
    );
    earthGroup.add(earthMesh);

    const earthAtmosUniforms = { uIntensity: { value: 0.92 } };
    const earthAtmosMesh = new THREE.Mesh(
      track(new THREE.SphereGeometry(34.7, isEco ? 36 : 64, isEco ? 36 : 64)),
      track(
        new THREE.ShaderMaterial({
          vertexShader: EARTH_ATMOS_VERTEX,
          fragmentShader: EARTH_ATMOS_FRAGMENT,
          uniforms: earthAtmosUniforms,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.BackSide,
        })
      )
    );
    earthGroup.add(earthAtmosMesh);

    const moonMesh = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.92, 32, 32)),
      track(
        new THREE.MeshStandardMaterial({
          map: planetaryBundle.moonTex,
          color: 0xcbd5e1,
          roughness: 0.94,
          metalness: 0.02,
          emissive: 0x0f172a,
          emissiveIntensity: 0.05,
        })
      )
    );
    moonMesh.position.set(-8.6, 3.65, -27.5);
    moonMesh.rotation.y = 0.55;
    bridgeEnvGroup.add(moonMesh);

    // Bridge architecture framing
    const bridgeFrameMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x0a0d13,
        metalness: 0.9,
        roughness: 0.34,
        envMapIntensity: 1.05,
      })
    );
    const bridgeSteelTrimMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x3b4758,
        metalness: 0.92,
        roughness: 0.28,
        anisotropy: 0.65,
        envMapIntensity: 0.68,
      })
    );
    const champagneGoldMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd4b26a,
        emissive: 0x8a6d32,
        emissiveIntensity: 0.24,
        metalness: 0.92,
        roughness: 0.22,
      })
    );
    const cyanBridgeAccentMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const steelBridgeAccentMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );

    const canopyGlass = new THREE.Mesh(
      track(new THREE.CylinderGeometry(11.4, 11.4, 8.2, 48, 1, true, Math.PI * 0.7, Math.PI * 0.6)),
      track(
        new THREE.MeshPhysicalMaterial({
          color: 0x0b1320,
          metalness: 0.1,
          roughness: 0.08,
          transparent: true,
          opacity: 0.04,
          reflectivity: 0.85,
          side: THREE.BackSide,
          depthWrite: false,
        })
      )
    );
    canopyGlass.position.set(0, 0.2, -5.8);
    bridgeEnvGroup.add(canopyGlass);

    const upperArch = new THREE.Mesh(
      track(new THREE.TorusGeometry(9.6, 0.28, 12, 96, Math.PI * 0.74)),
      bridgeFrameMat
    );
    upperArch.position.set(0, 3.65, -5.8);
    upperArch.rotation.set(0.35, 0, Math.PI * 0.13);
    bridgeEnvGroup.add(upperArch);

    const upperGoldTrim = new THREE.Mesh(
      track(new THREE.TorusGeometry(9.32, 0.028, 8, 96, Math.PI * 0.72)),
      champagneGoldMat
    );
    upperGoldTrim.position.set(0, 3.45, -5.62);
    upperGoldTrim.rotation.set(0.35, 0, Math.PI * 0.14);
    bridgeEnvGroup.add(upperGoldTrim);

    const ceilingStripGeo = track(new THREE.BoxGeometry(1.9, 0.05, 0.2));
    [-1, 1].forEach((side) => {
      const stripOuter = new THREE.Mesh(ceilingStripGeo, champagneGoldMat);
      stripOuter.position.set(side * 4.05, 2.72, -3.5);
      stripOuter.rotation.set(0.22, side * -0.35, side * -0.18);
      bridgeEnvGroup.add(stripOuter);

      const stripInner = new THREE.Mesh(ceilingStripGeo, bridgeSteelTrimMat);
      stripInner.scale.set(0.75, 0.85, 0.85);
      stripInner.position.set(side * 2.55, 2.95, -4.1);
      stripInner.rotation.set(0.2, side * -0.22, side * -0.1);
      bridgeEnvGroup.add(stripInner);
    });

    const lowerSill = new THREE.Mesh(
      track(new THREE.TorusGeometry(6.95, 0.22, 14, 96, Math.PI * 0.88)),
      bridgeFrameMat
    );
    lowerSill.position.set(0, -1.66, 1.35);
    lowerSill.rotation.set(Math.PI * 0.5, 0, Math.PI * 1.06);
    bridgeEnvGroup.add(lowerSill);

    const lowerCyanStrip = new THREE.Mesh(
      track(new THREE.TorusGeometry(6.78, 0.015, 8, 96, Math.PI * 0.84)),
      cyanBridgeAccentMat
    );
    lowerCyanStrip.position.set(0, -1.5, 1.35);
    lowerCyanStrip.rotation.set(Math.PI * 0.5, 0, Math.PI * 1.08);
    bridgeEnvGroup.add(lowerCyanStrip);

    const mullionGeo = track(new THREE.CylinderGeometry(0.14, 0.2, 7.8, 12));
    const accentMullionGeo = track(new THREE.CylinderGeometry(0.014, 0.014, 7.2, 8));
    [-1, 1].forEach((side) => {
      const mullion = new THREE.Mesh(mullionGeo, bridgeFrameMat);
      mullion.position.set(side * 5.6, 0.28, -4.9);
      mullion.rotation.z = side * -0.26;
      mullion.rotation.x = 0.08;
      bridgeEnvGroup.add(mullion);

      const trim = new THREE.Mesh(accentMullionGeo, steelBridgeAccentMat);
      trim.position.set(side * 5.4, 0.28, -4.76);
      trim.rotation.z = side * -0.26;
      trim.rotation.x = 0.08;
      bridgeEnvGroup.add(trim);
    });

    const consoleScreenTex = track(createHologramPanelTexture());
    const consoleHullGeo = track(new THREE.BoxGeometry(1.75, 0.22, 0.82));
    const consoleScreenGeo = track(new THREE.PlaneGeometry(1.52, 0.52));
    const consoleScreenMat = track(
      new THREE.MeshBasicMaterial({
        map: consoleScreenTex,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    [-1, 1].forEach((side) => {
      const wing = new THREE.Group();
      wing.position.set(side * 4.45, -1.58, -2.15);
      wing.rotation.y = side * -0.46;
      wing.add(new THREE.Mesh(consoleHullGeo, bridgeFrameMat));
      const screen = new THREE.Mesh(consoleScreenGeo, consoleScreenMat);
      screen.position.set(0, 0.15, 0.06);
      screen.rotation.x = -0.82;
      wing.add(screen);
      bridgeEnvGroup.add(wing);
    });

    const bridgeDeckTex = track(createBridgeDeckTexture());
    bridgeDeckTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const bridgeDeck = new THREE.Mesh(
      track(new THREE.CircleGeometry(7.05, 96)),
      track(
        new THREE.MeshStandardMaterial({
          map: bridgeDeckTex,
          color: 0x475569,
          metalness: 0.52,
          roughness: 0.42,
          envMapIntensity: 0.22,
        })
      )
    );
    bridgeDeck.rotation.x = -Math.PI * 0.5;
    bridgeDeck.position.set(0, -1.72, 1.35);
    bridgeEnvGroup.add(bridgeDeck);

    const pedestalGlowLight = new THREE.PointLight(0x7dd3fc, 1.15, 9.5, 1.8);
    pedestalGlowLight.position.set(0, -1.14, 0.45);
    scene.add(pedestalGlowLight);

    const deckGoldRing = new THREE.Mesh(track(new THREE.RingGeometry(3.36, 3.4, 96)), champagneGoldMat);
    deckGoldRing.rotation.x = -Math.PI * 0.5;
    deckGoldRing.position.y = -1.7;
    bridgeEnvGroup.add(deckGoldRing);

    // =========================================================================
    // LAYER 0.5: ORBITAL INTELLIGENCE PLATFORM (Black Titanium, Brushed Metal & Cyan-White/Gold Trim)
    // =========================================================================
    const metalBumpTex = track(createMetallicCoreBumpTexture());
    metalBumpTex.repeat.set(3, 1);

    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(0, -1.74, 0);
    masterGroup.add(pedestalGroup);

    const pedObsidianMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x06080c,
        metalness: 0.86,
        roughness: 0.44,
        bumpMap: metalBumpTex,
        bumpScale: 0.004,
        envMapIntensity: 0.28,
      })
    );
    const pedBrushedMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x111722,
        metalness: 0.88,
        roughness: 0.36,
        anisotropy: 0.6,
        bumpMap: metalBumpTex,
        bumpScale: 0.005,
        envMapIntensity: 0.38,
      })
    );

    const pedBaseMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(2.12, 2.34, 0.13, 72)), pedObsidianMat);
    pedestalGroup.add(pedBaseMesh);

    const pedMidMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(1.66, 1.84, 0.12, 72)), pedBrushedMat);
    pedMidMesh.position.y = 0.095;
    pedestalGroup.add(pedMidMesh);

    const pedTopDeckMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(1.24, 1.4, 0.09, 64)), pedObsidianMat);
    pedTopDeckMesh.position.y = 0.165;
    pedestalGroup.add(pedTopDeckMesh);

    // Brushed steel machined outer bevel rings
    const pedBevelOuter = new THREE.Mesh(track(new THREE.TorusGeometry(2.11, 0.015, 10, 96)), bridgeSteelTrimMat);
    pedBevelOuter.rotation.x = Math.PI * 0.5;
    pedBevelOuter.position.y = 0.065;
    pedestalGroup.add(pedBevelOuter);

    const pedBevelMid = new THREE.Mesh(track(new THREE.TorusGeometry(1.66, 0.016, 10, 96)), bridgeSteelTrimMat);
    pedBevelMid.rotation.x = Math.PI * 0.5;
    pedBevelMid.position.y = 0.155;
    pedestalGroup.add(pedBevelMid);

    // Precision mechanical detent ring + 24 radial titanium segments
    const pedMechanicalGroup = new THREE.Group();
    pedMechanicalGroup.position.y = 0.185;
    pedestalGroup.add(pedMechanicalGroup);
    const detentGeo = track(new THREE.BoxGeometry(0.11, 0.025, 0.045));
    const detentCount = 24;
    const detentInst = new THREE.InstancedMesh(detentGeo, bridgeSteelTrimMat, detentCount);
    for (let i = 0; i < detentCount; i++) {
      const a = (i / detentCount) * Math.PI * 2;
      _dummy.position.set(Math.cos(a) * 1.46, 0, Math.sin(a) * 1.46);
      _dummy.rotation.set(0, -a, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      detentInst.setMatrixAt(i, _dummy.matrix);
    }
    detentInst.instanceMatrix.needsUpdate = true;
    pedMechanicalGroup.add(detentInst);

    // Restrained cyan-white emitter rings + subtle champagne-gold lighting strips
    const pedCyanRingMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const pedCyanRingOuter = new THREE.Mesh(track(new THREE.TorusGeometry(1.94, 0.013, 10, 96)), pedCyanRingMat);
    pedCyanRingOuter.rotation.x = Math.PI * 0.5;
    pedCyanRingOuter.position.y = 0.072;
    pedestalGroup.add(pedCyanRingOuter);

    const pedCyanRingCore = new THREE.Mesh(track(new THREE.TorusGeometry(0.96, 0.014, 10, 96)), pedCyanRingMat);
    pedCyanRingCore.rotation.x = Math.PI * 0.5;
    pedCyanRingCore.position.y = 0.212;
    pedestalGroup.add(pedCyanRingCore);

    const pedGoldRing = new THREE.Mesh(track(new THREE.TorusGeometry(1.56, 0.012, 10, 96)), champagneGoldMat);
    pedGoldRing.rotation.x = Math.PI * 0.5;
    pedGoldRing.position.y = 0.16;
    pedestalGroup.add(pedGoldRing);

    const pedGoldInner = new THREE.Mesh(track(new THREE.TorusGeometry(1.16, 0.009, 10, 96)), champagneGoldMat);
    pedGoldInner.rotation.x = Math.PI * 0.5;
    pedGoldInner.position.y = 0.21;
    pedestalGroup.add(pedGoldInner);

    // Subtle rising suspension aperture arcs
    const pedLatticeMats: THREE.MeshBasicMaterial[] = [];
    const pedLatticeMeshes: THREE.Mesh[] = [];
    [0.27, 0.39].forEach((yOff, idx) => {
      const m = track(
        new THREE.MeshBasicMaterial({
          color: idx === 0 ? 0xbae6fd : 0xd4b26a,
          transparent: true,
          opacity: 0.3,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const mesh = new THREE.Mesh(track(new THREE.TorusGeometry(0.92 - idx * 0.14, 0.007, 8, 96, Math.PI * 1.45)), m);
      mesh.rotation.x = Math.PI * 0.5;
      mesh.rotation.z = idx * 1.3;
      mesh.position.y = yOff;
      pedestalGroup.add(mesh);
      pedLatticeMats.push(m);
      pedLatticeMeshes.push(mesh);
    });

    // Subtle holographic suspension light cone lifting Earth smoothly above platform
    const projBeamUniforms = {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uOpacity: { value: 0.26 },
    };
    const projBeamMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.98, 0.52, 1.44, 36, 1, true)),
      track(
        new THREE.ShaderMaterial({
          vertexShader: LIGHT_BEAM_VERTEX,
          fragmentShader: LIGHT_BEAM_FRAGMENT,
          uniforms: projBeamUniforms,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        })
      )
    );
    projBeamMesh.position.y = -0.88;
    masterGroup.add(projBeamMesh);

    // =========================================================================
    // LAYER 1: MONUMENTAL PHOTOREALISTIC 3D HOLOGRAPHIC EARTH CORE
    // =========================================================================
    const coreStageGroup = new THREE.Group();
    masterGroup.add(coreStageGroup);

    const earthCoreGroup = new THREE.Group();
    earthCoreGroup.position.set(0, -0.06, 0);
    coreStageGroup.add(earthCoreGroup);

    // Axial tilt assembly for natural planetary tilt (23.4°)
    const earthAxisTiltGroup = new THREE.Group();
    earthAxisTiltGroup.rotation.z = 0.24;
    earthAxisTiltGroup.rotation.x = 0.14;
    earthCoreGroup.add(earthAxisTiltGroup);

    const earthSegW = isEco ? 44 : isBalanced ? 60 : 80;
    const earthSegH = isEco ? 32 : isBalanced ? 44 : 56;
    const earthRadius = 0.88;

    const heroEarthMat = track(
      new THREE.MeshStandardMaterial({
        map: planetaryBundle.albedoTex,
        normalMap: planetaryBundle.normalTex,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: planetaryBundle.roughnessTex,
        roughness: 0.94,
        metalness: 0.04,
        emissiveMap: planetaryBundle.emissiveTex,
        emissive: new THREE.Color(0xffe09c),
        emissiveIntensity: 1.25,
        envMapIntensity: 0.44,
      })
    );
    const earthSurfaceUniforms = enhanceEarthSurfaceMaterial(heroEarthMat, planetaryBundle.cloudsTex);

    const heroEarthMesh = new THREE.Mesh(
      track(new THREE.SphereGeometry(earthRadius, earthSegW, earthSegH)),
      heroEarthMat
    );
    heroEarthMesh.rotation.y = -1.15; // Present Europe/Africa/Asia/Americas clearly on initial view
    earthAxisTiltGroup.add(heroEarthMesh);

    // Dynamic translucent cloud deck slightly above surface with terminator scattering
    const heroCloudsMat = track(
      new THREE.MeshStandardMaterial({
        map: planetaryBundle.cloudsTex,
        color: 0xf8fafc,
        roughness: 0.92,
        metalness: 0.0,
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
      })
    );
    const cloudLayerUniforms = enhanceCloudLayerMaterial(heroCloudsMat);
    const heroCloudsMesh = new THREE.Mesh(
      track(new THREE.SphereGeometry(earthRadius + 0.017, earthSegW, earthSegH)),
      heroCloudsMat
    );
    earthAxisTiltGroup.add(heroCloudsMesh);

    // Volumetric-looking Rayleigh & Mie Atmospheric Scattering Rim
    const coreAtmosUniforms = {
      uSunDirWorld: { value: new THREE.Vector3(0.6, 0.35, 0.72).normalize() },
      uPulse: { value: 0 },
      uOpacity: { value: 0.88 },
      uColorOuter: { value: new THREE.Color('#38bdf8') },
      uColorInner: { value: new THREE.Color('#bae6fd') },
      uColorTwilight: { value: new THREE.Color('#d49a6a') },
    };
    const coreAtmosMat = track(
      new THREE.ShaderMaterial({
        vertexShader: PLANETARY_ATMOS_VERTEX,
        fragmentShader: PLANETARY_ATMOS_FRAGMENT,
        uniforms: coreAtmosUniforms,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.FrontSide,
      })
    );
    const heroAtmosMesh = new THREE.Mesh(
      track(new THREE.SphereGeometry(earthRadius + 0.052, earthSegW, earthSegH)),
      coreAtmosMat
    );
    earthAxisTiltGroup.add(heroAtmosMesh);

    // Outer subtle volumetric atmospheric halo
    const heroOuterAtmosUniforms = { uIntensity: { value: 0.85 } };
    const heroOuterAtmosMesh = new THREE.Mesh(
      track(new THREE.SphereGeometry(earthRadius + 0.098, 44, 30)),
      track(
        new THREE.ShaderMaterial({
          vertexShader: EARTH_ATMOS_VERTEX,
          fragmentShader: EARTH_ATMOS_FRAGMENT,
          uniforms: heroOuterAtmosUniforms,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.BackSide,
        })
      )
    );
    earthAxisTiltGroup.add(heroOuterAtmosMesh);

    // -------------------------------------------------------------------------
    // LIVING EARTH DYNAMIC DATA OVERLAYS (BOUNDARIES, BEACONS, SATELLITES, TIMEZONES)
    // -------------------------------------------------------------------------
    const earthDynamicOverlayGroup = new THREE.Group();
    heroEarthMesh.add(earthDynamicOverlayGroup);

    const earthTimeSpaceGroup = new THREE.Group();
    earthTimeSpaceGroup.visible = false;
    heroEarthMesh.add(earthTimeSpaceGroup);

    // 24 Timezone longitude meridians (15 deg spacing)
    const meridianMat = track(
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );
    for (let tzIdx = 0; tzIdx < 24; tzIdx++) {
      const lonDeg = -180 + tzIdx * 15;
      const mPts: THREE.Vector3[] = [];
      for (let latStep = -80; latStep <= 80; latStep += 10) {
        mPts.push(latLonToVec3(latStep, lonDeg, earthRadius + 0.014));
      }
      earthTimeSpaceGroup.add(new THREE.Line(track(new THREE.BufferGeometry().setFromPoints(mPts)), meridianMat));
    }

    // Astronomical Day/Night Terminator Great-Circle Ring (champagne gold)
    const terminatorPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 96; s++) {
      const a = (s / 96) * Math.PI * 2;
      terminatorPts.push(new THREE.Vector3(Math.cos(a) * (earthRadius + 0.019), Math.sin(a) * (earthRadius + 0.019), 0));
    }
    const terminatorRingMat = track(
      new THREE.LineBasicMaterial({
        color: 0xd4b26a,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    const terminatorRing = new THREE.Line(
      track(new THREE.BufferGeometry().setFromPoints(terminatorPts)),
      terminatorRingMat
    );
    earthTimeSpaceGroup.add(terminatorRing);

    const overlayDisposables: Array<{ dispose: () => void }> = [];
    const earthInteractiveMeshes: THREE.Object3D[] = [];
    let activeTargetPulseRing: THREE.Mesh | null = null;
    const _upAxis = new THREE.Vector3(0, 0, 1);

    const clearDynamicOverlays = () => {
      while (earthDynamicOverlayGroup.children.length > 0) {
        earthDynamicOverlayGroup.remove(earthDynamicOverlayGroup.children[0]);
      }
      earthInteractiveMeshes.length = 0;
      activeTargetPulseRing = null;
      while (overlayDisposables.length > 0) {
        const d = overlayDisposables.pop();
        try {
          d?.dispose();
        } catch {}
      }
    };

    const rebuildDynamicOverlays = () => {
      clearDynamicOverlays();
      const cur = liveRef.current;
      const focus = cur.earthFocus;
      const layerMode = cur.earthLayerMode;
      earthTimeSpaceGroup.visible = layerMode === 'timespace';

      const zoomScale =
        focus?.zoomDistance && focus.zoomDistance < 3.6
          ? 0.52
          : focus?.zoomDistance && focus.zoomDistance < 4.8
            ? 0.72
            : 1.0;

      // 1. Focus location beacon + real GeoJSON boundaries
      if (focus) {
        const surfPos = latLonToVec3(focus.lat, focus.lon, earthRadius + 0.015);
        const normal = surfPos.clone().normalize();
        const qAlign = new THREE.Quaternion().setFromUnitVectors(_upAxis, normal);

        const ringGeo = new THREE.RingGeometry(0.022 * zoomScale, 0.034 * zoomScale, 32);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xd4b26a,
          transparent: true,
          opacity: 0.95,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        overlayDisposables.push(ringGeo, ringMat);
        const targetRing = new THREE.Mesh(ringGeo, ringMat);
        targetRing.position.copy(surfPos);
        targetRing.quaternion.copy(qAlign);
        earthDynamicOverlayGroup.add(targetRing);
        activeTargetPulseRing = targetRing;

        const pinGeo = new THREE.SphereGeometry(0.012 * zoomScale, 10, 10);
        const pinMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        overlayDisposables.push(pinGeo, pinMat);
        const pinMesh = new THREE.Mesh(pinGeo, pinMat);
        pinMesh.position.copy(latLonToVec3(focus.lat, focus.lon, earthRadius + 0.022));
        earthDynamicOverlayGroup.add(pinMesh);

        if (Array.isArray(focus.boundaryRings) && focus.boundaryRings.length > 0) {
          const bMat = new THREE.LineBasicMaterial({
            color: 0xd4b26a,
            transparent: true,
            opacity: 0.92,
            depthWrite: false,
          });
          overlayDisposables.push(bMat);
          for (const ring of focus.boundaryRings) {
            if (!Array.isArray(ring) || ring.length < 3) continue;
            const pts = ring.map(([lonDeg, latDeg]) => latLonToVec3(latDeg, lonDeg, earthRadius + 0.013));
            const bGeo = new THREE.BufferGeometry().setFromPoints(pts);
            overlayDisposables.push(bGeo);
            earthDynamicOverlayGroup.add(new THREE.LineLoop(bGeo, bMat));
          }
        }
      }

      // 2. Dynamic Event Markers (Earthquakes, Disasters, News, Weather)
      if (Array.isArray(cur.earthMarkers) && cur.earthMarkers.length > 0) {
        const hitGeo = new THREE.SphereGeometry(0.032 * zoomScale, 8, 8);
        overlayDisposables.push(hitGeo);
        for (const mk of cur.earthMarkers.slice(0, 48)) {
          const pos = latLonToVec3(mk.lat, mk.lon, earthRadius + 0.018);
          const normal = pos.clone().normalize();
          const qAlign = new THREE.Quaternion().setFromUnitVectors(_upAxis, normal);

          const colorHex =
            mk.kind === 'earthquake'
              ? (mk.magnitude || 0) >= 5
                ? 0xf59e0b
                : 0xd4b26a
              : mk.kind === 'disaster'
              ? 0xfb923c
              : mk.kind === 'news'
              ? 0x38bdf8
              : 0xbae6fd;

          const baseSize =
            mk.kind === 'earthquake'
              ? Math.max(0.011, Math.min(0.028, (mk.magnitude || 3) * 0.004))
              : 0.014;
          const size = baseSize * zoomScale;
          const mGeo = new THREE.SphereGeometry(size, 8, 8);
          const mMat = new THREE.MeshBasicMaterial({
            color: colorHex,
            transparent: true,
            opacity: 0.92,
          });
          overlayDisposables.push(mGeo, mMat);
          const mMesh = new THREE.Mesh(mGeo, mMat);
          mMesh.position.copy(pos);
          mMesh.userData = { earthMarker: mk };
          earthDynamicOverlayGroup.add(mMesh);
          earthInteractiveMeshes.push(mMesh);

          if (mk.kind === 'earthquake' || mk.kind === 'disaster') {
            const haloGeo = new THREE.RingGeometry(size * 1.25, size * 1.75, 20);
            const haloMat = new THREE.MeshBasicMaterial({
              color: colorHex,
              transparent: true,
              opacity: 0.48,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
            overlayDisposables.push(haloGeo, haloMat);
            const halo = new THREE.Mesh(haloGeo, haloMat);
            halo.position.copy(pos);
            halo.quaternion.copy(qAlign);
            earthDynamicOverlayGroup.add(halo);
          }

          // Invisible enlarged hit target for effortless clicking
          const hitMat = new THREE.MeshBasicMaterial({ visible: false });
          overlayDisposables.push(hitMat);
          const hitMesh = new THREE.Mesh(hitGeo, hitMat);
          hitMesh.position.copy(pos);
          hitMesh.userData = { earthMarker: mk };
          earthDynamicOverlayGroup.add(hitMesh);
          earthInteractiveMeshes.push(hitMesh);
        }
      }

      // 3. Real Public Tracked Satellites (ECEF-locked above sub-satellite coordinates)
      if (Array.isArray(cur.earthSatellites) && cur.earthSatellites.length > 0) {
        const satGeo = new THREE.OctahedronGeometry(0.02, 0);
        const satMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        const issMat = new THREE.MeshBasicMaterial({ color: 0xd4b26a });
        const tetherMat = new THREE.LineBasicMaterial({
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
        });
        const trackMat = new THREE.LineBasicMaterial({
          color: 0xd4b26a,
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
        });
        overlayDisposables.push(satGeo, satMat, issMat, tetherMat, trackMat);

        for (const sat of cur.earthSatellites.slice(0, 16)) {
          const altOffset = Math.min(0.28, Math.max(0.08, (sat.altitudeKm || 420) / 3400));
          const satPos = latLonToVec3(sat.lat, sat.lon, earthRadius + altOffset);
          const groundPos = latLonToVec3(sat.lat, sat.lon, earthRadius + 0.012);

          const pin = new THREE.Mesh(satGeo, sat.noradId === 25544 ? issMat : satMat);
          pin.position.copy(satPos);
          pin.userData = { earthSatellite: sat };
          earthDynamicOverlayGroup.add(pin);
          earthInteractiveMeshes.push(pin);

          const tetherGeo = new THREE.BufferGeometry().setFromPoints([groundPos, satPos]);
          overlayDisposables.push(tetherGeo);
          earthDynamicOverlayGroup.add(new THREE.Line(tetherGeo, tetherMat));

          if (Array.isArray(sat.groundTrack) && sat.groundTrack.length >= 2) {
            const gtPts = sat.groundTrack.map(([lonDeg, latDeg]) =>
              latLonToVec3(latDeg, lonDeg, earthRadius + altOffset * 0.92)
            );
            const gtGeo = new THREE.BufferGeometry().setFromPoints(gtPts);
            overlayDisposables.push(gtGeo);
            earthDynamicOverlayGroup.add(new THREE.Line(gtGeo, trackMat));
          }
        }
      }
    };

    // -------------------------------------------------------------------------
    // GLOBAL INTERCONTINENTAL NETWORK ARCS + MOVING CONNECTION LIGHT PACKETS
    // -------------------------------------------------------------------------
    const networkGroup = new THREE.Group();
    heroEarthMesh.add(networkGroup); // Rotates locked with Earth's continents!

    const netArcSamples: THREE.Vector3[][] = [];
    const netArcMats: THREE.LineBasicMaterial[] = [];
    const connectionPairs: Array<[number, number]> = [
      [0, 2], [0, 3], [0, 1], [1, 7], [1, 8], [2, 4], [3, 11],
      [4, 5], [5, 6], [6, 7], [6, 8], [6, 10], [0, 9], [9, 2],
    ];

    for (let i = 0; i < connectionPairs.length; i++) {
      const [idxA, idxB] = connectionPairs[i];
      const [latA, lonA] = NETWORK_CITIES_LATLON[idxA];
      const [latB, lonB] = NETWORK_CITIES_LATLON[idxB];
      const start = latLonToVec3(latA, lonA, earthRadius + 0.008);
      const end = latLonToVec3(latB, lonB, earthRadius + 0.008);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      const arcHeight = 1.08 + Math.min(0.28, start.distanceTo(end) * 0.16);
      mid.normalize().multiplyScalar(earthRadius * arcHeight);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const pts = curve.getPoints(28);
      netArcSamples.push(pts);

      const arcGeo = track(new THREE.BufferGeometry().setFromPoints(pts));
      const arcMat = track(
        new THREE.LineBasicMaterial({
          color: i % 3 === 0 ? 0xd4b26a : 0x7dd3fc,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      netArcMats.push(arcMat);
      networkGroup.add(new THREE.Line(arcGeo, arcMat));
    }

    // Moving Points of Light representing Global Network Connections
    const netPulseCount = isEco ? 32 : isBalanced ? 46 : 64;
    const netPulseGeo = track(new THREE.SphereGeometry(0.015, 8, 8));
    const netPulseMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const netPulseMesh = new THREE.InstancedMesh(netPulseGeo, netPulseMat, netPulseCount);
    netPulseMesh.frustumCulled = false;
    networkGroup.add(netPulseMesh);

    const netPulseSeeds = Array.from({ length: netPulseCount }, (_, i) => ({
      arcIdx: i % netArcSamples.length,
      offset: (i * 0.381966) % 1,
      speed: 0.24 + (i % 6) * 0.055,
      scale: 0.72 + (i % 4) * 0.2,
      reverse: i % 2 === 1,
    }));

    // -------------------------------------------------------------------------
    // FINE GOLDEN ORBITAL RINGS, SATELLITE PATHS & MINIATURE SATELLITES
    // -------------------------------------------------------------------------
    const orbitalSystemGroup = new THREE.Group();
    earthCoreGroup.add(orbitalSystemGroup);

    const orbitRingConfigs = [
      { r: 1.12, tiltX: 1.18, tiltY: 0.24, tiltZ: -0.22, speed: 0.16, gold: true },
      { r: 1.24, tiltX: -1.04, tiltY: -0.42, tiltZ: 0.38, speed: -0.13, gold: true },
      { r: 1.36, tiltX: 0.74, tiltY: 0.68, tiltZ: 0.15, speed: 0.11, gold: false },
    ];

    const satSolarMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x0f2744,
        metalness: 0.78,
        roughness: 0.2,
        emissive: 0x082f49,
        emissiveIntensity: 0.35,
      })
    );
    const satBeaconMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.9,
      })
    );

    const orbitalRings: Array<{
      planeGroup: THREE.Group;
      ringMat: THREE.MeshBasicMaterial;
      satPivot: THREE.Group;
      satPivot2?: THREE.Group;
      speed: number;
      baseR: number;
    }> = [];

    orbitRingConfigs.forEach((cfg, idx) => {
      const planeGroup = new THREE.Group();
      planeGroup.rotation.set(cfg.tiltX, cfg.tiltY, cfg.tiltZ);
      orbitalSystemGroup.add(planeGroup);

      // Fine golden / cyan-steel orbital ring
      const ringMat = track(
        new THREE.MeshBasicMaterial({
          color: cfg.gold ? 0xd4b26a : 0x7dd3fc,
          transparent: true,
          opacity: cfg.gold ? 0.52 : 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const ringMesh = new THREE.Mesh(
        track(new THREE.TorusGeometry(cfg.r, cfg.gold ? 0.0055 : 0.0042, 8, 120)),
        ringMat
      );
      ringMesh.rotation.x = Math.PI * 0.5;
      planeGroup.add(ringMesh);

      // Hairline dashed/dotted orbital trajectory path slightly offset
      const pathPts: THREE.Vector3[] = [];
      for (let s = 0; s <= 96; s++) {
        const a = (s / 96) * Math.PI * 2;
        pathPts.push(new THREE.Vector3(Math.cos(a) * (cfg.r + 0.03), 0, Math.sin(a) * (cfg.r + 0.03)));
      }
      const pathLine = new THREE.Line(
        track(new THREE.BufferGeometry().setFromPoints(pathPts)),
        track(
          new THREE.LineBasicMaterial({
            color: cfg.gold ? 0xe5c782 : 0x94a3b8,
            transparent: true,
            opacity: 0.2,
            depthWrite: false,
          })
        )
      );
      planeGroup.add(pathLine);

      // Orbiting miniature satellite element(s)
      const satPivot = new THREE.Group();
      planeGroup.add(satPivot);
      const sat1 = buildMiniatureSatelliteGroup(
        champagneGoldMat,
        bridgeSteelTrimMat,
        satSolarMat,
        satBeaconMat,
        track
      );
      sat1.position.set(cfg.r, 0, 0);
      sat1.rotation.y = Math.PI * 0.5;
      satPivot.add(sat1);
      satPivot.rotation.y = idx * 2.1;

      let satPivot2: THREE.Group | undefined;
      if (idx === 0) {
        satPivot2 = new THREE.Group();
        planeGroup.add(satPivot2);
        const sat2 = buildMiniatureSatelliteGroup(
          champagneGoldMat,
          bridgeSteelTrimMat,
          satSolarMat,
          satBeaconMat,
          track
        );
        sat2.position.set(-cfg.r - 0.03, 0, 0);
        sat2.rotation.y = -Math.PI * 0.5;
        satPivot2.add(sat2);
        satPivot2.rotation.y = 1.65;
      }

      orbitalRings.push({
        planeGroup,
        ringMat,
        satPivot,
        satPivot2,
        speed: cfg.speed,
        baseR: cfg.r,
      });
    });

    // =========================================================================
    // LAYER 2: FOUR SURROUNDING HOLOGRAPHIC INTELLIGENCE DISPLAYS
    // (1: Global Geographic Map, 2: Satellite & Orbital Track, 3: Network Links, 4: System Intelligence)
    // =========================================================================
    const holoPanelsGroup = new THREE.Group();
    coreStageGroup.add(holoPanelsGroup);

    const panelSpecs: Array<{
      kind: HoloDisplayKind;
      pos: [number, number, number];
      rotY: number;
      w: number;
      h: number;
    }> = [
      { kind: 'geo_map', pos: [-1.56, 0.44, -0.18], rotY: 0.38, w: 0.92, h: 0.76 },
      { kind: 'orbital_track', pos: [-1.72, -0.46, 0.22], rotY: 0.48, w: 0.94, h: 0.76 },
      { kind: 'network_links', pos: [1.56, 0.44, -0.18], rotY: -0.38, w: 0.92, h: 0.76 },
      { kind: 'analytics', pos: [1.72, -0.46, 0.22], rotY: -0.48, w: 0.94, h: 0.76 },
    ];

    const panelGlassMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x0a1524,
        metalness: 0.08,
        roughness: 0.1,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );

    const holoDisplays: Array<{
      kind: HoloDisplayKind;
      group: THREE.Group;
      basePos: [number, number, number];
      canvas: HTMLCanvasElement;
      tex: THREE.CanvasTexture;
      mat: THREE.MeshBasicMaterial;
    }> = [];

    for (const spec of panelSpecs) {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 392;
      drawHoloDisplayCanvas(canvas, spec.kind, liveRef.current.telemetrySnapshot, liveRef.current.phase);

      const tex = track(new THREE.CanvasTexture(canvas));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;

      const mat = track(
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );

      const curveR = 2.35;
      const hudGeo = track(createCurvedHudPanelGeometry(spec.w, spec.h, curveR, 20));
      const glassGeo = track(createCurvedHudPanelGeometry(spec.w + 0.025, spec.h + 0.025, curveR + 0.02, 20));
      const topRimGeo = track(createCurvedPanelRimGeometry(spec.w + 0.015, spec.h * 0.5 + 0.004, curveR, 0.0055));
      const botRimGeo = track(createCurvedPanelRimGeometry(spec.w + 0.015, -spec.h * 0.5 - 0.004, curveR, 0.0055));

      const grp = new THREE.Group();
      grp.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      grp.rotation.y = spec.rotY;

      const glassMesh = new THREE.Mesh(glassGeo, panelGlassMat);
      glassMesh.position.z = -0.008;
      const hudMesh = new THREE.Mesh(hudGeo, mat);
      hudMesh.renderOrder = 4;

      grp.add(
        glassMesh,
        hudMesh,
        new THREE.Mesh(topRimGeo, champagneGoldMat),
        new THREE.Mesh(botRimGeo, champagneGoldMat)
      );
      holoPanelsGroup.add(grp);

      holoDisplays.push({
        kind: spec.kind,
        group: grp,
        basePos: spec.pos,
        canvas,
        tex,
        mat,
      });
    }

    // Grounding Contact Shadow & Volumetric Backdrop Halo
    const contactShadow = new THREE.Mesh(
      track(new THREE.PlaneGeometry(4.2, 4.2)),
      track(
        new THREE.MeshBasicMaterial({
          map: track(createContactShadowTexture()),
          transparent: true,
          depthWrite: false,
          opacity: 0.85,
        })
      )
    );
    contactShadow.rotation.x = -Math.PI * 0.5;
    contactShadow.position.y = -1.68;
    masterGroup.add(contactShadow);

    const volHaloUniforms = {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uPrimary: { value: new THREE.Color('#0c4a6e') },
      uSecondary: { value: new THREE.Color('#334155') },
      uGold: { value: new THREE.Color('#d4b26a') },
    };
    const volHaloMesh = new THREE.Mesh(
      track(new THREE.PlaneGeometry(6.6, 6.6)),
      track(
        new THREE.ShaderMaterial({
          vertexShader: VOLUMETRIC_HALO_VERTEX,
          fragmentShader: VOLUMETRIC_HALO_FRAGMENT,
          uniforms: volHaloUniforms,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    volHaloMesh.position.set(0, 0.08, -1.65);
    scene.add(volHaloMesh);

    // Subtle deep-space ambient dust motes
    const dustCount = isEco ? 24 : isBalanced ? 36 : 50;
    const dustMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const dustMesh = new THREE.InstancedMesh(track(new THREE.SphereGeometry(0.005, 6, 6)), dustMat, dustCount);
    dustMesh.frustumCulled = false;
    scene.add(dustMesh);
    const dustSeeds = Array.from({ length: dustCount }, (_, i) => {
      const a = i * 2.3999632 + 0.7;
      const r = 4.2 + (i % 13) * 0.42;
      return {
        x: Math.cos(a) * r,
        y: ((i % 19) / 18 - 0.5) * 5.8,
        z: Math.sin(a) * r - 1.2,
        speed: 0.06 + (i % 7) * 0.015,
        phase: (i * 0.91) % (Math.PI * 2),
        scale: 0.45 + (i % 4) * 0.3,
      };
    });

    const floorUniforms = {
      uTime: { value: 0 },
      uAccent: { value: new THREE.Color('#38bdf8') },
      uIntensity: { value: 0.42 },
    };
    const floorGrid = new THREE.Mesh(
      track(new THREE.PlaneGeometry(7.2, 7.2)),
      track(
        new THREE.ShaderMaterial({
          vertexShader: FLOOR_GRID_VERTEX,
          fragmentShader: FLOOR_GRID_FRAGMENT,
          uniforms: floorUniforms,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    floorGrid.rotation.x = -Math.PI * 0.5;
    floorGrid.position.y = -1.71;
    scene.add(floorGrid);

    // =========================================================================
    // LAYER 5: EXECUTING / SUCCESS / ERROR DIAGNOSTIC OVERLAYS
    // =========================================================================
    const executingGroup = new THREE.Group();
    executingGroup.position.y = -0.06;
    masterGroup.add(executingGroup);
    const execArcs: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; speed: number }> = [];
    [
      { r: 1.44, tube: 0.01, arc: Math.PI * 1.1, color: 0xd4b26a, speed: 1.8, tiltX: 1.15, tiltY: 0.22 },
      { r: 1.56, tube: 0.008, arc: Math.PI * 0.85, color: 0x38bdf8, speed: -2.2, tiltX: -0.92, tiltY: 0.58 },
    ].forEach((spec) => {
      const m = track(
        new THREE.MeshBasicMaterial({
          color: spec.color,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const mesh = new THREE.Mesh(track(new THREE.TorusGeometry(spec.r, spec.tube, 10, 96, spec.arc)), m);
      mesh.rotation.set(spec.tiltX, spec.tiltY, 0);
      executingGroup.add(mesh);
      execArcs.push({ mesh, mat: m, speed: spec.speed });
    });

    const successWaveMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const successWaveMesh = new THREE.Mesh(track(new THREE.RingGeometry(1.06, 1.15, 64)), successWaveMat);
    successWaveMesh.position.y = -0.06;
    masterGroup.add(successWaveMesh);

    const errorFrameMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xd97706,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    // Minimal restrained warning ring positioned along the upper platform bezel (never obscuring Earth)
    const errorFrameMesh = new THREE.Mesh(track(new THREE.TorusGeometry(1.18, 0.006, 8, 72)), errorFrameMat);
    errorFrameMesh.rotation.x = Math.PI * 0.5;
    errorFrameMesh.position.y = -1.52;
    masterGroup.add(errorFrameMesh);

    // Pointer interaction (orbit, scroll zoom, tap trigger)
    let isDragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let lastDragX = 0;
    let lastDragY = 0;
    let dragMovedPx = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      dragMovedPx = 0;
      try {
        container.setPointerCapture(e.pointerId);
      } catch {}
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      liveRef.current.pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      liveRef.current.pointerY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

      if (isDragging) {
        const dx = e.clientX - lastDragX;
        const dy = e.clientY - lastDragY;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        dragMovedPx = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
        if (dragMovedPx >= 6) {
          liveRef.current.userOrbitYaw -= dx * 0.0085;
          liveRef.current.userOrbitPitch = Math.max(
            -0.78,
            Math.min(0.88, liveRef.current.userOrbitPitch + dy * 0.007)
          );
        }
      }
    };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const _localHitPt = new THREE.Vector3();

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      if (dragMovedPx >= 6) {
        liveRef.current.suppressNextClick = true;
      } else {
        // Perform clean raycast picking on satellites, event markers, or Earth continents
        const rect = container.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          pointerNdc.set(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -(((e.clientY - rect.top) / rect.height) * 2 - 1)
          );
          raycaster.setFromCamera(pointerNdc, camera);
          liveRef.current.handledGlobePick = false;

          if (earthInteractiveMeshes.length > 0) {
            const itemHits = raycaster.intersectObjects(earthInteractiveMeshes, false);
            if (itemHits.length > 0) {
              const ud = itemHits[0].object.userData || {};
              if (ud.earthSatellite && liveRef.current.onSatellitePinClick) {
                liveRef.current.handledGlobePick = true;
                liveRef.current.interactFlash = 0.8;
                liveRef.current.onSatellitePinClick(ud.earthSatellite);
              } else if (ud.earthMarker && liveRef.current.onGlobeMarkerClick) {
                liveRef.current.handledGlobePick = true;
                liveRef.current.interactFlash = 0.8;
                liveRef.current.onGlobeMarkerClick(ud.earthMarker);
              }
            }
          }

          if (!liveRef.current.handledGlobePick && liveRef.current.onGlobeLocationClick) {
            const globeHits = raycaster.intersectObject(heroEarthMesh, false);
            if (globeHits.length > 0) {
              _localHitPt.copy(globeHits[0].point);
              heroEarthMesh.worldToLocal(_localHitPt).normalize();
              const lat = 90 - (Math.acos(Math.max(-1, Math.min(1, _localHitPt.y))) * 180) / Math.PI;
              let theta = Math.atan2(_localHitPt.z, -_localHitPt.x);
              if (theta < 0) theta += Math.PI * 2;
              let lon = (theta * 180) / Math.PI - 180;
              while (lon > 180) lon -= 360;
              while (lon < -180) lon += 360;
              liveRef.current.handledGlobePick = true;
              liveRef.current.interactFlash = 0.9;
              liveRef.current.onGlobeLocationClick(Number(lat.toFixed(3)), Number(lon.toFixed(3)));
            }
          }
        }
      }
      try {
        container.releasePointerCapture(e.pointerId);
      } catch {}
    };

    const onPointerLeave = () => {
      if (!isDragging) {
        liveRef.current.pointerX = 0;
        liveRef.current.pointerY = 0;
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      liveRef.current.userZoomOffset = Math.max(
        -2.85,
        Math.min(2.4, liveRef.current.userZoomOffset + e.deltaY * 0.0025)
      );
    };

    const onDoubleClick = () => {
      liveRef.current.userOrbitYaw = 0;
      liveRef.current.userOrbitPitch = 0;
      liveRef.current.userZoomOffset = 0;
      liveRef.current.interactFlash = 0.7;
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerUp);
    container.addEventListener('pointerleave', onPointerLeave);
    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('dblclick', onDoubleClick);

    const resize = () => {
      if (disposed) return;
      const w = container.clientWidth || 640;
      const h = Math.max(1, container.clientHeight || 420);
      if (w < 8 || h < 8) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(getEffectiveDpr(w, h));
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(container);
    window.addEventListener('resize', resize);

    let wIdle = 1;
    let wListening = 0;
    let wThinking = 0;
    let wSpeaking = 0;
    let wExecuting = 0;
    let wStandby = 0;
    let wSuccess = 0;
    let wError = 0;
    let wDisconnected = 0;
    let smoothedAudio = 0;
    let curExploded = 0;
    let camYaw = CAMERA_PRESETS.command.yaw;
    let camPitch = CAMERA_PRESETS.command.pitch;
    let camDist = CAMERA_PRESETS.command.dist;
    let camFov = CAMERA_PRESETS.command.fov;
    let camTargetY = CAMERA_PRESETS.command.targetY;
    let lastDrawnTelemetryVersion = liveRef.current.telemetryVersion;
    let lastBuiltOverlayVersion = 0;
    let lastSolarUpdateMs = 0;
    const _subsolarLocal = new THREE.Vector3();
    const _subsolarWorld = new THREE.Vector3();
    const _qTerminator = new THREE.Quaternion();
    const _zDir = new THREE.Vector3(0, 0, 1);
    let elapsed = 0;
    let lastTs = performance.now();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      if (isSoftwareGl) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          let polls = 0;
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED && polls++ < 40) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 160);
            }
          };
          frameId = window.setTimeout(poll, 5);
        } else {
          frameId = window.setTimeout(cb, 160);
        }
      } else {
        frameId = window.requestAnimationFrame(cb);
      }
    };

    let isTabHidden = typeof document !== 'undefined' ? document.hidden : false;
    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {}
    }

    const tick = () => {
      if (disposed || isTabHidden) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const cur = liveRef.current;
      const curPhase = cur.phase;

      // Redraw holographic display textures ONLY when real telemetry or state changes (zero GC)
      if (cur.telemetryVersion !== lastDrawnTelemetryVersion) {
        lastDrawnTelemetryVersion = cur.telemetryVersion;
        for (const hd of holoDisplays) {
          drawHoloDisplayCanvas(hd.canvas, hd.kind, cur.telemetrySnapshot, curPhase);
          hd.tex.needsUpdate = true;
        }
      }

      // Rebuild dynamic Living Earth markers/boundaries/satellites only on version change
      if (cur.overlayVersion !== lastBuiltOverlayVersion) {
        lastBuiltOverlayVersion = cur.overlayVersion;
        rebuildDynamicOverlays();
      }

      // Recompute real UTC astronomical subsolar direction every 15s (zero per-frame allocations)
      const epochNow = Date.now();
      if (epochNow - lastSolarUpdateMs > 15_000) {
        lastSolarUpdateMs = epochNow;
        const sub = computeSolarSubpointClient(new Date(epochNow));
        _subsolarLocal.copy(latLonToVec3(sub.lat, sub.lon, 1)).normalize();
        _qTerminator.setFromUnitVectors(_zDir, _subsolarLocal);
        terminatorRing.quaternion.copy(_qTerminator);
      }

      const dampSpeed = 4.6;
      wIdle = THREE.MathUtils.damp(wIdle, curPhase === 'idle' ? 1 : 0, dampSpeed, dt);
      wListening = THREE.MathUtils.damp(wListening, curPhase === 'listening' ? 1 : 0, dampSpeed, dt);
      wThinking = THREE.MathUtils.damp(wThinking, curPhase === 'thinking' ? 1 : 0, dampSpeed, dt);
      wSpeaking = THREE.MathUtils.damp(wSpeaking, curPhase === 'speaking' ? 1 : 0, dampSpeed, dt);
      wExecuting = THREE.MathUtils.damp(wExecuting, curPhase === 'executing' ? 1 : 0, dampSpeed, dt);
      wStandby = THREE.MathUtils.damp(wStandby, curPhase === 'standby' ? 1 : 0, dampSpeed, dt);
      wSuccess = THREE.MathUtils.damp(wSuccess, curPhase === 'success' ? 1 : 0, dampSpeed, dt);
      wError = THREE.MathUtils.damp(wError, curPhase === 'error' ? 1 : 0, dampSpeed, dt);
      wDisconnected = THREE.MathUtils.damp(wDisconnected, curPhase === 'disconnected' ? 1 : 0, dampSpeed, dt);

      try {
        _themeAccent.set(cur.themeAccentHex || '#38bdf8');
      } catch {
        _themeAccent.copy(_cCyan);
      }

      let targetAudio = 0;
      if (curPhase === 'listening' || curPhase === 'speaking') {
        targetAudio = Math.max(0, Math.min(1, cur.audioLevel));
        if (cur.frequencyData && cur.frequencyData.length > 0) {
          let sum = 0;
          const bins = Math.min(32, cur.frequencyData.length);
          for (let i = 0; i < bins; i++) sum += cur.frequencyData[i];
          targetAudio = Math.max(targetAudio, Math.min(1, (sum / (bins * 255)) * 1.75));
        }
      }
      smoothedAudio = THREE.MathUtils.damp(smoothedAudio, targetAudio, 12, dt);

      cur.completionFlash = Math.max(0, cur.completionFlash - dt * 1.15);
      cur.interactFlash = Math.max(0, cur.interactFlash - dt * 2.2);
      const flashBoost = Math.max(cur.completionFlash * 0.55, cur.interactFlash * 0.35);

      const standbyMotionScale = 1.0 - wStandby * 0.72;
      const standbyDimScale = 1.0 - wStandby * 0.58;
      const motionScale =
        (prefersReducedMotion || cur.reducedMotion ? 0.16 : cur.animationIntensity || 1.0) * standbyMotionScale;
      const brightnessScale = Math.max(0.32, Math.min(2.0, (cur.coreBrightness || 1.0) * standbyDimScale));
      elapsed += dt * motionScale;
      const breath = 0.5 + 0.5 * Math.sin(elapsed * 1.35);

      // Background bridge planet & distant starfield drift
      earthMesh.rotation.y += dt * 0.015 * motionScale;
      starField.rotation.y += dt * 0.0025 * motionScale;
      earthAtmosUniforms.uIntensity.value = brightnessScale * 0.88;

      floorUniforms.uTime.value = elapsed;
      floorUniforms.uIntensity.value =
        Math.min(1.2, 0.5 + (cur.animationIntensity - 0.5) * 0.35 + smoothedAudio * 0.32) *
        (0.66 + brightnessScale * 0.24);
      if (wError > 0.4 || wDisconnected > 0.4) {
        floorUniforms.uAccent.value.lerp(_cAmber, dt * 5);
      } else if (wExecuting > 0.4) {
        floorUniforms.uAccent.value.lerp(_cGold, dt * 5);
      } else if (wSuccess > 0.4 || cur.completionFlash > 0.2) {
        floorUniforms.uAccent.value.lerp(_cEmerald, dt * 5);
      } else {
        floorUniforms.uAccent.value.lerp(_themeAccent, dt * 4);
      }

      // Smooth Planetary Exploration Transitions (Global -> Continent -> Country -> Region -> City)
      curExploded = THREE.MathUtils.damp(curExploded, cur.explodedAmount, 5.2, dt);

      const preset = CAMERA_PRESETS[cur.cameraPreset] || CAMERA_PRESETS.command;
      const aspectBoost = camera.aspect < 0.9 ? Math.min(2.8, (0.9 - camera.aspect) * 3.8) : 0;
      const focusTarget = cur.earthFocus;
      const hasFocus = Boolean(focusTarget);

      let resolvedFocusDist = 3.85;
      let resolvedFocusFov = 36;
      if (hasFocus) {
        const rawZD = focusTarget!.zoomDistance || 3.95;
        if (rawZD <= 3.55) {
          // City-level close-up (e.g. Srinagar)
          resolvedFocusDist = 2.68;
          resolvedFocusFov = 32;
        } else if (rawZD <= 3.85) {
          // State / regional view (e.g. Kashmir)
          resolvedFocusDist = 3.26;
          resolvedFocusFov = 34;
        } else if (rawZD <= 4.35) {
          // Country view (e.g. India / Japan)
          resolvedFocusDist = 3.86;
          resolvedFocusFov = 36;
        } else {
          // Continent / broad region view (e.g. Europe)
          resolvedFocusDist = Math.min(5.2, rawZD);
          resolvedFocusFov = 38;
        }
      }

      const stateDistDelta =
        wListening * -0.14 +
        wThinking * 0.16 +
        wSpeaking * 0.06 +
        wExecuting * 0.12 +
        wStandby * 0.18 +
        curExploded * 0.72 +
        aspectBoost;
      const statePitchDelta = wSpeaking * 0.04 + wThinking * 0.03;
      const basePitch = hasFocus
        ? Math.max(-0.56, Math.min(0.78, ((focusTarget!.lat * Math.PI) / 180) * 0.62 + 0.06))
        : preset.pitch;
      const baseDist = hasFocus ? resolvedFocusDist : preset.dist;
      const targetYaw = preset.yaw + cur.userOrbitYaw;
      const targetPitch = Math.max(-0.78, Math.min(1.08, basePitch + statePitchDelta + cur.userOrbitPitch));
      const targetDist = Math.max(2.38, Math.min(10.5, baseDist + (hasFocus ? aspectBoost : stateDistDelta) + cur.userZoomOffset));
      const targetFov = (hasFocus ? resolvedFocusFov : preset.fov) + smoothedAudio * 0.85;
      const targetY = hasFocus ? -0.06 : preset.targetY;

      camYaw = THREE.MathUtils.damp(camYaw, targetYaw, 5.2, dt);
      camPitch = THREE.MathUtils.damp(camPitch, targetPitch, 5.2, dt);
      camDist = THREE.MathUtils.damp(camDist, targetDist, 4.4, dt);
      camFov = THREE.MathUtils.damp(camFov, targetFov, 4.4, dt);
      camTargetY = THREE.MathUtils.damp(camTargetY, targetY, 4.6, dt);

      const cosPitch = Math.cos(camPitch);
      camera.position.set(
        Math.sin(camYaw) * cosPitch * camDist,
        Math.sin(camPitch) * camDist + 0.12,
        Math.cos(camYaw) * cosPitch * camDist
      );
      camera.lookAt(0, camTargetY, 0);
      if (Math.abs(camera.fov - camFov) > 0.02) {
        camera.fov = camFov;
        camera.updateProjectionMatrix();
      }
      volHaloMesh.lookAt(camera.position);

      const lookX = hasFocus ? 0 : cur.gazeOffset ? cur.gazeOffset.x * 0.6 + cur.pointerX * 0.4 : cur.pointerX;
      const lookY = hasFocus ? 0 : cur.gazeOffset ? cur.gazeOffset.y * 0.6 + cur.pointerY * 0.4 : cur.pointerY;
      masterGroup.rotation.y = THREE.MathUtils.damp(masterGroup.rotation.y, lookX * 0.2, 3.6, dt);
      masterGroup.rotation.x = THREE.MathUtils.damp(masterGroup.rotation.x, -lookY * 0.14, 3.6, dt);

      // Ambient parallax dust
      for (let i = 0; i < dustCount; i++) {
        const ds = dustSeeds[i];
        const driftAngle = elapsed * ds.speed;
        const cosA = Math.cos(driftAngle);
        const sinA = Math.sin(driftAngle);
        _dummy.position.set(
          ds.x * cosA - ds.z * sinA,
          ds.y + Math.sin(elapsed * 0.55 + ds.phase) * 0.14,
          ds.x * sinA + ds.z * cosA
        );
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(ds.scale * (0.78 + 0.22 * Math.sin(elapsed * 1.4 + ds.phase)));
        _dummy.updateMatrix();
        dustMesh.setMatrixAt(i, _dummy.matrix);
      }
      dustMesh.instanceMatrix.needsUpdate = true;

      // Platform illumination & mechanical rotation
      pedMechanicalGroup.rotation.y += dt * (0.04 + wThinking * 0.12) * motionScale;
      pedCyanRingMat.color.lerp(
        wError > 0.4 || wDisconnected > 0.4 ? _cAmber : wExecuting > 0.4 ? _cGold : _cCyanWhite,
        dt * 5
      );
      pedCyanRingMat.opacity = (0.38 + breath * 0.12 + smoothedAudio * 0.22) * brightnessScale;
      for (let i = 0; i < pedLatticeMeshes.length; i++) {
        pedLatticeMeshes[i].rotation.z += dt * (i % 2 === 0 ? 0.22 : -0.28) * motionScale;
        pedLatticeMats[i].opacity = (0.2 + breath * 0.14 + smoothedAudio * 0.22) * standbyDimScale;
      }
      projBeamUniforms.uTime.value = elapsed;
      projBeamUniforms.uAudio.value = smoothedAudio;
      projBeamUniforms.uOpacity.value = (0.2 + wListening * 0.14 + wSpeaking * 0.16 + wThinking * 0.12) * standbyDimScale;

      // -----------------------------------------------------------------------
      // 1. UPDATE PHOTOREALISTIC 3D EARTH, UTC SUNLIGHT, CLOUD SHADOWS & ATMOSPHERE
      // -----------------------------------------------------------------------
      volHaloUniforms.uTime.value = elapsed;
      volHaloUniforms.uAudio.value = (smoothedAudio + flashBoost) * brightnessScale;
      volHaloUniforms.uPrimary.value.lerp(
        wError > 0.4 || wDisconnected > 0.4 ? _cAmber : wExecuting > 0.4 ? _cGold : wSuccess > 0.4 ? _cEmerald : _cBlue,
        dt * 4
      );
      volHaloUniforms.uSecondary.value.lerp(
        wError > 0.4 ? _cAmberWarm : wExecuting > 0.4 ? _cChampagne : _cSteel,
        dt * 4
      );

      if (focusTarget) {
        // Shortest-angle smooth fly-to rotation so requested lat/lon faces camera cleanly
        const fv = latLonToVec3(focusTarget.lat, focusTarget.lon, 1);
        const goalRotY = Math.atan2(-fv.x, fv.z);
        let delta = (goalRotY - heroEarthMesh.rotation.y) % (Math.PI * 2);
        if (delta > Math.PI) delta -= Math.PI * 2;
        if (delta < -Math.PI) delta += Math.PI * 2;
        heroEarthMesh.rotation.y = THREE.MathUtils.damp(
          heroEarthMesh.rotation.y,
          heroEarthMesh.rotation.y + delta,
          4.8,
          dt
        );
        earthAxisTiltGroup.rotation.z = THREE.MathUtils.damp(earthAxisTiltGroup.rotation.z, 0.04, 4.5, dt);
        earthAxisTiltGroup.rotation.x = THREE.MathUtils.damp(earthAxisTiltGroup.rotation.x, 0.04, 4.5, dt);
      } else {
        const earthSpinSpeed = (0.068 + wListening * 0.03 + wThinking * 0.13 + wSpeaking * 0.04) * motionScale;
        heroEarthMesh.rotation.y += dt * earthSpinSpeed;
        earthAxisTiltGroup.rotation.z = THREE.MathUtils.damp(earthAxisTiltGroup.rotation.z, 0.24, 3.5, dt);
        earthAxisTiltGroup.rotation.x = THREE.MathUtils.damp(earthAxisTiltGroup.rotation.x, 0.14, 3.5, dt);
      }
      // Natural slow independent cloud drift
      heroCloudsMesh.rotation.y += dt * (0.082 + wThinking * 0.09) * motionScale;
      earthCoreGroup.position.y = -0.06 + Math.sin(elapsed * 1.05) * 0.018 * motionScale + curExploded * 0.12;

      // Sync sunEarthLight & PBR surface/cloud/atmosphere uniforms with real astronomical subsolar direction
      _subsolarWorld.copy(_subsolarLocal).multiplyScalar(7.5);
      heroEarthMesh.localToWorld(_subsolarWorld);
      sunEarthLight.position.copy(_subsolarWorld);
      sunEarthLight.intensity = (2.15 + wSpeaking * (0.25 + smoothedAudio * 0.35)) * brightnessScale;
      _sunDirWorld.copy(_subsolarWorld).normalize();

      earthSurfaceUniforms.uSunDirWorld.value.copy(_sunDirWorld);
      earthSurfaceUniforms.uCloudUvOffset.value =
        (heroCloudsMesh.rotation.y - heroEarthMesh.rotation.y) / (Math.PI * 2);
      earthSurfaceUniforms.uNightLightScale.value =
        (0.95 + wListening * 0.15 + wSpeaking * (0.14 + smoothedAudio * 0.22)) * brightnessScale;

      cloudLayerUniforms.uSunDirWorld.value.copy(_sunDirWorld);
      cloudLayerUniforms.uCloudDayBrightness.value = (0.98 + wSpeaking * 0.12) * brightnessScale;

      if (activeTargetPulseRing) {
        const pulseS = 1.0 + 0.32 * (0.5 + 0.5 * Math.sin(elapsed * 3.8));
        activeTargetPulseRing.scale.setScalar(pulseS);
      }

      heroEarthMat.emissiveIntensity =
        (1.0 + wListening * 0.16 + wThinking * 0.22 + wSpeaking * (0.16 + smoothedAudio * 0.24)) * brightnessScale;
      heroCloudsMat.opacity = (0.42 + wListening * 0.04) * (0.62 + standbyDimScale * 0.38);

      // Synchronized Rayleigh atmospheric highlight for Listening / Speaking / Standby / Error
      const speechWave = wSpeaking * (0.5 + 0.5 * Math.sin(elapsed * 7.2)) * (0.35 + smoothedAudio * 0.85);
      coreAtmosUniforms.uSunDirWorld.value.copy(_sunDirWorld);
      coreAtmosUniforms.uPulse.value =
        breath * 0.12 + wListening * (0.32 + smoothedAudio * 0.55) + speechWave + wThinking * 0.24 + flashBoost;
      coreAtmosUniforms.uOpacity.value = Math.min(0.92, (0.8 + wListening * 0.12 + wSpeaking * 0.1) * standbyDimScale);
      coreAtmosUniforms.uColorOuter.value.lerp(
        wError > 0.4 || wDisconnected > 0.4 ? _cAmber : wListening > 0.4 ? _cCyan : wSuccess > 0.4 ? _cEmerald : _cRayleigh,
        dt * 5
      );
      coreAtmosUniforms.uColorInner.value.lerp(
        wError > 0.4 || wDisconnected > 0.4 ? _cAmberWarm : _cCyanWhite,
        dt * 5
      );
      coreAtmosUniforms.uColorTwilight.value.copy(_cTwilight);
      heroOuterAtmosUniforms.uIntensity.value = (0.78 + wListening * 0.2 + wSpeaking * 0.16) * brightnessScale;

      // Global network arcs & moving connection light points (heightened in PROCESSING)
      const arcOpacity = Math.min(0.78, (0.2 + wListening * 0.14 + wThinking * 0.44 + wSpeaking * 0.14) * standbyDimScale);
      for (let i = 0; i < netArcMats.length; i++) {
        netArcMats[i].opacity = arcOpacity;
      }

      const netSpeedMult = (0.85 + wListening * 0.55 + wThinking * 2.65 + wSpeaking * (0.7 + smoothedAudio * 1.1)) * motionScale;
      for (let i = 0; i < netPulseCount; i++) {
        const ps = netPulseSeeds[i];
        const pts = netArcSamples[ps.arcIdx];
        let u = (elapsed * ps.speed * netSpeedMult + ps.offset) % 1;
        if (ps.reverse) u = 1 - u;

        const maxIdx = pts.length - 1;
        const fIdx = Math.max(0, Math.min(maxIdx - 0.001, u * maxIdx));
        const idx0 = Math.floor(fIdx);
        const idx1 = Math.min(maxIdx, idx0 + 1);
        const frac = fIdx - idx0;

        const p0 = pts[idx0];
        const p1 = pts[idx1];
        _dummy.position.set(
          p0.x + (p1.x - p0.x) * frac,
          p0.y + (p1.y - p0.y) * frac,
          p0.z + (p1.z - p0.z) * frac
        );
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(
          ps.scale * (0.68 + wThinking * 0.58 + wSpeaking * smoothedAudio * 0.4) * standbyDimScale
        );
        _dummy.updateMatrix();
        netPulseMesh.setMatrixAt(i, _dummy.matrix);

        if (wError > 0.45 || wDisconnected > 0.45) {
          _tmpColor.copy(_cAmberWarm);
        } else {
          _tmpColor.copy(i % 3 === 0 ? _cGold : _cCyanWhite);
        }
        netPulseMesh.setColorAt(i, _tmpColor);
      }
      netPulseMesh.instanceMatrix.needsUpdate = true;
      if (netPulseMesh.instanceColor) netPulseMesh.instanceColor.needsUpdate = true;
      netPulseMat.opacity = Math.min(0.95, (0.64 + wThinking * 0.3) * brightnessScale);

      // Golden orbital rings + orbiting satellite elements
      const orbitBoost = 1.0 + wListening * 0.4 + wThinking * 1.4 + wSpeaking * (0.3 + smoothedAudio * 0.75);
      for (let i = 0; i < orbitalRings.length; i++) {
        const orb = orbitalRings[i];
        const sMult = 1.0 + curExploded * (0.14 + i * 0.09);
        orb.planeGroup.scale.setScalar(sMult);
        orb.satPivot.rotation.y += dt * orb.speed * orbitBoost * motionScale * 2.0;
        if (orb.satPivot2) {
          orb.satPivot2.rotation.y -= dt * orb.speed * orbitBoost * motionScale * 1.5;
        }
        orb.ringMat.opacity =
          Math.min(0.8, ((i < 2 ? 0.46 : 0.3) + wListening * 0.12 + wThinking * 0.22) * standbyDimScale);
      }

      // -----------------------------------------------------------------------
      // 2. FOUR SURROUNDING HOLOGRAPHIC INTELLIGENCE PANELS
      // -----------------------------------------------------------------------
      const panelOp = Math.min(
        0.95,
        (0.82 + wListening * 0.1 + wThinking * 0.12 + wSpeaking * 0.1) * (0.55 + standbyDimScale * 0.45)
      );
      panelGlassMat.opacity = 0.24 * (0.55 + standbyDimScale * 0.45);
      for (let i = 0; i < holoDisplays.length; i++) {
        const hd = holoDisplays[i];
        const floatY = Math.sin(elapsed * 1.05 + i * 1.4) * 0.014 * motionScale;
        const xDir = hd.basePos[0] < 0 ? -1 : 1;
        hd.group.position.set(
          hd.basePos[0] + xDir * curExploded * 0.16,
          hd.basePos[1] + floatY + (hd.basePos[1] > 0 ? 1 : -1) * curExploded * 0.1,
          hd.basePos[2] + curExploded * 0.14
        );
        hd.mat.opacity = panelOp;
      }

      // -----------------------------------------------------------------------
      // 3. EXECUTING / SUCCESS / MINIMAL ERROR DIAGNOSTIC OVERLAYS
      // -----------------------------------------------------------------------
      executingGroup.visible = wExecuting > 0.02;
      if (executingGroup.visible) {
        for (const arc of execArcs) {
          arc.mesh.rotation.z += dt * arc.speed * motionScale;
          arc.mat.opacity = wExecuting * 0.85;
        }
      }

      const successIntensity = Math.max(wSuccess, cur.completionFlash);
      successWaveMesh.visible = successIntensity > 0.03;
      if (successWaveMesh.visible) {
        const waveProg = cur.completionFlash > 0.02 ? 1 - cur.completionFlash : (elapsed * 0.85) % 1;
        successWaveMesh.scale.setScalar(0.95 + waveProg * 0.95);
        successWaveMat.opacity = successIntensity * (1 - waveProg) * 0.72;
      }

      errorFrameMesh.visible = wError > 0.02;
      if (errorFrameMesh.visible) {
        const warnPulse = 0.55 + 0.45 * Math.sin(elapsed * 4.8);
        errorFrameMat.opacity = wError * warnPulse * 0.65;
      }

      // Sync lights
      keyLight.color.lerp(
        wError > 0.4 || wDisconnected > 0.4 ? _cAmber : wExecuting > 0.4 ? _cGold : _themeAccent,
        Math.min(1, dt * 4)
      );
      keyLight.intensity =
        (1.35 + breath * 0.16 + smoothedAudio * 1.05 + (wThinking + wExecuting) * 0.6 + flashBoost * 0.7) *
        brightnessScale;
      fillLight.color.lerp(wError > 0.4 ? _cAmberWarm : _cChampagne, Math.min(1, dt * 4));
      fillLight.intensity = (0.72 + wExecuting * 0.3) * (0.72 + brightnessScale * 0.25);
      backRimLight.intensity = (1.15 + breath * 0.14 + smoothedAudio * 0.75 + wSpeaking * 0.45) * brightnessScale;

      renderer.render(scene, camera);
      afterDraw(tick);
    };

    const onVisibilityChange = () => {
      if (disposed) return;
      isTabHidden = document.hidden;
      if (!isTabHidden) {
        lastTs = performance.now();
        tick();
      } else {
        if (isSoftwareGl) {
          window.clearTimeout(frameId);
        } else {
          window.cancelAnimationFrame(frameId);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (!isTabHidden) {
      tick();
    }

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (isSoftwareGl) {
        window.clearTimeout(frameId);
      } else {
        window.cancelAnimationFrame(frameId);
      }
      ro.disconnect();
      window.removeEventListener('resize', resize);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerUp);
      container.removeEventListener('pointerleave', onPointerLeave);
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('dblclick', onDoubleClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      clearDynamicOverlays();
      disposables.forEach((d) => {
        try {
          d.dispose();
        } catch {}
      });
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [performanceMode]);

  const phaseMeta = PHASE_META[phase];
  const displayStateLabel = voicePipelineState || phaseMeta.label;
  const displaySubtitle = voicePipelineState
    ? voicePipelineState === 'SPEECH_DETECTED'
      ? 'Vocal energy detected on microphone'
      : voicePipelineState === 'TRANSCRIBING'
      ? 'Transcribing speech'
      : voicePipelineState === 'PROCESSING'
      ? 'Routing & reasoning with Gemini'
      : voicePipelineState === 'SPEAKING'
      ? 'Voice output synchronized with audio'
      : voicePipelineState === 'LISTENING'
      ? 'Capturing live microphone audio'
      : voicePipelineState === 'ERROR'
      ? 'Action requires attention'
      : 'Standing by for your command'
    : phaseMeta.subtitle;

  const handleCoreClick = () => {
    if (liveRef.current.suppressNextClick) {
      liveRef.current.suppressNextClick = false;
      return;
    }
    if (liveRef.current.handledGlobePick) {
      liveRef.current.handledGlobePick = false;
      return;
    }
    liveRef.current.interactFlash = 1.0;
    onCoreInteract?.();
  };

  return (
    <div
      className={`relative w-full h-full flex flex-col items-center justify-center select-none ${className}`}
    >
      {webglUnavailable ? (
        <button
          type="button"
          onClick={handleCoreClick}
          className="relative w-56 h-56 sm:w-72 sm:h-72 flex items-center justify-center focus:outline-none"
          aria-label={`SHEIKH AI Orbital Core — ${displayStateLabel}`}
        >
          <svg viewBox="0 0 320 320" className="w-full h-full">
            <defs>
              <radialGradient id="sheikhEarthCore" cx="42%" cy="38%" r="55%">
                <stop offset="0%" stopColor="#bae6fd" />
                <stop offset="45%" stopColor="#0ea5e9" stopOpacity="0.88" />
                <stop offset="100%" stopColor="#041224" stopOpacity="0.96" />
              </radialGradient>
            </defs>
            <circle cx="160" cy="160" r="88" fill="url(#sheikhEarthCore)" stroke="#7dd3fc" strokeWidth="2" />
            <ellipse cx="160" cy="160" rx="124" ry="42" transform="rotate(-18 160 160)" fill="none" stroke="#d4b26a" strokeWidth="2.5" strokeOpacity="0.75" />
            <ellipse cx="160" cy="160" rx="116" ry="38" transform="rotate(26 160 160)" fill="none" stroke="#38bdf8" strokeWidth="1.8" strokeOpacity="0.65" />
          </svg>
        </button>
      ) : (
        <div
          ref={mountRef}
          onClick={handleCoreClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleCoreClick();
            }
          }}
          aria-label={`SHEIKH AI Orbital Intelligence Core — ${displayStateLabel} (Click to interact, drag to orbit, scroll to zoom)`}
          className="w-full h-full cursor-grab active:cursor-grabbing focus:outline-none touch-none"
        />
      )}

      {!hideStatusCaption && (
        <div
          className={`pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-0.5 text-center transition-opacity duration-300 ${
            cinemaMode ? 'opacity-70' : 'opacity-100'
          }`}
        >
          <span
            className={`text-[11px] font-mono tracking-[0.34em] uppercase ${phaseMeta.accentClass}`}
          >
            {displayStateLabel}
          </span>
          {!cinemaMode && (
            <span className="text-[11px] text-slate-400/85 whitespace-nowrap">
              {displaySubtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

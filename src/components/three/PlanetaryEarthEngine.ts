import * as THREE from 'three';

export type PlanetaryLodTier = 'high' | 'balanced' | 'eco';

export interface PlanetaryTextureBundle {
  tier: PlanetaryLodTier;
  albedoTex: THREE.CanvasTexture;
  normalTex: THREE.CanvasTexture;
  roughnessTex: THREE.CanvasTexture;
  emissiveTex: THREE.CanvasTexture;
  cloudsTex: THREE.CanvasTexture;
  moonTex: THREE.CanvasTexture;
}

export interface EarthSurfaceShaderUniforms {
  uSunDirWorld: { value: THREE.Vector3 };
  uCloudTex: { value: THREE.Texture };
  uCloudUvOffset: { value: number };
  uNightLightScale: { value: number };
  uTwilightStrength: { value: number };
  uCloudShadowStrength: { value: number };
}

export interface CloudLayerShaderUniforms {
  uSunDirWorld: { value: THREE.Vector3 };
  uCloudDayBrightness: { value: number };
}

const TEXTURE_CACHE = new Map<PlanetaryLodTier, PlanetaryTextureBundle>();

// Accurate geographic [lon, lat] continental & island outlines
const GEO_LANDMASSES_LONLAT: Array<{ pts: Array<[number, number]>; isIce?: boolean }> = [
  // North America + Central America
  {
    pts: [
      [-168, 65], [-162, 70], [-140, 70], [-125, 71], [-110, 74], [-92, 74], [-78, 70],
      [-64, 63], [-55, 52], [-61, 46], [-67, 45], [-70, 42], [-75, 36], [-80, 31],
      [-80, 25], [-82, 27], [-84, 30], [-90, 29], [-97, 26], [-96, 19], [-90, 21],
      [-87, 21], [-88, 16], [-83, 14], [-83, 10], [-78, 8], [-80, 8], [-85, 11],
      [-92, 14], [-102, 17], [-106, 22], [-110, 24], [-114, 31], [-110, 23], [-112, 28],
      [-117, 32], [-122, 37], [-124, 43], [-125, 49], [-131, 54], [-138, 59], [-148, 60],
      [-156, 57], [-163, 55], [-166, 60],
    ],
  },
  // Greenland
  {
    isIce: true,
    pts: [
      [-45, 60], [-52, 63], [-54, 70], [-68, 76], [-62, 82], [-30, 83], [-18, 81],
      [-21, 74], [-25, 70], [-36, 65],
    ],
  },
  // Iceland & Caribbean accents
  { pts: [[-24, 65], [-18, 66], [-14, 65], [-18, 63], [-23, 64]] },
  { pts: [[-85, 22], [-79, 23], [-74, 20], [-77, 19], [-82, 21]] },
  // South America
  {
    pts: [
      [-78, 9], [-72, 12], [-66, 10], [-61, 10], [-52, 5], [-49, 0], [-42, -3],
      [-35, -6], [-38, -13], [-40, -21], [-46, -24], [-49, -28], [-53, -34], [-58, -38],
      [-65, -42], [-67, -49], [-69, -54], [-74, -53], [-75, -46], [-73, -38], [-71, -30],
      [-71, -18], [-77, -12], [-81, -5], [-79, 2],
    ],
  },
  // Great Britain & Ireland
  { pts: [[-6, 50], [-5, 54], [-6, 58], [-2, 58], [1, 53], [1, 51], [-3, 50]] },
  { pts: [[-10, 52], [-9, 55], [-6, 55], [-6, 52]] },
  // Mainland Europe + Scandinavia + Mediterranean
  {
    pts: [
      [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [7, 54], [9, 57], [11, 56],
      [6, 59], [5, 62], [14, 68], [24, 71], [31, 70], [43, 67], [58, 69], [60, 58],
      [54, 48], [46, 44], [40, 43], [36, 45], [30, 46], [28, 42], [25, 40], [23, 37],
      [20, 39], [16, 40], [18, 41], [14, 45], [12, 43], [15, 38], [12, 41], [9, 44],
      [4, 43], [0, 39], [-5, 36],
    ],
  },
  // Africa
  {
    pts: [
      [-17, 15], [-16, 21], [-12, 28], [-6, 35], [4, 37], [11, 37], [12, 33], [20, 31],
      [25, 32], [32, 31], [34, 27], [38, 20], [43, 12], [51, 12], [48, 4], [41, -2],
      [40, -10], [35, -18], [35, -24], [31, -30], [25, -34], [18, -34], [15, -26],
      [13, -15], [12, -6], [9, 4], [3, 6], [-4, 5], [-12, 7],
    ],
  },
  // Madagascar
  { pts: [[44, -25], [47, -15], [50, -12], [49, -19], [46, -25]] },
  // Asia + Arabia + India + SE Asia
  {
    pts: [
      [27, 40], [36, 42], [41, 41], [47, 45], [52, 46], [58, 56], [62, 68], [72, 73],
      [96, 76], [116, 74], [140, 73], [165, 69], [178, 66], [164, 60], [156, 52],
      [142, 54], [136, 45], [129, 40], [127, 35], [125, 39], [120, 39], [122, 32],
      [118, 24], [110, 20], [108, 12], [104, 8], [101, 13], [104, 2], [100, 6],
      [97, 16], [92, 22], [87, 21], [82, 16], [78, 8], [75, 13], [72, 21], [67, 24],
      [60, 25], [56, 26], [52, 24], [49, 29], [56, 24], [59, 22], [54, 17], [44, 13],
      [40, 19], [35, 29], [34, 34], [31, 36], [27, 37],
    ],
  },
  // Sri Lanka
  { pts: [[80, 9.6], [81.8, 7.8], [81.2, 6.0], [79.8, 7.2]] },
  // Japan
  { pts: [[130, 31], [131, 34], [136, 35], [140, 36], [141, 41], [145, 44], [141, 45], [139, 40], [135, 36], [131, 34]] },
  // Maritime SE Asia (Sumatra, Java, Borneo, Philippines)
  { pts: [[96, 5], [101, 1], [106, -6], [114, -8], [114, -7], [104, -5], [98, 2]] },
  { pts: [[109, 2], [116, 6], [119, 1], [116, -4], [110, -3]] },
  { pts: [[120, 18], [123, 14], [126, 7], [122, 7], [120, 14]] },
  // Australia & Tasmania
  {
    pts: [
      [114, -22], [122, -17], [130, -12], [136, -12], [136, -15], [141, -16], [142, -11],
      [146, -17], [153, -26], [150, -37], [144, -38], [138, -35], [130, -32], [122, -34],
      [115, -34], [113, -27],
    ],
  },
  { pts: [[145, -41], [148, -41], [147, -43], [145, -43]] },
  // New Zealand
  { pts: [[173, -35], [178, -38], [175, -41], [170, -43], [167, -46], [171, -45], [175, -39]] },
  // Antarctica
  {
    isIce: true,
    pts: [
      [-180, -73], [-145, -75], [-100, -73], [-64, -64], [-55, -74], [-25, -75],
      [10, -70], [60, -68], [105, -67], [145, -67], [170, -72], [180, -73],
      [180, -90], [-180, -90],
    ],
  },
];

// Major global metropolitan light corridors [lon, lat, radiusPxScale]
const NIGHT_CITY_CLUSTERS_LONLAT: Array<[number, number, number]> = [
  // North America
  [-74.0, 40.7, 1.3], [-71.1, 42.3, 0.9], [-77.0, 38.9, 1.0], [-79.4, 43.7, 0.95],
  [-87.6, 41.9, 1.15], [-84.4, 33.7, 0.9], [-95.4, 29.8, 1.05], [-96.8, 32.8, 1.0],
  [-118.2, 34.1, 1.2], [-122.4, 37.8, 0.95], [-122.3, 47.6, 0.75], [-99.1, 19.4, 1.0],
  // South America
  [-46.6, -23.5, 1.15], [-43.2, -22.9, 0.85], [-58.4, -34.6, 1.0], [-70.7, -33.4, 0.75],
  [-74.1, 4.7, 0.75], [-77.0, -12.0, 0.7],
  // Europe
  [-0.1, 51.5, 1.25], [2.3, 48.9, 1.25], [4.9, 52.4, 1.05], [7.0, 51.2, 1.15],
  [13.4, 52.5, 0.95], [9.2, 45.5, 1.05], [12.5, 41.9, 0.9], [-3.7, 40.4, 0.95],
  [21.0, 52.2, 0.85], [37.6, 55.7, 1.25], [30.3, 59.9, 0.8], [29.0, 41.0, 1.05],
  // Middle East & Africa
  [31.2, 30.0, 1.2], [31.0, 26.8, 0.75], [32.5, 25.7, 0.65], // Nile corridor
  [35.2, 31.8, 0.8], [46.7, 24.7, 0.95], [55.3, 25.2, 1.15], [51.4, 35.7, 0.95],
  [3.4, 6.5, 0.85], [28.0, -26.2, 0.9], [36.8, -1.3, 0.7], [-7.6, 33.6, 0.75],
  // South Asia (including Kashmir/Punjab/Ganges/Deccan)
  [74.8, 34.1, 0.68], [74.3, 31.5, 1.0], [73.1, 33.7, 0.75], [67.0, 24.9, 0.95],
  [77.2, 28.6, 1.35], [80.9, 26.8, 1.05], [88.4, 22.6, 1.1], [72.9, 19.1, 1.2],
  [77.6, 13.0, 1.0], [80.3, 13.1, 0.85], [78.5, 17.4, 0.9],
  // East & Southeast Asia
  [116.4, 39.9, 1.35], [121.5, 31.2, 1.4], [114.1, 22.3, 1.3], [104.1, 30.6, 1.0],
  [127.0, 37.6, 1.15], [139.7, 35.7, 1.35], [135.5, 34.7, 1.05], [121.5, 25.0, 0.9],
  [100.5, 13.8, 1.0], [103.8, 1.35, 1.05], [106.8, -6.2, 1.15], [121.0, 14.6, 0.9],
  // Oceania
  [151.2, -33.9, 0.9], [145.0, -37.8, 0.85], [174.8, -36.8, 0.6],
];

// Geological mountain / highland elevation regions [lon, lat, rxDeg, ryDeg, strength, rotRad]
const MOUNTAIN_BELTS: Array<[number, number, number, number, number, number]> = [
  [83, 33, 15, 7.5, 1.0, -0.22], // Himalayas / Karakoram / Kashmir / Tibet
  [71, 36, 7, 4.5, 0.85, 0.2], // Hindu Kush / Pamirs
  [-68, -21, 5.5, 26, 0.9, 0.08], // Central/Southern Andes
  [-75, 2, 4, 12, 0.82, -0.15], // Northern Andes
  [-113, 44, 7.5, 16, 0.84, -0.25], // Rockies
  [-136, 59, 9, 5, 0.78, -0.35], // Alaska / Coast Ranges
  [10, 46.5, 7, 2.6, 0.75, 0.12], // European Alps
  [44, 42, 6.5, 2.8, 0.72, -0.2], // Caucasus
  [51, 32, 7.5, 3.6, 0.65, -0.45], // Zagros
  [39, 9, 4.5, 6, 0.7, 0.05], // Ethiopian Highlands
  [-4, 32, 7, 2.2, 0.62, 0.25], // Atlas Mountains
  [18, 64, 4.5, 7.5, 0.58, 0.3], // Scandinavian Mountains
  [105, 52, 14, 5, 0.55, 0.1], // Siberian / Altai ridges
];

// Fast deterministic integer hash noise (zero Math.sin per pixel)
function hash2(ix: number, iy: number): number {
  let n = (ix * 374761393 + iy * 668265263) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  n = n ^ (n >> 16);
  return (n >>> 0) / 4294967295;
}

function valueNoise2D(x: number, y: number, periodX = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const wrap = (v: number) => (periodX > 0 ? ((v % periodX) + periodX) % periodX : v);
  const x0 = wrap(ix);
  const x1 = wrap(ix + 1);

  const a = hash2(x0, iy);
  const b = hash2(x1, iy);
  const c = hash2(x0, iy + 1);
  const d = hash2(x1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbmPeriodic(u: number, v: number, baseFreqX: number, baseFreqY: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freqX = baseFreqX;
  let freqY = baseFreqY;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise2D(u * freqX, v * freqY, Math.round(freqX));
    norm += amp;
    amp *= 0.5;
    freqX *= 2;
    freqY *= 2;
  }
  return sum / norm;
}

function lonLatToCanvas(lon: number, lat: number, W: number, H: number): [number, number] {
  return [((lon + 180) / 360) * W, ((90 - lat) / 180) * H];
}

function traceOrganicLonLatPolygon(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  W: number,
  H: number,
  seed: number,
  subdivide = true
): void {
  ctx.beginPath();
  if (!subdivide) {
    pts.forEach(([lon, lat], i) => {
      const [x, y] = lonLatToCanvas(lon, lat, W, H);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    return;
  }

  let started = false;
  for (let i = 0; i < pts.length; i++) {
    const [lon1, lat1] = pts[i];
    const [lon2, lat2] = pts[(i + 1) % pts.length];
    const [x1, y1] = lonLatToCanvas(lon1, lat1, W, H);
    const [x2, y2] = lonLatToCanvas(lon2, lat2, W, H);
    const edgePx = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(3, Math.min(18, Math.round(edgePx / (W / 180))));
    const nx = -(y2 - y1) / Math.max(1, edgePx);
    const ny = (x2 - x1) / Math.max(1, edgePx);
    const scale = (W / 1024) * 2.2;

    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const bx = x1 + (x2 - x1) * t;
      const by = y1 + (y2 - y1) * t;
      const envelope = Math.sin(t * Math.PI);
      const n1 = Math.sin(bx * 0.08 + by * 0.07 + seed * 1.7) * 1.8 * scale;
      const n2 = Math.cos(bx * 0.22 - by * 0.19 + i * 2.3) * 0.9 * scale;
      const disp = (n1 + n2) * envelope;
      const px = bx + nx * disp;
      const py = by + ny * disp;
      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
  }
  ctx.closePath();
}

function buildMoonTexture(size: number): THREE.CanvasTexture {
  const W = size;
  const H = Math.round(size / 2);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(W, H);
    const d = img.data;
    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const n = fbmPeriodic(u, v, 8, 4, 4);
        const maria = fbmPeriodic(u + 0.31, v + 0.14, 3, 2, 3);
        const shade = Math.round(92 + n * 78 - (maria > 0.53 ? (maria - 0.53) * 140 : 0));
        const idx = (y * W + x) * 4;
        d[idx] = Math.max(48, Math.min(212, shade));
        d[idx + 1] = Math.max(50, Math.min(215, shade + 2));
        d[idx + 2] = Math.max(54, Math.min(222, shade + 6));
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle crisp lunar craters
    for (let i = 0; i < 46; i++) {
      const cx = (i * 137 + 31) % W;
      const cy = Math.round(H * 0.12 + ((i * 73) % (H * 0.76)));
      const r = (2.5 + (i % 6) * 2.2) * (W / 512);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(38, 42, 50, 0.28)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(210, 218, 228, 0.2)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function generatePlanetaryBundle(tier: PlanetaryLodTier): PlanetaryTextureBundle {
  const W = tier === 'high' ? 2048 : tier === 'balanced' ? 1536 : 1024;
  const H = W >> 1;

  // 1. Rasterize accurate continental land + ice masks + coastal shelf distance blur
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = W;
  maskCanvas.height = H;
  const mCtx = maskCanvas.getContext('2d')!;
  mCtx.fillStyle = '#000000';
  mCtx.fillRect(0, 0, W, H);

  for (let i = 0; i < GEO_LANDMASSES_LONLAT.length; i++) {
    const lm = GEO_LANDMASSES_LONLAT[i];
    traceOrganicLonLatPolygon(mCtx, lm.pts, W, H, i + 1, !lm.isIce);
    mCtx.fillStyle = lm.isIce ? '#ffffff' : '#909090';
    mCtx.fill();
  }

  // Shallow marine continental shelf mask (soft edge blur around land)
  const shelfCanvas = document.createElement('canvas');
  shelfCanvas.width = W;
  shelfCanvas.height = H;
  const sCtx = shelfCanvas.getContext('2d')!;
  sCtx.fillStyle = '#000000';
  sCtx.fillRect(0, 0, W, H);
  sCtx.save();
  sCtx.filter = `blur(${Math.max(3, Math.round(W / 180))}px)`;
  sCtx.drawImage(maskCanvas, 0, 0);
  sCtx.restore();

  // Mountain elevation belts rasterized cleanly
  const ridgeCanvas = document.createElement('canvas');
  ridgeCanvas.width = W;
  ridgeCanvas.height = H;
  const rdgCtx = ridgeCanvas.getContext('2d')!;
  rdgCtx.fillStyle = '#000000';
  rdgCtx.fillRect(0, 0, W, H);
  for (const [lon, lat, rxDeg, ryDeg, strength, rot] of MOUNTAIN_BELTS) {
    const [cx, cy] = lonLatToCanvas(lon, lat, W, H);
    const rx = (rxDeg / 360) * W;
    const ry = (ryDeg / 180) * H;
    rdgCtx.save();
    rdgCtx.translate(cx, cy);
    rdgCtx.rotate(rot);
    rdgCtx.scale(1, ry / Math.max(1, rx));
    const grad = rdgCtx.createRadialGradient(0, 0, 1, 0, 0, rx);
    grad.addColorStop(0, `rgba(255,255,255,${strength.toFixed(2)})`);
    grad.addColorStop(0.55, `rgba(180,180,180,${(strength * 0.55).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    rdgCtx.fillStyle = grad;
    rdgCtx.beginPath();
    rdgCtx.arc(0, 0, rx, 0, Math.PI * 2);
    rdgCtx.fill();
    rdgCtx.restore();
  }

  const maskData = mCtx.getImageData(0, 0, W, H).data;
  const shelfData = sCtx.getImageData(0, 0, W, H).data;
  const ridgeData = rdgCtx.getImageData(0, 0, W, H).data;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = W;
  albedoCanvas.height = H;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(W, H);
  const aOut = aImg.data;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = W;
  roughCanvas.height = H;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(W, H);
  const rOut = rImg.data;

  const heightField = new Float32Array(W * H);

  const smoothEllipse = (
    lon: number,
    lat: number,
    cLon: number,
    cLat: number,
    rx: number,
    ry: number,
    tilt = 0
  ): number => {
    const dx = lon - cLon;
    const dy = lat - cLat;
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const u = (dx * c + dy * s) / rx;
    const v = (-dx * s + dy * c) / ry;
    const d2 = u * u + v * v;
    return Math.exp(-d2 * 1.45);
  };

  for (let y = 0; y < H; y++) {
    const v = y / H;
    const lat = 90 - v * 180;
    const absLat = Math.abs(lat);
    const latNorm = absLat / 90;

    for (let x = 0; x < W; x++) {
      const u = x / W;
      const lon = u * 360 - 180;
      const pIdx = y * W + x;
      const cIdx = pIdx * 4;

      const mVal = maskData[cIdx];
      const shVal = shelfData[cIdx] / 255;
      const ridgeVal = ridgeData[cIdx] / 255;

      const nMacro = fbmPeriodic(u, v, 10, 5, 3);
      const nMicro = fbmPeriodic(u + 0.17, v + 0.29, 36, 18, 2);
      const ridgeNoise = 1 - Math.abs(fbmPeriodic(u + 0.41, v + 0.13, 28, 14, 3) * 2 - 1);

      if (mVal < 40) {
        // Ocean: deep abyssal planes + mid-ocean bathymetry + turquoise-slate coastal shelves
        const depthNoise = nMacro * 0.65 + nMicro * 0.35;
        const shelf = Math.max(0, Math.min(1, shVal * 1.45));
        const polarFreeze = Math.max(0, (absLat - 76) / 12) * (0.65 + depthNoise * 0.4);

        let r = 6 + depthNoise * 9 + shelf * 14;
        let g = 20 + depthNoise * 16 + shelf * 46;
        let b = 46 + depthNoise * 24 + shelf * 62;

        if (polarFreeze > 0.35) {
          const iceBlend = Math.min(1, (polarFreeze - 0.35) * 1.6);
          r = r * (1 - iceBlend) + 188 * iceBlend;
          g = g * (1 - iceBlend) + 205 * iceBlend;
          b = b * (1 - iceBlend) + 220 * iceBlend;
        }

        aOut[cIdx] = Math.round(r);
        aOut[cIdx + 1] = Math.round(g);
        aOut[cIdx + 2] = Math.round(b);
        aOut[cIdx + 3] = 255;

        const oceanRough = Math.round(72 + depthNoise * 22 + shelf * 18 + (polarFreeze > 0.35 ? 45 : 0));
        rOut[cIdx] = oceanRough;
        rOut[cIdx + 1] = oceanRough;
        rOut[cIdx + 2] = oceanRough;
        rOut[cIdx + 3] = 255;

        heightField[pIdx] = 0.04 + depthNoise * 0.06 + shelf * 0.04;
      } else {
        // Landmasses: organic biome shading + ridged multifractal mountain elevations
        const isPolarIceCap = mVal > 210 || absLat > 73 + (nMacro - 0.5) * 8;
        const sculptedRidge = ridgeVal * (0.56 + ridgeNoise * 0.62);
        const elev = Math.min(1.0, 0.12 + sculptedRidge * 0.72 + nMacro * 0.2 + nMicro * 0.14);
        heightField[pIdx] = 0.22 + elev * 0.78;

        // Smooth organic elliptical desert & steppe belts (zero hard rectangular boundaries)
        const wLon = lon + (nMacro - 0.5) * 7.5;
        const wLat = lat + (nMicro - 0.5) * 4.2;
        const aridSahara = smoothEllipse(wLon, wLat, 14, 23, 28, 10, -0.06);
        const aridArabia = smoothEllipse(wLon, wLat, 47, 24, 15, 9, -0.2);
        const aridCentralAsia = smoothEllipse(wLon, wLat, 79, 41, 24, 9.5, 0.12) * 0.82;
        const aridOutback = smoothEllipse(wLon, wLat, 131, -25, 14, 7.5, -0.1) * 0.88;
        const aridSwUs = smoothEllipse(wLon, wLat, -110, 30, 8.5, 7, -0.25) * 0.72;
        const aridMask = Math.min(
          1,
          Math.max(aridSahara, aridArabia, aridCentralAsia, aridOutback, aridSwUs) * (0.78 + nMacro * 0.35)
        );

        const tropicalFactor = Math.max(0, 1 - absLat / 22);
        const borealFactor = Math.max(0, Math.min(1, (absLat - 48) / 22));

        // Base vegetated forest/steppe color
        const vegShade = 0.75 + nMicro * 0.35;
        let r = (26 + tropicalFactor * -4 + borealFactor * 8) * vegShade;
        let g = (54 + tropicalFactor * 8 - borealFactor * 10) * vegShade;
        let b = (38 - tropicalFactor * 6 + borealFactor * 6) * vegShade;
        let landRough = 216;

        // Smooth blend into arid desert ochre-taupe
        if (aridMask > 0.04) {
          const k = Math.min(1, aridMask);
          const sandShade = 0.8 + nMicro * 0.28;
          r = r * (1 - k) + 114 * sandShade * k;
          g = g * (1 - k) + 96 * sandShade * k;
          b = b * (1 - k) + 72 * sandShade * k;
          landRough = Math.round(landRough * (1 - k) + 210 * k);
        }

        // Smooth blend into alpine granite ridge rock at higher elevation
        if (elev > 0.42) {
          const rk = Math.min(1, (elev - 0.42) * 2.15);
          const rockTone = 82 + ridgeNoise * 38 + nMicro * 18;
          r = r * (1 - rk) + rockTone * rk;
          g = g * (1 - rk) + (rockTone - 2) * rk;
          b = b * (1 - rk) + (rockTone + 3) * rk;
          landRough = Math.round(landRough * (1 - rk) + 232 * rk);
        }

        // Smooth natural snowline clinging to jagged high mountain crests + polar ice caps
        const snowRaw = elev + ridgeNoise * 0.12 - (0.78 - latNorm * 0.24);
        const snowBlend = isPolarIceCap ? 1.0 : Math.max(0, Math.min(1, snowRaw / 0.16));
        if (snowBlend > 0.02) {
          const alpineShade = 0.84 + nMicro * 0.16;
          r = r * (1 - snowBlend) + 194 * alpineShade * snowBlend;
          g = g * (1 - snowBlend) + 206 * alpineShade * snowBlend;
          b = b * (1 - snowBlend) + 220 * alpineShade * snowBlend;
          landRough = Math.round(landRough * (1 - snowBlend) + 142 * snowBlend);
        }

        aOut[cIdx] = Math.max(0, Math.min(255, Math.round(r)));
        aOut[cIdx + 1] = Math.max(0, Math.min(255, Math.round(g)));
        aOut[cIdx + 2] = Math.max(0, Math.min(255, Math.round(b)));
        aOut[cIdx + 3] = 255;

        rOut[cIdx] = landRough;
        rOut[cIdx + 1] = landRough;
        rOut[cIdx + 2] = landRough;
        rOut[cIdx + 3] = 255;
      }
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // 2. Sobel tangent-space Normal Map from planetary heightfield
  const normCanvas = document.createElement('canvas');
  normCanvas.width = W;
  normCanvas.height = H;
  const nCtx = normCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(W, H);
  const nOut = nImg.data;
  const bumpStrength = 3.2;

  for (let y = 0; y < H; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(H - 1, y + 1);
    for (let x = 0; x < W; x++) {
      const xm = (x - 1 + W) % W;
      const xp = (x + 1) % W;
      const dx = (heightField[y * W + xp] - heightField[y * W + xm]) * bumpStrength;
      const dy = (heightField[yp * W + x] - heightField[ym * W + x]) * bumpStrength;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const nx = -dx * invLen;
      const ny = dy * invLen;
      const nz = invLen;
      const cIdx = (y * W + x) * 4;
      nOut[cIdx] = Math.round((nx * 0.5 + 0.5) * 255);
      nOut[cIdx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nOut[cIdx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nOut[cIdx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  // 3. Nighttime City Lights Map (strictly at accurate global metropolitan & corridor coordinates)
  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = W;
  emissiveCanvas.height = H;
  const eCtx = emissiveCanvas.getContext('2d')!;
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, W, H);

  const pxScale = W / 1024;
  eCtx.strokeStyle = 'rgba(224, 182, 102, 0.24)';
  eCtx.lineWidth = Math.max(1, 0.9 * pxScale);
  for (let i = 0; i < NIGHT_CITY_CLUSTERS_LONLAT.length; i++) {
    const [lon, lat, sizeMult] = NIGHT_CITY_CLUSTERS_LONLAT[i];
    const [hx, hy] = lonLatToCanvas(lon, lat, W, H);

    // Connect nearby regional urban corridors
    for (let k = i + 1; k < Math.min(NIGHT_CITY_CLUSTERS_LONLAT.length, i + 4); k++) {
      const [lon2, lat2] = NIGHT_CITY_CLUSTERS_LONLAT[k];
      if (Math.hypot(lon2 - lon, lat2 - lat) < 12) {
        const [nx, ny] = lonLatToCanvas(lon2, lat2, W, H);
        eCtx.beginPath();
        eCtx.moveTo(hx, hy);
        eCtx.lineTo(nx, ny);
        eCtx.stroke();
      }
    }

    const r = 10.5 * sizeMult * pxScale;
    const glow = eCtx.createRadialGradient(hx, hy, 0.5, hx, hy, r);
    glow.addColorStop(0, 'rgba(255, 228, 158, 0.96)');
    glow.addColorStop(0.32, 'rgba(224, 182, 102, 0.52)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    eCtx.fillStyle = glow;
    eCtx.beginPath();
    eCtx.arc(hx, hy, r, 0, Math.PI * 2);
    eCtx.fill();

    // Fine urban light speckles
    for (let j = 0; j < 20; j++) {
      const a = j * 2.39996 + i * 1.1;
      const dist = ((j * 5 + 3) % 11) * (r / 11);
      const sx = hx + Math.cos(a) * dist * 1.15;
      const sy = hy + Math.sin(a) * dist * 0.72;
      eCtx.fillStyle = j % 6 === 0 ? 'rgba(224, 242, 254, 0.78)' : 'rgba(255, 224, 146, 0.88)';
      eCtx.fillRect(sx, sy, Math.max(1, 1.3 * pxScale), Math.max(1, 1.2 * pxScale));
    }
  }

  // 4. Natural Multi-Band Atmospheric Cloud Layer (ITCZ + mid-latitude fronts + wispy cirrus)
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = W;
  cloudCanvas.height = H;
  const cCtx = cloudCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(W, H);
  const cOut = cImg.data;

  for (let y = 0; y < H; y++) {
    const v = y / H;
    const latRad = (0.5 - v) * Math.PI;
    const absLat = Math.abs(latRad);
    // Physical cloud climatology: ITCZ peak near equator, dry subtropics ~0.42 rad, storm tracks ~0.88 rad
    const itcz = Math.exp(-Math.pow(absLat / 0.24, 2)) * 0.22;
    const stormTrack = Math.exp(-Math.pow((absLat - 0.85) / 0.28, 2)) * 0.28;
    const polarCloud = Math.exp(-Math.pow((absLat - 1.32) / 0.2, 2)) * 0.16;
    const beltBias = 0.08 + itcz + stormTrack + polarCloud;

    for (let x = 0; x < W; x++) {
      const u = x / W;
      // Slight zonal swirl shear for natural cyclonic curvature
      const warp = (fbmPeriodic(u, v, 6, 3, 2) - 0.5) * 0.08;
      const cloudNoise = fbmPeriodic((u + warp + 1) % 1, v + warp * 0.35, 14, 7, 4);
      const fineWisp = fbmPeriodic(u, v, 34, 17, 2);
      const density = cloudNoise * 0.72 + fineWisp * 0.28 + beltBias - 0.56;
      const alpha = Math.max(0, Math.min(1, density * 2.45));
      const cIdx = (y * W + x) * 4;
      cOut[cIdx] = 242;
      cOut[cIdx + 1] = 247;
      cOut[cIdx + 2] = 252;
      cOut[cIdx + 3] = Math.round(alpha * 225);
    }
  }
  cCtx.putImageData(cImg, 0, 0);

  const albedoTex = new THREE.CanvasTexture(albedoCanvas);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.wrapS = THREE.RepeatWrapping;

  const normalTex = new THREE.CanvasTexture(normCanvas);
  normalTex.wrapS = THREE.RepeatWrapping;

  const roughnessTex = new THREE.CanvasTexture(roughCanvas);
  roughnessTex.wrapS = THREE.RepeatWrapping;

  const emissiveTex = new THREE.CanvasTexture(emissiveCanvas);
  emissiveTex.colorSpace = THREE.SRGBColorSpace;
  emissiveTex.wrapS = THREE.RepeatWrapping;

  const cloudsTex = new THREE.CanvasTexture(cloudCanvas);
  cloudsTex.colorSpace = THREE.SRGBColorSpace;
  cloudsTex.wrapS = THREE.RepeatWrapping;

  const moonTex = buildMoonTexture(tier === 'eco' ? 256 : 512);

  return {
    tier,
    albedoTex,
    normalTex,
    roughnessTex,
    emissiveTex,
    cloudsTex,
    moonTex,
  };
}

const HYDRATED_TIERS = new Set<PlanetaryLodTier>();

function loadPlanetaryImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function hydrateBundleWithNasaAssets(bundle: PlanetaryTextureBundle): void {
  if (typeof document === 'undefined' || HYDRATED_TIERS.has(bundle.tier)) return;
  HYDRATED_TIERS.add(bundle.tier);

  const W = bundle.tier === 'high' ? 2048 : bundle.tier === 'balanced' ? 1536 : 1024;
  const H = W >> 1;
  const moonW = bundle.tier === 'eco' ? 512 : 1024;
  const moonH = moonW >> 1;

  void Promise.all([
    loadPlanetaryImage('/textures/earth/earth_day_2048.jpg'),
    loadPlanetaryImage('/textures/earth/earth_normal_2048.jpg'),
    loadPlanetaryImage('/textures/earth/earth_specular_2048.jpg'),
    loadPlanetaryImage('/textures/earth/earth_lights_2048.png'),
    loadPlanetaryImage('/textures/earth/earth_clouds_1024.png'),
    loadPlanetaryImage('/textures/earth/moon_1024.jpg'),
  ]).then(([dayImg, normalImg, specImg, lightsImg, cloudsImg, moonImg]) => {
    if (dayImg) {
      const canvas = bundle.albedoTex.image as HTMLCanvasElement;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(dayImg, 0, 0, W, H);
        bundle.albedoTex.needsUpdate = true;
      }
    }

    if (normalImg) {
      const canvas = bundle.normalTex.image as HTMLCanvasElement;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(normalImg, 0, 0, W, H);
        bundle.normalTex.needsUpdate = true;
      }
    }

    if (specImg) {
      const canvas = bundle.roughnessTex.image as HTMLCanvasElement;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(specImg, 0, 0, W, H);
        const imgData = ctx.getImageData(0, 0, W, H);
        const d = imgData.data;
        // Convert ocean-bright specular map into calibrated PBR roughness (ocean ~0.25, land ~0.88)
        for (let i = 0; i < d.length; i += 4) {
          const spec = d[i];
          const rough = Math.max(58, Math.min(232, Math.round(228 - (spec / 255) * 164)));
          d[i] = rough;
          d[i + 1] = rough;
          d[i + 2] = rough;
          d[i + 3] = 255;
        }
        ctx.putImageData(imgData, 0, 0);
        bundle.roughnessTex.needsUpdate = true;
      }
    }

    if (lightsImg) {
      const canvas = bundle.emissiveTex.image as HTMLCanvasElement;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, W, H);
        ctx.drawImage(lightsImg, 0, 0, W, H);
        const imgData = ctx.getImageData(0, 0, W, H);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const lum = Math.max(d[i], d[i + 1], d[i + 2]);
          if (lum < 14) {
            d[i] = 0;
            d[i + 1] = 0;
            d[i + 2] = 0;
          } else {
            const norm = Math.min(1, ((lum - 14) / 241) * 1.18);
            d[i] = Math.min(255, Math.round(255 * norm));
            d[i + 1] = Math.min(255, Math.round(212 * norm));
            d[i + 2] = Math.min(255, Math.round(134 * norm));
          }
          d[i + 3] = 255;
        }
        ctx.putImageData(imgData, 0, 0);
        bundle.emissiveTex.needsUpdate = true;
      }
    }

    if (cloudsImg) {
      const canvas = bundle.cloudsTex.image as HTMLCanvasElement;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(cloudsImg, 0, 0, W, H);
        const imgData = ctx.getImageData(0, 0, W, H);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const lum = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
          const aNorm = d[i + 3] / 255;
          const raw = lum * aNorm;
          const density = Math.max(0, Math.min(1, (raw - 0.12) * 1.32));
          d[i] = 244;
          d[i + 1] = 248;
          d[i + 2] = 253;
          d[i + 3] = Math.round(density * 232);
        }
        ctx.putImageData(imgData, 0, 0);
        bundle.cloudsTex.needsUpdate = true;
      }
    }

    if (moonImg) {
      const canvas = bundle.moonTex.image as HTMLCanvasElement;
      canvas.width = moonW;
      canvas.height = moonH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(moonImg, 0, 0, moonW, moonH);
        bundle.moonTex.needsUpdate = true;
      }
    }
  });
}

export function getCachedPlanetaryTextures(tier: PlanetaryLodTier): PlanetaryTextureBundle {
  const existing = TEXTURE_CACHE.get(tier);
  if (existing) {
    hydrateBundleWithNasaAssets(existing);
    return existing;
  }
  const created = generatePlanetaryBundle(tier);
  TEXTURE_CACHE.set(tier, created);
  hydrateBundleWithNasaAssets(created);
  return created;
}

/**
 * Extends Earth's MeshStandardMaterial with physical day/night city-light masking,
 * soft cloud shadow projection on sunlit surfaces, and subtle Rayleigh twilight scatter.
 */
export function enhanceEarthSurfaceMaterial(
  mat: THREE.MeshStandardMaterial,
  cloudTex: THREE.Texture
): EarthSurfaceShaderUniforms {
  const uniforms: EarthSurfaceShaderUniforms = {
    uSunDirWorld: { value: new THREE.Vector3(0.6, 0.35, 0.72).normalize() },
    uCloudTex: { value: cloudTex },
    uCloudUvOffset: { value: 0 },
    uNightLightScale: { value: 1.0 },
    uTwilightStrength: { value: 1.0 },
    uCloudShadowStrength: { value: 0.26 },
  };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDirWorld = uniforms.uSunDirWorld;
    shader.uniforms.uCloudTex = uniforms.uCloudTex;
    shader.uniforms.uCloudUvOffset = uniforms.uCloudUvOffset;
    shader.uniforms.uNightLightScale = uniforms.uNightLightScale;
    shader.uniforms.uTwilightStrength = uniforms.uTwilightStrength;
    shader.uniforms.uCloudShadowStrength = uniforms.uCloudShadowStrength;

    shader.vertexShader =
      `varying vec3 vPlanetWorldNormal;\nvarying vec2 vPlanetUv;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPlanetUv = uv;
        vPlanetWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader =
      `uniform vec3 uSunDirWorld;
      uniform sampler2D uCloudTex;
      uniform float uCloudUvOffset;
      uniform float uNightLightScale;
      uniform float uTwilightStrength;
      uniform float uCloudShadowStrength;
      varying vec3 vPlanetWorldNormal;
      varying vec2 vPlanetUv;\n` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float pSunDot = dot(normalize(vPlanetWorldNormal), normalize(uSunDirWorld));
          float pDayFactor = smoothstep(-0.08, 0.35, pSunDot);
          vec2 cloudSampleUv = vec2(fract(vPlanetUv.x - uCloudUvOffset + 0.004), clamp(vPlanetUv.y + 0.002, 0.001, 0.999));
          float cloudCover = texture2D(uCloudTex, cloudSampleUv).a;
          diffuseColor.rgb *= 1.0 - cloudCover * pDayFactor * uCloudShadowStrength;`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float nightSunDot = dot(normalize(vPlanetWorldNormal), normalize(uSunDirWorld));
          float nightMask = smoothstep(0.14, -0.22, nightSunDot);
          totalEmissiveRadiance *= nightMask * uNightLightScale;
          float terminatorBand = exp(-pow(nightSunDot * 6.5, 2.0)) * uTwilightStrength;
          totalEmissiveRadiance += vec3(0.32, 0.16, 0.07) * terminatorBand * 0.12;`
        );
  };
  mat.customProgramCacheKey = () => 'sheikh_planetary_surface_v1';
  return uniforms;
}

/**
 * Extends Cloud Sphere MeshStandardMaterial so clouds darken organically on Earth's night side
 * and exhibit subtle warm horizon scattering across the twilight terminator.
 */
export function enhanceCloudLayerMaterial(mat: THREE.MeshStandardMaterial): CloudLayerShaderUniforms {
  const uniforms: CloudLayerShaderUniforms = {
    uSunDirWorld: { value: new THREE.Vector3(0.6, 0.35, 0.72).normalize() },
    uCloudDayBrightness: { value: 1.0 },
  };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDirWorld = uniforms.uSunDirWorld;
    shader.uniforms.uCloudDayBrightness = uniforms.uCloudDayBrightness;

    shader.vertexShader =
      `varying vec3 vCloudWorldNormal;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCloudWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader =
      `uniform vec3 uSunDirWorld;
      uniform float uCloudDayBrightness;
      varying vec3 vCloudWorldNormal;\n` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float cSunDot = dot(normalize(vCloudWorldNormal), normalize(uSunDirWorld));
        float cDay = smoothstep(-0.24, 0.38, cSunDot);
        float cTwilight = exp(-pow(cSunDot * 6.0, 2.0));
        outgoingLight *= mix(0.12, 1.05 * uCloudDayBrightness, cDay);
        outgoingLight += vec3(0.36, 0.21, 0.12) * cTwilight * 0.14;
        diffuseColor.a *= mix(0.38, 1.0, cDay);
        #include <opaque_fragment>`
      );
  };
  mat.customProgramCacheKey = () => 'sheikh_planetary_clouds_v1';
  return uniforms;
}

export const PLANETARY_ATMOS_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldNormal;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const PLANETARY_ATMOS_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDirWorld;
  uniform float uPulse;
  uniform float uOpacity;
  uniform vec3 uColorOuter;
  uniform vec3 uColorInner;
  uniform vec3 uColorTwilight;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPos);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float rim = pow(clamp(1.0 - ndotv, 0.0, 1.0), 3.1);
    float crispEdge = pow(clamp(1.0 - abs(ndotv - 0.14), 0.0, 1.0), 6.2);

    float sunDot = dot(normalize(vWorldNormal), normalize(uSunDirWorld));
    float rayleighDay = 0.24 + 0.88 * smoothstep(-0.34, 0.58, sunDot);
    float twilight = exp(-pow((sunDot + 0.04) * 4.5, 2.0));

    vec3 baseCol = mix(uColorInner, uColorOuter, rim);
    baseCol = mix(baseCol, uColorTwilight, twilight * 0.28 * rim);

    float alpha = clamp((rim * 0.72 + crispEdge * 0.26) * rayleighDay * (0.86 + uPulse * 0.42) * uOpacity, 0.0, 0.88);
    gl_FragColor = vec4(baseCol * (0.92 + uPulse * 0.28), alpha);
  }
`;

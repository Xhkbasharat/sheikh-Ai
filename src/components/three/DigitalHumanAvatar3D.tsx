import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { AIExpressionMood, AIOrbState } from '../../types/database';

export interface DigitalHumanAvatar3DProps {
  orbState: AIOrbState;
  aiMood: AIExpressionMood;
  audioLevel?: number;
  frequencyData?: Uint8Array | null;
  isListening?: boolean;
  className?: string;
}

function createSkinTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Soft luminous synthetic-human skin base with cool midnight-studio bounce
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#c8b6ab');
    grad.addColorStop(0.42, '#d9c4b8');
    grad.addColorStop(0.75, '#cbb3a5');
    grad.addColorStop(1, '#a79188');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle warm cheek blush and nose bridge illumination
    const leftCheek = ctx.createRadialGradient(178, 286, 6, 178, 286, 64);
    leftCheek.addColorStop(0, 'rgba(208, 146, 134, 0.24)');
    leftCheek.addColorStop(1, 'rgba(208, 146, 134, 0)');
    ctx.fillStyle = leftCheek;
    ctx.fillRect(100, 210, 156, 150);

    const rightCheek = ctx.createRadialGradient(334, 286, 6, 334, 286, 64);
    rightCheek.addColorStop(0, 'rgba(208, 146, 134, 0.24)');
    rightCheek.addColorStop(1, 'rgba(208, 146, 134, 0)');
    ctx.fillStyle = rightCheek;
    ctx.fillRect(256, 210, 156, 150);

    // Subtle forehead and bridge light falloff
    const centerLight = ctx.createRadialGradient(256, 210, 10, 256, 235, 118);
    centerLight.addColorStop(0, 'rgba(248, 240, 236, 0.22)');
    centerLight.addColorStop(1, 'rgba(248, 240, 236, 0)');
    ctx.fillStyle = centerLight;
    ctx.fillRect(120, 100, 272, 260);

    // Subtle orbital socket depth shading
    const drawSocket = (cx: number, cy: number) => {
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 36);
      g.addColorStop(0, 'rgba(72, 82, 106, 0.26)');
      g.addColorStop(1, 'rgba(72, 82, 106, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 40, cy - 40, 80, 80);
    };
    drawSocket(208, 242);
    drawSocket(304, 242);

    // Fine natural skin micro-grain
    for (let i = 0; i < 4200; i++) {
      const x = (i * 97) % 512;
      const y = ((i * 193) + (i % 7) * 13) % 512;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.028)' : 'rgba(42,32,38,0.025)';
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createIrisTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Sclera white-ice base
    ctx.fillStyle = '#e7edf7';
    ctx.fillRect(0, 0, 256, 256);

    const cx = 128;
    const cy = 128;
    // Outer limbal ring
    const limbal = ctx.createRadialGradient(cx, cy, 42, cx, cy, 56);
    limbal.addColorStop(0, '#0f294d');
    limbal.addColorStop(0.78, '#0b1e3a');
    limbal.addColorStop(1, 'rgba(218, 229, 244, 0)');
    ctx.fillStyle = limbal;
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.fill();

    // Detailed electric-ice blue iris gradient
    const irisGrad = ctx.createRadialGradient(cx, cy, 14, cx, cy, 49);
    irisGrad.addColorStop(0, '#08182e');
    irisGrad.addColorStop(0.36, '#1e69b8');
    irisGrad.addColorStop(0.68, '#53b7f8');
    irisGrad.addColorStop(0.88, '#1a4980');
    irisGrad.addColorStop(1, '#0c2342');
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 49, 0, Math.PI * 2);
    ctx.fill();

    // Radial iris striations
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const inner = 19 + (i % 3) * 3;
      const outer = 45 - (i % 2) * 4;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(186, 232, 255, 0.35)' : 'rgba(14, 48, 92, 0.28)';
      ctx.lineWidth = i % 4 === 0 ? 1.4 : 0.85;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.stroke();
    }

    // Crisp pupil
    ctx.fillStyle = '#040812';
    ctx.beginPath();
    ctx.arc(cx, cy, 19, 0, Math.PI * 2);
    ctx.fill();

    // Studio corneal catchlights
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.beginPath();
    ctx.arc(cx - 11, cy - 11, 5.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(180, 230, 255, 0.45)';
    ctx.beginPath();
    ctx.arc(cx + 12, cy + 9, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createSuitFabricTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#091529';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(84, 155, 235, 0.08)';
    ctx.lineWidth = 1;
    for (let y = 0; y < 256; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    for (let x = 0; x < 256; x += 6) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function buildSculptedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.92, 64, 52);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    let x = v.x;
    let y = v.y;
    let z = v.z;

    // Elongate head vertically and narrow width slightly into realistic cranial proportions
    x *= 0.84;
    y *= 1.14;
    z *= 0.94;

    // Taper lower jaw and refine chin
    if (y < 0.0) {
      const t = Math.min(1, -y / 1.05);
      const jawTaper = 1.0 - t * 0.34;
      x *= jawTaper;
      if (z > 0) {
        // Forward subtle chin projection
        const chinBell = Math.exp(-Math.pow((y + 0.84) / 0.24, 2)) * Math.exp(-Math.pow(x / 0.28, 2));
        z += chinBell * 0.14;
      } else {
        // Taper back of jaw / occiput base
        z *= 1.0 - t * 0.16;
      }
    }

    // Cranial dome fullness at upper back
    if (y > 0.25 && z < 0.15) {
      const dome = Math.exp(-Math.pow((y - 0.55) / 0.45, 2));
      z -= dome * 0.08;
      x *= 1.0 + dome * 0.03;
    }

    // Cheekbone sculptural lift
    if (z > 0.15) {
      const cheekL = Math.exp(-Math.pow((x + 0.46) / 0.22, 2) - Math.pow((y + 0.05) / 0.22, 2));
      const cheekR = Math.exp(-Math.pow((x - 0.46) / 0.22, 2) - Math.pow((y + 0.05) / 0.22, 2));
      z += (cheekL + cheekR) * 0.1;
      x += (cheekR - cheekL) * 0.04;

      // Subtle brow ridge
      const brow = Math.exp(-Math.pow((y - 0.27) / 0.1, 2)) * Math.exp(-Math.pow(x / 0.56, 2));
      z += brow * 0.075;

      // Recessed orbital eye sockets
      const eyeL = Math.exp(-Math.pow((x + 0.29) / 0.15, 2) - Math.pow((y - 0.1) / 0.12, 2));
      const eyeR = Math.exp(-Math.pow((x - 0.29) / 0.15, 2) - Math.pow((y - 0.1) / 0.12, 2));
      z -= (eyeL + eyeR) * 0.165;

      // Subtle nose bridge blend
      const bridge = Math.exp(-Math.pow(x / 0.1, 2) - Math.pow((y - 0.02) / 0.22, 2));
      z += bridge * 0.095;

      // Slight hollow beneath cheekbones for defined jawline
      const hollowL = Math.exp(-Math.pow((x + 0.44) / 0.18, 2) - Math.pow((y + 0.36) / 0.2, 2));
      const hollowR = Math.exp(-Math.pow((x - 0.44) / 0.18, 2) - Math.pow((y + 0.36) / 0.2, 2));
      z -= (hollowL + hollowR) * 0.06;

      // Mouth & philtrum contour
      const mouthArea = Math.exp(-Math.pow(x / 0.25, 2) - Math.pow((y + 0.46) / 0.11, 2));
      z += mouthArea * 0.04;
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

export const DigitalHumanAvatar3D: React.FC<DigitalHumanAvatar3DProps> = ({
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

    const width = Math.max(320, container.clientWidth || 720);
    const height = Math.max(320, container.clientHeight || 560);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Software WebGL detection for smooth frame pacing
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererInfo = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftwareGl = /swiftshader|llvmpipe|software/i.test(rendererInfo);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.55;

    const camera = new THREE.PerspectiveCamera(31, width / height, 0.1, 60);
    camera.position.set(0, 0.28, 4.95);
    camera.lookAt(0, 0.08, 0);

    // 3-Point Studio Lighting (Key, Fill, Electric-Blue Rim)
    const hemiLight = new THREE.HemisphereLight('#b9dcff', '#071429', 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#eef6ff', 1.65);
    keyLight.position.set(2.4, 3.2, 4.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#4a8de8', 0.75);
    fillLight.position.set(-3.2, 0.9, 2.4);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 1.55);
    rimLight.position.set(-1.6, 2.2, -3.4);
    scene.add(rimLight);

    const rightRimLight = new THREE.DirectionalLight('#60a5fa', 0.95);
    rightRimLight.position.set(2.4, 1.4, -2.8);
    scene.add(rightRimLight);

    const faceGlowLight = new THREE.PointLight('#38bdf8', 0.35, 6);
    faceGlowLight.position.set(0, -0.5, 1.8);
    scene.add(faceGlowLight);

    // Procedural textures & materials
    const skinTexture = createSkinTexture(maxAniso);
    const irisTexture = createIrisTexture(maxAniso);
    const suitTexture = createSuitFabricTexture(maxAniso);

    const skinMat = new THREE.MeshPhysicalMaterial({
      map: skinTexture,
      roughness: 0.44,
      metalness: 0.02,
      sheen: 0.38,
      sheenRoughness: 0.58,
      sheenColor: new THREE.Color('#dbeafe'),
      clearcoat: 0.08,
      clearcoatRoughness: 0.6,
    });

    const lipMat = new THREE.MeshPhysicalMaterial({
      color: '#9e6b6b',
      roughness: 0.36,
      metalness: 0.02,
      clearcoat: 0.25,
      clearcoatRoughness: 0.42,
    });

    const hairMat = new THREE.MeshPhysicalMaterial({
      color: '#0e1628',
      roughness: 0.34,
      metalness: 0.18,
      clearcoat: 0.32,
      clearcoatRoughness: 0.35,
    });

    const suitMat = new THREE.MeshPhysicalMaterial({
      map: suitTexture,
      color: '#0c1c38',
      roughness: 0.46,
      metalness: 0.28,
      clearcoat: 0.15,
      clearcoatRoughness: 0.45,
    });

    const collarTrimMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#2563eb',
      emissiveIntensity: 0.72,
      roughness: 0.22,
      metalness: 0.75,
    });

    const eyeMat = new THREE.MeshPhysicalMaterial({
      map: irisTexture,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });

    const eyelidMat = new THREE.MeshPhysicalMaterial({
      color: '#bfa89e',
      roughness: 0.5,
      metalness: 0.02,
    });

    const mouthInteriorMat = new THREE.MeshBasicMaterial({ color: '#1b1118' });

    // Root Avatar Rig
    const avatarRoot = new THREE.Group();
    avatarRoot.position.set(0, -0.32, 0);
    scene.add(avatarRoot);

    // Torso / Tailored Futuristic Collar & Shoulders
    const torsoGroup = new THREE.Group();
    avatarRoot.add(torsoGroup);

    const chestGeo = new THREE.CylinderGeometry(0.86, 1.48, 1.42, 44, 16);
    chestGeo.scale(1.26, 1, 0.56);
    const chestMesh = new THREE.Mesh(chestGeo, suitMat);
    chestMesh.position.set(0, -1.06, -0.06);
    torsoGroup.add(chestMesh);

    // Sculpted Shoulder Caps
    const shoulderGeo = new THREE.SphereGeometry(0.56, 32, 24);
    shoulderGeo.scale(1.15, 0.72, 0.82);
    const leftShoulder = new THREE.Mesh(shoulderGeo, suitMat);
    leftShoulder.position.set(-1.05, -0.66, -0.04);
    leftShoulder.rotation.z = 0.24;
    torsoGroup.add(leftShoulder);

    const rightShoulder = new THREE.Mesh(shoulderGeo, suitMat);
    rightShoulder.position.set(1.05, -0.66, -0.04);
    rightShoulder.rotation.z = -0.24;
    torsoGroup.add(rightShoulder);

    // Tailored High Standing Collar with crisp subtle blue accent rim
    const collarGeo = new THREE.CylinderGeometry(0.52, 0.64, 0.42, 40, 1, true, Math.PI * 0.22, Math.PI * 1.56);
    const collarMesh = new THREE.Mesh(collarGeo, suitMat);
    collarMesh.position.set(0, -0.36, -0.05);
    collarMesh.rotation.y = Math.PI;
    torsoGroup.add(collarMesh);

    const collarRimGeo = new THREE.TorusGeometry(0.525, 0.014, 12, 56, Math.PI * 1.52);
    const collarRim = new THREE.Mesh(collarRimGeo, collarTrimMat);
    collarRim.position.set(0, -0.16, -0.05);
    collarRim.rotation.x = Math.PI / 2;
    collarRim.rotation.z = Math.PI * 0.74;
    torsoGroup.add(collarRim);

    // Center sternum subtle V-seam lines
    const lapelGeo = new THREE.BoxGeometry(0.022, 0.68, 0.03);
    const leftLapel = new THREE.Mesh(lapelGeo, collarTrimMat);
    leftLapel.position.set(-0.22, -0.62, 0.49);
    leftLapel.rotation.z = -0.34;
    torsoGroup.add(leftLapel);

    const rightLapel = new THREE.Mesh(lapelGeo, collarTrimMat);
    rightLapel.position.set(0.22, -0.62, 0.49);
    rightLapel.rotation.z = 0.34;
    torsoGroup.add(rightLapel);

    // Neck
    const neckGeo = new THREE.CylinderGeometry(0.32, 0.39, 0.64, 36);
    const neckMesh = new THREE.Mesh(neckGeo, skinMat);
    neckMesh.position.set(0, -0.04, -0.04);
    torsoGroup.add(neckMesh);

    // Head Pivot (moves & turns naturally)
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.68, 0.02);
    torsoGroup.add(headPivot);

    const headGeo = buildSculptedHeadGeometry();
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headPivot.add(headMesh);

    // Sculpted Nose (bridge + tip + subtle nostrils)
    const noseGroup = new THREE.Group();
    noseGroup.position.set(0, -0.02, 0.83);
    headPivot.add(noseGroup);

    const noseBridgeGeo = new THREE.CylinderGeometry(0.055, 0.088, 0.34, 18);
    noseBridgeGeo.scale(0.85, 1, 1.15);
    const noseBridge = new THREE.Mesh(noseBridgeGeo, skinMat);
    noseBridge.position.set(0, 0.02, -0.02);
    noseBridge.rotation.x = -0.26;
    noseGroup.add(noseBridge);

    const noseTipGeo = new THREE.SphereGeometry(0.082, 20, 16);
    noseTipGeo.scale(1.06, 0.84, 0.95);
    const noseTip = new THREE.Mesh(noseTipGeo, skinMat);
    noseTip.position.set(0, -0.14, 0.045);
    noseGroup.add(noseTip);

    const nostrilGeo = new THREE.SphereGeometry(0.05, 14, 12);
    const leftNostril = new THREE.Mesh(nostrilGeo, skinMat);
    leftNostril.position.set(-0.072, -0.165, -0.01);
    noseGroup.add(leftNostril);

    const rightNostril = new THREE.Mesh(nostrilGeo, skinMat);
    rightNostril.position.set(0.072, -0.165, -0.01);
    noseGroup.add(rightNostril);

    // Sculpted Ears
    const earGeo = new THREE.SphereGeometry(0.16, 18, 16);
    earGeo.scale(0.38, 1.25, 0.72);
    const leftEar = new THREE.Mesh(earGeo, skinMat);
    leftEar.position.set(-0.77, 0.02, -0.08);
    leftEar.rotation.z = 0.12;
    headPivot.add(leftEar);

    const rightEar = new THREE.Mesh(earGeo, skinMat);
    rightEar.position.set(0.77, 0.02, -0.08);
    rightEar.rotation.z = -0.12;
    headPivot.add(rightEar);

    // Subtle futuristic neural ear-temple accent (refined silver-blue micro-arc)
    const templeArcGeo = new THREE.TorusGeometry(0.075, 0.008, 10, 24, Math.PI * 1.1);
    const rightTempleAccent = new THREE.Mesh(templeArcGeo, collarTrimMat);
    rightTempleAccent.position.set(0.79, 0.08, 0.02);
    rightTempleAccent.rotation.y = Math.PI / 2;
    headPivot.add(rightTempleAccent);

    // Eyes & Articulated Eyelids
    const createEyeAssembly = (side: -1 | 1) => {
      const socket = new THREE.Group();
      socket.position.set(side * 0.285, 0.12, 0.67);
      headPivot.add(socket);

      const eyeballGeo = new THREE.SphereGeometry(0.118, 28, 24);
      const eyeball = new THREE.Mesh(eyeballGeo, eyeMat);
      // Orient UV center of iris straight forward (+Z)
      eyeball.rotation.y = -Math.PI / 2;
      const eyeLookGroup = new THREE.Group();
      eyeLookGroup.add(eyeball);
      socket.add(eyeLookGroup);

      // Upper eyelid cap
      const upperLidGeo = new THREE.SphereGeometry(0.126, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56);
      const upperLid = new THREE.Mesh(upperLidGeo, eyelidMat);
      upperLid.rotation.x = -0.58; // open position
      socket.add(upperLid);

      // Lower eyelid cap
      const lowerLidGeo = new THREE.SphereGeometry(0.124, 24, 14, 0, Math.PI * 2, Math.PI * 0.64, Math.PI * 0.36);
      const lowerLid = new THREE.Mesh(lowerLidGeo, eyelidMat);
      lowerLid.rotation.x = 0.26;
      socket.add(lowerLid);

      return { socket, eyeLookGroup, upperLid, lowerLid };
    };

    const leftEye = createEyeAssembly(-1);
    const rightEye = createEyeAssembly(1);

    // Articulated Eyebrows
    const browGeo = new THREE.CapsuleGeometry(0.024, 0.23, 8, 14);
    browGeo.rotateZ(Math.PI / 2);

    const leftBrow = new THREE.Mesh(browGeo, hairMat);
    leftBrow.position.set(-0.295, 0.31, 0.77);
    leftBrow.rotation.z = 0.08;
    leftBrow.rotation.y = -0.18;
    headPivot.add(leftBrow);

    const rightBrow = new THREE.Mesh(browGeo, hairMat);
    rightBrow.position.set(0.295, 0.31, 0.77);
    rightBrow.rotation.z = -0.08;
    rightBrow.rotation.y = 0.18;
    headPivot.add(rightBrow);

    // Articulated Mouth & Lips (for real-time lip sync + subtle smile/focus expressions)
    const mouthGroup = new THREE.Group();
    mouthGroup.position.set(0, -0.43, 0.72);
    headPivot.add(mouthGroup);

    const mouthCavityGeo = new THREE.SphereGeometry(0.145, 20, 14);
    mouthCavityGeo.scale(1.18, 0.42, 0.45);
    const mouthCavity = new THREE.Mesh(mouthCavityGeo, mouthInteriorMat);
    mouthCavity.position.set(0, -0.01, -0.045);
    mouthGroup.add(mouthCavity);

    const upperLipGeo = new THREE.CapsuleGeometry(0.032, 0.23, 10, 18);
    upperLipGeo.rotateZ(Math.PI / 2);
    upperLipGeo.scale(1.0, 0.85, 0.85);
    const upperLip = new THREE.Mesh(upperLipGeo, lipMat);
    upperLip.position.set(0, 0.024, 0.02);
    mouthGroup.add(upperLip);

    const lowerLipPivot = new THREE.Group();
    lowerLipPivot.position.set(0, -0.005, -0.02);
    mouthGroup.add(lowerLipPivot);

    const lowerLipGeo = new THREE.CapsuleGeometry(0.035, 0.21, 10, 18);
    lowerLipGeo.rotateZ(Math.PI / 2);
    lowerLipGeo.scale(1.0, 0.92, 0.92);
    const lowerLip = new THREE.Mesh(lowerLipGeo, lipMat);
    lowerLip.position.set(0, -0.028, 0.038);
    lowerLipPivot.add(lowerLip);

    // Sculpted Modern Swept Hair Assembly
    const hairGroup = new THREE.Group();
    headPivot.add(hairGroup);

    const hairCapGeo = new THREE.SphereGeometry(0.955, 44, 32, 0, Math.PI * 2, 0, Math.PI * 0.56);
    hairCapGeo.scale(0.85, 1.11, 0.96);
    const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
    hairCap.position.set(0, 0.11, -0.05);
    hairCap.rotation.x = -0.16;
    hairGroup.add(hairCap);

    // Sculpted swept volume waves along hairline & crown
    const waveSpecs = [
      { pos: [-0.24, 0.82, 0.42], rot: [0.18, -0.22, 0.28], scale: [0.46, 0.22, 0.32] },
      { pos: [0.16, 0.87, 0.44], rot: [0.12, 0.18, -0.22], scale: [0.54, 0.24, 0.34] },
      { pos: [0.46, 0.66, 0.28], rot: [0.1, 0.55, -0.58], scale: [0.32, 0.24, 0.32] },
      { pos: [-0.52, 0.56, 0.18], rot: [0.12, -0.58, 0.54], scale: [0.28, 0.26, 0.34] },
      { pos: [-0.66, 0.24, -0.08], rot: [0, -0.25, 0.18], scale: [0.16, 0.38, 0.42] },
      { pos: [0.66, 0.24, -0.08], rot: [0, 0.25, -0.18], scale: [0.16, 0.38, 0.42] },
      { pos: [0.0, 0.32, -0.78], rot: [-0.2, 0, 0], scale: [0.68, 0.62, 0.28] },
    ];
    const waveBaseGeo = new THREE.SphereGeometry(1, 20, 16);
    for (const spec of waveSpecs) {
      const m = new THREE.Mesh(waveBaseGeo, hairMat);
      m.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      m.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2]);
      m.scale.set(spec.scale[0], spec.scale[1], spec.scale[2]);
      hairGroup.add(m);
    }

    // Minimal Architectural Spatial Horizon Rings (subtle, low-opacity midnight-blue presence)
    const backdropGroup = new THREE.Group();
    backdropGroup.position.set(0, 0.15, -1.65);
    scene.add(backdropGroup);

    const outerRingGeo = new THREE.TorusGeometry(2.38, 0.008, 12, 96);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.22,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    backdropGroup.add(outerRing);

    const innerRingGeo = new THREE.TorusGeometry(1.92, 0.006, 12, 84, Math.PI * 1.45);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: '#60a5fa',
      transparent: true,
      opacity: 0.18,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.z = 0.65;
    backdropGroup.add(innerRing);

    // Subtle Slow-Drifting Blue Ambient Particles via InstancedMesh
    const particleCount = isSoftwareGl ? 56 : 110;
    const pGeo = new THREE.SphereGeometry(0.016, 6, 6);
    const pMat = new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.34,
    });
    const particlesMesh = new THREE.InstancedMesh(pGeo, pMat, particleCount);
    const particleSeeds = Array.from({ length: particleCount }, (_, i) => ({
      angle: (i / particleCount) * Math.PI * 2 + (i % 5) * 0.4,
      radius: 1.7 + (i % 9) * 0.34,
      yBase: -1.8 + ((i * 37) % 100) * 0.038,
      speed: 0.04 + (i % 7) * 0.012,
      zOffset: -2.4 + (i % 6) * 0.45,
      scale: 0.45 + (i % 4) * 0.28,
    }));
    scene.add(particlesMesh);

    // Pointer tracking for natural eye & subtle head gaze
    const pointer = { x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      pointer.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointer.y = THREE.MathUtils.clamp(ny, -1, 1);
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
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Pre-allocated animation state & scratch objects (zero per-frame allocations)
    const dummyMatrix = new THREE.Object3D();
    const targetRimColor = new THREE.Color('#38bdf8');
    const targetTrimColor = new THREE.Color('#2563eb');

    let blinkTimer = 2.4;
    let blinkProgress = 0; // 0 = open, 1 = closed
    let isBlinking = false;
    let saccadeTimer = 1.6;
    let saccadeX = 0;
    let saccadeY = 0;
    let smoothedJaw = 0;
    let headRotX = 0;
    let headRotY = 0;
    let headRotZ = 0;
    let eyeRotX = 0;
    let eyeRotY = 0;
    let prevTime = performance.now();
    let elapsed = 0;
    let destroyed = false;
    let rafId = 0;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const afterDraw = (fn: () => void) => {
      if (isSoftwareGl) {
        timeoutId = setTimeout(fn, 32);
      } else {
        rafId = requestAnimationFrame(fn);
      }
    };

    const tick = () => {
      if (destroyed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      elapsed += dt;

      const { orbState: curState, aiMood: curMood, audioLevel: curAudio, frequencyData: curFreq, isListening: listening } =
        stateRef.current;

      const isSpeaking = curState === 'speaking' || curAudio > 0.04;
      const isThinking = curState === 'thinking' || curState === 'executing' || curState === 'working';
      const isActivelyListening = listening || curState === 'listening';

      // Subtle natural breathing (0.24 Hz)
      const breath = Math.sin(elapsed * 1.52);
      torsoGroup.position.y = breath * 0.022;
      torsoGroup.scale.set(1 + breath * 0.006, 1 + breath * 0.008, 1 + breath * 0.006);

      // Randomized natural blinking
      blinkTimer -= dt;
      if (blinkTimer <= 0 && !isBlinking) {
        isBlinking = true;
        blinkProgress = 0;
      }
      let lidClose = 0;
      if (isBlinking) {
        blinkProgress += dt * 7.8;
        if (blinkProgress < 1) {
          lidClose = Math.sin(blinkProgress * Math.PI);
        } else {
          isBlinking = false;
          blinkTimer = 2.6 + ((Math.sin(elapsed * 13.7) * 0.5 + 0.5) * 3.1);
        }
      }

      // Subtle natural micro-saccades
      saccadeTimer -= dt;
      if (saccadeTimer <= 0) {
        saccadeTimer = 1.4 + ((Math.cos(elapsed * 7.3) * 0.5 + 0.5) * 2.4);
        saccadeX = (Math.sin(elapsed * 19.1) * 0.06);
        saccadeY = (Math.cos(elapsed * 11.7) * 0.035);
      }

      // Target head & gaze posture by live AI state
      let targetHeadY = pointer.x * 0.22 + Math.sin(elapsed * 0.42) * 0.045;
      let targetHeadX = -pointer.y * 0.12 + Math.sin(elapsed * 0.31) * 0.022;
      let targetHeadZ = Math.sin(elapsed * 0.36) * 0.028;

      if (isActivelyListening) {
        targetHeadZ += 0.065;
        targetHeadX -= 0.035;
      } else if (isThinking) {
        targetHeadY += 0.14 + Math.sin(elapsed * 0.85) * 0.05;
        targetHeadX -= 0.085;
      } else if (isSpeaking) {
        targetHeadX += Math.sin(elapsed * 2.6) * 0.032;
        targetHeadY += Math.sin(elapsed * 1.4) * 0.055;
      }

      headRotX = THREE.MathUtils.damp(headRotX, targetHeadX, 4.5, dt);
      headRotY = THREE.MathUtils.damp(headRotY, targetHeadY, 4.5, dt);
      headRotZ = THREE.MathUtils.damp(headRotZ, targetHeadZ, 4.2, dt);
      headPivot.rotation.set(headRotX, headRotY, headRotZ);

      // Eye gaze tracking + micro-saccades
      const targetEyeY = THREE.MathUtils.clamp(pointer.x * 0.19 + saccadeX + (isThinking ? 0.1 : 0), -0.26, 0.26);
      const targetEyeX = THREE.MathUtils.clamp(-pointer.y * 0.13 + saccadeY + (isThinking ? -0.11 : 0), -0.18, 0.18);
      eyeRotX = THREE.MathUtils.damp(eyeRotX, targetEyeX, 9.5, dt);
      eyeRotY = THREE.MathUtils.damp(eyeRotY, targetEyeY, 9.5, dt);
      leftEye.eyeLookGroup.rotation.set(eyeRotX, eyeRotY, 0);
      rightEye.eyeLookGroup.rotation.set(eyeRotX, eyeRotY, 0);

      // Eyelid openness & mood expression
      const moodSquint =
        curMood === 'happy' || curMood === 'excited' || curMood === 'celebratory'
          ? 0.14
          : curMood === 'focused' || curMood === 'serious'
          ? 0.1
          : 0.0;
      const upperAngle = THREE.MathUtils.lerp(-0.58 + moodSquint, 0.24, lidClose);
      const lowerAngle = THREE.MathUtils.lerp(0.28 - moodSquint * 0.5, -0.02, lidClose);
      leftEye.upperLid.rotation.x = upperAngle;
      rightEye.upperLid.rotation.x = upperAngle;
      leftEye.lowerLid.rotation.x = lowerAngle;
      rightEye.lowerLid.rotation.x = lowerAngle;

      // Expressive Eyebrows
      let browLift = 0;
      let browTilt = 0.07;
      if (isActivelyListening || curMood === 'curious') {
        browLift = 0.032;
        browTilt = 0.12;
      } else if (isThinking || curMood === 'focused' || curMood === 'serious') {
        browLift = -0.018;
        browTilt = -0.05;
      } else if (curMood === 'concerned') {
        browLift = 0.015;
        browTilt = 0.18;
      } else if (curMood === 'happy' || curMood === 'excited') {
        browLift = 0.024;
        browTilt = 0.11;
      }
      leftBrow.position.y = THREE.MathUtils.damp(leftBrow.position.y, 0.31 + browLift, 6, dt);
      rightBrow.position.y = THREE.MathUtils.damp(rightBrow.position.y, 0.31 + browLift, 6, dt);
      leftBrow.rotation.z = THREE.MathUtils.damp(leftBrow.rotation.z, browTilt, 6, dt);
      rightBrow.rotation.z = THREE.MathUtils.damp(rightBrow.rotation.z, -browTilt, 6, dt);

      // Real-time Lip Sync & Smile modulation
      let speechEnergy = 0;
      if (isSpeaking) {
        if (curFreq && curFreq.length > 8) {
          let sum = 0;
          for (let i = 2; i < 14; i++) sum += curFreq[i] || 0;
          speechEnergy = Math.min(1, (sum / (12 * 255)) * 1.9);
        } else if (curAudio > 0.02) {
          speechEnergy = Math.min(1, curAudio * 1.65);
        } else {
          // Organic multi-syllable speech cadence when TTS active without raw FFT
          speechEnergy = Math.max(
            0,
            0.32 + Math.sin(elapsed * 13.5) * 0.24 + Math.sin(elapsed * 7.2) * 0.18 + Math.cos(elapsed * 19.3) * 0.12
          );
        }
      }
      smoothedJaw = THREE.MathUtils.damp(smoothedJaw, speechEnergy, 14, dt);
      lowerLipPivot.position.y = -0.005 - smoothedJaw * 0.072;
      lowerLipPivot.rotation.x = smoothedJaw * 0.28;
      mouthCavity.scale.y = 0.22 + smoothedJaw * 0.72;
      upperLip.position.y = 0.024 + smoothedJaw * 0.012;

      const smileFactor =
        curMood === 'happy' || curMood === 'excited' || curMood === 'celebratory'
          ? 1.07
          : curMood === 'serious' || curMood === 'concerned'
          ? 0.94
          : 1.0;
      mouthGroup.scale.x = THREE.MathUtils.damp(mouthGroup.scale.x, smileFactor, 5, dt);

      // Calm Midnight-Blue Lighting & Subtle Accent Modulation by State
      if (isActivelyListening) {
        targetRimColor.set('#38bdf8');
        targetTrimColor.set('#38bdf8');
      } else if (isThinking) {
        targetRimColor.set('#60a5fa');
        targetTrimColor.set('#3b82f6');
      } else if (isSpeaking) {
        targetRimColor.set('#7dd3fc');
        targetTrimColor.set('#38bdf8');
      } else {
        targetRimColor.set('#2563eb');
        targetTrimColor.set('#1d4ed8');
      }

      rimLight.color.lerp(targetRimColor, dt * 3.5);
      collarTrimMat.emissive.lerp(targetTrimColor, dt * 3.5);
      collarTrimMat.emissiveIntensity =
        0.55 + (isSpeaking ? smoothedJaw * 0.65 : isActivelyListening ? 0.45 : isThinking ? 0.35 + Math.sin(elapsed * 3.2) * 0.18 : 0.12);
      faceGlowLight.intensity = 0.28 + (isSpeaking ? smoothedJaw * 0.42 : isActivelyListening ? 0.24 : 0.08);

      // Architectural backdrop gentle rotation
      const ringSpeed = isThinking ? 0.42 : isActivelyListening ? 0.24 : 0.08;
      outerRing.rotation.z += dt * ringSpeed * 0.35;
      innerRing.rotation.z -= dt * ringSpeed * 0.65;
      outerRingMat.opacity = isActivelyListening || isSpeaking ? 0.28 : 0.16;

      // Ambient drifting particles
      for (let i = 0; i < particleCount; i++) {
        const s = particleSeeds[i];
        const a = s.angle + elapsed * s.speed;
        const y = s.yBase + Math.sin(elapsed * 0.45 + i) * 0.18;
        dummyMatrix.position.set(Math.cos(a) * s.radius, y, s.zOffset + Math.sin(a * 0.6) * 0.4);
        dummyMatrix.scale.setScalar(s.scale);
        dummyMatrix.updateMatrix();
        particlesMesh.setMatrixAt(i, dummyMatrix.matrix);
      }
      particlesMesh.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);
      afterDraw(tick);
    };

    afterDraw(tick);

    return () => {
      destroyed = true;
      cancelAnimationFrame(rafId);
      if (timeoutId) clearTimeout(timeoutId);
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
      skinTexture.dispose();
      irisTexture.dispose();
      suitTexture.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, []);

  if (contextLost) {
    return (
      <div className={`flex items-center justify-center text-sm text-sky-200/80 ${className}`}>
        3D Avatar viewport paused (WebGL context lost). Reload to restore.
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full select-none ${className}`}
      aria-label="SHEIKH AI 3D Digital Human Avatar"
    />
  );
};

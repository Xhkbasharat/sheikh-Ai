import * as THREE from 'three';
import type { AvatarConfig } from '../../types/database';

export type EnvLitMaterial = THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial | THREE.MeshPhongMaterial;

export interface HolographicEnvironmentRig {
  envGroup: THREE.Group;
  outerSphereMat: EnvLitMaterial;
  outerRimMat: THREE.MeshBasicMaterial;
  outerSphereMesh: THREE.Mesh;
  orbitalRing1: THREE.Group;
  orbitalRing2: THREE.Group;
  orbitalRing3: THREE.Group;
  orbitalMatPrimary: EnvLitMaterial;
  orbitalMatSecondary: EnvLitMaterial;
  holoPanelGroup: THREE.Group;
  holoPanelMat: THREE.MeshBasicMaterial;
  energyWaveMesh: THREE.Mesh;
  energyWaveMat: THREE.MeshBasicMaterial;
  particleSystem: THREE.Points;
  particleMat: THREE.PointsMaterial;
  particleBasePositions: Float32Array;
  particleSeeds: Float32Array;
  platformGroup: THREE.Group;
  platformGlowMat: THREE.MeshBasicMaterial;
  platformRingMat: EnvLitMaterial;
  dispose: () => void;
}

function createSoftGlowSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.28, 'rgba(120, 235, 255, 0.85)');
    grad.addColorStop(0.65, 'rgba(0, 180, 255, 0.25)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createHolographicGridTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    const cx = 128;
    const cy = 128;

    const radial = ctx.createRadialGradient(cx, cy, 8, cx, cy, 124);
    radial.addColorStop(0, 'rgba(56, 189, 248, 0.72)');
    radial.addColorStop(0.45, 'rgba(0, 229, 255, 0.32)');
    radial.addColorStop(0.82, 'rgba(14, 165, 233, 0.14)');
    radial.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(165, 243, 252, 0.65)';
    ctx.lineWidth = 1.5;
    [32, 62, 92, 114].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26);
      ctx.lineTo(cx + Math.cos(a) * 116, cy + Math.sin(a) * 116);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createHoloPanelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 96);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, 120, 88);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(12, 16, 68, 8);
    ctx.fillRect(12, 32, 96, 5);
    ctx.fillRect(12, 44, 82, 5);
    ctx.fillRect(12, 56, 54, 5);
    ctx.fillRect(12, 70, 92, 12);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildHolographicEnvironment(
  isSoftwareGl: boolean,
  config?: Partial<AvatarConfig>
): HolographicEnvironmentRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const envGroup = new THREE.Group();
  envGroup.name = 'SheikhHolographicEnvironment';

  const baseCyan = new THREE.Color(config?.eyeColor || '#00e5ff');
  const deepBlue = new THREE.Color('#3b82f6');
  const quality = config?.qualityPreset || 'auto';
  const lowPower = isSoftwareGl || quality === 'battery_saver';
  const ringCount = config?.ringCount ?? 3;

  // ---------------------------------------------------------------------------
  // 1. Large Transparent Holographic Outer Sphere
  // ---------------------------------------------------------------------------
  const sphereGeo = trackGeo(new THREE.SphereGeometry(1.16, lowPower ? 28 : 40, lowPower ? 20 : 32));
  const outerSphereMat: EnvLitMaterial = lowPower
    ? trackMat(
        new THREE.MeshPhongMaterial({
          color: baseCyan,
          emissive: baseCyan,
          emissiveIntensity: 0.24,
          transparent: true,
          opacity: 0.16,
          shininess: 90,
          depthWrite: false,
        })
      )
    : trackMat(
        new THREE.MeshPhysicalMaterial({
          color: baseCyan,
          emissive: baseCyan,
          emissiveIntensity: 0.14,
          transmission: 0.86,
          ior: 1.45,
          thickness: 0.45,
          roughness: 0.12,
          metalness: 0.05,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          envMapIntensity: 1.4,
        })
      );

  const outerSphereMesh = new THREE.Mesh(sphereGeo, outerSphereMat);
  outerSphereMesh.position.set(0, -0.03, 0);
  outerSphereMesh.renderOrder = 3;
  envGroup.add(outerSphereMesh);

  const outerRimGeo = trackGeo(new THREE.RingGeometry(1.165, 1.19, 64));
  const outerRimMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: baseCyan,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const outerRimMesh = new THREE.Mesh(outerRimGeo, outerRimMat);
  outerRimMesh.position.set(0, -0.03, 0);
  envGroup.add(outerRimMesh);

  // ---------------------------------------------------------------------------
  // 2. Rotating Orbital Rings (1-3 Nested HUD Gyroscopes)
  // ---------------------------------------------------------------------------
  const orbitalMatPrimary: EnvLitMaterial = trackMat(
    lowPower
      ? new THREE.MeshPhongMaterial({
          color: baseCyan,
          emissive: baseCyan,
          emissiveIntensity: 1.35,
          shininess: 90,
        })
      : new THREE.MeshStandardMaterial({
          color: baseCyan,
          emissive: baseCyan,
          emissiveIntensity: 1.35,
          roughness: 0.28,
          metalness: 0.7,
        })
  );
  const orbitalMatSecondary: EnvLitMaterial = trackMat(
    lowPower
      ? new THREE.MeshPhongMaterial({
          color: new THREE.Color('#60a5fa'),
          emissive: deepBlue,
          emissiveIntensity: 1.05,
          shininess: 85,
        })
      : new THREE.MeshStandardMaterial({
          color: new THREE.Color('#60a5fa'),
          emissive: deepBlue,
          emissiveIntensity: 1.05,
          roughness: 0.32,
          metalness: 0.75,
        })
  );
  const nodePlatinumMat: EnvLitMaterial = trackMat(
    lowPower
      ? new THREE.MeshPhongMaterial({
          color: new THREE.Color('#dbeafe'),
          shininess: 100,
        })
      : new THREE.MeshStandardMaterial({
          color: new THREE.Color('#dbeafe'),
          metalness: 0.85,
          roughness: 0.25,
        })
  );

  const orbitalRing1 = new THREE.Group();
  orbitalRing1.position.set(0, -0.03, 0);
  orbitalRing1.rotation.set(0.35, 0.2, 0.15);
  for (let a = 0; a < 3; a++) {
    const arcGeo = trackGeo(new THREE.TorusGeometry(1.36, 0.015, 10, 40, Math.PI * 0.54));
    const arc = new THREE.Mesh(arcGeo, orbitalMatPrimary);
    arc.rotation.z = (a * Math.PI * 2) / 3;
    orbitalRing1.add(arc);

    const nodeGeo = trackGeo(new THREE.SphereGeometry(0.032, 12, 12));
    const node = new THREE.Mesh(nodeGeo, nodePlatinumMat);
    const angle = (a * Math.PI * 2) / 3;
    node.position.set(Math.cos(angle) * 1.36, Math.sin(angle) * 1.36, 0);
    orbitalRing1.add(node);
  }
  orbitalRing1.visible = ringCount >= 1;
  envGroup.add(orbitalRing1);

  const orbitalRing2 = new THREE.Group();
  orbitalRing2.position.set(0, -0.03, 0);
  orbitalRing2.rotation.set(-0.62, 0.48, 0.2);
  const ring2Geo = trackGeo(new THREE.TorusGeometry(1.27, 0.01, 10, 64));
  orbitalRing2.add(new THREE.Mesh(ring2Geo, orbitalMatSecondary));
  orbitalRing2.visible = ringCount >= 2;
  envGroup.add(orbitalRing2);

  const orbitalRing3 = new THREE.Group();
  orbitalRing3.position.set(0, -0.03, 0);
  orbitalRing3.rotation.set(1.12, -0.45, 0);
  for (let a = 0; a < 4; a++) {
    const arcGeo = trackGeo(new THREE.TorusGeometry(1.45, 0.008, 8, 32, Math.PI * 0.36));
    const arc = new THREE.Mesh(arcGeo, orbitalMatPrimary);
    arc.rotation.z = (a * Math.PI) / 2;
    orbitalRing3.add(arc);
  }
  orbitalRing3.visible = ringCount >= 3;
  envGroup.add(orbitalRing3);

  // ---------------------------------------------------------------------------
  // 2b. Floating 3D Holographic Projection HUD Panels & Energy Wave Ring
  // ---------------------------------------------------------------------------
  const holoPanelGroup = new THREE.Group();
  holoPanelGroup.position.set(0, -0.02, 0);
  const holoPanelTex = trackTex(createHoloPanelTexture());
  const holoPanelMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: holoPanelTex,
      color: baseCyan,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const panelGeo = trackGeo(new THREE.PlaneGeometry(0.46, 0.34));
  const leftPanel = new THREE.Mesh(panelGeo, holoPanelMat);
  leftPanel.position.set(-1.32, 0.38, 0.24);
  leftPanel.rotation.y = 0.42;
  holoPanelGroup.add(leftPanel);

  const rightPanel = new THREE.Mesh(panelGeo, holoPanelMat);
  rightPanel.position.set(1.32, 0.28, 0.24);
  rightPanel.rotation.y = -0.42;
  holoPanelGroup.add(rightPanel);

  holoPanelGroup.visible = config?.showHoloPanels !== false;
  envGroup.add(holoPanelGroup);

  const energyWaveGeo = trackGeo(new THREE.TorusGeometry(1.02, 0.014, 10, 48));
  energyWaveGeo.rotateX(Math.PI / 2);
  const energyWaveMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: baseCyan,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const energyWaveMesh = new THREE.Mesh(energyWaveGeo, energyWaveMat);
  energyWaveMesh.position.set(0, -0.1, 0);
  energyWaveMesh.visible = config?.showEnergyWaves !== false;
  envGroup.add(energyWaveMesh);

  // ---------------------------------------------------------------------------
  // 3. Floating Particle Field
  // ---------------------------------------------------------------------------
  const particleCount = lowPower ? 28 : 64;
  const positions = new Float32Array(particleCount * 3);
  const basePositions = new Float32Array(particleCount * 3);
  const seeds = new Float32Array(particleCount * 3);

  for (let i = 0; i < particleCount; i++) {
    const theta = (i / particleCount) * Math.PI * 2 + (i % 5) * 0.4;
    const phi = Math.acos(1 - ((i + 0.5) / particleCount) * 1.85);
    const radius = 0.88 + (i % 7) * 0.095;
    const x = Math.sin(phi) * Math.cos(theta) * radius;
    const y = Math.cos(phi) * radius * 0.85 - 0.05;
    const z = Math.sin(phi) * Math.sin(theta) * radius;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;
    seeds[i * 3] = 0.6 + (i % 5) * 0.25;
    seeds[i * 3 + 1] = i * 0.73;
    seeds[i * 3 + 2] = (i % 2 === 0 ? 1 : -1) * (0.2 + (i % 4) * 0.08);
  }

  const particleGeo = trackGeo(new THREE.BufferGeometry());
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const glowSpriteTex = trackTex(createSoftGlowSpriteTexture());
  const particleMat = trackMat(
    new THREE.PointsMaterial({
      color: baseCyan,
      map: glowSpriteTex,
      size: lowPower ? 0.12 : 0.1,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  const particleSystem = new THREE.Points(particleGeo, particleMat);
  particleSystem.renderOrder = 4;
  particleSystem.visible = config?.showParticles !== false;
  envGroup.add(particleSystem);

  // ---------------------------------------------------------------------------
  // 4. Glowing Circular Holographic Platform Underneath
  // ---------------------------------------------------------------------------
  const platformGroup = new THREE.Group();
  platformGroup.position.set(0, -1.32, 0);
  envGroup.add(platformGroup);

  const daisBaseMat: EnvLitMaterial = trackMat(
    lowPower
      ? new THREE.MeshPhongMaterial({ color: new THREE.Color('#0c1220'), shininess: 80 })
      : new THREE.MeshStandardMaterial({
          color: new THREE.Color('#0c1220'),
          metalness: 0.78,
          roughness: 0.34,
          envMapIntensity: 1.1,
        })
  );
  const daisTrimMat: EnvLitMaterial = trackMat(
    lowPower
      ? new THREE.MeshPhongMaterial({ color: new THREE.Color('#94a3b8'), shininess: 95 })
      : new THREE.MeshStandardMaterial({
          color: new THREE.Color('#94a3b8'),
          metalness: 0.85,
          roughness: 0.28,
          envMapIntensity: 1.25,
        })
  );

  const tier1Geo = trackGeo(new THREE.CylinderGeometry(1.12, 1.28, 0.1, 48));
  const tier1Mesh = new THREE.Mesh(tier1Geo, daisBaseMat);
  tier1Mesh.position.y = -0.05;
  platformGroup.add(tier1Mesh);

  const tier2Geo = trackGeo(new THREE.CylinderGeometry(0.86, 0.96, 0.07, 48));
  const tier2Mesh = new THREE.Mesh(tier2Geo, daisTrimMat);
  tier2Mesh.position.y = 0.025;
  platformGroup.add(tier2Mesh);

  const platformRingGeo = trackGeo(new THREE.TorusGeometry(0.95, 0.018, 12, 56));
  platformRingGeo.rotateX(Math.PI / 2);
  const platformRingMat: EnvLitMaterial = trackMat(
    lowPower
      ? new THREE.MeshPhongMaterial({
          color: baseCyan,
          emissive: baseCyan,
          emissiveIntensity: 1.75,
          shininess: 95,
        })
      : new THREE.MeshStandardMaterial({
          color: baseCyan,
          emissive: baseCyan,
          emissiveIntensity: 1.75,
          roughness: 0.25,
          metalness: 0.2,
        })
  );
  const platformRingMesh = new THREE.Mesh(platformRingGeo, platformRingMat);
  platformRingMesh.position.y = 0.055;
  platformGroup.add(platformRingMesh);

  const gridTex = trackTex(createHolographicGridTexture());
  const holoDiscGeo = trackGeo(new THREE.CircleGeometry(1.32, 48));
  holoDiscGeo.rotateX(-Math.PI / 2);
  const platformGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: gridTex,
      color: baseCyan,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const holoDisc = new THREE.Mesh(holoDiscGeo, platformGlowMat);
  holoDisc.position.y = 0.068;
  platformGroup.add(holoDisc);

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return {
    envGroup,
    outerSphereMat,
    outerRimMat,
    outerSphereMesh,
    orbitalRing1,
    orbitalRing2,
    orbitalRing3,
    orbitalMatPrimary,
    orbitalMatSecondary,
    holoPanelGroup,
    holoPanelMat,
    energyWaveMesh,
    energyWaveMat,
    particleSystem,
    particleMat,
    particleBasePositions: basePositions,
    particleSeeds: seeds,
    platformGroup,
    platformGlowMat,
    platformRingMat,
    dispose,
  };
}

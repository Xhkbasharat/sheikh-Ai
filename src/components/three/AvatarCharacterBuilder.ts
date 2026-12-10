import * as THREE from 'three';
import type { AvatarConfig } from '../../types/database';

export type LitMaterial = THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | THREE.MeshPhongMaterial;

export interface CartoonRobotRig {
  root: THREE.Group;
  headGroup: THREE.Group;
  chestCoreMat: LitMaterial;
  helmetMat: LitMaterial;
  platinumMat: LitMaterial;
  visorMat: LitMaterial;
  eyeLeftGroup: THREE.Group;
  eyeRightGroup: THREE.Group;
  eyeLeftMat: LitMaterial;
  eyeRightMat: LitMaterial;
  eyeLeftGlowMat: THREE.MeshBasicMaterial;
  eyeRightGlowMat: THREE.MeshBasicMaterial;
  browLeft: THREE.Mesh;
  browRight: THREE.Mesh;
  browLeftMat: LitMaterial;
  browRightMat: LitMaterial;
  mouthBars: THREE.Mesh[];
  mouthBarMats: LitMaterial[];
  smileArcMesh: THREE.Mesh;
  smileArcMat: LitMaterial;
  earRingLeftMat: LitMaterial;
  earRingRightMat: LitMaterial;
  antennaLeftGroup: THREE.Group;
  antennaRightGroup: THREE.Group;
  crownJewelMat: LitMaterial;
  accessoryGroup: THREE.Group;
  bustGroup: THREE.Group;
  leftArmGroup: THREE.Group;
  leftForearmGroup: THREE.Group;
  rightArmGroup: THREE.Group;
  rightForearmGroup: THREE.Group;
  cheekLeftMat: THREE.MeshBasicMaterial;
  cheekRightMat: THREE.MeshBasicMaterial;
  eyeLeftIrisGroup: THREE.Group;
  eyeRightIrisGroup: THREE.Group;
  dispose: () => void;
}

const CHASSIS_PALETTE: Record<string, { primary: string; trim: string; accentMetal: string }> = {
  black_titanium: { primary: '#131926', trim: '#0c111b', accentMetal: '#dce6f2' },
  platinum_silver: { primary: '#94a3b8', trim: '#334155', accentMetal: '#f8fafc' },
  obsidian_gold: { primary: '#171412', trim: '#292012', accentMetal: '#facc15' },
  spaceship_white: { primary: '#e2e8f0', trim: '#475569', accentMetal: '#38bdf8' },
  crimson_carbon: { primary: '#260b14', trim: '#14060a', accentMetal: '#fb7185' },
};

export function buildCartoonRobotRig(config?: Partial<AvatarConfig>, isSoftwareGl = false): CartoonRobotRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const characterStyle = config?.characterStyle || 'cartoon_chibi';
  const faceStyle = config?.faceStyle || 'classic_cute';
  const accessory = config?.accessory || 'none';
  const palette = CHASSIS_PALETTE[config?.chassisFinish || 'black_titanium'] || CHASSIS_PALETTE.black_titanium;
  const isHolo = characterStyle === 'holographic_hologram';
  const isSleek = characterStyle === 'sleek_android';
  const lowPower = isSoftwareGl || config?.qualityPreset === 'battery_saver';

  const root = new THREE.Group();
  root.name = 'SheikhCartoonRobotRig';

  const baseCyan = new THREE.Color(config?.eyeColor || '#00e5ff');

  const createLitMat = (params: {
    color: THREE.Color;
    emissive?: THREE.Color;
    emissiveIntensity?: number;
    metalness?: number;
    roughness?: number;
    transparent?: boolean;
    opacity?: number;
    envMapIntensity?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
  }): LitMaterial => {
    if (lowPower) {
      return trackMat(
        new THREE.MeshPhongMaterial({
          color: params.color,
          emissive: params.emissive || new THREE.Color('#000000'),
          emissiveIntensity: params.emissiveIntensity ?? 0,
          shininess: Math.max(18, Math.round((1 - (params.roughness ?? 0.28)) * 120)),
          specular: new THREE.Color('#94a3b8'),
          transparent: params.transparent ?? false,
          opacity: params.opacity ?? 1.0,
        })
      );
    }
    if (params.clearcoat !== undefined) {
      return trackMat(
        new THREE.MeshPhysicalMaterial({
          color: params.color,
          emissive: params.emissive || new THREE.Color('#000000'),
          emissiveIntensity: params.emissiveIntensity ?? 0,
          metalness: params.metalness ?? 0.7,
          roughness: params.roughness ?? 0.28,
          clearcoat: params.clearcoat,
          clearcoatRoughness: params.clearcoatRoughness ?? 0.14,
          transparent: params.transparent ?? false,
          opacity: params.opacity ?? 1.0,
          envMapIntensity: params.envMapIntensity ?? 1.2,
        })
      );
    }
    return trackMat(
      new THREE.MeshStandardMaterial({
        color: params.color,
        emissive: params.emissive || new THREE.Color('#000000'),
        emissiveIntensity: params.emissiveIntensity ?? 0,
        metalness: params.metalness ?? 0.5,
        roughness: params.roughness ?? 0.3,
        transparent: params.transparent ?? false,
        opacity: params.opacity ?? 1.0,
        envMapIntensity: params.envMapIntensity ?? 1.0,
      })
    );
  };

  const helmetMat = createLitMat({
    color: new THREE.Color(config?.customChassisHex || (isHolo ? '#0c273b' : palette.primary)),
    metalness: isHolo ? 0.35 : 0.74,
    roughness: isHolo ? 0.22 : 0.28,
    clearcoat: isHolo ? 0.45 : 0.92,
    clearcoatRoughness: 0.14,
    transparent: isHolo,
    opacity: isHolo ? 0.62 : 1.0,
    emissive: isHolo ? baseCyan : new THREE.Color('#000000'),
    emissiveIntensity: isHolo ? 0.28 : 0,
    envMapIntensity: 1.25,
  });

  const darkTrimMat = createLitMat({
    color: new THREE.Color(palette.trim),
    metalness: 0.65,
    roughness: 0.36,
    transparent: isHolo,
    opacity: isHolo ? 0.75 : 1.0,
    envMapIntensity: 1.0,
  });

  const platinumMat = createLitMat({
    color: new THREE.Color(palette.accentMetal),
    metalness: 0.86,
    roughness: 0.24,
    envMapIntensity: 1.35,
  });

  const visorMat = createLitMat({
    color: new THREE.Color('#040812'),
    metalness: 0.25,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.15,
  });

  // Metallic gold accent material for subtle SHEIKH royal highlights
  const goldAccentMat = createLitMat({
    color: new THREE.Color('#eab308'),
    emissive: new THREE.Color('#a16207'),
    emissiveIntensity: 0.25,
    metalness: 0.92,
    roughness: 0.2,
    envMapIntensity: 1.5,
  });

  // ---------------------------------------------------------------------------
  // 1. Sleek Upper Body / Torso, Shoulders, Reactor Core & Articulated Arms
  // ---------------------------------------------------------------------------
  const bustGroup = new THREE.Group();
  bustGroup.position.set(0, -0.56, 0);
  root.add(bustGroup);

  const torsoGeo = trackGeo(new THREE.CylinderGeometry(isSleek ? 0.3 : 0.33, isSleek ? 0.44 : 0.41, 0.42, 36, 1));
  const torsoMesh = new THREE.Mesh(torsoGeo, helmetMat);
  torsoMesh.position.y = -0.06;
  bustGroup.add(torsoMesh);

  // Lower sculpted pelvic cap for complete futuristic torso silhouette
  const lowerTorsoGeo = trackGeo(new THREE.SphereGeometry(isSleek ? 0.41 : 0.39, 28, 16, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5));
  lowerTorsoGeo.scale(1.0, 0.52, 0.92);
  const lowerTorso = new THREE.Mesh(lowerTorsoGeo, darkTrimMat);
  lowerTorso.position.y = -0.25;
  bustGroup.add(lowerTorso);

  // Platinum shoulder yoke + subtle metallic gold collar trim
  const shoulderGeo = trackGeo(new THREE.TorusGeometry(isSleek ? 0.37 : 0.34, 0.072, 20, 48));
  shoulderGeo.rotateX(Math.PI / 2);
  shoulderGeo.scale(1.12, 0.84, 0.72);
  const shoulderMesh = new THREE.Mesh(shoulderGeo, platinumMat);
  shoulderMesh.position.y = 0.09;
  bustGroup.add(shoulderMesh);

  const neckGeo = trackGeo(new THREE.CylinderGeometry(0.135, 0.165, 0.18, 28));
  const neckMesh = new THREE.Mesh(neckGeo, darkTrimMat);
  neckMesh.position.y = 0.19;
  bustGroup.add(neckMesh);

  const collarRingGeo = trackGeo(new THREE.TorusGeometry(0.178, 0.02, 14, 36));
  collarRingGeo.rotateX(Math.PI / 2);
  const collarRingMesh = new THREE.Mesh(collarRingGeo, goldAccentMat);
  collarRingMesh.position.y = 0.145;
  bustGroup.add(collarRingMesh);

  // Chest core medallion with metallic gold bezel
  const coreHousingGeo = trackGeo(new THREE.CylinderGeometry(0.092, 0.102, 0.042, 24));
  coreHousingGeo.rotateX(Math.PI / 2);
  const coreHousing = new THREE.Mesh(coreHousingGeo, goldAccentMat);
  coreHousing.position.set(0, -0.02, 0.345);
  bustGroup.add(coreHousing);

  const chestCoreMat = createLitMat({
    color: baseCyan,
    emissive: baseCyan,
    emissiveIntensity: 1.55,
    roughness: 0.25,
    metalness: 0.2,
  });
  const chestCoreGeo = trackGeo(new THREE.CircleGeometry(0.064, 24));
  const chestCore = new THREE.Mesh(chestCoreGeo, chestCoreMat);
  chestCore.position.set(0, -0.02, 0.37);
  bustGroup.add(chestCore);

  // Articulated Left & Right Futuristic Robotic Arms + Forearms + Expressive Hands
  const buildArm = (side: -1 | 1) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * (isSleek ? 0.45 : 0.44), 0.04, 0.02);

    // Shoulder ball joint
    const shoulderBallGeo = trackGeo(new THREE.SphereGeometry(0.082, 18, 16));
    const shoulderBall = new THREE.Mesh(shoulderBallGeo, platinumMat);
    armGroup.add(shoulderBall);

    // Upper arm capsule
    const upperArmGeo = trackGeo(new THREE.CapsuleGeometry(0.058, 0.16, 10, 16));
    const upperArm = new THREE.Mesh(upperArmGeo, helmetMat);
    upperArm.position.set(side * 0.04, -0.13, 0);
    upperArm.rotation.z = side * 0.2;
    armGroup.add(upperArm);

    // Glowing elbow energy ring
    const elbowRingGeo = trackGeo(new THREE.TorusGeometry(0.056, 0.011, 10, 24));
    elbowRingGeo.rotateX(Math.PI / 2);
    const elbowRing = new THREE.Mesh(elbowRingGeo, chestCoreMat);
    elbowRing.position.set(side * 0.072, -0.23, 0.01);
    armGroup.add(elbowRing);

    // Articulated forearm + hand pivot
    const forearmGroup = new THREE.Group();
    forearmGroup.position.set(side * 0.072, -0.24, 0.01);
    armGroup.add(forearmGroup);

    const forearmGeo = trackGeo(new THREE.CapsuleGeometry(0.052, 0.15, 10, 16));
    const forearm = new THREE.Mesh(forearmGeo, platinumMat);
    forearm.position.set(0, -0.1, 0.02);
    forearmGroup.add(forearm);

    // Rounded cute futuristic palm/hand with glowing cuff
    const handGeo = trackGeo(new THREE.SphereGeometry(0.072, 18, 16));
    handGeo.scale(0.92, 1.08, 0.72);
    const hand = new THREE.Mesh(handGeo, helmetMat);
    hand.position.set(0, -0.21, 0.04);
    forearmGroup.add(hand);

    const thumbGeo = trackGeo(new THREE.CapsuleGeometry(0.018, 0.036, 6, 10));
    const thumb = new THREE.Mesh(thumbGeo, platinumMat);
    thumb.position.set(-side * 0.055, -0.195, 0.055);
    thumb.rotation.z = side * 0.65;
    forearmGroup.add(thumb);

    const palmEmitterGeo = trackGeo(new THREE.CircleGeometry(0.026, 16));
    const palmEmitter = new THREE.Mesh(palmEmitterGeo, chestCoreMat);
    palmEmitter.position.set(0, -0.21, 0.094);
    forearmGroup.add(palmEmitter);

    bustGroup.add(armGroup);
    return { armGroup, forearmGroup };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // ---------------------------------------------------------------------------
  // 2. Sculpted Head Group (adapts smoothly between Cartoon Chibi vs Sleek Android)
  // ---------------------------------------------------------------------------
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.12, 0);
  root.add(headGroup);

  const headProfile: THREE.Vector2[] = [];
  const profileSteps = 22;
  for (let i = 0; i <= profileSteps; i++) {
    const t = (i / profileSteps) * Math.PI;
    const sinT = Math.sin(t);
    const cosT = Math.cos(t);
    const cheekBoost = isSleek
      ? 1 - 0.06 * Math.exp(-Math.pow((t - Math.PI * 0.28) * 2.5, 2))
      : 1 + 0.08 * Math.exp(-Math.pow((t - Math.PI * 0.56) * 2.2, 2));
    const r = Math.max(0.0001, sinT * (isSleek ? 0.49 : 0.53) * cheekBoost);
    const y = -cosT * (isSleek ? 0.51 : 0.46);
    headProfile.push(new THREE.Vector2(r, y));
  }
  const headShellGeo = trackGeo(new THREE.LatheGeometry(headProfile, 44));
  headShellGeo.scale(isSleek ? 0.96 : 1.06, 1.0, 0.94);
  const headShell = new THREE.Mesh(headShellGeo, helmetMat);
  headGroup.add(headShell);

  // Platinum facial frame ring wrapping the dark visor
  const frameGeo = trackGeo(new THREE.TorusGeometry(0.39, 0.036, 20, 48));
  frameGeo.scale(isSleek ? 1.0 : 1.1, isSleek ? 0.9 : 0.84, 0.72);
  const frameMesh = new THREE.Mesh(frameGeo, platinumMat);
  frameMesh.position.set(0, -0.015, 0.33);
  headGroup.add(frameMesh);

  // Forehead SHEIKH crown crest & glowing gem
  const crestGeo = trackGeo(new THREE.CapsuleGeometry(0.042, 0.14, 8, 16));
  crestGeo.rotateZ(Math.PI / 2);
  const crestMesh = new THREE.Mesh(crestGeo, platinumMat);
  crestMesh.position.set(0, isSleek ? 0.47 : 0.43, 0.12);
  headGroup.add(crestMesh);

  const crownJewelMat = createLitMat({
    color: baseCyan,
    emissive: baseCyan,
    emissiveIntensity: 1.5,
    roughness: 0.25,
    metalness: 0.2,
  });
  const crownJewelGeo = trackGeo(new THREE.SphereGeometry(0.032, 16, 16));
  crownJewelGeo.scale(1.4, 0.75, 0.75);
  const crownJewel = new THREE.Mesh(crownJewelGeo, crownJewelMat);
  crownJewel.position.set(0, isSleek ? 0.472 : 0.432, 0.165);
  headGroup.add(crownJewel);

  // Recessed dark curved glossy visor screen
  const visorGeo = trackGeo(new THREE.SphereGeometry(0.415, 40, 28, 0, Math.PI * 2, 0, Math.PI));
  visorGeo.scale(isSleek ? 0.96 : 1.03, isSleek ? 0.84 : 0.78, 0.62);
  const visorMesh = new THREE.Mesh(visorGeo, visorMat);
  visorMesh.position.set(0, -0.015, 0.22);
  headGroup.add(visorMesh);

  // ---------------------------------------------------------------------------
  // 3. Expressive Glowing Eyes (adapts to faceStyle) + Catchlights + Brows
  // ---------------------------------------------------------------------------
  const createEye = (side: -1 | 1) => {
    const group = new THREE.Group();
    group.position.set(side * (faceStyle === 'sleek_visor' ? 0.15 : 0.165), 0.045, 0.468);
    group.rotation.y = side * 0.16;

    const eyeMat = createLitMat({
      color: baseCyan,
      emissive: baseCyan,
      emissiveIntensity: 1.85,
      roughness: 0.25,
      metalness: 0.1,
    });

    const irisGroup = new THREE.Group();
    group.add(irisGroup);

    const irisGeo =
      faceStyle === 'sleek_visor'
        ? trackGeo(new THREE.BoxGeometry(0.145, 0.045, 0.032))
        : faceStyle === 'holographic_knight'
        ? trackGeo(new THREE.OctahedronGeometry(0.056, 1))
        : trackGeo(new THREE.CapsuleGeometry(0.058, 0.04, 12, 20));
    if (faceStyle !== 'sleek_visor') {
      irisGeo.scale(1.02, 1.0, 0.35);
    }
    const iris = new THREE.Mesh(irisGeo, eyeMat);
    irisGroup.add(iris);

    const catchMat = trackMat(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff') }));
    const catchGeo = trackGeo(new THREE.SphereGeometry(0.02, 12, 12));
    catchGeo.scale(1.0, 1.0, 0.35);
    const catchLight = new THREE.Mesh(catchGeo, catchMat);
    catchLight.position.set(0.021, 0.03, 0.022);
    catchLight.visible = faceStyle === 'classic_cute';
    irisGroup.add(catchLight);

    const microCatchGeo = trackGeo(new THREE.SphereGeometry(0.009, 10, 10));
    microCatchGeo.scale(1.0, 1.0, 0.35);
    const microCatch = new THREE.Mesh(microCatchGeo, catchMat);
    microCatch.position.set(-0.018, -0.022, 0.021);
    microCatch.visible = faceStyle === 'classic_cute';
    irisGroup.add(microCatch);

    const glowMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: baseCyan,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      })
    );
    const glowGeo = trackGeo(new THREE.CircleGeometry(0.098, 24));
    const glowMesh = new THREE.Mesh(glowGeo, glowMat);
    glowMesh.position.z = -0.008;
    irisGroup.add(glowMesh);

    headGroup.add(group);
    return { group, irisGroup, eyeMat, glowMat };
  };

  const leftEye = createEye(-1);
  const rightEye = createEye(1);

  // Subtle holographic cheek glow discs (activated on happy / excited / celebrating)
  const cheekGeo = trackGeo(new THREE.CircleGeometry(0.042, 18));
  const cheekLeftMat = trackMat(
    new THREE.MeshBasicMaterial({ color: baseCyan, transparent: true, opacity: 0.0, depthWrite: false })
  );
  const cheekRightMat = trackMat(
    new THREE.MeshBasicMaterial({ color: baseCyan, transparent: true, opacity: 0.0, depthWrite: false })
  );
  const cheekLeft = new THREE.Mesh(cheekGeo, cheekLeftMat);
  cheekLeft.position.set(-0.24, -0.055, 0.432);
  cheekLeft.rotation.y = -0.32;
  headGroup.add(cheekLeft);
  const cheekRight = new THREE.Mesh(cheekGeo, cheekRightMat);
  cheekRight.position.set(0.24, -0.055, 0.432);
  cheekRight.rotation.y = 0.32;
  headGroup.add(cheekRight);

  const browGeo = trackGeo(new THREE.CapsuleGeometry(0.011, 0.085, 8, 12));
  browGeo.rotateZ(Math.PI / 2);

  const browLeftMat = createLitMat({
    color: baseCyan,
    emissive: baseCyan,
    emissiveIntensity: 1.2,
    roughness: 0.3,
    metalness: 0.1,
    transparent: true,
    opacity: 0.72,
  });
  const browRightMat = trackMat(browLeftMat.clone()) as LitMaterial;

  const browLeft = new THREE.Mesh(browGeo, browLeftMat);
  browLeft.position.set(-0.165, 0.155, 0.452);
  browLeft.rotation.y = -0.15;
  headGroup.add(browLeft);

  const browRight = new THREE.Mesh(browGeo, browRightMat);
  browRight.position.set(0.165, 0.155, 0.452);
  browRight.rotation.y = 0.15;
  headGroup.add(browRight);

  // ---------------------------------------------------------------------------
  // 4. Expressive Holographic Mouth (Smile Arc + 5 Speech Equalizer Bars)
  // ---------------------------------------------------------------------------
  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.095, -0.105, 0.455),
    new THREE.Vector3(-0.045, -0.132, 0.472),
    new THREE.Vector3(0, -0.14, 0.477),
    new THREE.Vector3(0.045, -0.132, 0.472),
    new THREE.Vector3(0.095, -0.105, 0.455),
  ]);
  const smileArcGeo = trackGeo(new THREE.TubeGeometry(smileCurve, 24, 0.011, 10, false));
  const smileArcMat = createLitMat({
    color: baseCyan,
    emissive: baseCyan,
    emissiveIntensity: 1.5,
    roughness: 0.25,
    metalness: 0.1,
    transparent: true,
    opacity: 0.92,
  });
  const smileArcMesh = new THREE.Mesh(smileArcGeo, smileArcMat);
  headGroup.add(smileArcMesh);

  const mouthBars: THREE.Mesh[] = [];
  const mouthBarMats: LitMaterial[] = [];
  const barGeo = trackGeo(new THREE.CapsuleGeometry(0.011, 0.028, 6, 10));
  const barOffsets = [-0.078, -0.039, 0, 0.039, 0.078];
  barOffsets.forEach((bx) => {
    const bMat = createLitMat({
      color: baseCyan,
      emissive: baseCyan,
      emissiveIntensity: 1.75,
      roughness: 0.25,
      metalness: 0.1,
      transparent: true,
      opacity: 0,
    });
    const bar = new THREE.Mesh(barGeo, bMat);
    const zCurve = 0.474 - Math.abs(bx) * 0.16;
    bar.position.set(bx, -0.125, zCurve);
    headGroup.add(bar);
    mouthBars.push(bar);
    mouthBarMats.push(bMat);
  });

  // ---------------------------------------------------------------------------
  // 5. Platinum Side Ear Pods & Glowing Twin Antennas
  // ---------------------------------------------------------------------------
  const createEarPod = (side: -1 | 1) => {
    const podGroup = new THREE.Group();
    podGroup.position.set(side * (isSleek ? 0.51 : 0.565), 0.01, -0.02);

    const cupGeo = trackGeo(new THREE.CylinderGeometry(0.115, 0.115, 0.075, 28));
    cupGeo.rotateZ(Math.PI / 2);
    const cupMesh = new THREE.Mesh(cupGeo, platinumMat);
    podGroup.add(cupMesh);

    const earRingGeo = trackGeo(new THREE.TorusGeometry(0.088, 0.012, 12, 28));
    earRingGeo.rotateY(Math.PI / 2);
    const earRingMat = createLitMat({
      color: baseCyan,
      emissive: baseCyan,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.2,
    });
    const earRing = new THREE.Mesh(earRingGeo, earRingMat);
    earRing.position.x = side * 0.04;
    podGroup.add(earRing);

    const antGroup = new THREE.Group();
    antGroup.position.set(side * 0.01, 0.08, -0.02);
    antGroup.rotation.z = -side * 0.18;

    const stalkGeo = trackGeo(new THREE.CylinderGeometry(0.013, 0.019, 0.2, 14));
    const stalk = new THREE.Mesh(stalkGeo, platinumMat);
    stalk.position.y = 0.1;
    antGroup.add(stalk);

    const tipGeo = trackGeo(new THREE.SphereGeometry(0.03, 14, 14));
    const tip = new THREE.Mesh(tipGeo, earRingMat);
    tip.position.y = 0.215;
    antGroup.add(tip);

    podGroup.add(antGroup);
    headGroup.add(podGroup);

    return { earRingMat, antGroup };
  };

  const leftEar = createEarPod(-1);
  const rightEar = createEarPod(1);

  // ---------------------------------------------------------------------------
  // 6. Optional Modular Accessories (Crown, Halo Emitter, Visor HUD, Pauldrons)
  // ---------------------------------------------------------------------------
  const accessoryGroup = new THREE.Group();
  headGroup.add(accessoryGroup);

  if (accessory === 'royal_crown') {
    const crownBaseGeo = trackGeo(new THREE.TorusGeometry(0.22, 0.022, 12, 36));
    crownBaseGeo.rotateX(Math.PI / 2);
    const crownBase = new THREE.Mesh(crownBaseGeo, platinumMat);
    crownBase.position.set(0, 0.53, 0.02);
    accessoryGroup.add(crownBase);

    for (let i = 0; i < 5; i++) {
      const ang = ((i - 2) / 5) * Math.PI * 0.9;
      const spikeGeo = trackGeo(new THREE.ConeGeometry(0.035, 0.13, 8));
      const spike = new THREE.Mesh(spikeGeo, i === 2 ? crownJewelMat : platinumMat);
      spike.position.set(Math.sin(ang) * 0.2, 0.59, Math.cos(ang) * 0.2 + 0.02);
      accessoryGroup.add(spike);
    }
  } else if (accessory === 'halo_emitter') {
    const haloGeo = trackGeo(new THREE.TorusGeometry(0.32, 0.014, 12, 48));
    haloGeo.rotateX(Math.PI / 2);
    const halo = new THREE.Mesh(haloGeo, crownJewelMat);
    halo.position.set(0, 0.62, -0.02);
    accessoryGroup.add(halo);
  } else if (accessory === 'visor_hud') {
    const lensGeo = trackGeo(new THREE.TorusGeometry(0.11, 0.008, 8, 24));
    const lens = new THREE.Mesh(lensGeo, crownJewelMat);
    lens.position.set(0.165, 0.045, 0.505);
    accessoryGroup.add(lens);
  } else if (accessory === 'shoulder_pauldrons') {
    [-1, 1].forEach((side) => {
      const pGeo = trackGeo(new THREE.SphereGeometry(0.17, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55));
      const pMesh = new THREE.Mesh(pGeo, platinumMat);
      pMesh.position.set(side * 0.48, -0.44, 0);
      pMesh.rotation.z = -side * 0.35;
      root.add(pMesh);
    });
  }

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    root,
    headGroup,
    chestCoreMat,
    helmetMat,
    platinumMat,
    visorMat,
    eyeLeftGroup: leftEye.group,
    eyeRightGroup: rightEye.group,
    eyeLeftMat: leftEye.eyeMat,
    eyeRightMat: rightEye.eyeMat,
    eyeLeftGlowMat: leftEye.glowMat,
    eyeRightGlowMat: rightEye.glowMat,
    browLeft,
    browRight,
    browLeftMat,
    browRightMat,
    mouthBars,
    mouthBarMats,
    smileArcMesh,
    smileArcMat,
    earRingLeftMat: leftEar.earRingMat,
    earRingRightMat: rightEar.earRingMat,
    antennaLeftGroup: leftEar.antGroup,
    antennaRightGroup: rightEar.antGroup,
    crownJewelMat,
    accessoryGroup,
    bustGroup,
    leftArmGroup: leftArm.armGroup,
    leftForearmGroup: leftArm.forearmGroup,
    rightArmGroup: rightArm.armGroup,
    rightForearmGroup: rightArm.forearmGroup,
    cheekLeftMat,
    cheekRightMat,
    eyeLeftIrisGroup: leftEye.irisGroup,
    eyeRightIrisGroup: rightEye.irisGroup,
    dispose,
  };
}

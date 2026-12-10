import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildCartoonRobotRig, type CartoonRobotRig } from './AvatarCharacterBuilder';
import type {
  AIExpressionMood,
  AIOrbState,
  AvatarConfig,
  AvatarQualityPreset,
  SpatialDataPoint,
  SpatialEnvironmentPreset,
} from '../../types/database';

export type CameraPresetId = 'overview' | 'avatar_closeup' | 'data_ring' | 'top_tactical';

interface EnvironmentPalette {
  bg: number;
  fog: number;
  deck: number;
  ringAccent: number;
  keyLight: number;
  rimLight: number;
  hemiSky: number;
  hemiGround: number;
  keyIntensity: number;
}

const ENV_PALETTES: Record<SpatialEnvironmentPreset, EnvironmentPalette> = {
  titanium_bridge: {
    bg: 0x050912,
    fog: 0x050912,
    deck: 0x0f172a,
    ringAccent: 0x00d4ff,
    keyLight: 0xe0f2fe,
    rimLight: 0x00d4ff,
    hemiSky: 0x7dd3fc,
    hemiGround: 0x0b1120,
    keyIntensity: 2.2,
  },
  space_observatory: {
    bg: 0x030510,
    fog: 0x040718,
    deck: 0x0b1024,
    ringAccent: 0x818cf8,
    keyLight: 0xc7d2fe,
    rimLight: 0x38bdf8,
    hemiSky: 0x6366f1,
    hemiGround: 0x050816,
    keyIntensity: 2.0,
  },
  royal_gold_sanctum: {
    bg: 0x0b0906,
    fog: 0x0d0a06,
    deck: 0x1c1710,
    ringAccent: 0xeab308,
    keyLight: 0xfef3c7,
    rimLight: 0xf59e0b,
    hemiSky: 0xfde68a,
    hemiGround: 0x14100a,
    keyIntensity: 2.4,
  },
  daylight_lab: {
    bg: 0x071120,
    fog: 0x0a1628,
    deck: 0x111d33,
    ringAccent: 0x38bdf8,
    keyLight: 0xe0f2fe,
    rimLight: 0x22d3ee,
    hemiSky: 0x7dd3fc,
    hemiGround: 0x071120,
    keyIntensity: 2.3,
  },
};

export interface CommandRoomOptions {
  container: HTMLElement;
  avatarConfig?: Partial<AvatarConfig>;
  environment: SpatialEnvironmentPreset;
  quality: AvatarQualityPreset;
  dataPoints: SpatialDataPoint[];
  onSelectDataPoint?: (point: SpatialDataPoint | null) => void;
  onHoverDataPoint?: (point: SpatialDataPoint | null) => void;
}

export class CommandRoomController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmremTarget: THREE.WebGLRenderTarget | null = null;
  private isSoftwareGl = false;
  private quality: AvatarQualityPreset;
  private environment: SpatialEnvironmentPreset;

  private robotRig: CartoonRobotRig;
  private holoRings: THREE.Mesh[] = [];
  private starField: THREE.Points | null = null;
  private dataGroup = new THREE.Group();
  private dataBars: Array<{ mesh: THREE.Mesh; glowMat: THREE.MeshBasicMaterial; point: SpatialDataPoint; baseY: number }> = [];
  private deckMat!: THREE.MeshStandardMaterial | THREE.MeshPhongMaterial;
  private accentMats: THREE.MeshBasicMaterial[] = [];

  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private hoveredId: string | null = null;
  private selectedId: string | null = null;

  private orbState: AIOrbState = 'idle';
  private mood: AIExpressionMood = 'confident';
  private audioLevel = 0;

  private animFrameId = 0;
  private lastDrawMs = 0;
  private clock = new THREE.Clock();
  private resizeObserver: ResizeObserver;
  private disposed = false;

  private targetCamPos: THREE.Vector3 | null = null;
  private targetLookAt: THREE.Vector3 | null = null;
  private onSelectDataPoint?: (point: SpatialDataPoint | null) => void;
  private onHoverDataPoint?: (point: SpatialDataPoint | null) => void;

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor(options: CommandRoomOptions) {
    this.container = options.container;
    this.quality = options.quality;
    this.environment = options.environment;
    this.onSelectDataPoint = options.onSelectDataPoint;
    this.onHoverDataPoint = options.onHoverDataPoint;

    const width = Math.max(320, this.container.clientWidth || 800);
    const height = Math.max(320, this.container.clientHeight || 540);

    this.renderer = new THREE.WebGLRenderer({
      antialias: options.quality !== 'battery_saver',
      alpha: false,
      powerPreference: options.quality === 'high' ? 'high-performance' : 'default',
    });

    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      this.isSoftwareGl = /swiftshader|llvmpipe|software|mesa|angle.*swiftshader/i.test(rendererStr);
    } catch {
      this.isSoftwareGl = false;
    }

    const dprCap = this.isSoftwareGl || this.quality === 'battery_saver' ? 1 : this.quality === 'high' ? 2 : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 120);
    this.camera.position.set(0, 4.2, 8.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(0, 1.35, 0);
    this.controls.minDistance = 2.8;
    this.controls.maxDistance = 16;
    this.controls.maxPolarAngle = Math.PI * 0.485;

    if (!this.isSoftwareGl && this.quality !== 'battery_saver') {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.pmremTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.pmremTarget.texture;
      pmrem.dispose();
    }

    this.setupLights();
    this.buildArchitecture();

    this.robotRig = buildCartoonRobotRig(options.avatarConfig, this.isSoftwareGl || this.quality === 'battery_saver');
    this.robotRig.root.position.set(0, 1.42, 0);
    this.robotRig.root.scale.setScalar(1.08);
    this.scene.add(this.robotRig.root);

    this.scene.add(this.dataGroup);
    this.setDataPoints(options.dataPoints);
    this.applyEnvironment(this.environment);

    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('click', this.handleClick);
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.animate();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private makeLitMat(params: { color: number; metalness?: number; roughness?: number }): THREE.MeshStandardMaterial | THREE.MeshPhongMaterial {
    if (this.isSoftwareGl || this.quality === 'battery_saver') {
      return this.trackMat(
        new THREE.MeshPhongMaterial({
          color: params.color,
          shininess: Math.round((1 - (params.roughness ?? 0.35)) * 100),
          specular: new THREE.Color(0x38bdf8),
        })
      );
    }
    return this.trackMat(
      new THREE.MeshStandardMaterial({
        color: params.color,
        metalness: params.metalness ?? 0.78,
        roughness: params.roughness ?? 0.28,
      })
    );
  }

  private setupLights(): void {
    this.hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x0b1120, 0.9);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.2);
    this.keyLight.position.set(5, 9, 6);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x00d4ff, 1.35);
    this.rimLight.position.set(-6, 5, -5);
    this.scene.add(this.rimLight);
  }

  private buildArchitecture(): void {
    // Grounded circular obsidian command bridge floor
    this.deckMat = this.makeLitMat({ color: 0x0f172a, metalness: 0.82, roughness: 0.34 });
    const deck = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(7.8, 8.2, 0.3, 48)), this.deckMat);
    deck.position.y = -0.15;
    this.scene.add(deck);

    // Central raised avatar dais
    const daisMat = this.makeLitMat({ color: 0x162033, metalness: 0.88, roughness: 0.22 });
    const dais = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.75, 2.05, 0.34, 36)), daisMat);
    dais.position.y = 0.17;
    this.scene.add(dais);

    // Illuminated floor telemetry rings
    [2.1, 3.9, 6.2].forEach((radius, idx) => {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x00d4ff,
          transparent: true,
          opacity: idx === 0 ? 0.85 : 0.32,
        })
      );
      this.accentMats.push(mat);
      const ring = new THREE.Mesh(this.trackGeo(new THREE.RingGeometry(radius - 0.04, radius, 64)), mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = idx === 0 ? 0.35 : 0.015;
      this.scene.add(ring);
    });

    // Curved bridge architectural ribs / consoles in rear semicircle
    const consoleMat = this.makeLitMat({ color: 0x111827, metalness: 0.85, roughness: 0.25 });
    for (let i = 0; i < 5; i++) {
      const angle = Math.PI + ((i - 2) * Math.PI) / 6.5;
      const group = new THREE.Group();
      const base = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.45, 0.9, 0.42)), consoleMat);
      base.position.y = 0.45;
      group.add(base);

      const screenMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0.24, side: THREE.DoubleSide })
      );
      this.accentMats.push(screenMat);
      const screen = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(1.3, 0.65)), screenMat);
      screen.position.set(0, 1.25, 0.06);
      screen.rotation.x = -0.18;
      group.add(screen);

      group.position.set(Math.sin(angle) * 5.7, 0, Math.cos(angle) * 5.7);
      group.lookAt(0, 0.5, 0);
      this.scene.add(group);
    }

    // Orbital holographic rings surrounding the living avatar
    [1.65, 2.08].forEach((radius, idx) => {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: idx === 0 ? 0x00d4ff : 0x38bdf8,
          transparent: true,
          opacity: idx === 0 ? 0.55 : 0.35,
        })
      );
      this.accentMats.push(mat);
      const torus = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(radius, 0.018, 12, 72)), mat);
      torus.position.set(0, 1.55, 0);
      torus.rotation.x = idx === 0 ? 1.22 : 1.9;
      torus.rotation.y = idx === 0 ? 0.35 : -0.45;
      this.scene.add(torus);
      this.holoRings.push(torus);
    });

    // Floating holographic particles
    const count = this.quality === 'battery_saver' ? 80 : 220;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 2.6 + Math.random() * 6.5;
      const theta = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(theta) * r;
      positions[i * 3 + 1] = 0.4 + Math.random() * 4.8;
      positions[i * 3 + 2] = Math.sin(theta) * r;
    }
    const pGeo = this.trackGeo(new THREE.BufferGeometry());
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = this.trackMat(
      new THREE.PointsMaterial({ color: 0x38bdf8, size: 0.055, transparent: true, opacity: 0.72 })
    );
    this.starField = new THREE.Points(pGeo, pMat);
    this.scene.add(this.starField);
  }

  public setDataPoints(points: SpatialDataPoint[]): void {
    while (this.dataGroup.children.length > 0) {
      const child = this.dataGroup.children[0];
      this.dataGroup.remove(child);
    }
    this.dataBars = [];

    const count = Math.max(1, points.length);
    const radius = 3.85;

    points.forEach((pt, idx) => {
      const angle = (idx / count) * Math.PI * 2 - Math.PI * 0.35;
      const ratio = Math.max(0.15, Math.min(1, pt.value / Math.max(1, pt.maxValue)));
      const barHeight = 0.55 + ratio * 2.1;

      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      const pedestal = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.42, 0.5, 0.16, 20)),
        this.makeLitMat({ color: 0x1e293b, metalness: 0.86, roughness: 0.25 })
      );
      pedestal.position.set(x, 0.08, z);
      this.dataGroup.add(pedestal);

      const barColor =
        pt.status === 'attention' ? 0xf59e0b : pt.status === 'active' ? 0x00d4ff : 0x38bdf8;
      const barMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: barColor,
          transparent: true,
          opacity: 0.62,
        })
      );
      const bar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.48, barHeight, 0.48)), barMat);
      bar.position.set(x, 0.16 + barHeight / 2, z);
      bar.userData = { pointId: pt.id };
      this.dataGroup.add(bar);

      // Wireframe holographic cap
      const cap = new THREE.Mesh(
        this.trackGeo(new THREE.OctahedronGeometry(0.22, 0)),
        this.trackMat(new THREE.MeshBasicMaterial({ color: 0xeab308, wireframe: true }))
      );
      cap.position.set(x, 0.45 + barHeight, z);
      cap.userData = { pointId: pt.id };
      this.dataGroup.add(cap);

      this.dataBars.push({ mesh: bar, glowMat: barMat, point: pt, baseY: 0.16 + barHeight / 2 });
    });
  }

  public applyEnvironment(preset: SpatialEnvironmentPreset): void {
    this.environment = preset;
    const p = ENV_PALETTES[preset] || ENV_PALETTES.titanium_bridge;
    this.scene.background = new THREE.Color(p.bg);
    this.scene.fog = new THREE.FogExp2(p.fog, preset === 'daylight_lab' ? 0.028 : 0.048);
    this.deckMat.color.setHex(p.deck);
    this.keyLight.color.setHex(p.keyLight);
    this.keyLight.intensity = p.keyIntensity;
    this.rimLight.color.setHex(p.rimLight);
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    for (const m of this.accentMats) {
      m.color.setHex(p.ringAccent);
    }
  }

  public setAvatarState(state: AIOrbState, mood: AIExpressionMood, audioLevel = 0): void {
    this.orbState = state;
    this.mood = mood;
    this.audioLevel = audioLevel;
  }

  public setQuality(quality: AvatarQualityPreset): void {
    this.quality = quality;
    const dprCap = this.isSoftwareGl || quality === 'battery_saver' ? 1 : quality === 'high' ? 2 : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.handleResize();
  }

  public goToCameraPreset(preset: CameraPresetId): void {
    if (preset === 'avatar_closeup') {
      this.targetCamPos = new THREE.Vector3(0, 1.95, 3.6);
      this.targetLookAt = new THREE.Vector3(0, 1.5, 0);
    } else if (preset === 'data_ring') {
      this.targetCamPos = new THREE.Vector3(6.2, 3.2, 5.2);
      this.targetLookAt = new THREE.Vector3(0, 1.1, 0);
    } else if (preset === 'top_tactical') {
      this.targetCamPos = new THREE.Vector3(0, 10.5, 3.5);
      this.targetLookAt = new THREE.Vector3(0, 0.5, 0);
    } else {
      this.targetCamPos = new THREE.Vector3(0, 4.2, 8.6);
      this.targetLookAt = new THREE.Vector3(0, 1.35, 0);
    }
  }

  public nudgeOrbit(deltaAzimuthRad: number, deltaZoom = 0): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta += deltaAzimuthRad;
    sph.radius = Math.max(2.8, Math.min(15.5, sph.radius + deltaZoom));
    offset.setFromSpherical(sph);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  private getIntersectedPoint(event: MouseEvent): SpatialDataPoint | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.dataBars.map((b) => b.mesh), false);
    if (hits.length === 0) return null;
    const hitId = hits[0].object.userData?.pointId;
    return this.dataBars.find((b) => b.point.id === hitId)?.point || null;
  }

  private handlePointerMove = (e: MouseEvent): void => {
    const hit = this.getIntersectedPoint(e);
    const nextId = hit?.id || null;
    if (nextId !== this.hoveredId) {
      this.hoveredId = nextId;
      this.renderer.domElement.style.cursor = nextId ? 'pointer' : 'grab';
      this.onHoverDataPoint?.(hit);
    }
  };

  private handleClick = (e: MouseEvent): void => {
    const hit = this.getIntersectedPoint(e);
    this.selectedId = hit?.id || null;
    this.onSelectDataPoint?.(hit);
  };

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(320, this.container.clientWidth || 800);
    const height = Math.max(320, this.container.clientHeight || 540);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.animFrameId = requestAnimationFrame(this.animate);

    const nowMs = performance.now();
    const minInterval = this.isSoftwareGl || this.quality === 'battery_saver' ? 100 : 0;
    if (minInterval > 0 && nowMs - this.lastDrawMs < minInterval) return;

    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;

    // Smooth camera preset transition
    if (this.targetCamPos && this.targetLookAt) {
      this.camera.position.lerp(this.targetCamPos, 0.08);
      this.controls.target.lerp(this.targetLookAt, 0.08);
      if (this.camera.position.distanceTo(this.targetCamPos) < 0.05) {
        this.targetCamPos = null;
        this.targetLookAt = null;
      }
    }

    // Living 3D Avatar expressiveness (idle float, blinking, listening glow, thinking speed, speaking mouth bars)
    const speedMult = this.orbState === 'thinking' || this.orbState === 'excited' ? 2.4 : 1.0;
    this.robotRig.root.position.y = 1.42 + Math.sin(t * 1.8 * speedMult) * 0.07;
    this.robotRig.headGroup.rotation.y = Math.sin(t * 0.9) * 0.16;
    this.robotRig.headGroup.rotation.z =
      this.orbState === 'listening' ? 0.08 : this.mood === 'curious' ? -0.1 : Math.sin(t * 1.2) * 0.03;

    // Periodic natural blink
    const blinkCycle = t % 4.6;
    const blinkScale = blinkCycle > 4.44 && blinkCycle < 4.56 ? 0.12 : 1.0;
    this.robotRig.eyeLeftGroup.scale.y = blinkScale;
    this.robotRig.eyeRightGroup.scale.y = blinkScale;

    // Facial expressions via brow tilt & smile visibility
    const isHappy = this.orbState === 'happy' || this.orbState === 'excited' || this.mood === 'happy' || this.mood === 'celebratory';
    const isSerious = this.orbState === 'serious' || this.mood === 'serious' || this.mood === 'focused';
    this.robotRig.browLeft.rotation.z = isSerious ? -0.22 : isHappy ? 0.14 : 0.02;
    this.robotRig.browRight.rotation.z = isSerious ? 0.22 : isHappy ? -0.14 : -0.02;
    this.robotRig.smileArcMesh.visible = isHappy && this.orbState !== 'speaking';

    // Voice-synchronized speaking mouth equalizer bars
    const isSpeaking = this.orbState === 'speaking' || this.audioLevel > 0.05;
    this.robotRig.mouthBars.forEach((bar, i) => {
      const wave = isSpeaking
        ? 0.35 + Math.abs(Math.sin(t * 14 + i * 1.1)) * (0.9 + this.audioLevel * 1.6)
        : 0.18;
      bar.scale.y = wave;
    });

    // Rotate holographic rings
    this.holoRings.forEach((ring, idx) => {
      ring.rotation.z += dt * (idx === 0 ? 0.55 : -0.38) * speedMult;
    });

    if (this.starField) {
      this.starField.rotation.y += dt * 0.05;
    }

    // Highlight hovered / selected 3D data bars
    this.dataBars.forEach((entry, idx) => {
      const active = entry.point.id === this.selectedId || entry.point.id === this.hoveredId;
      entry.glowMat.opacity = active ? 0.95 : 0.58 + Math.sin(t * 2 + idx) * 0.08;
      entry.mesh.scale.x = active ? 1.16 : 1.0;
      entry.mesh.scale.z = active ? 1.16 : 1.0;
    });

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.lastDrawMs = performance.now();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animFrameId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('click', this.handleClick);
    this.controls.dispose();
    this.robotRig.dispose();
    this.pmremTarget?.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

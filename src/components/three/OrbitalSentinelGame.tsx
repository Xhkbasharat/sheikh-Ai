import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Pause, Play, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react';

export interface GameScoreEntry {
  id: string;
  playerName: string;
  score: number;
  wave: number;
  outcome: 'victory' | 'defeat';
  createdAt: string;
}

interface OrbitalSentinelGameProps {
  playerName?: string;
  highScores: GameScoreEntry[];
  onSubmitScore: (payload: { score: number; wave: number; outcome: 'victory' | 'defeat' }) => void;
}

type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

interface HudSnapshot {
  score: number;
  wave: number;
  maxWaves: number;
  shield: number;
  maxShield: number;
  combo: number;
  dashReady: boolean;
  enemiesLeft: number;
}

// Procedural Web Audio SFX synthesizer (no external audio assets required)
class SentinelSoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playTone(freqStart: number, freqEnd: number, duration: number, type: OscillatorType, gainPeak: number) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  public shoot() {
    this.playTone(760, 240, 0.085, 'triangle', 0.12);
  }

  public hit() {
    this.playTone(420, 140, 0.07, 'square', 0.09);
  }

  public explode() {
    this.playTone(190, 42, 0.24, 'sawtooth', 0.16);
    this.playTone(110, 34, 0.28, 'triangle', 0.14);
  }

  public dash() {
    this.playTone(280, 920, 0.14, 'sine', 0.12);
  }

  public damage() {
    this.playTone(150, 58, 0.22, 'sawtooth', 0.18);
  }

  public waveClear() {
    this.playTone(440, 660, 0.16, 'triangle', 0.13);
    window.setTimeout(() => this.playTone(660, 880, 0.2, 'triangle', 0.13), 120);
  }

  public victory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      window.setTimeout(() => this.playTone(freq, freq * 1.01, 0.25, 'triangle', 0.14), i * 110);
    });
  }
}

// Build composite multi-part 3D Sentinel player starfighter
function createSentinelCraft(isSw: boolean): { group: THREE.Group; shieldRing: THREE.Mesh; thruster: THREE.Mesh } {
  const group = new THREE.Group();
  const hullMat = isSw
    ? new THREE.MeshPhongMaterial({ color: 0xe2e8f0, shininess: 90 })
    : new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.78, roughness: 0.24 });
  const accentMat = isSw
    ? new THREE.MeshPhongMaterial({ color: 0x0f172a, shininess: 70 })
    : new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.85, roughness: 0.3 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
  const goldMat = isSw
    ? new THREE.MeshPhongMaterial({ color: 0xf59e0b, shininess: 95 })
    : new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.9, roughness: 0.2 });

  // Central tapered fuselage
  const fuselage = new THREE.Mesh(new THREE.ConeGeometry(0.46, 2.0, 6), hullMat);
  fuselage.rotation.x = -Math.PI / 2;
  group.add(fuselage);

  // Armored dorsal spine
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 1.35), accentMat);
  spine.position.set(0, 0.18, 0.1);
  group.add(spine);

  // Cockpit glowing visor
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), glowMat);
  canopy.scale.set(0.95, 0.55, 1.55);
  canopy.position.set(0, 0.26, -0.22);
  group.add(canopy);

  // Left & Right swept ion wings
  const wingGeo = new THREE.BoxGeometry(1.15, 0.08, 0.62);
  const leftWing = new THREE.Mesh(wingGeo, hullMat);
  leftWing.position.set(-0.76, -0.02, 0.22);
  leftWing.rotation.z = -0.18;
  leftWing.rotation.y = 0.28;
  group.add(leftWing);

  const rightWing = new THREE.Mesh(wingGeo, hullMat);
  rightWing.position.set(0.76, -0.02, 0.22);
  rightWing.rotation.z = 0.18;
  rightWing.rotation.y = -0.28;
  group.add(rightWing);

  // Gold wingtip cannons
  const cannonGeo = new THREE.CylinderGeometry(0.055, 0.07, 0.85, 10);
  const leftCannon = new THREE.Mesh(cannonGeo, goldMat);
  leftCannon.rotation.x = Math.PI / 2;
  leftCannon.position.set(-1.18, -0.05, -0.15);
  group.add(leftCannon);

  const rightCannon = new THREE.Mesh(cannonGeo, goldMat);
  rightCannon.rotation.x = Math.PI / 2;
  rightCannon.position.set(1.18, -0.05, -0.15);
  group.add(rightCannon);

  // Rear ion thruster core
  const thruster = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 12), glowMat);
  thruster.rotation.x = Math.PI / 2;
  thruster.position.set(0, 0, 1.12);
  group.add(thruster);

  // Holo shield halo
  const shieldRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.38, 0.032, 10, 40),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.48 })
  );
  shieldRing.rotation.x = Math.PI / 2;
  group.add(shieldRing);

  return { group, shieldRing, thruster };
}

// Build composite multi-part 3D enemy drone
function createEnemyDrone(kind: 'scout' | 'interceptor' | 'cruiser', isSw: boolean): {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
} {
  const group = new THREE.Group();
  const baseColor = kind === 'cruiser' ? 0x7c3aed : kind === 'interceptor' ? 0xf97316 : 0xf43f5e;
  const bodyMat = isSw
    ? new THREE.MeshPhongMaterial({ color: 0x1e293b, shininess: 70 })
    : new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.3 });
  const coreMat = new THREE.MeshBasicMaterial({ color: baseColor });

  const scale = kind === 'cruiser' ? 1.45 : kind === 'interceptor' ? 1.05 : 0.85;
  const hull = new THREE.Mesh(new THREE.OctahedronGeometry(0.56 * scale, 0), bodyMat);
  group.add(hull);

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.28 * scale, 12, 10), coreMat);
  core.position.set(0, 0.08 * scale, 0.25 * scale);
  group.add(core);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75 * scale, 0.055 * scale, 8, 24), coreMat);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const finGeo = new THREE.BoxGeometry(1.4 * scale, 0.08 * scale, 0.26 * scale);
  const fins = new THREE.Mesh(finGeo, bodyMat);
  group.add(fins);

  return { group, coreMat };
}

export const OrbitalSentinelGame: React.FC<OrbitalSentinelGameProps> = ({
  playerName = 'Commander',
  highScores,
  onSubmitScore,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const soundRef = useRef<SentinelSoundEngine>(new SentinelSoundEngine());
  const phaseRef = useRef<GamePhase>('title');
  const [phase, setPhase] = useState<GamePhase>('title');
  const [muted, setMuted] = useState(false);
  const [showBoard, setShowBoard] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>({
    score: 0,
    wave: 1,
    maxWaves: 5,
    shield: 100,
    maxShield: 100,
    combo: 1,
    dashReady: true,
    enemiesLeft: 0,
  });

  // Command callbacks into the isolated game loop
  const engineApiRef = useRef<{
    startNewRun: () => void;
    togglePause: () => void;
    resumeRun: () => void;
  } | null>(null);

  const submitScoreRef = useRef(onSubmitScore);
  submitScoreRef.current = onSubmitScore;

  const setSyncedPhase = useCallback((next: GamePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const handleToggleMute = () => {
    const next = !muted;
    soundRef.current.muted = next;
    setMuted(next);
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth || 960);
    const height = Math.max(420, container.clientHeight || 620);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const isSw = dbg
      ? /swiftshader|llvmpipe|software/i.test(String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || ''))
      : false;

    renderer.setPixelRatio(isSw ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040712);
    scene.fog = new THREE.FogExp2(0x040712, 0.018);

    let pmrem: THREE.PMREMGenerator | null = null;
    if (!isSw) {
      pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
    }

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 180);
    const baseCamPos = new THREE.Vector3(0, 16.5, 16.5);
    camera.position.copy(baseCamPos);
    camera.lookAt(0, 0, -2.5);

    // Three-point + hemisphere arena lighting
    scene.add(new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 1.0));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(10, 18, 12);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x00d4ff, 1.4);
    rimLight.position.set(-12, 8, -14);
    scene.add(rimLight);

    // Orbital grid floor + boundary beacon rails
    const grid = new THREE.GridHelper(36, 24, 0x0891b2, 0x0f172a);
    grid.position.y = -1.2;
    scene.add(grid);

    // Instanced starfield backdrop
    const starCount = isSw ? 160 : 340;
    const starGeo = new THREE.OctahedronGeometry(0.09, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
    const starMesh = new THREE.InstancedMesh(starGeo, starMat, starCount);
    const dummy = new THREE.Object3D();
    const starOffsets: Array<{ x: number; y: number; z: number; speed: number }> = [];
    for (let i = 0; i < starCount; i++) {
      const s = {
        x: (Math.random() - 0.5) * 64,
        y: -8 + Math.random() * 14,
        z: -55 + Math.random() * 80,
        speed: 4 + Math.random() * 9,
      };
      starOffsets.push(s);
      dummy.position.set(s.x, s.y, s.z);
      dummy.updateMatrix();
      starMesh.setMatrixAt(i, dummy.matrix);
    }
    scene.add(starMesh);

    // Player composite 3D Sentinel craft
    const playerRig = createSentinelCraft(isSw);
    playerRig.group.position.set(0, 0, 7.5);
    scene.add(playerRig.group);

    // Pooled InstancedMesh explosion particles
    const MAX_PARTICLES = isSw ? 90 : 180;
    const partGeo = new THREE.OctahedronGeometry(0.16, 0);
    const partMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const particleInst = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTICLES);
    particleInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(particleInst);

    interface Particle {
      active: boolean;
      pos: THREE.Vector3;
      vel: THREE.Vector3;
      life: number;
      maxLife: number;
      color: THREE.Color;
    }
    const particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      pos: new THREE.Vector3(0, -100, 0),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.5,
      color: new THREE.Color(0x00e5ff),
    }));

    const spawnBurst = (origin: THREE.Vector3, colorHex: number, count: number) => {
      let spawned = 0;
      for (const p of particles) {
        if (p.active) continue;
        p.active = true;
        p.pos.copy(origin);
        const angle = Math.random() * Math.PI * 2;
        const speed = 4 + Math.random() * 10;
        p.vel.set(Math.cos(angle) * speed, (Math.random() - 0.2) * 5, Math.sin(angle) * speed);
        p.maxLife = 0.28 + Math.random() * 0.3;
        p.life = p.maxLife;
        p.color.setHex(colorHex);
        spawned++;
        if (spawned >= count) break;
      }
    };

    // Active projectiles & enemies
    const playerBoltGeo = new THREE.CapsuleGeometry(0.11, 0.7, 4, 8);
    const playerBoltMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
    const enemyBoltGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const enemyBoltMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });

    interface Bullet {
      mesh: THREE.Mesh;
      vel: THREE.Vector3;
      fromPlayer: boolean;
      radius: number;
    }
    interface Enemy {
      group: THREE.Group;
      coreMat: THREE.MeshBasicMaterial;
      baseColor: number;
      kind: 'scout' | 'interceptor' | 'cruiser';
      hp: number;
      maxHp: number;
      radius: number;
      speed: number;
      fireTimer: number;
      windupTimer: number;
      hitFlash: number;
      phaseOffset: number;
    }

    const bullets: Bullet[] = [];
    const enemies: Enemy[] = [];

    // Game runtime state (outside React state!)
    const ARENA_X = 11.2;
    const ARENA_Z_MIN = -11.5;
    const ARENA_Z_MAX = 9.5;
    const MAX_WAVES = 5;

    let score = 0;
    let wave = 1;
    let shield = 100;
    let combo = 1;
    let comboTimer = 0;
    let fireCooldown = 0;
    let dashCooldown = 0;
    let dashActiveTimer = 0;
    let invulnTimer = 0;
    let hitstopTimer = 0;
    let shakeIntensity = 0;
    let waveDelayTimer = 0;
    let hudSyncAccum = 0;

    // Input state: held vs justPressed + buffering
    const held = new Set<string>();
    const justPressed = new Set<string>();
    let pointerDown = false;
    let fireBuffer = 0;
    let dashBuffer = 0;

    const clearEntities = () => {
      for (const b of bullets) scene.remove(b.mesh);
      bullets.length = 0;
      for (const e of enemies) scene.remove(e.group);
      enemies.length = 0;
      for (const p of particles) p.active = false;
    };

    const spawnWave = (waveNum: number) => {
      const scoutCount = 3 + waveNum * 2;
      const interceptorCount = waveNum >= 2 ? Math.min(4, waveNum) : 0;
      const cruiserCount = waveNum >= 4 ? waveNum - 3 : 0;

      const makeEnemy = (kind: Enemy['kind'], idx: number, total: number, zRow: number) => {
        const rig = createEnemyDrone(kind, isSw);
        const spread = Math.min(18, Math.max(8, total * 2.6));
        const x = total === 1 ? 0 : -spread / 2 + (idx / Math.max(1, total - 1)) * spread;
        rig.group.position.set(x, 0, zRow - Math.random() * 2.5);
        scene.add(rig.group);
        const hp = kind === 'cruiser' ? 6 : kind === 'interceptor' ? 3 : 1;
        const baseColor = kind === 'cruiser' ? 0x7c3aed : kind === 'interceptor' ? 0xf97316 : 0xf43f5e;
        enemies.push({
          group: rig.group,
          coreMat: rig.coreMat,
          baseColor,
          kind,
          hp,
          maxHp: hp,
          radius: kind === 'cruiser' ? 1.25 : 0.85,
          speed: kind === 'cruiser' ? 2.1 : kind === 'interceptor' ? 4.2 : 3.2 + waveNum * 0.25,
          fireTimer: 1.1 + Math.random() * 1.8,
          windupTimer: 0,
          hitFlash: 0,
          phaseOffset: Math.random() * Math.PI * 2,
        });
      };

      for (let i = 0; i < scoutCount; i++) makeEnemy('scout', i, scoutCount, -10.5);
      for (let i = 0; i < interceptorCount; i++) makeEnemy('interceptor', i, interceptorCount, -13.5);
      for (let i = 0; i < cruiserCount; i++) makeEnemy('cruiser', i, cruiserCount, -15.5);
    };

    const pushHud = () => {
      setHud({
        score,
        wave,
        maxWaves: MAX_WAVES,
        shield: Math.max(0, Math.round(shield)),
        maxShield: 100,
        combo,
        dashReady: dashCooldown <= 0,
        enemiesLeft: enemies.length,
      });
    };

    const startNewRun = () => {
      clearEntities();
      score = 0;
      wave = 1;
      shield = 100;
      combo = 1;
      comboTimer = 0;
      fireCooldown = 0;
      dashCooldown = 0;
      dashActiveTimer = 0;
      invulnTimer = 0.8;
      hitstopTimer = 0;
      shakeIntensity = 0;
      waveDelayTimer = 0;
      playerRig.group.position.set(0, 0, 7.2);
      playerRig.group.rotation.set(0, 0, 0);
      spawnWave(1);
      setSyncedPhase('playing');
      pushHud();
      soundRef.current.waveClear();
    };

    const togglePause = () => {
      if (phaseRef.current === 'playing') {
        held.clear();
        setSyncedPhase('paused');
      } else if (phaseRef.current === 'paused') {
        setSyncedPhase('playing');
      }
    };

    engineApiRef.current = {
      startNewRun,
      togglePause,
      resumeRun: () => {
        if (phaseRef.current === 'paused') setSyncedPhase('playing');
      },
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }

      if (code === 'Escape' || code === 'KeyP') {
        if (phaseRef.current === 'playing' || phaseRef.current === 'paused') {
          togglePause();
        }
        return;
      }

      if (phaseRef.current === 'title' && (code === 'Enter' || code === 'Space')) {
        startNewRun();
        return;
      }

      if ((phaseRef.current === 'gameover' || phaseRef.current === 'victory') && code === 'Enter') {
        startNewRun();
        return;
      }

      if (!held.has(code)) {
        justPressed.add(code);
        if (code === 'Space') fireBuffer = 0.14;
        if (code === 'ShiftLeft' || code === 'ShiftRight') dashBuffer = 0.15;
      }
      held.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      held.delete(e.code);
    };

    const onWindowBlur = () => {
      held.clear();
      justPressed.clear();
      pointerDown = false;
    };

    const onPointerDown = () => {
      if (phaseRef.current === 'playing') {
        pointerDown = true;
        fireBuffer = 0.14;
      }
    };
    const onPointerUp = () => {
      pointerDown = false;
    };

    const onResize = () => {
      const w = Math.max(320, container.clientWidth || 960);
      const h = Math.max(420, container.clientHeight || 620);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('resize', onResize);

    const firePlayerVolley = () => {
      const offsets = [-0.95, 0.95];
      for (const ox of offsets) {
        const mesh = new THREE.Mesh(playerBoltGeo, playerBoltMat);
        mesh.rotation.x = Math.PI / 2;
        mesh.position.set(playerRig.group.position.x + ox, 0, playerRig.group.position.z - 0.9);
        scene.add(mesh);
        bullets.push({ mesh, vel: new THREE.Vector3(0, 0, -34), fromPlayer: true, radius: 0.35 });
      }
      fireCooldown = 0.165;
      soundRef.current.shoot();
    };

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      // Scroll starfield continuously for ambient life even on title screen
      for (let i = 0; i < starCount; i++) {
        const s = starOffsets[i];
        s.z += s.speed * dt * (phaseRef.current === 'playing' ? 1.6 : 0.7);
        if (s.z > 24) {
          s.z = -55;
          s.x = (Math.random() - 0.5) * 64;
        }
        dummy.position.set(s.x, s.y, s.z);
        dummy.updateMatrix();
        starMesh.setMatrixAt(i, dummy.matrix);
      }
      starMesh.instanceMatrix.needsUpdate = true;

      if (phaseRef.current === 'title') {
        playerRig.group.position.set(Math.sin(elapsed * 0.9) * 2.2, Math.sin(elapsed * 2.1) * 0.25, 4.2);
        playerRig.group.rotation.z = -Math.cos(elapsed * 0.9) * 0.22;
        playerRig.shieldRing.rotation.z = elapsed * 1.4;
        camera.position.set(Math.sin(elapsed * 0.35) * 3.5, 13.5, 16.2);
        camera.lookAt(0, 0, -1);
        renderer.render(scene, camera);
        justPressed.clear();
        return;
      }

      if (phaseRef.current !== 'playing') {
        renderer.render(scene, camera);
        justPressed.clear();
        return;
      }

      // Hitstop freeze frame for tactile kill impact
      if (hitstopTimer > 0) {
        hitstopTimer -= dt;
        renderer.render(scene, camera);
        return;
      }

      // Timers
      if (fireCooldown > 0) fireCooldown -= dt;
      if (dashCooldown > 0) dashCooldown -= dt;
      if (dashActiveTimer > 0) dashActiveTimer -= dt;
      if (invulnTimer > 0) invulnTimer -= dt;
      if (fireBuffer > 0) fireBuffer -= dt;
      if (dashBuffer > 0) dashBuffer -= dt;
      if (comboTimer > 0) {
        comboTimer -= dt;
        if (comboTimer <= 0) combo = 1;
      }

      // Movement vector
      let moveX = 0;
      let moveZ = 0;
      if (held.has('KeyA') || held.has('ArrowLeft')) moveX -= 1;
      if (held.has('KeyD') || held.has('ArrowRight')) moveX += 1;
      if (held.has('KeyW') || held.has('ArrowUp')) moveZ -= 1;
      if (held.has('KeyS') || held.has('ArrowDown')) moveZ += 1;

      if (moveX !== 0 && moveZ !== 0) {
        const inv = 1 / Math.SQRT2;
        moveX *= inv;
        moveZ *= inv;
      }

      // Dash trigger with input buffer
      if (dashBuffer > 0 && dashCooldown <= 0) {
        dashBuffer = 0;
        dashCooldown = 1.65;
        dashActiveTimer = 0.2;
        invulnTimer = Math.max(invulnTimer, 0.28);
        soundRef.current.dash();
        spawnBurst(playerRig.group.position, 0x00e5ff, 14);
      }

      const speed = dashActiveTimer > 0 ? 27 : 12.5;
      playerRig.group.position.x = THREE.MathUtils.clamp(
        playerRig.group.position.x + moveX * speed * dt,
        -ARENA_X,
        ARENA_X
      );
      playerRig.group.position.z = THREE.MathUtils.clamp(
        playerRig.group.position.z + moveZ * speed * dt,
        ARENA_Z_MIN + 4,
        ARENA_Z_MAX
      );

      // Bank aircraft smoothly toward velocity
      const targetBank = -moveX * 0.42;
      playerRig.group.rotation.z = THREE.MathUtils.lerp(playerRig.group.rotation.z, targetBank, Math.min(1, dt * 12));
      playerRig.thruster.scale.y = 0.8 + Math.sin(elapsed * 32) * 0.25 + (dashActiveTimer > 0 ? 0.9 : 0);
      playerRig.shieldRing.rotation.z = elapsed * 2.2;
      (playerRig.shieldRing.material as THREE.MeshBasicMaterial).opacity =
        invulnTimer > 0 ? 0.85 : 0.22 + (shield / 100) * 0.35;

      // Fire pulse cannons
      if ((held.has('Space') || pointerDown || fireBuffer > 0) && fireCooldown <= 0) {
        fireBuffer = 0;
        firePlayerVolley();
      }

      // Update enemies with visible windup telegraph before shooting
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        const targetZ = e.kind === 'cruiser' ? -6.5 : e.kind === 'interceptor' ? -3.2 : -1.5;
        if (e.group.position.z < targetZ) {
          e.group.position.z += e.speed * dt;
        } else {
          e.group.position.x += Math.sin(elapsed * (e.kind === 'interceptor' ? 2.4 : 1.5) + e.phaseOffset) * e.speed * dt;
          e.group.position.x = THREE.MathUtils.clamp(e.group.position.x, -ARENA_X + 0.8, ARENA_X - 0.8);
        }
        e.group.rotation.y += dt * 1.4;

        // Telegraph windup (glow bright white-amber for 0.32s before firing)
        e.fireTimer -= dt;
        if (e.fireTimer <= 0 && e.windupTimer <= 0) {
          e.windupTimer = 0.32;
        }
        if (e.windupTimer > 0) {
          e.windupTimer -= dt;
          e.coreMat.color.setHex(0xfef08a);
          if (e.windupTimer <= 0) {
            // Fire aimed energy orb
            const dir = new THREE.Vector3()
              .subVectors(playerRig.group.position, e.group.position)
              .setY(0)
              .normalize();
            const shots = e.kind === 'cruiser' ? [-0.22, 0, 0.22] : [0];
            for (const spreadAngle of shots) {
              const rotated = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spreadAngle);
              const mesh = new THREE.Mesh(enemyBoltGeo, enemyBoltMat);
              mesh.position.copy(e.group.position).add(new THREE.Vector3(0, 0, 0.7));
              scene.add(mesh);
              bullets.push({
                mesh,
                vel: rotated.multiplyScalar(11.5 + wave * 1.1),
                fromPlayer: false,
                radius: 0.32,
              });
            }
            e.fireTimer = e.kind === 'cruiser' ? 1.7 : e.kind === 'interceptor' ? 1.5 : 2.2 - wave * 0.12;
          }
        } else if (e.hitFlash > 0) {
          e.hitFlash -= dt;
          e.coreMat.color.setHex(0xffffff);
        } else {
          e.coreMat.color.setHex(e.baseColor);
        }
      }

      // Update bullets & collision detection
      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.mesh.position.addScaledVector(b.vel, dt);

        if (
          Math.abs(b.mesh.position.x) > 18 ||
          b.mesh.position.z < -22 ||
          b.mesh.position.z > 16
        ) {
          scene.remove(b.mesh);
          bullets.splice(i, 1);
          continue;
        }

        if (b.fromPlayer) {
          let hitEnemy = false;
          for (let j = enemies.length - 1; j >= 0; j--) {
            const e = enemies[j];
            if (b.mesh.position.distanceTo(e.group.position) < e.radius + b.radius) {
              hitEnemy = true;
              e.hp -= 1;
              e.hitFlash = 0.09;
              spawnBurst(b.mesh.position, 0x38bdf8, 6);

              if (e.hp <= 0) {
                const points = (e.kind === 'cruiser' ? 400 : e.kind === 'interceptor' ? 200 : 100) * combo;
                score += points;
                combo = Math.min(8, combo + 1);
                comboTimer = 3.2;
                hitstopTimer = 0.042;
                shakeIntensity = Math.min(0.65, shakeIntensity + (e.kind === 'cruiser' ? 0.5 : 0.25));
                spawnBurst(e.group.position, e.baseColor, e.kind === 'cruiser' ? 26 : 16);
                soundRef.current.explode();
                scene.remove(e.group);
                enemies.splice(j, 1);
              } else {
                soundRef.current.hit();
              }
              break;
            }
          }
          if (hitEnemy) {
            scene.remove(b.mesh);
            bullets.splice(i, 1);
          }
        } else {
          // Enemy bolt vs Player
          if (invulnTimer <= 0 && b.mesh.position.distanceTo(playerRig.group.position) < 1.15) {
            scene.remove(b.mesh);
            bullets.splice(i, 1);
            shield -= 20;
            combo = 1;
            invulnTimer = 0.7;
            hitstopTimer = 0.05;
            shakeIntensity = 0.7;
            spawnBurst(playerRig.group.position, 0xfb7185, 18);
            soundRef.current.damage();

            if (shield <= 0) {
              shield = 0;
              pushHud();
              setSyncedPhase('gameover');
              submitScoreRef.current({ score, wave, outcome: 'defeat' });
              return;
            }
          }
        }
      }

      // Wave progression & Victory condition
      if (enemies.length === 0) {
        if (wave >= MAX_WAVES) {
          score += shield * 10;
          pushHud();
          soundRef.current.victory();
          setSyncedPhase('victory');
          submitScoreRef.current({ score, wave, outcome: 'victory' });
          return;
        } else {
          waveDelayTimer += dt;
          if (waveDelayTimer >= 1.1) {
            waveDelayTimer = 0;
            wave += 1;
            shield = Math.min(100, shield + 15);
            spawnWave(wave);
            soundRef.current.waveClear();
            pushHud();
          }
        }
      }

      // Update pooled explosion particles
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = particles[i];
        if (!p.active) {
          dummy.position.set(0, -100, 0);
          dummy.scale.setScalar(0.001);
          dummy.updateMatrix();
          particleInst.setMatrixAt(i, dummy.matrix);
          continue;
        }
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          dummy.position.set(0, -100, 0);
          dummy.scale.setScalar(0.001);
        } else {
          p.pos.addScaledVector(p.vel, dt);
          p.vel.multiplyScalar(0.95);
          dummy.position.copy(p.pos);
          dummy.scale.setScalar(Math.max(0.05, p.life / p.maxLife));
          particleInst.setColorAt(i, p.color);
        }
        dummy.updateMatrix();
        particleInst.setMatrixAt(i, dummy.matrix);
      }
      particleInst.instanceMatrix.needsUpdate = true;
      if (particleInst.instanceColor) particleInst.instanceColor.needsUpdate = true;

      // Decaying camera shake + gentle player follow
      shakeIntensity = Math.max(0, shakeIntensity - dt * 2.6);
      const sx = (Math.random() - 0.5) * shakeIntensity;
      const sy = (Math.random() - 0.5) * shakeIntensity;
      camera.position.set(
        THREE.MathUtils.lerp(camera.position.x, playerRig.group.position.x * 0.28, dt * 4) + sx,
        baseCamPos.y + sy,
        baseCamPos.z
      );
      camera.lookAt(playerRig.group.position.x * 0.2, 0, -2.2);

      // Throttled HUD state sync (~12Hz)
      hudSyncAccum += dt;
      if (hudSyncAccum >= 0.08) {
        hudSyncAccum = 0;
        pushHud();
      }

      renderer.render(scene, camera);
      justPressed.clear();
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      clearEntities();
      starGeo.dispose();
      starMat.dispose();
      partGeo.dispose();
      partMat.dispose();
      playerBoltGeo.dispose();
      playerBoltMat.dispose();
      enemyBoltGeo.dispose();
      enemyBoltMat.dispose();
      pmrem?.dispose();
      renderer.dispose();
    };
  }, [setSyncedPhase]);

  const bestScore = highScores[0]?.score ?? 0;

  return (
    <div className="relative w-full h-[calc(100vh-7.5rem)] min-h-[540px] rounded-2xl overflow-hidden border border-slate-800/90 bg-[#040712] select-none">
      {/* Isolated WebGL 3D Canvas */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Top HUD Bar (pointer-events: none wrapper, NO backdrop-filter over WebGL!) */}
      {phase !== 'title' && (
        <div className="pointer-events-none absolute inset-x-0 top-0 p-4 flex items-start justify-between gap-4 z-10">
          <div className="flex items-center gap-5 bg-[#060B17]/90 border border-cyan-500/30 rounded-xl px-4 py-2">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400">SCORE</div>
              <div className="text-lg font-bold text-slate-50 font-mono tabular-nums">
                {hud.score.toLocaleString()}
              </div>
            </div>
            <div className="h-7 w-px bg-slate-800" />
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400">WAVE</div>
              <div className="text-lg font-bold text-cyan-300 font-mono tabular-nums">
                {hud.wave}/{hud.maxWaves}
              </div>
            </div>
            <div className="h-7 w-px bg-slate-800" />
            <div className="min-w-[116px]">
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>SHIELD</span>
                <span className="tabular-nums text-slate-200">{hud.shield}%</span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    hud.shield > 45 ? 'bg-cyan-400' : hud.shield > 20 ? 'bg-amber-400' : 'bg-rose-500'
                  }`}
                  style={{ width: `${hud.shield}%` }}
                />
              </div>
            </div>
            {hud.combo > 1 && (
              <div className="text-xs font-mono font-bold text-amber-300 tabular-nums">
                ×{hud.combo} COMBO
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <span
              className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-mono uppercase ${
                hud.dashReady
                  ? 'bg-cyan-950/90 border-cyan-500/40 text-cyan-300'
                  : 'bg-slate-900/90 border-slate-700 text-slate-500'
              }`}
            >
              {hud.dashReady ? 'DASH READY' : 'RECHARGING'}
            </span>
            <button
              type="button"
              onClick={handleToggleMute}
              className="p-2 rounded-lg bg-[#060B17]/90 border border-slate-700 text-slate-200 hover:border-cyan-400"
              aria-label={muted ? 'Unmute SFX' : 'Mute SFX'}
            >
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <button
              type="button"
              onClick={() => engineApiRef.current?.togglePause()}
              className="p-2 rounded-lg bg-[#060B17]/90 border border-slate-700 text-slate-200 hover:border-cyan-400"
              aria-label={phase === 'paused' ? 'Resume Game' : 'Pause Game'}
            >
              {phase === 'paused' ? <Play size={16} /> : <Pause size={16} />}
            </button>
          </div>
        </div>
      )}

      {/* TITLE SCREEN OVERLAY */}
      {phase === 'title' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-[#040712]/40 via-[#040712]/65 to-[#040712]/90">
          {/* Bespoke inline SVG Title Lockup */}
          <svg
            viewBox="0 0 540 120"
            className="w-full max-w-[460px] h-auto mb-5"
            aria-label="ORBITAL SENTINEL"
          >
            <defs>
              <linearGradient id="sentinelTitleGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#67e8f9" />
                <stop offset="50%" stopColor="#f8fafc" />
                <stop offset="100%" stopColor="#f59e0b" />
              </linearGradient>
            </defs>
            <polygon points="270,8 286,26 270,34 254,26" fill="#00e5ff" opacity="0.9" />
            <line x1="90" y1="26" x2="240" y2="26" stroke="#22d3ee" strokeOpacity="0.45" strokeWidth="1.5" />
            <line x1="300" y1="26" x2="450" y2="26" stroke="#f59e0b" strokeOpacity="0.45" strokeWidth="1.5" />
            <text
              x="270"
              y="76"
              textAnchor="middle"
              fill="url(#sentinelTitleGrad)"
              fontSize="44"
              fontWeight="800"
              letterSpacing="8"
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              ORBITAL SENTINEL
            </text>
            <text
              x="270"
              y="104"
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="12"
              letterSpacing="5"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              SHEIKH AI · 3D SECTOR DEFENSE
            </text>
          </svg>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => engineApiRef.current?.startNewRun()}
              className="px-8 py-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-sm tracking-wider uppercase transition-colors shadow-[0_0_28px_-6px_rgba(34,211,238,0.8)]"
            >
              Deploy Sentinel
            </button>
            <button
              type="button"
              onClick={() => setShowBoard((prev) => !prev)}
              className="inline-flex items-center gap-2 px-4 py-3.5 rounded-xl bg-[#070C18] border border-slate-700 hover:border-cyan-400 text-slate-200 text-xs font-mono uppercase"
            >
              <Trophy size={15} className="text-amber-400" />
              <span>Best: {bestScore.toLocaleString()}</span>
            </button>
            <button
              type="button"
              onClick={handleToggleMute}
              className="p-3.5 rounded-xl bg-[#070C18] border border-slate-700 hover:border-cyan-400 text-slate-200"
              aria-label="Toggle Sound"
            >
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
          </div>

          <div className="mt-6 text-xs font-mono text-slate-400 tracking-wide">
            WASD / Arrows Move · Space / Click Fire · Shift Dash · Esc Pause
          </div>

          {showBoard && (
            <div className="mt-5 w-full max-w-md rounded-2xl bg-[#070C18] border border-slate-800 p-4 text-left space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-cyan-300 flex items-center justify-between">
                <span>Top Command Scores</span>
                <span className="text-slate-500">{playerName}</span>
              </div>
              {highScores.length === 0 ? (
                <div className="text-xs text-slate-500 py-2">Complete a sortie to record your first high score.</div>
              ) : (
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {highScores.slice(0, 6).map((s, idx) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-[#050811] border border-slate-800/80 font-mono"
                    >
                      <span className="text-slate-300">
                        #{idx + 1} {s.playerName}
                      </span>
                      <span className="text-cyan-300 tabular-nums">
                        {s.score.toLocaleString()} · W{s.wave}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* PAUSE / VICTORY / GAME OVER MODAL */}
      {(phase === 'paused' || phase === 'gameover' || phase === 'victory') && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[#040712]/80">
          <div className="w-full max-w-sm rounded-2xl bg-[#070C18] border border-cyan-500/35 p-6 text-center space-y-4">
            <div
              className={`text-xs font-mono uppercase tracking-[0.22em] ${
                phase === 'victory'
                  ? 'text-emerald-400'
                  : phase === 'gameover'
                  ? 'text-rose-400'
                  : 'text-cyan-300'
              }`}
            >
              {phase === 'victory'
                ? 'All 5 Waves Cleared'
                : phase === 'gameover'
                ? 'Shields Depleted'
                : 'Sortie Paused'}
            </div>
            <h2 className="text-2xl font-bold text-slate-50">
              {phase === 'victory' ? 'Sector Secured' : phase === 'gameover' ? 'Mission Failed' : 'Paused'}
            </h2>
            <div className="grid grid-cols-2 gap-2 text-left">
              <div className="rounded-xl bg-[#050811] border border-slate-800 p-3">
                <div className="text-[10px] font-mono text-slate-400">FINAL SCORE</div>
                <div className="text-lg font-bold text-cyan-300 font-mono tabular-nums">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl bg-[#050811] border border-slate-800 p-3">
                <div className="text-[10px] font-mono text-slate-400">WAVE REACHED</div>
                <div className="text-lg font-bold text-slate-100 font-mono tabular-nums">
                  {hud.wave} / {hud.maxWaves}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              {phase === 'paused' ? (
                <button
                  type="button"
                  onClick={() => engineApiRef.current?.resumeRun()}
                  className="flex-1 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs uppercase flex items-center justify-center gap-1.5"
                >
                  <Play size={14} />
                  <span>Resume</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => engineApiRef.current?.startNewRun()}
                  className="flex-1 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs uppercase flex items-center justify-center gap-1.5"
                >
                  <RotateCcw size={14} />
                  <span>Play Again</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSyncedPhase('title')}
                className="px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400 text-slate-200 text-xs font-mono uppercase"
              >
                Title
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

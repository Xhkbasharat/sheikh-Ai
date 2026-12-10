import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getMoodMeta } from '../config/themes';
import { audioService } from '../services/audio';
import { getCachedMasterControlState } from '../services/masterControlApi';
import type { AIExpressionMood, AIOrbState, AvatarConfig } from '../types/database';
import { buildCartoonRobotRig, CartoonRobotRig } from './three/AvatarCharacterBuilder';
import { buildHolographicEnvironment, HolographicEnvironmentRig } from './three/AvatarEnvironmentBuilder';
import { AIOrbStaticFallback } from './AIOrbStaticFallback';

interface AIOrbProps {
  state: AIOrbState;
  mood?: AIExpressionMood;
  audioLevel?: number;
  frequencyData?: Uint8Array | null;
  executionProgress?: number;
  avatarConfig?: Partial<AvatarConfig>;
  onOrbClick?: () => void;
  size?: number;
  className?: string;
  showStatusLabel?: boolean;
  waveTrigger?: number;
}

function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = String(
      (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || ''
    ).toLowerCase();
    return (
      rendererStr.includes('swiftshader') ||
      rendererStr.includes('llvmpipe') ||
      rendererStr.includes('softpipe') ||
      rendererStr.includes('software') ||
      rendererStr.includes('microsoft basic render driver')
    );
  } catch {
    return false;
  }
}

export const AIOrb: React.FC<AIOrbProps> = ({
  state = 'idle',
  mood = 'confident',
  audioLevel = 0,
  frequencyData = null,
  executionProgress,
  avatarConfig,
  onOrbClick,
  size = 280,
  className = '',
  showStatusLabel = true,
  waveTrigger = 0,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [globalAvatarConfig, setGlobalAvatarConfig] = useState<Partial<AvatarConfig>>(() =>
    getCachedMasterControlState().avatar
  );

  useEffect(() => {
    const onMcUpdate = () => {
      setGlobalAvatarConfig(getCachedMasterControlState().avatar);
    };
    window.addEventListener('sheikh-master-control-updated', onMcUpdate);
    return () => window.removeEventListener('sheikh-master-control-updated', onMcUpdate);
  }, []);

  const resolvedConfig = avatarConfig || globalAvatarConfig;
  const effectiveState: AIOrbState = resolvedConfig?.forcedState || state;

  const stateRef = useRef<AIOrbState>(effectiveState);
  const moodRef = useRef<AIExpressionMood>(mood);
  const levelRef = useRef<number>(audioLevel);
  const freqRef = useRef<Uint8Array | null>(frequencyData);
  const progressRef = useRef<number | undefined>(executionProgress);
  const configRef = useRef<Partial<AvatarConfig> | undefined>(resolvedConfig);
  const pointerTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const clickWaveRef = useRef<number>(0);
  const handWaveTimerRef = useRef<number>(2.1); // Gentle welcome wave on initial load

  useEffect(() => {
    if (waveTrigger > 0) {
      handWaveTimerRef.current = 2.4;
      clickWaveRef.current = 0.85;
    }
  }, [waveTrigger]);

  useEffect(() => {
    stateRef.current = effectiveState;
  }, [effectiveState]);

  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  useEffect(() => {
    levelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    freqRef.current = frequencyData;
  }, [frequencyData]);

  useEffect(() => {
    progressRef.current = executionProgress;
  }, [executionProgress]);

  useEffect(() => {
    configRef.current = resolvedConfig;
  }, [resolvedConfig]);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const robotRef = useRef<CartoonRobotRig | null>(null);
  const holoEnvRef = useRef<HolographicEnvironmentRig | null>(null);
  const isSoftwareGlRef = useRef<boolean>(false);

  const robotStructuralKey = `${resolvedConfig?.characterStyle || 'cartoon_chibi'}_${resolvedConfig?.chassisFinish || 'black_titanium'}_${resolvedConfig?.faceStyle || 'classic_cute'}_${resolvedConfig?.accessory || 'none'}_${resolvedConfig?.qualityPreset || 'auto'}_${resolvedConfig?.customChassisHex || ''}`;
  const envStructuralKey = `${resolvedConfig?.ringCount ?? 3}_${resolvedConfig?.qualityPreset || 'auto'}`;

  // Hot-swap character geometry when character customization changes (without rebuilding WebGLRenderer or environment)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (robotRef.current) {
      scene.remove(robotRef.current.root);
      robotRef.current.dispose();
    }

    const nextRobot = buildCartoonRobotRig(configRef.current, isSoftwareGlRef.current);
    nextRobot.root.position.set(0, -0.02, 0);
    scene.add(nextRobot.root);
    robotRef.current = nextRobot;
  }, [robotStructuralKey]);

  // Hot-swap holographic environment only when ring count or quality preset changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (holoEnvRef.current) {
      scene.remove(holoEnvRef.current.envGroup);
      holoEnvRef.current.dispose();
    }

    const nextEnv = buildHolographicEnvironment(isSoftwareGlRef.current, configRef.current);
    scene.add(nextEnv.envGroup);
    holoEnvRef.current = nextEnv;
  }, [envStructuralKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || webglUnavailable) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const glContext = renderer.getContext();
    if (!glContext) {
      renderer.dispose();
      setWebglUnavailable(true);
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL(glContext);
    isSoftwareGlRef.current = isSoftwareGl;
    const qualityPreset = configRef.current?.qualityPreset || 'auto';
    const dpr = isSoftwareGl || qualityPreset === 'battery_saver' ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(size, size, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
    camera.position.set(0, 0.08, 5.15);
    camera.lookAt(0, -0.14, 0);

    let pmremGenerator: THREE.PMREMGenerator | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    if (!isSoftwareGl && qualityPreset !== 'battery_saver') {
      pmremGenerator = new THREE.PMREMGenerator(renderer);
      pmremGenerator.compileEquirectangularShader();
      const roomEnv = new RoomEnvironment();
      envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      scene.environmentIntensity = 0.9;
      roomEnv.dispose();
    }

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x050b18, isSoftwareGl ? 1.35 : 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, isSoftwareGl ? 2.35 : 1.9);
    keyLight.position.set(2.4, 3.2, 3.6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x00e5ff, 2.2);
    rimLight.position.set(-2.6, 1.4, -2.5);
    scene.add(rimLight);

    const underGlowLight = new THREE.PointLight(0x00e5ff, 2.4, 6.0);
    underGlowLight.position.set(0, -1.15, 0.85);
    scene.add(underGlowLight);

    const initialRobot: CartoonRobotRig = buildCartoonRobotRig(configRef.current, isSoftwareGl);
    initialRobot.root.position.set(0, -0.02, 0);
    scene.add(initialRobot.root);
    robotRef.current = initialRobot;

    const initialHoloEnv: HolographicEnvironmentRig = buildHolographicEnvironment(isSoftwareGl, configRef.current);
    scene.add(initialHoloEnv.envGroup);
    holoEnvRef.current = initialHoloEnv;

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);

    const targetGlowColor = new THREE.Color(configRef.current?.eyeColor || '#00e5ff');
    const secondaryGlowColor = new THREE.Color('#3b82f6');
    const currentGlowColor = new THREE.Color(configRef.current?.eyeColor || '#00e5ff');
    const currentSecColor = new THREE.Color('#3b82f6');

    let smoothedLevel = 0;
    let clockElapsed = 0;
    let lastTime = performance.now();
    let blinkTimer = 2.6;
    let blinkAmount = 0;
    let wavePhase = 0;
    let isDisposed = false;
    let rafId = 0;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const afterDraw = (fn: () => void) => {
      if (isDisposed) return;
      if (!isSoftwareGl && qualityPreset !== 'battery_saver') {
        rafId = requestAnimationFrame(fn);
      } else {
        timeoutId = setTimeout(() => {
          if (!isDisposed) rafId = requestAnimationFrame(fn);
        }, isSoftwareGl ? 100 : 42);
      }
    };

    const tick = () => {
      if (isDisposed || !renderer) return;
      const robot = robotRef.current;
      const holoEnv = holoEnvRef.current;
      if (!robot || !holoEnv) {
        afterDraw(tick);
        return;
      }

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const cfg = configRef.current;
      const userSpeed = Math.max(0.3, Math.min(2.5, cfg?.animationSpeed ?? 1.0));
      const userIntensity = Math.max(0.2, Math.min(1.5, cfg?.animationIntensity ?? 1.0));

      const reducedFromApp =
        typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'true';
      const prefersReducedMotion =
        reducedFromApp ||
        (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

      const motionScale = (prefersReducedMotion ? 0.15 : 1.0) * userSpeed;
      const curState = stateRef.current;
      const curMood = moodRef.current;
      const moodMeta = getMoodMeta(curMood);

      const stateSpeedFactor =
        curState === 'thinking' || curState === 'working' || curState === 'executing'
          ? 1.55
          : curState === 'celebrating' || curState === 'excited'
          ? 1.75
          : curState === 'sleeping'
          ? 0.35
          : moodMeta.pulseSpeed;

      clockElapsed += dt * stateSpeedFactor * motionScale;

      // Dynamic visibility toggles without rebuilding
      holoEnv.particleSystem.visible = cfg?.showParticles !== false;
      holoEnv.holoPanelGroup.visible = cfg?.showHoloPanels !== false;
      holoEnv.energyWaveMesh.visible = cfg?.showEnergyWaves !== false;

      // Audio smoothing + natural cadence fallback when speaking without analyser spectrum
      const rawLevel = Math.max(0, Math.min(1, levelRef.current || 0));
      const speechSyntheticFallback =
        curState === 'speaking' && rawLevel < 0.04
          ? 0.22 + 0.32 * Math.abs(Math.sin(now * 0.011) * Math.cos(now * 0.0047))
          : 0;
      const effectiveAudioTarget = Math.max(rawLevel, speechSyntheticFallback);
      smoothedLevel = THREE.MathUtils.damp(smoothedLevel, effectiveAudioTarget, 14, dt);

      // Color selection: Error/Disconnected amber-red, Custom Eye Color override, or Mood color
      const customEyeHex = cfg?.eyeColor;
      if (curState === 'error' || curState === 'disconnected') {
        targetGlowColor.set(curState === 'error' ? '#f43f5e' : '#f59e0b');
        secondaryGlowColor.set('#d97706');
      } else if (curState === 'sleeping') {
        targetGlowColor.set(customEyeHex || '#60a5fa');
        secondaryGlowColor.set('#1e3a8a');
      } else if (curState === 'celebrating') {
        targetGlowColor.set(customEyeHex && customEyeHex !== '#00E5FF' ? customEyeHex : '#10b981');
        secondaryGlowColor.set('#facc15');
      } else if (customEyeHex) {
        targetGlowColor.set(customEyeHex);
        secondaryGlowColor.set('#3b82f6');
      } else if (curMood === 'excited' || curMood === 'celebratory') {
        targetGlowColor.set('#38bdf8');
        secondaryGlowColor.set('#22d3ee');
      } else {
        targetGlowColor.set('#00e5ff');
        secondaryGlowColor.set('#3b82f6');
      }

      currentGlowColor.lerp(targetGlowColor, Math.min(1, dt * 6));
      currentSecColor.lerp(secondaryGlowColor, Math.min(1, dt * 6));

      robot.eyeLeftMat.emissive.copy(currentGlowColor);
      robot.eyeRightMat.emissive.copy(currentGlowColor);
      robot.eyeLeftMat.color.copy(currentGlowColor);
      robot.eyeRightMat.color.copy(currentGlowColor);
      robot.eyeLeftGlowMat.color.copy(currentGlowColor);
      robot.eyeRightGlowMat.color.copy(currentGlowColor);
      robot.browLeftMat.emissive.copy(currentGlowColor);
      robot.browRightMat.emissive.copy(currentGlowColor);
      robot.chestCoreMat.emissive.copy(currentGlowColor);
      robot.crownJewelMat.emissive.copy(currentGlowColor);
      robot.earRingLeftMat.emissive.copy(currentGlowColor);
      robot.earRingRightMat.emissive.copy(currentGlowColor);
      robot.smileArcMat.emissive.copy(currentGlowColor);
      holoEnv.orbitalMatPrimary.emissive.copy(currentGlowColor);
      holoEnv.orbitalMatSecondary.emissive.copy(currentSecColor);
      holoEnv.platformGlowMat.color.copy(currentGlowColor);
      holoEnv.platformRingMat.emissive.copy(currentGlowColor);
      holoEnv.outerRimMat.color.copy(currentGlowColor);
      holoEnv.holoPanelMat.color.copy(currentGlowColor);
      holoEnv.energyWaveMat.color.copy(currentGlowColor);
      holoEnv.particleMat.color.copy(currentGlowColor);
      underGlowLight.color.copy(currentGlowColor);
      rimLight.color.copy(currentGlowColor);

      // -----------------------------------------------------------------------
      // Character Motion & All 13 Animation States
      // -----------------------------------------------------------------------
      const isExcited =
        curState === 'excited' ||
        curState === 'celebrating' ||
        curMood === 'excited' ||
        curMood === 'celebratory';
      const isHappy = isExcited || curState === 'happy' || curMood === 'happy';
      const isSerious = curState === 'serious' || curMood === 'serious' || curMood === 'concerned';
      const isCurious = curState === 'curious' || curMood === 'curious';
      const isEmpathetic = curState === 'empathetic' || curMood === 'empathetic';
      const isThinkingOrWorking =
        curState === 'thinking' || curState === 'working' || curState === 'executing' || curState === 'high_compute';
      const isSleeping = curState === 'sleeping';
      const isError = curState === 'error' || curState === 'disconnected';

      // Click burst recoil
      if (clickWaveRef.current > 0) {
        clickWaveRef.current = Math.max(0, clickWaveRef.current - dt * 1.8);
      }

      const floatAmp = isSleeping
        ? 0.015
        : isError
        ? 0.01
        : isExcited
        ? 0.07 * userIntensity
        : 0.042 * userIntensity;
      const floatY =
        Math.sin(clockElapsed * (isExcited ? 3.2 : 1.7)) * floatAmp +
        (clickWaveRef.current > 0 ? Math.sin(clickWaveRef.current * Math.PI) * 0.09 : 0);
      const listeningLeanZ = curState === 'listening' ? 0.09 : 0;
      robot.root.position.y = THREE.MathUtils.damp(robot.root.position.y, -0.02 + floatY, 7, dt);
      robot.root.position.z = THREE.MathUtils.damp(robot.root.position.z, listeningLeanZ, 6, dt);

      // Head rotation (pointer parallax + 13 state gestures)
      const ptrX = pointerTargetRef.current.x;
      const ptrY = pointerTargetRef.current.y;
      let targetYaw = ptrX * 0.28 + Math.sin(clockElapsed * 0.65) * 0.07 * userIntensity;
      let targetPitch = -ptrY * 0.16 + Math.sin(clockElapsed * 1.1) * 0.03 * userIntensity;
      let targetRoll = 0;

      if (curState === 'listening') {
        targetPitch -= 0.06;
        targetRoll = 0.09;
      } else if (isThinkingOrWorking) {
        targetYaw = Math.sin(clockElapsed * 1.7) * 0.2 * userIntensity + ptrX * 0.16;
        targetPitch = -0.09 + Math.cos(clockElapsed * 1.3) * 0.04;
        targetRoll = -0.08;
      } else if (curState === 'curious') {
        targetRoll = 0.17;
        targetPitch = -0.06;
      } else if (isEmpathetic) {
        targetRoll = -0.1;
        targetPitch = 0.05;
      } else if (curState === 'celebrating') {
        targetYaw = Math.sin(clockElapsed * 4.5) * 0.22;
        targetPitch = -0.1 + Math.abs(Math.sin(clockElapsed * 5.0)) * -0.08;
      } else if (curState === 'speaking') {
        targetPitch += Math.sin(now * 0.008 * userSpeed) * smoothedLevel * 0.12;
        targetRoll = Math.sin(now * 0.0035 * userSpeed) * 0.04;
      } else if (isSleeping) {
        targetPitch = 0.22 + Math.sin(clockElapsed * 0.8) * 0.03;
        targetYaw = 0;
      } else if (isError) {
        targetPitch = 0.14;
        targetYaw = curState === 'error' ? Math.sin(now * 0.028) * 0.08 : 0;
      }

      robot.headGroup.rotation.y = THREE.MathUtils.damp(robot.headGroup.rotation.y, targetYaw, 6, dt);
      robot.headGroup.rotation.x = THREE.MathUtils.damp(robot.headGroup.rotation.x, targetPitch, 6, dt);
      robot.headGroup.rotation.z = THREE.MathUtils.damp(robot.headGroup.rotation.z, targetRoll, 6, dt);

      // Natural blinking timer
      blinkTimer -= dt * userSpeed;
      if (blinkTimer <= 0 && !prefersReducedMotion && !isError && !isSleeping) {
        blinkAmount = 1;
        blinkTimer = 2.4 + Math.random() * 2.8;
      }
      blinkAmount = Math.max(0, blinkAmount - dt * 9.5);
      const blinkScale = blinkAmount > 0 ? 1 - Math.sin(blinkAmount * Math.PI) * 0.88 : 1;

      // Eye dimensions & glow intensity
      let eyeScaleY = 1.0;
      let eyeScaleX = 1.0;
      let eyeIntensity = 1.85;
      if (isSleeping) {
        eyeScaleY = 0.12;
        eyeScaleX = 1.1;
        eyeIntensity = 0.45;
      } else if (isError) {
        eyeScaleY = 0.28;
        eyeIntensity = 0.75;
      } else if (curState === 'listening') {
        eyeScaleY = 1.14;
        eyeScaleX = 1.08;
        eyeIntensity = 2.6 + smoothedLevel * 1.2;
      } else if (isThinkingOrWorking) {
        eyeScaleY = 0.92 + Math.sin(clockElapsed * 5.0) * 0.1;
        eyeIntensity = 2.25 + Math.sin(clockElapsed * 5.0) * 0.45;
      } else if (isExcited) {
        eyeScaleY = 1.18;
        eyeScaleX = 1.08;
        eyeIntensity = 2.85;
      } else if (isHappy) {
        eyeScaleY = 0.72;
        eyeScaleX = 1.15;
        eyeIntensity = 2.25;
      } else if (isCurious) {
        eyeScaleY = 1.08;
        eyeScaleX = 1.04;
        eyeIntensity = 2.15;
      } else if (isSerious) {
        eyeScaleY = 0.62;
        eyeScaleX = 1.04;
        eyeIntensity = 1.55;
      }

      const finalEyeScaleY = Math.max(0.08, eyeScaleY * blinkScale);
      robot.eyeLeftGroup.scale.x = THREE.MathUtils.damp(robot.eyeLeftGroup.scale.x, eyeScaleX, 12, dt);
      robot.eyeLeftGroup.scale.y = THREE.MathUtils.damp(robot.eyeLeftGroup.scale.y, finalEyeScaleY, 18, dt);
      robot.eyeRightGroup.scale.x = THREE.MathUtils.damp(robot.eyeRightGroup.scale.x, eyeScaleX, 12, dt);
      robot.eyeRightGroup.scale.y = THREE.MathUtils.damp(robot.eyeRightGroup.scale.y, finalEyeScaleY, 18, dt);

      robot.eyeLeftMat.emissiveIntensity = eyeIntensity;
      robot.eyeRightMat.emissiveIntensity = eyeIntensity;
      robot.eyeLeftGlowMat.opacity = isSleeping || isError ? 0.1 : 0.28 + (eyeIntensity - 1.5) * 0.14;
      robot.eyeRightGlowMat.opacity = robot.eyeLeftGlowMat.opacity;

      // Expressive Brows
      const targetBrowTilt = isSerious || isError ? -0.24 : isHappy ? 0.18 : isCurious ? 0.16 : isEmpathetic ? 0.12 : 0.04;
      const targetBrowY = isSerious || isError ? 0.132 : isHappy ? 0.168 : 0.155;
      robot.browLeft.rotation.z = THREE.MathUtils.damp(robot.browLeft.rotation.z, targetBrowTilt, 10, dt);
      robot.browRight.rotation.z = THREE.MathUtils.damp(
        robot.browRight.rotation.z,
        isCurious ? -0.05 : -targetBrowTilt,
        10,
        dt
      );
      robot.browLeft.position.y = THREE.MathUtils.damp(robot.browLeft.position.y, targetBrowY, 10, dt);
      robot.browRight.position.y = THREE.MathUtils.damp(robot.browRight.position.y, targetBrowY, 10, dt);

      // Animated Mouth
      const isSpeaking = curState === 'speaking';
      robot.smileArcMat.opacity = THREE.MathUtils.damp(
        robot.smileArcMat.opacity,
        isSpeaking ? 0 : isSleeping ? 0.35 : 0.92,
        14,
        dt
      );
      robot.smileArcMesh.scale.y = isSerious || isError ? -0.35 : isHappy ? 1.3 : 0.85;
      robot.smileArcMesh.scale.x = isHappy ? 1.12 : 1.0;

      const freq = freqRef.current;
      robot.mouthBars.forEach((bar, i) => {
        const barMat = robot.mouthBarMats[i];
        barMat.emissive.copy(currentGlowColor);
        barMat.opacity = THREE.MathUtils.damp(barMat.opacity, isSpeaking ? 0.95 : 0, 16, dt);

        if (isSpeaking) {
          let bandAmp = smoothedLevel;
          if (freq && freq.length > 4) {
            const binIdx = Math.min(freq.length - 1, 2 + i * 5);
            bandAmp = Math.max(smoothedLevel * 0.45, (freq[binIdx] || 0) / 255);
          } else {
            bandAmp = smoothedLevel * (0.65 + 0.35 * Math.abs(Math.sin(now * 0.015 + i * 1.1)));
          }
          const barScaleY = 0.45 + bandAmp * (i === 2 ? 2.4 : i === 1 || i === 3 ? 2.0 : 1.5);
          bar.scale.y = THREE.MathUtils.damp(bar.scale.y, barScaleY, 20, dt);
        } else {
          bar.scale.y = 0.4;
        }
      });

      // Eye pupil gaze micro-tracking toward user cursor
      const gazeOffsetX = THREE.MathUtils.clamp(ptrX * 0.022, -0.024, 0.024);
      const gazeOffsetY = THREE.MathUtils.clamp(-ptrY * 0.016, -0.018, 0.018);
      robot.eyeLeftIrisGroup.position.x = THREE.MathUtils.damp(robot.eyeLeftIrisGroup.position.x, gazeOffsetX, 12, dt);
      robot.eyeLeftIrisGroup.position.y = THREE.MathUtils.damp(robot.eyeLeftIrisGroup.position.y, gazeOffsetY, 12, dt);
      robot.eyeRightIrisGroup.position.x = THREE.MathUtils.damp(robot.eyeRightIrisGroup.position.x, gazeOffsetX, 12, dt);
      robot.eyeRightIrisGroup.position.y = THREE.MathUtils.damp(robot.eyeRightIrisGroup.position.y, gazeOffsetY, 12, dt);

      // Subtle holographic cheek glow on happy / excited / celebrating
      const targetCheekOpacity = isHappy || handWaveTimerRef.current > 0 ? 0.32 : isEmpathetic ? 0.2 : 0.0;
      robot.cheekLeftMat.color.copy(currentGlowColor);
      robot.cheekRightMat.color.copy(currentGlowColor);
      robot.cheekLeftMat.opacity = THREE.MathUtils.damp(robot.cheekLeftMat.opacity, targetCheekOpacity, 8, dt);
      robot.cheekRightMat.opacity = robot.cheekLeftMat.opacity;

      // Articulated Left & Right Robotic Arm & Hand Gestures
      if (handWaveTimerRef.current > 0) {
        handWaveTimerRef.current = Math.max(0, handWaveTimerRef.current - dt);
      }
      const isWaving = handWaveTimerRef.current > 0 && !isSleeping && !isError;

      // Subtle chest breathing expansion
      const breathScale = 1 + Math.sin(clockElapsed * 1.9) * 0.022 * userIntensity;
      robot.bustGroup.scale.set(breathScale, 1 + (breathScale - 1) * 0.6, breathScale);

      let lArmZ = -0.14 - Math.sin(clockElapsed * 1.5) * 0.05 * userIntensity;
      let lArmX = 0.06 + Math.cos(clockElapsed * 1.2) * 0.04;
      let lForeX = -0.22;
      let rArmZ = 0.14 + Math.sin(clockElapsed * 1.5 + 0.5) * 0.05 * userIntensity;
      let rArmX = 0.06 + Math.cos(clockElapsed * 1.2 + 0.5) * 0.04;
      let rForeX = -0.22;
      let rForeZ = 0;

      if (isWaving) {
        rArmZ = 2.05;
        rArmX = -0.35;
        rForeX = -0.4;
        rForeZ = Math.sin(now * 0.015) * 0.42;
        lArmZ = -0.24;
        lArmX = -0.1;
      } else if (curState === 'celebrating' || isExcited) {
        lArmZ = -2.2 + Math.sin(clockElapsed * 5.2) * 0.22;
        rArmZ = 2.2 - Math.sin(clockElapsed * 5.2) * 0.22;
        lArmX = -0.35;
        rArmX = -0.35;
        lForeX = -0.45;
        rForeX = -0.45;
      } else if (isThinkingOrWorking) {
        // Thoughtful gesture: right hand near visor/chin, left arm poised
        rArmZ = 0.72;
        rArmX = -0.95;
        rForeX = -1.15;
        lArmZ = -0.28;
        lArmX = -0.25 + Math.sin(clockElapsed * 2.0) * 0.08;
        lForeX = -0.45;
      } else if (curState === 'listening') {
        lArmZ = -0.42;
        rArmZ = 0.42;
        lArmX = -0.48 - smoothedLevel * 0.2;
        rArmX = -0.48 - smoothedLevel * 0.2;
        lForeX = -0.55;
        rForeX = -0.55;
      } else if (curState === 'speaking') {
        const gesturePulse = smoothedLevel * 0.65;
        lArmZ = -0.34 - Math.sin(now * 0.0055) * 0.18 - gesturePulse * 0.35;
        rArmZ = 0.34 + Math.cos(now * 0.0062) * 0.18 + gesturePulse * 0.35;
        lArmX = -0.42 - gesturePulse * 0.4;
        rArmX = -0.42 - gesturePulse * 0.4;
        lForeX = -0.62 - Math.sin(now * 0.008) * 0.25;
        rForeX = -0.62 + Math.sin(now * 0.008) * 0.25;
      } else if (isSleeping) {
        lArmZ = -0.05;
        rArmZ = 0.05;
        lArmX = 0.14;
        rArmX = 0.14;
        lForeX = -0.1;
        rForeX = -0.1;
      } else if (isSerious || isError) {
        lArmZ = -0.22;
        rArmZ = 0.22;
        lArmX = -0.3;
        rArmX = -0.3;
        lForeX = -0.7;
        rForeX = -0.7;
      }

      robot.leftArmGroup.rotation.z = THREE.MathUtils.damp(robot.leftArmGroup.rotation.z, lArmZ, 8, dt);
      robot.leftArmGroup.rotation.x = THREE.MathUtils.damp(robot.leftArmGroup.rotation.x, lArmX, 8, dt);
      robot.leftForearmGroup.rotation.x = THREE.MathUtils.damp(robot.leftForearmGroup.rotation.x, lForeX, 10, dt);
      robot.rightArmGroup.rotation.z = THREE.MathUtils.damp(robot.rightArmGroup.rotation.z, rArmZ, 8, dt);
      robot.rightArmGroup.rotation.x = THREE.MathUtils.damp(robot.rightArmGroup.rotation.x, rArmX, 8, dt);
      robot.rightForearmGroup.rotation.x = THREE.MathUtils.damp(robot.rightForearmGroup.rotation.x, rForeX, 10, dt);
      robot.rightForearmGroup.rotation.z = THREE.MathUtils.damp(robot.rightForearmGroup.rotation.z, rForeZ, 12, dt);

      // Ear Antennas responsive perk
      const antTargetZ = curState === 'listening' ? 0.26 : isExcited ? 0.26 : isSleeping ? 0.08 : 0.16;
      const antWiggle = Math.sin(clockElapsed * 2.4) * 0.04 * userIntensity;
      robot.antennaLeftGroup.rotation.z = THREE.MathUtils.damp(robot.antennaLeftGroup.rotation.z, antTargetZ + antWiggle, 8, dt);
      robot.antennaRightGroup.rotation.z = THREE.MathUtils.damp(robot.antennaRightGroup.rotation.z, -antTargetZ - antWiggle, 8, dt);

      // Chest core & under-light pulse
      const corePulse = 1.35 + Math.sin(clockElapsed * 2.6) * 0.35 + smoothedLevel * 0.9;
      robot.chestCoreMat.emissiveIntensity = isSleeping || isError ? 0.4 : corePulse;
      underGlowLight.intensity = isSleeping || isError ? 0.85 : 2.1 + Math.sin(clockElapsed * 2.2) * 0.4 + smoothedLevel * 1.1;

      // Holographic Environment Animation
      const ringSpeed =
        isSleeping || isError
          ? 0.14
          : isThinkingOrWorking
          ? 1.95
          : curState === 'speaking' || curState === 'listening'
          ? 1.25
          : isExcited
          ? 1.6
          : 0.6;

      holoEnv.orbitalRing1.rotation.z += dt * 0.65 * ringSpeed * motionScale;
      holoEnv.orbitalRing1.rotation.y += dt * 0.22 * ringSpeed * motionScale;
      holoEnv.orbitalRing2.rotation.z -= dt * 0.85 * ringSpeed * motionScale;
      holoEnv.orbitalRing2.rotation.x += dt * 0.18 * ringSpeed * motionScale;
      holoEnv.orbitalRing3.rotation.z += dt * 0.48 * ringSpeed * motionScale;

      if (holoEnv.holoPanelGroup.visible) {
        holoEnv.holoPanelGroup.position.y = -0.02 + Math.sin(clockElapsed * 1.3) * 0.05 * userIntensity;
        holoEnv.holoPanelMat.opacity = isSleeping ? 0.15 : 0.34 + Math.sin(clockElapsed * 2.1) * 0.08;
      }

      if (holoEnv.energyWaveMesh.visible) {
        const waveActive = isSpeaking || isExcited || clickWaveRef.current > 0;
        if (waveActive) {
          wavePhase = (wavePhase + dt * 1.45 * userSpeed) % 1;
          const s = 0.85 + wavePhase * 0.72;
          holoEnv.energyWaveMesh.scale.setScalar(s);
          holoEnv.energyWaveMat.opacity = (1 - wavePhase) * 0.52;
        } else {
          holoEnv.energyWaveMat.opacity = THREE.MathUtils.damp(holoEnv.energyWaveMat.opacity, 0, 8, dt);
        }
      }

      const sphereScaleTarget =
        curState === 'listening' || curState === 'speaking' ? 1.0 + smoothedLevel * 0.045 : 1.0;
      holoEnv.outerSphereMesh.scale.setScalar(
        THREE.MathUtils.damp(holoEnv.outerSphereMesh.scale.x, sphereScaleTarget, 10, dt)
      );

      if (holoEnv.particleSystem.visible) {
        const posAttr = holoEnv.particleSystem.geometry.attributes.position as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const basePos = holoEnv.particleBasePositions;
        const seeds = holoEnv.particleSeeds;
        const pCount = arr.length / 3;
        const pSpeed = isThinkingOrWorking || isExcited ? 1.9 : 0.85;

        for (let i = 0; i < pCount; i++) {
          const s = seeds[i * 3] * pSpeed;
          const ph = seeds[i * 3 + 1];
          const drift = seeds[i * 3 + 2];
          const t = clockElapsed * s + ph;
          const bx = basePos[i * 3];
          const by = basePos[i * 3 + 1];
          const bz = basePos[i * 3 + 2];

          const cosA = Math.cos(t * 0.32 * drift);
          const sinA = Math.sin(t * 0.32 * drift);
          arr[i * 3] = bx * cosA - bz * sinA;
          arr[i * 3 + 1] = by + Math.sin(t * 1.1) * 0.08 * userIntensity;
          arr[i * 3 + 2] = bx * sinA + bz * cosA;
        }
        posAttr.needsUpdate = true;
      }

      holoEnv.platformGroup.rotation.y += dt * 0.25 * motionScale;
      holoEnv.platformGlowMat.opacity = isSleeping || isError ? 0.35 : 0.72 + Math.sin(clockElapsed * 2.0) * 0.12;

      renderer.render(scene, camera);
      afterDraw(tick);
    };

    tick();

    const handleWindowPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const nx = (e.clientX - cx) / Math.max(window.innerWidth * 0.45, rect.width);
      const ny = (e.clientY - cy) / Math.max(window.innerHeight * 0.45, rect.height);
      pointerTargetRef.current.x = Math.max(-1, Math.min(1, nx));
      pointerTargetRef.current.y = Math.max(-1, Math.min(1, ny));
    };
    const handleWindowPointerLeave = () => {
      pointerTargetRef.current.x = 0;
      pointerTargetRef.current.y = 0;
    };

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });
    window.addEventListener('pointerleave', handleWindowPointerLeave);

    const resizeObserver = new ResizeObserver((entries) => {
      if (!renderer || isDisposed) return;
      for (const entry of entries) {
        const w = Math.max(120, Math.round(entry.contentRect.width));
        const h = Math.max(120, Math.round(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    return () => {
      isDisposed = true;
      cancelAnimationFrame(rafId);
      if (timeoutId) clearTimeout(timeoutId);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerleave', handleWindowPointerLeave);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      robotRef.current?.dispose();
      holoEnvRef.current?.dispose();
      robotRef.current = null;
      holoEnvRef.current = null;
      sceneRef.current = null;
      envTarget?.dispose();
      pmremGenerator?.dispose();
      renderer?.dispose();
    };
  }, [size, webglUnavailable]);

  const moodMeta = getMoodMeta(mood);

  const getStateMeta = () => {
    switch (effectiveState) {
      case 'listening':
        return { label: 'LISTENING', sub: `Voice Active · ${moodMeta.label}` };
      case 'thinking':
        return { label: 'THINKING', sub: `Planning & Reasoning · ${moodMeta.label}` };
      case 'speaking':
        return { label: 'SPEAKING', sub: `Expressive Speech · ${moodMeta.label}` };
      case 'happy':
        return { label: 'HAPPY', sub: 'Warm & Engaging Presence' };
      case 'curious':
        return { label: 'CURIOUS', sub: 'Exploring Signals & Ideas' };
      case 'serious':
        return { label: 'SERIOUS', sub: 'High-Precision Focus Mode' };
      case 'excited':
        return { label: 'EXCITED', sub: 'High-Energy Breakthrough Pulse' };
      case 'empathetic':
        return { label: 'EMPATHETIC', sub: 'Supportive Companion Mode' };
      case 'sleeping':
        return { label: 'SLEEPING', sub: 'Low-Power Rest Standby' };
      case 'working':
      case 'executing':
      case 'high_compute':
        return {
          label: typeof executionProgress === 'number' ? `WORKING · ${Math.round(executionProgress * 100)}%` : 'WORKING',
          sub: `Autonomous Pipeline · ${moodMeta.label}`,
        };
      case 'celebrating':
        return { label: 'CELEBRATING', sub: 'Milestone Achieved!' };
      case 'error':
      case 'disconnected':
        return {
          label: effectiveState === 'error' ? 'ALERT / ERROR' : 'STANDBY / OFFLINE',
          sub: effectiveState === 'error' ? 'Attention Required' : 'Voice Link Standby',
        };
      case 'idle':
      default:
        return { label: `ONLINE · ${moodMeta.label.toUpperCase()}`, sub: moodMeta.summary };
    }
  };

  const meta = getStateMeta();

  return (
    <div className={`relative flex flex-col items-center justify-center select-none ${className}`}>
      <div
        ref={containerRef}
        onClick={() => {
          clickWaveRef.current = 1;
          handWaveTimerRef.current = 1.6;
          audioService.playClick();
          onOrbClick?.();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            clickWaveRef.current = 1;
            audioService.playClick();
            onOrbClick?.();
          }
        }}
        style={{ width: size, height: size }}
        className="group relative cursor-pointer focus:outline-none rounded-full"
        title={`SHEIKH AI 3D Assistant (${meta.label}) — Click to engage`}
        role="button"
        tabIndex={0}
      >
        {webglUnavailable ? (
          <AIOrbStaticFallback
            size={size}
            state={effectiveState}
            mood={mood}
            accentHex={avatarConfig?.eyeColor}
          />
        ) : (
          <canvas
            ref={canvasRef}
            style={{ width: '100%', height: '100%' }}
            className="block transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        )}

        <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 px-2.5 py-0.5 rounded-md border border-[var(--sheikh-accent)]/45 bg-[var(--sheikh-surface-solid)] text-[10px] font-mono text-[var(--sheikh-accent)] tracking-wider whitespace-nowrap">
          {effectiveState === 'listening' || effectiveState === 'speaking' ? 'VOICE ACTIVE · TAP TO STOP' : 'CLICK TO ENGAGE VOICE'}
        </div>
      </div>

      {showStatusLabel && (
        <div className="mt-1 text-center pointer-events-none max-w-xs">
          <div className="font-['Orbitron',sans-serif] text-[11px] tracking-[0.22em] font-semibold text-[var(--sheikh-accent)]">
            {meta.label}
          </div>
          <div className="text-[11px] text-[var(--sheikh-text-muted)] mt-0.5 leading-snug">{meta.sub}</div>
        </div>
      )}
    </div>
  );
};

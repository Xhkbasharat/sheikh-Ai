import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { computeSolarSubpointClient } from '../../services/livingEarthApi';
import {
  enhanceCloudLayerMaterial,
  enhanceEarthSurfaceMaterial,
  getCachedPlanetaryTextures,
  PLANETARY_ATMOS_FRAGMENT,
  PLANETARY_ATMOS_VERTEX,
  type PlanetaryLodTier,
} from './PlanetaryEarthEngine';

export interface GlobeIntelPin {
  id: string;
  label: string;
  region: string;
  lat: number;
  lon: number;
  category: 'headline' | 'location' | 'research' | 'hub';
  summary: string;
  url?: string;
  source?: string;
  timestamp?: string;
}

interface GlobalIntelGlobeProps {
  pins: GlobeIntelPin[];
  selectedPinId: string | null;
  onSelectPin: (pin: GlobeIntelPin) => void;
  autoRotate?: boolean;
  showArcs?: boolean;
  showAtmosphere?: boolean;
  quality?: 'auto' | 'high' | 'eco';
  resetTrigger?: number;
}

function latLonToVec3(lat: number, lon: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

export const GlobalIntelGlobe: React.FC<GlobalIntelGlobeProps> = ({
  pins,
  selectedPinId,
  onSelectPin,
  autoRotate = true,
  showArcs = true,
  showAtmosphere = true,
  quality = 'auto',
  resetTrigger = 0,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [hoveredLabel, setHoveredLabel] = useState<{ label: string; region: string; x: number; y: number } | null>(null);

  const onSelectPinRef = useRef(onSelectPin);
  onSelectPinRef.current = onSelectPin;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const selectedIdRef = useRef(selectedPinId);
  selectedIdRef.current = selectedPinId;

  const sceneRefs = useRef<{
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    targetCamPos?: THREE.Vector3 | null;
    arcGroup?: THREE.Group;
    atmosphereMesh?: THREE.Mesh;
    pinGroup?: THREE.Group;
    rebuildPins?: (list: GlobeIntelPin[], selId: string | null, drawArcs: boolean) => void;
  }>({});

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#010205');

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);
    camera.position.set(0, 1.8, 6.2);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      setContextLost(true);
      return;
    }

    const gl = renderer.getContext();
    const rendererStr = String(gl.getParameter(gl.RENDERER) || '');
    const isSoftwareGl = /SwiftShader|llvmpipe|Software|Mesa/i.test(rendererStr);
    const effectiveEco = quality === 'eco' || (quality === 'auto' && isSoftwareGl);
    const lodTier: PlanetaryLodTier = effectiveEco
      ? 'eco'
      : quality === 'high'
        ? 'high'
        : 'balanced';

    renderer.setSize(width, height);
    renderer.setPixelRatio(effectiveEco ? 0.8 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // PMREM RoomEnvironment for subtle brushed steel & champagne-gold orbital ring highlights
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.28;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 2.75;
    controls.maxDistance = 11.5;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 0.42;

    // Realistic orbital solar & subtle earthshine lighting (no purple neon)
    const solar = computeSolarSubpointClient(new Date());
    const sunDir = latLonToVec3(solar.lat, solar.lon, 1).normalize();
    scene.add(new THREE.HemisphereLight('#bfd7f0', '#03060c', 0.22));
    const keyLight = new THREE.DirectionalLight('#fff8ee', 2.45);
    keyLight.position.copy(sunDir).multiplyScalar(14);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#60a5fa', 0.32);
    rimLight.position.copy(sunDir).multiplyScalar(-10);
    scene.add(rimLight);
    const goldAccentLight = new THREE.PointLight('#d4b26a', 0.52, 16);
    goldAccentLight.position.set(-4, 4, 4);
    scene.add(goldAccentLight);

    // Photorealistic Planetary Earth Group (cached LOD textures)
    const globeRadius = 2.05;
    const planetaryBundle = getCachedPlanetaryTextures(lodTier);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    if (maxAniso > 1) {
      planetaryBundle.albedoTex.anisotropy = Math.min(8, maxAniso);
      planetaryBundle.normalTex.anisotropy = Math.min(8, maxAniso);
      planetaryBundle.cloudsTex.anisotropy = Math.min(4, maxAniso);
    }

    const earthGeo = new THREE.SphereGeometry(
      globeRadius,
      effectiveEco ? 48 : 88,
      effectiveEco ? 36 : 64
    );
    const earthMat = new THREE.MeshStandardMaterial({
      map: planetaryBundle.albedoTex,
      normalMap: planetaryBundle.normalTex,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: planetaryBundle.roughnessTex,
      roughness: 0.92,
      metalness: 0.04,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: planetaryBundle.emissiveTex,
      emissiveIntensity: 0.95,
    });
    const earthShader = enhanceEarthSurfaceMaterial(earthMat, planetaryBundle.cloudsTex);
    earthShader.uSunDirWorld.value.copy(sunDir);
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    scene.add(earthMesh);

    // Independent slow-drifting volumetric cloud deck
    const cloudGeo = new THREE.SphereGeometry(
      globeRadius + 0.022,
      effectiveEco ? 42 : 72,
      effectiveEco ? 30 : 52
    );
    const cloudMat = new THREE.MeshStandardMaterial({
      map: planetaryBundle.cloudsTex,
      transparent: true,
      opacity: 0.62,
      roughness: 0.94,
      metalness: 0.0,
      depthWrite: false,
    });
    const cloudShader = enhanceCloudLayerMaterial(cloudMat);
    cloudShader.uSunDirWorld.value.copy(sunDir);
    const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    scene.add(cloudMesh);

    // Solar-aligned Rayleigh & Mie Atmospheric Scattering Shell
    const atmoGeo = new THREE.SphereGeometry(globeRadius + 0.14, 48, 36);
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDirWorld: { value: sunDir.clone() },
        uColorOuter: { value: new THREE.Color('#38bdf8') },
        uColorInner: { value: new THREE.Color('#bae6fd') },
        uColorTwilight: { value: new THREE.Color('#d49a6a') },
        uOpacity: { value: 0.86 },
        uPulse: { value: 0.08 },
      },
      vertexShader: PLANETARY_ATMOS_VERTEX,
      fragmentShader: PLANETARY_ATMOS_FRAGMENT,
      transparent: true,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const atmosphereMesh = new THREE.Mesh(atmoGeo, atmoMat);
    atmosphereMesh.visible = showAtmosphere;
    scene.add(atmosphereMesh);

    // Dual Metallic Orbital Rings (restrained steel & champagne-gold)
    const ring1Mat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      emissive: '#38bdf8',
      emissiveIntensity: 0.24,
      metalness: 0.88,
      roughness: 0.24,
    });
    const ring1Geo = new THREE.TorusGeometry(globeRadius + 0.58, 0.008, 12, 112);
    const ring1 = new THREE.Mesh(ring1Geo, ring1Mat);
    ring1.rotation.x = Math.PI * 0.42;
    ring1.rotation.y = 0.25;
    scene.add(ring1);

    const ring2Mat = new THREE.MeshStandardMaterial({
      color: '#d4b26a',
      emissive: '#a17a34',
      emissiveIntensity: 0.28,
      metalness: 0.92,
      roughness: 0.2,
    });
    const ring2Geo = new THREE.TorusGeometry(globeRadius + 0.82, 0.006, 12, 112);
    const ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
    ring2.rotation.x = Math.PI * 0.56;
    ring2.rotation.z = -0.35;
    scene.add(ring2);

    // Realistic Deep Space Multi-Magnitude Starfield
    const starCount = effectiveEco ? 240 : 620;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    const starColor = new THREE.Color();
    for (let i = 0; i < starCount; i++) {
      const r = 16 + Math.random() * 28;
      const u = Math.random();
      const v = Math.random();
      const theta = u * 2 * Math.PI;
      const phi = Math.acos(2 * v - 1);
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPositions[i * 3 + 2] = r * Math.cos(phi);
      const mag = Math.pow(Math.random(), 2.2);
      const temp = Math.random();
      if (temp > 0.8) starColor.setRGB(0.84, 0.9, 1.0);
      else if (temp < 0.16) starColor.setRGB(1.0, 0.9, 0.78);
      else starColor.setRGB(0.95, 0.96, 0.99);
      const bri = 0.25 + mag * 0.75;
      starColors[i * 3] = starColor.r * bri;
      starColors[i * 3 + 1] = starColor.g * bri;
      starColors[i * 3 + 2] = starColor.b * bri;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: effectiveEco ? 0.14 : 0.11,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      sizeAttenuation: true,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    const pinGroup = new THREE.Group();
    const arcGroup = new THREE.Group();
    scene.add(pinGroup);
    scene.add(arcGroup);

    const clickableMeshes: THREE.Object3D[] = [];

    const categoryColor = (cat: GlobeIntelPin['category'], selected: boolean) => {
      if (selected) return '#d4b26a';
      if (cat === 'location') return '#38bdf8';
      if (cat === 'research') return '#e2c078';
      if (cat === 'headline') return '#7dd3fc';
      return '#cbd5e1';
    };

    const rebuildPins = (list: GlobeIntelPin[], selId: string | null, drawArcs: boolean) => {
      // Clear previous pins
      while (pinGroup.children.length > 0) {
        const child = pinGroup.children[0];
        pinGroup.remove(child);
      }
      while (arcGroup.children.length > 0) {
        const child = arcGroup.children[0];
        arcGroup.remove(child);
      }
      clickableMeshes.length = 0;

      const positions: THREE.Vector3[] = [];
      list.forEach((pin) => {
        const isSelected = pin.id === selId;
        const surfacePos = latLonToVec3(pin.lat, pin.lon, globeRadius + 0.02);
        const normal = surfacePos.clone().normalize();
        positions.push(surfacePos);

        const beacon = new THREE.Group();
        beacon.position.copy(surfacePos);
        beacon.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);

        const colHex = categoryColor(pin.category, isSelected);
        // Spire stem
        const stemHeight = isSelected ? 0.36 : 0.22;
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.014, 0.028, stemHeight, 8),
          new THREE.MeshStandardMaterial({
            color: colHex,
            emissive: colHex,
            emissiveIntensity: isSelected ? 1.1 : 0.7,
            metalness: 0.5,
            roughness: 0.25,
          })
        );
        stem.position.y = stemHeight / 2;
        beacon.add(stem);

        // Glowing beacon orb head
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(isSelected ? 0.072 : 0.048, 12, 12),
          new THREE.MeshStandardMaterial({
            color: '#ffffff',
            emissive: colHex,
            emissiveIntensity: isSelected ? 1.6 : 1.0,
            roughness: 0.15,
            metalness: 0.3,
          })
        );
        head.position.y = stemHeight + 0.03;
        head.userData = { pin };
        beacon.add(head);

        // Base ring halo
        const baseRing = new THREE.Mesh(
          new THREE.RingGeometry(0.055, isSelected ? 0.12 : 0.085, 20),
          new THREE.MeshBasicMaterial({
            color: colHex,
            transparent: true,
            opacity: isSelected ? 0.85 : 0.5,
            side: THREE.DoubleSide,
          })
        );
        baseRing.rotation.x = -Math.PI / 2;
        baseRing.position.y = 0.01;
        beacon.add(baseRing);

        // Larger invisible hitbox for effortless clicking
        const hitMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 8, 8),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitMesh.position.y = stemHeight * 0.65;
        hitMesh.userData = { pin };
        beacon.add(hitMesh);

        clickableMeshes.push(hitMesh, head);
        pinGroup.add(beacon);
      });

      // Geodesic glowing arcs connecting consecutive active pins
      if (drawArcs && positions.length >= 2) {
        for (let i = 0; i < Math.min(positions.length - 1, 10); i++) {
          const pA = positions[0];
          const pB = positions[i + 1];
          const mid = pA.clone().add(pB).multiplyScalar(0.5);
          const dist = pA.distanceTo(pB);
          mid.normalize().multiplyScalar(globeRadius + 0.35 + dist * 0.24);
          const curve = new THREE.QuadraticBezierCurve3(pA, mid, pB);
          const pts = curve.getPoints(32);
          const geo = new THREE.BufferGeometry().setFromPoints(pts);
          const mat = new THREE.LineBasicMaterial({
            color: i % 2 === 0 ? '#38bdf8' : '#fbbf24',
            transparent: true,
            opacity: 0.45,
          });
          arcGroup.add(new THREE.Line(geo, mat));
        }
      }
    };

    sceneRefs.current = {
      camera,
      controls,
      targetCamPos: null,
      arcGroup,
      atmosphereMesh,
      pinGroup,
      rebuildPins,
    };

    rebuildPins(pins, selectedIdRef.current, showArcs);

    // Raycasting for hover & click
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let lastHoverTs = 0;

    const getHitPin = (e: PointerEvent): GlobeIntelPin | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0 && hits[0].object.userData?.pin) {
        return hits[0].object.userData.pin as GlobeIntelPin;
      }
      return null;
    };

    let downPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
      sceneRefs.current.targetCamPos = null;
    };

    const onPointerUp = (e: PointerEvent) => {
      const dx = e.clientX - downPos.x;
      const dy = e.clientY - downPos.y;
      if (Math.hypot(dx, dy) > 6) return; // Dragged orbit, not click
      const pin = getHitPin(e);
      if (pin) {
        onSelectPinRef.current(pin);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverTs < 45) return;
      lastHoverTs = now;
      const pin = getHitPin(e);
      if (pin) {
        renderer.domElement.style.cursor = 'pointer';
        const rect = renderer.domElement.getBoundingClientRect();
        setHoveredLabel({
          label: pin.label,
          region: pin.region,
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredLabel(null);
      }
    };

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 360);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    // Pacing compatible with both GPU and software WebGL (afterDraw(tick))
    const afterDraw = (cb: () => void) => {
      if (isSoftwareGl) {
        requestAnimationFrame(() => requestAnimationFrame(cb));
      } else {
        requestAnimationFrame(cb);
      }
    };

    let disposed = false;
    let isPageHidden = typeof document !== 'undefined' && document.hidden;
    const clock = new THREE.Clock();

    const tick = () => {
      if (disposed || isPageHidden) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      controls.autoRotate = autoRotateRef.current && !sceneRefs.current.targetCamPos;
      ring1.rotation.z += dt * 0.14;
      ring2.rotation.y -= dt * 0.1;
      stars.rotation.y += dt * 0.006;

      // Subtle independent cloud deck drift + synced surface shadow offset
      cloudMesh.rotation.y += dt * 0.008;
      earthShader.uCloudUvOffset.value =
        (cloudMesh.rotation.y / (Math.PI * 2)) % 1;

      if (sceneRefs.current.targetCamPos) {
        camera.position.lerp(sceneRefs.current.targetCamPos, 0.08);
        if (camera.position.distanceTo(sceneRefs.current.targetCamPos) < 0.08) {
          sceneRefs.current.targetCamPos = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);
      afterDraw(tick);
    };

    const onVisibilityChange = () => {
      isPageHidden = document.hidden;
      if (!isPageHidden && !disposed) {
        clock.getDelta();
        afterDraw(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (!isPageHidden) {
      afterDraw(tick);
    }

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      ring1Geo.dispose();
      ring1Mat.dispose();
      ring2Geo.dispose();
      ring2Mat.dispose();
      atmoGeo.dispose();
      atmoMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [quality]);

  // Update pins & arcs reactively without tearing down WebGL context
  useEffect(() => {
    sceneRefs.current.rebuildPins?.(pins, selectedPinId, showArcs);
    if (selectedPinId) {
      const target = pins.find((p) => p.id === selectedPinId);
      if (target && sceneRefs.current.camera) {
        const vec = latLonToVec3(target.lat, target.lon, 5.4);
        sceneRefs.current.targetCamPos = vec;
      }
    }
  }, [pins, selectedPinId, showArcs]);

  useEffect(() => {
    if (sceneRefs.current.atmosphereMesh) {
      sceneRefs.current.atmosphereMesh.visible = showAtmosphere;
    }
  }, [showAtmosphere]);

  useEffect(() => {
    if (resetTrigger > 0 && sceneRefs.current.camera) {
      sceneRefs.current.targetCamPos = new THREE.Vector3(0, 1.8, 6.2);
    }
  }, [resetTrigger]);

  if (contextLost) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#040917] text-slate-300 p-6 text-center">
        <p className="text-sm font-medium text-cyan-300">3D WebGL Globe Paused</p>
        <p className="text-xs text-slate-400 mt-1">
          Graphics context unavailable in this viewport. Live global intelligence data remains active below.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full" />
      {hoveredLabel && (
        <div
          className="pointer-events-none absolute z-20 px-3 py-1.5 rounded-lg bg-[#050C1B]/95 border border-cyan-400/40 text-xs text-white shadow-xl"
          style={{
            left: Math.min(hoveredLabel.x + 14, 520),
            top: Math.max(hoveredLabel.y - 38, 12),
          }}
        >
          <div className="font-semibold text-cyan-200">{hoveredLabel.label}</div>
          <div className="text-[11px] text-slate-400">{hoveredLabel.region}</div>
        </div>
      )}
    </div>
  );
};

// Real On-Device MediaPipe Hand Gesture & Experimental Gaze Estimation Service
// Processes webcam frames 100% locally in browser memory — NEVER records, stores, or transmits video.

import { FilesetResolver, HandLandmarker, FaceLandmarker } from '@mediapipe/tasks-vision';

export type CameraPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown';

export type HandGestureType =
  | 'open_palm'
  | 'closed_fist'
  | 'pinch'
  | 'thumbs_up'
  | 'two_fingers'
  | 'swipe_left'
  | 'swipe_right'
  | 'both_hands_raised';

export type GestureActionId =
  | 'pause_resume'
  | 'stop_interaction'
  | 'select_focused'
  | 'confirm_action'
  | 'cycle_panel'
  | 'prev_workspace'
  | 'next_workspace'
  | 'toggle_gesture_mode'
  | 'activate_focus_mode'
  | 'open_command_center'
  | 'none';

export type GazeZone = 'left' | 'center' | 'right' | 'bottom' | null;

export interface GazeCalibration {
  offsetX: number;
  offsetY: number;
  gainX: number;
  gainY: number;
  calibratedAt: string | null;
}

export interface VisionSettings {
  cameraEnabled: boolean;
  gesturesEnabled: boolean;
  gazeEnabled: boolean;
  gazeDwellEnabled: boolean;
  gazeDwellMs: number;
  gazeSensitivity: number; // 0.25 .. 0.9
  gestureCooldownMs: number;
  gestureMappings: Record<HandGestureType, GestureActionId>;
  gazeCalibration: GazeCalibration;
}

export interface VisionSnapshot {
  cameraActive: boolean;
  cameraPermission: CameraPermissionState;
  modelsLoading: boolean;
  handModelReady: boolean;
  faceModelReady: boolean;
  errorMessage: string | null;
  handCount: number;
  detectedGesture: HandGestureType | null;
  detectedGestureLabel: string | null;
  lastTriggeredAction: { gesture: HandGestureType; action: GestureActionId; at: number } | null;
  handLandmarks: Array<Array<{ x: number; y: number; z: number }>>;
  gazePoint: { x: number; y: number } | null; // normalized 0..1 screen coordinates
  gazeZone: GazeZone;
  gazeDwellProgress: number; // 0..1
  gazeTargetId: string | null;
  faceDetected: boolean;
}

export const DEFAULT_GESTURE_MAPPINGS: Record<HandGestureType, GestureActionId> = {
  open_palm: 'pause_resume',
  closed_fist: 'stop_interaction',
  pinch: 'select_focused',
  thumbs_up: 'confirm_action',
  two_fingers: 'cycle_panel',
  swipe_left: 'prev_workspace',
  swipe_right: 'next_workspace',
  both_hands_raised: 'toggle_gesture_mode',
};

export const GESTURE_LABELS: Record<HandGestureType, string> = {
  open_palm: 'Open Palm',
  closed_fist: 'Closed Fist',
  pinch: 'Pinch',
  thumbs_up: 'Thumbs Up',
  two_fingers: 'Two Fingers',
  swipe_left: 'Swipe Left',
  swipe_right: 'Swipe Right',
  both_hands_raised: 'Both Hands Raised',
};

export const ACTION_LABELS: Record<GestureActionId, string> = {
  pause_resume: 'Pause / Resume Interaction',
  stop_interaction: 'Stop Speech / Current Operation',
  select_focused: 'Select Focused Control',
  confirm_action: 'Confirm Proposed Action',
  cycle_panel: 'Cycle Panel Focus',
  prev_workspace: 'Previous Workspace',
  next_workspace: 'Next Workspace',
  toggle_gesture_mode: 'Toggle Gesture Mode',
  activate_focus_mode: 'Toggle Pure AI Core Focus Mode',
  open_command_center: 'Return to Command Center',
  none: 'Disabled',
};

const VISION_SETTINGS_KEY = 'sheikh_ai_vision_settings_v1';

// Official MediaPipe CDN WASM & Google Storage task models (loaded strictly on user opt-in)
const MEDIAPIPE_WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export function loadVisionSettings(): VisionSettings {
  const defaults: VisionSettings = {
    cameraEnabled: false,
    gesturesEnabled: false,
    gazeEnabled: false,
    gazeDwellEnabled: true,
    gazeDwellMs: 1350,
    gazeSensitivity: 0.55,
    gestureCooldownMs: 1450,
    gestureMappings: { ...DEFAULT_GESTURE_MAPPINGS },
    gazeCalibration: {
      offsetX: 0,
      offsetY: 0,
      gainX: 1.55,
      gainY: 1.45,
      calibratedAt: null,
    },
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(VISION_SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      ...defaults,
      // Always start with camera OFF on fresh load until user explicitly activates or allows it
      cameraEnabled: false,
      gesturesEnabled: Boolean(parsed.gesturesEnabled),
      gazeEnabled: Boolean(parsed.gazeEnabled),
      gazeDwellEnabled: parsed.gazeDwellEnabled !== false,
      gazeDwellMs: Number(parsed.gazeDwellMs) || 1350,
      gazeSensitivity: Number(parsed.gazeSensitivity) || 0.55,
      gestureCooldownMs: Number(parsed.gestureCooldownMs) || 1450,
      gestureMappings: { ...DEFAULT_GESTURE_MAPPINGS, ...(parsed.gestureMappings || {}) },
      gazeCalibration: { ...defaults.gazeCalibration, ...(parsed.gazeCalibration || {}) },
    };
  } catch {
    return defaults;
  }
}

export function saveVisionSettings(settings: VisionSettings) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(VISION_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

type SnapshotListener = (snapshot: VisionSnapshot) => void;
type GestureTriggerListener = (gesture: HandGestureType, action: GestureActionId) => void;
type GazeDwellListener = (targetId: string, zone: GazeZone) => void;

function dist2D(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

class VisionControlService {
  private settings: VisionSettings = loadVisionSettings();
  private snapshot: VisionSnapshot = {
    cameraActive: false,
    cameraPermission: 'unknown',
    modelsLoading: false,
    handModelReady: false,
    faceModelReady: false,
    errorMessage: null,
    handCount: 0,
    detectedGesture: null,
    detectedGestureLabel: null,
    lastTriggeredAction: null,
    handLandmarks: [],
    gazePoint: null,
    gazeZone: null,
    gazeDwellProgress: 0,
    gazeTargetId: null,
    faceDetected: false,
  };

  private stream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private handLandmarker: HandLandmarker | null = null;
  private faceLandmarker: FaceLandmarker | null = null;
  private rafId: number | null = null;
  private lastVideoTime = -1;
  private lastFrameProcessedAt = 0;

  // Stability & debounce state for accidental-trigger prevention
  private candidateGesture: HandGestureType | null = null;
  private candidateFrames = 0;
  private lastActionTriggeredAt = 0;
  private palmHistory: Array<{ x: number; t: number }> = [];

  // Gaze smoothing & dwell state
  private rawGazeX = 0.5;
  private rawGazeY = 0.5;
  private smoothGazeX = 0.5;
  private smoothGazeY = 0.5;
  private dwellTargetId: string | null = null;
  private dwellStartedAt = 0;
  private dwellAlreadyFiredForTarget = false;

  private listeners: SnapshotListener[] = [];
  private gestureListeners: GestureTriggerListener[] = [];
  private gazeDwellListeners: GazeDwellListener[] = [];

  constructor() {
    if (typeof window !== 'undefined') {
      this.checkCameraPermission().catch(() => {});
    }
  }

  getSettings(): VisionSettings {
    return {
      ...this.settings,
      gestureMappings: { ...this.settings.gestureMappings },
      gazeCalibration: { ...this.settings.gazeCalibration },
    };
  }

  getSnapshot(): VisionSnapshot {
    return { ...this.snapshot };
  }

  getVideoElement(): HTMLVideoElement | null {
    return this.videoEl;
  }

  getRawGazeSample(): { x: number; y: number } {
    return { x: this.rawGazeX, y: this.rawGazeY };
  }

  subscribe(cb: SnapshotListener): () => void {
    this.listeners.push(cb);
    cb(this.getSnapshot());
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  onGestureTrigger(cb: GestureTriggerListener): () => void {
    this.gestureListeners.push(cb);
    return () => {
      this.gestureListeners = this.gestureListeners.filter((l) => l !== cb);
    };
  }

  onGazeDwellSelect(cb: GazeDwellListener): () => void {
    this.gazeDwellListeners.push(cb);
    return () => {
      this.gazeDwellListeners = this.gazeDwellListeners.filter((l) => l !== cb);
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    this.listeners.forEach((cb) => cb(snap));
  }

  async checkCameraPermission(): Promise<CameraPermissionState> {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.snapshot.cameraPermission = 'unsupported';
      this.emit();
      return 'unsupported';
    }
    try {
      if (navigator.permissions?.query) {
        const res = await navigator.permissions.query({ name: 'camera' as PermissionName });
        const mapped: CameraPermissionState =
          res.state === 'granted' || res.state === 'denied' || res.state === 'prompt'
            ? res.state
            : 'unknown';
        this.snapshot.cameraPermission = mapped;
        res.onchange = () => {
          const next = res.state;
          this.snapshot.cameraPermission =
            next === 'granted' || next === 'denied' || next === 'prompt' ? next : 'unknown';
          if (this.snapshot.cameraPermission === 'denied' && this.snapshot.cameraActive) {
            this.stopCamera();
          }
          this.emit();
        };
        this.emit();
        return mapped;
      }
    } catch {
      // Safari / Firefox fallback
    }
    this.snapshot.cameraPermission = 'prompt';
    this.emit();
    return 'prompt';
  }

  updateSettings(patch: Partial<VisionSettings>) {
    this.settings = {
      ...this.settings,
      ...patch,
      gestureMappings: patch.gestureMappings
        ? { ...this.settings.gestureMappings, ...patch.gestureMappings }
        : this.settings.gestureMappings,
      gazeCalibration: patch.gazeCalibration
        ? { ...this.settings.gazeCalibration, ...patch.gazeCalibration }
        : this.settings.gazeCalibration,
    };
    saveVisionSettings(this.settings);

    if (this.snapshot.cameraActive) {
      if (this.settings.gesturesEnabled && !this.handLandmarker) {
        this.ensureModelsLoaded(true, false).catch(() => {});
      }
      if (this.settings.gazeEnabled && !this.faceLandmarker) {
        this.ensureModelsLoaded(false, true).catch(() => {});
      }
      if (!this.settings.gazeEnabled) {
        this.snapshot.gazePoint = null;
        this.snapshot.gazeZone = null;
        this.snapshot.gazeDwellProgress = 0;
        this.snapshot.gazeTargetId = null;
      }
    }
    this.emit();
  }

  applyCalibrationCenter(sampleX: number, sampleY: number) {
    this.updateSettings({
      gazeCalibration: {
        ...this.settings.gazeCalibration,
        offsetX: 0.5 - sampleX,
        offsetY: 0.5 - sampleY,
        calibratedAt: new Date().toISOString(),
      },
    });
  }

  async releaseForExclusiveCamera(): Promise<void> {
    if (this.snapshot.cameraActive || this.stream) {
      this.stopCamera();
      // Give browser hardware drivers a short settle window before opening another stream
      await new Promise((resolve) => window.setTimeout(resolve, 120));
    }
  }

  async listVideoDevices(): Promise<MediaDeviceInfo[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((d) => d.kind === 'videoinput');
    } catch {
      return [];
    }
  }

  async startCamera(opts?: {
    enableGestures?: boolean;
    enableGaze?: boolean;
    deviceId?: string;
  }): Promise<boolean> {
    if (typeof window !== 'undefined' && !window.isSecureContext && window.location.hostname !== 'localhost') {
      this.snapshot.cameraPermission = 'unsupported';
      this.snapshot.errorMessage =
        'Camera access requires a secure HTTPS connection (or localhost). Open SHEIKH AI over HTTPS.';
      this.emit();
      return false;
    }
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.snapshot.cameraPermission = 'unsupported';
      this.snapshot.errorMessage = 'Webcam access is not supported in this browser.';
      this.emit();
      return false;
    }

    const wantGestures = opts?.enableGestures ?? this.settings.gesturesEnabled;
    const wantGaze = opts?.enableGaze ?? this.settings.gazeEnabled;
    this.settings = {
      ...this.settings,
      cameraEnabled: true,
      gesturesEnabled: wantGestures,
      gazeEnabled: wantGaze,
    };
    saveVisionSettings(this.settings);

    this.snapshot.errorMessage = null;
    this.emit();

    if (!this.stream) {
      try {
        let stream: MediaStream;
        const deviceConstraint = opts?.deviceId ? { deviceId: { exact: opts.deviceId } } : { facingMode: 'user' as const };
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              ...deviceConstraint,
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        this.stream = stream;
        this.snapshot.cameraPermission = 'granted';

        const video = document.createElement('video');
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        video.autoplay = true;
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            resolve();
          };
          video.onloadedmetadata = finish;
          window.setTimeout(finish, 900);
        });
        await video.play().catch(() => {});
        this.videoEl = video;
        this.snapshot.cameraActive = true;
        this.emit();
      } catch (err: any) {
        const name = String(err?.name || '');
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          this.snapshot.cameraPermission = 'denied';
          this.snapshot.errorMessage =
            'Camera permission was denied. Allow webcam access in browser settings to use hand gestures or gaze tracking.';
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          this.snapshot.errorMessage = 'No webcam device was found on this computer.';
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          this.snapshot.errorMessage =
            'Camera hardware is busy in another app or tab. Close the other camera stream and retry.';
        } else {
          this.snapshot.errorMessage = err?.message || 'Unable to access webcam.';
        }
        this.settings.cameraEnabled = false;
        this.snapshot.cameraActive = false;
        this.emit();
        return false;
      }
    }

    await this.ensureModelsLoaded(wantGestures, wantGaze);
    this.startTrackingLoop();
    return true;
  }

  private async ensureModelsLoaded(needHands: boolean, needFace: boolean) {
    if ((!needHands || this.handLandmarker) && (!needFace || this.faceLandmarker)) {
      return;
    }

    this.snapshot.modelsLoading = true;
    this.snapshot.errorMessage = null;
    this.emit();

    try {
      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);

      if (needHands && !this.handLandmarker) {
        try {
          this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.62,
            minHandPresenceConfidence: 0.62,
            minTrackingConfidence: 0.58,
          });
        } catch {
          // Clean CPU fallback if WebGL GPU delegate isn't available
          this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.62,
            minHandPresenceConfidence: 0.62,
            minTrackingConfidence: 0.58,
          });
        }
        this.snapshot.handModelReady = true;
      }

      if (needFace && !this.faceLandmarker) {
        try {
          this.faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: false,
            minFaceDetectionConfidence: 0.55,
            minFacePresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });
        } catch {
          this.faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: false,
            minFaceDetectionConfidence: 0.55,
            minFacePresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });
        }
        this.snapshot.faceModelReady = true;
      }
    } catch (err: any) {
      this.snapshot.errorMessage =
        err?.message ||
        'MediaPipe vision models could not be loaded (network or WebAssembly restriction). Mouse, keyboard, and voice remain fully active.';
    } finally {
      this.snapshot.modelsLoading = false;
      this.emit();
    }
  }

  private startTrackingLoop() {
    if (this.rafId !== null) return;
    const loop = (now: number) => {
      if (!this.snapshot.cameraActive || !this.videoEl) {
        this.rafId = null;
        return;
      }

      // Cap inference at ~15 FPS (every 66ms) to preserve smooth 60 FPS Three.js GPU budget
      if (
        now - this.lastFrameProcessedAt >= 66 &&
        this.videoEl.readyState >= 2 &&
        this.videoEl.currentTime !== this.lastVideoTime
      ) {
        this.lastFrameProcessedAt = now;
        this.lastVideoTime = this.videoEl.currentTime;
        this.processVideoFrame(now);
      }
      this.rafId = window.requestAnimationFrame(loop);
    };
    this.rafId = window.requestAnimationFrame(loop);
  }

  private processVideoFrame(nowMs: number) {
    if (!this.videoEl) return;

    // 1. Hand Landmark Detection & Gesture Classification
    if (this.settings.gesturesEnabled && this.handLandmarker) {
      try {
        const result = this.handLandmarker.detectForVideo(this.videoEl, nowMs);
        const hands = result?.landmarks || [];
        this.snapshot.handCount = hands.length;
        this.snapshot.handLandmarks = hands.map((h) =>
          h.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z }))
        );

        const gesture = this.classifyHands(hands, nowMs);
        this.handleGestureStability(gesture, nowMs);
      } catch {
        // Ignore transient frame inference errors
      }
    } else {
      this.snapshot.handCount = 0;
      this.snapshot.handLandmarks = [];
      this.snapshot.detectedGesture = null;
      this.snapshot.detectedGestureLabel = null;
    }

    // 2. Experimental Iris + Head Gaze Estimation
    if (this.settings.gazeEnabled && this.faceLandmarker) {
      try {
        const faceRes = this.faceLandmarker.detectForVideo(this.videoEl, nowMs);
        const face = faceRes?.faceLandmarks?.[0];
        if (face && face.length >= 478) {
          this.snapshot.faceDetected = true;
          this.updateApproximateGaze(face, nowMs);
        } else {
          this.snapshot.faceDetected = false;
          this.snapshot.gazeDwellProgress = 0;
        }
      } catch {
        // Ignore transient face frame error
      }
    } else {
      this.snapshot.faceDetected = false;
      this.snapshot.gazePoint = null;
      this.snapshot.gazeZone = null;
      this.snapshot.gazeDwellProgress = 0;
      this.snapshot.gazeTargetId = null;
    }

    this.emit();
  }

  private classifyHands(
    hands: Array<Array<{ x: number; y: number; z: number }>>,
    nowMs: number
  ): HandGestureType | null {
    if (hands.length === 0) {
      this.palmHistory = [];
      return null;
    }

    // Both hands raised above middle of frame
    if (hands.length >= 2) {
      const wrist0 = hands[0][0];
      const wrist1 = hands[1][0];
      if (wrist0 && wrist1 && wrist0.y < 0.62 && wrist1.y < 0.62) {
        return 'both_hands_raised';
      }
    }

    const lm = hands[0];
    if (!lm || lm.length < 21) return null;

    const wrist = lm[0];
    const thumbTip = lm[4];
    const thumbIp = lm[3];
    const indexMcp = lm[5];
    const indexPip = lm[6];
    const indexTip = lm[8];
    const middlePip = lm[10];
    const middleTip = lm[12];
    const ringPip = lm[14];
    const ringTip = lm[16];
    const pinkyPip = lm[18];
    const pinkyTip = lm[20];
    const palmCenter = lm[9];

    // Track horizontal palm swipe (mirrored camera: decreasing X in raw frame = moving right on screen)
    this.palmHistory.push({ x: palmCenter.x, t: nowMs });
    this.palmHistory = this.palmHistory.filter((p) => nowMs - p.t <= 320);
    if (this.palmHistory.length >= 4) {
      const oldest = this.palmHistory[0];
      const deltaX = palmCenter.x - oldest.x;
      if (Math.abs(deltaX) > 0.24) {
        this.palmHistory = [];
        // Mirrored selfie camera: raw +dx moves user's hand to viewer's left
        return deltaX > 0 ? 'swipe_left' : 'swipe_right';
      }
    }

    const handSize = Math.max(0.08, dist2D(wrist, palmCenter));
    const pinchDist = dist2D(thumbTip, indexTip) / handSize;

    const indexExtended = indexTip.y < indexPip.y - 0.025 && dist2D(indexTip, wrist) > dist2D(indexPip, wrist) * 1.1;
    const middleExtended = middleTip.y < middlePip.y - 0.025 && dist2D(middleTip, wrist) > dist2D(middlePip, wrist) * 1.1;
    const ringExtended = ringTip.y < ringPip.y - 0.025 && dist2D(ringTip, wrist) > dist2D(ringPip, wrist) * 1.08;
    const pinkyExtended = pinkyTip.y < pinkyPip.y - 0.025 && dist2D(pinkyTip, wrist) > dist2D(pinkyPip, wrist) * 1.08;
    const thumbUp = thumbTip.y < thumbIp.y - 0.02 && thumbTip.y < indexMcp.y - 0.02;

    if (pinchDist < 0.36 && middleExtended) {
      return 'pinch';
    }
    if (indexExtended && middleExtended && ringExtended && pinkyExtended) {
      return 'open_palm';
    }
    if (indexExtended && middleExtended && !ringExtended && !pinkyExtended) {
      return 'two_fingers';
    }
    if (thumbUp && !indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
      return 'thumbs_up';
    }
    if (!indexExtended && !middleExtended && !ringExtended && !pinkyExtended && !thumbUp) {
      return 'closed_fist';
    }
    return null;
  }

  private handleGestureStability(gesture: HandGestureType | null, nowMs: number) {
    this.snapshot.detectedGesture = gesture;
    this.snapshot.detectedGestureLabel = gesture ? GESTURE_LABELS[gesture] : null;

    if (!gesture) {
      this.candidateGesture = null;
      this.candidateFrames = 0;
      return;
    }

    const isSwipe = gesture === 'swipe_left' || gesture === 'swipe_right';
    const requiredFrames = isSwipe ? 1 : 5; // ~330ms steady hold for static gestures to prevent accidental clicks

    if (gesture === this.candidateGesture || isSwipe) {
      this.candidateFrames += 1;
    } else {
      this.candidateGesture = gesture;
      this.candidateFrames = 1;
    }

    if (
      this.candidateFrames >= requiredFrames &&
      nowMs - this.lastActionTriggeredAt >= this.settings.gestureCooldownMs
    ) {
      const mappedAction = this.settings.gestureMappings[gesture] || 'none';
      if (mappedAction !== 'none') {
        this.lastActionTriggeredAt = nowMs;
        this.candidateFrames = 0;
        this.snapshot.lastTriggeredAction = { gesture, action: mappedAction, at: nowMs };
        this.gestureListeners.forEach((cb) => cb(gesture, mappedAction));
      }
    }
  }

  private updateApproximateGaze(face: Array<{ x: number; y: number; z: number }>, nowMs: number) {
    // Combine left/right iris relative ratios + subtle nose-bridge orientation for stable approximate gaze
    const leftOuter = face[33];
    const leftInner = face[133];
    const leftIris = face[468];
    const rightInner = face[362];
    const rightOuter = face[263];
    const rightIris = face[473];
    const noseTip = face[1];

    const leftWidth = Math.max(0.01, Math.abs(leftInner.x - leftOuter.x));
    const rightWidth = Math.max(0.01, Math.abs(rightOuter.x - rightInner.x));
    const leftRatioX = (leftIris.x - leftOuter.x) / leftWidth;
    const rightRatioX = (rightIris.x - rightInner.x) / rightWidth;
    const irisX = (leftRatioX + rightRatioX) * 0.5;

    // Combine iris offset with head yaw (mirrored so looking right moves gaze right)
    const mirroredNoseX = 1 - noseTip.x;
    const rawX = (1 - irisX) * 0.55 + mirroredNoseX * 0.45;
    const rawY = noseTip.y * 0.65 + ((leftIris.y + rightIris.y) * 0.5) * 0.35;

    this.rawGazeX = rawX;
    this.rawGazeY = rawY;

    const cal = this.settings.gazeCalibration;
    const mappedX = Math.max(0.02, Math.min(0.98, 0.5 + (rawX + cal.offsetX - 0.5) * cal.gainX));
    const mappedY = Math.max(0.02, Math.min(0.98, 0.5 + (rawY + cal.offsetY - 0.5) * cal.gainY));

    const alpha = Math.max(0.15, Math.min(0.85, this.settings.gazeSensitivity * 0.45));
    this.smoothGazeX = this.smoothGazeX + (mappedX - this.smoothGazeX) * alpha;
    this.smoothGazeY = this.smoothGazeY + (mappedY - this.smoothGazeY) * alpha;

    this.snapshot.gazePoint = { x: this.smoothGazeX, y: this.smoothGazeY };

    // Map approximate gaze to coarse screen zone
    let zone: GazeZone = 'center';
    if (this.smoothGazeY > 0.78) zone = 'bottom';
    else if (this.smoothGazeX < 0.28) zone = 'left';
    else if (this.smoothGazeX > 0.72) zone = 'right';
    else zone = 'center';
    this.snapshot.gazeZone = zone;

    // Hit-test DOM elements explicitly tagged with [data-gaze-target] for safe approximate highlight & dwell
    let matchedTargetId: string | null = null;
    if (typeof document !== 'undefined') {
      const px = this.smoothGazeX * window.innerWidth;
      const py = this.smoothGazeY * window.innerHeight;
      const candidates = document.querySelectorAll<HTMLElement>('[data-gaze-target]');
      for (const el of candidates) {
        const rect = el.getBoundingClientRect();
        const pad = 18; // Generous tolerance since webcam gaze is approximate
        if (
          px >= rect.left - pad &&
          px <= rect.right + pad &&
          py >= rect.top - pad &&
          py <= rect.bottom + pad
        ) {
          matchedTargetId = el.dataset.gazeTarget || null;
          break;
        }
      }
    }

    this.snapshot.gazeTargetId = matchedTargetId;

    if (this.settings.gazeDwellEnabled && matchedTargetId) {
      if (this.dwellTargetId !== matchedTargetId) {
        this.dwellTargetId = matchedTargetId;
        this.dwellStartedAt = nowMs;
        this.dwellAlreadyFiredForTarget = false;
        this.snapshot.gazeDwellProgress = 0;
      } else if (!this.dwellAlreadyFiredForTarget) {
        const elapsed = nowMs - this.dwellStartedAt;
        const progress = Math.min(1, elapsed / Math.max(600, this.settings.gazeDwellMs));
        this.snapshot.gazeDwellProgress = progress;
        if (progress >= 1) {
          this.dwellAlreadyFiredForTarget = true;
          this.gazeDwellListeners.forEach((cb) => cb(matchedTargetId!, zone));
        }
      }
    } else {
      this.dwellTargetId = null;
      this.dwellAlreadyFiredForTarget = false;
      this.snapshot.gazeDwellProgress = 0;
    }
  }

  stopCamera() {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      this.stream = null;
    }
    if (this.videoEl) {
      try {
        this.videoEl.pause();
        this.videoEl.srcObject = null;
      } catch {}
      this.videoEl = null;
    }
    this.settings.cameraEnabled = false;
    saveVisionSettings(this.settings);
    this.palmHistory = [];
    this.candidateGesture = null;
    this.candidateFrames = 0;
    this.snapshot = {
      ...this.snapshot,
      cameraActive: false,
      modelsLoading: false,
      handCount: 0,
      detectedGesture: null,
      detectedGestureLabel: null,
      handLandmarks: [],
      gazePoint: null,
      gazeZone: null,
      gazeDwellProgress: 0,
      gazeTargetId: null,
      faceDetected: false,
    };
    this.emit();
  }
}

export const visionControlService = new VisionControlService();

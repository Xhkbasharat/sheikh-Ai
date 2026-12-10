import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { isTransientDbConnectionError, requireUserUid, userCol } from '../lib/firestore.ts';
import { generateWithModelFallback } from './geminiResilience.ts';
import type {
  GeneratedAppProject,
  LearningTrackRecord,
  Procedural3DBlueprint,
  Procedural3DPart,
  SimulationReport,
  VideoProductionProject,
} from '../types/database.ts';

const CACHE_DIR = path.resolve(process.cwd(), '.sheikh_cache');
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

interface CreativeLabStore {
  blueprints3D: Procedural3DBlueprint[];
  videos: VideoProductionProject[];
  apps: GeneratedAppProject[];
  simulations: SimulationReport[];
  learningTracks: LearningTrackRecord[];
}

const stores = new Map<string, CreativeLabStore>();

function safeKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'local';
}

function diskPath(scopeKey: string): string {
  return path.join(CACHE_DIR, `evolution_creative_${safeKey(scopeKey)}.json`);
}

function loadStore(scopeKey: string): CreativeLabStore {
  const existing = stores.get(scopeKey);
  if (existing) return existing;
  try {
    const file = diskPath(scopeKey);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<CreativeLabStore>;
      const hydrated: CreativeLabStore = {
        blueprints3D: Array.isArray(parsed.blueprints3D) ? parsed.blueprints3D : [],
        videos: Array.isArray(parsed.videos) ? parsed.videos : [],
        apps: Array.isArray(parsed.apps) ? parsed.apps : [],
        simulations: Array.isArray(parsed.simulations) ? parsed.simulations : [],
        learningTracks: Array.isArray(parsed.learningTracks) ? parsed.learningTracks : [],
      };
      stores.set(scopeKey, hydrated);
      return hydrated;
    }
  } catch {
    // Fallback
  }
  const fresh: CreativeLabStore = {
    blueprints3D: [],
    videos: [],
    apps: [],
    simulations: [],
    learningTracks: [],
  };
  stores.set(scopeKey, fresh);
  return fresh;
}

function saveStoreDisk(scopeKey: string, store: CreativeLabStore): void {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(diskPath(scopeKey), JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // Non-fatal
  }
}

function parseJsonSafe<T>(raw: string): T | null {
  try {
    const cleaned = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

async function syncLearningTrackFirestore(
  dbUserId: number | null | undefined,
  track: LearningTrackRecord
): Promise<void> {
  if (!dbUserId) return;
  try {
    const uid = await requireUserUid(dbUserId);
    const now = new Date();
    const ref = userCol(uid, 'learningTracks').doc(track.id);
    const existing = await ref.get();
    const trackJson = JSON.stringify(track);
    if (existing.exists) {
      await ref.update({
        topic: track.topic,
        level: track.level,
        masteryPercent: track.masteryPercent,
        trackJson,
        updatedAt: now,
      });
    } else {
      await ref.set({
        id: track.id,
        uid,
        topic: track.topic,
        level: track.level,
        masteryPercent: track.masteryPercent,
        trackJson,
        createdAt: now,
        updatedAt: now,
      });
    }
  } catch (err) {
    if (!isTransientDbConnectionError(err)) {
      console.warn('[CreativeLab] Firestore learningTrack sync skipped:', (err as any)?.message || err);
    }
  }
}

export function getCreativeLabBundle(scopeKey: string): CreativeLabStore {
  return loadStore(scopeKey);
}

// --- 1. 3D CREATION STUDIO (Composite Parametric Blueprints + Real GLTF/OBJ Export) ---

export async function generate3DBlueprint(
  ai: GoogleGenAI | null,
  scopeKey: string,
  input: { prompt: string; style?: string }
): Promise<Procedural3DBlueprint> {
  const prompt = String(input.prompt || '').trim();
  if (!prompt) throw new Error('3D object prompt is required.');

  const store = loadStore(scopeKey);
  const now = new Date().toISOString();
  const style = String(input.style || 'Black Titanium & Electric Blue Futuristic');

  if (ai) {
    try {
      const { response, modelUsed } = await generateWithModelFallback(
        ai,
        PRIMARY_MODEL,
        (model) => ({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Design a composite 3D architectural/industrial object for Three.js from 6 to 11 interlocking geometric parts.
PROMPT: ${prompt}
VISUAL STYLE: ${style}
Rules:
- Ground the object so the bottom rests cleanly near y = 0 (y >= 0).
- Valid geometries: box, sphere, cylinder, cone, torus, octahedron, capsule.
- Every part must have position [x,y,z], rotation [rx,ry,rz] in radians, scale [sx,sy,sz], hex color, metalness (0..1), roughness (0..1), optional emissive hex & emissiveIntensity (0..2).
- Make parts physically connected with realistic proportions (no floating disconnected boxes).
Return STRICT JSON.`,
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                parts: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      geometry: { type: Type.STRING },
                      position: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                      rotation: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                      scale: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                      color: { type: Type.STRING },
                      metalness: { type: Type.NUMBER },
                      roughness: { type: Type.NUMBER },
                      emissive: { type: Type.STRING },
                      emissiveIntensity: { type: Type.NUMBER },
                    },
                    required: ['name', 'geometry', 'position', 'rotation', 'scale', 'color', 'metalness', 'roughness'],
                  },
                },
              },
              required: ['title', 'description', 'parts'],
            },
          },
        }),
        FALLBACK_MODEL
      );

      const parsed = parseJsonSafe<any>(response.text || '');
      const validGeos = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'octahedron', 'capsule'];
      if (parsed && Array.isArray(parsed.parts) && parsed.parts.length >= 3) {
        const parts: Procedural3DPart[] = parsed.parts.slice(0, 14).map((p: any, idx: number) => ({
          id: `part_${idx + 1}`,
          name: String(p.name || `Component ${idx + 1}`),
          geometry: (validGeos.includes(p.geometry) ? p.geometry : 'box') as Procedural3DPart['geometry'],
          position: [
            Number(p.position?.[0] ?? 0),
            Number(p.position?.[1] ?? 0.5),
            Number(p.position?.[2] ?? 0),
          ],
          rotation: [
            Number(p.rotation?.[0] ?? 0),
            Number(p.rotation?.[1] ?? 0),
            Number(p.rotation?.[2] ?? 0),
          ],
          scale: [
            Math.max(0.05, Math.min(5, Number(p.scale?.[0] ?? 1))),
            Math.max(0.05, Math.min(5, Number(p.scale?.[1] ?? 1))),
            Math.max(0.05, Math.min(5, Number(p.scale?.[2] ?? 1))),
          ],
          color: /^#[0-9a-fA-F]{6}$/.test(String(p.color || '')) ? String(p.color) : '#1E293B',
          metalness: Math.max(0, Math.min(1, Number(p.metalness ?? 0.7))),
          roughness: Math.max(0.05, Math.min(1, Number(p.roughness ?? 0.3))),
          emissive: /^#[0-9a-fA-F]{6}$/.test(String(p.emissive || '')) ? String(p.emissive) : undefined,
          emissiveIntensity: Number(p.emissiveIntensity ?? 0),
        }));

        const bp: Procedural3DBlueprint = {
          id: `bp3d_${crypto.randomBytes(4).toString('hex')}`,
          title: String(parsed.title || prompt.slice(0, 48)),
          description: String(parsed.description || `Procedural 3D asset for "${prompt}".`),
          style,
          parts,
          modelUsed,
          createdAt: now,
        };
        store.blueprints3D = [bp, ...store.blueprints3D].slice(0, 16);
        saveStoreDisk(scopeKey, store);
        return bp;
      }
    } catch (err) {
      console.warn('[CreativeLab] 3D blueprint fallback:', (err as any)?.message || err);
    }
  }

  // Fallback high-craft multi-part holographic command beacon
  const fallback: Procedural3DBlueprint = {
    id: `bp3d_${crypto.randomBytes(4).toString('hex')}`,
    title: prompt.slice(0, 48),
    description: `Parametric black-titanium & electric-blue 3D composite assembly for "${prompt}".`,
    style,
    parts: [
      { id: 'p1', name: 'Titanium Base Plinth', geometry: 'cylinder', position: [0, 0.12, 0], rotation: [0, 0, 0], scale: [1.5, 0.24, 1.5], color: '#111827', metalness: 0.85, roughness: 0.28 },
      { id: 'p2', name: 'Illuminated Collar Ring', geometry: 'torus', position: [0, 0.28, 0], rotation: [Math.PI / 2, 0, 0], scale: [1.18, 1.18, 0.16], color: '#00D4FF', metalness: 0.4, roughness: 0.2, emissive: '#00D4FF', emissiveIntensity: 1.2 },
      { id: 'p3', name: 'Central Core Column', geometry: 'cylinder', position: [0, 0.85, 0], rotation: [0, 0, 0], scale: [0.55, 1.1, 0.55], color: '#1E293B', metalness: 0.9, roughness: 0.22 },
      { id: 'p4', name: 'Quantum Core Crystal', geometry: 'octahedron', position: [0, 1.65, 0], rotation: [0.3, 0.4, 0], scale: [0.52, 0.72, 0.52], color: '#38BDF8', metalness: 0.3, roughness: 0.12, emissive: '#00B4FF', emissiveIntensity: 1.4 },
      { id: 'p5', name: 'Orbital Telemetry Ring', geometry: 'torus', position: [0, 1.65, 0], rotation: [1.1, 0.4, 0], scale: [0.95, 0.95, 0.08], color: '#CBD5E1', metalness: 0.92, roughness: 0.18 },
      { id: 'p6', name: 'Royal Gold Crown Finial', geometry: 'cone', position: [0, 2.35, 0], rotation: [0, 0, 0], scale: [0.24, 0.36, 0.24], color: '#EAB308', metalness: 0.95, roughness: 0.18, emissive: '#CA8A04', emissiveIntensity: 0.45 },
    ],
    modelUsed: 'parametric-3d-builder',
    createdAt: now,
  };
  store.blueprints3D = [fallback, ...store.blueprints3D].slice(0, 16);
  saveStoreDisk(scopeKey, store);
  return fallback;
}

// --- 2. AI VIDEO PRODUCTION STUDIO (Gemini Storyboard + Real Browser WebM Renderer) ---

export async function generateVideoProduction(
  ai: GoogleGenAI | null,
  scopeKey: string,
  input: { concept: string; aspectRatio?: '16:9' | '9:16' | '1:1'; sceneCount?: number }
): Promise<VideoProductionProject> {
  const concept = String(input.concept || '').trim();
  if (!concept) throw new Error('Video concept is required.');

  const store = loadStore(scopeKey);
  const now = new Date().toISOString();
  const aspectRatio = input.aspectRatio || '16:9';
  const sceneCount = Math.max(3, Math.min(6, Number(input.sceneCount || 4)));

  const providerStatus: VideoProductionProject['providerStatus'] = {
    canvasWebmRenderer: 'ready',
    veoVideoEngine: 'requires_paid_api_key',
    detail:
      'Real 60fps Canvas+MediaRecorder WebM video rendering works directly in-browser with zero external cost. Cloud neural Veo video generation (gemini-omni-1.2-flash) requires connecting a paid Google Cloud API key.',
  };

  if (ai) {
    try {
      const { response, modelUsed } = await generateWithModelFallback(
        ai,
        PRIMARY_MODEL,
        (model) => ({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Create a high-craft ${sceneCount}-scene executive video production storyboard for: "${concept}".
Aspect ratio: ${aspectRatio}. Each scene should last 4 to 6 seconds with concise title, visual direction, voiceover narration, camera movement, electric/luxury accent hex color, and crisp on-screen kinetic caption.
Return STRICT JSON.`,
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                scenes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      sceneNumber: { type: Type.INTEGER },
                      durationSec: { type: Type.INTEGER },
                      title: { type: Type.STRING },
                      visualDirection: { type: Type.STRING },
                      narration: { type: Type.STRING },
                      cameraMovement: { type: Type.STRING },
                      accentHex: { type: Type.STRING },
                      caption: { type: Type.STRING },
                    },
                    required: ['sceneNumber', 'durationSec', 'title', 'visualDirection', 'narration', 'cameraMovement', 'accentHex', 'caption'],
                  },
                },
              },
              required: ['title', 'scenes'],
            },
          },
        }),
        FALLBACK_MODEL
      );

      const parsed = parseJsonSafe<any>(response.text || '');
      if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
        const scenes = parsed.scenes.slice(0, 6).map((s: any, idx: number) => ({
          sceneNumber: idx + 1,
          durationSec: Math.max(3, Math.min(8, Number(s.durationSec || 4))),
          title: String(s.title || `Scene ${idx + 1}`),
          visualDirection: String(s.visualDirection || ''),
          narration: String(s.narration || ''),
          cameraMovement: String(s.cameraMovement || 'Slow orbital push-in'),
          accentHex: /^#[0-9a-fA-F]{6}$/.test(String(s.accentHex || '')) ? String(s.accentHex) : '#00D4FF',
          caption: String(s.caption || s.title || '').slice(0, 120),
        }));
        const project: VideoProductionProject = {
          id: `vid_${crypto.randomBytes(4).toString('hex')}`,
          title: String(parsed.title || concept.slice(0, 60)),
          concept,
          aspectRatio,
          totalDurationSec: scenes.reduce((acc: number, s: any) => acc + s.durationSec, 0),
          scenes,
          providerStatus,
          modelUsed,
          createdAt: now,
        };
        store.videos = [project, ...store.videos].slice(0, 12);
        saveStoreDisk(scopeKey, store);
        return project;
      }
    } catch (err) {
      console.warn('[CreativeLab] Video storyboard fallback:', (err as any)?.message || err);
    }
  }

  const scenes = [
    {
      sceneNumber: 1,
      durationSec: 4,
      title: 'Opening Signature Reveal',
      visualDirection: 'Black titanium grid illuminates with electric-blue horizon flare.',
      narration: `Introducing ${concept} — engineered with precision intelligence.`,
      cameraMovement: 'Slow dolly forward',
      accentHex: '#00D4FF',
      caption: concept.slice(0, 64).toUpperCase(),
    },
    {
      sceneNumber: 2,
      durationSec: 4,
      title: 'Core Architecture & Momentum',
      visualDirection: 'Holographic data streams converge into clean kinetic metrics.',
      narration: 'Every signal, workflow, and decision synchronized in real time.',
      cameraMovement: 'Orbital sweep right',
      accentHex: '#38BDF8',
      caption: 'REAL-TIME MULTIMODAL EXECUTION',
    },
    {
      sceneNumber: 3,
      durationSec: 4,
      title: 'Executive Outcome',
      visualDirection: 'Gold crown emblem and crisp callout lock in center frame.',
      narration: 'Beyond assistance. Into intelligence.',
      cameraMovement: 'Static lock with subtle pulse',
      accentHex: '#EAB308',
      caption: 'BEYOND ASSISTANCE. INTO INTELLIGENCE.',
    },
  ];
  const fallback: VideoProductionProject = {
    id: `vid_${crypto.randomBytes(4).toString('hex')}`,
    title: concept.slice(0, 60),
    concept,
    aspectRatio,
    totalDurationSec: 12,
    scenes,
    providerStatus,
    modelUsed: 'storyboard-director-fallback',
    createdAt: now,
  };
  store.videos = [fallback, ...store.videos].slice(0, 12);
  saveStoreDisk(scopeKey, store);
  return fallback;
}

// --- 3. APP & WEBSITE FACTORY (Live Sandboxed Preview + Exportable Files) ---

export async function generateAppOrWebsite(
  ai: GoogleGenAI | null,
  scopeKey: string,
  input: { prompt: string; stack?: 'html_tailwind_js' | 'react_spa_bundle' }
): Promise<GeneratedAppProject> {
  const prompt = String(input.prompt || '').trim();
  if (!prompt) throw new Error('Application description is required.');

  const store = loadStore(scopeKey);
  const now = new Date().toISOString();
  const stack = input.stack || 'html_tailwind_js';

  if (ai) {
    try {
      const { response, modelUsed } = await generateWithModelFallback(
        ai,
        PRIMARY_MODEL,
        (model) => ({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `You are SHEIKH AI's App & Website Factory.
Build a complete, polished, self-contained single-file interactive web application for:
"${prompt}"

Requirements:
- Return clean JSON containing title, features (array of 3-5 bullets), and htmlPreview (complete valid HTML5 document with embedded <style> and interactive <script> — NO external paid dependencies, NO alert(), dark sleek modern typography, real working interactive controls).
- Also include clean modular files array (e.g., index.html, README.md, app.css) suitable for ZIP export.
Return STRICT JSON.`,
                },
              ],
            },
          ],
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                features: { type: Type.ARRAY, items: { type: Type.STRING } },
                htmlPreview: { type: Type.STRING },
                readmeMarkdown: { type: Type.STRING },
              },
              required: ['title', 'features', 'htmlPreview'],
            },
          },
        }),
        FALLBACK_MODEL
      );

      const parsed = parseJsonSafe<any>(response.text || '');
      if (parsed && typeof parsed.htmlPreview === 'string' && parsed.htmlPreview.includes('<')) {
        const html = parsed.htmlPreview;
        const project: GeneratedAppProject = {
          id: `app_${crypto.randomBytes(4).toString('hex')}`,
          title: String(parsed.title || prompt.slice(0, 56)),
          prompt,
          stack,
          htmlPreview: html,
          files: [
            { path: 'index.html', language: 'html', content: html },
            {
              path: 'README.md',
              language: 'markdown',
              content:
                String(parsed.readmeMarkdown || '') ||
                `# ${parsed.title || 'Generated App'}\n\nGenerated by SHEIKH AI App & Website Factory.\n\n## Prompt\n${prompt}\n`,
            },
          ],
          features: Array.isArray(parsed.features) ? parsed.features.map(String).slice(0, 6) : ['Responsive UI', 'Interactive Logic'],
          modelUsed,
          createdAt: now,
        };
        store.apps = [project, ...store.apps].slice(0, 12);
        saveStoreDisk(scopeKey, store);
        return project;
      }
    } catch (err) {
      console.warn('[CreativeLab] App factory fallback:', (err as any)?.message || err);
    }
  }

  const safeTitle = prompt.replace(/[<>&"]/g, '').slice(0, 60) || 'Executive Web App';
  const fallbackHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${safeTitle}</title>
<style>
  body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:#070B14; color:#E2E8F0; min-height:100vh; display:flex; flex-direction:column; }
  header { padding:20px 32px; border-bottom:1px solid #1E293B; display:flex; justify-content:space-between; align-items:center; }
  .brand { font-weight:700; letter-spacing:0.08em; color:#38BDF8; }
  main { max-width:920px; width:100%; margin:40px auto; padding:0 24px; flex:1; }
  .card { background:#0F172A; border:1px solid #1E293B; border-radius:14px; padding:24px; margin-bottom:20px; }
  button { background:#00D4FF; color:#020617; border:none; padding:10px 18px; border-radius:8px; font-weight:600; cursor:pointer; }
  input { background:#020617; border:1px solid #334155; color:#F8FAFC; padding:10px 14px; border-radius:8px; width:65%; }
  ul { list-style:none; padding:0; margin:16px 0 0; }
  li { padding:10px 12px; border-bottom:1px solid #1E293B; display:flex; justify-content:space-between; }
</style>
</head>
<body>
  <header><span class="brand">${safeTitle.toUpperCase()}</span><span style="font-size:12px;color:#94A3B8;">SHEIKH AI Factory Build</span></header>
  <main>
    <div class="card">
      <h1 style="margin:0 0 8px;font-size:24px;">${safeTitle}</h1>
      <p style="margin:0 0 18px;color:#94A3B8;font-size:14px;">Interactive starter generated cleanly for live preview and ZIP export.</p>
      <div style="display:flex;gap:10px;">
        <input id="itemInput" placeholder="Add a new item or milestone..." />
        <button id="addBtn">Add Entry</button>
      </div>
      <ul id="list"></ul>
    </div>
  </main>
  <script>
    const list = document.getElementById('list');
    const input = document.getElementById('itemInput');
    const items = ['Initial architecture verified', 'Interactive preview active'];
    function render() {
      list.innerHTML = items.map((t, i) => '<li><span>' + t + '</span><button onclick="removeItem(' + i + ')" style="background:#1E293B;color:#E2E8F0;padding:4px 10px;">Remove</button></li>').join('');
    }
    window.removeItem = (i) => { items.splice(i, 1); render(); };
    document.getElementById('addBtn').onclick = () => {
      if (input.value.trim()) { items.unshift(input.value.trim()); input.value = ''; render(); }
    };
    render();
  </script>
</body>
</html>`;

  const fallback: GeneratedAppProject = {
    id: `app_${crypto.randomBytes(4).toString('hex')}`,
    title: safeTitle,
    prompt,
    stack,
    htmlPreview: fallbackHtml,
    files: [
      { path: 'index.html', language: 'html', content: fallbackHtml },
      { path: 'README.md', language: 'markdown', content: `# ${safeTitle}\n\n${prompt}\n` },
    ],
    features: ['Self-contained HTML5/CSS/JS', 'Interactive CRUD state', 'Zero external dependencies'],
    modelUsed: 'factory-template-fallback',
    createdAt: now,
  };
  store.apps = [fallback, ...store.apps].slice(0, 12);
  saveStoreDisk(scopeKey, store);
  return fallback;
}

// --- 4. SIMULATION & SCENARIO LAB ---

export async function runScenarioSimulation(
  ai: GoogleGenAI | null,
  scopeKey: string,
  input: {
    title?: string;
    domain?: string;
    scenarioPrompt: string;
    variables?: Array<{ name: string; value: number; unit: string }>;
    horizonPeriods?: number;
  }
): Promise<SimulationReport> {
  const scenarioPrompt = String(input.scenarioPrompt || '').trim();
  if (!scenarioPrompt) throw new Error('Scenario prompt is required.');

  const store = loadStore(scopeKey);
  const now = new Date().toISOString();
  const domain = String(input.domain || 'Strategic & Financial Modeling');
  const variables = Array.isArray(input.variables) && input.variables.length > 0
    ? input.variables
    : [
        { name: 'Monthly Growth Rate', value: 8, unit: '%' },
        { name: 'Starting Baseline', value: 100, unit: 'index' },
        { name: 'Volatility Band', value: 15, unit: '%' },
      ];
  const periods = Math.max(4, Math.min(12, Number(input.horizonPeriods || 6)));

  // Deterministic quantitative backbone
  const startVal = variables.find((v) => /start|base|initial|budget/i.test(v.name))?.value || 100;
  const growthPct = (variables.find((v) => /growth|rate|roi/i.test(v.name))?.value ?? 8) / 100;
  const volPct = (variables.find((v) => /vol|risk|variance/i.test(v.name))?.value ?? 15) / 100;

  const baseTimeline = Array.from({ length: periods }, (_, idx) => {
    const t = idx + 1;
    const baseline = Math.round(startVal * Math.pow(1 + growthPct, t) * 10) / 10;
    const optimistic = Math.round(baseline * (1 + volPct * (0.6 + idx * 0.12)) * 10) / 10;
    const conservative = Math.round(baseline * Math.max(0.25, 1 - volPct * (0.5 + idx * 0.1)) * 10) / 10;
    return { period: `P${t}`, baseline, optimistic, conservative };
  });

  if (ai) {
    try {
      const { response, modelUsed } = await generateWithModelFallback(
        ai,
        PRIMARY_MODEL,
        (model) => ({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Run a rigorous what-if simulation analysis.
DOMAIN: ${domain}
SCENARIO: ${scenarioPrompt}
INPUT VARIABLES: ${JSON.stringify(variables)}
QUANTITATIVE MODEL TRAJECTORY: ${JSON.stringify(baseTimeline)}

Provide executive title, concise analytical summary, 3 key drivers, 3 concrete risks, and a clear strategic recommendation.
Return STRICT JSON.`,
                },
              ],
            },
          ],
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                summary: { type: Type.STRING },
                keyDrivers: { type: Type.ARRAY, items: { type: Type.STRING } },
                risks: { type: Type.ARRAY, items: { type: Type.STRING } },
                recommendation: { type: Type.STRING },
              },
              required: ['title', 'summary', 'keyDrivers', 'risks', 'recommendation'],
            },
          },
        }),
        FALLBACK_MODEL
      );

      const parsed = parseJsonSafe<any>(response.text || '');
      if (parsed && parsed.summary) {
        const report: SimulationReport = {
          id: `sim_${crypto.randomBytes(4).toString('hex')}`,
          title: String(parsed.title || input.title || scenarioPrompt.slice(0, 60)),
          domain,
          scenarioPrompt,
          variables,
          timeline: baseTimeline,
          summary: String(parsed.summary),
          keyDrivers: Array.isArray(parsed.keyDrivers) ? parsed.keyDrivers.map(String).slice(0, 5) : [],
          risks: Array.isArray(parsed.risks) ? parsed.risks.map(String).slice(0, 5) : [],
          recommendation: String(parsed.recommendation || ''),
          modelUsed,
          createdAt: now,
        };
        store.simulations = [report, ...store.simulations].slice(0, 12);
        saveStoreDisk(scopeKey, store);
        return report;
      }
    } catch (err) {
      console.warn('[CreativeLab] Simulation fallback:', (err as any)?.message || err);
    }
  }

  const fallback: SimulationReport = {
    id: `sim_${crypto.randomBytes(4).toString('hex')}`,
    title: input.title || scenarioPrompt.slice(0, 60),
    domain,
    scenarioPrompt,
    variables,
    timeline: baseTimeline,
    summary: `Projected ${periods}-period sensitivity model starting at ${startVal} with ${Math.round(growthPct * 100)}% baseline growth and ±${Math.round(volPct * 100)}% variance band.`,
    keyDrivers: variables.map((v) => `${v.name}: ${v.value} ${v.unit}`),
    risks: ['Execution slippage widening downside variance', 'External demand shock reducing compounding rate'],
    recommendation: 'Track leading indicators at P2 and trigger contingency levers if actuals track below conservative curve.',
    modelUsed: 'deterministic-scenario-engine',
    createdAt: now,
  };
  store.simulations = [fallback, ...store.simulations].slice(0, 12);
  saveStoreDisk(scopeKey, store);
  return fallback;
}

// --- 5. PERSONAL LEARNING INTELLIGENCE ---

export async function createLearningTrack(
  ai: GoogleGenAI | null,
  dbUserId: number | null | undefined,
  scopeKey: string,
  input: { topic: string; level?: 'beginner' | 'intermediate' | 'advanced'; goal?: string }
): Promise<LearningTrackRecord> {
  const topic = String(input.topic || '').trim();
  if (!topic) throw new Error('Learning topic is required.');

  const store = loadStore(scopeKey);
  const now = new Date().toISOString();
  const level = input.level || 'intermediate';
  const goal = String(input.goal || `Master practical ${topic} fundamentals and real-world execution.`);

  if (ai) {
    try {
      const { response, modelUsed } = await generateWithModelFallback(
        ai,
        PRIMARY_MODEL,
        (model) => ({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Build a structured Personal Learning Track for "${topic}" at "${level}" level.
GOAL: ${goal}
Include:
- 4 progressive modules (title, concise summary, 3 keyConcepts)
- 4 spaced-repetition flashcards (front, back)
- 3 multiple-choice quiz questions (question, 4 options, correctIndex 0..3, concise explanation)
Return STRICT JSON.`,
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                modules: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      summary: { type: Type.STRING },
                      keyConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                    required: ['title', 'summary', 'keyConcepts'],
                  },
                },
                flashcards: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      front: { type: Type.STRING },
                      back: { type: Type.STRING },
                    },
                    required: ['front', 'back'],
                  },
                },
                quiz: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      question: { type: Type.STRING },
                      options: { type: Type.ARRAY, items: { type: Type.STRING } },
                      correctIndex: { type: Type.INTEGER },
                      explanation: { type: Type.STRING },
                    },
                    required: ['question', 'options', 'correctIndex', 'explanation'],
                  },
                },
              },
              required: ['modules', 'flashcards', 'quiz'],
            },
          },
        }),
        FALLBACK_MODEL
      );

      const parsed = parseJsonSafe<any>(response.text || '');
      if (parsed && Array.isArray(parsed.modules) && parsed.modules.length > 0) {
        const track: LearningTrackRecord = {
          id: `learn_${crypto.randomBytes(4).toString('hex')}`,
          topic,
          level,
          goal,
          masteryPercent: 0,
          modules: parsed.modules.slice(0, 6).map((m: any, idx: number) => ({
            id: `mod_${idx + 1}`,
            title: String(m.title || `Module ${idx + 1}`),
            summary: String(m.summary || ''),
            keyConcepts: Array.isArray(m.keyConcepts) ? m.keyConcepts.map(String).slice(0, 5) : [],
            completed: false,
          })),
          flashcards: (parsed.flashcards || []).slice(0, 8).map((f: any, idx: number) => ({
            id: `fc_${idx + 1}`,
            front: String(f.front || ''),
            back: String(f.back || ''),
            mastered: false,
          })),
          quiz: (parsed.quiz || []).slice(0, 5).map((q: any, idx: number) => ({
            id: `qz_${idx + 1}`,
            question: String(q.question || ''),
            options: Array.isArray(q.options) ? q.options.map(String).slice(0, 4) : ['A', 'B', 'C', 'D'],
            correctIndex: Math.max(0, Math.min(3, Number(q.correctIndex || 0))),
            explanation: String(q.explanation || ''),
          })),
          modelUsed,
          createdAt: now,
          updatedAt: now,
        };
        store.learningTracks = [track, ...store.learningTracks].slice(0, 15);
        saveStoreDisk(scopeKey, store);
        await syncLearningTrackFirestore(dbUserId, track);
        return track;
      }
    } catch (err) {
      console.warn('[CreativeLab] Learning track fallback:', (err as any)?.message || err);
    }
  }

  const fallback: LearningTrackRecord = {
    id: `learn_${crypto.randomBytes(4).toString('hex')}`,
    topic,
    level,
    goal,
    masteryPercent: 0,
    modules: [
      { id: 'mod_1', title: `Foundations of ${topic}`, summary: 'Mental models, vocabulary, and core architecture.', keyConcepts: ['Core Principles', 'Terminology', 'System Boundaries'], completed: false },
      { id: 'mod_2', title: `Applied ${topic} Workflows`, summary: 'Translating theory into reliable production habits.', keyConcepts: ['Patterns', 'Trade-offs', 'Verification'], completed: false },
      { id: 'mod_3', title: `Advanced Mastery & Pitfalls`, summary: 'Debugging edge cases and scaling decisions.', keyConcepts: ['Optimization', 'Failure Modes', 'Review Loops'], completed: false },
    ],
    flashcards: [
      { id: 'fc_1', front: `What is the primary goal of ${topic}?`, back: goal, mastered: false },
      { id: 'fc_2', front: 'How do you verify mastery?', back: 'Explain the mechanism clearly and apply it under novel constraints.', mastered: false },
    ],
    quiz: [
      {
        id: 'qz_1',
        question: `Which approach yields the strongest retention when mastering ${topic}?`,
        options: ['Passive reading only', 'Active recall with applied synthesis', 'Memorizing definitions in isolation', 'Skipping verification'],
        correctIndex: 1,
        explanation: 'Active recall paired with practical synthesis builds durable transferrable skill.',
      },
    ],
    modelUsed: 'curriculum-fallback',
    createdAt: now,
    updatedAt: now,
  };
  store.learningTracks = [fallback, ...store.learningTracks].slice(0, 15);
  saveStoreDisk(scopeKey, store);
  await syncLearningTrackFirestore(dbUserId, fallback);
  return fallback;
}

export async function updateLearningTrackProgress(
  dbUserId: number | null | undefined,
  scopeKey: string,
  trackId: string,
  patch: { toggleModuleId?: string; toggleFlashcardId?: string; quizScorePercent?: number }
): Promise<LearningTrackRecord> {
  const store = loadStore(scopeKey);
  const idx = store.learningTracks.findIndex((t) => t.id === trackId);
  if (idx === -1) throw new Error('Learning track not found.');

  const track = { ...store.learningTracks[idx] };
  if (patch.toggleModuleId) {
    track.modules = track.modules.map((m) =>
      m.id === patch.toggleModuleId ? { ...m, completed: !m.completed } : m
    );
  }
  if (patch.toggleFlashcardId) {
    track.flashcards = track.flashcards.map((f) =>
      f.id === patch.toggleFlashcardId ? { ...f, mastered: !f.mastered } : f
    );
  }

  const totalUnits = track.modules.length + track.flashcards.length;
  const doneUnits =
    track.modules.filter((m) => m.completed).length +
    track.flashcards.filter((f) => f.mastered).length;
  const basePct = totalUnits > 0 ? Math.round((doneUnits / totalUnits) * 100) : 0;
  track.masteryPercent =
    typeof patch.quizScorePercent === 'number'
      ? Math.min(100, Math.round(basePct * 0.7 + patch.quizScorePercent * 0.3))
      : basePct;
  track.updatedAt = new Date().toISOString();

  store.learningTracks[idx] = track;
  saveStoreDisk(scopeKey, store);
  await syncLearningTrackFirestore(dbUserId, track);
  return track;
}

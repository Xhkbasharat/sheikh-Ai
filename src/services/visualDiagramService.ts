import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { generateWithModelFallback } from './geminiResilience.ts';
import type { VisualDiagramPayload } from '../types/database.ts';

function inferDiagramKind(prompt: string, explicitKind?: string): VisualDiagramPayload['kind'] {
  if (
    explicitKind === 'mechanism' ||
    explicitKind === 'flowchart' ||
    explicitKind === 'mindmap' ||
    explicitKind === 'comparison'
  ) {
    return explicitKind;
  }
  const lower = prompt.toLowerCase();
  if (/\b(compare|versus|vs\.?|difference\s+between|comparison)\b/i.test(lower)) return 'comparison';
  if (/\b(mind\s*map|brainstorm|concept\s+map|topic\s+map)\b/i.test(lower)) return 'mindmap';
  if (/\b(flowchart|workflow|pipeline|decision\s+tree|sequence|architecture\s+diagram)\b/i.test(lower)) return 'flowchart';
  return 'mechanism';
}

function buildEngineSvgFallback(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 340" width="100%" height="100%">
  <defs>
    <linearGradient id="cylGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#020617"/>
    </linearGradient>
    <radialGradient id="sparkGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.95"/>
      <stop offset="60%" stop-color="#0284c7" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#0284c7" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="720" height="340" rx="16" fill="#050b16"/>
  <g stroke="#1e293b" stroke-width="1" opacity="0.5">
    <line x1="0" y1="85" x2="720" y2="85"/>
    <line x1="0" y1="170" x2="720" y2="170"/>
    <line x1="0" y1="255" x2="720" y2="255"/>
    <line x1="180" y1="0" x2="180" y2="340"/>
    <line x1="360" y1="0" x2="360" y2="340"/>
    <line x1="540" y1="0" x2="540" y2="340"/>
  </g>
  <!-- Cylinder Housing -->
  <rect x="260" y="54" width="200" height="210" rx="12" fill="url(#cylGrad)" stroke="#38bdf8" stroke-width="2.5"/>
  <!-- Intake & Exhaust Ports -->
  <path d="M180 76 L264 76 L264 98 L180 98 Z" fill="#0c4a6e" stroke="#22d3ee" stroke-width="1.5"/>
  <text x="172" y="91" text-anchor="end" fill="#67e8f9" font-family="monospace" font-size="11">AIR + FUEL INTAKE</text>
  <path d="M456 76 L540 76 L540 98 L456 98 Z" fill="#451a03" stroke="#f59e0b" stroke-width="1.5"/>
  <text x="548" y="91" text-anchor="start" fill="#fbbf24" font-family="monospace" font-size="11">EXHAUST OUT</text>
  <!-- Valves -->
  <rect x="292" y="42" width="8" height="36" fill="#22d3ee"/>
  <ellipse cx="296" cy="78" rx="16" ry="4" fill="#22d3ee"/>
  <rect x="420" y="42" width="8" height="36" fill="#f59e0b"/>
  <ellipse cx="424" cy="78" rx="16" ry="4" fill="#f59e0b"/>
  <!-- Spark Plug -->
  <rect x="352" y="24" width="16" height="40" rx="3" fill="#e2e8f0" stroke="#38bdf8" stroke-width="1.5"/>
  <circle cx="360" cy="76" r="24" fill="url(#sparkGlow)">
    <animate attributeName="r" values="8;30;10;8" dur="2.4s" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="0.2;1;0.3;0.2" dur="2.4s" repeatCount="indefinite"/>
  </circle>
  <!-- Animated Piston -->
  <g>
    <rect x="274" y="128" width="172" height="58" rx="6" fill="#1e293b" stroke="#94a3b8" stroke-width="2">
      <animate attributeName="y" values="98;168;98" dur="2.4s" repeatCount="indefinite"/>
    </rect>
    <line x1="360" y1="176" x2="360" y2="278" stroke="#38bdf8" stroke-width="7" stroke-linecap="round">
      <animate attributeName="y1" values="146;216;146" dur="2.4s" repeatCount="indefinite"/>
    </line>
  </g>
  <!-- Crankshaft -->
  <circle cx="360" cy="278" r="28" fill="#0f172a" stroke="#eab308" stroke-width="3"/>
  <circle cx="360" cy="278" r="8" fill="#eab308"/>
  <text x="360" y="324" text-anchor="middle" fill="#cbd5e1" font-family="monospace" font-size="11">4-STROKE CYCLE: INTAKE -> COMPRESSION -> COMBUSTION -> EXHAUST</text>
</svg>`;
}

export async function generateVisualDiagram(
  ai: GoogleGenAI | null,
  input: { prompt: string; kind?: string }
): Promise<VisualDiagramPayload> {
  const prompt = String(input.prompt || '').trim().slice(0, 1200);
  if (!prompt) throw new Error('Diagram or explanation topic is required.');

  const kind = inferDiagramKind(prompt, input.kind);
  const now = new Date().toISOString();
  const isEngine = /\bengine|piston|turbine|motor|combustion\b/i.test(prompt);

  if (ai) {
    try {
      const { response, modelUsed } = await generateWithModelFallback(
        ai,
        'gemini-3.1-flash-lite',
        (model) => ({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `You are SHEIKH AI's Visual Intelligence Diagrammer.
Create an interactive visual schematic for the request: "${prompt}" (mode: ${kind}).

Return STRICT JSON with:
- kind: "${kind}"
- title: short crisp title
- subtitle: 1-line subtitle
- summary: 2-3 clear spoken-friendly sentences explaining the core answer concisely.
- nodes: 5 to 7 interactive nodes with coordinates on a 720x380 canvas (x between 80 and 640, y between 60 and 320), each with id ("n1"...), label (2-5 words), category, detail (1-2 sentences), and accent hex (#38bdf8, #22d3ee, #34d399, #fbbf24, #a78bfa).
- edges: logical directed connections [{ from, to, label }] between node ids.
- steps: 4 ordered stages [{ stepNumber, title, description, highlightNodeIds, metricLabel }] users can step through or animate.
${
  kind === 'mechanism'
    ? '- svgMarkup: clean self-contained animated <svg viewBox="0 0 720 340"> schematic (using dark #050b16 background, #38bdf8/#22d3ee/#fbbf24 strokes, legible labels, and subtle SMIL <animate> or <animateTransform> motion — NO script tags, NO external images, NO foreignObject).'
    : ''
}
${
  kind === 'comparison'
    ? '- comparisonHeaders: e.g. ["Option A", "Option B"] (2 to 3 columns)\n- comparisonRows: 5 rows [{ criterion, values: string[] }]\n- comparisonVerdict: concise objective takeaway'
    : ''
}`,
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                kind: { type: Type.STRING },
                title: { type: Type.STRING },
                subtitle: { type: Type.STRING },
                summary: { type: Type.STRING },
                svgMarkup: { type: Type.STRING },
                nodes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      label: { type: Type.STRING },
                      category: { type: Type.STRING },
                      detail: { type: Type.STRING },
                      x: { type: Type.NUMBER },
                      y: { type: Type.NUMBER },
                      accent: { type: Type.STRING },
                    },
                    required: ['id', 'label', 'detail', 'x', 'y'],
                  },
                },
                edges: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      from: { type: Type.STRING },
                      to: { type: Type.STRING },
                      label: { type: Type.STRING },
                    },
                    required: ['from', 'to'],
                  },
                },
                steps: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      stepNumber: { type: Type.NUMBER },
                      title: { type: Type.STRING },
                      description: { type: Type.STRING },
                      highlightNodeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                      metricLabel: { type: Type.STRING },
                    },
                    required: ['stepNumber', 'title', 'description'],
                  },
                },
                comparisonHeaders: { type: Type.ARRAY, items: { type: Type.STRING } },
                comparisonRows: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      criterion: { type: Type.STRING },
                      values: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                    required: ['criterion', 'values'],
                  },
                },
                comparisonVerdict: { type: Type.STRING },
              },
              required: ['title', 'subtitle', 'summary', 'nodes', 'edges', 'steps'],
            },
          },
        }),
        'gemini-4-hydrogen'
      );

      const parsed = JSON.parse(response.text || '{}');
      const rawSvg = typeof parsed.svgMarkup === 'string' ? parsed.svgMarkup.trim() : '';
      const svgMatch = rawSvg.match(/<svg[\s\S]*<\/svg>/i);
      const safeSvg =
        svgMatch && !/<script|onload=|onerror=|foreignObject/i.test(svgMatch[0])
          ? svgMatch[0]
          : isEngine
          ? buildEngineSvgFallback()
          : undefined;

      const nodes = Array.isArray(parsed.nodes)
        ? parsed.nodes.slice(0, 10).map((n: any, i: number) => ({
            id: String(n.id || `n${i + 1}`),
            label: String(n.label || `Stage ${i + 1}`),
            category: n.category ? String(n.category) : undefined,
            detail: String(n.detail || ''),
            x: Math.max(70, Math.min(650, Number(n.x) || 120 + (i % 3) * 230)),
            y: Math.max(55, Math.min(325, Number(n.y) || 95 + Math.floor(i / 3) * 140)),
            accent: typeof n.accent === 'string' && /^#[0-9a-f]{6}$/i.test(n.accent) ? n.accent : '#38bdf8',
          }))
        : [];

      if (nodes.length > 0) {
        return {
          id: `diag_${crypto.randomBytes(4).toString('hex')}`,
          kind,
          title: String(parsed.title || prompt.slice(0, 64)),
          subtitle: String(parsed.subtitle || 'Interactive Visual Diagram'),
          summary: String(parsed.summary || ''),
          svgMarkup: safeSvg,
          nodes,
          edges: Array.isArray(parsed.edges)
            ? parsed.edges.map((e: any) => ({
                from: String(e.from || ''),
                to: String(e.to || ''),
                label: e.label ? String(e.label) : undefined,
              }))
            : [],
          steps: Array.isArray(parsed.steps)
            ? parsed.steps.map((s: any, idx: number) => ({
                stepNumber: Number(s.stepNumber || idx + 1),
                title: String(s.title || `Step ${idx + 1}`),
                description: String(s.description || ''),
                highlightNodeIds: Array.isArray(s.highlightNodeIds) ? s.highlightNodeIds.map(String) : [],
                metricLabel: s.metricLabel ? String(s.metricLabel) : undefined,
              }))
            : [],
          comparisonHeaders: Array.isArray(parsed.comparisonHeaders) ? parsed.comparisonHeaders.map(String) : undefined,
          comparisonRows: Array.isArray(parsed.comparisonRows)
            ? parsed.comparisonRows.map((r: any) => ({
                criterion: String(r.criterion || ''),
                values: Array.isArray(r.values) ? r.values.map(String) : [],
              }))
            : undefined,
          comparisonVerdict: parsed.comparisonVerdict ? String(parsed.comparisonVerdict) : undefined,
          modelUsed,
          createdAt: now,
        };
      }
    } catch (err) {
      console.warn('[VisualDiagram] Gemini fallback:', (err as any)?.message || err);
    }
  }

  return {
    id: `diag_${crypto.randomBytes(4).toString('hex')}`,
    kind,
    title: isEngine ? 'Internal Combustion Engine (4-Stroke Cycle)' : prompt.slice(0, 64),
    subtitle: 'Interactive Visual Schematic & Step Cycle',
    summary: isEngine
      ? 'An internal combustion engine converts chemical energy into rotational motion across four synchronized strokes: Intake, Compression, Combustion (Power), and Exhaust.'
      : `Interactive structural breakdown for "${prompt}". Select any node or step through the cycle below.`,
    svgMarkup: isEngine ? buildEngineSvgFallback() : undefined,
    nodes: [
      { id: 'n1', label: '1. Intake Stroke', category: 'Air & Fuel', detail: 'Intake valve opens as the piston descends, drawing air-fuel mixture into the cylinder.', x: 130, y: 110, accent: '#22d3ee' },
      { id: 'n2', label: '2. Compression', category: 'Pressure', detail: 'Valves seal shut while the piston rises, compressing the mixture to raise pressure and temperature.', x: 360, y: 80, accent: '#38bdf8' },
      { id: 'n3', label: '3. Power Combustion', category: 'Ignition', detail: 'Spark plug ignites the compressed charge, forcing the piston down and driving the crankshaft.', x: 580, y: 110, accent: '#fbbf24' },
      { id: 'n4', label: '4. Exhaust Stroke', category: 'Venting', detail: 'Exhaust valve opens as the piston rises again, expelling spent combustion gases.', x: 460, y: 270, accent: '#f97316' },
      { id: 'n5', label: 'Crankshaft Output', category: 'Torque', detail: 'Connecting rod converts linear piston reciprocation into continuous rotational torque.', x: 240, y: 270, accent: '#34d399' },
    ],
    edges: [
      { from: 'n1', to: 'n2', label: 'Seals cylinder' },
      { from: 'n2', to: 'n3', label: 'Spark ignition' },
      { from: 'n3', to: 'n4', label: 'Expands gas' },
      { from: 'n3', to: 'n5', label: 'Drives crank' },
      { from: 'n4', to: 'n1', label: 'Next cycle' },
    ],
    steps: [
      { stepNumber: 1, title: 'Intake', description: 'Piston moves down with intake valve open, drawing in fresh air-fuel mixture.', highlightNodeIds: ['n1'], metricLabel: '0° – 180°' },
      { stepNumber: 2, title: 'Compression', description: 'Both valves close; piston rises to compress the charge ~9:1 to 11:1.', highlightNodeIds: ['n2'], metricLabel: '180° – 360°' },
      { stepNumber: 3, title: 'Combustion (Power)', description: 'Spark ignites the charge; rapid expansion pushes the piston down to turn the crankshaft.', highlightNodeIds: ['n3', 'n5'], metricLabel: '360° – 540°' },
      { stepNumber: 4, title: 'Exhaust', description: 'Exhaust valve opens; rising piston clears burned gases before the next intake stroke.', highlightNodeIds: ['n4'], metricLabel: '540° – 720°' },
    ],
    modelUsed: 'interactive-schematic-fallback',
    createdAt: now,
  };
}

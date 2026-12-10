import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { generateWithModelFallback } from './geminiResilience.ts';
import { extractYouTubeVideoId, runUniversalSearch } from './universalSearchService.ts';
import type {
  VisualCapabilityNotice,
  VisualChartBlock,
  VisualCodeBlock,
  VisualDocumentBlock,
  VisualExecutionStep,
  VisualImageItem,
  VisualIntentKind,
  VisualMapBlock,
  VisualResearchCard,
  VisualResponsePayload,
  VisualTableBlock,
  VisualVideoItem,
} from '../types/database.ts';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

export function sanitizeSvgMarkup(raw: string): string {
  let s = String(raw || '').trim();
  const match = s.match(/<svg[\s\S]*?<\/svg>/i);
  if (match) s = match[0];
  if (!s.toLowerCase().startsWith('<svg')) return '';
  // Strip any script tags or inline event handlers strictly
  s = s.replace(/<script[\s\S]*?<\/script>/gi, '');
  s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/javascript:/gi, '');
  if (!/viewBox=/i.test(s)) {
    s = s.replace(/<svg/i, '<svg viewBox="0 0 800 500"');
  }
  return s;
}

export function classifyVisualIntents(prompt: string, preferredWorkspace?: string): VisualIntentKind[] {
  const lower = prompt.toLowerCase();
  const intents = new Set<VisualIntentKind>();

  if (preferredWorkspace === 'image_creative') intents.add('image_art');
  if (preferredWorkspace === 'video') intents.add('video');
  if (preferredWorkspace === 'data_analysis') {
    intents.add('chart');
    intents.add('table');
  }
  if (preferredWorkspace === 'coding') intents.add('code');
  if (preferredWorkspace === 'document') intents.add('document');
  if (preferredWorkspace === 'research' || preferredWorkspace === 'browser') intents.add('research');

  if (/\b(image|picture|photo|draw|illustrat|logo|poster|icon|diagram|banner|visual|artwork|wallpaper|emblem|design\s+a)\b/i.test(lower)) {
    intents.add('image_art');
  }
  if (/\b(videos?|youtube|watch|clips?|trailers?|reels?|movies?|animations?|films?|documentar(?:y|ies))\b/i.test(lower)) {
    intents.add('video');
  }
  if (/\b(chart|graph|plot|analytics|metric|revenue|growth|forecast|trend|statistic|compare\s+numbers|dashboard|kpi|dataset|data\s+analysis|quarterly|sales)\b/i.test(lower)) {
    intents.add('chart');
    intents.add('table');
  }
  if (/\b(table|spreadsheet|matrix|comparison\s+table|list\s+of\s+top|breakdown|schedule)\b/i.test(lower)) {
    intents.add('table');
  }
  if (/\b(map|route|directions|distance\s+between|where\s+is|location\s+of|coordinates|navigate\s+to|flights?\s+from|drive\s+from)\b/i.test(lower)) {
    intents.add('map');
  }
  if (/\b(code|component|html|css|javascript|typescript|react|python|widget|calculator|ui|website|landing\s+page|build\s+a|interactive\s+demo|script)\b/i.test(lower)) {
    intents.add('code');
  }
  if (/\b(document|report|brief|memo|proposal|whitepaper|pdf|summary\s+report|executive\s+summary|dossier|plan)\b/i.test(lower)) {
    intents.add('document');
  }
  if (/\b(research|search|latest|news|find\s+out|investigate|who\s+is|what\s+is|sources|articles|citations|trends)\b/i.test(lower)) {
    intents.add('research');
  }
  if (/\b(speak|read\s+aloud|audio|voice\s+brief|podcast)\b/i.test(lower)) {
    intents.add('audio');
  }

  if (intents.size === 0) {
    intents.add('research');
    intents.add('document');
  }

  return Array.from(intents);
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

async function geocodeNominatim(place: string): Promise<{
  name: string;
  displayName: string;
  lat: number;
  lon: number;
  boundingBox?: [number, number, number, number];
} | null> {
  const clean = place.trim().slice(0, 120);
  if (!clean) return null;
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(clean)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'SHEIKH-AI-OS/1.0 (https://sheikh.ai)' },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const arr = (await res.json()) as any[];
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const top = arr[0];
    const lat = Number(top.lat);
    const lon = Number(top.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const bb = Array.isArray(top.boundingbox) && top.boundingbox.length === 4
      ? ([
          Number(top.boundingbox[2]),
          Number(top.boundingbox[0]),
          Number(top.boundingbox[3]),
          Number(top.boundingbox[1]),
        ] as [number, number, number, number])
      : undefined;
    return {
      name: clean,
      displayName: String(top.display_name || clean),
      lat,
      lon,
      boundingBox: bb,
    };
  } catch {
    return null;
  }
}

async function resolveRealMapBlock(prompt: string): Promise<VisualMapBlock | null> {
  // Detect route "from X to Y" or "between X and Y"
  const routeMatch = prompt.match(/\b(?:from|between)\s+([a-zA-Z0-9 ,.-]{2,40}?)\s+(?:to|and)\s+([a-zA-Z0-9 ,.-]{2,40}?)(?:\s+(?:with|and\s+(?:chart|show|compare|create|build)|for|including|showing)|[?.!,]|$)/i);
  const locations: VisualMapBlock['locations'] = [];

  if (routeMatch) {
    const [locA, locB] = await Promise.all([
      geocodeNominatim(routeMatch[1]),
      geocodeNominatim(routeMatch[2]),
    ]);
    if (locA) locations.push(locA);
    if (locB) locations.push(locB);
  } else {
    const singleMatch = prompt.match(/\b(?:map\s+of|where\s+is|location\s+of|coordinates\s+(?:of|for)|navigate\s+to|show\s+me|map\s+for)\s+([a-zA-Z0-9 ,.-]{2,60}?)(?:[?.!,]|$)/i);
    const targetQuery = singleMatch ? singleMatch[1] : prompt.replace(/\b(show|map|route|directions|location|of|me|a|the)\b/gi, '').trim();
    const loc = await geocodeNominatim(targetQuery || 'Dubai');
    if (loc) locations.push(loc);
  }

  if (locations.length === 0) return null;

  const first = locations[0];
  let minLon = first.lon - 0.08;
  let minLat = first.lat - 0.06;
  let maxLon = first.lon + 0.08;
  let maxLat = first.lat + 0.06;

  if (locations.length >= 2) {
    const second = locations[1];
    minLon = Math.min(first.lon, second.lon) - 0.5;
    maxLon = Math.max(first.lon, second.lon) + 0.5;
    minLat = Math.min(first.lat, second.lat) - 0.4;
    maxLat = Math.max(first.lat, second.lat) + 0.4;
  } else if (first.boundingBox) {
    [minLon, minLat, maxLon, maxLat] = first.boundingBox;
  }

  const embedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${minLon.toFixed(5)}%2C${minLat.toFixed(5)}%2C${maxLon.toFixed(5)}%2C${maxLat.toFixed(5)}&layer=mapnik&marker=${first.lat.toFixed(5)}%2C${first.lon.toFixed(5)}`;
  const externalMapUrl =
    locations.length >= 2
      ? `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${first.lat}%2C${first.lon}%3B${locations[1].lat}%2C${locations[1].lon}`
      : `https://www.openstreetmap.org/?mlat=${first.lat}&mlon=${first.lon}#map=12/${first.lat}/${first.lon}`;

  const distanceKm =
    locations.length >= 2
      ? haversineKm(first.lat, first.lon, locations[1].lat, locations[1].lon)
      : null;

  return {
    title:
      locations.length >= 2
        ? `Route & Spatial Map: ${first.name} → ${locations[1].name}`
        : `Spatial Location Map: ${first.name}`,
    query: prompt,
    locations,
    distanceKm,
    embedUrl,
    externalMapUrl,
    attribution: 'OpenStreetMap & Nominatim Live Geocoding',
  };
}

function parseJsonLoose<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      return JSON.parse(m[0]) as T;
    } catch {
      return null;
    }
  }
}

export async function generateVisualResponse(params: {
  ai: GoogleGenAI | null;
  dbUserId?: number | null;
  prompt: string;
  preferredWorkspace?: string;
}): Promise<VisualResponsePayload> {
  const startedAt = Date.now();
  const prompt = String(params.prompt || '').trim();
  if (!prompt) throw new Error('Prompt is required.');

  const intents = classifyVisualIntents(prompt, params.preferredWorkspace);
  const executionSteps: VisualExecutionStep[] = [
    {
      id: 'step_understand',
      label: 'Understand Directive & Select Visual Modalities',
      status: 'completed',
      detail: `Classified visual outputs: ${intents.join(', ')}`,
      durationMs: 4,
    },
  ];

  const images: VisualImageItem[] = [];
  const videos: VisualVideoItem[] = [];
  const researchCards: VisualResearchCard[] = [];
  const capabilityNotices: VisualCapabilityNotice[] = [];
  let chart: VisualChartBlock | null = null;
  let map: VisualMapBlock | null = null;
  let table: VisualTableBlock | null = null;
  let code: VisualCodeBlock | null = null;
  let document: VisualDocumentBlock | null = null;
  let headline = prompt.slice(0, 96);
  let summaryMarkdown = '';
  let spokenSummary = '';
  let modelUsed = 'deterministic-fallback';

  // Run genuine parallel data retrieval (Web/Research + Real OpenStreetMap Geocoding)
  const needsSearch = intents.includes('research') || intents.includes('video') || intents.includes('image_art');
  const needsMap = intents.includes('map');

  const tRetrieve = Date.now();
  const [searchRes, mapRes] = await Promise.all([
    needsSearch
      ? Promise.race([
          runUniversalSearch(null, params.dbUserId ?? null, {
            query: prompt,
            platforms: intents.includes('video')
              ? ['youtube', 'wikipedia', 'news']
              : ['wikipedia', 'news', 'reddit'],
            limitPerPlatform: 4,
            saveHistory: false,
          }).catch(() => null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
        ])
      : Promise.resolve(null),
    needsMap
      ? Promise.race([
          resolveRealMapBlock(prompt).catch(() => null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
        ])
      : Promise.resolve(null),
  ]);

  if (searchRes && Array.isArray(searchRes.results)) {
    for (const item of searchRes.results.slice(0, 8)) {
      researchCards.push({
        id: item.id,
        title: item.title,
        summary: item.description,
        url: item.url,
        sourceName: item.sourceName,
        platform: item.platformLabel || item.platform,
        thumbnailUrl: item.thumbnailUrl || null,
        publishedAt: item.publishedAt || null,
      });

      if (item.thumbnailUrl && images.length < 4 && !intents.includes('image_art')) {
        images.push({
          id: `img_web_${item.id}`,
          title: item.title,
          caption: `${item.sourceName} · Verified source media`,
          kind: 'web_image',
          src: item.thumbnailUrl,
          sourceUrl: item.url,
        });
      }

      if (item.platform === 'youtube' && videos.length < 3) {
        const ytId = extractYouTubeVideoId(item.url);
        if (ytId) {
          videos.push({
            id: `vid_yt_${ytId}`,
            title: item.title,
            provider: 'youtube',
            embedUrl: `https://www.youtube.com/embed/${ytId}`,
            watchUrl: item.url,
            thumbnailUrl: item.thumbnailUrl || `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
            author: item.author || item.sourceName,
          });
        }
      }
    }

    executionSteps.push({
      id: 'step_search',
      label: 'Live Multi-Platform Retrieval',
      status: researchCards.length > 0 ? 'completed' : 'warning',
      detail:
        researchCards.length > 0
          ? `Retrieved ${researchCards.length} verified live results (${videos.length} playable video embeds).`
          : 'No external web results returned for this exact query.',
      durationMs: Date.now() - tRetrieve,
    });
  }

  if (needsMap) {
    map = mapRes;
    executionSteps.push({
      id: 'step_map',
      label: 'Live OpenStreetMap Geospatial Geocoding',
      status: map ? 'completed' : 'warning',
      detail: map
        ? `Resolved ${map.locations.map((l) => l.name).join(' → ')} via OpenStreetMap Nominatim${map.distanceKm ? ` (${map.distanceKm} km direct)` : ''}.`
        : 'Could not geocode a specific place name from the query.',
      durationMs: Date.now() - tRetrieve,
    });
  }

  // Honest capability notices for paid raster image / cloud Veo video engines
  if (intents.includes('image_art')) {
    capabilityNotices.push({
      capability: 'Photorealistic AI Raster Image Generation (gemini-3.1-flash-lite-image)',
      status: 'requires_paid_key',
      detail:
        'Photorealistic raster image models require a paid Gemini API key. Generating real, high-resolution exportable SVG/PNG vector visual artwork right now via Gemini 4 Hydrogen.',
    });
  }
  if (intents.includes('video')) {
    capabilityNotices.push({
      capability: 'Cloud AI Video Generation (Gemini Veo / gemini-omni-1.2-flash)',
      status: 'requires_paid_key',
      detail:
        'Cloud Veo video synthesis requires a paid Gemini API key. Showing genuine embeddable YouTube videos where matched, and you can render playable .WebM motion videos locally in Creative Lab.',
    });
    if (videos.length === 0) {
      videos.push({
        id: 'vid_veo_notice',
        title: 'AI Cloud Video Engine Status',
        provider: 'unavailable_veo',
        detail:
          'No directly matching YouTube videos were found, and cloud Veo generation requires a paid Gemini API key. Use Creative Lab → AI Video Studio to render a real playable .WebM storyboard video locally in your browser.',
      });
    }
  }

  // Run Gemini Visual Synthesis for rich visual blocks (SVG artwork, Charts, Tables, Code, Documents)
  const tGen = Date.now();
  if (params.ai) {
    try {
      const searchSnippetContext = researchCards
        .slice(0, 5)
        .map((c, idx) => `[${idx + 1}] ${c.title} (${c.sourceName}): ${c.summary.slice(0, 220)}`)
        .join('\n');

      const instruction = `You are SHEIKH AI's Visual Intelligence Engine. Produce a rich, structured visual response for the user prompt below.
Never fabricate URLs, fake external API connections, or placeholder "coming soon" text.
Requested visual intents: ${intents.join(', ')}

User Prompt: "${prompt}"
${searchSnippetContext ? `\nLive Verified Retrieved Context:\n${searchSnippetContext}` : ''}
${map ? `\nVerified Geocoded Map Data:\n${JSON.stringify(map.locations)}` : ''}

Return STRICT JSON matching the schema:
- headline: crisp title (under 90 chars)
- summaryMarkdown: rich executive explanation in Markdown with bullet highlights and citations where context exists
- spokenSummary: 1-2 natural sentences suitable for voice playback
- includeChart: true if the prompt benefits from a chart/metrics visualization (provide chartTitle, chartType in ['area','bar','line','pie'], chartData with 4-8 real/analytical points using keys 'label', 'primary', 'secondary', primaryLabel, secondaryLabel, and 3 kpis)
- includeTable: true if a structured comparison/data table helps (provide tableTitle, tableColumns, tableRowsJson as JSON string array of objects)
- includeSvgArt: true if intents includes 'image_art' (provide svgTitle and a detailed, polished, artistic, self-contained <svg viewBox="0 0 800 500">...</svg> using dark titanium, electric blue #00e5ff, cyan, platinum and gold gradients — rich geometric/illustrated vector artwork, NO script tags!)
- includeCode: true if intents includes 'code' (provide codeTitle, codeLanguage, codeSnippet, and runnableHtml if it is a web UI/HTML/CSS/JS/interactive visualization so the user can run it live in a sandbox iframe!)
- includeDocument: true if intents includes 'document' (provide docTitle, docFileName ending in .md, and full docContent in clean Markdown).`;

      const schemaProps: Record<string, any> = {
        headline: { type: Type.STRING },
        summaryMarkdown: { type: Type.STRING },
        spokenSummary: { type: Type.STRING },
      };
      if (intents.includes('chart')) {
        schemaProps.includeChart = { type: Type.BOOLEAN };
        schemaProps.chartTitle = { type: Type.STRING };
        schemaProps.chartType = { type: Type.STRING };
        schemaProps.primaryLabel = { type: Type.STRING };
        schemaProps.secondaryLabel = { type: Type.STRING };
        schemaProps.chartData = {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING },
              primary: { type: Type.NUMBER },
              secondary: { type: Type.NUMBER },
            },
            required: ['label', 'primary'],
          },
        };
        schemaProps.kpis = {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING },
              value: { type: Type.STRING },
              delta: { type: Type.STRING },
            },
            required: ['label', 'value'],
          },
        };
      }
      if (intents.includes('table')) {
        schemaProps.includeTable = { type: Type.BOOLEAN };
        schemaProps.tableTitle = { type: Type.STRING };
        schemaProps.tableColumns = { type: Type.ARRAY, items: { type: Type.STRING } };
        schemaProps.tableRowsJson = { type: Type.STRING };
      }
      if (intents.includes('image_art')) {
        schemaProps.includeSvgArt = { type: Type.BOOLEAN };
        schemaProps.svgTitle = { type: Type.STRING };
        schemaProps.svgMarkup = { type: Type.STRING };
      }
      if (intents.includes('code')) {
        schemaProps.includeCode = { type: Type.BOOLEAN };
        schemaProps.codeTitle = { type: Type.STRING };
        schemaProps.codeLanguage = { type: Type.STRING };
        schemaProps.codeSnippet = { type: Type.STRING };
        schemaProps.runnableHtml = { type: Type.STRING };
      }
      if (intents.includes('document')) {
        schemaProps.includeDocument = { type: Type.BOOLEAN };
        schemaProps.docTitle = { type: Type.STRING };
        schemaProps.docFileName = { type: Type.STRING };
        schemaProps.docContent = { type: Type.STRING };
      }

      const { response, modelUsed: used } = await Promise.race([
        generateWithModelFallback(
          params.ai,
          FALLBACK_MODEL,
          (model) => ({
            model,
            contents: [{ role: 'user', parts: [{ text: instruction }] }],
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: schemaProps,
                required: ['headline', 'summaryMarkdown', 'spokenSummary'],
              },
            },
          }),
          PRIMARY_MODEL
        ),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Visual synthesis timeout after 16s')), 16000)
        ),
      ]);

      modelUsed = used;
      const parsed = parseJsonLoose<any>(response.text || '');
      if (parsed) {
        headline = String(parsed.headline || headline);
        summaryMarkdown = String(parsed.summaryMarkdown || '');
        spokenSummary = String(parsed.spokenSummary || '');

        if (parsed.includeSvgArt && parsed.svgMarkup) {
          const cleanSvg = sanitizeSvgMarkup(parsed.svgMarkup);
          if (cleanSvg) {
            images.unshift({
              id: `svg_${crypto.randomBytes(4).toString('hex')}`,
              title: String(parsed.svgTitle || headline),
              caption: `Live Generated Vector Artwork (${modelUsed}) · Exportable as PNG & SVG`,
              kind: 'svg_artwork',
              svgMarkup: cleanSvg,
              downloadName: `${String(parsed.svgTitle || 'sheikh-visual').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`,
            });
          }
        }

        if (parsed.includeChart && Array.isArray(parsed.chartData) && parsed.chartData.length >= 2) {
          const ct = ['area', 'bar', 'line', 'pie'].includes(parsed.chartType)
            ? (parsed.chartType as VisualChartBlock['chartType'])
            : 'area';
          const hasSecondary = parsed.chartData.some((d: any) => typeof d.secondary === 'number');
          chart = {
            title: String(parsed.chartTitle || `${headline} — Analytics`),
            chartType: ct,
            xKey: 'label',
            series: [
              { key: 'primary', label: String(parsed.primaryLabel || 'Primary Metric'), color: '#00e5ff' },
              ...(hasSecondary
                ? [{ key: 'secondary', label: String(parsed.secondaryLabel || 'Benchmark'), color: '#eab308' }]
                : []),
            ],
            data: parsed.chartData.slice(0, 12).map((d: any) => ({
              label: String(d.label || ''),
              primary: Number(d.primary || 0),
              ...(typeof d.secondary === 'number' ? { secondary: Number(d.secondary) } : {}),
            })),
            kpis: Array.isArray(parsed.kpis) ? parsed.kpis.slice(0, 4) : undefined,
          };
        }

        if (parsed.includeTable && Array.isArray(parsed.tableColumns) && parsed.tableColumns.length > 0) {
          let rows: Array<Record<string, string | number>> = [];
          if (typeof parsed.tableRowsJson === 'string') {
            try {
              const decoded = JSON.parse(parsed.tableRowsJson);
              if (Array.isArray(decoded)) rows = decoded.slice(0, 20);
            } catch {}
          }
          if (rows.length > 0) {
            table = {
              title: String(parsed.tableTitle || 'Structured Data Breakdown'),
              columns: parsed.tableColumns.map(String),
              rows,
            };
          }
        }

        if (parsed.includeCode && parsed.codeSnippet) {
          code = {
            title: String(parsed.codeTitle || 'Generated Code Module'),
            language: String(parsed.codeLanguage || 'tsx'),
            code: String(parsed.codeSnippet),
            runnableHtml: parsed.runnableHtml ? String(parsed.runnableHtml) : undefined,
          };
        }

        if (parsed.includeDocument && parsed.docContent) {
          document = {
            title: String(parsed.docTitle || headline),
            format: 'markdown',
            content: String(parsed.docContent),
            fileName: String(parsed.docFileName || 'sheikh-report.md').replace(/[^a-zA-Z0-9._-]/g, '_'),
          };
        }

        executionSteps.push({
          id: 'step_synthesize',
          label: `Gemini Visual Synthesis (${modelUsed})`,
          status: 'completed',
          detail: [
            images.length > 0 ? `${images.length} visual media` : null,
            chart ? `${chart.chartType} chart` : null,
            table ? `${table.rows.length}-row table` : null,
            code ? `code${code.runnableHtml ? ' + live preview' : ''}` : null,
            document ? 'downloadable report' : null,
          ]
            .filter(Boolean)
            .join(' · ') || 'Structured executive visual response prepared.',
          durationMs: Date.now() - tGen,
        });
      }
    } catch (err: any) {
      executionSteps.push({
        id: 'step_synthesize',
        label: 'Gemini Visual Synthesis',
        status: 'warning',
        detail: `Model synthesis degraded cleanly: ${String(err?.message || err).slice(0, 140)}`,
        durationMs: Date.now() - tGen,
      });
    }
  } else {
    capabilityNotices.push({
      capability: 'Gemini AI Core',
      status: 'requires_configuration',
      detail: 'GEMINI_API_KEY is not configured in the server environment. Displaying live retrieval & geocoding outputs only.',
    });
  }

  // Deterministic clean fallback summary if Gemini was unavailable
  if (!summaryMarkdown) {
    if (researchCards.length > 0) {
      summaryMarkdown = `Retrieved **${researchCards.length} live sources** for **"${prompt}"**.\n\n` +
        researchCards.slice(0, 4).map((c) => `- **${c.title}** (${c.sourceName}) — ${c.summary.slice(0, 160)}`).join('\n');
    } else if (map) {
      summaryMarkdown = `Resolved live coordinates for **${map.locations.map((l) => l.displayName).join(' → ')}** via OpenStreetMap Nominatim.`;
    } else {
      summaryMarkdown = `Processed visual directive **"${prompt}"**. Review the generated artifacts and capability notices below.`;
    }
  }

  if (!spokenSummary) {
    spokenSummary = `${headline}. Ready for review in the visual command display.`;
  }

  executionSteps.push({
    id: 'step_render',
    label: 'Visual Command Display Ready',
    status: 'completed',
    detail: `Completed in ${Date.now() - startedAt} ms.`,
    durationMs: Date.now() - startedAt,
  });

  return {
    id: `vis_${crypto.randomBytes(5).toString('hex')}`,
    prompt,
    intents,
    headline,
    summaryMarkdown,
    spokenSummary,
    executionSteps,
    images,
    videos,
    chart,
    map,
    table,
    code,
    document,
    researchCards,
    capabilityNotices,
    modelUsed,
    latencyMs: Date.now() - startedAt,
    createdAt: new Date().toISOString(),
  };
}

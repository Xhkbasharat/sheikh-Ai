import { GoogleGenAI, Type } from '@google/genai';
import { nextNumericId, requireUserUid, toDate, userCol } from '../lib/firestore.ts';
import { generateWithModelFallback } from './geminiResilience.ts';
import type { CreativeAsset, PresentationDeck } from '../types/database.ts';

const guestAssets = new Map<string, CreativeAsset[]>();

function mapAsset(raw: Record<string, any>): CreativeAsset {
  return {
    id: Number(raw.id),
    kind: (raw.kind || 'copy') as CreativeAsset['kind'],
    title: String(raw.title || 'Creative Asset'),
    prompt: String(raw.prompt || ''),
    content: String(raw.content || ''),
    metadata: raw.metadataJson || {},
    createdAt: raw.createdAt ? toDate(raw.createdAt).toISOString() : new Date().toISOString(),
  };
}

export async function saveCreativeAsset(
  userId: number | null | undefined,
  input: {
    kind: CreativeAsset['kind'];
    title: string;
    prompt: string;
    content: string;
    metadata?: Record<string, unknown>;
  },
  sessionKey = 'guest'
): Promise<CreativeAsset> {
  const now = new Date();
  const asset: CreativeAsset = {
    id: nextNumericId(),
    kind: input.kind,
    title: String(input.title || 'Untitled Asset').slice(0, 240),
    prompt: String(input.prompt || '').slice(0, 4000),
    content: String(input.content || '').slice(0, 195000),
    metadata: input.metadata || {},
    createdAt: now.toISOString(),
  };

  if (!userId || userId <= 0) {
    const arr = guestAssets.get(sessionKey) || [];
    arr.unshift(asset);
    guestAssets.set(sessionKey, arr.slice(0, 40));
    return asset;
  }

  const uid = await requireUserUid(userId);
  await userCol(uid, 'creativeAssets')
    .doc(String(asset.id))
    .set({
      id: asset.id,
      uid,
      kind: asset.kind,
      title: asset.title,
      prompt: asset.prompt,
      content: asset.content,
      metadataJson: asset.metadata || {},
      createdAt: now,
    });
  return asset;
}

export async function listCreativeAssets(
  userId: number | null | undefined,
  sessionKey = 'guest'
): Promise<CreativeAsset[]> {
  if (!userId || userId <= 0) {
    return guestAssets.get(sessionKey) || [];
  }
  const uid = await requireUserUid(userId);
  const snap = await userCol(uid, 'creativeAssets').get();
  return snap.docs
    .map((d) => mapAsset(d.data()))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 50);
}

export async function deleteCreativeAsset(
  userId: number | null | undefined,
  assetId: number,
  sessionKey = 'guest'
): Promise<boolean> {
  if (!userId || userId <= 0) {
    const arr = guestAssets.get(sessionKey) || [];
    guestAssets.set(
      sessionKey,
      arr.filter((a) => a.id !== assetId)
    );
    return true;
  }
  const uid = await requireUserUid(userId);
  await userCol(uid, 'creativeAssets').doc(String(assetId)).delete();
  return true;
}

export async function generateVectorSvgDesign(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  params: {
    title: string;
    prompt: string;
    style?: 'logo' | 'poster' | 'badge';
    primaryColor?: string;
    secondaryColor?: string;
  },
  sessionKey = 'guest'
): Promise<{ asset: CreativeAsset; svgMarkup: string }> {
  const title = String(params.title || 'SHEIKH STUDIO').trim().slice(0, 100);
  const prompt = String(params.prompt || 'Futuristic geometric emblem').trim().slice(0, 2000);
  const primary = /^#[0-9a-fA-F]{6}$/.test(params.primaryColor || '') ? params.primaryColor! : '#38BDF8';
  const secondary = /^#[0-9a-fA-F]{6}$/.test(params.secondaryColor || '') ? params.secondaryColor! : '#0B1221';
  const style = params.style || 'logo';

  let svgMarkup = '';
  if (ai) {
    try {
      const { response } = await generateWithModelFallback(
        ai,
        'gemini-4-hydrogen',
        (m) => ({
          model: m,
          contents: `Create a clean, crisp, self-contained vector SVG (${style === 'poster' ? 'viewBox="0 0 800 1000"' : 'viewBox="0 0 512 512"'}) for:\nBrand/Title: "${title}"\nConcept: "${prompt}"\nColors: Primary ${primary}, Background/Accent ${secondary}.\nRules:\n1. Return ONLY raw valid <svg ...>...</svg> markup with no script tags, no external hrefs, no foreignObject.\n2. Use clean geometric primitives (circle, polygon, path, rect, linearGradient, text) with legible contrast.`,
        }),
        'gemini-3.1-flash-lite'
      );
      const raw = (response.text || '').trim();
      const match = raw.match(/<svg[\s\S]*<\/svg>/i);
      if (match && !/<script|onload=|onerror=|foreignObject/i.test(match[0])) {
        svgMarkup = match[0];
      }
    } catch {
      svgMarkup = '';
    }
  }

  if (!svgMarkup) {
    const safeTitle = title.replace(/[<>&"]/g, '');
    const safeSub = prompt.slice(0, 48).replace(/[<>&"]/g, '');
    svgMarkup =
      style === 'poster'
        ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${secondary}" />
      <stop offset="100%" stop-color="#05070D" />
    </linearGradient>
    <linearGradient id="accGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${primary}" />
      <stop offset="100%" stop-color="#E2E8F0" />
    </linearGradient>
  </defs>
  <rect width="800" height="1000" fill="url(#bgGrad)" />
  <circle cx="400" cy="400" r="210" fill="none" stroke="${primary}" stroke-width="3" stroke-opacity="0.7" />
  <circle cx="400" cy="400" r="155" fill="none" stroke="#94A3B8" stroke-width="1.5" stroke-dasharray="10 8" />
  <polygon points="400,220 556,490 244,490" fill="none" stroke="url(#accGrad)" stroke-width="4" />
  <circle cx="400" cy="390" r="34" fill="${primary}" fill-opacity="0.22" stroke="${primary}" stroke-width="2.5" />
  <text x="400" y="730" text-anchor="middle" fill="#F8FAFC" font-family="sans-serif" font-size="48" font-weight="700" letter-spacing="4">${safeTitle}</text>
  <text x="400" y="785" text-anchor="middle" fill="#94A3B8" font-family="monospace" font-size="18">${safeSub}</text>
</svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="logoBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${secondary}" />
      <stop offset="100%" stop-color="#06080D" />
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="96" fill="url(#logoBg)" />
  <polygon points="256,74 414,165 414,347 256,438 98,347 98,165" fill="none" stroke="${primary}" stroke-width="8" />
  <circle cx="256" cy="240" r="78" fill="${primary}" fill-opacity="0.16" stroke="${primary}" stroke-width="4" />
  <text x="256" y="472" text-anchor="middle" fill="#F8FAFC" font-family="sans-serif" font-size="28" font-weight="700" letter-spacing="3">${safeTitle.slice(0, 18)}</text>
</svg>`;
  }

  const asset = await saveCreativeAsset(
    userId,
    {
      kind: 'svg_design',
      title: `${title} (${style.toUpperCase()})`,
      prompt,
      content: svgMarkup,
      metadata: { style, primaryColor: primary, secondaryColor: secondary },
    },
    sessionKey
  );

  return { asset, svgMarkup };
}

export async function generatePresentationDeck(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  params: { topic: string; audience?: string; slideCount?: number; themeColor?: string },
  sessionKey = 'guest'
): Promise<{ deck: PresentationDeck; asset: CreativeAsset }> {
  const topic = String(params.topic || '').trim().slice(0, 400);
  if (!topic) throw new Error('Presentation topic is required.');
  const slideCount = Math.min(10, Math.max(3, Number(params.slideCount || 6)));
  const themeColor = /^#[0-9a-fA-F]{6}$/.test(params.themeColor || '') ? params.themeColor! : '#38BDF8';

  let deckTitle = topic;
  let subtitle = params.audience ? `Prepared for ${params.audience}` : 'Executive Strategy Deck';
  let slides: PresentationDeck['slides'] = [];

  if (ai) {
    try {
      const { response } = await generateWithModelFallback(
        ai,
        'gemini-4-hydrogen',
        (m) => ({
          model: m,
          contents: `Create a ${slideCount}-slide executive presentation deck on: "${topic}". Audience: ${params.audience || 'Decision makers'}.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                subtitle: { type: Type.STRING },
                slides: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                      speakerNotes: { type: Type.STRING },
                      visualCue: { type: Type.STRING },
                    },
                    required: ['title', 'bullets', 'speakerNotes', 'visualCue'],
                  },
                },
              },
              required: ['title', 'subtitle', 'slides'],
            },
          },
        }),
        'gemini-3.1-flash-lite'
      );
      const parsed = JSON.parse(response.text || '{}');
      if (parsed.title) deckTitle = String(parsed.title);
      if (parsed.subtitle) subtitle = String(parsed.subtitle);
      if (Array.isArray(parsed.slides)) {
        slides = parsed.slides.slice(0, slideCount).map((s: any, idx: number) => ({
          slideNumber: idx + 1,
          title: String(s.title || `Slide ${idx + 1}`),
          bullets: Array.isArray(s.bullets) ? s.bullets.map(String).slice(0, 6) : [],
          speakerNotes: String(s.speakerNotes || ''),
          visualCue: String(s.visualCue || 'Clean metric comparison layout'),
        }));
      }
    } catch {
      slides = [];
    }
  }

  if (slides.length === 0) {
    slides = Array.from({ length: slideCount }, (_, idx) => ({
      slideNumber: idx + 1,
      title: idx === 0 ? deckTitle : `Section ${idx}: Strategic Pillar`,
      bullets: ['Core objective alignment', 'Measurable operational target', 'Next step & owner'],
      speakerNotes: `Present section ${idx + 1} concisely.`,
      visualCue: 'High-contrast titanium summary card',
    }));
  }

  const markdownExport = [
    `# ${deckTitle}`,
    `_${subtitle}_`,
    '',
    ...slides.map(
      (s) =>
        `---\n## Slide ${s.slideNumber}: ${s.title}\n${s.bullets.map((b) => `- ${b}`).join('\n')}\n\n**Speaker Notes:** ${s.speakerNotes}\n`
    ),
  ].join('\n');

  const htmlExport = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${deckTitle.replace(/</g, '&lt;')}</title>
<style>body{font-family:system-ui,sans-serif;background:#06080D;color:#E2E8F0;margin:0;padding:32px}
.slide{max-width:900px;margin:0 auto 28px;padding:36px;border-radius:16px;background:#0F1522;border:1px solid rgba(148,163,184,0.2)}
.num{font-family:monospace;color:${themeColor};font-size:12px;text-transform:uppercase;letter-spacing:.15em}
h1,h2{color:#fff}li{margin:8px 0;line-height:1.5}</style></head>
<body><header class="slide"><div class="num">Presentation Deck</div><h1>${deckTitle.replace(/</g, '&lt;')}</h1><p>${subtitle.replace(/</g, '&lt;')}</p></header>
${slides
  .map(
    (s) =>
      `<section class="slide"><div class="num">Slide ${s.slideNumber}</div><h2>${s.title.replace(/</g, '&lt;')}</h2><ul>${s.bullets
        .map((b) => `<li>${b.replace(/</g, '&lt;')}</li>`)
        .join('')}</ul><p style="color:#94A3B8;font-size:13px">${s.speakerNotes.replace(/</g, '&lt;')}</p></section>`
  )
  .join('\n')}</body></html>`;

  const deck: PresentationDeck = { title: deckTitle, subtitle, themeColor, slides, htmlExport, markdownExport };

  const asset = await saveCreativeAsset(
    userId,
    {
      kind: 'presentation',
      title: deckTitle,
      prompt: topic,
      content: markdownExport,
      metadata: { slideCount: slides.length, themeColor },
    },
    sessionKey
  );

  return { deck, asset };
}

export async function generateCreativeCopy(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  params: { format: string; prompt: string; tone?: string },
  sessionKey = 'guest'
): Promise<CreativeAsset> {
  if (!ai) {
    throw new Error('GEMINI_API_KEY is required for AI copywriting.');
  }
  const prompt = String(params.prompt || '').trim().slice(0, 3000);
  if (!prompt) throw new Error('Creative prompt is required.');
  const format = String(params.format || 'Brand Story').slice(0, 80);
  const tone = String(params.tone || 'Executive, clear, memorable').slice(0, 120);

  const { response } = await generateWithModelFallback(
    ai,
    'gemini-4-hydrogen',
    (m) => ({
      model: m,
      contents: `Write high-craft original creative writing (${format}) with tone "${tone}" based on:\n${prompt}\n\nFormat cleanly in Markdown.`,
    }),
    'gemini-3.1-flash-lite'
  );

  const content = (response.text || '').trim();
  return saveCreativeAsset(
    userId,
    {
      kind: 'copy',
      title: `${format}: ${prompt.slice(0, 56)}`,
      prompt,
      content,
      metadata: { format, tone },
    },
    sessionKey
  );
}

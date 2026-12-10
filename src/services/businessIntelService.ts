import { GoogleGenAI, Type } from '@google/genai';
import { generateWithModelFallback } from './geminiResilience.ts';
import type { BusinessReport } from '../types/database.ts';

export async function generateBusinessIntelligenceReport(
  ai: GoogleGenAI | null,
  params: { topic: string; industry?: string; budgetContext?: string }
): Promise<BusinessReport> {
  const topic = String(params.topic || '').trim().slice(0, 400);
  if (!topic) throw new Error('Business intelligence topic is required.');

  if (ai) {
    try {
      const { response } = await generateWithModelFallback(
        ai,
        'gemini-4-hydrogen',
        (m) => ({
          model: m,
          contents: `Generate an executive Business & Market Intelligence report for:
Topic: "${topic}"
Industry/Context: ${params.industry || 'Technology & Digital Services'}
Budget/Scale Notes: ${params.budgetContext || 'Early growth / mid-market'}

Rules:
- Label financial/KPI figures clearly as benchmark targets or scenario assumptions, NEVER present invented historical revenue as verified fact.
- Provide 3-4 realistic competitor archetypes/players, SWOT analysis, 4 quantitative KPI baseline vs target benchmarks, explicit assumptions, and a 5-point presentation outline.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                executiveSummaryMarkdown: { type: Type.STRING },
                competitors: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      positioning: { type: Type.STRING },
                      strengths: { type: Type.STRING },
                      gaps: { type: Type.STRING },
                    },
                    required: ['name', 'positioning', 'strengths', 'gaps'],
                  },
                },
                swot: {
                  type: Type.OBJECT,
                  properties: {
                    strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                    weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
                    opportunities: { type: Type.ARRAY, items: { type: Type.STRING } },
                    threats: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['strengths', 'weaknesses', 'opportunities', 'threats'],
                },
                kpis: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      metric: { type: Type.STRING },
                      baseline: { type: Type.NUMBER },
                      target: { type: Type.NUMBER },
                      unit: { type: Type.STRING },
                    },
                    required: ['metric', 'baseline', 'target', 'unit'],
                  },
                },
                assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
                presentationOutline: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['executiveSummaryMarkdown', 'competitors', 'swot', 'kpis', 'assumptions', 'presentationOutline'],
            },
          },
        }),
        'gemini-3.1-flash-lite'
      );
      const parsed = JSON.parse(response.text || '{}');
      return {
        topic,
        generatedAt: new Date().toISOString(),
        executiveSummaryMarkdown: String(parsed.executiveSummaryMarkdown || ''),
        competitors: Array.isArray(parsed.competitors) ? parsed.competitors.slice(0, 6) : [],
        swot: parsed.swot || { strengths: [], weaknesses: [], opportunities: [], threats: [] },
        kpis: Array.isArray(parsed.kpis) ? parsed.kpis.slice(0, 6) : [],
        assumptions: Array.isArray(parsed.assumptions) ? parsed.assumptions.map(String) : [],
        presentationOutline: Array.isArray(parsed.presentationOutline) ? parsed.presentationOutline.map(String) : [],
      };
    } catch {
      // Deterministic scaffold fallback below
    }
  }

  return {
    topic,
    generatedAt: new Date().toISOString(),
    executiveSummaryMarkdown: `## Strategic Brief: ${topic}\nBenchmark business intelligence scaffold generated. Connect GEMINI_API_KEY for full multi-competitor deep synthesis.`,
    competitors: [
      {
        name: 'Incumbent Enterprise Leader',
        positioning: 'Broad suite, enterprise contracts',
        strengths: 'Distribution & compliance certifications',
        gaps: 'Slower onboarding and rigid UX',
      },
      {
        name: 'AI-Native Challenger',
        positioning: 'Fast self-serve automation',
        strengths: 'Rapid iteration & modern workflows',
        gaps: 'Limited enterprise governance depth',
      },
    ],
    swot: {
      strengths: ['Unified execution workflows', 'Human-in-the-loop auditability'],
      weaknesses: ['Brand awareness among conservative buyers'],
      opportunities: ['Mid-market operational automation demand'],
      threats: ['Incumbent bundling and price compression'],
    },
    kpis: [
      { metric: 'Activation Rate', baseline: 32, target: 58, unit: '%' },
      { metric: 'Weekly Retention', baseline: 45, target: 72, unit: '%' },
      { metric: 'Time to Value', baseline: 24, target: 6, unit: 'hrs' },
      { metric: 'Net NPS Target', baseline: 28, target: 52, unit: 'pts' },
    ],
    assumptions: [
      'KPI baselines and targets represent planning scenarios rather than audited historical financials.',
      'Market conditions assume stable cloud compute unit costs.',
    ],
    presentationOutline: [
      '1. Problem Statement & Strategic Opportunity',
      '2. Competitive Landscape & Differentiation',
      '3. SWOT Risk Mitigation',
      '4. KPI Targets & Milestone Roadmap',
    ],
  };
}

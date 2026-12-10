import { GoogleGenAI, Type } from '@google/genai';
import * as XLSX from 'xlsx';
import { generateWithModelFallback } from './geminiResilience.ts';
import { nextNumericId, requireUserUid, userCol } from '../lib/firestore.ts';
import { sanitizeExternalContent } from './promptInjectionGuard.ts';
import { sanitizeFilename } from './fileParserService.ts';
import type {
  CategoricalColumnStats,
  DatasetAnalysisResult,
  DatasetChartSeries,
  DatasetColumnStats,
  DatasetOutlierFinding,
  NumericColumnStats,
} from '../types/database.ts';

function computeQuantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function computeLinearSlope(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return 0;
  return (n * sumXY - sumX * sumY) / denom;
}

function parseRawDatasetInput(params: {
  buffer?: Buffer;
  fileName?: string;
  rawText?: string;
  sheetName?: string;
}): {
  rows: Array<Record<string, unknown>>;
  format: string;
  fileName: string;
  sheetName?: string;
  sheetNames?: string[];
} {
  if (params.buffer && params.fileName) {
    const safeName = sanitizeFilename(params.fileName);
    const lower = safeName.toLowerCase();

    if (lower.endsWith('.json')) {
      const parsed = JSON.parse(params.buffer.toString('utf-8'));
      const rows = Array.isArray(parsed) ? parsed : [parsed];
      return { rows, format: 'JSON', fileName: safeName };
    }

    const workbook = XLSX.read(params.buffer, { type: 'buffer', raw: false });
    const chosenSheet =
      params.sheetName && workbook.SheetNames.includes(params.sheetName)
        ? params.sheetName
        : workbook.SheetNames[0];
    const sheet = workbook.Sheets[chosenSheet];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    const ext = lower.split('.').pop()?.toUpperCase() || 'CSV';
    return {
      rows,
      format: ext,
      fileName: safeName,
      sheetName: chosenSheet,
      sheetNames: workbook.SheetNames,
    };
  }

  const trimmed = String(params.rawText || '').trim();
  if (!trimmed) {
    throw new Error('Dataset input or uploaded CSV/XLSX/JSON file is required.');
  }

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    return { rows, format: 'JSON', fileName: 'pasted_dataset.json' };
  }

  const workbook = XLSX.read(Buffer.from(trimmed, 'utf-8'), { type: 'buffer', raw: false });
  const sheetName = workbook.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetName], {
    defval: '',
  });
  return { rows, format: 'CSV', fileName: 'pasted_dataset.csv', sheetName };
}

export async function analyzeStructuredDataset(
  ai: GoogleGenAI | null,
  params: {
    userId?: number | null;
    buffer?: Buffer;
    fileName?: string;
    rawText?: string;
    sheetName?: string;
    question?: string;
  }
): Promise<DatasetAnalysisResult> {
  const start = Date.now();
  const parsed = parseRawDatasetInput(params);

  if (!parsed.rows || parsed.rows.length === 0) {
    throw new Error('Parsed dataset contains 0 rows.');
  }

  const rows = parsed.rows.slice(0, 10000);
  const columns = Array.from(new Set(rows.flatMap((r) => Object.keys(r || {}))));
  if (columns.length === 0) {
    throw new Error('Dataset contains no recognizable column headers.');
  }

  const columnStats: DatasetColumnStats[] = [];
  const outliers: DatasetOutlierFinding[] = [];
  const cleaningSuggestions: string[] = [];

  // Duplicate row check
  const rowSignatures = new Set<string>();
  let duplicateCount = 0;
  for (const r of rows) {
    const sig = JSON.stringify(r);
    if (rowSignatures.has(sig)) duplicateCount++;
    else rowSignatures.add(sig);
  }
  if (duplicateCount > 0) {
    cleaningSuggestions.push(
      `Remove or inspect ${duplicateCount} exact duplicate row(s) (${((duplicateCount / rows.length) * 100).toFixed(1)}% of rows).`
    );
  }

  const numericCols: NumericColumnStats[] = [];
  const categoricalCols: CategoricalColumnStats[] = [];

  for (const col of columns) {
    const rawValues = rows.map((r) => r?.[col]);
    const nonEmpty = rawValues.filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
    const missing = rows.length - nonEmpty.length;

    if (missing > 0) {
      cleaningSuggestions.push(
        `Column "${col}" has ${missing} missing value(s) (${((missing / rows.length) * 100).toFixed(1)}%) — consider median/mode imputation or filtering.`
      );
    }

    const numericIndexed = rawValues
      .map((v, idx) => {
        if (v === null || v === undefined || String(v).trim() === '') return null;
        const n = typeof v === 'number' ? v : Number(String(v).replace(/[$,%\s,]/g, ''));
        return Number.isFinite(n) ? { idx, n } : null;
      })
      .filter((x): x is { idx: number; n: number } => x !== null);

    if (nonEmpty.length > 0 && numericIndexed.length >= Math.max(2, Math.floor(nonEmpty.length * 0.85))) {
      const nums = numericIndexed.map((x) => x.n);
      const sorted = [...nums].sort((a, b) => a - b);
      const sum = nums.reduce((a, b) => a + b, 0);
      const mean = sum / nums.length;
      const median = computeQuantile(sorted, 0.5);
      const q1 = computeQuantile(sorted, 0.25);
      const q3 = computeQuantile(sorted, 0.75);
      const iqr = q3 - q1;
      const variance = nums.reduce((acc, v) => acc + (v - mean) ** 2, 0) / nums.length;
      const stdDev = Math.sqrt(variance);
      const slope = computeLinearSlope(nums);
      const normalizedSlope = mean !== 0 ? slope / Math.abs(mean) : slope;
      const trendDirection: 'upward' | 'downward' | 'flat' =
        normalizedSlope > 0.01 ? 'upward' : normalizedSlope < -0.01 ? 'downward' : 'flat';

      const lowerFence = q1 - 1.5 * iqr;
      const upperFence = q3 + 1.5 * iqr;
      const colOutlierIndices: number[] = [];

      for (const item of numericIndexed) {
        const z = stdDev > 0 ? (item.n - mean) / stdDev : 0;
        const isIqrOutlier = iqr > 0 && (item.n < lowerFence || item.n > upperFence);
        const isZOutlier = Math.abs(z) >= 2.5;
        if (isIqrOutlier || isZOutlier) {
          colOutlierIndices.push(item.idx);
          if (outliers.length < 40) {
            outliers.push({
              rowIndex: item.idx + 1,
              column: col,
              value: Number(item.n.toFixed(4)),
              zScore: Number(z.toFixed(2)),
              reason: isIqrOutlier
                ? `Outside IQR fences [${lowerFence.toFixed(2)}, ${upperFence.toFixed(2)}]`
                : `|z-score| >= 2.5 (z=${z.toFixed(2)})`,
            });
          }
        }
      }

      if (numericIndexed.length < nonEmpty.length) {
        cleaningSuggestions.push(
          `Column "${col}" mixes numeric entries with ${nonEmpty.length - numericIndexed.length} non-numeric string(s) — coerce or strip text units.`
        );
      }

      const stat: NumericColumnStats = {
        column: col,
        type: 'numeric',
        count: numericIndexed.length,
        missing,
        min: Number(sorted[0].toFixed(4)),
        max: Number(sorted[sorted.length - 1].toFixed(4)),
        sum: Number(sum.toFixed(4)),
        mean: Number(mean.toFixed(4)),
        median: Number(median.toFixed(4)),
        stdDev: Number(stdDev.toFixed(4)),
        q1: Number(q1.toFixed(4)),
        q3: Number(q3.toFixed(4)),
        iqr: Number(iqr.toFixed(4)),
        trendSlope: Number(slope.toFixed(4)),
        trendDirection,
        outlierCount: colOutlierIndices.length,
        outlierIndices: colOutlierIndices.slice(0, 20),
      };
      columnStats.push(stat);
      numericCols.push(stat);
    } else {
      const freq = new Map<string, number>();
      for (const val of nonEmpty) {
        const key = String(val).trim();
        freq.set(key, (freq.get(key) || 0) + 1);
      }
      const topValues = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([value, count]) => ({ value, count }));

      if (freq.size <= 1 && nonEmpty.length > 5) {
        cleaningSuggestions.push(`Column "${col}" is constant (only 1 unique value) and adds zero variance.`);
      }

      const stat: CategoricalColumnStats = {
        column: col,
        type: 'categorical',
        count: nonEmpty.length,
        missing,
        uniqueValues: freq.size,
        topValues,
      };
      columnStats.push(stat);
      categoricalCols.push(stat);
    }
  }

  // Build interactive Recharts series deterministically
  const charts: DatasetChartSeries[] = [];
  const labelCol = categoricalCols[0]?.column || columns[0];

  if (numericCols.length > 0) {
    const primaryNumCols = numericCols.slice(0, 3).map((c) => c.column);
    const seriesRows = rows.slice(0, 40).map((r, idx) => {
      const point: Record<string, string | number> = {
        label: String(r[labelCol] ?? `Row ${idx + 1}`).slice(0, 24),
      };
      for (const colName of primaryNumCols) {
        const raw = r[colName];
        const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').replace(/[$,%\s,]/g, ''));
        point[colName] = Number.isFinite(n) ? Number(n.toFixed(4)) : 0;
      }
      return point;
    });

    charts.push({
      title: `Sequential Trend: ${primaryNumCols.join(' vs ')}`,
      chartType: 'line',
      xKey: 'label',
      yKeys: primaryNumCols,
      data: seriesRows,
    });

    // Category aggregation bar chart if we have both a categorical label and a numeric column
    if (categoricalCols[0] && numericCols[0]) {
      const catName = categoricalCols[0].column;
      const numName = numericCols[0].column;
      const grouped = new Map<string, { sum: number; count: number }>();
      for (const r of rows) {
        const key = String(r[catName] ?? 'Unknown').trim() || 'Unknown';
        const n = Number(String(r[numName] ?? '').replace(/[$,%\s,]/g, ''));
        if (Number.isFinite(n)) {
          const cur = grouped.get(key) || { sum: 0, count: 0 };
          cur.sum += n;
          cur.count += 1;
          grouped.set(key, cur);
        }
      }
      const aggData = Array.from(grouped.entries())
        .map(([category, v]) => ({
          category: category.slice(0, 22),
          total: Number(v.sum.toFixed(2)),
          average: Number((v.sum / v.count).toFixed(2)),
        }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 12);

      if (aggData.length > 0) {
        charts.push({
          title: `${numName} by ${catName}`,
          chartType: 'bar',
          xKey: 'category',
          yKeys: ['total', 'average'],
          data: aggData,
        });
      }
    }
  } else if (categoricalCols[0]) {
    charts.push({
      title: `Distribution: ${categoricalCols[0].column}`,
      chartType: 'bar',
      xKey: 'value',
      yKeys: ['count'],
      data: categoricalCols[0].topValues,
    });
  }

  // Generate AI commentary & explicit Methodology/Assumptions grounded in computed stats
  const sampleSanitized = sanitizeExternalContent(
    JSON.stringify(rows.slice(0, 8)),
    `dataset:${parsed.fileName}`
  );
  const warnings = [...sampleSanitized.warnings];

  const defaultMethodology =
    'Descriptive metrics computed deterministically on server: population standard deviation, quartiles (linear interpolation Q1/Q3), Tukey IQR fences [Q1 - 1.5*IQR, Q3 + 1.5*IQR], |z-score| >= 2.5 outlier flags, and ordinary least-squares sequential row slope.';
  const defaultAssumptions = [
    `Analyzed ${rows.length} rows (up to 10,000-row safety window) across ${columns.length} columns.`,
    'Missing or empty cells are excluded from numeric denominators rather than coerced to zero.',
    'Trend slopes assume sequential row ordering represents a meaningful progression (e.g., chronological index).',
    'Statistical associations do not imply causal relationships without controlled testing.',
  ];

  let insightsMarkdown = `### Dataset Summary\nParsed **${rows.length}** rows and **${columns.length}** columns from \`${parsed.fileName}\` (${parsed.format}). Detected **${outliers.length}** outlier value(s) and **${cleaningSuggestions.length}** cleaning recommendation(s).`;
  let methodologyNotes = defaultMethodology;
  let assumptions = defaultAssumptions;

  if (ai) {
    try {
      const { response: llmResp } = await generateWithModelFallback(
        ai,
        'gemini-3.1-flash-lite',
        (model) => ({
          model,
          contents: `You are the SHEIKH AI Data Analysis Agent.
User Question: "${params.question || 'Provide key business insights, trends, anomalies, and actionable recommendations.'}"

Verified Deterministic Statistics (USE ONLY THESE EXACT NUMBERS — NEVER INVENT FIGURES):
- File: ${parsed.fileName} (${parsed.format}), Rows: ${rows.length}, Columns: ${columns.length}
- Column Stats: ${JSON.stringify(columnStats)}
- Detected Outliers (first 15): ${JSON.stringify(outliers.slice(0, 15))}
- Automated Cleaning Suggestions: ${JSON.stringify(cleaningSuggestions)}

Sample Rows (untrusted data preview):
${sampleSanitized.wrappedForLlm}

Return JSON with:
1. "insightsMarkdown": Crisp executive report interpreting the verified trends, category leaders, outliers, and business takeaways.
2. "methodologyNotes": Clear explanation of the statistical methodology applied to arrive at these conclusions.
3. "assumptions": Array of explicit analytical assumptions and limitations.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                insightsMarkdown: { type: Type.STRING },
                methodologyNotes: { type: Type.STRING },
                assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['insightsMarkdown', 'methodologyNotes', 'assumptions'],
            },
          },
        })
      );
      const llmJson = JSON.parse(llmResp.text || '{}');
      if (llmJson.insightsMarkdown) insightsMarkdown = String(llmJson.insightsMarkdown);
      if (llmJson.methodologyNotes) methodologyNotes = String(llmJson.methodologyNotes);
      if (Array.isArray(llmJson.assumptions) && llmJson.assumptions.length > 0) {
        assumptions = llmJson.assumptions.map(String);
      }
    } catch {
      // Fall back cleanly to deterministic summary if Gemini fails
    }
  }

  const result: DatasetAnalysisResult = {
    title: `${parsed.fileName}${parsed.sheetName ? ` (${parsed.sheetName})` : ''}`,
    fileName: parsed.fileName,
    format: parsed.format,
    sheetName: parsed.sheetName,
    sheetNames: parsed.sheetNames,
    rowCount: rows.length,
    columnCount: columns.length,
    columns,
    columnStats,
    outliers,
    cleaningSuggestions,
    charts,
    previewRows: rows.slice(0, 25),
    insightsMarkdown,
    methodologyNotes,
    assumptions,
    warnings: Array.from(new Set(warnings)),
    latencyMs: Date.now() - start,
  };

  if (params.userId) {
    try {
      const uid = await requireUserUid(params.userId);
      const id = nextNumericId();
      await userCol(uid, 'datasetAnalyses').doc(String(id)).set({
        id,
        uid,
        userId: params.userId,
        title: result.title,
        fileName: result.fileName,
        format: result.format,
        rowCount: result.rowCount,
        columnCount: result.columnCount,
        summaryStatsJson: { columnStats },
        outliersJson: outliers as unknown as Array<Record<string, unknown>>,
        cleaningSuggestionsJson: cleaningSuggestions,
        insightsMarkdown,
        methodologyNotes,
        createdAt: new Date(),
      });
      result.id = id;
    } catch {
      // Non-fatal persistence warning
    }
  }

  return result;
}

export async function generateChartFromPrompt(
  ai: GoogleGenAI | null,
  params: { userId?: number | null; prompt: string }
): Promise<DatasetAnalysisResult> {
  const prompt = String(params.prompt || '').trim();
  if (!prompt) throw new Error('Chart prompt or data description is required.');

  // 1. Detect if user supplied inline CSV/JSON or key:value numeric pairs directly in the prompt
  const hasMultilineCsv = prompt.includes('\n') && /,/.test(prompt) && /\d/.test(prompt);
  const inlinePairs = Array.from(prompt.matchAll(/\b([A-Za-z][A-Za-z0-9 _-]{1,24})\s*[:=]\s*(-?\d+(?:\.\d+)?)\b/g));

  let csvText = '';
  let sourceLabel = 'Illustrative Sample Dataset';
  let customTitle = 'Generated Data Visualization';

  if (hasMultilineCsv) {
    csvText = prompt;
    sourceLabel = 'User-Provided Inline CSV';
    customTitle = 'User Dataset Chart';
  } else if (inlinePairs.length >= 2) {
    csvText = ['category,value', ...inlinePairs.map((m) => `${m[1].trim()},${m[2]}`)].join('\n');
    sourceLabel = 'User-Provided Inline Metrics';
    customTitle = 'Prompt Metrics Chart';
  } else if (ai) {
    try {
      const { response } = await generateWithModelFallback(ai, 'gemini-3.1-flash-lite', (model) => ({
        model,
        contents: `Generate a clean, realistic, well-structured tabular dataset in JSON to visualize for this chart request: "${prompt}".
If the user did not supply exact figures, create a representative illustrative dataset with 6 to 8 rows, 1 categorical/time x-axis column ("label") and 2 numeric metric columns.
Return STRICT JSON: { "title": string, "isSample": boolean, "rows": Array<Record<string, string | number>> }.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              isSample: { type: Type.BOOLEAN },
              rows: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    primary_value: { type: Type.NUMBER },
                    comparison_value: { type: Type.NUMBER },
                  },
                  required: ['label', 'primary_value'],
                },
              },
            },
            required: ['title', 'rows'],
          },
        },
      }));
      const parsed = JSON.parse(response.text || '{}');
      if (Array.isArray(parsed.rows) && parsed.rows.length >= 2) {
        const headers: string[] = Array.from(
          new Set<string>(parsed.rows.flatMap((r: Record<string, unknown>) => Object.keys(r)))
        );
        const lines = [
          headers.join(','),
          ...parsed.rows.map((r: Record<string, unknown>) =>
            headers.map((h) => JSON.stringify(r[h] ?? '')).join(',')
          ),
        ];
        csvText = lines.join('\n');
        customTitle = String(parsed.title || customTitle);
        sourceLabel = parsed.isSample === false ? 'Grounded Reference Dataset' : 'Illustrative Sample Dataset';
      }
    } catch {
      csvText = '';
    }
  }

  if (!csvText) {
    csvText = [
      'month,revenue_usd,operating_cost_usd,active_users',
      '2026-01,142000,88000,1240',
      '2026-02,151500,90200,1315',
      '2026-03,164000,93000,1410',
      '2026-04,159000,95500,1395',
      '2026-05,178000,97200,1520',
      '2026-06,192500,101000,1640',
    ].join('\n');
    customTitle = 'Monthly Performance Chart (Sample Dataset)';
    sourceLabel = 'Illustrative Sample Dataset';
  }

  const analysis = await analyzeStructuredDataset(ai, {
    userId: params.userId,
    rawText: csvText,
    question: prompt,
  });

  return {
    ...analysis,
    title: `${customTitle}`,
    fileName: sourceLabel,
    assumptions: [`Data Source: ${sourceLabel}`, ...(analysis.assumptions || [])],
  };
}


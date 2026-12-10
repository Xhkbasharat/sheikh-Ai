import { GoogleGenAI, Type } from '@google/genai';
import { generateWithModelFallback } from './geminiResilience.ts';
import type { CodingAssistantResult, CodingTaskMode } from '../types/database.ts';

const EXTENSION_BY_LANGUAGE: Record<string, string> = {
  Python: 'solution.py',
  JavaScript: 'index.js',
  TypeScript: 'solution.ts',
  React: 'Component.tsx',
  HTML: 'index.html',
  CSS: 'styles.css',
  SQL: 'query.sql',
  Java: 'Solution.java',
  Go: 'main.go',
  Rust: 'main.rs',
  Bash: 'script.sh',
};

export async function runCodingAssistant(
  ai: GoogleGenAI | null,
  params: {
    mode: CodingTaskMode;
    language: string;
    prompt: string;
    inputCode?: string;
    secondaryCode?: string;
    errorTrace?: string;
  }
): Promise<CodingAssistantResult> {
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const start = Date.now();
  const language = (params.language || 'TypeScript').trim();
  const prompt = (params.prompt || '').trim();
  const inputCode = (params.inputCode || '').slice(0, 30000);
  const secondaryCode = (params.secondaryCode || '').slice(0, 30000);
  const errorTrace = (params.errorTrace || '').slice(0, 8000);

  if (!prompt && !inputCode && !errorTrace) {
    throw new Error('Please provide a coding prompt, source code, or error trace.');
  }

  const modeDirectives: Record<CodingTaskMode, string> = {
    generate: `Write clean, modular, production-ready ${language} code implementing the user request. Include edge-case validation and clear typing.`,
    explain: `Explain how the provided ${language} code works step by step, covering control flow, time/space complexity, side effects, and subtle pitfalls.`,
    debug: `Diagnose bugs in the provided ${language} code, identify exact root causes, and provide the corrected code in primaryCode while keeping the original in comparisonCode.`,
    error_analysis: `Analyze the error trace and source code thoroughly. Explain why the failure occurs, exact stack frame cause, and provide the verified fix in primaryCode.`,
    refactor: `Refactor the provided ${language} code for readability, modularity, maintainability, and clean architecture without altering external behavior.`,
    optimize: `Optimize the provided ${language} code for performance, memory efficiency, and algorithmic complexity, explaining the before/after Big-O impact.`,
    documentation: `Generate thorough JSDoc/docstring/inline technical documentation and usage examples for the provided ${language} code.`,
    api_examples: `Generate clean, idiomatic ${language} API client/server integration examples with error handling, timeouts, and typed responses.`,
    sql_generate: `Write accurate, injection-safe SQL (PostgreSQL compatible unless specified) with indexes/CTE notes and query plan considerations.`,
    compare: `Compare Code A and Code B in detail: correctness, security, performance, readability, and recommend an improved unified version in primaryCode.`,
  };

  const fullPrompt = [
    `Mode: ${params.mode} | Target Language: ${language}`,
    modeDirectives[params.mode] || modeDirectives.generate,
    prompt ? `\nUser Directive:\n${prompt}` : '',
    inputCode ? `\nPrimary Input Code:\n\`\`\`\n${inputCode}\n\`\`\`` : '',
    secondaryCode ? `\nSecondary Comparison Code:\n\`\`\`\n${secondaryCode}\n\`\`\`` : '',
    errorTrace ? `\nError / Stack Trace:\n\`\`\`\n${errorTrace}\n\`\`\`` : '',
    `\nSTRICT HONESTY & SECURITY RULES:
- Never claim to have executed the code inside a server shell or test runner.
- Point out any unsafe patterns (eval, SQL string interpolation, XSS, SSRF, hardcoded secrets) if present.
- Return valid JSON matching the schema:
  - explanationMarkdown: concise architectural & line-level explanation in Markdown
  - primaryCode: raw clean ${language} code WITHOUT markdown backtick fences
  - comparisonCode: optional baseline/alternative raw code WITHOUT markdown backtick fences
  - suggestedFileName: realistic filename for download
  - warnings: array of security/edge-case warnings (empty if none)`,
  ]
    .filter(Boolean)
    .join('\n');

  const { response, modelUsed } = await generateWithModelFallback(
    ai,
    'gemini-3.1-flash-lite',
    (model) => ({
      model,
      contents: fullPrompt,
      config: {
        systemInstruction:
          'You are the SHEIKH AI Principal Software Architect & Coding Agent. Deliver clean, idiomatic, production-grade code and honest static analysis.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            explanationMarkdown: { type: Type.STRING },
            primaryCode: { type: Type.STRING },
            comparisonCode: { type: Type.STRING },
            suggestedFileName: { type: Type.STRING },
            warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['explanationMarkdown', 'primaryCode', 'suggestedFileName', 'warnings'],
        },
      },
    })
  );

  const parsed = JSON.parse(response.text || '{}');
  return {
    mode: params.mode,
    language,
    modelUsed,
    explanationMarkdown: String(parsed.explanationMarkdown || 'Engineering analysis complete.'),
    primaryCode: String(parsed.primaryCode || '').replace(/^```[\w-]*\n|```$/g, '').trim(),
    comparisonCode: parsed.comparisonCode
      ? String(parsed.comparisonCode).replace(/^```[\w-]*\n|```$/g, '').trim()
      : inputCode || undefined,
    suggestedFileName: String(
      parsed.suggestedFileName || EXTENSION_BY_LANGUAGE[language] || 'output.txt'
    ),
    warnings: Array.isArray(parsed.warnings) ? parsed.warnings.map(String) : [],
    latencyMs: Date.now() - start,
  };
}

import path from 'path';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { extractText } from 'unpdf';
import { sanitizeExternalContent } from './promptInjectionGuard.ts';

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB per file
export const MAX_TEXT_EXTRACT_CHARS = 250_000;

export const ALLOWED_DOCUMENT_EXTENSIONS = new Set([
  '.pdf',
  '.docx',
  '.xlsx',
  '.xls',
  '.csv',
  '.tsv',
  '.pptx',
  '.txt',
  '.md',
  '.json',
  '.py',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.sql',
  '.html',
  '.css',
  '.java',
]);

export const ALLOWED_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
export const ALLOWED_AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.webm', '.aac']);
export const ALLOWED_VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.avi']);

export interface ParsedPageSection {
  pageNumber: number | null;
  sectionTitle: string;
  text: string;
}

export interface ParsedSpreadsheetTable {
  sheetName: string;
  headers: string[];
  rows: Array<Record<string, unknown>>;
  markdownTable: string;
}

export interface ParsedDocumentResult {
  fileName: string;
  safeTitle: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number;
  sections: ParsedPageSection[];
  tables: ParsedSpreadsheetTable[];
  sheetNames: string[];
  slideCount: number;
  fullText: string;
  cleanText: string;
  wrappedForLlm: string;
  injectionWarnings: string[];
}

export interface DocumentChunkItem {
  chunkIndex: number;
  pageNumber: number | null;
  sectionTitle: string;
  content: string;
  tokenEstimate: number;
}

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(String(rawName || 'untitled.txt'))
    .replace(/[\x00-\x1F\x7F]/g, '')
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .trim();
  return base || 'document.txt';
}

export function validateUploadedFile(
  file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
  category: 'document' | 'image' | 'audio' | 'video' | 'any'
): { safeName: string; ext: string; mimeType: string } {
  const safeName = sanitizeFilename(file.originalname);
  const ext = path.extname(safeName).toLowerCase();

  if (!file.buffer || file.size <= 0) {
    throw new Error(`Uploaded file "${safeName}" is empty.`);
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`File "${safeName}" exceeds the 25 MB security limit.`);
  }

  const isDoc = ALLOWED_DOCUMENT_EXTENSIONS.has(ext);
  const isImg = ALLOWED_IMAGE_EXTENSIONS.has(ext);
  const isAud = ALLOWED_AUDIO_EXTENSIONS.has(ext);
  const isVid = ALLOWED_VIDEO_EXTENSIONS.has(ext);

  if (category === 'document' && !isDoc) {
    throw new Error(`Unsupported document format "${ext || 'unknown'}". Supported: PDF, DOCX, XLSX, CSV, PPTX, TXT, MD, JSON, and code files.`);
  }
  if (category === 'image' && !isImg) {
    throw new Error(`Unsupported image format "${ext || 'unknown'}". Supported: PNG, JPG, JPEG, WEBP, GIF.`);
  }
  if (category === 'audio' && !isAud) {
    throw new Error(`Unsupported audio format "${ext || 'unknown'}". Supported: MP3, WAV, OGG, M4A, WEBM, AAC.`);
  }
  if (category === 'video' && !isVid) {
    throw new Error(`Unsupported video format "${ext || 'unknown'}". Supported: MP4, WEBM, MOV, AVI.`);
  }
  if (category === 'any' && !isDoc && !isImg && !isAud && !isVid) {
    throw new Error(`Unsupported file extension "${ext || 'unknown'}".`);
  }

  return {
    safeName,
    ext,
    mimeType: file.mimetype || inferMimeTypeFromExtension(ext),
  };
}

export function inferMimeTypeFromExtension(ext: string): string {
  const map: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xls': 'application/vnd.ms-excel',
    '.csv': 'text/csv',
    '.tsv': 'text/tab-separated-values',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.webm': 'video/webm',
    '.aac': 'audio/aac',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.avi': 'video/x-msvideo',
  };
  return map[ext.toLowerCase()] || 'application/octet-stream';
}

function rowsToMarkdownTable(headers: string[], rows: Array<Record<string, unknown>>, maxRows = 60): string {
  if (headers.length === 0) return '';
  const escapeCell = (val: unknown) =>
    String(val ?? '')
      .replace(/\|/g, '\\|')
      .replace(/\r?\n/g, ' ')
      .slice(0, 120);

  const headerLine = `| ${headers.map(escapeCell).join(' | ')} |`;
  const sepLine = `| ${headers.map(() => '---').join(' | ')} |`;
  const bodyLines = rows
    .slice(0, maxRows)
    .map((r) => `| ${headers.map((h) => escapeCell(r[h])).join(' | ')} |`);

  const suffix = rows.length > maxRows ? `\n\n_(Showing ${maxRows} of ${rows.length} rows)_` : '';
  return [headerLine, sepLine, ...bodyLines].join('\n') + suffix;
}

function splitHtmlIntoSections(html: string): ParsedPageSection[] {
  const sections: ParsedPageSection[] = [];
  const headingParts = html.split(/(?=<h[1-6][^>]*>)/i);
  let idx = 1;

  for (const part of headingParts) {
    const hMatch = part.match(/^<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/i);
    const sectionTitle = hMatch
      ? hMatch[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      : idx === 1
      ? 'Document Overview'
      : `Section ${idx}`;

    const text = part
      .replace(/<tr[^>]*>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<t[dh][^>]*>/gi, ' | ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (text) {
      sections.push({
        pageNumber: null,
        sectionTitle: sectionTitle.slice(0, 120),
        text,
      });
      idx++;
    }
  }

  return sections;
}

function decodeXmlEntities(xmlText: string): string {
  return xmlText
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export async function parseDocumentBuffer(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<ParsedDocumentResult> {
  const safeName = sanitizeFilename(fileName);
  const ext = path.extname(safeName).toLowerCase();
  const safeTitle = safeName.replace(/\.[^.]+$/, '') || safeName;

  let sections: ParsedPageSection[] = [];
  const tables: ParsedSpreadsheetTable[] = [];
  const sheetNames: string[] = [];
  let pageCount = 1;
  let slideCount = 0;

  if (ext === '.pdf') {
    const result = await extractText(new Uint8Array(buffer), { mergePages: false });
    const rawPages = Array.isArray(result.text) ? result.text : [String(result.text || '')];
    pageCount = result.totalPages || rawPages.length || 1;
    sections = rawPages
      .map((pageText, i) => ({
        pageNumber: i + 1,
        sectionTitle: `Page ${i + 1}`,
        text: String(pageText || '').replace(/\s+\n/g, '\n').trim(),
      }))
      .filter((p) => p.text.length > 0);

    if (sections.length === 0) {
      sections = [
        {
          pageNumber: 1,
          sectionTitle: 'Page 1',
          text: '[No extractable embedded text layer found — PDF may contain scanned images.]',
        },
      ];
    }
  } else if (ext === '.docx') {
    const htmlRes = await mammoth.convertToHtml({ buffer });
    sections = splitHtmlIntoSections(htmlRes.value || '');
    if (sections.length === 0) {
      const rawRes = await mammoth.extractRawText({ buffer });
      sections = [
        {
          pageNumber: null,
          sectionTitle: 'Document Body',
          text: String(rawRes.value || '').trim(),
        },
      ];
    }
    pageCount = Math.max(1, Math.ceil(sections.reduce((sum, s) => sum + s.text.length, 0) / 2500));
  } else if (ext === '.xlsx' || ext === '.xls' || ext === '.csv' || ext === '.tsv') {
    const workbook = XLSX.read(buffer, { type: 'buffer', raw: false });
    for (const sName of workbook.SheetNames) {
      sheetNames.push(sName);
      const sheet = workbook.Sheets[sName];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      const headers = Array.from(
        new Set(rows.flatMap((r) => Object.keys(r || {})))
      );
      const markdownTable = rowsToMarkdownTable(headers, rows, 80);
      tables.push({
        sheetName: sName,
        headers,
        rows,
        markdownTable,
      });
      sections.push({
        pageNumber: sheetNames.length,
        sectionTitle: `Sheet: ${sName}`,
        text: `Sheet "${sName}" (${rows.length} rows, ${headers.length} columns)\nHeaders: ${headers.join(', ')}\n\n${markdownTable}`,
      });
    }
    pageCount = Math.max(1, sheetNames.length);
  } else if (ext === '.pptx') {
    const zip = await JSZip.loadAsync(buffer);
    const slideEntries = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
        const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
        return na - nb;
      });

    slideCount = slideEntries.length;
    pageCount = Math.max(1, slideCount);

    for (let i = 0; i < slideEntries.length; i++) {
      const entry = zip.files[slideEntries[i]];
      const xml = await entry.async('string');
      const runs: string[] = [];
      const regex = /<a:t[^>]*>([\s\S]*?)<\/a:t>/gi;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(xml)) !== null) {
        const cleaned = decodeXmlEntities(m[1]).trim();
        if (cleaned) runs.push(cleaned);
      }
      const slideNum = Number(slideEntries[i].match(/slide(\d+)\.xml/i)?.[1] || i + 1);
      sections.push({
        pageNumber: slideNum,
        sectionTitle: `Slide ${slideNum}`,
        text: runs.join(' ') || `[Slide ${slideNum}: visual/non-text elements only]`,
      });
    }
  } else {
    const rawUtf8 = buffer.toString('utf-8');
    const lines = rawUtf8.split(/\r?\n/);
    let currentTitle = 'Section 1';
    let bufferLines: string[] = [];
    let secIdx = 1;

    for (const line of lines) {
      const heading = line.match(/^#{1,4}\s+(.+)$/);
      if (heading) {
        if (bufferLines.join('\n').trim()) {
          sections.push({
            pageNumber: null,
            sectionTitle: currentTitle,
            text: bufferLines.join('\n').trim(),
          });
        }
        currentTitle = heading[1].trim().slice(0, 120);
        bufferLines = [line];
        secIdx++;
      } else {
        bufferLines.push(line);
      }
    }

    if (bufferLines.join('\n').trim() || sections.length === 0) {
      sections.push({
        pageNumber: null,
        sectionTitle: secIdx === 1 ? 'Document Content' : currentTitle,
        text: bufferLines.join('\n').trim() || rawUtf8.trim(),
      });
    }
    pageCount = Math.max(1, Math.ceil(rawUtf8.length / 3000));
  }

  const fullText = sections
    .map((s) => {
      const label = s.pageNumber ? `[${s.sectionTitle} | Page ${s.pageNumber}]` : `[${s.sectionTitle}]`;
      return `${label}\n${s.text}`;
    })
    .join('\n\n')
    .slice(0, MAX_TEXT_EXTRACT_CHARS);

  const sanitized = sanitizeExternalContent(fullText, `uploaded_file:${safeName}`);

  return {
    fileName: safeName,
    safeTitle,
    extension: ext,
    mimeType: mimeType || inferMimeTypeFromExtension(ext),
    sizeBytes: buffer.length,
    pageCount,
    sections,
    tables,
    sheetNames,
    slideCount,
    fullText,
    cleanText: sanitized.cleanText,
    wrappedForLlm: sanitized.wrappedForLlm,
    injectionWarnings: sanitized.warnings,
  };
}

export function chunkParsedDocument(
  parsed: ParsedDocumentResult,
  targetChars = 1100,
  overlapChars = 150
): DocumentChunkItem[] {
  const chunks: DocumentChunkItem[] = [];
  let chunkIndex = 0;

  for (const section of parsed.sections) {
    const clean = section.text.trim();
    if (!clean) continue;

    if (clean.length <= targetChars) {
      chunks.push({
        chunkIndex: chunkIndex++,
        pageNumber: section.pageNumber,
        sectionTitle: section.sectionTitle,
        content: clean,
        tokenEstimate: Math.ceil(clean.length / 4),
      });
      continue;
    }

    let cursor = 0;
    while (cursor < clean.length) {
      let end = Math.min(clean.length, cursor + targetChars);
      if (end < clean.length) {
        const lastSpace = clean.lastIndexOf(' ', end);
        if (lastSpace > cursor + targetChars * 0.5) {
          end = lastSpace;
        }
      }
      const slice = clean.slice(cursor, end).trim();
      if (slice) {
        chunks.push({
          chunkIndex: chunkIndex++,
          pageNumber: section.pageNumber,
          sectionTitle: section.sectionTitle,
          content: slice,
          tokenEstimate: Math.ceil(slice.length / 4),
        });
      }
      if (end >= clean.length) break;
      cursor = Math.max(end - overlapChars, cursor + 200);
    }
  }

  return chunks;
}

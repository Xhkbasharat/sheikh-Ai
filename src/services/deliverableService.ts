import crypto from 'crypto';
import {
  isTransientDbConnectionError,
  nextNumericId,
  requireUserUid,
  toDate,
  userCol,
} from '../lib/firestore.ts';

export type DeliverableFormat = 'pdf' | 'markdown' | 'html' | 'csv' | 'json' | 'svg';

export interface GeneratedDeliverableItem {
  id: string;
  title: string;
  fileName: string;
  format: DeliverableFormat;
  mimeType: string;
  sizeBytes: number;
  downloadUrl: string;
  previewText: string;
  createdByAgent: string;
  createdAt: string;
}

interface StoredDeliverable extends GeneratedDeliverableItem {
  ownerKey: string;
  bufferBase64: string;
}

const sessionDeliverables = new Map<string, StoredDeliverable[]>();
const deliverableById = new Map<string, StoredDeliverable>();

function sanitizeFileSlug(title: string): string {
  const clean = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'sheikh-ai-deliverable';
}

function escapePdfString(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapTextLines(input: string, maxChars = 84): string[] {
  const rawParagraphs = input
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .split('\n');

  const lines: string[] = [];
  for (const para of rawParagraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const w of words) {
      if ((current + ' ' + w).trim().length > maxChars) {
        if (current) lines.push(current);
        current = w;
      } else {
        current = current ? `${current} ${w}` : w;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Generates a valid, compliant multi-page PDF 1.4 document buffer using Helvetica Type-1 fonts.
 */
export function buildValidPdfBuffer(title: string, bodyMarkdown: string, metadata?: { subtitle?: string }): Buffer {
  const wrappedLines = wrapTextLines(bodyMarkdown, 82);
  const linesPerPage = 44;
  const pageChunks: string[][] = [];
  for (let i = 0; i < Math.max(1, wrappedLines.length); i += linesPerPage) {
    pageChunks.push(wrappedLines.slice(i, i + linesPerPage));
  }

  // Object allocation:
  // 1 = Catalog
  // 2 = Pages
  // 3 = Font Helvetica
  // 4 = Font Helvetica-Bold
  // For each page p (0..N-1): PageObj = 5 + p*2, ContentObj = 6 + p*2
  const objects: string[] = [];
  const totalPages = pageChunks.length;
  const pageObjectIds: number[] = [];

  for (let p = 0; p < totalPages; p++) {
    pageObjectIds.push(5 + p * 2);
  }

  objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`;
  objects[3] = `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;
  objects[4] = `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`;

  const generatedDate = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

  pageChunks.forEach((lines, pIdx) => {
    const pageId = 5 + pIdx * 2;
    const contentId = 6 + pIdx * 2;

    const ops: string[] = [];
    // Header
    ops.push('BT');
    ops.push('/F2 13 Tf');
    ops.push('48 756 Td');
    ops.push(`(${escapePdfString(pIdx === 0 ? title.slice(0, 74) : `${title.slice(0, 56)} (cont.)`)}) Tj`);
    ops.push('ET');

    ops.push('BT');
    ops.push('/F1 8.5 Tf');
    ops.push('48 740 Td');
    ops.push(
      `(${escapePdfString(
        `SHEIKH AI INTELLIGENCE BRIEFING | ${metadata?.subtitle || generatedDate} | Page ${pIdx + 1}/${totalPages}`
      )}) Tj`
    );
    ops.push('ET');

    // Divider line
    ops.push('0.5 w 48 732 m 564 732 l S');

    // Body lines
    let cursorY = 712;
    for (const line of lines) {
      if (line.length > 0) {
        ops.push('BT');
        ops.push('/F1 10 Tf');
        ops.push(`48 ${cursorY} Td`);
        ops.push(`(${escapePdfString(line)}) Tj`);
        ops.push('ET');
      }
      cursorY -= 14.5;
    }

    const streamStr = ops.join('\n');
    const streamLen = Buffer.byteLength(streamStr, 'utf8');

    objects[pageId] =
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`;
    objects[contentId] =
      `${contentId} 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamStr}\nendstream\nendobj\n`;
  });

  const chunks: string[] = ['%PDF-1.4\n'];
  const offsets: number[] = [0];
  let bytePos = Buffer.byteLength(chunks[0], 'utf8');

  for (let id = 1; id < objects.length; id++) {
    offsets[id] = bytePos;
    const objStr = objects[id];
    chunks.push(objStr);
    bytePos += Buffer.byteLength(objStr, 'utf8');
  }

  const xrefOffset = bytePos;
  chunks.push(`xref\n0 ${objects.length}\n`);
  chunks.push('0000000000 65535 f \n');
  for (let id = 1; id < objects.length; id++) {
    chunks.push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  chunks.push(`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return Buffer.from(chunks.join(''), 'utf8');
}

function buildHtmlReportDocument(title: string, bodyMarkdown: string): string {
  const escapedTitle = title.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c] || c));
  const escapedBody = bodyMarkdown
    .replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c] || c))
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br/>');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapedTitle} — SHEIKH AI</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #070b14; color: #e2e8f0; margin: 0; padding: 36px 20px; line-height: 1.65; }
    .container { max-width: 860px; margin: 0 auto; background: #0f172a; border: 1px solid rgba(56, 189, 248, 0.35); border-radius: 16px; padding: 32px; box-shadow: 0 24px 60px rgba(0,0,0,0.45); }
    .brand { font-size: 11px; letter-spacing: 0.2em; color: #38bdf8; text-transform: uppercase; margin-bottom: 8px; }
    h1 { margin: 0 0 18px 0; color: #f8fafc; font-size: 26px; }
    .meta { font-size: 12px; color: #94a3b8; border-bottom: 1px solid #1e293b; padding-bottom: 14px; margin-bottom: 20px; }
    .content { font-size: 15px; color: #cbd5e1; white-space: normal; }
  </style>
</head>
<body>
  <div class="container">
    <div class="brand">SHEIKH AI · Beyond Assistance. Into Intelligence.</div>
    <h1>${escapedTitle}</h1>
    <div class="meta">Generated on ${new Date().toUTCString()}</div>
    <div class="content"><p>${escapedBody}</p></div>
  </div>
</body>
</html>`;
}

export async function createDeliverableFile(
  userId: number | null | undefined,
  params: {
    title: string;
    content: string;
    format?: DeliverableFormat;
    createdByAgent?: string;
    sessionKey?: string;
  }
): Promise<GeneratedDeliverableItem> {
  const title = String(params.title || 'SHEIKH AI Report').trim().slice(0, 140);
  const format: DeliverableFormat = ['pdf', 'markdown', 'html', 'csv', 'json', 'svg'].includes(String(params.format))
    ? (params.format as DeliverableFormat)
    : 'pdf';
  const rawContent = String(params.content || title);

  let fileExt = 'pdf';
  let mimeType = 'application/pdf';
  let fileBuffer: Buffer;

  if (format === 'pdf') {
    fileExt = 'pdf';
    mimeType = 'application/pdf';
    fileBuffer = buildValidPdfBuffer(title, rawContent);
  } else if (format === 'html') {
    fileExt = 'html';
    mimeType = 'text/html; charset=utf-8';
    const isFullHtml = /<!doctype html|<html/i.test(rawContent);
    fileBuffer = Buffer.from(isFullHtml ? rawContent : buildHtmlReportDocument(title, rawContent), 'utf8');
  } else if (format === 'csv') {
    fileExt = 'csv';
    mimeType = 'text/csv; charset=utf-8';
    fileBuffer = Buffer.from(rawContent, 'utf8');
  } else if (format === 'json') {
    fileExt = 'json';
    mimeType = 'application/json; charset=utf-8';
    fileBuffer = Buffer.from(rawContent, 'utf8');
  } else if (format === 'svg') {
    fileExt = 'svg';
    mimeType = 'image/svg+xml; charset=utf-8';
    fileBuffer = Buffer.from(rawContent, 'utf8');
  } else {
    fileExt = 'md';
    mimeType = 'text/markdown; charset=utf-8';
    fileBuffer = Buffer.from(`# ${title}\n\n${rawContent}\n`, 'utf8');
  }

  const slug = sanitizeFileSlug(title);
  const id = `deliv_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const fileName = `${slug}.${fileExt}`;
  const ownerKey = userId && userId > 0 ? `uid:${userId}` : params.sessionKey || 'guest';

  const record: StoredDeliverable = {
    id,
    title,
    fileName,
    format,
    mimeType,
    sizeBytes: fileBuffer.length,
    downloadUrl: `/api/deliverables/${encodeURIComponent(id)}/download`,
    previewText: rawContent.slice(0, 320),
    createdByAgent: params.createdByAgent || 'document',
    createdAt: new Date().toISOString(),
    ownerKey,
    bufferBase64: fileBuffer.toString('base64'),
  };

  deliverableById.set(id, record);
  const list = sessionDeliverables.get(ownerKey) || [];
  list.unshift(record);
  sessionDeliverables.set(ownerKey, list.slice(0, 40));

  if (userId && userId > 0 && fileBuffer.length < 700_000) {
    try {
      const uid = await requireUserUid(userId);
      const numId = nextNumericId();
      await userCol(uid, 'generatedDeliverables').doc(id).set({
        id,
        numericId: numId,
        uid,
        userId,
        title: record.title,
        fileName: record.fileName,
        format: record.format,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        downloadUrl: record.downloadUrl,
        previewText: record.previewText,
        createdByAgent: record.createdByAgent,
        bufferBase64: record.bufferBase64,
        createdAt: new Date(),
      });
    } catch (err) {
      if (!isTransientDbConnectionError(err)) {
        console.warn('[DeliverableService] Non-fatal cloud persist warning:', err instanceof Error ? err.message : err);
      }
    }
  }

  const { bufferBase64: _hidden, ownerKey: _owner, ...publicMeta } = record;
  return publicMeta;
}

export async function listDeliverables(
  userId: number | null | undefined,
  sessionKey = 'guest'
): Promise<GeneratedDeliverableItem[]> {
  const ownerKey = userId && userId > 0 ? `uid:${userId}` : sessionKey;
  const local = (sessionDeliverables.get(ownerKey) || []).map(({ bufferBase64: _b, ownerKey: _o, ...meta }) => meta);

  if (userId && userId > 0) {
    try {
      const uid = await requireUserUid(userId);
      const snap = await userCol(uid, 'generatedDeliverables').get();
      const cloudItems: GeneratedDeliverableItem[] = snap.docs
        .map((d) => {
          const data = d.data() || {};
          const item: GeneratedDeliverableItem = {
            id: String(data.id || d.id),
            title: String(data.title || 'Report'),
            fileName: String(data.fileName || 'report.pdf'),
            format: (data.format || 'pdf') as DeliverableFormat,
            mimeType: String(data.mimeType || 'application/pdf'),
            sizeBytes: Number(data.sizeBytes || 0),
            downloadUrl: String(data.downloadUrl || `/api/deliverables/${encodeURIComponent(String(data.id || d.id))}/download`),
            previewText: String(data.previewText || ''),
            createdByAgent: String(data.createdByAgent || 'document'),
            createdAt: toDate(data.createdAt).toISOString(),
          };
          if (typeof data.bufferBase64 === 'string' && !deliverableById.has(item.id)) {
            deliverableById.set(item.id, { ...item, ownerKey, bufferBase64: data.bufferBase64 });
          }
          return item;
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const seen = new Set(cloudItems.map((c) => c.id));
      for (const l of local) {
        if (!seen.has(l.id)) cloudItems.unshift(l);
      }
      return cloudItems.slice(0, 40);
    } catch {
      return local;
    }
  }
  return local;
}

export async function getDeliverableForDownload(
  id: string,
  userId?: number | null
): Promise<{ fileName: string; mimeType: string; buffer: Buffer } | null> {
  const mem = deliverableById.get(id);
  if (mem) {
    return {
      fileName: mem.fileName,
      mimeType: mem.mimeType,
      buffer: Buffer.from(mem.bufferBase64, 'base64'),
    };
  }
  if (userId && userId > 0) {
    try {
      const uid = await requireUserUid(userId);
      const snap = await userCol(uid, 'generatedDeliverables').doc(id).get();
      if (snap.exists) {
        const d = snap.data() || {};
        if (typeof d.bufferBase64 === 'string') {
          return {
            fileName: String(d.fileName || 'sheikh-report.pdf'),
            mimeType: String(d.mimeType || 'application/pdf'),
            buffer: Buffer.from(d.bufferBase64, 'base64'),
          };
        }
      }
    } catch {
      return null;
    }
  }
  return null;
}

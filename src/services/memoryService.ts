import { GoogleGenAI, Type } from '@google/genai';
import { adminDb } from '../lib/firebase-admin.ts';
import {
  cosineSimilarity,
  nextNumericId,
  requireUserUid,
  toDate,
  toDateOrNull,
  toIso,
  toIsoOrNull,
  userCol,
  type UserProfileDoc,
} from '../lib/firestore.ts';
import {
  decryptMemoryText,
  detectSecretOrCredential,
  encryptMemoryText,
  hashNormalizedContent,
} from '../lib/crypto.ts';

export type MemoryType = 'short_term' | 'long_term' | 'semantic' | 'episodic' | 'task';
export type ConsentStatus = 'approved' | 'pending' | 'rejected';

export interface CreateMemoryInput {
  memoryType: MemoryType;
  category: string;
  title: string;
  content: string;
  isSensitive?: boolean;
  consentStatus?: ConsentStatus;
  confidence?: number;
  importance?: number;
  sourceConversationId?: string;
  metadataJson?: Record<string, unknown>;
  ttlHours?: number;
}

export interface SerializedMemory {
  id: number;
  memoryType: MemoryType;
  category: string;
  title: string;
  content: string;
  isEncrypted: boolean;
  isSensitive: boolean;
  consentStatus: ConsentStatus;
  confidence: number;
  importance: number;
  sourceConversationId: string | null;
  metadataJson: Record<string, unknown>;
  hasEmbedding: boolean;
  expiresAt: string | null;
  lastAccessedAt: string;
  createdAt: string;
  updatedAt: string;
  similarity?: number;
}

interface MemoryDoc {
  id: number;
  uid: string;
  userId: number;
  memoryType: string;
  category: string;
  title: string;
  content: string;
  isEncrypted: boolean;
  isSensitive: boolean;
  consentStatus: string;
  confidence: number;
  importance: number;
  sourceConversationId: string | null;
  contentHash: string;
  metadataJson: Record<string, unknown>;
  embedding: number[] | null;
  expiresAt: Date | null;
  lastAccessedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export async function generateEmbedding(
  ai: GoogleGenAI | null,
  text: string
): Promise<number[] | null> {
  if (!ai || !text.trim()) return null;
  try {
    const result = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: text.slice(0, 6000),
      config: { outputDimensionality: 768 },
    });
    const values = result.embeddings?.[0]?.values;
    if (Array.isArray(values) && values.length === 768) {
      return values;
    }
    return null;
  } catch (err) {
    console.warn('Embedding generation fallback (unavailable):', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function writeAuditLog(
  userId: number,
  action: string,
  targetType: string,
  targetId: string | null,
  details: string
) {
  try {
    const uid = await requireUserUid(userId);
    const id = nextNumericId();
    await userCol(uid, 'memoryAuditLogs').doc(String(id)).set({
      id,
      uid,
      userId,
      action,
      targetType,
      targetId,
      details,
      createdAt: new Date(),
    });
  } catch (err) {
    console.error('Failed to write memory audit log:', err);
  }
}

function mapMemoryDoc(data: Record<string, any>): MemoryDoc {
  return {
    id: Number(data.id),
    uid: String(data.uid || ''),
    userId: Number(data.userId),
    memoryType: String(data.memoryType || 'long_term'),
    category: String(data.category || 'General'),
    title: String(data.title || ''),
    content: String(data.content || ''),
    isEncrypted: Boolean(data.isEncrypted),
    isSensitive: Boolean(data.isSensitive),
    consentStatus: String(data.consentStatus || 'approved'),
    confidence: Number(data.confidence ?? 0.95),
    importance: Number(data.importance ?? 5),
    sourceConversationId: data.sourceConversationId ?? null,
    contentHash: String(data.contentHash || ''),
    metadataJson: (data.metadataJson as Record<string, unknown>) || {},
    embedding: Array.isArray(data.embedding) ? data.embedding : null,
    expiresAt: toDateOrNull(data.expiresAt),
    lastAccessedAt: toDate(data.lastAccessedAt),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

function serializeMemoryRow(row: MemoryDoc, similarity?: number): SerializedMemory {
  const plainContent = row.isEncrypted ? decryptMemoryText(row.content) : row.content;
  return {
    id: row.id,
    memoryType: row.memoryType as MemoryType,
    category: row.category,
    title: row.title,
    content: plainContent,
    isEncrypted: row.isEncrypted,
    isSensitive: row.isSensitive,
    consentStatus: row.consentStatus as ConsentStatus,
    confidence: row.confidence,
    importance: row.importance,
    sourceConversationId: row.sourceConversationId,
    metadataJson: row.metadataJson || {},
    hasEmbedding: Array.isArray(row.embedding) && row.embedding.length === 768,
    expiresAt: toIsoOrNull(row.expiresAt),
    lastAccessedAt: toIso(row.lastAccessedAt),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
    ...(typeof similarity === 'number' ? { similarity } : {}),
  };
}

export async function applyRetentionPolicy(userId: number, retentionDays: number) {
  try {
    const uid = await requireUserUid(userId);
    const snap = await userCol(uid, 'memories').get();
    if (snap.empty) return;

    const nowMs = Date.now();
    const cutoffMs = retentionDays > 0 ? nowMs - retentionDays * 86400_000 : null;
    const toDelete = snap.docs.filter((docSnap) => {
      const d = docSnap.data();
      const exp = toDateOrNull(d.expiresAt);
      if (exp && exp.getTime() < nowMs) return true;
      if (cutoffMs !== null && toDate(d.createdAt).getTime() < cutoffMs) return true;
      return false;
    });

    for (let i = 0; i < toDelete.length; i += 400) {
      const batch = adminDb.batch();
      for (const docSnap of toDelete.slice(i, i + 400)) {
        batch.delete(docSnap.ref);
      }
      await batch.commit();
    }
  } catch (err) {
    console.error('Failed to apply retention policy:', err);
  }
}

export async function listUserMemories(
  userId: number,
  filters?: { memoryType?: string; category?: string; consentStatus?: string }
): Promise<SerializedMemory[]> {
  try {
    const uid = await requireUserUid(userId);
    const snap = await userCol(uid, 'memories').get();
    let rows = snap.docs.map((d) => mapMemoryDoc(d.data()));

    if (filters?.memoryType && filters.memoryType !== 'all') {
      rows = rows.filter((r) => r.memoryType === filters.memoryType);
    }
    if (filters?.category && filters.category !== 'all') {
      rows = rows.filter((r) => r.category === filters.category);
    }
    if (filters?.consentStatus && filters.consentStatus !== 'all') {
      rows = rows.filter((r) => r.consentStatus === filters.consentStatus);
    }

    rows.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    return rows.map((r) => serializeMemoryRow(r));
  } catch (error) {
    console.error('Firestore query failed in listUserMemories:', error);
    throw new Error('Failed to load memories from vault.', { cause: error });
  }
}

export async function createOrDeduplicateMemory(
  ai: GoogleGenAI | null,
  userId: number,
  input: CreateMemoryInput
): Promise<{ memory: SerializedMemory; deduplicated: boolean }> {
  const secretHit = detectSecretOrCredential(`${input.title}\n${input.content}`);
  if (secretHit) {
    throw new Error(
      `Security policy blocked storage: detected potential ${secretHit}. Passwords, API keys, and private credentials cannot be stored in Memory Vault.`
    );
  }

  const cleanTitle = input.title.trim().slice(0, 140);
  const cleanContent = input.content.trim().slice(0, 8000);
  if (!cleanTitle || !cleanContent) {
    throw new Error('Memory title and content are required.');
  }

  const shouldEncrypt = Boolean(
    input.isSensitive || input.category === 'Security' || input.category === 'Personal'
  );
  const contentHash = hashNormalizedContent(`${cleanTitle}:${cleanContent}`);
  const embedding = await generateEmbedding(ai, `${cleanTitle}\n${cleanContent}`);

  try {
    const uid = await requireUserUid(userId);
    const col = userCol(uid, 'memories');
    const snap = await col.get();
    const allMemories = snap.docs.map((d) => mapMemoryDoc(d.data()));

    // 1. Exact content hash deduplication scoped strictly to user
    const exactMatch = allMemories.find((m) => m.contentHash === contentHash);
    if (exactMatch) {
      const now = new Date();
      const patch: Record<string, any> = {
        confidence: Math.max(exactMatch.confidence, input.confidence ?? 0.96),
        importance: Math.max(exactMatch.importance, input.importance ?? 5),
        lastAccessedAt: now,
        updatedAt: now,
      };
      if (embedding) patch.embedding = embedding;

      await col.doc(String(exactMatch.id)).set(patch, { merge: true });
      const merged = { ...exactMatch, ...patch };
      await writeAuditLog(
        userId,
        'DEDUPLICATE',
        'memory',
        String(exactMatch.id),
        `Merged duplicate memory "${cleanTitle}"`
      );
      return { memory: serializeMemoryRow(merged), deduplicated: true };
    }

    // 2. Semantic near-duplicate check (>= 0.92 similarity in same memoryType)
    if (embedding) {
      let bestMatch: { row: MemoryDoc; similarity: number } | null = null;
      for (const m of allMemories) {
        if (m.memoryType !== input.memoryType || !m.embedding) continue;
        const sim = cosineSimilarity(m.embedding, embedding);
        if (!bestMatch || sim > bestMatch.similarity) {
          bestMatch = { row: m, similarity: sim };
        }
      }

      if (bestMatch && bestMatch.similarity >= 0.92) {
        const storedContent = shouldEncrypt ? encryptMemoryText(cleanContent) : cleanContent;
        const now = new Date();
        const patch = {
          title: cleanTitle,
          content: storedContent,
          isEncrypted: shouldEncrypt,
          isSensitive: Boolean(input.isSensitive),
          contentHash,
          embedding,
          updatedAt: now,
          lastAccessedAt: now,
        };
        await col.doc(String(bestMatch.row.id)).set(patch, { merge: true });
        await writeAuditLog(
          userId,
          'DEDUPLICATE',
          'memory',
          String(bestMatch.row.id),
          `Updated semantically equivalent memory (${(bestMatch.similarity * 100).toFixed(0)}% match)`
        );
        return {
          memory: serializeMemoryRow({ ...bestMatch.row, ...patch }),
          deduplicated: true,
        };
      }
    }

    // 3. Insert new durable memory record
    const storedContent = shouldEncrypt ? encryptMemoryText(cleanContent) : cleanContent;
    const now = new Date();
    const expiresAt =
      input.ttlHours && input.ttlHours > 0
        ? new Date(Date.now() + input.ttlHours * 3600_000)
        : input.memoryType === 'short_term'
        ? new Date(Date.now() + 24 * 3600_000)
        : null;

    const id = nextNumericId();
    const record: MemoryDoc = {
      id,
      uid,
      userId,
      memoryType: input.memoryType,
      category: input.category,
      title: cleanTitle,
      content: storedContent,
      isEncrypted: shouldEncrypt,
      isSensitive: Boolean(input.isSensitive),
      consentStatus: input.consentStatus || 'approved',
      confidence: input.confidence ?? 0.95,
      importance: input.importance ?? 5,
      sourceConversationId: input.sourceConversationId || null,
      contentHash,
      metadataJson: input.metadataJson || {},
      embedding,
      expiresAt,
      lastAccessedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    await col.doc(String(id)).set({
      ...record,
      source: input.sourceConversationId || 'manual',
      sensitivityLevel: shouldEncrypt ? 'sensitive' : 'standard',
      pinned: false,
      status: 'active',
    });

    await writeAuditLog(
      userId,
      'CREATE',
      'memory',
      String(id),
      `Stored ${input.memoryType} (${input.category}) memory "${cleanTitle}" [consent=${record.consentStatus}, encrypted=${shouldEncrypt}]`
    );

    return { memory: serializeMemoryRow(record), deduplicated: false };
  } catch (error: any) {
    if (error?.message?.includes('Security policy')) throw error;
    console.error('Firestore query failed in createOrDeduplicateMemory:', error);
    throw new Error('Failed to persist memory record.', { cause: error });
  }
}

export async function updateUserMemory(
  ai: GoogleGenAI | null,
  userId: number,
  memoryId: number,
  updates: Partial<{
    title: string;
    content: string;
    category: string;
    memoryType: MemoryType;
    consentStatus: ConsentStatus;
    isSensitive: boolean;
    importance: number;
  }>
): Promise<SerializedMemory | null> {
  const combinedText = `${updates.title || ''}\n${updates.content || ''}`;
  const secretHit = detectSecretOrCredential(combinedText);
  if (secretHit) {
    throw new Error(
      `Security policy blocked update: detected potential ${secretHit}. Passwords and API keys cannot be stored.`
    );
  }

  try {
    const uid = await requireUserUid(userId);
    const ref = userCol(uid, 'memories').doc(String(memoryId));
    const snap = await ref.get();
    if (!snap.exists) return null;

    const existing = mapMemoryDoc(snap.data() || {});
    const existingPlain = existing.isEncrypted
      ? decryptMemoryText(existing.content)
      : existing.content;
    const nextTitle = updates.title !== undefined ? updates.title.trim() : existing.title;
    const nextPlainContent =
      updates.content !== undefined ? updates.content.trim() : existingPlain;
    const nextCat = updates.category ?? existing.category;
    const nextSensitive =
      updates.isSensitive !== undefined ? updates.isSensitive : existing.isSensitive;
    const nextEncrypt = Boolean(
      nextSensitive || nextCat === 'Security' || nextCat === 'Personal' || existing.isEncrypted
    );

    const storedContent = nextEncrypt ? encryptMemoryText(nextPlainContent) : nextPlainContent;
    const contentHash = hashNormalizedContent(`${nextTitle}:${nextPlainContent}`);

    const nextConsent = updates.consentStatus ?? existing.consentStatus;
    let nextEmbedding = existing.embedding;
    if (nextConsent === 'rejected') {
      nextEmbedding = null;
    } else if (updates.title !== undefined || updates.content !== undefined || !existing.embedding) {
      nextEmbedding = await generateEmbedding(ai, `${nextTitle}\n${nextPlainContent}`);
    }

    const patch: Record<string, any> = {
      title: nextTitle,
      content: storedContent,
      category: nextCat,
      memoryType: updates.memoryType ?? existing.memoryType,
      consentStatus: nextConsent,
      isSensitive: nextSensitive,
      isEncrypted: nextEncrypt,
      importance: updates.importance ?? existing.importance,
      contentHash,
      embedding: nextEmbedding,
      updatedAt: new Date(),
    };

    await ref.set(patch, { merge: true });

    const actionType =
      updates.consentStatus === 'approved'
        ? 'CONSENT_APPROVE'
        : updates.consentStatus === 'rejected'
        ? 'CONSENT_REJECT'
        : 'UPDATE';

    await writeAuditLog(userId, actionType, 'memory', String(memoryId), `Updated memory "${nextTitle}"`);
    return serializeMemoryRow({ ...existing, ...patch });
  } catch (error: any) {
    if (error?.message?.includes('Security policy')) throw error;
    console.error('Firestore query failed in updateUserMemory:', error);
    throw new Error('Failed to update memory record.', { cause: error });
  }
}

export async function deleteUserMemory(userId: number, memoryId: number): Promise<boolean> {
  try {
    const uid = await requireUserUid(userId);
    const ref = userCol(uid, 'memories').doc(String(memoryId));
    const snap = await ref.get();
    if (!snap.exists) return false;

    const title = String(snap.data()?.title || '');
    await ref.delete();

    await writeAuditLog(
      userId,
      'DELETE',
      'memory',
      String(memoryId),
      `Deleted memory "${title}" and invalidated vector index`
    );
    return true;
  } catch (error) {
    console.error('Firestore query failed in deleteUserMemory:', error);
    throw new Error('Failed to delete memory record.', { cause: error });
  }
}

export async function purgeAllUserMemories(userId: number) {
  try {
    const uid = await requireUserUid(userId);
    for (const subcol of ['memories', 'conversationSummaries', 'memoryTasks']) {
      const snap = await userCol(uid, subcol).get();
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = adminDb.batch();
        for (const d of snap.docs.slice(i, i + 400)) {
          batch.delete(d.ref);
        }
        await batch.commit();
      }
    }

    await writeAuditLog(
      userId,
      'PURGE_ALL',
      'vault',
      null,
      'Purged all stored memories, summaries, vector embeddings, and task memory for user'
    );
  } catch (error) {
    console.error('Firestore query failed in purgeAllUserMemories:', error);
    throw new Error('Failed to purge user memory.', { cause: error });
  }
}

export async function semanticSearchMemories(
  ai: GoogleGenAI | null,
  userId: number,
  query: string,
  options?: { limit?: number; minSimilarity?: number; memoryType?: string }
): Promise<SerializedMemory[]> {
  const limit = options?.limit ?? 12;
  const minSimilarity = options?.minSimilarity ?? 0.35;
  const trimmed = query.trim();
  if (!trimmed) {
    return listUserMemories(userId, { memoryType: options?.memoryType, consentStatus: 'approved' });
  }

  try {
    const uid = await requireUserUid(userId);
    const snap = await userCol(uid, 'memories').get();
    const nowMs = Date.now();
    const candidates = snap.docs
      .map((d) => mapMemoryDoc(d.data()))
      .filter((m) => {
        if (m.consentStatus !== 'approved') return false;
        if (m.expiresAt && m.expiresAt.getTime() <= nowMs) return false;
        if (options?.memoryType && options.memoryType !== 'all' && m.memoryType !== options.memoryType) {
          return false;
        }
        return true;
      });

    const queryVec = await generateEmbedding(ai, trimmed);

    if (queryVec) {
      const scored = candidates
        .filter((m) => Array.isArray(m.embedding) && m.embedding.length === 768)
        .map((m) => ({
          row: m,
          similarity: cosineSimilarity(m.embedding, queryVec),
        }))
        .filter((s) => s.similarity >= minSimilarity)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, limit);

      if (scored.length > 0) {
        return scored.map((r) => serializeMemoryRow(r.row, Number(r.similarity.toFixed(4))));
      }
    }

    // Lexical fallback
    const terms = trimmed.toLowerCase().split(/\s+/).filter((t) => t.length >= 2);
    return candidates
      .map((m) => serializeMemoryRow(m))
      .filter((m) => {
        const hay = `${m.title} ${m.content} ${m.category}`.toLowerCase();
        return terms.some((t) => hay.includes(t));
      })
      .slice(0, limit);
  } catch (error) {
    console.error('Firestore query failed in semanticSearchMemories:', error);
    throw new Error('Semantic memory search failed.', { cause: error });
  }
}

export async function retrieveContextualMemoriesForPrompt(
  ai: GoogleGenAI | null,
  userRow: UserProfileDoc,
  query: string
): Promise<{
  memories: SerializedMemory[];
  summaries: Array<{ title: string; summary: string; decisions: string[] }>;
  pendingTasks: Array<{ title: string; status: string; deadline: string | null; followUpInstruction: string | null }>;
}> {
  if (!userRow.memoryEnabled) {
    return { memories: [], summaries: [], pendingTasks: [] };
  }

  try {
    const uid = userRow.uid || (await requireUserUid(userRow.id));
    const semanticMatches = await semanticSearchMemories(ai, userRow.id, query, {
      limit: 6,
      minSimilarity: 0.36,
    });

    const memSnap = await userCol(uid, 'memories').get();
    const nowMs = Date.now();
    const activeInstructions = memSnap.docs
      .map((d) => mapMemoryDoc(d.data()))
      .filter(
        (m) =>
          m.consentStatus === 'approved' &&
          (m.memoryType === 'short_term' || m.memoryType === 'long_term') &&
          ['Instruction', 'Style', 'Context'].includes(m.category) &&
          (!m.expiresAt || m.expiresAt.getTime() > nowMs)
      )
      .sort((a, b) => b.importance - a.importance || b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(0, 3);

    const seenIds = new Set(semanticMatches.map((m) => m.id));
    const mergedMemories = [...semanticMatches];
    for (const inst of activeInstructions) {
      if (!seenIds.has(inst.id)) {
        mergedMemories.push(serializeMemoryRow(inst));
        seenIds.add(inst.id);
      }
    }

    if (mergedMemories.length > 0) {
      const batch = adminDb.batch();
      const accessedAt = new Date();
      for (const m of mergedMemories) {
        batch.set(userCol(uid, 'memories').doc(String(m.id)), { lastAccessedAt: accessedAt }, { merge: true });
      }
      await batch.commit();
    }

    let summariesOut: Array<{ title: string; summary: string; decisions: string[] }> = [];
    const queryVec = await generateEmbedding(ai, query);
    if (queryVec) {
      const sumSnap = await userCol(uid, 'conversationSummaries').get();
      const scoredSums = sumSnap.docs
        .map((d) => d.data())
        .filter((s) => Array.isArray(s.embedding) && s.embedding.length === 768)
        .map((s) => ({
          row: s,
          similarity: cosineSimilarity(s.embedding, queryVec),
        }))
        .filter((s) => s.similarity >= 0.36)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, 2);

      summariesOut = scoredSums.map((s) => ({
        title: String(s.row.title || ''),
        summary: String(s.row.summary || s.row.summaryText || ''),
        decisions: Array.isArray(s.row.decisions) ? s.row.decisions : [],
      }));
    }

    const taskSnap = await userCol(uid, 'memoryTasks').get();
    const taskRows = taskSnap.docs
      .map((d) => d.data())
      .filter((t) => t.status === 'pending' || t.status === 'in_progress')
      .sort((a, b) => toDate(b.updatedAt).getTime() - toDate(a.updatedAt).getTime())
      .slice(0, 4);

    if (mergedMemories.length > 0 || summariesOut.length > 0 || taskRows.length > 0) {
      await writeAuditLog(
        userRow.id,
        'RETRIEVE_SEMANTIC',
        'context',
        null,
        `Retrieved ${mergedMemories.length} memories, ${summariesOut.length} episodic summaries, ${taskRows.length} active tasks`
      );
    }

    return {
      memories: mergedMemories,
      summaries: summariesOut,
      pendingTasks: taskRows.map((t) => ({
        title: String(t.title || ''),
        status: String(t.status || 'pending'),
        deadline: t.deadline ?? null,
        followUpInstruction: t.followUpInstruction ?? null,
      })),
    };
  } catch (error) {
    console.error('Contextual memory retrieval failed:', error);
    return { memories: [], summaries: [], pendingTasks: [] };
  }
}

export async function extractMemoryCandidates(
  ai: GoogleGenAI | null,
  messages: Array<{ role: string; text: string }>
): Promise<
  Array<{
    title: string;
    content: string;
    memoryType: MemoryType;
    category: string;
    isSensitive: boolean;
    reason: string;
  }>
> {
  if (!ai || messages.length === 0) return [];

  const transcript = messages
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'User' : 'SHEIKH AI'}: ${String(m.text || '').slice(0, 1200)}`)
    .join('\n\n');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: `Analyze this conversation and extract up to 3 genuinely durable, useful pieces of information worth remembering for personalized future assistance (user preferences, ongoing projects, explicit instructions, style rules, decisions, or task commitments).
CRITICAL RULES:
- Do NOT extract passwords, API keys, secrets, tokens, or transient chit-chat.
- Mark "isSensitive": true if it contains personal details, health/financial info, private routines, or security preferences.
- If nothing durable is present, return an empty array [].

Conversation:
${transcript}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              content: { type: Type.STRING },
              memoryType: { type: Type.STRING },
              category: { type: Type.STRING },
              isSensitive: { type: Type.BOOLEAN },
              reason: { type: Type.STRING },
            },
            required: ['title', 'content', 'memoryType', 'category', 'isSensitive', 'reason'],
          },
        },
      },
    });

    const parsed = JSON.parse(response.text || '[]');
    if (!Array.isArray(parsed)) return [];

    const validTypes = new Set(['short_term', 'long_term', 'semantic', 'episodic', 'task']);
    return parsed
      .filter((item) => item?.title && item?.content && !detectSecretOrCredential(`${item.title} ${item.content}`))
      .slice(0, 3)
      .map((item) => ({
        title: String(item.title).slice(0, 120),
        content: String(item.content).slice(0, 1500),
        memoryType: (validTypes.has(item.memoryType) ? item.memoryType : 'long_term') as MemoryType,
        category: String(item.category || 'Preference').slice(0, 40),
        isSensitive: Boolean(item.isSensitive),
        reason: String(item.reason || 'Helpful preference or project context').slice(0, 200),
      }));
  } catch (err) {
    console.warn('Memory candidate extraction skipped:', err instanceof Error ? err.message : err);
    return [];
  }
}

export async function summarizeAndStoreEpisode(
  ai: GoogleGenAI | null,
  userId: number,
  conversationId: string,
  conversationTitle: string,
  messages: Array<{ role: string; text: string }>
) {
  if (!ai || messages.length < 2) {
    throw new Error('At least 2 messages are required to synthesize an episodic summary.');
  }

  const transcript = messages
    .slice(-20)
    .map((m) => `${m.role === 'user' ? 'User' : 'SHEIKH AI'}: ${String(m.text || '').slice(0, 1500)}`)
    .join('\n\n');

  const response = await ai.models.generateContent({
    model: 'gemini-3.1-flash-lite',
    contents: `Create a concise episodic memory summary of this conversation for future recall. Never include API keys or passwords.
Conversation Title: ${conversationTitle}
Transcript:
${transcript}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          decisions: { type: Type.ARRAY, items: { type: Type.STRING } },
          outcomes: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['title', 'summary', 'decisions', 'outcomes'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  const title = String(parsed.title || conversationTitle || 'Conversation Summary').slice(0, 140);
  const summary = String(parsed.summary || '').slice(0, 3000);
  const decisions = Array.isArray(parsed.decisions) ? parsed.decisions.map(String) : [];
  const outcomes = Array.isArray(parsed.outcomes) ? parsed.outcomes.map(String) : [];

  if (!summary) {
    throw new Error('Failed to generate conversation summary.');
  }

  const embedding = await generateEmbedding(ai, `${title}\n${summary}\n${decisions.join('; ')}`);

  try {
    const uid = await requireUserUid(userId);
    const col = userCol(uid, 'conversationSummaries');
    const snap = await col.where('conversationId', '==', conversationId).limit(1).get();
    const now = new Date();
    let saved: Record<string, any>;

    if (!snap.empty) {
      const docSnap = snap.docs[0];
      const existingData = docSnap.data();
      const patch = {
        title,
        summary,
        summaryText: summary,
        decisions,
        outcomes,
        embedding,
        updatedAt: now,
      };
      await docSnap.ref.set(patch, { merge: true });
      saved = { ...existingData, ...patch };
    } else {
      const id = nextNumericId();
      saved = {
        id,
        uid,
        userId,
        conversationId,
        sessionId: conversationId,
        title,
        summary,
        summaryText: summary,
        decisions,
        outcomes,
        messageCount: messages.length,
        embedding,
        createdAt: now,
        updatedAt: now,
      };
      await col.doc(String(id)).set(saved);
    }

    await createOrDeduplicateMemory(ai, userId, {
      memoryType: 'episodic',
      category: 'Summary',
      title,
      content: `${summary}${decisions.length ? `\nDecisions: ${decisions.join('; ')}` : ''}`,
      isSensitive: false,
      consentStatus: 'approved',
      importance: 7,
      sourceConversationId: conversationId,
      metadataJson: { decisions, outcomes },
    });

    await writeAuditLog(
      userId,
      'SUMMARIZE',
      'conversation_summary',
      String(saved.id),
      `Generated episodic summary "${title}"`
    );
    return saved;
  } catch (error) {
    console.error('Firestore query failed in summarizeAndStoreEpisode:', error);
    throw new Error('Failed to store conversation summary.', { cause: error });
  }
}

import crypto from 'crypto';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

// Derive a consistent 256-bit encryption key strictly on the server
function getServerEncryptionKey(): Buffer {
  const seed = `:${process.env.GEMINI_API_KEY || ''}:${firebaseConfig.projectId}:sheikh-ai-vault-v1`;
  return crypto.createHash('sha256').update(seed).digest();
}

export function encryptMemoryText(plainText: string): string {
  const key = getServerEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptMemoryText(storedText: string): string {
  if (!storedText.startsWith('enc:v1:')) {
    return storedText;
  }
  try {
    const parts = storedText.split(':');
    if (parts.length !== 5) return '[Encrypted record unreadable]';
    const iv = Buffer.from(parts[2], 'base64');
    const authTag = Buffer.from(parts[3], 'base64');
    const encrypted = Buffer.from(parts[4], 'base64');
    const key = getServerEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch (error) {
    console.error('Failed to decrypt memory record:', error);
    return '[Encrypted record key mismatch]';
  }
}

export function hashNormalizedContent(text: string): string {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, ' ');
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

// Strict guardrail: never store passwords, API keys, private keys, or bearer tokens in Memory Vault
const SECRET_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'Google API key', regex: /\bAIza[0-9A-Za-z\-_]{25,}\b/ },
  { name: 'OpenAI / Secret key', regex: /\bsk-[0-9A-Za-z\-_]{20,}\b/ },
  { name: 'GitHub token', regex: /\b(ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{20,}\b/ },
  { name: 'AWS Access Key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Private cryptographic key', regex: /-----BEGIN (RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/i },
  { name: 'JWT / Bearer token', regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { name: 'Explicit password assignment', regex: /\b(password|passwd|passphrase|api[_-]?key|secret[_-]?key|access[_-]?token)\s*[:=]\s*["']?[^\s"']{6,}/i },
];

export function detectSecretOrCredential(text: string): string | null {
  for (const rule of SECRET_PATTERNS) {
    if (rule.regex.test(text)) {
      return rule.name;
    }
  }
  return null;
}

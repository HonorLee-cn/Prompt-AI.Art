import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function safeEqualHex(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export interface GeneratedApiKey {
  key: string;
  keyPrefix: string;
  secretHash: string;
  last4: string;
}

export function generateApiKey(): GeneratedApiKey {
  const keyId = randomBytes(6).toString('base64url');
  const secret = randomBytes(32).toString('base64url');

  return {
    key: `pa_${keyId}_${secret}`,
    keyPrefix: `pa_${keyId}`,
    secretHash: hashToken(secret),
    last4: secret.slice(-4),
  };
}

export function parseApiKey(raw: string): { keyPrefix: string; secret: string } | null {
  const match = /^pa_([A-Za-z0-9_-]{8})_([A-Za-z0-9_-]{20,})$/.exec(raw);
  if (!match?.[1] || !match[2]) return null;
  return { keyPrefix: `pa_${match[1]}`, secret: match[2] };
}

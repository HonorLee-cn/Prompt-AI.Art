import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config/env';

const DEFAULT_TTL_SECONDS = 60 * 60;

export const MEDIA_VARIANTS = ['orig', 's', 'm', 'l'] as const;
export type MediaVariant = (typeof MEDIA_VARIANTS)[number];

function sign(id: string, variant: MediaVariant, expiresAt: number): string {
  return createHmac('sha256', config.mediaSecret)
    .update(`${id}:${variant}:${expiresAt}`)
    .digest('hex');
}

export function signMediaUrl(
  id: string,
  variant: MediaVariant = 'orig',
  ttlSeconds = DEFAULT_TTL_SECONDS,
): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = sign(id, variant, exp);
  const params = new URLSearchParams({ exp: String(exp), sig });

  if (variant !== 'orig') params.set('v', variant);

  return `/api/v1/media/${id}?${params.toString()}`;
}

export function verifyMediaSignature(
  id: string,
  variant: MediaVariant,
  expRaw: unknown,
  sigRaw: unknown,
): boolean {
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return false;
  if (typeof sigRaw !== 'string' || !/^[0-9a-f]{64}$/i.test(sigRaw)) return false;

  const expected = sign(id, variant, exp);
  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(sigRaw, 'hex'));
}

export function mediaUrls(id: string): {
  url: string;
  variants: Record<'s' | 'm' | 'l', string>;
} {
  return {
    url: signMediaUrl(id, 'orig'),
    variants: {
      s: signMediaUrl(id, 's'),
      m: signMediaUrl(id, 'm'),
      l: signMediaUrl(id, 'l'),
    },
  };
}

export function isMediaVariant(value: unknown): value is MediaVariant {
  return typeof value === 'string' && (MEDIA_VARIANTS as readonly string[]).includes(value);
}

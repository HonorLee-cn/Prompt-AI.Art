import type { Response } from 'express';
import { eq, or } from 'drizzle-orm';
import { db } from '../db/client';
import { media, mediaVariants } from '../db/schema';
import { getR2Object, r2ConfigFromSettings } from './r2';
import { getSiteSettings } from '../admin/settings';

export interface RemoteMediaResult {
  buffer: Buffer;
  contentType: string | null;
}

export async function findMediaByStorageKey(
  key: string,
): Promise<{ mediaId: string; contentType: string } | null> {
  const [row] = await db
    .select({ mediaId: media.id, mime: media.mime })
    .from(media)
    .leftJoin(mediaVariants, eq(media.id, mediaVariants.mediaId))
    .where(or(eq(media.storageKey, key), eq(mediaVariants.storageKey, key)))
    .limit(1);

  if (!row) return null;
  return { mediaId: row.mediaId, contentType: row.mime };
}

export async function readRemoteMedia(key: string): Promise<RemoteMediaResult | null> {
  const settings = await getSiteSettings();
  const config = r2ConfigFromSettings(settings);
  if (!config) return null;

  const known = await findMediaByStorageKey(key);
  if (!known) return null;

  const object = await getR2Object(config, key);
  return { buffer: object.body, contentType: object.contentType };
}

export async function sendRemoteMediaByKey(res: Response, key: string): Promise<boolean> {
  const object = await readRemoteMedia(key);
  if (!object) return false;

  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.type(object.contentType ?? (key.endsWith('.webp') ? 'image/webp' : 'application/octet-stream'));
  res.send(object.buffer);
  return true;
}

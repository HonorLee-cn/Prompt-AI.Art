import { readFile } from 'node:fs/promises';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { media, mediaVariants } from '../db/schema';
import { AppError } from '../errors';
import { logger } from '../lib/logger';
import { absolutePath } from './paths';
import { getSiteSettings } from '../admin/settings';
import { putR2Object, r2ConfigFromSettings } from './r2';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function uploadMediaToR2(mediaId: string): Promise<void> {
  const [record] = await db.select().from(media).where(eq(media.id, mediaId)).limit(1);
  if (!record) throw new AppError('NOT_FOUND', 'Media not found.');
  if (record.status === 'deleted' || record.remoteState === 'ready') return;

  const settings = await getSiteSettings();
  const config = r2ConfigFromSettings(settings);
  if (!config) throw new AppError('STORAGE_NOT_CONFIGURED', 'Cloud storage is not configured.');

  await db
    .update(media)
    .set({
      remoteState: 'uploading',
      remoteError: null,
      remoteAttempts: sql`${media.remoteAttempts} + 1`,
    })
    .where(eq(media.id, mediaId));

  try {
    const variants = await db
      .select()
      .from(mediaVariants)
      .where(eq(mediaVariants.mediaId, mediaId));

    const objects = [
      { key: record.storageKey, mime: record.mime },
      ...variants.map((variant) => ({ key: variant.storageKey, mime: 'image/webp' })),
    ];

    let etag: string | null = null;
    for (const object of objects) {
      const body = await readFile(absolutePath(object.key));
      const resultEtag = await putR2Object(config, object.key, body, object.mime);
      if (object.key === record.storageKey) etag = resultEtag;
    }

    const uploadedAt = new Date();
    await db
      .update(media)
      .set({
        remoteState: 'ready',
        remoteProvider: 'r2',
        remoteKey: record.storageKey,
        remoteEtag: etag,
        remoteUploadedAt: uploadedAt,
        remoteError: null,
      })
      .where(eq(media.id, mediaId));
  } catch (error) {
    const message = errorMessage(error);
    await db
      .update(media)
      .set({ remoteState: 'failed', remoteError: message })
      .where(eq(media.id, mediaId));
    logger.warn({ mediaId, err: error }, 'media remote upload failed');
    throw error;
  }
}

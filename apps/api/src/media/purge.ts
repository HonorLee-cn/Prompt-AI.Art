import { rm } from 'node:fs/promises';
import { and, eq, inArray, isNotNull, lt } from 'drizzle-orm';
import { db } from '../db/client';
import { media, mediaVariants, promptMedia, prompts } from '../db/schema';
import { getSiteSettings } from '../admin/settings';
import { absolutePath, keyDirectory } from './paths';
import { deleteR2Object, r2ConfigFromSettings } from './r2';

export const DELETED_PROMPT_RETENTION_MS = 24 * 60 * 60 * 1000;

export function deletedPromptCutoff(now = new Date()): Date {
  return new Date(now.getTime() - DELETED_PROMPT_RETENTION_MS);
}

export interface PurgeDeletedResult {
  prompts: number;
  media: number;
  bytes: number;
}

/**
 * Purge media attached to prompts that have been soft-deleted for over 24h.
 * Links are removed first; media still referenced by another prompt is left alone.
 */
export async function purgeDeletedPromptMedia(): Promise<PurgeDeletedResult> {
  const cutoff = deletedPromptCutoff();
  const deletedPrompts = await db
    .select({ id: prompts.id })
    .from(prompts)
    .where(and(isNotNull(prompts.deletedAt), lt(prompts.deletedAt, cutoff)));

  if (deletedPrompts.length === 0) {
    return { prompts: 0, media: 0, bytes: 0 };
  }

  const promptIds = deletedPrompts.map((row) => row.id);
  const links = await db
    .select({ promptId: promptMedia.promptId, mediaId: promptMedia.mediaId })
    .from(promptMedia)
    .where(inArray(promptMedia.promptId, promptIds));
  const mediaIds = [...new Set(links.map((link) => link.mediaId))];
  const promptCount = new Set(links.map((link) => link.promptId)).size;

  await db.delete(promptMedia).where(inArray(promptMedia.promptId, promptIds));

  if (mediaIds.length === 0) {
    return { prompts: 0, media: 0, bytes: 0 };
  }

  const records = await db.select().from(media).where(inArray(media.id, mediaIds));
  const settings = await getSiteSettings();
  const r2Config = r2ConfigFromSettings(settings);
  let purged = 0;
  let bytes = 0;

  for (const record of records) {
    if (record.status === 'deleted') continue;

    const [remaining] = await db
      .select({ mediaId: promptMedia.mediaId })
      .from(promptMedia)
      .where(eq(promptMedia.mediaId, record.id))
      .limit(1);
    if (remaining) continue;

    const variants = await db
      .select({ storageKey: mediaVariants.storageKey, bytes: mediaVariants.bytes })
      .from(mediaVariants)
      .where(eq(mediaVariants.mediaId, record.id));

    await rm(absolutePath(keyDirectory(record.storageKey)), {
      recursive: true,
      force: true,
    }).catch(() => undefined);

    if (r2Config && record.remoteState !== 'none') {
      await Promise.all(
        [record.storageKey, ...variants.map((variant) => variant.storageKey)].map((key) =>
          deleteR2Object(r2Config, key).catch(() => undefined),
        ),
      );
    }

    await db
      .update(media)
      .set({
        status: 'deleted',
        remoteState: 'none',
        remoteKey: null,
        remoteError: null,
        expiresAt: null,
      })
      .where(eq(media.id, record.id));

    purged += 1;
    bytes += Number(record.bytes) + variants.reduce((sum, variant) => sum + Number(variant.bytes), 0);
  }

  return { prompts: promptCount, media: purged, bytes };
}

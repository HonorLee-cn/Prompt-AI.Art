import { eq, inArray } from 'drizzle-orm';
import { db } from '../db/client';
import { media, mediaVariants, promptMedia } from '../db/schema';
import { AppError } from '../errors';
import type { MediaRecord, MediaVariantRecord } from '../media/service';
import type { Tx } from './tx';

export interface PromptMediaItem {
  media: MediaRecord;
  variants: MediaVariantRecord[];
  role: 'main' | 'gallery';
  sort: number;
}

export type PromptMediaMap = Map<string, PromptMediaItem[]>;

export async function loadPromptMedia(promptIds: string[]): Promise<PromptMediaMap> {
  const result: PromptMediaMap = new Map();
  if (promptIds.length === 0) return result;

  const rows = await db
    .select({ link: promptMedia, media })
    .from(promptMedia)
    .innerJoin(media, eq(promptMedia.mediaId, media.id))
    .where(inArray(promptMedia.promptId, promptIds))
    .orderBy(promptMedia.promptId, promptMedia.sort);

  const mediaIds = [...new Set(rows.map((row) => row.media.id))];
  const variants =
    mediaIds.length > 0
      ? await db.select().from(mediaVariants).where(inArray(mediaVariants.mediaId, mediaIds))
      : [];

  const variantsByMedia = new Map<string, MediaVariantRecord[]>();
  for (const variant of variants) {
    const list = variantsByMedia.get(variant.mediaId) ?? [];
    list.push(variant);
    variantsByMedia.set(variant.mediaId, list);
  }

  for (const row of rows) {
    const list = result.get(row.link.promptId) ?? [];
    list.push({
      media: row.media,
      variants: variantsByMedia.get(row.media.id) ?? [],
      role: row.link.role === 'gallery' ? 'gallery' : 'main',
      sort: row.link.sort,
    });
    result.set(row.link.promptId, list);
  }

  for (const list of result.values()) {
    list.sort((a, b) => {
      if (a.role !== b.role) return a.role === 'main' ? -1 : 1;
      return a.sort - b.sort;
    });
  }

  return result;
}

export async function getPromptMediaHashes(
  promptId: string,
): Promise<Array<{ kind: string; sha256: string }>> {
  const rows = await db
    .select({ kind: media.kind, sha256: media.sha256 })
    .from(promptMedia)
    .innerJoin(media, eq(promptMedia.mediaId, media.id))
    .where(eq(promptMedia.promptId, promptId))
    .orderBy(promptMedia.sort);

  return rows;
}

export async function getPromptMediaIds(promptId: string): Promise<string[]> {
  const rows = await db
    .select({ mediaId: promptMedia.mediaId })
    .from(promptMedia)
    .where(eq(promptMedia.promptId, promptId))
    .orderBy(promptMedia.sort);

  return rows.map((row) => row.mediaId);
}

export async function bindMedia(
  tx: Tx,
  input: {
    promptId: string;
    mediaIds: string[];
    ownerId: string | null;
    actorId: string | null;
    isAdmin: boolean;
  },
): Promise<void> {
  if (input.mediaIds.length === 0) return;

  const rows = await tx.select().from(media).where(inArray(media.id, input.mediaIds));

  if (rows.length !== input.mediaIds.length) {
    throw new AppError('MEDIA_INVALID', 'One or more media items were not found.');
  }

  for (const item of rows) {
    if (item.status === 'deleted') {
      throw new AppError('MEDIA_INVALID', 'One or more media items are no longer available.');
    }

    const sameOwner = item.ownerId === input.ownerId;
    const adminOwned = input.isAdmin && input.actorId !== null && item.ownerId === input.actorId;
    if (!sameOwner && !adminOwned) {
      throw new AppError('MEDIA_INVALID', 'One or more media items belong to another user.');
    }

    // Admin uploads used to complete a user's prompt become owned by that user,
    // so the author can continue to edit/reorder them later.
    if (adminOwned && input.ownerId !== null && input.actorId !== input.ownerId) {
      await tx.update(media).set({ ownerId: input.ownerId }).where(eq(media.id, item.id));
    }
  }

  const alreadyBound = await tx
    .select({ mediaId: promptMedia.mediaId })
    .from(promptMedia)
    .where(inArray(promptMedia.mediaId, input.mediaIds));

  if (alreadyBound.length > 0) {
    throw new AppError('MEDIA_INVALID', 'One or more media items are already attached.');
  }

  await tx
    .update(media)
    .set({ status: 'active', expiresAt: null })
    .where(inArray(media.id, input.mediaIds));

  await tx.insert(promptMedia).values(
    input.mediaIds.map((mediaId, index) => ({
      promptId: input.promptId,
      mediaId,
      role: index === 0 ? 'main' : 'gallery',
      sort: index,
    })),
  );
}

export async function releaseMedia(tx: Tx, promptId: string, mediaIds: string[]): Promise<void> {
  if (mediaIds.length === 0) return;

  await tx.delete(promptMedia).where(inArray(promptMedia.mediaId, mediaIds));

  for (const mediaId of mediaIds) {
    const [link] = await tx
      .select({ promptId: promptMedia.promptId })
      .from(promptMedia)
      .where(eq(promptMedia.mediaId, mediaId))
      .limit(1);

    if (!link) {
      await tx
        .update(media)
        .set({ status: 'temp', expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) })
        .where(eq(media.id, mediaId));
    }
  }
}

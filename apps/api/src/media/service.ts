import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { encode as encodeBlurhash } from 'blurhash';
import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { fileTypeFromBuffer } from 'file-type';
import sharp, { type Metadata } from 'sharp';
import { UPLOAD_LIMITS } from '@promptai/shared';
import { db } from '../db/client';
import { media, mediaVariants, users } from '../db/schema';
import { AppError } from '../errors';
import { absolutePath, datePrefix, keyDirectory } from './paths';
import { mediaUrlSet } from './urls';
import { getSiteSettings } from '../admin/settings';
import { deleteR2Object, r2ConfigFromSettings } from './r2';
import { getMediaConfig } from './config';
import { enqueueMediaRemoteUpload } from './upload-queue';
import { downloadRemoteImage } from './ssrf';

export type MediaRecord = typeof media.$inferSelect;
export type MediaVariantRecord = typeof mediaVariants.$inferSelect;

const TEMP_TTL_MS = 24 * 60 * 60 * 1000;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

const VARIANT_WIDTHS = [
  { name: 's', width: 320 },
  { name: 'm', width: 720 },
  { name: 'l', width: 1440 },
] as const;

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

async function findExistingMedia(
  ownerId: string | null,
  hash: string,
): Promise<MediaRecord | null> {
  const ownerCondition = ownerId ? eq(media.ownerId, ownerId) : isNull(media.ownerId);
  const [row] = await db
    .select()
    .from(media)
    .where(and(ownerCondition, eq(media.sha256, hash), inArray(media.status, ['temp', 'active'])))
    .limit(1);

  return row ?? null;
}

async function assertQuota(ownerId: string, addBytes: number): Promise<void> {
  const [user] = await db
    .select({ quotaBytes: users.quotaBytes })
    .from(users)
    .where(eq(users.id, ownerId))
    .limit(1);

  if (!user) throw new AppError('NOT_FOUND', 'User not found.');

  const [sum] = await db
    .select({ value: sql<string>`coalesce(sum(${media.bytes}), 0)::text` })
    .from(media)
    .where(and(eq(media.ownerId, ownerId), inArray(media.status, ['temp', 'active'])));

  const used = Number(sum?.value ?? '0');
  if (used + addBytes > user.quotaBytes) {
    throw new AppError('QUOTA_EXCEEDED', 'Storage quota exceeded.');
  }
}

export async function getMediaWithVariants(
  id: string,
): Promise<{ media: MediaRecord; variants: MediaVariantRecord[] }> {
  const [record] = await db.select().from(media).where(eq(media.id, id)).limit(1);
  if (!record) throw new AppError('NOT_FOUND', 'Media not found.');

  const variants = await db.select().from(mediaVariants).where(eq(mediaVariants.mediaId, id));

  return { media: record, variants };
}

export async function createMediaFromBuffer(input: {
  buffer: Buffer;
  ownerId: string | null;
  remoteUrl?: string | null;
}): Promise<{ media: MediaRecord; variants: MediaVariantRecord[] }> {
  const fileType = await fileTypeFromBuffer(input.buffer);
  if (!fileType || !ALLOWED_MIME.has(fileType.mime)) {
    throw new AppError('MEDIA_INVALID', 'Unsupported image format.');
  }

  const hash = sha256(input.buffer);
  const existing = await findExistingMedia(input.ownerId, hash);

  if (existing) {
    if (existing.status === 'temp') {
      await db
        .update(media)
        .set({ expiresAt: new Date(Date.now() + TEMP_TTL_MS) })
        .where(eq(media.id, existing.id));
    }
    return getMediaWithVariants(existing.id);
  }

  if (input.ownerId) await assertQuota(input.ownerId, input.buffer.length);

  let metadata: Metadata;
  try {
    metadata = await sharp(input.buffer, {
      limitInputPixels: UPLOAD_LIMITS.imageMaxPixels,
      failOn: 'error',
    }).metadata();
  } catch {
    throw new AppError('MEDIA_INVALID', 'Unable to read image.');
  }

  if (!metadata.width || !metadata.height) {
    throw new AppError('MEDIA_INVALID', 'Image dimensions are missing.');
  }

  const id = randomUUID();
  const directoryKey = `${datePrefix()}/${id}`;
  const mediaConfig = getMediaConfig();
  const shouldUploadRemote = mediaConfig.storageMode !== 'local' && mediaConfig.r2Configured;
  const directory = absolutePath(directoryKey);
  await mkdir(directory, { recursive: true });

  try {
    const original = await sharp(input.buffer, {
      limitInputPixels: UPLOAD_LIMITS.imageMaxPixels,
      failOn: 'error',
    })
      .rotate()
      .webp({ quality: 92 })
      .toBuffer();

    const originalMeta = await sharp(original).metadata();
    const originalKey = `${directoryKey}/orig.webp`;
    await writeFile(absolutePath(originalKey), original);

    const generated: Array<{
      name: string;
      storageKey: string;
      width: number;
      height: number;
      bytes: number;
    }> = [];

    for (const variant of VARIANT_WIDTHS) {
      const output = await sharp(input.buffer, {
        limitInputPixels: UPLOAD_LIMITS.imageMaxPixels,
        failOn: 'error',
      })
        .rotate()
        .resize({ width: variant.width, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();

      const outputMeta = await sharp(output).metadata();
      const storageKey = `${directoryKey}/${variant.name}.webp`;
      await writeFile(absolutePath(storageKey), output);

      generated.push({
        name: variant.name,
        storageKey,
        width: outputMeta.width ?? variant.width,
        height: outputMeta.height ?? 0,
        bytes: output.length,
      });
    }

    const blurSource = await sharp(input.buffer)
      .rotate()
      .resize(32, 32, { fit: 'inside' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const blurhash = encodeBlurhash(
      new Uint8ClampedArray(blurSource.data),
      blurSource.info.width,
      blurSource.info.height,
      4,
      3,
    );

    const record = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(media)
        .values({
          id,
          ownerId: input.ownerId,
          kind: 'image',
          storage: 'local',
          storageKey: originalKey,
          remoteUrl: input.remoteUrl ?? null,
          mime: 'image/webp',
          bytes: original.length,
          width: originalMeta.width ?? metadata.width ?? 0,
          height: originalMeta.height ?? metadata.height ?? 0,
          sha256: hash,
          blurhash,
          status: 'temp',
          remoteState: shouldUploadRemote ? 'pending' : 'none',
          expiresAt: new Date(Date.now() + TEMP_TTL_MS),
        })
        .returning();

      if (!created) throw new AppError('INTERNAL_ERROR');

      if (generated.length > 0) {
        await tx.insert(mediaVariants).values(
          generated.map((variant) => ({
            mediaId: created.id,
            name: variant.name,
            storageKey: variant.storageKey,
            width: variant.width,
            height: variant.height,
            bytes: variant.bytes,
          })),
        );
      }

      return created;
    });

    if (shouldUploadRemote) enqueueMediaRemoteUpload(record.id);
    return getMediaWithVariants(record.id);
  } catch (error) {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

export async function createMediaFromUrl(input: {
  url: string;
  ownerId: string | null;
}): Promise<{ media: MediaRecord; variants: MediaVariantRecord[] }> {
  const downloaded = await downloadRemoteImage(input.url);
  return createMediaFromBuffer({
    buffer: downloaded.buffer,
    ownerId: input.ownerId,
    remoteUrl: downloaded.finalUrl,
  });
}

export async function cleanupExpiredMedia(limit = 50): Promise<number> {
  const expired = await db
    .select()
    .from(media)
    .where(and(eq(media.status, 'temp'), lt(media.expiresAt, new Date())))
    .limit(limit);

  if (expired.length === 0) return 0;

  const settings = await getSiteSettings();
  const r2Config = r2ConfigFromSettings(settings);
  for (const record of expired) {
    await rm(absolutePath(keyDirectory(record.storageKey)), {
      recursive: true,
      force: true,
    }).catch(() => undefined);

    if (r2Config && record.remoteState !== 'none') {
      const variants = await db
        .select({ storageKey: mediaVariants.storageKey })
        .from(mediaVariants)
        .where(eq(mediaVariants.mediaId, record.id));
      await Promise.all(
        [record.storageKey, ...variants.map((variant) => variant.storageKey)].map((key) =>
          deleteR2Object(r2Config, key).catch(() => undefined),
        ),
      );
    }

    await db.update(media).set({ status: 'deleted' }).where(eq(media.id, record.id));
  }

  return expired.length;
}

export function serializeMedia(
  record: MediaRecord,
  variants: MediaVariantRecord[],
): Record<string, unknown> {
  const urls = mediaUrlSet(record, variants, true);

  return {
    id: record.id,
    width: record.width,
    height: record.height,
    mime: record.mime,
    bytes: record.bytes,
    blurhash: record.blurhash,
    status: record.status,
    remoteState: record.remoteState,
    remoteError: record.remoteError,
    expiresAt: record.expiresAt,
    createdAt: record.createdAt,
    url: urls.url,
    variants: {
      s: urls.variants.s,
      m: urls.variants.m,
      l: urls.variants.l,
    },
    variantSizes: variants.map((variant) => ({
      name: variant.name,
      width: variant.width,
      height: variant.height,
      bytes: variant.bytes,
    })),
  };
}

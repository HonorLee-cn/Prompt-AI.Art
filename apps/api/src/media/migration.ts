import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { media, mediaMigrationItems, mediaMigrationJobs, mediaVariants } from '../db/schema';
import { AppError } from '../errors';
import { logger } from '../lib/logger';
import { getSiteSettings } from '../admin/settings';
import { r2ConfigFromSettings } from './r2';
import { uploadMediaToR2 } from './remote-upload';

export type MigrationJob = typeof mediaMigrationJobs.$inferSelect;

let activeJobId: string | null = null;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function assertCloudReady(): Promise<void> {
  const settings = await getSiteSettings();
  if (settings.storageMode === 'local') {
    throw new AppError('VALIDATION_FAILED', 'Storage mode is local; switch to hybrid or cloud first.');
  }
  if (!r2ConfigFromSettings(settings)) {
    throw new AppError('STORAGE_NOT_CONFIGURED', 'Configure R2 endpoint, bucket, and credentials first.');
  }
}

export async function startMigration(actorId: string): Promise<MigrationJob> {
  await assertCloudReady();

  if (activeJobId) throw new AppError('DUPLICATE_CONTENT', 'A migration is already running.');

  const [running] = await db
    .select({ id: mediaMigrationJobs.id })
    .from(mediaMigrationJobs)
    .where(inArray(mediaMigrationJobs.status, ['pending', 'running', 'paused']))
    .limit(1);
  if (running) {
    throw new AppError('DUPLICATE_CONTENT', 'Finish or cancel the existing migration first.');
  }

  const rows = await db
    .select({ id: media.id, bytes: media.bytes })
    .from(media)
    .where(and(inArray(media.status, ['temp', 'active']), sql`${media.remoteState} <> 'ready'`));

  const ids = rows.map((row) => row.id);
  const extraBytes = new Map<string, number>();
  if (ids.length > 0) {
    const variants = await db
      .select({ mediaId: mediaVariants.mediaId, bytes: mediaVariants.bytes })
      .from(mediaVariants)
      .where(inArray(mediaVariants.mediaId, ids));
    for (const variant of variants) {
      extraBytes.set(variant.mediaId, (extraBytes.get(variant.mediaId) ?? 0) + Number(variant.bytes));
    }
  }

  const totalBytes = rows.reduce(
    (sum, row) => sum + Number(row.bytes) + (extraBytes.get(row.id) ?? 0),
    0,
  );
  const [job] = await db
    .insert(mediaMigrationJobs)
    .values({
      status: 'pending',
      total: rows.length,
      totalBytes,
      startedAt: new Date(),
    })
    .returning();
  if (!job) throw new AppError('INTERNAL_ERROR');

  for (let start = 0; start < rows.length; start += 500) {
    await db.insert(mediaMigrationItems).values(
      rows.slice(start, start + 500).map((row) => ({
        jobId: job.id,
        mediaId: row.id,
        bytes: Number(row.bytes) + (extraBytes.get(row.id) ?? 0),
      })),
    );
  }

  logger.info({ actorId, jobId: job.id, total: rows.length }, 'media migration created');
  runMigration(job.id);
  return job;
}

function runMigration(jobId: string): void {
  if (activeJobId === jobId) return;
  activeJobId = jobId;

  void (async () => {
    try {
      const [started] = await db
        .update(mediaMigrationJobs)
        .set({ status: 'running', updatedAt: new Date() })
        .where(eq(mediaMigrationJobs.id, jobId))
        .returning();
      if (!started) return;

      // A crash or pause can leave an item marked uploading; retry it on resume.
      await db
        .update(mediaMigrationItems)
        .set({ state: 'queued', updatedAt: new Date() })
        .where(
          and(
            eq(mediaMigrationItems.jobId, jobId),
            eq(mediaMigrationItems.state, 'uploading'),
          ),
        );

      for (;;) {
        const [job] = await db
          .select()
          .from(mediaMigrationJobs)
          .where(eq(mediaMigrationJobs.id, jobId))
          .limit(1);
        if (!job) return;
        if (job.status === 'paused' || job.status === 'cancelled') return;
        if (job.status !== 'running') return;

        const [item] = await db
          .select()
          .from(mediaMigrationItems)
          .where(and(eq(mediaMigrationItems.jobId, jobId), eq(mediaMigrationItems.state, 'queued')))
          .limit(1);

        if (!item) {
          const [finished] = await db
            .update(mediaMigrationJobs)
            .set({
              status: job.failed > 0 ? 'failed' : 'completed',
              finishedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(mediaMigrationJobs.id, jobId))
            .returning();
          logger.info({ jobId, failed: finished?.failed ?? 0 }, 'media migration finished');
          return;
        }

        await db
          .update(mediaMigrationItems)
          .set({ state: 'uploading', attempts: sql`${mediaMigrationItems.attempts} + 1`, updatedAt: new Date() })
          .where(
            and(
              eq(mediaMigrationItems.jobId, jobId),
              eq(mediaMigrationItems.mediaId, item.mediaId),
            ),
          );

        try {
          await uploadMediaToR2(item.mediaId);
          await db
            .update(mediaMigrationItems)
            .set({ state: 'ready', error: null, updatedAt: new Date() })
            .where(
              and(
                eq(mediaMigrationItems.jobId, jobId),
                eq(mediaMigrationItems.mediaId, item.mediaId),
              ),
            );
          await db
            .update(mediaMigrationJobs)
            .set({
              completed: sql`${mediaMigrationJobs.completed} + 1`,
              completedBytes: sql`${mediaMigrationJobs.completedBytes} + ${item.bytes}`,
              updatedAt: new Date(),
            })
            .where(eq(mediaMigrationJobs.id, jobId));
        } catch (error) {
          const message = errorMessage(error);
          await db
            .update(mediaMigrationItems)
            .set({ state: 'failed', error: message, updatedAt: new Date() })
            .where(
              and(
                eq(mediaMigrationItems.jobId, jobId),
                eq(mediaMigrationItems.mediaId, item.mediaId),
              ),
            );
          await db
            .update(mediaMigrationJobs)
            .set({
              failed: sql`${mediaMigrationJobs.failed} + 1`,
              lastError: message,
              updatedAt: new Date(),
            })
            .where(eq(mediaMigrationJobs.id, jobId));
        }
      }
    } catch (error) {
      await db
        .update(mediaMigrationJobs)
        .set({ status: 'failed', lastError: errorMessage(error), updatedAt: new Date() })
        .where(eq(mediaMigrationJobs.id, jobId))
        .catch(() => undefined);
      logger.error({ jobId, err: error }, 'media migration crashed');
    } finally {
      if (activeJobId === jobId) activeJobId = null;
    }
  })();
}

export async function setMigrationStatus(
  jobId: string,
  action: 'pause' | 'resume' | 'cancel',
): Promise<MigrationJob> {
  const [job] = await db
    .select()
    .from(mediaMigrationJobs)
    .where(eq(mediaMigrationJobs.id, jobId))
    .limit(1);
  if (!job) throw new AppError('NOT_FOUND', 'Migration job not found.');

  if (action === 'pause') {
    if (job.status !== 'running') throw new AppError('VALIDATION_FAILED', 'Migration is not running.');
    const [updated] = await db
      .update(mediaMigrationJobs)
      .set({ status: 'paused', updatedAt: new Date() })
      .where(eq(mediaMigrationJobs.id, jobId))
      .returning();
    return updated!;
  }

  if (action === 'cancel') {
    if (['completed', 'failed', 'cancelled'].includes(job.status)) {
      throw new AppError('VALIDATION_FAILED', 'Migration has already finished.');
    }
    const [updated] = await db
      .update(mediaMigrationJobs)
      .set({ status: 'cancelled', finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(mediaMigrationJobs.id, jobId))
      .returning();
    return updated!;
  }

  if (job.status !== 'paused') throw new AppError('VALIDATION_FAILED', 'Migration is not paused.');
  await assertCloudReady();
  const [updated] = await db
    .update(mediaMigrationJobs)
    .set({ status: 'running', updatedAt: new Date() })
    .where(eq(mediaMigrationJobs.id, jobId))
    .returning();
  if (updated) runMigration(jobId);
  return updated!;
}

export async function getLatestMigration(): Promise<MigrationJob | null> {
  const [job] = await db
    .select()
    .from(mediaMigrationJobs)
    .orderBy(desc(mediaMigrationJobs.createdAt))
    .limit(1);
  return job ?? null;
}

export async function pauseInterruptedMigrations(): Promise<void> {
  await db
    .update(mediaMigrationJobs)
    .set({ status: 'paused', updatedAt: new Date() })
    .where(inArray(mediaMigrationJobs.status, ['pending', 'running']));
}

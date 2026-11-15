import { Router } from 'express';
import { and, eq, inArray, isNotNull, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client';
import { media, promptMedia, prompts } from '../db/schema';
import { AppError } from '../errors';
import { requireUuidParam } from '../lib/params';
import { requireAdminSession } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import { getSiteSettings } from './settings';
import { config } from '../config/env';
import { getR2Config, r2ConfigFromSettings, testR2Connection } from '../media/r2';
import {
  getLatestMigration,
  setMigrationStatus,
  startMigration,
} from '../media/migration';
import { enqueueMediaRemoteUpload } from '../media/upload-queue';
import { deletedPromptCutoff, purgeDeletedPromptMedia } from '../media/purge';

const migrationActionSchema = z.object({
  action: z.enum(['pause', 'resume', 'cancel']),
});

export const adminMediaRouter = Router();

adminMediaRouter.get('/overview', requireAdminSession, async (_req, res) => {
  const settings = await getSiteSettings();
  const rows = await db
    .select({
      state: media.remoteState,
      count: sql<number>`count(*)::int`,
      bytes: sql<number>`coalesce(sum(${media.bytes}), 0)::bigint`,
    })
    .from(media)
    .where(inArray(media.status, ['temp', 'active']))
    .groupBy(media.remoteState);

  const [deleted] = await db
    .select({ count: sql<number>`count(distinct ${prompts.id})::int` })
    .from(prompts)
    .innerJoin(promptMedia, eq(promptMedia.promptId, prompts.id))
    .where(
      and(isNotNull(prompts.deletedAt), lt(prompts.deletedAt, deletedPromptCutoff())),
    );

  const stats = { total: 0, none: 0, pending: 0, uploading: 0, ready: 0, failed: 0 };
  const bytes = { total: 0, ready: 0 };
  for (const row of rows) {
    const count = Number(row.count);
    stats.total += count;
    stats[row.state as keyof typeof stats] = count;
    bytes.total += Number(row.bytes);
    if (row.state === 'ready') bytes.ready += Number(row.bytes);
  }

  res.json({
    settings: {
      storageMode: settings.storageMode,
      deliveryMode: settings.deliveryMode,
      cdnBaseUrl: settings.cdnBaseUrl,
      r2Configured: Boolean(r2ConfigFromSettings(settings)),
      localUploadPath: config.uploadDir,
    },
    stats,
    bytes,
    deletedPrompts: Number(deleted?.count ?? 0),
    job: await getLatestMigration(),
  });
});

adminMediaRouter.post('/purge-deleted', requireAdminSession, requireCsrf, async (_req, res) => {
  const result = await purgeDeletedPromptMedia();
  res.json(result);
});

adminMediaRouter.post('/test', requireAdminSession, requireCsrf, async (_req, res) => {
  await getR2Config();
  const result = await testR2Connection();
  res.json(result);
});

adminMediaRouter.post('/migration', requireAdminSession, requireCsrf, async (req, res) => {
  const actor = req.auth;
  if (!actor) throw new AppError('AUTH_REQUIRED');
  const job = await startMigration(actor.user.id);
  res.status(201).json({ job });
});

adminMediaRouter.post(
  '/migration/:id/:action',
  requireAdminSession,
  requireCsrf,
  async (req, res) => {
    const parsed = migrationActionSchema.safeParse(req.params);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', 'Invalid migration action.');
    const id = requireUuidParam(req.params.id);
    const job = await setMigrationStatus(id, parsed.data.action);
    res.json({ job });
  },
);

adminMediaRouter.post('/retry/:id', requireAdminSession, requireCsrf, async (req, res) => {
  const settings = await getSiteSettings();
  if (settings.storageMode === 'local') {
    throw new AppError('VALIDATION_FAILED', 'Storage mode is local; switch to hybrid or cloud first.');
  }
  if (!r2ConfigFromSettings(settings)) throw new AppError('STORAGE_NOT_CONFIGURED');

  const [record] = await db
    .select({ id: media.id, remoteState: media.remoteState })
    .from(media)
    .where(and(eq(media.id, requireUuidParam(req.params.id)), inArray(media.status, ['temp', 'active'])))
    .limit(1);
  if (!record) throw new AppError('NOT_FOUND', 'Media not found.');
  await db
    .update(media)
    .set({ remoteState: 'pending', remoteError: null })
    .where(eq(media.id, record.id));
  enqueueMediaRemoteUpload(record.id);
  res.json({ ok: true });
});

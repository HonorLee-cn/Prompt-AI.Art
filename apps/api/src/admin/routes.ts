import { Router } from 'express';
import { and, desc, eq, ilike, isNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client';
import { prompts, users } from '../db/schema';
import { AppError } from '../errors';
import { logger } from '../lib/logger';
import { mediaUrls } from '../media/signing';
import { requireUuidParam } from '../lib/params';
import { validate } from '../lib/validate';
import { requireAdminSession } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import { revokeAllSessions } from '../auth/service';
import { getPublicSiteSettings, updateSiteSettings, type SiteSettings } from './settings';
import { refreshMediaConfig } from '../media/config';
import { testAiConnection } from '../ai/provider';

const usersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'suspended', 'deleted', 'all']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const settingsSchema = z
  .object({
    siteName: z.string().trim().min(1).max(100).optional(),
    siteDescription: z.string().trim().max(300).optional(),
    registrationEnabled: z.boolean().optional(),
    uploadMaxBytes: z
      .number()
      .int()
      .min(1024 * 1024)
      .max(20 * 1024 * 1024)
      .optional(),
    aiProvider: z.enum(['none', 'openai-compatible']).optional(),
    aiBaseUrl: z.string().trim().url('Invalid URL.').or(z.literal('')).nullable().optional(),
    aiModel: z.string().trim().max(100).nullable().optional(),
    aiApiKey: z.string().trim().min(1).max(500).optional(),
    clearAiApiKey: z.boolean().optional(),
    reversePrompt: z.string().trim().max(5000).nullable().optional(),
    translationPrompt: z.string().trim().max(5000).nullable().optional(),
    storageMode: z.enum(['local', 'hybrid', 'cloud']).optional(),
    deliveryMode: z.enum(['site', 'cdn']).optional(),
    cdnBaseUrl: z.string().trim().url('Invalid URL.').or(z.literal('')).nullable().optional(),
    r2Endpoint: z.string().trim().url('Invalid URL.').or(z.literal('')).nullable().optional(),
    r2Bucket: z.string().trim().max(100).nullable().optional(),
    r2AccessKeyId: z.string().trim().min(1).max(500).optional(),
    r2SecretAccessKey: z.string().trim().min(1).max(500).optional(),
    clearR2Credentials: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field is required.',
  });

export const adminUsersRouter = Router();
export const adminSettingsRouter = Router();

async function findTargetUser(id: string) {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!row) throw new AppError('NOT_FOUND', 'User not found.');
  return row;
}

function publicAdminUser(
  user: typeof users.$inferSelect,
  promptCount: number,
): Record<string, unknown> {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    nickname: user.nickname,
    role: user.role,
    status: user.status,
    avatarUrl: user.avatarMediaId ? mediaUrls(user.avatarMediaId).variants.s : null,
    emailVerified: Boolean(user.emailVerifiedAt),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    deletedAt: user.deletedAt,
    promptCount,
  };
}

adminUsersRouter.get('/', requireAdminSession, async (req, res) => {
  const query = usersQuerySchema.parse(req.query);
  const conditions = [ne(users.role, 'system')];

  if (query.status !== 'all') conditions.push(eq(users.status, query.status));
  if (query.q?.trim()) {
    const like = `%${query.q.trim()}%`;
    const search = or(
      ilike(users.username, like),
      ilike(users.email, like),
      ilike(users.nickname, like),
    );
    if (search) conditions.push(search);
  }

  const promptCount = sql<number>`(
    select count(*)::int from prompts
    where prompts.owner_id = users.id and prompts.deleted_at is null
  )`;

  const rows = await db
    .select({ user: users, promptCount })
    .from(users)
    .where(and(...conditions))
    .orderBy(desc(users.createdAt))
    .limit(query.limit);

  res.json({
    data: rows.map((row) => publicAdminUser(row.user, row.promptCount)),
  });
});

adminUsersRouter.post('/:id/suspend', requireAdminSession, requireCsrf, async (req, res) => {
  const actor = req.auth;
  if (!actor) throw new AppError('AUTH_REQUIRED');

  const id = requireUuidParam(req.params.id);
  const target = await findTargetUser(id);
  if (target.role !== 'user') throw new AppError('FORBIDDEN');

  await db
    .update(users)
    .set({ status: 'suspended', updatedAt: new Date() })
    .where(eq(users.id, id));
  await revokeAllSessions(id);
  logger.info({ actorId: actor.user.id, userId: id }, 'admin suspended user');

  res.status(204).end();
});

adminUsersRouter.post('/:id/activate', requireAdminSession, requireCsrf, async (req, res) => {
  const actor = req.auth;
  if (!actor) throw new AppError('AUTH_REQUIRED');

  const id = requireUuidParam(req.params.id);
  const target = await findTargetUser(id);
  if (target.role !== 'user') throw new AppError('FORBIDDEN');

  await db
    .update(users)
    .set({ status: 'active', deletedAt: null, updatedAt: new Date() })
    .where(eq(users.id, id));
  logger.info({ actorId: actor.user.id, userId: id }, 'admin activated user');

  res.status(204).end();
});

adminUsersRouter.delete('/:id', requireAdminSession, requireCsrf, async (req, res) => {
  const actor = req.auth;
  if (!actor) throw new AppError('AUTH_REQUIRED');

  const id = requireUuidParam(req.params.id);
  const target = await findTargetUser(id);
  if (target.role !== 'user') throw new AppError('FORBIDDEN');

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        status: 'deleted',
        deletedAt: new Date(),
        deletionRequestedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id));

    await tx
      .update(prompts)
      .set({ deletedAt: new Date(), visibility: 'private', publishedAt: null })
      .where(and(eq(prompts.ownerId, id), isNull(prompts.deletedAt)));
  });

  await revokeAllSessions(id);
  logger.info({ actorId: actor.user.id, userId: id }, 'admin deleted user');

  res.status(204).end();
});

adminSettingsRouter.post('/ai/test', requireAdminSession, requireCsrf, async (_req, res) => {
  const result = await testAiConnection();
  res.json({ ok: true, ...result });
});

adminSettingsRouter.get('/', requireAdminSession, async (_req, res) => {
  res.json({ settings: await getPublicSiteSettings() });
});

adminSettingsRouter.patch(
  '/',
  requireAdminSession,
  requireCsrf,
  validate(settingsSchema),
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');

    const input = req.body as {
      aiBaseUrl?: string | null;
      aiModel?: string | null;
      reversePrompt?: string | null;
      translationPrompt?: string | null;
      cdnBaseUrl?: string | null;
      r2Endpoint?: string | null;
      r2Bucket?: string | null;
    } & Record<string, unknown>;

    const settings = await updateSiteSettings(actor.user.id, {
      ...(input as object),
      aiBaseUrl: input.aiBaseUrl === '' || input.aiBaseUrl === null ? null : input.aiBaseUrl,
      aiModel: input.aiModel === '' || input.aiModel === null ? null : input.aiModel,
      reversePrompt:
        input.reversePrompt === '' || input.reversePrompt === null ? null : input.reversePrompt,
      translationPrompt:
        input.translationPrompt === '' || input.translationPrompt === null
          ? null
          : input.translationPrompt,
      cdnBaseUrl:
        input.cdnBaseUrl === '' || input.cdnBaseUrl === null ? null : input.cdnBaseUrl,
      r2Endpoint:
        input.r2Endpoint === '' || input.r2Endpoint === null ? null : input.r2Endpoint,
      r2Bucket:
        input.r2Bucket === '' || input.r2Bucket === null ? null : input.r2Bucket,
    } as Partial<SiteSettings> & {
      aiApiKey?: string;
      clearAiApiKey?: boolean;
      r2AccessKeyId?: string;
      r2SecretAccessKey?: string;
      clearR2Credentials?: boolean;
    });

    await refreshMediaConfig();
    res.json({ settings });
  },
);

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
import {
  createUser,
  normalizeEmail,
  normalizeUsername,
  revokeAllSessions,
} from '../auth/service';
import { hashPassword } from '../auth/passwords';
import { emailSchema, passwordSchema, usernameSchema } from '../auth/schemas';
import { getPublicSiteSettings, updateSiteSettings, type SiteSettings } from './settings';
import { refreshMediaConfig } from '../media/config';
import { modulePreviewUploadRouter } from './module-preview-upload';

const usersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'suspended', 'deleted', 'all']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const adminCreateUserSchema = z.object({
  username: usernameSchema,
  email: emailSchema,
  password: passwordSchema,
  nickname: z.string().trim().max(50).nullable().optional(),
  role: z.enum(['user', 'admin']).default('user'),
});

const adminUpdateUserSchema = z
  .object({
    nickname: z.string().trim().max(50).nullable().optional(),
    email: emailSchema.optional(),
    role: z.enum(['user', 'admin']).optional(),
    password: passwordSchema.optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field is required.',
  });

const modulePageSettingsSchema = z.object({
  downloadUrl: z.string().trim().url('Invalid URL.').or(z.literal('')).nullable().optional(),
  version: z.string().trim().max(40).nullable().optional(),
  githubUrl: z.string().trim().url('Invalid URL.').or(z.literal('')).nullable().optional(),
  descriptionZh: z.string().trim().max(5000).nullable().optional(),
  descriptionEn: z.string().trim().max(5000).nullable().optional(),
  previewImageKeys: z.array(z.string().trim().max(256)).max(24).optional(),
});

type ModulePagePatch = z.infer<typeof modulePageSettingsSchema>;
type ModulePagesPatch = {
  chrome?: ModulePagePatch;
  comfyui?: ModulePagePatch;
};

function normalizeModulePagePatch(patch: ModulePagePatch): ModulePagePatch {
  return {
    ...patch,
    downloadUrl:
      patch.downloadUrl === '' || patch.downloadUrl === undefined ? null : patch.downloadUrl,
    version: patch.version === '' || patch.version === undefined ? null : patch.version,
    githubUrl: patch.githubUrl === '' || patch.githubUrl === undefined ? null : patch.githubUrl,
  };
}

function buildModulePagesPatch(
  raw: ModulePagesPatch | undefined,
): Partial<Record<'chrome' | 'comfyui', ModulePagePatch>> | undefined {
  if (!raw) return undefined;
  const out: Partial<Record<'chrome' | 'comfyui', ModulePagePatch>> = {};
  if (raw.chrome !== undefined) out.chrome = normalizeModulePagePatch(raw.chrome);
  if (raw.comfyui !== undefined) out.comfyui = normalizeModulePagePatch(raw.comfyui);
  return Object.keys(out).length > 0 ? out : undefined;
}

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
    modulePages: z
      .object({
        chrome: modulePageSettingsSchema.optional(),
        comfyui: modulePageSettingsSchema.optional(),
      })
      .optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field is required.',
  });

export const adminUsersRouter = Router();
export const adminSettingsRouter = Router();
adminSettingsRouter.use(modulePreviewUploadRouter);

async function countPromptsForUser(id: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(prompts)
    .where(and(eq(prompts.ownerId, id), isNull(prompts.deletedAt)));
  return row?.count ?? 0;
}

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

adminUsersRouter.post(
  '/',
  requireAdminSession,
  requireCsrf,
  validate(adminCreateUserSchema),
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');

    const input = req.body as {
      username: string;
      email: string;
      password: string;
      nickname?: string | null;
      role: 'user' | 'admin';
    };
    if (normalizeUsername(input.username) === 'system') {
      throw new AppError('VALIDATION_FAILED', 'This username is reserved.', { field: 'username' });
    }

    const user = await createUser({
      username: input.username,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      nickname: input.nickname?.trim() || null,
      role: input.role,
      emailVerifiedAt: new Date(),
    });

    logger.info(
      { actorId: actor.user.id, userId: user.id, role: user.role },
      'admin created user',
    );
    res.status(201).json({ user: publicAdminUser(user, 0) });
  },
);

adminUsersRouter.patch(
  '/:id',
  requireAdminSession,
  requireCsrf,
  validate(adminUpdateUserSchema),
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');

    const id = requireUuidParam(req.params.id);
    const target = await findTargetUser(id);
    if (target.role === 'system') throw new AppError('FORBIDDEN');

    const input = req.body as {
      nickname?: string | null;
      email?: string;
      role?: 'user' | 'admin';
      password?: string;
    };

    if (input.role && input.role !== 'admin' && target.id === actor.user.id) {
      throw new AppError('VALIDATION_FAILED', 'You cannot remove your own admin role.', {
        field: 'role',
      });
    }

    if (target.role === 'admin' && input.role === 'user') {
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(and(eq(users.role, 'admin'), eq(users.status, 'active')));
      if ((row?.count ?? 0) <= 1) {
        throw new AppError('VALIDATION_FAILED', 'At least one active admin is required.', {
          field: 'role',
        });
      }
    }

    if (input.email) {
      const email = normalizeEmail(input.email);
      const [duplicate] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, email), ne(users.id, id)))
        .limit(1);
      if (duplicate) {
        throw new AppError('DUPLICATE_CONTENT', 'Email is already registered.', {
          field: 'email',
        });
      }
    }

    const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (input.nickname !== undefined) updates.nickname = input.nickname?.trim() || null;
    if (input.email !== undefined) updates.email = normalizeEmail(input.email);
    if (input.role !== undefined) updates.role = input.role;
    if (input.password !== undefined) updates.passwordHash = await hashPassword(input.password);

    const [updated] = await db.update(users).set(updates).where(eq(users.id, id)).returning();
    if (!updated) throw new AppError('NOT_FOUND', 'User not found.');

    if (input.password !== undefined || input.role !== undefined) {
      await revokeAllSessions(id);
    }

    logger.info(
      { actorId: actor.user.id, userId: id, role: updated.role },
      'admin updated user',
    );
    res.json({ user: publicAdminUser(updated, await countPromptsForUser(id)) });
  },
);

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
      reversePrompt?: string | null;
      translationPrompt?: string | null;
      cdnBaseUrl?: string | null;
      r2Endpoint?: string | null;
      r2Bucket?: string | null;
      modulePages?: ModulePagesPatch;
    } & Record<string, unknown>;

    const modulePages = buildModulePagesPatch(input.modulePages);

    const settings = await updateSiteSettings(actor.user.id, {
      ...(input as object),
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
      ...(modulePages !== undefined ? { modulePages } : {}),
    } as Partial<SiteSettings> & {
      r2AccessKeyId?: string;
      r2SecretAccessKey?: string;
      clearR2Credentials?: boolean;
    });

    await refreshMediaConfig();
    res.json({ settings });
  },
);

import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../errors';
import { requireUuidParam } from '../lib/params';
import { validate } from '../lib/validate';
import { requireAdminSession } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import { createTag, listTags, mergeTags, publicTag, updateTag } from './service';

const createTagSchema = z.object({
  nameZh: z.string().trim().min(1).max(50),
  nameEn: z.string().trim().max(50).nullable().optional(),
  category: z.string().trim().max(50).nullable().optional(),
  aliases: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
});

const updateTagSchema = z
  .object({
    nameZh: z.string().trim().min(1).max(50).optional(),
    nameEn: z.string().trim().max(50).nullable().optional(),
    category: z.string().trim().max(50).nullable().optional(),
    status: z.enum(['active', 'hidden']).optional(),
    aliases: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field is required.',
  });

const mergeTagSchema = z.object({
  sourceId: z.string().uuid(),
  targetId: z.string().uuid(),
});

const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const adminTagsRouter = Router();

adminTagsRouter.get('/', requireAdminSession, async (req, res) => {
  const query = listQuerySchema.parse(req.query);
  const rows = await listTags({
    q: query.q,
    category: query.category,
    limit: query.limit,
    includeHidden: true,
  });

  res.json({ data: rows.map(publicTag) });
});

adminTagsRouter.post(
  '/',
  requireAdminSession,
  requireCsrf,
  validate(createTagSchema),
  async (req, res) => {
    const tag = await createTag(req.body);
    res.status(201).json({ tag: publicTag(tag) });
  },
);

adminTagsRouter.patch(
  '/:id',
  requireAdminSession,
  requireCsrf,
  validate(updateTagSchema),
  async (req, res) => {
    const id = requireUuidParam(req.params.id);
    const tag = await updateTag(id, req.body);
    res.json({ tag: publicTag(tag) });
  },
);

adminTagsRouter.post(
  '/merge',
  requireAdminSession,
  requireCsrf,
  validate(mergeTagSchema),
  async (req, res) => {
    const { sourceId, targetId } = req.body as { sourceId: string; targetId: string };
    if (!sourceId || !targetId) throw new AppError('VALIDATION_FAILED');

    const tag = await mergeTags(sourceId, targetId);
    res.json({ tag: publicTag(tag) });
  },
);

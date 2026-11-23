import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../errors';
import { requireUuidParam } from '../lib/params';
import { requireAdminSession } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import {
  createShareLink,
  deleteShareLink,
  listAdminShareLinks,
  reorderShareLinks,
  updateShareLink,
} from '../share-links/service';

const linkFields = {
  url: z.string().trim().min(1).max(2000),
  title: z.string().trim().max(200).optional(),
  description: z.string().max(4000).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(30).optional(),
  active: z.boolean().optional(),
  recommended: z.boolean().optional(),
};

const createSchema = z.object(linkFields);
const updateSchema = z
  .object({
    url: linkFields.url.optional(),
    title: linkFields.title,
    description: linkFields.description,
    tags: linkFields.tags,
    active: linkFields.active,
    recommended: linkFields.recommended,
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个字段。' });

export const adminShareLinksRouter = Router();

adminShareLinksRouter.get('/', requireAdminSession, async (_req, res) => {
  res.json({ links: await listAdminShareLinks() });
});

adminShareLinksRouter.post('/', requireAdminSession, requireCsrf, async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw new AppError('VALIDATION_FAILED', undefined, parsed.error.flatten());
  res.status(201).json({ link: await createShareLink(parsed.data) });
});

adminShareLinksRouter.post('/reorder', requireAdminSession, requireCsrf, async (req, res) => {
  const parsed = z
    .object({ ids: z.array(z.string().uuid()).min(1).max(200) })
    .safeParse(req.body);
  if (!parsed.success) throw new AppError('VALIDATION_FAILED', undefined, parsed.error.flatten());
  res.json({ links: await reorderShareLinks(parsed.data.ids) });
});

adminShareLinksRouter.patch('/:id', requireAdminSession, requireCsrf, async (req, res) => {
  const id = requireUuidParam(req.params.id);
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw new AppError('VALIDATION_FAILED', undefined, parsed.error.flatten());
  res.json({ link: await updateShareLink(id, parsed.data) });
});

adminShareLinksRouter.delete('/:id', requireAdminSession, requireCsrf, async (req, res) => {
  await deleteShareLink(requireUuidParam(req.params.id));
  res.json({ ok: true });
});

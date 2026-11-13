import { Router, type Request } from 'express';
import { z } from 'zod';
import { AppError } from '../errors';
import { requireAuth } from '../middleware/auth';
import { getTagBySlug, listTags, popularTags, publicTag } from './service';

const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const suggestQuerySchema = z.object({
  q: z.string().trim().max(100).default(''),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

const allTagsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(500),
});

function canSeeNsfw(req: Request): boolean {
  const user = req.auth?.user;
  return Boolean(user && (user.role === 'admin' || user.nsfwPref));
}

export const tagsRouter = Router();

tagsRouter.get('/', async (req, res) => {
  const query = listQuerySchema.parse(req.query);
  const rows = await listTags({
    q: query.q,
    category: query.category,
    limit: query.limit,
    publicOnly: true,
    nsfwAllowed: canSeeNsfw(req),
  });

  res.json({ data: rows.map(publicTag) });
});

tagsRouter.get('/all', requireAuth, async (req, res) => {
  const query = allTagsQuerySchema.parse(req.query);
  const rows = await listTags({
    q: query.q,
    category: query.category,
    limit: query.limit,
    publicOnly: false,
  });

  res.json({ data: rows.map(publicTag) });
});

tagsRouter.get('/popular', async (req, res) => {
  const limit = z.coerce.number().int().min(1).max(100).default(20).parse(req.query['limit']);
  const rows = await popularTags(limit, canSeeNsfw(req));
  res.json({ data: rows.map(publicTag) });
});

tagsRouter.get('/suggest', async (req, res) => {
  const query = suggestQuerySchema.parse(req.query);
  if (!query.q.trim()) {
    res.json({ data: [] });
    return;
  }

  const rows = await listTags({
    q: query.q,
    limit: query.limit,
    publicOnly: true,
    nsfwAllowed: canSeeNsfw(req),
  });
  res.json({ data: rows.map(publicTag) });
});

tagsRouter.get('/:slug', async (req, res) => {
  const raw = req.params['slug'];
  const slug = Array.isArray(raw) ? raw[0] : raw;
  if (!slug) throw new AppError('NOT_FOUND');

  const tag = await getTagBySlug(slug, true, canSeeNsfw(req));
  res.json({ tag: publicTag(tag) });
});

import { Router, type Request } from 'express';
import { AppError } from '../errors';
import { requireUuidParam } from '../lib/params';
import { validate } from '../lib/validate';
import { requireAuth } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import { rateLimit } from '../middleware/rate-limit';
import {
  addFavorite,
  createPrompt,
  deletePrompt,
  getPromptDetail,
  listPromptRevisions,
  listPublicPrompts,
  publishPrompt,
  removeFavorite,
  reportPrompt,
  unpublishPrompt,
  updatePrompt,
  type Actor,
} from './service';
import {
  createPromptSchema,
  favoriteSchema,
  listQuerySchema,
  reportPromptSchema,
  updatePromptSchema,
} from './schemas';

export function actorOf(req: Request): Actor | null {
  return req.auth ? { id: req.auth.user.id, role: req.auth.user.role } : null;
}

export const promptRouter = Router();

promptRouter.get('/', async (req, res) => {
  const query = listQuerySchema.parse(req.query);
  const actor = actorOf(req);
  const nsfwPref =
    req.auth?.kind === 'apiKey' && query.nsfw !== undefined
      ? query.nsfw
      : req.auth?.user.nsfwPref ?? false;

  const page = await listPublicPrompts({
    cursor: query.cursor,
    limit: query.limit,
    type: query.type,
    q: query.q,
    tags: query.tags,
    tagMode: query.tagMode,
    sort: query.sort,
    seed: query.seed,
    viewer: actor
      ? {
          id: actor.id,
          role: actor.role,
          nsfwPref,
        }
      : null,
  });

  res.json(page);
});

promptRouter.get('/:identifier', async (req, res) => {
  const raw = req.params.identifier;
  const identifier = Array.isArray(raw) ? raw[0] : raw;
  if (!identifier) throw new AppError('NOT_FOUND');

  const prompt = await getPromptDetail(identifier, actorOf(req), req.auth?.user.nsfwPref ?? false);
  res.json({ prompt });
});

promptRouter.post(
  '/',
  rateLimit({
    points: 30,
    duration: 60 * 60,
    keyPrefix: 'prompt-create',
    key: (req) => req.auth?.user.id ?? req.ip ?? 'unknown',
  }),
  requireCsrf,
  validate(createPromptSchema),
  async (req, res) => {
    const prompt = await createPrompt(actorOf(req), req.body);
    res.status(201).json({ prompt });
  },
);

promptRouter.patch(
  '/:id',
  requireAuth,
  requireCsrf,
  validate(updatePromptSchema),
  async (req, res) => {
    const actor = actorOf(req);
    if (!actor) throw new AppError('AUTH_REQUIRED');

    const id = requireUuidParam(req.params.id);
    const prompt = await updatePrompt(actor, id, req.body);
    res.json({ prompt });
  },
);

promptRouter.delete('/:id', requireAuth, requireCsrf, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new Error('missing actor');

  const id = requireUuidParam(req.params.id);
  await deletePrompt(actor, id);
  res.status(204).end();
});

promptRouter.post('/:id/publish', requireAuth, requireCsrf, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new AppError('AUTH_REQUIRED');

  const id = requireUuidParam(req.params.id);
  const prompt = await publishPrompt(actor, id);
  res.json({ prompt });
});

promptRouter.post('/:id/unpublish', requireAuth, requireCsrf, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new Error('missing actor');

  const id = requireUuidParam(req.params.id);
  const prompt = await unpublishPrompt(actor, id);
  res.json({ prompt });
});

promptRouter.post(
  '/:id/favorite',
  requireAuth,
  requireCsrf,
  validate(favoriteSchema),
  async (req, res) => {
    const actor = actorOf(req);
    if (!actor) throw new AppError('AUTH_REQUIRED');

    const id = requireUuidParam(req.params.id);
    const { folderId } = req.body as { folderId?: string | null };
    await addFavorite(actor.id, id, folderId ?? null);
    res.status(204).end();
  },
);

promptRouter.delete('/:id/favorite', requireAuth, requireCsrf, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new Error('missing actor');

  const id = requireUuidParam(req.params.id);
  await removeFavorite(actor.id, id);
  res.status(204).end();
});

promptRouter.post(
  '/:id/report',
  rateLimit({
    points: 10,
    duration: 60 * 60,
    keyPrefix: 'prompt-report',
    key: (req) => req.auth?.user.id ?? req.ip ?? 'unknown',
  }),
  validate(reportPromptSchema),
  async (req, res) => {
    const id = requireUuidParam(req.params.id);
    const { reason, detail } = req.body as { reason: string; detail?: string };
    await reportPrompt(actorOf(req), id, reason, detail);
    res.status(202).json({ ok: true });
  },
);

promptRouter.get('/:id/revisions', requireAuth, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new Error('missing actor');

  const id = requireUuidParam(req.params.id);
  const revisions = await listPromptRevisions(actor, id);
  res.json({ data: revisions });
});

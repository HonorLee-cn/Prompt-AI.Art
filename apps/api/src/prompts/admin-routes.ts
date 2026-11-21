import { Router } from 'express';
import { AppError } from '../errors';
import { requireUuidParam } from '../lib/params';
import { validate } from '../lib/validate';
import { requireAdminSession } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import { actorOf } from './routes';
import {
  adminBatchUpdatePrompts,
  adminDeletePrompt,
  adminPublishPrompt,
  adminRestorePrompt,
  adminStats,
  blockPrompt,
  getAdminPrompt,
  listAdminPrompts,
  listAdminQueue,
  resolveReport,
  unblockPrompt,
  updatePrompt,
} from './service';
import {
  adminBatchUpdatePromptSchema,
  adminEditPromptSchema,
  adminPromptQuerySchema,
  blockPromptSchema,
  resolveReportSchema,
} from './schemas';

export const adminRouter = Router();

adminRouter.get('/ping', requireAdminSession, (_req, res) => {
  res.json({ ok: true });
});

adminRouter.get('/prompts', requireAdminSession, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new AppError('AUTH_REQUIRED');

  const query = adminPromptQuerySchema.parse(req.query);
  res.json(
    await listAdminPrompts(actor, {
      cursor: query.cursor,
      limit: query.limit,
      q: query.q,
      status: query.status,
      type: query.type,
      tags: query.tags,
    }),
  );
});

adminRouter.post(
  '/prompts/batch',
  requireAdminSession,
  requireCsrf,
  validate(adminBatchUpdatePromptSchema),
  async (req, res) => {
    const actor = actorOf(req);
    if (!actor) throw new AppError('AUTH_REQUIRED');

    res.json(
      await adminBatchUpdatePrompts(actor, req.body as {
        ids: string[];
        visibility?: 'public' | 'private';
        nsfwLevel?: number;
        ownerId?: string | null;
      }),
    );
  },
);

adminRouter.get('/prompts/:id', requireAdminSession, async (req, res) => {
  const id = requireUuidParam(req.params.id);
  res.json({ prompt: await getAdminPrompt(id) });
});

adminRouter.delete('/prompts/:id', requireAdminSession, requireCsrf, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new AppError('AUTH_REQUIRED');

  const id = requireUuidParam(req.params.id);
  res.json({ prompt: await adminDeletePrompt(actor, id) });
});

adminRouter.post('/prompts/:id/restore', requireAdminSession, requireCsrf, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new AppError('AUTH_REQUIRED');

  const id = requireUuidParam(req.params.id);
  res.json({ prompt: await adminRestorePrompt(actor, id) });
});

adminRouter.get('/queue', requireAdminSession, async (_req, res) => {
  res.json(await listAdminQueue());
});

adminRouter.get('/stats', requireAdminSession, async (_req, res) => {
  res.json(await adminStats());
});

adminRouter.patch(
  '/prompts/:id',
  requireAdminSession,
  requireCsrf,
  validate(adminEditPromptSchema),
  async (req, res) => {
    const actor = actorOf(req);
    if (!actor) throw new AppError('AUTH_REQUIRED');

    const id = requireUuidParam(req.params.id);
    const prompt = await updatePrompt(actor, id, req.body);
    res.json({ prompt });
  },
);

adminRouter.post('/prompts/:id/publish', requireAdminSession, requireCsrf, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new AppError('AUTH_REQUIRED');

  const id = requireUuidParam(req.params.id);
  const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
  const prompt = await adminPublishPrompt(actor, id, note);
  res.json({ prompt });
});

adminRouter.post(
  '/prompts/:id/block',
  requireAdminSession,
  requireCsrf,
  validate(blockPromptSchema),
  async (req, res) => {
    const actor = actorOf(req);
    if (!actor) throw new AppError('AUTH_REQUIRED');

    const id = requireUuidParam(req.params.id);
    const { reason } = req.body as { reason: string };
    const prompt = await blockPrompt(actor, id, reason);
    res.json({ prompt });
  },
);

adminRouter.post('/prompts/:id/unblock', requireAdminSession, requireCsrf, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new AppError('AUTH_REQUIRED');

  const id = requireUuidParam(req.params.id);
  const prompt = await unblockPrompt(actor, id);
  res.json({ prompt });
});

adminRouter.post(
  '/reports/:id/resolve',
  requireAdminSession,
  requireCsrf,
  validate(resolveReportSchema),
  async (req, res) => {
    const actor = actorOf(req);
    if (!actor) throw new AppError('AUTH_REQUIRED');

    const id = requireUuidParam(req.params.id);
    const { action } = req.body as { action: 'resolve' | 'dismiss' };
    await resolveReport(actor, id, action);
    res.status(204).end();
  },
);

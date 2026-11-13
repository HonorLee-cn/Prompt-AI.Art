import { Router } from 'express';
import { AppError } from '../errors';
import { requireUuidParam } from '../lib/params';
import { validate } from '../lib/validate';
import { requireAuth } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import { actorOf } from './routes';
import {
  createFolder,
  deleteFolder,
  listFavorites,
  listFolders,
  listUserPrompts,
  updateFolder,
} from './service';
import { folderSchema, folderUpdateSchema, listQuerySchema } from './schemas';

export const libraryRouter = Router();

libraryRouter.get('/prompts', requireAuth, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new AppError('AUTH_REQUIRED');

  const query = listQuerySchema.parse(req.query);
  const page = await listUserPrompts(actor.id, {
    cursor: query.cursor,
    limit: query.limit,
    status: query.status,
    type: query.type,
  });

  res.json(page);
});

libraryRouter.get('/favorites', requireAuth, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new AppError('AUTH_REQUIRED');

  const query = listQuerySchema.parse(req.query);
  const page = await listFavorites(actor.id, {
    cursor: query.cursor,
    limit: query.limit,
    folderId: query.folderId,
  });

  res.json(page);
});

libraryRouter.get('/favorite-folders', requireAuth, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new AppError('AUTH_REQUIRED');

  res.json({ data: await listFolders(actor.id) });
});

libraryRouter.post(
  '/favorite-folders',
  requireAuth,
  requireCsrf,
  validate(folderSchema),
  async (req, res) => {
    const actor = actorOf(req);
    if (!actor) throw new AppError('AUTH_REQUIRED');

    const { name, sort } = req.body as { name: string; sort?: number };
    const folder = await createFolder(actor.id, name, sort ?? 0);
    res.status(201).json({ folder });
  },
);

libraryRouter.patch(
  '/favorite-folders/:id',
  requireAuth,
  requireCsrf,
  validate(folderUpdateSchema),
  async (req, res) => {
    const actor = actorOf(req);
    if (!actor) throw new AppError('AUTH_REQUIRED');

    const id = requireUuidParam(req.params.id);
    const folder = await updateFolder(actor.id, id, req.body);
    res.json({ folder });
  },
);

libraryRouter.delete('/favorite-folders/:id', requireAuth, requireCsrf, async (req, res) => {
  const actor = actorOf(req);
  if (!actor) throw new AppError('AUTH_REQUIRED');

  const id = requireUuidParam(req.params.id);
  await deleteFolder(actor.id, id);
  res.status(204).end();
});

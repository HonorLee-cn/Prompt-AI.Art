import { Router } from 'express';
import { requireUuidParam } from '../lib/params';
import { actorOf } from '../prompts/routes';
import { getPublicUserProfile, listUserPublicPrompts } from './service';
import { userPromptsQuerySchema } from './schemas';

export const usersRouter = Router();

usersRouter.get('/:id/prompts', async (req, res) => {
  const id = requireUuidParam(req.params.id);
  const query = userPromptsQuerySchema.parse(req.query);
  const actor = actorOf(req);

  const page = await listUserPublicPrompts(id, {
    cursor: query.cursor,
    limit: query.limit,
    type: query.type,
    sort: query.sort,
    seed: query.seed,
    viewer: actor
      ? {
          id: actor.id,
          role: actor.role,
          nsfwPref: req.auth?.user.nsfwPref ?? false,
        }
      : null,
  });

  res.json(page);
});

usersRouter.get('/:id', async (req, res) => {
  const id = requireUuidParam(req.params.id);
  const profile = await getPublicUserProfile(id);
  res.json(profile);
});
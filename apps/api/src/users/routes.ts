import { Router } from 'express';
import { actorOf } from '../prompts/routes';
import { parsePublicUserRouteKey } from './params';
import { getPublicUserProfile, listUserPublicPrompts } from './service';
import { userPromptsQuerySchema } from './schemas';

export const usersRouter = Router();

usersRouter.get('/:username/prompts', async (req, res) => {
  const routeKey = parsePublicUserRouteKey(req.params.username);
  const query = userPromptsQuerySchema.parse(req.query);
  const actor = actorOf(req);

  const page = await listUserPublicPrompts(routeKey, {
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
          nsfwPref: req.auth?.user.nsfwPref ?? false,
        }
      : null,
  });

  res.json(page);
});

usersRouter.get('/:username', async (req, res) => {
  const routeKey = parsePublicUserRouteKey(req.params.username);
  const profile = await getPublicUserProfile(routeKey);
  res.json(profile);
});
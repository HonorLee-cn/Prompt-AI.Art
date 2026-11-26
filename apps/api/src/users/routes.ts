import { Router } from 'express';
import { actorOf } from '../prompts/routes';
import { parsePublicUserRouteKey } from './params';
import { getPublicUserProfile, listUserPublicPrompts, listUserPublicTags } from './service';
import { userPromptsQuerySchema, userTagsQuerySchema } from './schemas';

export const usersRouter = Router();

usersRouter.get('/:username/tags', async (req, res) => {
  const routeKey = parsePublicUserRouteKey(req.params.username);
  const query = userTagsQuerySchema.parse(req.query);
  const actor = actorOf(req);

  const data = await listUserPublicTags(routeKey, {
    limit: query.limit,
    viewer: actor
      ? {
          id: actor.id,
          role: actor.role,
          nsfwPref: req.auth?.user.nsfwPref ?? false,
        }
      : null,
  });

  res.json({ data });
});

usersRouter.get('/:username/prompts', async (req, res) => {
  const routeKey = parsePublicUserRouteKey(req.params.username);
  const query = userPromptsQuerySchema.parse(req.query);
  const actor = actorOf(req);
  const nsfwPref =
    req.auth?.kind === 'apiKey' && query.nsfw !== undefined
      ? query.nsfw
      : req.auth?.user.nsfwPref ?? false;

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
          nsfwPref,
        }
      : null,
  });

  res.json(page);
});

usersRouter.get('/:username', async (req, res) => {
  const routeKey = parsePublicUserRouteKey(req.params.username);
  const actor = actorOf(req);
  const profile = await getPublicUserProfile(
    routeKey,
    actor
      ? {
          id: actor.id,
          role: actor.role,
          nsfwPref: req.auth?.user.nsfwPref ?? false,
        }
      : null,
  );
  res.json(profile);
});
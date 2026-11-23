import { Router } from 'express';
import { requireUuidParam } from '../lib/params';
import { actorOf } from '../prompts/routes';
import { requireUsernameParam } from './params';
import { getPublicUserProfile, listUserPublicPrompts, resolveLegacyUserUsername } from './service';
import { userPromptsQuerySchema } from './schemas';

export const usersRouter = Router();

usersRouter.get('/legacy/:id/username', async (req, res) => {
  const id = requireUuidParam(req.params.id);
  const payload = await resolveLegacyUserUsername(id);
  res.json(payload);
});

usersRouter.get('/:username/prompts', async (req, res) => {
  const username = requireUsernameParam(req.params.username);
  const query = userPromptsQuerySchema.parse(req.query);
  const actor = actorOf(req);

  const page = await listUserPublicPrompts(username, {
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

usersRouter.get('/:username', async (req, res) => {
  const username = requireUsernameParam(req.params.username);
  const profile = await getPublicUserProfile(username);
  res.json(profile);
});
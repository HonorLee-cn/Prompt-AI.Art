import { Router } from 'express';
import { API_PREFIX, SITE } from '@promptai/shared';

export const apiRouter = Router();

apiRouter.get('/', (_req, res) => {
  res.json({
    name: SITE.name,
    api: API_PREFIX,
    version: 'v1',
  });
});

import { Router } from 'express';
import { API_PREFIX, SITE } from '@promptai/shared';
import { authRouter, meRouter } from '../auth/routes';
import { mediaRouter } from '../media/routes';
import { libraryRouter } from '../prompts/library-routes';
import { promptRouter } from '../prompts/routes';
import { adminRouter } from './admin';

export const apiRouter = Router();

apiRouter.get('/', (_req, res) => {
  res.json({
    name: SITE.name,
    api: API_PREFIX,
    version: 'v1',
  });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/me', meRouter);
apiRouter.use('/media', mediaRouter);
apiRouter.use('/prompts', promptRouter);
apiRouter.use('/me', libraryRouter);
apiRouter.use('/admin', adminRouter);

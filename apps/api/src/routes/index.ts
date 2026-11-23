import { Router } from 'express';
import { config } from '../config/env';
import { API_PREFIX, SITE } from '@promptai/shared';
import { authRouter, meRouter } from '../auth/routes';
import { mediaRouter } from '../media/routes';
import { aiRouter } from '../ai/routes';
import { adminSettingsRouter, adminUsersRouter } from '../admin/routes';
import { adminMediaRouter } from '../admin/media-routes';
import { adminTranslationRouter } from '../admin/translation-routes';
import { adminAiRouter } from '../admin/ai-routes';
import { adminShareLinksRouter } from '../admin/share-link-routes';
import { meSettingsRouter } from '../me/routes';
import { libraryRouter } from '../prompts/library-routes';
import { promptRouter } from '../prompts/routes';
import { searchRouter } from '../search/routes';
import { adminTagsRouter } from '../tags/admin-routes';
import { tagsRouter } from '../tags/routes';
import { usersRouter } from '../users/routes';
import { siteRouter } from '../site/routes';
import { shareLinksRouter } from '../share-links/routes';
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
apiRouter.use('/ai', aiRouter);
apiRouter.use('/me', libraryRouter);
apiRouter.use('/me', meSettingsRouter);
apiRouter.use(`${config.ADMIN_PATH}/users`, adminUsersRouter);
apiRouter.use(`${config.ADMIN_PATH}/settings`, adminSettingsRouter);
apiRouter.use(`${config.ADMIN_PATH}/media`, adminMediaRouter);
apiRouter.use(`${config.ADMIN_PATH}/translation`, adminTranslationRouter);
apiRouter.use(`${config.ADMIN_PATH}/ai`, adminAiRouter);
apiRouter.use(`${config.ADMIN_PATH}/share-links`, adminShareLinksRouter);
apiRouter.use(`${config.ADMIN_PATH}/tags`, adminTagsRouter);
apiRouter.use(config.ADMIN_PATH, adminRouter);
apiRouter.use('/tags', tagsRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/search', searchRouter);
apiRouter.use('/site', siteRouter);
apiRouter.use('/share-links', shareLinksRouter);

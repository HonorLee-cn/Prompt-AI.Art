import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config/env';
import { AppError } from '../errors';
import { validate } from '../lib/validate';
import { requireSession } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import { rateLimit } from '../middleware/rate-limit';
import { cancelAccountDeletion, exportUserData, requestAccountDeletion } from './service';
import { translateText } from './translate';

const translateSchema = z.object({
  text: z.string().trim().min(1).max(5000),
  from: z.enum(['zh', 'en', 'auto']).default('auto'),
  to: z.enum(['zh', 'en']),
});

export const meSettingsRouter = Router();

meSettingsRouter.get('/export', requireSession, async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError('AUTH_REQUIRED');

  res.setHeader('content-disposition', 'attachment; filename="prompt-ai-art-export.json"');
  res.json(await exportUserData(auth.user.id));
});

meSettingsRouter.post('/deletion', requireSession, requireCsrf, async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError('AUTH_REQUIRED');

  const requestedAt = await requestAccountDeletion(auth.user.id);
  res.json({ deletionRequestedAt: requestedAt });
});

meSettingsRouter.post('/deletion/cancel', requireSession, requireCsrf, async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError('AUTH_REQUIRED');

  await cancelAccountDeletion(auth.user.id);
  res.status(204).end();
});

meSettingsRouter.post(
  '/translate',
  requireSession,
  requireCsrf,
  rateLimit({
    points: 30,
    duration: 60 * 60,
    keyPrefix: 'translate',
    key: (req) => req.auth?.user.id ?? req.ip ?? 'unknown',
  }),
  validate(translateSchema),
  async (req, res) => {
    if (!config.translate.enabled) throw new AppError('TRANSLATION_UNAVAILABLE');
    const text = await translateText(req.body);
    res.json({ text });
  },
);

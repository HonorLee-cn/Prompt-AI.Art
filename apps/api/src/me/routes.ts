import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../errors';
import { validate } from '../lib/validate';
import { requireSession } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import { rateLimit } from '../middleware/rate-limit';
import { cancelAccountDeletion, exportUserData, requestAccountDeletion } from './service';
import { translateText, translateTextStream } from './translate';

const translateSchema = z.object({
  text: z.string().trim().min(1).max(5000),
  from: z.enum(['zh', 'en', 'auto']).default('auto'),
  to: z.enum(['zh', 'en']),
  kind: z.enum(['title', 'prompt']).default('prompt'),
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

const translationLimit = rateLimit({
  points: 30,
  duration: 60 * 60,
  keyPrefix: 'translate',
  key: (req) => req.auth?.user.id ?? req.ip ?? 'unknown',
});

meSettingsRouter.post(
  '/translate',
  requireSession,
  requireCsrf,
  translationLimit,
  validate(translateSchema),
  async (req, res) => {
    const text = await translateText(req.body);
    res.json({ text });
  },
);

meSettingsRouter.post(
  '/translate/stream',
  requireSession,
  requireCsrf,
  translationLimit,
  validate(translateSchema),
  async (req, res) => {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    try {
      for await (const event of translateTextStream(req.body)) {
        if (res.writableEnded || res.destroyed) break;
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    } catch (error) {
      if (!res.writableEnded && !res.destroyed) {
        const code = error instanceof AppError ? error.code : 'TRANSLATION_FAILED';
        const message =
          error instanceof AppError ? error.message : '翻译过程中发生错误，请稍后重试。';
        res.write(`data: ${JSON.stringify({ type: 'error', code, message })}\n\n`);
      }
    } finally {
      if (!res.writableEnded && !res.destroyed) res.end();
    }
  },
);

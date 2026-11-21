import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { UPLOAD_LIMITS } from '@promptai/shared';
import { AppError } from '../errors';
import { requireUuidParam } from '../lib/params';
import { validate } from '../lib/validate';
import { requireAuth } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import { rateLimit } from '../middleware/rate-limit';
import { createMediaFromBuffer, createMediaFromUrl } from '../media/service';
import { createReverseJob, getOwnedJob, getReverseQuota } from './service';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD_LIMITS.imageMaxBytes, files: 1 },
});

const urlSchema = z.object({
  url: z.string().trim().url('Invalid URL.').max(2048),
  language: z.enum(['zh', 'en']).optional().default('zh'),
});

function reverseLanguage(value: unknown): 'zh' | 'en' {
  return value === 'en' ? 'en' : 'zh';
}

export const aiRouter = Router();

const reverseLimit = rateLimit({
  points: 10,
  duration: 60 * 60,
  keyPrefix: 'ai-reverse',
  key: (req) => req.auth?.user.id ?? req.ip ?? 'unknown',
  skip: (req) => req.auth?.user.role === 'admin',
});

aiRouter.post(
  '/reverse',
  requireAuth,
  requireCsrf,
  reverseLimit,
  upload.single('file'),
  async (req, res) => {
    const auth = req.auth;
    if (!auth) throw new AppError('AUTH_REQUIRED');
    if (!req.file) throw new AppError('VALIDATION_FAILED', 'File is required.', { field: 'file' });

    const created = await createMediaFromBuffer({
      buffer: req.file.buffer,
      ownerId: auth.user.id,
    });

    const job = await createReverseJob({
      userId: auth.user.id,
      mediaId: created.media.id,
      imageSha256: created.media.sha256,
      sourceType: 'upload',
      language: reverseLanguage((req.body as { language?: unknown } | undefined)?.language),
      role: auth.user.role,
    });

    res.status(202).json({ job });
  },
);

aiRouter.post(
  '/reverse/url',
  requireAuth,
  requireCsrf,
  reverseLimit,
  validate(urlSchema),
  async (req, res) => {
    const auth = req.auth;
    if (!auth) throw new AppError('AUTH_REQUIRED');

    const { url, language } = req.body as { url: string; language: 'zh' | 'en' };
    const created = await createMediaFromUrl({ url, ownerId: auth.user.id });

    const job = await createReverseJob({
      userId: auth.user.id,
      mediaId: created.media.id,
      imageSha256: created.media.sha256,
      sourceType: 'url',
      sourceUrl: url,
      language,
      role: auth.user.role,
    });

    res.status(202).json({ job });
  },
);

aiRouter.get('/quota', requireAuth, async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError('AUTH_REQUIRED');
  res.json(await getReverseQuota(auth.user.id, auth.user.role));
});

aiRouter.get('/jobs/:id', requireAuth, async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError('AUTH_REQUIRED');

  const id = requireUuidParam(req.params.id);
  res.json({ job: await getOwnedJob(auth.user.id, id, auth.user.role === 'admin') });
});

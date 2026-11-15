import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { UPLOAD_LIMITS } from '@promptai/shared';
import { getSiteSettings } from '../admin/settings';
import { AppError } from '../errors';
import { validate } from '../lib/validate';
import { requireUuidParam } from '../lib/params';
import { requireCsrf } from '../middleware/csrf';
import { rateLimit } from '../middleware/rate-limit';
import { absolutePath } from './paths';
import {
  createMediaFromBuffer,
  createMediaFromUrl,
  getMediaWithVariants,
  serializeMedia,
} from './service';
import { isMediaVariant, verifyMediaSignature } from './signing';
import { sendRemoteMediaByKey } from './delivery';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: UPLOAD_LIMITS.imageMaxBytes,
    files: 1,
  },
});

const fromUrlSchema = z.object({
  url: z.string().trim().url('Invalid URL.').max(2048),
});

export const mediaRouter = Router();

mediaRouter.post(
  '/',
  rateLimit({
    points: 60,
    duration: 60 * 60,
    keyPrefix: 'media-upload',
    key: (req) => req.auth?.user.id ?? req.ip ?? 'unknown',
  }),
  requireCsrf,
  upload.single('file'),
  async (req, res) => {
    if (!req.file) {
      throw new AppError('VALIDATION_FAILED', 'File is required.', { field: 'file' });
    }

    const settings = await getSiteSettings();
    if (req.file.size > settings.uploadMaxBytes) {
      throw new AppError('MEDIA_INVALID', 'File exceeds the upload limit.');
    }

    const result = await createMediaFromBuffer({
      buffer: req.file.buffer,
      ownerId: req.auth?.user.id ?? null,
    });

    res.status(201).json({ media: serializeMedia(result.media, result.variants) });
  },
);

mediaRouter.post(
  '/from-url',
  rateLimit({
    points: 30,
    duration: 60 * 60,
    keyPrefix: 'media-from-url',
    key: (req) => req.auth?.user.id ?? req.ip ?? 'unknown',
  }),
  requireCsrf,
  validate(fromUrlSchema),
  async (req, res) => {
    const { url } = req.body as { url: string };
    const result = await createMediaFromUrl({
      url,
      ownerId: req.auth?.user.id ?? null,
    });

    res.status(201).json({ media: serializeMedia(result.media, result.variants) });
  },
);

mediaRouter.get('/:id', async (req, res, next) => {
  const id = requireUuidParam(req.params.id);
  const variant = isMediaVariant(req.query.v) ? req.query.v : 'orig';

  const { media, variants } = await getMediaWithVariants(id);

  if (media.status === 'deleted') throw new AppError('NOT_FOUND');
  if (media.status === 'temp' && media.expiresAt && media.expiresAt.getTime() <= Date.now()) {
    throw new AppError('NOT_FOUND');
  }

  const signed = verifyMediaSignature(id, variant, req.query.exp, req.query.sig);
  const isOwner =
    req.auth?.user.role === 'admin' ||
    (req.auth?.user.id !== undefined && media.ownerId === req.auth.user.id);

  if (!signed && !isOwner) throw new AppError('NOT_FOUND');

  const storageKey =
    variant === 'orig'
      ? media.storageKey
      : variants.find((item) => item.name === variant)?.storageKey;

  if (!storageKey) throw new AppError('NOT_FOUND');

  res.setHeader('Cache-Control', signed ? 'private, max-age=3600' : 'private, no-store');
  res.type(media.mime);

  res.sendFile(absolutePath(storageKey), (error) => {
    if (!error) return;
    void sendRemoteMediaByKey(res, storageKey)
      .then((sent) => {
        if (!sent) next(new AppError('NOT_FOUND', 'Media file is missing.'));
      })
      .catch(() => next(new AppError('NOT_FOUND', 'Media file is missing.')));
  });
});

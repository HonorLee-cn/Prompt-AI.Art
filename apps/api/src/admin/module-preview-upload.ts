import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { AppError } from '../errors';
import { config } from '../config/env';
import { requireAdminSession } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import { newModulePreviewKey, type ModulePageKey } from '../site/module-pages';
import { getSiteSettings, updateSiteSettings } from './settings';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
});

const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function parseModule(value: unknown): ModulePageKey {
  if (value === 'chrome' || value === 'comfyui') return value;
  throw new AppError('VALIDATION_FAILED', 'Invalid module.', { field: 'module' });
}

export const modulePreviewUploadRouter = Router();

modulePreviewUploadRouter.post(
  '/module-previews',
  requireAdminSession,
  requireCsrf,
  upload.single('file'),
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');
    if (!req.file) throw new AppError('VALIDATION_FAILED', 'File is required.');

    const module = parseModule(req.body?.module);
    const mime = req.file.mimetype;
    if (!MIME_EXT[mime]) {
      throw new AppError('MEDIA_INVALID', 'Only JPEG, PNG, WebP or GIF images are allowed.');
    }

    const key = newModulePreviewKey(module, MIME_EXT[mime] ?? 'png');
    const target = path.join(config.uploadDir, key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, req.file.buffer);

    const settings = await getSiteSettings();
    const current = settings.modulePages[module];
    const previewImageKeys = [...current.previewImageKeys, key].slice(0, 24);
    await updateSiteSettings(actor.user.id, {
      modulePages: {
        ...settings.modulePages,
        [module]: { ...current, previewImageKeys },
      },
    });

    res.status(201).json({ key, url: `/media/${key}` });
  },
);

modulePreviewUploadRouter.delete(
  '/module-previews',
  requireAdminSession,
  requireCsrf,
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');

    const module = parseModule(req.body?.module);
    const key = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
    if (!key.startsWith(`site-pages/${module}/`)) {
      throw new AppError('VALIDATION_FAILED', 'Invalid preview key.');
    }

    const settings = await getSiteSettings();
    const current = settings.modulePages[module];
    const nextKeys = current.previewImageKeys.filter((item) => item !== key);
    if (nextKeys.length === current.previewImageKeys.length) {
      throw new AppError('NOT_FOUND');
    }

    await updateSiteSettings(actor.user.id, {
      modulePages: {
        ...settings.modulePages,
        [module]: { ...current, previewImageKeys: nextKeys },
      },
    });

    const target = path.join(config.uploadDir, key);
    await fs.unlink(target).catch(() => undefined);

    res.status(204).end();
  },
);
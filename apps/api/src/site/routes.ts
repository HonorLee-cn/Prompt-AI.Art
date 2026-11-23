import { Router } from 'express';
import { AppError } from '../errors';
import { getSiteSettings } from '../admin/settings';
import { toPublicModulePage, type ModulePageKey } from './module-pages';

export const siteRouter = Router();

function parseModuleKey(value: string): ModulePageKey {
  if (value === 'chrome' || value === 'comfyui') return value;
  throw new AppError('NOT_FOUND');
}

siteRouter.get('/module-pages/:key', async (req, res) => {
  const raw = req.params.key;
  const key = parseModuleKey(Array.isArray(raw) ? (raw[0] ?? '') : raw);
  const settings = await getSiteSettings();
  res.json({ page: toPublicModulePage(key, settings.modulePages[key]) });
});
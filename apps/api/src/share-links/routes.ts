import { Router } from 'express';
import { listPublicShareLinks } from './service';

export const shareLinksRouter = Router();

shareLinksRouter.get('/', async (req, res) => {
  const raw = req.query.tag;
  const tag = typeof raw === 'string' ? raw.slice(0, 30) : undefined;
  res.json(await listPublicShareLinks(tag));
});

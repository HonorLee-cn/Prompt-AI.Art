import { Router } from 'express';
import { requireAdminSession } from '../middleware/auth';

export const adminRouter = Router();

adminRouter.get('/ping', requireAdminSession, (_req, res) => {
  res.json({ ok: true });
});

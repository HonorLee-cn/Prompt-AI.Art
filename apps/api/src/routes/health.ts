import { Router } from 'express';
import { SITE } from '@promptai/shared';
import { config } from '../config/env';
import { pool } from '../db/client';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  res.json({
    ok: true,
    name: SITE.name,
    version: config.version,
    env: config.NODE_ENV,
    uptime: Math.round(process.uptime()),
    now: new Date().toISOString(),
  });
});

healthRouter.get('/ready', async (_req, res, next) => {
  try {
    await pool.query('select 1');
    res.json({ ok: true, db: 'up' });
  } catch (error) {
    next(error);
  }
});

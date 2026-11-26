import path from 'node:path';
import cors, { type CorsOptions } from 'cors';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { config } from './config/env';
import { httpLogger } from './lib/http-logger';
import { authenticate } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { requestId } from './middleware/request-id';
import { apiRouter } from './routes';
import { serveSpaIndex, siteRouter, webDistPath } from './routes/site';
import { sendRemoteMediaByKey } from './media/delivery';
import { healthRouter } from './routes/health';

const corsOptions: CorsOptions = {
  credentials: true,
  origin(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }
    if (config.corsOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    if (origin.startsWith('chrome-extension://')) {
      callback(null, true);
      return;
    }
    callback(null, false);
  },
};

export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(requestId);
  app.use(httpLogger);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          mediaSrc: ["'self'", 'blob:', 'https:'],
          connectSrc: ["'self'", 'https:'],
          fontSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
          upgradeInsecureRequests: config.isProd ? [] : null,
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cors(corsOptions));
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  app.use('/healthz', healthRouter);
  app.use('/api/v1', authenticate, apiRouter);
  app.use(siteRouter);

  // Media files are immutable once written; public URLs are long-cacheable.
  app.use(
    '/media',
    express.static(config.uploadDir, {
      maxAge: '365d',
      immutable: true,
      fallthrough: true,
      setHeaders: (res) => res.setHeader('X-Robots-Tag', 'noindex'),
    }),
  );

  // If the local copy is unavailable (cloud-only storage), proxy the object from R2.
  app.use('/media', async (req, res, next) => {
    if (req.method !== 'GET') {
      next();
      return;
    }
    const key = decodeURIComponent(req.path.replace(/^\/+/, ''));
    if (!key || key.includes('..')) {
      next();
      return;
    }
    try {
      if (await sendRemoteMediaByKey(res, key)) return;
      next();
    } catch {
      next();
    }
  });

  app.use(
    '/assets',
    express.static(path.join(webDistPath, 'assets'), {
      maxAge: '365d',
      immutable: true,
      fallthrough: true,
    }),
  );
  app.use(express.static(webDistPath, { index: false, maxAge: '5m', fallthrough: true }));

  app.use(async (req, res, next) => {
    if (req.method !== 'GET' || !isSpaPath(req.path)) {
      next();
      return;
    }
    try {
      await serveSpaIndex(res, req.path);
    } catch (error) {
      next(error);
    }
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const SPA_EXACT = [
  '/gallery',
  '/share',
  '/chrome-extension',
  '/comfyui',
  '/search',
  '/login',
  '/register',
  '/forgot',
  '/reset',
  '/verify',
];
const SPA_PREFIXES = ['/p/', '/i/', '/tags/', '/u/', '/me', config.ADMIN_PATH];

function isSpaPath(pathname: string): boolean {
  if (pathname === '/' || pathname === '/en' || pathname === '/en/') return true;
  if (SPA_EXACT.includes(pathname)) return true;
  if (pathname === '/en' || pathname.startsWith('/en/')) {
    const stripped = pathname.replace(/^\/en/, '') || '/';
    if (SPA_EXACT.includes(stripped)) return true;
    return SPA_PREFIXES.some((prefix) => stripped.startsWith(prefix));
  }
  return SPA_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

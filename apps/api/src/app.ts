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
    if (!config.isProd && origin.startsWith('chrome-extension://')) {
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
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cors(corsOptions));
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  app.use('/healthz', healthRouter);
  app.use('/api/v1', authenticate, apiRouter);

  // Media files are immutable once written; public URLs are long-cacheable.
  app.use(
    '/media',
    express.static(config.uploadDir, {
      maxAge: '365d',
      immutable: true,
      fallthrough: true,
    }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

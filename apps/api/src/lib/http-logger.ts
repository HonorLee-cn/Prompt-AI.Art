import { pinoHttp } from 'pino-http';
import { logger } from './logger';

export const httpLogger = pinoHttp({
  logger,
  genReqId: (_req, res) => {
    const id = res.getHeader('x-request-id');
    return typeof id === 'string' ? id : 'unknown';
  },
  customLogLevel: (_req, res, error) => {
    if (error || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
  serializers: {
    req: (req) => ({ method: req.method, url: req.url, id: req.id }),
    res: (res) => ({ statusCode: res.statusCode }),
  },
});

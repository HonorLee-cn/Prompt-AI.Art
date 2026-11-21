import type { Request, RequestHandler } from 'express';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import { config } from '../config/env';
import { AppError } from '../errors';

function retryAfterSeconds(reason: unknown): number {
  if (reason && typeof reason === 'object' && 'msBeforeNext' in reason) {
    const ms = Number((reason as { msBeforeNext: unknown }).msBeforeNext);
    if (Number.isFinite(ms)) return Math.max(1, Math.ceil(ms / 1000));
  }
  return 60;
}

interface RateLimitOptions {
  points: number;
  duration: number;
  keyPrefix: string;
  key?: (req: Request) => string;
  skip?: (req: Request) => boolean;
}

export function rateLimit(options: RateLimitOptions): RequestHandler {
  const limiter = new RateLimiterMemory({
    points: options.points,
    duration: options.duration,
    keyPrefix: options.keyPrefix,
  });

  return async (req, res, next) => {
    if (!config.rateLimitEnabled || options.skip?.(req)) {
      next();
      return;
    }

    try {
      await limiter.consume(options.key?.(req) ?? req.ip ?? 'unknown');
      next();
    } catch (reason) {
      res.setHeader('Retry-After', String(retryAfterSeconds(reason)));
      next(new AppError('RATE_LIMITED'));
    }
  };
}

const loginIpLimiter = new RateLimiterMemory({ points: 20, duration: 60, keyPrefix: 'login-ip' });
const loginIdLimiter = new RateLimiterMemory({ points: 10, duration: 60, keyPrefix: 'login-id' });

export const loginRateLimit: RequestHandler = async (req, res, next) => {
  if (!config.rateLimitEnabled) {
    next();
    return;
  }

  const identifier =
    typeof req.body?.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
  const ip = req.ip ?? 'unknown';

  try {
    await loginIpLimiter.consume(ip);
    await loginIdLimiter.consume(`${ip}:${identifier}`);
    next();
  } catch (reason) {
    res.setHeader('Retry-After', String(retryAfterSeconds(reason)));
    next(new AppError('RATE_LIMITED'));
  }
};

export async function resetLoginRateLimit(req: Request): Promise<void> {
  const identifier =
    typeof req.body?.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
  await Promise.all([
    loginIpLimiter.delete(req.ip ?? 'unknown'),
    loginIdLimiter.delete(`${req.ip ?? 'unknown'}:${identifier}`),
  ]);
}

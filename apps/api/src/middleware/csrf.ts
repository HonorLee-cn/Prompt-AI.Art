import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { CSRF_COOKIE } from '../auth/cookies';
import { AppError } from '../errors';

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export const requireCsrf: RequestHandler = (req, _res, next) => {
  if (req.auth?.kind !== 'session') {
    next();
    return;
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.header('x-csrf-token');

  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    cookieToken.length < 16 ||
    !safeEqual(cookieToken, headerToken)
  ) {
    next(new AppError('FORBIDDEN', 'Invalid or missing CSRF token.'));
    return;
  }

  next();
};

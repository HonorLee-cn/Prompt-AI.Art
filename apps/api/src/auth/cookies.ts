import type { CookieOptions, Request, Response } from 'express';
import { config } from '../config/env';
import { randomToken } from './tokens';

export const SESSION_COOKIE = 'pa_session';
export const CSRF_COOKIE = 'pa_csrf';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function baseCookieOptions(httpOnly: boolean): CookieOptions {
  return {
    httpOnly,
    sameSite: 'lax',
    secure: config.isProd,
    path: '/',
    maxAge: SESSION_TTL_MS,
  };
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, baseCookieOptions(true));
}

export function setCsrfCookie(res: Response): string {
  const token = randomToken(24);
  res.cookie(CSRF_COOKIE, token, baseCookieOptions(false));
  return token;
}

export function ensureCsrfCookie(req: Request, res: Response): string {
  const existing = req.cookies?.[CSRF_COOKIE];
  if (typeof existing === 'string' && existing.length >= 16) return existing;
  return setCsrfCookie(res);
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.clearCookie(CSRF_COOKIE, { path: '/' });
}

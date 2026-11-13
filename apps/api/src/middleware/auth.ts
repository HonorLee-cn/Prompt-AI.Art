import type { RequestHandler } from 'express';
import { AppError } from '../errors';
import {
  SESSION_COOKIE,
  clearAuthCookies,
  ensureCsrfCookie,
  setSessionCookie,
} from '../auth/cookies';
import {
  apiKeySecretMatches,
  findApiKeyWithUser,
  findSessionWithUser,
  rotateSession,
  touchApiKeyUsage,
} from '../auth/service';
import { hashToken, parseApiKey } from '../auth/tokens';
import type { ApiKeyAuth, SessionAuth } from '../auth/types';

const SESSION_ROTATE_MS = 24 * 60 * 60 * 1000;
const API_KEY_TOUCH_MS = 60 * 1000;

function isActive(user: { status: string }): boolean {
  return user.status === 'active';
}

export const authenticate: RequestHandler = async (req, res, next) => {
  try {
    const authorization = req.header('authorization');

    if (authorization) {
      const [scheme, raw] = authorization.split(' ');
      if (scheme?.toLowerCase() !== 'bearer' || !raw) {
        throw new AppError('AUTH_REQUIRED', 'Authorization header must use Bearer scheme.');
      }

      const parsed = parseApiKey(raw);
      if (!parsed) throw new AppError('API_KEY_INVALID');

      const record = await findApiKeyWithUser(parsed.keyPrefix);
      if (!record) throw new AppError('API_KEY_INVALID');

      const { apiKey, user } = record;
      const expired = apiKey.expiresAt !== null && apiKey.expiresAt.getTime() <= Date.now();
      if (apiKey.revokedAt || expired || !apiKeySecretMatches(apiKey, parsed.secret)) {
        throw new AppError('API_KEY_INVALID');
      }
      if (!isActive(user)) throw new AppError('FORBIDDEN', 'Account is not active.');

      req.auth = {
        kind: 'apiKey',
        user,
        apiKeyId: apiKey.id,
        scopes: apiKey.scopes,
      } satisfies ApiKeyAuth;

      const lastUsed = apiKey.lastUsedAt?.getTime() ?? 0;
      if (Date.now() - lastUsed > API_KEY_TOUCH_MS) {
        await touchApiKeyUsage(apiKey.id, req.ip ?? null);
      }

      next();
      return;
    }

    const sessionToken = req.cookies?.[SESSION_COOKIE];
    if (typeof sessionToken !== 'string' || sessionToken.length === 0) {
      next();
      return;
    }

    const record = await findSessionWithUser(hashToken(sessionToken));
    if (!record) {
      clearAuthCookies(res);
      next();
      return;
    }

    const { session, user } = record;
    const expired = session.expiresAt.getTime() <= Date.now();
    if (session.revokedAt || expired || !isActive(user)) {
      clearAuthCookies(res);
      next();
      return;
    }

    req.auth = { kind: 'session', user, sessionId: session.id } satisfies SessionAuth;
    ensureCsrfCookie(req, res);

    if (Date.now() - session.rotatedAt.getTime() > SESSION_ROTATE_MS) {
      const rotated = await rotateSession(session.id);
      setSessionCookie(res, rotated);
    }

    next();
  } catch (error) {
    next(error);
  }
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    next(new AppError('AUTH_REQUIRED'));
    return;
  }
  next();
};

export const requireSession: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    next(new AppError('AUTH_REQUIRED'));
    return;
  }
  if (req.auth.kind !== 'session') {
    next(new AppError('FORBIDDEN', 'This endpoint requires a browser session.'));
    return;
  }
  next();
};

export const requireAdminSession: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    next(new AppError('AUTH_REQUIRED'));
    return;
  }
  if (req.auth.kind !== 'session') {
    next(new AppError('FORBIDDEN', 'Admin endpoints do not accept API keys.'));
    return;
  }
  if (req.auth.user.role !== 'admin') {
    next(new AppError('FORBIDDEN'));
    return;
  }
  next();
};

export function hasScope(req: Parameters<RequestHandler>[0], scope: string): boolean {
  return req.auth?.kind === 'session' || Boolean(req.auth?.scopes.includes(scope));
}

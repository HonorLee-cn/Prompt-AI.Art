import { Router, type RequestHandler } from 'express';
import { and, eq } from 'drizzle-orm';
import { config } from '../config/env';
import { getSiteSettings } from '../admin/settings';
import { db } from '../db/client';
import { media } from '../db/schema';
import { AppError } from '../errors';
import { logger } from '../lib/logger';
import { sendMail } from '../lib/mailer';
import { resetPasswordMail, verifyEmailMail } from '../lib/email-templates';
import { requireUuidParam } from '../lib/params';
import { validate } from '../lib/validate';
import { requireAuth, requireSession } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import { verifyCaptcha } from '../middleware/captcha';
import { loginRateLimit, rateLimit, resetLoginRateLimit } from '../middleware/rate-limit';
import { clearAuthCookies, setCsrfCookie, setSessionCookie } from './cookies';
import { hashPassword, verifyPassword } from './passwords';
import {
  changePasswordSchema,
  createApiKeySchema,
  emailVerifySchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateMeSchema,
  type LoginInput,
  type RegisterInput,
  type UpdateMeInput,
} from './schemas';
import { publicApiKey, publicUser } from './serializers';
import {
  consumeEmailToken,
  createEmailToken,
  createSession,
  createUser,
  findUserByEmail,
  findUserById,
  findUserByIdentifier,
  issueApiKey,
  listApiKeys,
  markEmailVerified,
  normalizeUsername,
  revokeAllApiKeys,
  revokeAllSessions,
  revokeApiKey,
  revokeOtherSessions,
  revokeSession,
  rotateApiKey,
  touchLastLogin,
  updatePasswordHash,
  updateUserProfile,
} from './service';

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'system',
  'root',
  'support',
  'promptai',
  'prompt-ai',
]);

const meHandler: RequestHandler = (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError('AUTH_REQUIRED');

  res.json({
    user: publicUser(auth.user),
    authKind: auth.kind,
    scopes: auth.kind === 'apiKey' ? auth.scopes : [],
    features: { translate: config.translate.enabled },
  });
};

export const authRouter = Router();
export const meRouter = Router();

authRouter.post(
  '/register',
  rateLimit({ points: 3, duration: 60 * 60, keyPrefix: 'register' }),
  verifyCaptcha,
  validate(registerSchema),
  async (req, res) => {
    const { username, email, password, nickname, locale } = req.body as RegisterInput;
    const settings = await getSiteSettings();
    if (!settings.registrationEnabled) {
      throw new AppError('REGISTRATION_CLOSED');
    }

    if (RESERVED_USERNAMES.has(normalizeUsername(username))) {
      throw new AppError('VALIDATION_FAILED', 'This username is reserved.', { field: 'username' });
    }

    const user = await createUser({
      username,
      email,
      passwordHash: await hashPassword(password),
      nickname: nickname ?? null,
      locale: locale ?? 'zh-CN',
    });

    const session = await createSession({
      userId: user.id,
      userAgent: req.header('user-agent'),
      ip: req.ip,
    });
    setSessionCookie(res, session.token);
    setCsrfCookie(res);

    res.status(201).json({
      user: publicUser(user),
      authKind: 'session',
      features: { translate: config.translate.enabled },
    });
  },
);

authRouter.post('/login', validate(loginSchema), loginRateLimit, async (req, res) => {
  const { identifier, password } = req.body as LoginInput;
  const user = await findUserByIdentifier(identifier);

  if (!user || !(await verifyPassword(user.passwordHash, password))) {
    throw new AppError('INVALID_CREDENTIALS');
  }
  if (user.status !== 'active') {
    throw new AppError('FORBIDDEN', 'Account is not active.');
  }

  await resetLoginRateLimit(req);
  await touchLastLogin(user.id);

  const session = await createSession({
    userId: user.id,
    userAgent: req.header('user-agent'),
    ip: req.ip,
  });
  setSessionCookie(res, session.token);
  setCsrfCookie(res);

  res.json({
    user: publicUser(user),
    authKind: 'session',
    features: { translate: config.translate.enabled },
  });
});

authRouter.post('/logout', requireAuth, requireSession, requireCsrf, async (req, res) => {
  if (req.auth?.kind !== 'session') throw new AppError('FORBIDDEN');
  await revokeSession(req.auth.sessionId);
  clearAuthCookies(res);
  res.status(204).end();
});

authRouter.get('/me', requireAuth, meHandler);
meRouter.get('/', requireAuth, meHandler);

meRouter.patch('/', requireSession, requireCsrf, validate(updateMeSchema), async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError('AUTH_REQUIRED');

  const input = req.body as UpdateMeInput;

  if (input.avatarMediaId) {
    const [avatar] = await db
      .select({ id: media.id })
      .from(media)
      .where(
        and(
          eq(media.id, input.avatarMediaId),
          eq(media.ownerId, auth.user.id),
          eq(media.kind, 'image'),
        ),
      )
      .limit(1);

    if (!avatar || avatar.id === undefined) {
      throw new AppError('MEDIA_INVALID', 'Avatar must be an uploaded image.');
    }

    await db
      .update(media)
      .set({ status: 'active', expiresAt: null })
      .where(eq(media.id, input.avatarMediaId));
  }

  const user = await updateUserProfile(auth.user.id, {
    nickname: input.nickname,
    website: input.website === '' ? null : input.website,
    bio: input.bio,
    locale: input.locale,
    nsfwPref: input.nsfwPref,
    avatarMediaId: input.avatarMediaId,
  });

  res.json({ user: publicUser(user) });
});

meRouter.post(
  '/password',
  requireAuth,
  requireSession,
  requireCsrf,
  validate(changePasswordSchema),
  async (req, res) => {
    if (req.auth?.kind !== 'session') throw new AppError('FORBIDDEN');
    const { currentPassword, newPassword } = req.body as {
      currentPassword: string;
      newPassword: string;
    };

    const valid = await verifyPassword(req.auth.user.passwordHash, currentPassword);
    if (!valid) {
      throw new AppError('VALIDATION_FAILED', 'Current password is incorrect.', {
        field: 'currentPassword',
      });
    }

    await updatePasswordHash(req.auth.user.id, await hashPassword(newPassword));
    await revokeOtherSessions(req.auth.user.id, req.auth.sessionId);
    await revokeAllApiKeys(req.auth.user.id);

    res.status(204).end();
  },
);

authRouter.post(
  '/password/forgot',
  rateLimit({ points: 5, duration: 60 * 60, keyPrefix: 'forgot-password' }),
  verifyCaptcha,
  validate(forgotPasswordSchema),
  async (req, res) => {
    const { email } = req.body as { email: string };
    const user = await findUserByEmail(email);

    if (user) {
      const token = await createEmailToken(user.id, 'reset_password', 60 * 60 * 1000);
      const url = `${config.APP_URL}/reset?token=${encodeURIComponent(token)}`;
      const mail = resetPasswordMail(user.locale, url);

      try {
        await sendMail({ to: user.email, ...mail });
      } catch (error) {
        logger.error({ err: error, userId: user.id }, 'failed to send reset email');
      }
    }

    res.status(202).json({ ok: true });
  },
);

authRouter.post('/password/reset', validate(resetPasswordSchema), async (req, res) => {
  const { token, password } = req.body as { token: string; password: string };
  const tokenRow = await consumeEmailToken(token, 'reset_password');
  if (!tokenRow) throw new AppError('VALIDATION_FAILED', 'Invalid or expired token.');

  const user = await findUserById(tokenRow.userId);
  if (!user) throw new AppError('VALIDATION_FAILED', 'Invalid or expired token.');

  await updatePasswordHash(user.id, await hashPassword(password));
  await revokeAllSessions(user.id);
  await revokeAllApiKeys(user.id);

  res.status(204).end();
});

authRouter.post(
  '/email/verify/request',
  requireSession,
  requireCsrf,
  rateLimit({
    points: 5,
    duration: 60 * 60,
    keyPrefix: 'verify-email',
    key: (req) => req.auth?.user.id ?? req.ip ?? 'unknown',
  }),
  async (req, res) => {
    const auth = req.auth;
    if (!auth) throw new AppError('AUTH_REQUIRED');

    if (auth.user.emailVerifiedAt) {
      res.json({ verified: true });
      return;
    }

    const token = await createEmailToken(auth.user.id, 'verify_email', 24 * 60 * 60 * 1000);
    const url = `${config.APP_URL}/verify?token=${encodeURIComponent(token)}`;
    const mail = verifyEmailMail(auth.user.locale, url);

    try {
      await sendMail({ to: auth.user.email, ...mail });
    } catch (error) {
      logger.error({ err: error, userId: auth.user.id }, 'failed to send verification email');
      throw new AppError('INTERNAL_ERROR', 'Unable to send verification email.');
    }

    res.status(202).json({ ok: true });
  },
);

authRouter.post('/email/verify', validate(emailVerifySchema), async (req, res) => {
  const { token } = req.body as { token: string };
  const tokenRow = await consumeEmailToken(token, 'verify_email');
  if (!tokenRow) throw new AppError('VALIDATION_FAILED', 'Invalid or expired token.');

  const user = await findUserById(tokenRow.userId);
  if (!user) throw new AppError('VALIDATION_FAILED', 'Invalid or expired token.');

  await markEmailVerified(user.id);
  res.json({ verified: true });
});

meRouter.get('/api-keys', requireSession, async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError('AUTH_REQUIRED');

  const keys = await listApiKeys(auth.user.id);
  res.json({ data: keys.map(publicApiKey) });
});

meRouter.post(
  '/api-keys',
  requireSession,
  requireCsrf,
  validate(createApiKeySchema),
  async (req, res) => {
    const auth = req.auth;
    if (!auth) throw new AppError('AUTH_REQUIRED');

    const { name, expiresInDays } = req.body as {
      name: string;
      expiresInDays?: number | null;
    };

    const result = await issueApiKey({
      userId: auth.user.id,
      name,
      expiresInDays: expiresInDays ?? null,
    });

    res.status(201).json({
      key: result.key,
      apiKey: publicApiKey(result.apiKey),
    });
  },
);

meRouter.post('/api-keys/:id/rotate', requireSession, requireCsrf, async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError('AUTH_REQUIRED');

  const id = requireUuidParam(req.params.id);
  const result = await rotateApiKey(auth.user.id, id);

  res.json({ key: result.key, apiKey: publicApiKey(result.apiKey) });
});

meRouter.delete('/api-keys/:id', requireSession, requireCsrf, async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new AppError('AUTH_REQUIRED');

  const id = requireUuidParam(req.params.id);
  await revokeApiKey(auth.user.id, id);

  res.status(204).end();
});

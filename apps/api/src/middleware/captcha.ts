import type { RequestHandler } from 'express';
import { config } from '../config/env';
import { AppError } from '../errors';

interface TurnstileResponse {
  success: boolean;
  'error-codes'?: string[];
}

export const verifyCaptcha: RequestHandler = async (req, _res, next) => {
  if (!config.captchaEnabled) {
    next();
    return;
  }

  const token =
    (typeof req.body?.turnstileToken === 'string' && req.body.turnstileToken) ||
    req.header('x-captcha-token');

  if (!token) {
    next(new AppError('VALIDATION_FAILED', 'Captcha token is required.'));
    return;
  }

  if (!config.turnstileSecret) {
    next(new AppError('INTERNAL_ERROR', 'Captcha is enabled but not configured.'));
    return;
  }

  try {
    const body = new URLSearchParams({
      secret: config.turnstileSecret,
      response: token,
      remoteip: req.ip ?? '',
    });
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(5_000),
    });
    const result = (await response.json()) as TurnstileResponse;

    if (!result.success) {
      next(new AppError('VALIDATION_FAILED', 'Captcha verification failed.'));
      return;
    }

    next();
  } catch {
    next(new AppError('VALIDATION_FAILED', 'Captcha verification failed.'));
  }
};

export const SITE = {
  name: 'Prompt-AI.ART',
  domain: 'prompt-ai.art',
  defaultLocale: 'zh-CN',
  locales: ['zh-CN', 'en'] as const,
} as const;

export const API_PREFIX = '/api/v1';

export const PAGINATION = {
  defaultLimit: 24,
  maxLimit: 60,
} as const;

export const UPLOAD_LIMITS = {
  imageMaxBytes: 20 * 1024 * 1024,
  imageMaxPixels: 40 * 1000 * 1000,
  mediaPerPrompt: 9,
  userQuotaBytes: 500 * 1024 * 1024,
} as const;

export const ERROR_CODES = {
  AUTH_REQUIRED: { status: 401, message: 'Authentication required.' },
  INVALID_CREDENTIALS: { status: 401, message: 'Invalid credentials.' },
  API_KEY_INVALID: { status: 401, message: 'API key is invalid, revoked or expired.' },
  FORBIDDEN: { status: 403, message: 'You do not have permission to do that.' },
  REGISTRATION_CLOSED: { status: 403, message: 'Registration is currently closed.' },
  API_KEY_SCOPE_DENIED: { status: 403, message: 'API key lacks the required scope.' },
  QUOTA_EXCEEDED: { status: 403, message: 'Quota exceeded.' },
  NOT_FOUND: { status: 404, message: 'Resource not found.' },
  METHOD_NOT_ALLOWED: { status: 405, message: 'Method not allowed.' },
  DUPLICATE_CONTENT: { status: 409, message: 'This content already exists.' },
  VALIDATION_FAILED: { status: 422, message: 'Request validation failed.' },
  MEDIA_INVALID: { status: 422, message: 'Media file is invalid.' },
  REMOTE_FETCH_BLOCKED: { status: 422, message: 'Remote URL is not allowed.' },
  RATE_LIMITED: { status: 429, message: 'Too many requests.' },
  INTERNAL_ERROR: { status: 500, message: 'Something went wrong.' },
  TRANSLATION_UNAVAILABLE: { status: 503, message: 'Translation is not configured.' },
  TRANSLATION_FAILED: { status: 502, message: 'Translation failed.' },
  AI_NOT_CONFIGURED: { status: 503, message: 'AI provider is not configured.' },
  AI_QUOTA_EXCEEDED: { status: 429, message: 'Daily AI quota exceeded.' },
  AI_PROVIDER_ERROR: { status: 502, message: 'AI provider request failed.' },
  AI_TIMEOUT: { status: 504, message: 'AI provider timed out.' },
  AI_INVALID_RESPONSE: { status: 502, message: 'AI returned an invalid response.' },
  STORAGE_NOT_CONFIGURED: { status: 503, message: 'Cloud storage is not configured.' },
  STORAGE_UPLOAD_FAILED: { status: 502, message: 'Cloud storage operation failed.' },
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export function isErrorCode(value: string): value is ErrorCode {
  return Object.hasOwn(ERROR_CODES, value);
}

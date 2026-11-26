import path from 'node:path';
import { z } from 'zod';
import { loadEnv } from './load-env';

const workspaceRoot = loadEnv();

const boolFromEnv = z.enum(['true', 'false']).transform((value) => value === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().positive().max(65535).default(3000),
    APP_URL: z.string().url().default('https://prompt-ai.art'),
    API_URL: z.string().url().default('https://prompt-ai.art'),
    ADMIN_PATH: z
      .string()
      .regex(/^\/[A-Za-z0-9][A-Za-z0-9/_-]*$/, 'ADMIN_PATH must be a URL path such as /admin')
      .default('/admin')
      .transform((value) => value.replace(/\/+$/, '') || '/admin'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    SESSION_SECRET: z.string().min(16).default('dev-only-change-me-please-32-chars'),
    MEDIA_SECRET: z.string().min(16).optional(),
    CORS_ORIGINS: z.string().default('https://prompt-ai.art'),
    UPLOAD_DIR: z.string().default('upload'),
    MAIL_TRANSPORT: z.enum(['file', 'smtp']).default('file'),
    MAIL_FROM: z.string().default('Prompt-AI.ART <no-reply@prompt-ai.art>'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    RATE_LIMIT_ENABLED: boolFromEnv.default('true'),
    CAPTCHA_ENABLED: boolFromEnv.default('false'),
    TURNSTILE_SECRET: z.string().min(1).optional(),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().positive().max(65535).default(587),
    SMTP_SECURE: boolFromEnv.default('false'),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(1000).default(20),
    AI_TIMEOUT_MS: z.coerce.number().int().min(5000).max(180000).default(60000),
    AI_PROMPT_VERSION: z.string().default('v2'),
    TRANSLATE_BASE_URL: z.string().url().optional(),
    TRANSLATE_API_KEY: z.string().min(1).optional(),
    TRANSLATE_MODEL: z.string().default('gpt-4o-mini'),
    SEED_ADMIN_EMAIL: z.string().email().optional(),
    SEED_ADMIN_PASSWORD: z.string().min(8).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production' && value.SESSION_SECRET.includes('dev-only')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SESSION_SECRET'],
        message: 'SESSION_SECRET must be replaced in production',
      });
    }
    if (value.CAPTCHA_ENABLED && !value.TURNSTILE_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['TURNSTILE_SECRET'],
        message: 'TURNSTILE_SECRET is required when CAPTCHA_ENABLED=true',
      });
    }
    if (value.MAIL_TRANSPORT === 'smtp' && !value.SMTP_HOST) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_HOST'],
        message: 'SMTP_HOST is required when MAIL_TRANSPORT=smtp',
      });
    }
    if (Boolean(value.SEED_ADMIN_EMAIL) !== Boolean(value.SEED_ADMIN_PASSWORD)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SEED_ADMIN_EMAIL'],
        message: 'SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be provided together',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid environment configuration:\n${issues}`);
}

const raw = parsed.data;

function resolveFromRoot(value: string): string {
  return path.isAbsolute(value) ? value : path.resolve(workspaceRoot, value);
}

export const config = {
  ...raw,
  isProd: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  workspaceRoot,
  uploadDir: resolveFromRoot(raw.UPLOAD_DIR),
  mailDir: path.resolve(workspaceRoot, 'var/mail'),
  corsOrigins: raw.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  mediaSecret: raw.MEDIA_SECRET ?? raw.SESSION_SECRET,
  rateLimitEnabled: raw.RATE_LIMIT_ENABLED,
  captchaEnabled: raw.CAPTCHA_ENABLED,
  turnstileSecret: raw.TURNSTILE_SECRET,
  smtp: {
    host: raw.SMTP_HOST,
    port: raw.SMTP_PORT,
    secure: raw.SMTP_SECURE,
    user: raw.SMTP_USER,
    pass: raw.SMTP_PASS,
  },
  seedAdmin: {
    email: raw.SEED_ADMIN_EMAIL,
    password: raw.SEED_ADMIN_PASSWORD,
  },
  ai: {
    dailyLimit: raw.AI_DAILY_LIMIT,
    timeoutMs: raw.AI_TIMEOUT_MS,
    promptVersion: raw.AI_PROMPT_VERSION,
  },
  translate: {
    enabled: Boolean(raw.TRANSLATE_BASE_URL),
    baseUrl: raw.TRANSLATE_BASE_URL?.replace(/\/$/, '') ?? null,
    apiKey: raw.TRANSLATE_API_KEY ?? null,
    model: raw.TRANSLATE_MODEL,
  },
  version: process.env['npm_package_version'] ?? '0.0.0',
};

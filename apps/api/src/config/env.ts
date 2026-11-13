import path from 'node:path';
import { z } from 'zod';
import { loadEnv } from './load-env';

const workspaceRoot = loadEnv();

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().max(65535).default(3000),
    APP_URL: z.string().url().default('http://localhost:5173'),
    API_URL: z.string().url().default('http://localhost:3000'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    SESSION_SECRET: z.string().min(16).default('dev-only-change-me-please-32-chars'),
    CORS_ORIGINS: z.string().default('http://localhost:5173'),
    UPLOAD_DIR: z.string().default('upload'),
    MAIL_TRANSPORT: z.enum(['file', 'smtp']).default('file'),
    MAIL_FROM: z.string().default('Prompt-AI.ART <no-reply@prompt-ai.art>'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production' && value.SESSION_SECRET.includes('dev-only')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SESSION_SECRET'],
        message: 'SESSION_SECRET must be replaced in production',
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
  version: process.env['npm_package_version'] ?? '0.0.0',
};

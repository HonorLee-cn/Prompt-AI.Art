import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../errors';
import { requireUuidParam } from '../lib/params';
import { validate } from '../lib/validate';
import { requireAdminSession } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';
import { previewLlmTranslation, type TranslateInput } from '../me/translate';
import {
  addTranslationApi,
  deleteTranslationApi,
  getTranslationAdminConfig,
  reorderTranslationApis,
  updateTranslationApi,
  updateTranslationConfig,
} from '../translation/config';

const modeSchema = z
  .object({
    mode: z.enum(['api', 'api_llm', 'llm']).optional(),
    preview: z.boolean().optional(),
  })
  .refine((value) => value.mode !== undefined || value.preview !== undefined, {
    message: 'At least one setting is required.',
  });

const createApiSchema = z
  .object({
    provider: z.enum(['google', 'microsoft', 'volcengine']),
    label: z.string().trim().max(50).optional(),
    apiKey: z.string().trim().min(1).max(500),
    secretKey: z.string().trim().min(1).max(500).optional(),
    region: z.string().trim().min(1).max(50).optional(),
    enabled: z.boolean().optional(),
    maxChars: z.coerce.number().int().min(1).max(100000).optional(),
    scopes: z.array(z.enum(['title', 'prompt'])).min(1).max(2).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.provider === 'microsoft' && !value.region) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['region'],
        message: 'Microsoft Translator 需要填写 Region。',
      });
    }
    if (value.provider === 'volcengine' && !value.secretKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['secretKey'],
        message: '火山引擎文本翻译需要填写 Secret Access Key。',
      });
    }
  });

const updateApiSchema = z
  .object({
    label: z.string().trim().max(50).optional(),
    apiKey: z.string().trim().min(1).max(500).optional(),
    secretKey: z.string().trim().min(1).max(500).optional(),
    region: z.string().trim().min(1).max(50).optional(),
    enabled: z.boolean().optional(),
    maxChars: z.coerce.number().int().min(1).max(100000).optional(),
    scopes: z.array(z.enum(['title', 'prompt'])).min(1).max(2).optional(),
    clearApiKey: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field is required.',
  });

const reorderSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(50),
});

const previewSchema = z.object({
  text: z.string().trim().min(1).max(5000),
  from: z.enum(['zh', 'en', 'auto']),
  to: z.enum(['zh', 'en']),
  kind: z.enum(['title', 'prompt']).optional(),
});

export const adminTranslationRouter = Router();

adminTranslationRouter.get('/', requireAdminSession, async (_req, res) => {
  res.json({ config: await getTranslationAdminConfig() });
});

adminTranslationRouter.post(
  '/preview',
  requireAdminSession,
  requireCsrf,
  validate(previewSchema),
  async (req, res) => {
    const input = req.body as TranslateInput;
    res.json({ preview: await previewLlmTranslation(input) });
  },
);

adminTranslationRouter.patch(
  '/',
  requireAdminSession,
  requireCsrf,
  validate(modeSchema),
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');
    const input = req.body as { mode?: 'api' | 'api_llm' | 'llm'; preview?: boolean };
    res.json({ config: await updateTranslationConfig(actor.user.id, input) });
  },
);

adminTranslationRouter.post(
  '/apis',
  requireAdminSession,
  requireCsrf,
  validate(createApiSchema),
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');
    const input = req.body as {
      provider: 'google' | 'microsoft' | 'volcengine';
      label?: string;
      apiKey: string;
      secretKey?: string;
      region?: string;
      enabled?: boolean;
      maxChars?: number;
      scopes?: Array<'title' | 'prompt'>;
    };
    res.status(201).json({ config: await addTranslationApi(actor.user.id, input) });
  },
);

adminTranslationRouter.patch(
  '/apis/:id',
  requireAdminSession,
  requireCsrf,
  validate(updateApiSchema),
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');
    const id = requireUuidParam(req.params.id);
    const input = req.body as {
      label?: string;
      apiKey?: string;
      secretKey?: string;
      region?: string;
      enabled?: boolean;
      maxChars?: number;
      scopes?: Array<'title' | 'prompt'>;
      clearApiKey?: boolean;
    };
    res.json({ config: await updateTranslationApi(actor.user.id, id, input) });
  },
);

adminTranslationRouter.delete(
  '/apis/:id',
  requireAdminSession,
  requireCsrf,
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');
    const id = requireUuidParam(req.params.id);
    res.json({ config: await deleteTranslationApi(actor.user.id, id) });
  },
);

adminTranslationRouter.post(
  '/apis/reorder',
  requireAdminSession,
  requireCsrf,
  validate(reorderSchema),
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');
    const input = req.body as { ids: string[] };
    res.json({ config: await reorderTranslationApis(actor.user.id, input.ids) });
  },
);

import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../errors';
import { testAiConnection } from '../ai/provider';
import { listAiModels, listReasoningEfforts } from '../ai/models';
import {
  addLlmConfig,
  deleteLlmConfig,
  getLlmAdminConfig,
  reorderLlmConfigs,
  updateLlmConfig,
} from '../ai/configs';
import { validate } from '../lib/validate';
import { requireAdminSession } from '../middleware/auth';
import { requireCsrf } from '../middleware/csrf';

const llmConfigSchema = z.object({
  label: z.string().trim().max(50).optional(),
  baseUrl: z.string().trim().url('Base URL 必须是有效的 URL。').max(500),
  model: z.string().trim().min(1, '请填写模型 ID。').max(100),
  apiKey: z.string().trim().min(1).max(500).optional(),
  enabled: z.boolean().optional(),
  reverse: z.boolean().optional(),
  translate: z.boolean().optional(),
  reasoningEffort: z
    .union([z.string().trim().max(30), z.null()])
    .optional(),
  maxTokens: z.coerce.number().int().min(1).max(32768).optional(),
  temperature: z.coerce.number().min(0).max(2).optional(),
});

const createLlmConfigSchema = llmConfigSchema.superRefine((value, ctx) => {
  if (!value.apiKey) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['apiKey'], message: '请填写 API Key。' });
  }
  if (value.reverse === false && value.translate === false) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['reverse'],
      message: '请至少选择一种用途：图片反推或翻译。',
    });
  }
});

const updateLlmConfigSchema = llmConfigSchema
  .partial()
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field is required.',
  });

const modelsSchema = z.object({
  configId: z.string().trim().min(1).optional(),
  baseUrl: z.string().trim().url('Invalid URL.').or(z.literal('')).optional(),
  apiKey: z.string().trim().min(1).max(500).optional(),
});

const reasoningEffortsSchema = z.object({
  configId: z.string().trim().min(1).optional(),
  baseUrl: z.string().trim().url('Invalid URL.').or(z.literal('')).optional(),
  apiKey: z.string().trim().min(1).max(500).optional(),
  model: z.string().trim().min(1, '请填写模型 ID。').max(100),
});

const reorderSchema = z.object({
  ids: z.array(z.string().trim().min(1)).min(1).max(20),
});

function configId(value: string | string[] | undefined): string {
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) throw new AppError('VALIDATION_FAILED', '缺少 LLM 配置 ID。');
  return id;
}

export const adminAiRouter = Router();

adminAiRouter.get('/', requireAdminSession, async (_req, res) => {
  res.json(await getLlmAdminConfig());
});

adminAiRouter.post('/models', requireAdminSession, requireCsrf, validate(modelsSchema), async (req, res) => {
  res.json(await listAiModels(req.body));
});

adminAiRouter.post(
  '/reasoning-efforts',
  requireAdminSession,
  requireCsrf,
  validate(reasoningEffortsSchema),
  async (req, res) => {
    res.json(await listReasoningEfforts(req.body));
  },
);

adminAiRouter.post(
  '/configs',
  requireAdminSession,
  requireCsrf,
  validate(createLlmConfigSchema),
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');
    const result = await addLlmConfig(actor.user.id, req.body);
    res.status(201).json(result);
  },
);

adminAiRouter.post(
  '/configs/reorder',
  requireAdminSession,
  requireCsrf,
  validate(reorderSchema),
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');
    res.json(await reorderLlmConfigs(actor.user.id, req.body.ids as string[]));
  },
);

adminAiRouter.post(
  '/configs/:id/test',
  requireAdminSession,
  requireCsrf,
  async (req, res) => {
    const result = await testAiConnection(configId(req.params.id));
    res.json({ ok: true, ...result });
  },
);

adminAiRouter.patch(
  '/configs/:id',
  requireAdminSession,
  requireCsrf,
  validate(updateLlmConfigSchema),
  async (req, res) => {
    const actor = req.auth;
    if (!actor) throw new AppError('AUTH_REQUIRED');
    res.json(await updateLlmConfig(actor.user.id, configId(req.params.id), req.body));
  },
);

adminAiRouter.delete('/configs/:id', requireAdminSession, requireCsrf, async (req, res) => {
  const actor = req.auth;
  if (!actor) throw new AppError('AUTH_REQUIRED');
  res.json(await deleteLlmConfig(actor.user.id, configId(req.params.id)));
});

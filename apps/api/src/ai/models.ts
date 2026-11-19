import { getSiteSettings } from '../admin/settings';
import { config } from '../config/env';
import { AppError } from '../errors';
import { decryptSecret } from '../lib/crypto';

export interface AiModelList {
  models: string[];
  count: number;
  source: 'openai-compatible';
}

interface ModelListInput {
  configId?: string;
  baseUrl?: string;
  apiKey?: string;
}

function modelsEndpoint(value: string): string {
  let base = value.trim().replace(/\/+$/, '');
  if (base.endsWith('/models')) return base;
  base = base.replace(/\/chat\/completions$/, '');
  return `${base}/models`;
}

function addModel(target: Set<string>, value: unknown): void {
  if (typeof value !== 'string') return;
  const model = value.trim().replace(/^models\//, '');
  if (model) target.add(model);
}

function extractModels(payload: unknown): string[] {
  const models = new Set<string>();
  const visit = (value: unknown): void => {
    if (typeof value === 'string') {
      addModel(models, value);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!value || typeof value !== 'object') return;

    const record = value as Record<string, unknown>;
    addModel(models, record['id']);
    addModel(models, record['name']);
    addModel(models, record['model']);
  };

  if (Array.isArray(payload)) visit(payload);

  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record['data'])) visit(record['data']);
    if (Array.isArray(record['models'])) visit(record['models']);
  }

  return [...models].sort((a, b) => a.localeCompare(b)).slice(0, 500);
}

export async function listAiModels(input: ModelListInput = {}): Promise<AiModelList> {
  const settings = await getSiteSettings();
  const saved = input.configId
    ? settings.llmConfigs.find((item) => item.id === input.configId)
    : undefined;
  if (input.configId && !saved) throw new AppError('AI_NOT_CONFIGURED', 'LLM 配置不存在。');
  const fallback = settings.llmConfigs[0];
  const baseUrl =
    input.baseUrl?.trim().replace(/\/+$/, '') ||
    saved?.baseUrl.replace(/\/+$/, '') ||
    fallback?.baseUrl.replace(/\/+$/, '') ||
    null;
  const apiKey =
    input.apiKey?.trim() ||
    (saved?.apiKeyEnc
      ? decryptSecret(saved.apiKeyEnc)
      : input.configId
        ? null
        : fallback?.apiKeyEnc
          ? decryptSecret(fallback.apiKeyEnc)
          : null);

  if (!baseUrl) throw new AppError('AI_NOT_CONFIGURED');

  const headers: Record<string, string> = { accept: 'application/json' };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;

  let response: Response;
  try {
    response = await fetch(modelsEndpoint(baseUrl), {
      headers,
      signal: AbortSignal.timeout(Math.min(config.ai.timeoutMs, 15_000)),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new AppError('AI_TIMEOUT');
    }
    throw new AppError('AI_PROVIDER_ERROR', '无法连接模型列表接口。');
  }

  if (!response.ok) {
    throw new AppError('AI_PROVIDER_ERROR', `模型列表接口返回 ${response.status}。`);
  }

  const body = await response.text();
  if (body.length > 2 * 1024 * 1024) {
    throw new AppError('AI_INVALID_RESPONSE', '模型列表响应过大。');
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new AppError('AI_INVALID_RESPONSE', '模型列表响应不是有效 JSON。');
  }

  const models = extractModels(payload);
  if (models.length === 0) {
    throw new AppError('AI_INVALID_RESPONSE', '模型列表为空或格式不受支持。');
  }

  return { models, count: models.length, source: 'openai-compatible' };
}

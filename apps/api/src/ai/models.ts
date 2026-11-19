import { getSiteSettings } from '../admin/settings';
import { config } from '../config/env';
import { AppError } from '../errors';
import { decryptSecret } from '../lib/crypto';

export interface AiModelList {
  models: string[];
  count: number;
  source: 'openai-compatible';
}

export interface ReasoningEffortList {
  model: string;
  efforts: string[];
  source: 'remote' | 'fallback';
}

export interface ModelListInput {
  configId?: string;
  baseUrl?: string;
  apiKey?: string;
}

export const COMMON_REASONING_EFFORTS = ['minimal', 'low', 'medium', 'high'] as const;

interface ModelAccess {
  baseUrl: string;
  apiKey: string | null;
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

async function resolveModelAccess(input: ModelListInput): Promise<ModelAccess> {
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
  return { baseUrl, apiKey };
}

async function fetchModelsPayload(access: ModelAccess): Promise<unknown> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (access.apiKey) headers.authorization = `Bearer ${access.apiKey}`;

  let response: Response;
  try {
    response = await fetch(modelsEndpoint(access.baseUrl), {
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

  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new AppError('AI_INVALID_RESPONSE', '模型列表响应不是有效 JSON。');
  }
}

export async function listAiModels(input: ModelListInput = {}): Promise<AiModelList> {
  const payload = await fetchModelsPayload(await resolveModelAccess(input));
  const models = extractModels(payload);
  if (models.length === 0) {
    throw new AppError('AI_INVALID_RESPONSE', '模型列表为空或格式不受支持。');
  }

  return { models, count: models.length, source: 'openai-compatible' };
}

function collectModelRecords(value: unknown, records: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    for (const item of value) collectModelRecords(item, records);
    return records;
  }
  if (!value || typeof value !== 'object') return records;
  const record = value as Record<string, unknown>;
  records.push(record);
  for (const item of Object.values(record)) {
    if (Array.isArray(item)) collectModelRecords(item, records);
  }
  return records;
}

function canonicalModelName(value: string): string {
  return value.trim().replace(/^models\//, '').toLowerCase();
}

function readReasoningArray(value: unknown, target: string[]): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string') target.push(item);
      else if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        if (typeof record['value'] === 'string') target.push(record['value']);
        if (typeof record['effort'] === 'string') target.push(record['effort']);
      }
    }
    return;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    readReasoningArray(record['enum'], target);
    readReasoningArray(record['values'], target);
    readReasoningArray(record['options'], target);
    readReasoningArray(record['efforts'], target);
  }
}

function extractReasoningEfforts(record: Record<string, unknown> | null): string[] {
  if (!record) return [];
  const values: string[] = [];
  for (const key of [
    'reasoning_efforts',
    'reasoningEfforts',
    'supported_reasoning_efforts',
    'supportedReasoningEfforts',
    'reasoning_effort',
    'reasoningEffort',
  ]) {
    readReasoningArray(record[key], values);
  }
  for (const key of ['capabilities', 'parameters', 'reasoning']) {
    const nested = record[key];
    if (!nested || typeof nested !== 'object') continue;
    const valuesRecord = nested as Record<string, unknown>;
    readReasoningArray(valuesRecord['reasoning_efforts'], values);
    readReasoningArray(valuesRecord['reasoning_effort'], values);
    readReasoningArray(valuesRecord['efforts'], values);
  }

  const efforts = new Set<string>();
  for (const value of values) {
    const effort = value.trim().toLowerCase().replace(/\s+/g, '_');
    if (effort && effort.length <= 30 && /^[a-z0-9_.-]+$/.test(effort)) efforts.add(effort);
  }
  return [...efforts].slice(0, 12);
}

export async function listReasoningEfforts(
  input: ModelListInput & { model: string },
): Promise<ReasoningEffortList> {
  const model = input.model.trim();
  if (!model) throw new AppError('VALIDATION_FAILED', '请填写模型 ID。');
  const payload = await fetchModelsPayload(await resolveModelAccess(input));
  const records = collectModelRecords(payload);
  const record =
    records.find((item) =>
      ['id', 'name', 'model'].some(
        (key) =>
          typeof item[key] === 'string' &&
          canonicalModelName(item[key] as string) === canonicalModelName(model),
      ),
    ) ?? null;
  const remote = extractReasoningEfforts(record);
  if (remote.length > 0) return { model, efforts: remote, source: 'remote' };
  return { model, efforts: [...COMMON_REASONING_EFFORTS], source: 'fallback' };
}

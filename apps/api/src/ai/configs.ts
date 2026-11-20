import { randomUUID } from 'node:crypto';
import {
  getSiteSettings,
  normalizeLlmMaxTokens,
  normalizeLlmTemperature,
  updateSiteSettings,
  type LlmConfigPublic,
  type LlmConfigSettings,
} from '../admin/settings';
import { decryptSecret, encryptSecret, maskSecret } from '../lib/crypto';
import { AppError } from '../errors';

export interface LlmAdminConfig {
  configs: LlmConfigPublic[];
}

export interface LlmConfigInput {
  label?: string;
  baseUrl: string;
  model: string;
  apiKey?: string;
  enabled?: boolean;
  reverse?: boolean;
  translate?: boolean;
  reasoningEffort?: string | null;
  maxTokens?: number;
  temperature?: number;
}

function cleanUrl(value: string): string {
  const baseUrl = value.trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Invalid protocol');
    }
  } catch {
    throw new AppError('VALIDATION_FAILED', 'Base URL 必须是有效的 http/https 地址。');
  }
  return baseUrl;
}

function cleanModel(value: string): string {
  const model = value.trim().slice(0, 100);
  if (!model) throw new AppError('VALIDATION_FAILED', '请填写模型 ID。');
  return model;
}

function publicConfig(config: LlmConfigSettings): LlmConfigPublic {
  let apiKeyMasked: string | null = null;
  let hasKey = false;
  if (config.apiKeyEnc) {
    const plaintext = decryptSecret(config.apiKeyEnc);
    if (plaintext) {
      apiKeyMasked = maskSecret(plaintext);
      hasKey = true;
    }
  }
  return {
    id: config.id,
    label: config.label,
    baseUrl: config.baseUrl,
    model: config.model,
    enabled: config.enabled,
    reverse: config.reverse,
    translate: config.translate,
    reasoningEffort: config.reasoningEffort,
    maxTokens: config.maxTokens,
    temperature: config.temperature,
    apiKeyMasked,
    hasKey,
  };
}

function cleanReasoningEffort(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const effort = value.trim().toLowerCase().slice(0, 30);
  return effort || null;
}

function assertCapabilities(reverse: boolean, translate: boolean): void {
  if (!reverse && !translate) {
    throw new AppError('VALIDATION_FAILED', '请至少选择一种用途：图片反推或翻译。');
  }
}

export async function getLlmAdminConfig(): Promise<LlmAdminConfig> {
  const settings = await getSiteSettings();
  return { configs: settings.llmConfigs.map(publicConfig) };
}

export async function addLlmConfig(
  actorId: string,
  input: LlmConfigInput,
): Promise<LlmAdminConfig> {
  const settings = await getSiteSettings();
  if (settings.llmConfigs.length >= 20) {
    throw new AppError('VALIDATION_FAILED', '最多添加 20 个 LLM 配置。');
  }
  const apiKey = input.apiKey?.trim();
  if (!apiKey) throw new AppError('VALIDATION_FAILED', '请填写 API Key。');

  const reverse = input.reverse ?? true;
  const translate = input.translate ?? true;
  assertCapabilities(reverse, translate);

  const config: LlmConfigSettings = {
    id: randomUUID(),
    label: input.label?.trim().slice(0, 50) || '未命名模型',
    baseUrl: cleanUrl(input.baseUrl),
    model: cleanModel(input.model),
    apiKeyEnc: encryptSecret(apiKey),
    enabled: input.enabled ?? true,
    reverse,
    translate,
    reasoningEffort: cleanReasoningEffort(input.reasoningEffort),
    maxTokens: normalizeLlmMaxTokens(input.maxTokens),
    temperature: normalizeLlmTemperature(input.temperature),
  };

  await updateSiteSettings(actorId, {
    llmConfigs: [...settings.llmConfigs, config],
  });
  return getLlmAdminConfig();
}

export async function updateLlmConfig(
  actorId: string,
  id: string,
  input: Partial<LlmConfigInput>,
): Promise<LlmAdminConfig> {
  const settings = await getSiteSettings();
  const current = settings.llmConfigs.find((item) => item.id === id);
  if (!current) throw new AppError('NOT_FOUND', 'LLM 配置不存在。');

  const next: LlmConfigSettings = { ...current };
  if (input.label !== undefined) next.label = input.label.trim().slice(0, 50) || '未命名模型';
  if (input.baseUrl !== undefined) next.baseUrl = cleanUrl(input.baseUrl);
  if (input.model !== undefined) next.model = cleanModel(input.model);
  if (input.enabled !== undefined) next.enabled = input.enabled;
  if (input.reverse !== undefined) next.reverse = input.reverse;
  if (input.translate !== undefined) next.translate = input.translate;
  if (input.apiKey?.trim()) next.apiKeyEnc = encryptSecret(input.apiKey.trim());
  if (input.reasoningEffort !== undefined) {
    next.reasoningEffort = cleanReasoningEffort(input.reasoningEffort);
  }
  if (input.maxTokens !== undefined) next.maxTokens = normalizeLlmMaxTokens(input.maxTokens);
  if (input.temperature !== undefined) {
    next.temperature = normalizeLlmTemperature(input.temperature);
  }
  assertCapabilities(next.reverse, next.translate);

  await updateSiteSettings(actorId, {
    llmConfigs: settings.llmConfigs.map((item) => (item.id === id ? next : item)),
  });
  return getLlmAdminConfig();
}

export async function deleteLlmConfig(
  actorId: string,
  id: string,
): Promise<LlmAdminConfig> {
  const settings = await getSiteSettings();
  if (!settings.llmConfigs.some((item) => item.id === id)) {
    throw new AppError('NOT_FOUND', 'LLM 配置不存在。');
  }
  await updateSiteSettings(actorId, {
    llmConfigs: settings.llmConfigs.filter((item) => item.id !== id),
  });
  return getLlmAdminConfig();
}

export async function reorderLlmConfigs(
  actorId: string,
  ids: string[],
): Promise<LlmAdminConfig> {
  const settings = await getSiteSettings();
  const existing = new Set(settings.llmConfigs.map((item) => item.id));
  const unique = new Set(ids);
  if (
    unique.size !== ids.length ||
    ids.length !== existing.size ||
    ids.some((id) => !existing.has(id))
  ) {
    throw new AppError('VALIDATION_FAILED', '排序列表必须包含全部 LLM 配置。');
  }

  const byId = new Map(settings.llmConfigs.map((item) => [item.id, item]));
  const ordered = ids
    .map((id) => byId.get(id))
    .filter((item): item is LlmConfigSettings => Boolean(item));
  await updateSiteSettings(actorId, { llmConfigs: ordered });
  return getLlmAdminConfig();
}

import { randomUUID } from 'node:crypto';
import {
  DEFAULT_TRANSLATION_MAX_CHARS,
  getSiteSettings,
  normalizeTranslationMaxChars,
  normalizeTranslationScopes,
  updateSiteSettings,
  type TranslationApiSettings,
  type TranslationMode,
  type TranslationProvider,
  type TranslationScope,
} from '../admin/settings';
import { decryptSecret, encryptSecret, maskSecret } from '../lib/crypto';
import { AppError } from '../errors';
import { getLlmConfigs } from '../ai/provider';
import { config } from '../config/env';

export interface TranslationApiPublic {
  id: string;
  provider: TranslationProvider;
  label: string;
  enabled: boolean;
  region: string | null;
  maxChars: number;
  scopes: TranslationScope[];
  apiKeyMasked: string | null;
  hasKey: boolean;
  hasSecretKey: boolean;
}

export interface TranslationAdminConfig {
  mode: TranslationMode;
  preview: boolean;
  apis: TranslationApiPublic[];
}

export interface TranslationApiRuntime {
  id: string;
  provider: TranslationProvider;
  label: string;
  region: string | null;
  maxChars: number;
  scopes: TranslationScope[];
  apiKey: string;
  secretKey: string | null;
}

export interface TranslationRuntimeConfig {
  mode: TranslationMode;
  apis: TranslationApiRuntime[];
}

const PROVIDER_LABEL: Record<TranslationProvider, string> = {
  google: 'Google Translate',
  microsoft: 'Microsoft Translator',
  volcengine: '火山引擎文本翻译',
};

function defaultLabel(provider: TranslationProvider): string {
  return PROVIDER_LABEL[provider];
}

function normalizeLabel(provider: TranslationProvider, label: string | undefined): string {
  const value = label?.trim().slice(0, 50);
  return value || defaultLabel(provider);
}

function maskKey(encrypted: string | null): { masked: string | null; hasKey: boolean } {
  if (!encrypted) return { masked: null, hasKey: false };
  const plaintext = decryptSecret(encrypted);
  if (!plaintext) return { masked: null, hasKey: false };
  return { masked: maskSecret(plaintext), hasKey: true };
}

function hasDecryptableSecret(encrypted: string | null): boolean {
  return Boolean(encrypted && decryptSecret(encrypted));
}

function publicApi(api: TranslationApiSettings): TranslationApiPublic {
  const key = maskKey(api.apiKeyEnc);
  return {
    id: api.id,
    provider: api.provider,
    label: api.label || defaultLabel(api.provider),
    enabled: api.enabled,
    region: api.region,
    maxChars: api.maxChars,
    scopes: api.scopes,
    apiKeyMasked: key.masked,
    hasKey: key.hasKey,
    hasSecretKey: hasDecryptableSecret(api.secretKeyEnc),
  };
}

export async function getTranslationAdminConfig(): Promise<TranslationAdminConfig> {
  const settings = await getSiteSettings();
  return {
    mode: settings.translationMode,
    preview: settings.translationPreview,
    apis: settings.translationApis.map(publicApi),
  };
}

export async function getTranslationRuntimeConfig(): Promise<TranslationRuntimeConfig> {
  const settings = await getSiteSettings();
  const apis: TranslationApiRuntime[] = [];

  for (const api of settings.translationApis) {
    if (!api.enabled || !api.apiKeyEnc) continue;
    const apiKey = decryptSecret(api.apiKeyEnc);
    if (!apiKey) continue;
    const secretKey = api.secretKeyEnc ? decryptSecret(api.secretKeyEnc) : null;
    if (api.provider === 'volcengine' && !secretKey) continue;
    apis.push({
      id: api.id,
      provider: api.provider,
      label: api.label || defaultLabel(api.provider),
      region: api.region,
      maxChars: api.maxChars,
      scopes: api.scopes,
      apiKey,
      secretKey,
    });
  }

  return { mode: settings.translationMode, apis };
}

export async function updateTranslationConfig(
  actorId: string,
  input: { mode?: TranslationMode; preview?: boolean },
): Promise<TranslationAdminConfig> {
  await updateSiteSettings(actorId, {
    ...(input.mode !== undefined ? { translationMode: input.mode } : {}),
    ...(input.preview !== undefined ? { translationPreview: input.preview } : {}),
  });
  return getTranslationAdminConfig();
}

export async function addTranslationApi(
  actorId: string,
  input: {
    provider: TranslationProvider;
    label?: string;
    apiKey: string;
    secretKey?: string;
    region?: string | null;
    enabled?: boolean;
    maxChars?: number;
    scopes?: TranslationScope[];
  },
): Promise<TranslationAdminConfig> {
  const settings = await getSiteSettings();
  const secretKey = input.secretKey?.trim() ?? '';
  if (input.provider === 'volcengine' && !secretKey) {
    throw new AppError('VALIDATION_FAILED', '火山引擎文本翻译需要填写 Secret Access Key。');
  }
  if (settings.translationApis.length >= 50) {
    throw new AppError('VALIDATION_FAILED', '最多添加 50 个翻译 API 配置。');
  }

  const api: TranslationApiSettings = {
    id: randomUUID(),
    provider: input.provider,
    label: normalizeLabel(input.provider, input.label),
    enabled: input.enabled ?? true,
    apiKeyEnc: encryptSecret(input.apiKey.trim()),
    secretKeyEnc: input.provider === 'volcengine' ? encryptSecret(secretKey) : null,
    region:
      input.provider === 'microsoft'
        ? input.region?.trim() || null
        : input.provider === 'volcengine'
          ? input.region?.trim() || 'cn-north-1'
          : null,
    maxChars: normalizeTranslationMaxChars(input.maxChars ?? DEFAULT_TRANSLATION_MAX_CHARS),
    scopes: normalizeTranslationScopes(input.scopes),
  };

  await updateSiteSettings(actorId, {
    translationApis: [...settings.translationApis, api],
  });
  return getTranslationAdminConfig();
}

export async function updateTranslationApi(
  actorId: string,
  id: string,
  input: {
    label?: string;
    apiKey?: string;
    secretKey?: string;
    region?: string | null;
    enabled?: boolean;
    maxChars?: number;
    scopes?: TranslationScope[];
    clearApiKey?: boolean;
  },
): Promise<TranslationAdminConfig> {
  const settings = await getSiteSettings();
  const current = settings.translationApis.find((item) => item.id === id);
  if (!current) throw new AppError('NOT_FOUND', 'Translation API not found.');

  const next: TranslationApiSettings = { ...current };
  if (input.label !== undefined) next.label = normalizeLabel(current.provider, input.label);
  if (input.enabled !== undefined) next.enabled = input.enabled;
  if (input.maxChars !== undefined) next.maxChars = normalizeTranslationMaxChars(input.maxChars);
  if (input.scopes !== undefined) next.scopes = normalizeTranslationScopes(input.scopes);
  if (
    (current.provider === 'microsoft' || current.provider === 'volcengine') &&
    input.region !== undefined
  ) {
    next.region =
      input.region?.trim() || (current.provider === 'volcengine' ? 'cn-north-1' : null);
  }
  if (input.clearApiKey) {
    next.apiKeyEnc = null;
    next.secretKeyEnc = null;
  } else if (input.apiKey) {
    next.apiKeyEnc = encryptSecret(input.apiKey.trim());
  }
  if (!input.clearApiKey && input.secretKey) {
    next.secretKeyEnc = encryptSecret(input.secretKey.trim());
  }

  await updateSiteSettings(actorId, {
    translationApis: settings.translationApis.map((item) => (item.id === id ? next : item)),
  });
  return getTranslationAdminConfig();
}

export async function deleteTranslationApi(
  actorId: string,
  id: string,
): Promise<TranslationAdminConfig> {
  const settings = await getSiteSettings();
  if (!settings.translationApis.some((item) => item.id === id)) {
    throw new AppError('NOT_FOUND', 'Translation API not found.');
  }
  await updateSiteSettings(actorId, {
    translationApis: settings.translationApis.filter((item) => item.id !== id),
  });
  return getTranslationAdminConfig();
}

export async function reorderTranslationApis(
  actorId: string,
  ids: string[],
): Promise<TranslationAdminConfig> {
  const settings = await getSiteSettings();
  const existing = new Set(settings.translationApis.map((item) => item.id));
  const unique = new Set(ids);
  if (
    unique.size !== ids.length ||
    ids.length !== existing.size ||
    ids.some((id) => !existing.has(id))
  ) {
    throw new AppError('VALIDATION_FAILED', '排序列表必须包含全部翻译 API 配置。');
  }

  const byId = new Map(settings.translationApis.map((item) => [item.id, item]));
  const ordered = ids.map((id) => byId.get(id)).filter((item): item is TranslationApiSettings => Boolean(item));
  await updateSiteSettings(actorId, { translationApis: ordered });
  return getTranslationAdminConfig();
}

export async function translationConfigured(): Promise<boolean> {
  if (config.translate.enabled) return true;
  const runtime = await getTranslationRuntimeConfig();
  if (runtime.mode !== 'llm' && runtime.apis.length > 0) return true;
  if (runtime.mode !== 'api') {
    const llms = await getLlmConfigs('translate');
    return llms.length > 0;
  }
  return false;
}

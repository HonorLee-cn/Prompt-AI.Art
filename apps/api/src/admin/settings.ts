import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { SITE, UPLOAD_LIMITS } from '@promptai/shared';
import { db } from '../db/client';
import { appMeta } from '../db/schema';
import { logger } from '../lib/logger';
import { decryptSecret, encryptSecret, maskSecret } from '../lib/crypto';
import { config } from '../config/env';
import {
  defaultModulePages,
  normalizeModulePageConfig,
  normalizeModulePages,
  type ModulePageKey,
  type ModulePageConfig,
} from '../site/module-pages';

const SETTINGS_KEY = 'site.settings';

export type TranslationMode = 'api' | 'api_llm' | 'llm';
export type TranslationProvider = 'google' | 'microsoft' | 'volcengine';
export type TranslationScope = 'title' | 'prompt';
export type LlmCapability = 'reverse' | 'translate';

export const DEFAULT_TRANSLATION_MAX_CHARS = 5000;
export const MAX_TRANSLATION_MAX_CHARS = 100000;

export interface TranslationApiSettings {
  id: string;
  provider: TranslationProvider;
  label: string;
  enabled: boolean;
  apiKeyEnc: string | null;
  secretKeyEnc: string | null;
  region: string | null;
  maxChars: number;
  scopes: TranslationScope[];
}

export interface LlmConfigSettings {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
  apiKeyEnc: string | null;
  enabled: boolean;
  reverse: boolean;
  translate: boolean;
  reasoningEffort: string | null;
  maxTokens: number;
  temperature: number;
}

export interface LlmConfigPublic {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
  enabled: boolean;
  reverse: boolean;
  translate: boolean;
  reasoningEffort: string | null;
  maxTokens: number;
  temperature: number;
  apiKeyMasked: string | null;
  hasKey: boolean;
}

export interface SiteSettings {
  siteName: string;
  siteDescription: string;
  registrationEnabled: boolean;
  uploadMaxBytes: number;
  aiProvider: 'none' | 'openai-compatible';
  aiBaseUrl: string | null;
  aiModel: string | null;
  aiApiKeyEnc: string | null;
  llmConfigs: LlmConfigSettings[];
  reversePrompt: string | null;
  translationPrompt: string | null;
  translationMode: TranslationMode;
  translationPreview: boolean;
  translationApis: TranslationApiSettings[];
  storageMode: 'local' | 'hybrid' | 'cloud';
  deliveryMode: 'site' | 'cdn';
  cdnBaseUrl: string | null;
  r2Endpoint: string | null;
  r2Bucket: string | null;
  r2AccessKeyIdEnc: string | null;
  r2SecretAccessKeyEnc: string | null;
  modulePages: Record<ModulePageKey, ModulePageConfig>;
}

export interface PublicModulePageSettings {
  downloadUrl: string | null;
  version: string | null;
  githubUrl: string | null;
  descriptionZh: string | null;
  descriptionEn: string | null;
  previewImageKeys: string[];
  previewImages: string[];
}

export interface PublicSiteSettings {
  siteName: string;
  siteDescription: string;
  registrationEnabled: boolean;
  uploadMaxBytes: number;
  llmConfigs: LlmConfigPublic[];
  reversePrompt: string | null;
  translationPrompt: string | null;
  storageMode: 'local' | 'hybrid' | 'cloud';
  deliveryMode: 'site' | 'cdn';
  cdnBaseUrl: string | null;
  r2Endpoint: string | null;
  r2Bucket: string | null;
  r2AccessKeyIdMasked: string | null;
  r2SecretAccessKeyMasked: string | null;
  r2Configured: boolean;
  localUploadPath: string;
  modulePages: Record<ModulePageKey, PublicModulePageSettings>;
}

export const defaultSettings: SiteSettings = {
  siteName: SITE.name,
  siteDescription: 'AI 生图提示词的收录、管理与分享',
  registrationEnabled: true,
  uploadMaxBytes: UPLOAD_LIMITS.imageMaxBytes,
  aiProvider: 'none',
  aiBaseUrl: null,
  aiModel: null,
  aiApiKeyEnc: null,
  llmConfigs: [],
  reversePrompt: null,
  translationPrompt: null,
  translationMode: 'api_llm',
  translationPreview: true,
  translationApis: [],
  storageMode: 'local',
  deliveryMode: 'site',
  cdnBaseUrl: null,
  r2Endpoint: null,
  r2Bucket: null,
  r2AccessKeyIdEnc: null,
  r2SecretAccessKeyEnc: null,
  modulePages: defaultModulePages(),
};

export function normalizeTranslationMaxChars(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_TRANSLATION_MAX_CHARS;
  return Math.min(
    MAX_TRANSLATION_MAX_CHARS,
    Math.max(1, Math.trunc(parsed)),
  );
}

export function normalizeTranslationScopes(value: unknown): TranslationScope[] {
  const allowed: TranslationScope[] = ['title', 'prompt'];
  if (!Array.isArray(value)) return [...allowed];
  const scopes = new Set(
    value.filter((item): item is TranslationScope => item === 'title' || item === 'prompt'),
  );
  if (scopes.size === 0) return [...allowed];
  return allowed.filter((scope) => scopes.has(scope));
}

function normalizeLlmLabel(value: unknown): string {
  return typeof value === 'string' && value.trim()
    ? value.trim().slice(0, 50)
    : '未命名模型';
}

export const DEFAULT_LLM_MAX_TOKENS = 2000;
export const DEFAULT_LLM_TEMPERATURE = 0.2;

export function normalizeLlmMaxTokens(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_LLM_MAX_TOKENS;
  return Math.min(32768, Math.max(1, Math.trunc(parsed)));
}

export function normalizeLlmTemperature(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_LLM_TEMPERATURE;
  return Math.round(Math.min(2, Math.max(0, parsed)) * 100) / 100;
}

export function normalizeLlmConfigs(value: unknown): LlmConfigSettings[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  return value.slice(0, 20).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const raw = item as Record<string, unknown>;
    const baseUrl =
      typeof raw['baseUrl'] === 'string'
        ? raw['baseUrl'].trim().replace(/\/+$/, '')
        : '';
    const model = typeof raw['model'] === 'string' ? raw['model'].trim().slice(0, 100) : '';
    if (!baseUrl || !model) return [];
    let id = typeof raw['id'] === 'string' && raw['id'].trim() ? raw['id'].trim() : randomUUID();
    if (ids.has(id)) id = randomUUID();
    ids.add(id);
    const reverse = raw['reverse'] !== false;
    const translate = raw['translate'] !== false;
    return [{
      id,
      label: normalizeLlmLabel(raw['label']),
      baseUrl,
      model,
      apiKeyEnc: typeof raw['apiKeyEnc'] === 'string' ? raw['apiKeyEnc'] : null,
      enabled: raw['enabled'] !== false,
      reverse,
      translate,
      reasoningEffort:
        typeof raw['reasoningEffort'] === 'string'
          ? raw['reasoningEffort'].trim().toLowerCase().slice(0, 30) || null
          : null,
      maxTokens: normalizeLlmMaxTokens(raw['maxTokens']),
      temperature: normalizeLlmTemperature(raw['temperature']),
    }];
  });
}

function legacyLlmConfigs(settings: SiteSettings): LlmConfigSettings[] {
  if (settings.aiProvider !== 'openai-compatible') return [];
  const baseUrl = settings.aiBaseUrl?.trim().replace(/\/+$/, '') ?? '';
  const model = settings.aiModel?.trim() ?? '';
  if (!baseUrl || !model || !settings.aiApiKeyEnc) return [];
  return [{
    id: 'legacy-primary',
    label: '默认模型',
    baseUrl,
    model,
    apiKeyEnc: settings.aiApiKeyEnc,
    enabled: true,
    reverse: true,
    translate: true,
    reasoningEffort: null,
    maxTokens: DEFAULT_LLM_MAX_TOKENS,
    temperature: DEFAULT_LLM_TEMPERATURE,
  }];
}

function normalizeTranslationApis(value: unknown): TranslationApiSettings[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const raw = item as Record<string, unknown>;
    const provider = raw['provider'];
    if (provider !== 'google' && provider !== 'microsoft' && provider !== 'volcengine') return [];
    const label = typeof raw['label'] === 'string' ? raw['label'].trim().slice(0, 50) : '';
    const apiKeyEnc = typeof raw['apiKeyEnc'] === 'string' ? raw['apiKeyEnc'] : null;
    const secretKeyEnc = typeof raw['secretKeyEnc'] === 'string' ? raw['secretKeyEnc'] : null;
    const region = typeof raw['region'] === 'string' ? raw['region'].trim().slice(0, 50) : null;
    return [{
      id: typeof raw['id'] === 'string' && raw['id'] ? raw['id'] : randomUUID(),
      provider,
      label,
      enabled: raw['enabled'] !== false,
      apiKeyEnc,
      secretKeyEnc,
      region: region || null,
      maxChars: normalizeTranslationMaxChars(raw['maxChars']),
      scopes: normalizeTranslationScopes(raw['scopes']),
    }];
  });
}

export async function getSiteSettings(): Promise<SiteSettings> {
  const [row] = await db.select().from(appMeta).where(eq(appMeta.key, SETTINGS_KEY)).limit(1);

  if (!row) return { ...defaultSettings };

  try {
    const parsed = JSON.parse(row.value) as Partial<SiteSettings> & {
      systemPrompt?: string | null;
    };
    const { systemPrompt, ...rest } = parsed;
    const merged = { ...defaultSettings, ...rest };
    if (!['api', 'api_llm', 'llm'].includes(merged.translationMode)) {
      merged.translationMode = defaultSettings.translationMode;
    }
    if (typeof merged.translationPreview !== 'boolean') {
      merged.translationPreview = defaultSettings.translationPreview;
    }
    merged.translationApis = normalizeTranslationApis(rest.translationApis);
    merged.llmConfigs = Array.isArray((rest as { llmConfigs?: unknown }).llmConfigs)
      ? normalizeLlmConfigs((rest as { llmConfigs?: unknown }).llmConfigs)
      : legacyLlmConfigs(merged);
    if (!merged.reversePrompt && systemPrompt) {
      merged.reversePrompt = systemPrompt;
    }
    merged.modulePages = normalizeModulePages(
      (rest as { modulePages?: unknown }).modulePages,
    );
    return merged;
  } catch {
    return { ...defaultSettings };
  }
}

function publicModulePageSettings(config: ModulePageConfig): PublicModulePageSettings {
  return {
    downloadUrl: config.downloadUrl,
    version: config.version,
    githubUrl: config.githubUrl,
    descriptionZh: config.descriptionZh,
    descriptionEn: config.descriptionEn,
    previewImageKeys: config.previewImageKeys,
    previewImages: config.previewImageKeys.map((key) => `/media/${key}`),
  };
}

function publicSettings(settings: SiteSettings): PublicSiteSettings {
  let masked: string | null = null;
  if (settings.aiApiKeyEnc) {
    const plaintext = decryptSecret(settings.aiApiKeyEnc);
    if (plaintext) masked = maskSecret(plaintext);
  }

  let accessKeyMasked: string | null = null;
  let secretMasked: string | null = null;
  let accessKeyPresent = false;
  let secretPresent = false;
  if (settings.r2AccessKeyIdEnc) {
    const plaintext = decryptSecret(settings.r2AccessKeyIdEnc);
    if (plaintext) {
      accessKeyMasked = maskSecret(plaintext);
      accessKeyPresent = true;
    }
  }
  if (settings.r2SecretAccessKeyEnc) {
    const plaintext = decryptSecret(settings.r2SecretAccessKeyEnc);
    if (plaintext) {
      secretMasked = maskSecret(plaintext);
      secretPresent = true;
    }
  }

  return {
    siteName: settings.siteName,
    siteDescription: settings.siteDescription,
    registrationEnabled: settings.registrationEnabled,
    uploadMaxBytes: settings.uploadMaxBytes,
    llmConfigs: settings.llmConfigs.map((llm) => {
      let keyMasked: string | null = null;
      let hasKey = false;
      if (llm.apiKeyEnc) {
        const plaintext = decryptSecret(llm.apiKeyEnc);
        if (plaintext) {
          keyMasked = maskSecret(plaintext);
          hasKey = true;
        }
      }
      return {
        id: llm.id,
        label: llm.label,
        baseUrl: llm.baseUrl,
        model: llm.model,
        enabled: llm.enabled,
        reverse: llm.reverse,
        translate: llm.translate,
        reasoningEffort: llm.reasoningEffort,
        maxTokens: llm.maxTokens,
        temperature: llm.temperature,
        apiKeyMasked: keyMasked,
        hasKey,
      };
    }),
    reversePrompt: settings.reversePrompt,
    translationPrompt: settings.translationPrompt,
    storageMode: settings.storageMode,
    deliveryMode: settings.deliveryMode,
    cdnBaseUrl: settings.cdnBaseUrl,
    r2Endpoint: settings.r2Endpoint,
    r2Bucket: settings.r2Bucket,
    r2AccessKeyIdMasked: accessKeyMasked,
    r2SecretAccessKeyMasked: secretMasked,
    r2Configured: Boolean(
      settings.r2Endpoint && settings.r2Bucket && accessKeyPresent && secretPresent,
    ),
    localUploadPath: config.uploadDir,
    modulePages: {
      chrome: publicModulePageSettings(settings.modulePages.chrome),
      comfyui: publicModulePageSettings(settings.modulePages.comfyui),
    },
  };
}

export async function getPublicSiteSettings(): Promise<PublicSiteSettings> {
  return publicSettings(await getSiteSettings());
}

export async function updateSiteSettings(
  actorId: string,
  patch: Partial<SiteSettings> & {
    aiApiKey?: string;
    clearAiApiKey?: boolean;
    r2AccessKeyId?: string;
    r2SecretAccessKey?: string;
    clearR2Credentials?: boolean;
  },
): Promise<PublicSiteSettings> {
  const current = await getSiteSettings();
  const next: SiteSettings = { ...current };

  if (patch.siteName !== undefined) next.siteName = patch.siteName;
  if (patch.siteDescription !== undefined) next.siteDescription = patch.siteDescription;
  if (patch.registrationEnabled !== undefined) {
    next.registrationEnabled = patch.registrationEnabled;
  }
  if (patch.uploadMaxBytes !== undefined) next.uploadMaxBytes = patch.uploadMaxBytes;
  if (patch.aiProvider !== undefined) next.aiProvider = patch.aiProvider;
  if (patch.aiBaseUrl !== undefined) next.aiBaseUrl = patch.aiBaseUrl;
  if (patch.aiModel !== undefined) next.aiModel = patch.aiModel;
  if (patch.llmConfigs !== undefined) {
    next.llmConfigs = normalizeLlmConfigs(patch.llmConfigs);
    next.aiProvider = 'none';
    next.aiBaseUrl = null;
    next.aiModel = null;
    next.aiApiKeyEnc = null;
  }
  if (patch.reversePrompt !== undefined) next.reversePrompt = patch.reversePrompt;
  if (patch.translationPrompt !== undefined) next.translationPrompt = patch.translationPrompt;
  if (patch.translationMode !== undefined) next.translationMode = patch.translationMode;
  if (patch.translationPreview !== undefined) next.translationPreview = patch.translationPreview;
  if (patch.translationApis !== undefined) {
    next.translationApis = normalizeTranslationApis(patch.translationApis);
  }
  if (patch.storageMode !== undefined) next.storageMode = patch.storageMode;
  if (patch.deliveryMode !== undefined) next.deliveryMode = patch.deliveryMode;
  if (patch.cdnBaseUrl !== undefined) next.cdnBaseUrl = patch.cdnBaseUrl;
  if (patch.r2Endpoint !== undefined) next.r2Endpoint = patch.r2Endpoint;
  if (patch.r2Bucket !== undefined) next.r2Bucket = patch.r2Bucket;

  if (patch.modulePages !== undefined) {
    const raw = patch.modulePages;
    const mergedPages = { ...current.modulePages };
    if (raw.chrome !== undefined) {
      mergedPages.chrome = normalizeModulePageConfig(
        { ...current.modulePages.chrome, ...raw.chrome },
        'chrome',
      );
    }
    if (raw.comfyui !== undefined) {
      mergedPages.comfyui = normalizeModulePageConfig(
        { ...current.modulePages.comfyui, ...raw.comfyui },
        'comfyui',
      );
    }
    next.modulePages = mergedPages;
  }

  if (patch.clearR2Credentials) {
    next.r2AccessKeyIdEnc = null;
    next.r2SecretAccessKeyEnc = null;
  } else {
    if (patch.r2AccessKeyId) next.r2AccessKeyIdEnc = encryptSecret(patch.r2AccessKeyId);
    if (patch.r2SecretAccessKey) {
      next.r2SecretAccessKeyEnc = encryptSecret(patch.r2SecretAccessKey);
    }
  }

  if (patch.clearAiApiKey) {
    next.aiApiKeyEnc = null;
  } else if (patch.aiApiKey) {
    next.aiApiKeyEnc = encryptSecret(patch.aiApiKey);
  }

  if (next.aiProvider === 'none') {
    next.aiBaseUrl = next.aiBaseUrl ?? null;
  }

  const value = JSON.stringify(next);
  await db
    .insert(appMeta)
    .values({ key: SETTINGS_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: appMeta.key,
      set: { value, updatedAt: new Date() },
    });

  logger.info({ actorId, settings: 'site' }, 'admin settings updated');
  return publicSettings(next);
}

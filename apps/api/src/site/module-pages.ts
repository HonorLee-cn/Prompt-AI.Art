import { randomUUID } from 'node:crypto';

export type ModulePageKey = 'chrome' | 'comfyui';

export interface ModulePageConfig {
  downloadUrl: string | null;
  version: string | null;
  githubUrl: string | null;
  descriptionZh: string | null;
  descriptionEn: string | null;
  previewImageKeys: string[];
}

export interface ModulePagePublic {
  key: ModulePageKey;
  downloadUrl: string | null;
  version: string | null;
  githubUrl: string | null;
  descriptionZh: string | null;
  descriptionEn: string | null;
  previewImages: string[];
}

export function defaultModulePageConfig(): ModulePageConfig {
  return {
    downloadUrl: null,
    version: null,
    githubUrl: null,
    descriptionZh: null,
    descriptionEn: null,
    previewImageKeys: [],
  };
}

export function defaultModulePages(): Record<ModulePageKey, ModulePageConfig> {
  return {
    chrome: defaultModulePageConfig(),
    comfyui: defaultModulePageConfig(),
  };
}

const PREVIEW_KEY_PATTERN = /^site-pages\/(chrome|comfyui)\/[A-Za-z0-9._-]+$/;

export function normalizePreviewImageKey(key: unknown, module: ModulePageKey): string | null {
  if (typeof key !== 'string') return null;
  const trimmed = key.trim();
  if (!PREVIEW_KEY_PATTERN.test(trimmed)) return null;
  if (!trimmed.startsWith(`site-pages/${module}/`)) return null;
  return trimmed;
}

export function normalizeModulePageConfig(
  value: unknown,
  module: ModulePageKey,
): ModulePageConfig {
  const base = defaultModulePageConfig();
  if (!value || typeof value !== 'object') return base;
  const raw = value as Record<string, unknown>;

  const download =
    typeof raw['downloadUrl'] === 'string' && raw['downloadUrl'].trim()
      ? raw['downloadUrl'].trim().slice(0, 2048)
      : null;
  const version =
    typeof raw['version'] === 'string' && raw['version'].trim()
      ? raw['version'].trim().slice(0, 40)
      : null;
  const github =
    typeof raw['githubUrl'] === 'string' && raw['githubUrl'].trim()
      ? raw['githubUrl'].trim().slice(0, 2048)
      : null;
  const descriptionZh =
    typeof raw['descriptionZh'] === 'string' ? raw['descriptionZh'].trim().slice(0, 5000) || null : null;
  const descriptionEn =
    typeof raw['descriptionEn'] === 'string' ? raw['descriptionEn'].trim().slice(0, 5000) || null : null;

  let keys: string[] = [];
  if (Array.isArray(raw['previewImageKeys'])) {
    keys = raw['previewImageKeys']
      .map((item) => normalizePreviewImageKey(item, module))
      .filter((item): item is string => Boolean(item));
  } else if (Array.isArray(raw['previewImages'])) {
    keys = raw['previewImages']
      .map((item) => normalizePreviewImageKey(item, module))
      .filter((item): item is string => Boolean(item));
  }

  return {
    downloadUrl: download,
    version,
    githubUrl: github,
    descriptionZh,
    descriptionEn,
    previewImageKeys: [...new Set(keys)].slice(0, 24),
  };
}

export function normalizeModulePages(
  value: unknown,
): Record<ModulePageKey, ModulePageConfig> {
  const base = defaultModulePages();
  if (!value || typeof value !== 'object') return base;
  const raw = value as Record<string, unknown>;
  return {
    chrome: normalizeModulePageConfig(raw['chrome'], 'chrome'),
    comfyui: normalizeModulePageConfig(raw['comfyui'], 'comfyui'),
  };
}

export function toPublicModulePage(
  key: ModulePageKey,
  config: ModulePageConfig,
): ModulePagePublic {
  return {
    key,
    downloadUrl: config.downloadUrl,
    version: config.version,
    githubUrl: config.githubUrl,
    descriptionZh: config.descriptionZh,
    descriptionEn: config.descriptionEn,
    previewImages: config.previewImageKeys.map((item) => `/media/${item}`),
  };
}

export function newModulePreviewKey(module: ModulePageKey, ext: string): string {
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'png';
  return `site-pages/${module}/${randomUUID()}.${safeExt}`;
}
import { eq } from 'drizzle-orm';
import { SITE, UPLOAD_LIMITS } from '@promptai/shared';
import { db } from '../db/client';
import { appMeta } from '../db/schema';
import { logger } from '../lib/logger';
import { decryptSecret, encryptSecret, maskSecret } from '../lib/crypto';

const SETTINGS_KEY = 'site.settings';

export interface SiteSettings {
  siteName: string;
  siteDescription: string;
  registrationEnabled: boolean;
  uploadMaxBytes: number;
  aiProvider: 'none' | 'openai-compatible';
  aiBaseUrl: string | null;
  aiModel: string | null;
  aiApiKeyEnc: string | null;
  reversePrompt: string | null;
  translationPrompt: string | null;
}

export interface PublicSiteSettings {
  siteName: string;
  siteDescription: string;
  registrationEnabled: boolean;
  uploadMaxBytes: number;
  aiProvider: 'none' | 'openai-compatible';
  aiBaseUrl: string | null;
  aiModel: string | null;
  aiApiKeyMasked: string | null;
  reversePrompt: string | null;
  translationPrompt: string | null;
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
  reversePrompt: null,
  translationPrompt: null,
};

export async function getSiteSettings(): Promise<SiteSettings> {
  const [row] = await db.select().from(appMeta).where(eq(appMeta.key, SETTINGS_KEY)).limit(1);

  if (!row) return { ...defaultSettings };

  try {
    const parsed = JSON.parse(row.value) as Partial<SiteSettings> & {
      systemPrompt?: string | null;
    };
    const { systemPrompt, ...rest } = parsed;
    const merged = { ...defaultSettings, ...rest };
    if (!merged.reversePrompt && systemPrompt) {
      merged.reversePrompt = systemPrompt;
    }
    return merged;
  } catch {
    return { ...defaultSettings };
  }
}

function publicSettings(settings: SiteSettings): PublicSiteSettings {
  let masked: string | null = null;
  if (settings.aiApiKeyEnc) {
    const plaintext = decryptSecret(settings.aiApiKeyEnc);
    if (plaintext) masked = maskSecret(plaintext);
  }

  return {
    siteName: settings.siteName,
    siteDescription: settings.siteDescription,
    registrationEnabled: settings.registrationEnabled,
    uploadMaxBytes: settings.uploadMaxBytes,
    aiProvider: settings.aiProvider,
    aiBaseUrl: settings.aiBaseUrl,
    aiModel: settings.aiModel,
    aiApiKeyMasked: masked,
    reversePrompt: settings.reversePrompt,
    translationPrompt: settings.translationPrompt,
  };
}

export async function getPublicSiteSettings(): Promise<PublicSiteSettings> {
  return publicSettings(await getSiteSettings());
}

export async function updateSiteSettings(
  actorId: string,
  patch: Partial<SiteSettings> & { aiApiKey?: string; clearAiApiKey?: boolean },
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
  if (patch.reversePrompt !== undefined) next.reversePrompt = patch.reversePrompt;
  if (patch.translationPrompt !== undefined) next.translationPrompt = patch.translationPrompt;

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

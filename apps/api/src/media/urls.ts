import type { MediaRecord, MediaVariantRecord } from './service';
import type { MediaVariant } from './signing';
import { signMediaUrl } from './signing';
import { getMediaConfig } from './config';

export interface MediaUrlSet {
  url: string;
  variants: Record<'s' | 'm' | 'l', string>;
}

function joinCdn(base: string, key: string): string {
  return `${base.replace(/\/$/, '')}/${key.replace(/^\//, '')}`;
}

export function storageKeyForVariant(
  record: MediaRecord,
  variants: MediaVariantRecord[],
  variant: MediaVariant,
): string | null {
  if (variant === 'orig') return record.storageKey;
  return variants.find((item) => item.name === variant)?.storageKey ?? null;
}

export function deliveryUrl(
  record: MediaRecord,
  variants: MediaVariantRecord[],
  variant: MediaVariant,
  privateView: boolean,
): string | null {
  const key = storageKeyForVariant(record, variants, variant);
  if (!key) return null;

  const config = getMediaConfig();
  if (
    config.deliveryMode === 'cdn' &&
    config.cdnBaseUrl &&
    record.remoteState === 'ready'
  ) {
    return joinCdn(config.cdnBaseUrl, key);
  }

  if (!privateView) return `/media/${key}`;
  return signMediaUrl(record.id, variant);
}

export function mediaUrlSet(
  record: MediaRecord,
  variants: MediaVariantRecord[],
  privateView: boolean,
): MediaUrlSet {
  return {
    url: deliveryUrl(record, variants, 'orig', privateView) ?? '',
    variants: {
      s: deliveryUrl(record, variants, 's', privateView) ?? '',
      m: deliveryUrl(record, variants, 'm', privateView) ?? '',
      l: deliveryUrl(record, variants, 'l', privateView) ?? '',
    },
  };
}

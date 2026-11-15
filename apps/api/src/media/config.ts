import { getSiteSettings } from '../admin/settings';
import { r2ConfigFromSettings } from './r2';

export interface MediaConfig {
  storageMode: 'local' | 'hybrid' | 'cloud';
  deliveryMode: 'site' | 'cdn';
  cdnBaseUrl: string | null;
  r2Configured: boolean;
}

const DEFAULT_CONFIG: MediaConfig = {
  storageMode: 'local',
  deliveryMode: 'site',
  cdnBaseUrl: null,
  r2Configured: false,
};

let cached: MediaConfig = { ...DEFAULT_CONFIG };

export async function refreshMediaConfig(): Promise<MediaConfig> {
  const settings = await getSiteSettings();
  cached = {
    storageMode: settings.storageMode,
    deliveryMode: settings.deliveryMode,
    cdnBaseUrl: settings.cdnBaseUrl,
    r2Configured: Boolean(r2ConfigFromSettings(settings)),
  };
  return cached;
}

export function getMediaConfig(): MediaConfig {
  return cached;
}

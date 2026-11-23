export interface Tag {
  id: string;
  slug: string;
  nameZh: string;
  nameEn: string | null;
  category: string | null;
  status: 'active' | 'hidden';
  usageCount: number;
}

export type MediaRemoteState = 'none' | 'pending' | 'uploading' | 'ready' | 'failed';

export interface PromptMedia {
  id: string;
  width: number;
  height: number;
  mime: string;
  bytes: number;
  blurhash: string | null;
  role: 'main' | 'gallery';
  sort: number;
  url: string;
  variants: Record<string, string>;
  remoteState?: MediaRemoteState;
  remoteProvider?: string | null;
  remoteError?: string | null;
}

export interface PromptAuthor {
  id: string | null;
  username: string;
  nickname: string | null;
  avatarMediaId: string | null;
  avatarUrl: string | null;
  website: string | null;
}

export interface PromptReview {
  status: 'none' | 'pending' | 'approved';
  visibility: 'private' | 'public';
  contentHash: string;
  reviewedHash: string | null;
  reviewedAt: string | null;
  note: string | null;
  adminNsfwLevel: number | null;
  blockedAt: string | null;
  blockedReason: string | null;
}

export interface Prompt {
  id: string;
  slug: string;
  shortCode: string;
  type: 'image' | 'video' | string;
  title: string | null;
  titleEn: string | null;
  promptZh: string | null;
  promptEn: string | null;
  negativePrompt: string | null;
  negativePromptEn: string | null;
  langPrimary: string | null;
  nsfwLevel: number;
  tags: Tag[];
  media: PromptMedia[];
  author: PromptAuthor;
  source: string;
  sourceUrl: string | null;
  sourceSite: string | null;
  credit: string | null;
  featured: boolean;
  isPublic: boolean;
  isOwner: boolean;
  canEdit: boolean;
  favoritesCount: number;
  viewsCount: number;
  copiesCount: number;
  publishedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  favorited: boolean;
  favoriteFolderId?: string | null;
  review?: PromptReview;
}

export interface PromptPage {
  data: Prompt[];
  nextCursor: string | null;
  seed?: string;
}

export interface PublicProfile {
  id: string;
  username: string;
  nickname: string | null;
  avatarMediaId: string | null;
  avatarUrl: string | null;
  website: string | null;
  bio: string | null;
  createdAt: string;
  publicPromptCount: number;
}

export interface User {
  id: string;
  username: string;
  nickname: string | null;
  email: string;
  role: 'user' | 'admin' | 'system';
  avatarMediaId: string | null;
  avatarUrl: string | null;
  website: string | null;
  bio: string | null;
  locale: string;
  nsfwPref: boolean;
  emailVerified: boolean;
  deletionRequestedAt: string | null;
  createdAt: string;
}

export interface MeResponse {
  user: User;
  authKind: 'session' | 'apiKey';
  scopes: string[];
  features: { translate: boolean };
}

export interface MediaUpload {
  id: string;
  kind: string;
  width: number;
  height: number;
  mime: string;
  bytes: number;
  blurhash: string | null;
  status: string;
  url: string;
  variants: Record<string, string>;
  remoteState?: MediaRemoteState;
  remoteError?: string | null;
}

export interface FavoriteFolder {
  id: string;
  name: string;
  sort: number;
  count?: number;
  createdAt: string;
}

export interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  last4: string;
  scopes: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface PromptListParams {
  cursor?: string;
  limit?: number;
  q?: string;
  tags?: string;
  tagMode?: 'any' | 'all';
  sort?: 'newest' | 'popular' | 'random';
  seed?: string;
  type?: 'image' | 'video';
}

export interface PromptRevision {
  id: string;
  contentHash: string;
  snapshot: Record<string, unknown>;
  editorId: string | null;
  createdAt: string;
}

export interface AdminReport {
  id: string;
  promptId: string;
  promptSlug: string;
  promptTitle: string | null;
  nsfwLevel: number;
  reason: string;
  detail: string | null;
  status: string;
  reporterId: string | null;
  createdAt: string;
}

export interface AdminStats {
  pending: number;
  openReports: number;
  createdToday: number;
  public: number;
}

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  nickname: string | null;
  role: string;
  status: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  deletedAt: string | null;
  promptCount: number;
}

export interface AdminBatchUpdateInput {
  ids: string[];
  visibility?: 'public' | 'private';
  nsfwLevel?: number;
  ownerId?: string | null;
}

export interface AdminBatchUpdateResult {
  updated: number;
  skipped: number;
}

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

export type LlmCapability = 'reverse' | 'translate';

export interface LlmConfig {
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

export interface LlmAdminConfig {
  configs: LlmConfig[];
}

export interface ModulePageSettings {
  downloadUrl: string | null;
  version: string | null;
  githubUrl: string | null;
  descriptionZh: string | null;
  descriptionEn: string | null;
  previewImageKeys: string[];
  previewImages: string[];
}

export interface PublicShareLink {
  id: string;
  url: string;
  title: string;
  description: string;
  tags: string[];
  faviconUrl: string | null;
  recommended: boolean;
}

export interface ShareLinkTagCount {
  name: string;
  count: number;
}

export interface PublicShareLinks {
  links: PublicShareLink[];
  tags: ShareLinkTagCount[];
}

export interface AdminShareLink extends PublicShareLink {
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicModulePage {
  key: 'chrome' | 'comfyui';
  downloadUrl: string | null;
  version: string | null;
  githubUrl: string | null;
  descriptionZh: string | null;
  descriptionEn: string | null;
  previewImages: string[];
}

export interface AdminSettings {
  siteName: string;
  siteDescription: string;
  registrationEnabled: boolean;
  uploadMaxBytes: number;
  modulePages: {
    chrome: ModulePageSettings;
    comfyui: ModulePageSettings;
  };
  llmConfigs: LlmConfig[];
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
}

export type TranslationMode = 'api' | 'api_llm' | 'llm';
export type TranslationProvider = 'google' | 'microsoft' | 'volcengine';
export type TranslationScope = 'title' | 'prompt';

export interface TranslationApiConfig {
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
  apis: TranslationApiConfig[];
}

export interface TranslationPromptPreview {
  mode: TranslationMode;
  baseUrl: string;
  model: string;
  targetLanguage: '中文' | 'English';
  systemPrompt: string;
  messages: Array<{ role: string; content: string }>;
  requestBody: Record<string, unknown>;
}

export type TranslationStreamEvent =
  | {
      type: 'status';
      stage: 'prepare' | 'api' | 'llm' | 'done';
      message: string;
    }
  | { type: 'thinking'; text: string }
  | { type: 'delta'; text: string }
  | { type: 'result'; text: string; thinking?: string }
  | { type: 'error'; code: string; message: string };

export interface MediaMigrationJob {
  id: string;
  status: 'pending' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  total: number;
  completed: number;
  failed: number;
  totalBytes: number;
  completedBytes: number;
  lastError: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  updatedAt: string;
}

export interface AdminMediaOverview {
  settings: {
    storageMode: 'local' | 'hybrid' | 'cloud';
    deliveryMode: 'site' | 'cdn';
    cdnBaseUrl: string | null;
    r2Configured: boolean;
    localUploadPath: string;
  };
  stats: {
    total: number;
    none: number;
    pending: number;
    uploading: number;
    ready: number;
    failed: number;
  };
  bytes: { total: number; ready: number };
  deletedPrompts: number;
  job: MediaMigrationJob | null;
}

export interface ReverseResult {
  title: string;
  promptZh: string;
  promptEn: string;
  negativePrompt: string;
  nsfwLevel: number;
  tags?: string[];
}

export interface AiJob {
  id: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  result: ReverseResult | null;
  errorCode: string | null;
  errorMessage: string | null;
  cached: boolean;
  attempts: number;
  language?: 'zh' | 'en';
  model?: string;
  promptVersion?: string;
  debug?: Record<string, unknown> | null;
  media: MediaUpload | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface ReverseQuota {
  limit: number;
  used: number;
  remaining: number | null;
  unlimited: boolean;
}

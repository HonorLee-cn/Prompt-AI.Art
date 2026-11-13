export interface Tag {
  id: string;
  slug: string;
  nameZh: string;
  nameEn: string | null;
  category: string | null;
  status: 'active' | 'hidden';
  usageCount: number;
}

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
}

export interface PromptAuthor {
  id: string | null;
  username: string;
  nickname: string | null;
  avatarMediaId: string | null;
  avatarUrl: string | null;
}

export interface PromptReview {
  status: 'none' | 'pending' | 'approved';
  visibility: 'private' | 'public';
  contentHash: string;
  reviewedHash: string | null;
  reviewedAt: string | null;
  note: string | null;
  blockedAt: string | null;
  blockedReason: string | null;
}

export interface Prompt {
  id: string;
  slug: string;
  shortCode: string;
  type: 'image' | 'video' | string;
  title: string | null;
  promptZh: string | null;
  promptEn: string | null;
  negativePrompt: string | null;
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

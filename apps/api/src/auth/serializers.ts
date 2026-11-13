import { mediaUrls } from '../media/signing';
import type { ApiKeyRow, UserRow } from './service';

export interface PublicUser {
  id: string;
  username: string;
  nickname: string | null;
  email: string;
  role: string;
  avatarMediaId: string | null;
  avatarUrl: string | null;
  website: string | null;
  bio: string | null;
  locale: string;
  nsfwPref: boolean;
  emailVerified: boolean;
  deletionRequestedAt: Date | null;
  createdAt: Date;
}

export function publicUser(user: UserRow): PublicUser {
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    email: user.email,
    role: user.role,
    avatarMediaId: user.avatarMediaId,
    avatarUrl: user.avatarMediaId ? mediaUrls(user.avatarMediaId).url : null,
    website: user.website,
    bio: user.bio,
    locale: user.locale,
    nsfwPref: user.nsfwPref,
    emailVerified: Boolean(user.emailVerifiedAt),
    deletionRequestedAt: user.deletionRequestedAt,
    createdAt: user.createdAt,
  };
}

export interface PublicApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  last4: string;
  scopes: string[];
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export function publicApiKey(key: ApiKeyRow): PublicApiKey {
  return {
    id: key.id,
    name: key.name,
    keyPrefix: key.keyPrefix,
    last4: key.last4,
    scopes: key.scopes,
    lastUsedAt: key.lastUsedAt,
    expiresAt: key.expiresAt,
    revokedAt: key.revokedAt,
    createdAt: key.createdAt,
  };
}

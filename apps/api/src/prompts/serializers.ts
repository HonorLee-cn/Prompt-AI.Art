import type { prompts } from '../db/schema';
import { deliveryUrl } from '../media/urls';
import type { PromptMediaItem } from './media-binding';
import { publicTag, type TagRecord } from '../tags/service';

export type PromptRow = typeof prompts.$inferSelect;

export interface PromptAuthor {
  id: string | null;
  username: string;
  nickname: string | null;
  avatarMediaId: string | null;
  website: string | null;
}

export interface ViewerContext {
  id: string;
  role: string;
  nsfwPref: boolean;
}

const SYSTEM_AUTHOR: PromptAuthor = {
  id: null,
  username: 'system',
  nickname: 'Prompt-AI.ART',
  avatarMediaId: null,
  website: null,
};

export function effectiveNsfw(row: PromptRow): number {
  return Math.max(row.nsfwLevel, row.adminNsfwLevel ?? 0);
}

export function isPubliclyVisible(row: PromptRow): boolean {
  return (
    row.visibility === 'public' &&
    row.reviewStatus === 'approved' &&
    row.reviewedHash !== null &&
    row.contentHash === row.reviewedHash &&
    row.blockedAt === null &&
    row.deletedAt === null
  );
}

export function canViewPrompt(row: PromptRow, viewer: ViewerContext | null): boolean {
  if (row.deletedAt) return false;

  if (isPubliclyVisible(row)) {
    if (effectiveNsfw(row) === 0) return true;
    return Boolean(
      viewer && (viewer.id === row.ownerId || viewer.role === 'admin' || viewer.nsfwPref),
    );
  }

  return Boolean(viewer && (viewer.role === 'admin' || viewer.id === row.ownerId));
}

export function authorOf(
  owner: {
    id: string;
    username: string;
    nickname: string | null;
    avatarMediaId: string | null;
    website: string | null;
  } | null,
): PromptAuthor {
  if (!owner) return SYSTEM_AUTHOR;
  return {
    id: owner.id,
    username: owner.username,
    nickname: owner.nickname,
    avatarMediaId: owner.avatarMediaId,
    website: owner.website,
  };
}

function serializeMediaItem(item: PromptMediaItem, publicView: boolean, includeStorage = false) {
  const privateView = !publicView;
  return {
    id: item.media.id,
    width: item.media.width,
    height: item.media.height,
    mime: item.media.mime,
    bytes: item.media.bytes,
    blurhash: item.media.blurhash,
    role: item.role,
    sort: item.sort,
    url: deliveryUrl(item.media, item.variants, 'orig', privateView) ?? '',
    variants: {
      s: deliveryUrl(item.media, item.variants, 's', privateView) ?? '',
      m: deliveryUrl(item.media, item.variants, 'm', privateView) ?? '',
      l: deliveryUrl(item.media, item.variants, 'l', privateView) ?? '',
    },
    ...(includeStorage
      ? {
          remoteState: item.media.remoteState,
          remoteProvider: item.media.remoteProvider,
          remoteError: item.media.remoteError,
        }
      : {}),
  };
}

export function serializePrompt(
  row: PromptRow,
  mediaItems: PromptMediaItem[],
  owner: Parameters<typeof authorOf>[0],
  viewer: ViewerContext | null,
  options: {
    includeReview?: boolean;
    includeStorage?: boolean;
    favorited?: boolean;
    tags?: TagRecord[];
  } = {},
): Record<string, unknown> {
  const publicView = isPubliclyVisible(row);
  const isOwner = Boolean(viewer && viewer.id === row.ownerId);
  const canManage = Boolean(viewer && (viewer.role === 'admin' || isOwner));
  const nsfwLevel = effectiveNsfw(row);

  const payload: Record<string, unknown> = {
    id: row.id,
    slug: row.slug,
    shortCode: row.shortCode,
    type: row.type,
    title: row.title,
    titleEn: row.titleEn,
    promptZh: row.promptZh,
    promptEn: row.promptEn,
    negativePrompt: row.negativePrompt,
    negativePromptEn: row.negativePromptEn,
    langPrimary: row.langPrimary,
    nsfwLevel,
    tags: (options.tags ?? []).map(publicTag),
    media: mediaItems.map((item) =>
      serializeMediaItem(item, publicView, options.includeStorage ?? false),
    ),
    author: authorOf(owner),
    source: row.source,
    sourceUrl: row.sourceUrl,
    sourceSite: row.sourceSite,
    credit: row.credit,
    featured: row.featured,
    isPublic: publicView,
    isOwner,
    canEdit: canManage,
    favoritesCount: row.favoritesCount,
    viewsCount: row.viewsCount,
    copiesCount: row.copiesCount,
    publishedAt: row.publishedAt,
    deletedAt: row.deletedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    favorited: options.favorited ?? false,
  };

  if (options.includeReview) {
    payload.review = {
      status: row.reviewStatus,
      visibility: row.visibility,
      contentHash: row.contentHash,
      reviewedHash: row.reviewedHash,
      reviewedAt: row.reviewedAt,
      note: row.reviewNote,
      adminNsfwLevel: row.adminNsfwLevel,
      blockedAt: row.blockedAt,
      blockedReason: row.blockedReason,
    };
  }

  return payload;
}

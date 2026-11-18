import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client';
import { favoriteFolders, favorites, prompts, users } from '../db/schema';
import { AppError } from '../errors';
import { loadPromptMedia } from '../prompts/media-binding';
import { deliveryUrl } from '../media/urls';
import { loadPromptTags } from '../tags/service';

export async function exportUserData(userId: string): Promise<Record<string, unknown>> {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new AppError('NOT_FOUND', 'User not found.');

  const promptRows = await db
    .select()
    .from(prompts)
    .where(and(eq(prompts.ownerId, userId), isNull(prompts.deletedAt)))
    .orderBy(desc(prompts.createdAt));

  const promptIds = promptRows.map((row) => row.id);
  const tagMap = await loadPromptTags(promptIds);
  const mediaMap = await loadPromptMedia(promptIds);

  const folders = await db
    .select()
    .from(favoriteFolders)
    .where(eq(favoriteFolders.userId, userId))
    .orderBy(favoriteFolders.sort);

  const favoriteRows = await db.select().from(favorites).where(eq(favorites.userId, userId));

  return {
    exportedAt: new Date().toISOString(),
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      nickname: user.nickname,
      website: user.website,
      bio: user.bio,
      locale: user.locale,
      nsfwPref: user.nsfwPref,
      createdAt: user.createdAt,
    },
    prompts: promptRows.map((prompt) => ({
      id: prompt.id,
      slug: prompt.slug,
      shortCode: prompt.shortCode,
      type: prompt.type,
      title: prompt.title,
      titleEn: prompt.titleEn,
      promptZh: prompt.promptZh,
      promptEn: prompt.promptEn,
      negativePrompt: prompt.negativePrompt,
      negativePromptEn: prompt.negativePromptEn,
      nsfwLevel: prompt.nsfwLevel,
      visibility: prompt.visibility,
      reviewStatus: prompt.reviewStatus,
      tags: (tagMap.get(prompt.id) ?? []).map((tag) => ({
        slug: tag.slug,
        nameZh: tag.nameZh,
        nameEn: tag.nameEn,
      })),
      media: (mediaMap.get(prompt.id) ?? []).map((item) => ({
        id: item.media.id,
        kind: item.media.kind,
        width: item.media.width,
        height: item.media.height,
        mime: item.media.mime,
        role: item.role,
        sort: item.sort,
        url: deliveryUrl(item.media, item.variants, 'orig', true) ?? '',
        variants: {
          s: deliveryUrl(item.media, item.variants, 's', true) ?? '',
          m: deliveryUrl(item.media, item.variants, 'm', true) ?? '',
          l: deliveryUrl(item.media, item.variants, 'l', true) ?? '',
        },
      })),
      createdAt: prompt.createdAt,
      updatedAt: prompt.updatedAt,
      publishedAt: prompt.publishedAt,
    })),
    favoriteFolders: folders.map((folder) => ({
      id: folder.id,
      name: folder.name,
      sort: folder.sort,
      createdAt: folder.createdAt,
    })),
    favorites: favoriteRows.map((favorite) => ({
      promptId: favorite.promptId,
      folderId: favorite.folderId,
      createdAt: favorite.createdAt,
    })),
  };
}

export async function requestAccountDeletion(userId: string): Promise<Date> {
  const now = new Date();
  const [row] = await db
    .update(users)
    .set({ deletionRequestedAt: now, updatedAt: now })
    .where(eq(users.id, userId))
    .returning({ deletionRequestedAt: users.deletionRequestedAt });

  if (!row?.deletionRequestedAt) throw new AppError('NOT_FOUND', 'User not found.');
  return row.deletionRequestedAt;
}

export async function cancelAccountDeletion(userId: string): Promise<void> {
  await db
    .update(users)
    .set({ deletionRequestedAt: null, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

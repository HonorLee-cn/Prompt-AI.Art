import { and, count, eq, isNull, sql } from 'drizzle-orm';
import { normalizeUsername } from '../auth/service';
import { db } from '../db/client';
import { prompts, users } from '../db/schema';
import { AppError } from '../errors';
import { mediaUrls } from '../media/signing';
import { isUuid } from '../prompts/ids';
import { userPublicTags, type PublicTag } from '../tags/service';
import { listPublicPrompts } from '../prompts/service';
import type { ViewerContext } from '../prompts/serializers';

export interface PublicProfileUser {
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

async function getActivePublicUserByUsername(username: string) {
  const normalized = normalizeUsername(username);
  const [user] = await db
    .select()
    .from(users)
    .where(
      and(eq(users.username, normalized), eq(users.status, 'active'), isNull(users.deletedAt)),
    )
    .limit(1);
  if (!user || user.role === 'system') throw new AppError('NOT_FOUND');
  return user;
}

async function getActivePublicUserById(userId: string) {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.status, 'active'), isNull(users.deletedAt)))
    .limit(1);
  if (!user || user.role === 'system') throw new AppError('NOT_FOUND');
  return user;
}

function resolveActivePublicUser(routeKey: string) {
  return isUuid(routeKey)
    ? getActivePublicUserById(routeKey)
    : getActivePublicUserByUsername(routeKey);
}

export async function getPublicUserProfile(
  routeKey: string,
  viewer: ViewerContext | null = null,
): Promise<{ user: PublicProfileUser }> {
  const user = await resolveActivePublicUser(routeKey);
  const userId = user.id;
  const conditions: ReturnType<typeof and>[] = [
    eq(prompts.ownerId, userId),
    eq(prompts.visibility, 'public'),
    eq(prompts.reviewStatus, 'approved'),
    isNull(prompts.blockedAt),
    isNull(prompts.deletedAt),
    sql`${prompts.contentHash} = ${prompts.reviewedHash}`,
  ];
  if (!viewer?.nsfwPref) {
    conditions.push(
      sql`greatest(${prompts.nsfwLevel}, coalesce(${prompts.adminNsfwLevel}, 0)) = 0`,
    );
  }

  const [row] = await db
    .select({ value: count() })
    .from(prompts)
    .where(and(...conditions));

  return {
    user: {
      id: user.id,
      username: user.username,
      nickname: user.nickname,
      avatarMediaId: user.avatarMediaId,
      avatarUrl: user.avatarMediaId ? mediaUrls(user.avatarMediaId).url : null,
      website: user.website,
      bio: user.bio,
      createdAt: user.createdAt.toISOString(),
      publicPromptCount: Number(row?.value ?? 0),
    },
  };
}

export async function listUserPublicTags(
  routeKey: string,
  input: { limit: number; viewer: ViewerContext | null },
): Promise<PublicTag[]> {
  const user = await resolveActivePublicUser(routeKey);
  const nsfwAllowed = Boolean(input.viewer?.nsfwPref);
  return userPublicTags(user.id, input.limit, nsfwAllowed);
}

export async function listUserPublicPrompts(
  routeKey: string,
  input: {
    cursor?: string;
    limit: number;
    type?: 'image' | 'video';
    q?: string;
    tags?: string;
    tagMode?: 'any' | 'all';
    sort?: 'newest' | 'popular' | 'random';
    seed?: string;
    viewer: ViewerContext | null;
  },
) {
  const user = await resolveActivePublicUser(routeKey);
  return listPublicPrompts({
    ...input,
    ownerId: user.id,
  });
}
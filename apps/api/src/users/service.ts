import { and, count, eq, isNull, sql } from 'drizzle-orm';
import { normalizeUsername } from '../auth/service';
import { db } from '../db/client';
import { prompts, users } from '../db/schema';
import { AppError } from '../errors';
import { mediaUrls } from '../media/signing';
import { listPublicPrompts, type ViewerContext } from '../prompts/service';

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

export async function getPublicUserProfile(username: string): Promise<{ user: PublicProfileUser }> {
  const user = await getActivePublicUserByUsername(username);
  const userId = user.id;

  const [{ value }] = await db
    .select({ value: count() })
    .from(prompts)
    .where(
      and(
        eq(prompts.ownerId, userId),
        eq(prompts.visibility, 'public'),
        eq(prompts.reviewStatus, 'approved'),
        isNull(prompts.blockedAt),
        isNull(prompts.deletedAt),
        sql`${prompts.contentHash} = ${prompts.reviewedHash}`,
      ),
    );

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
      publicPromptCount: Number(value),
    },
  };
}

export async function resolveLegacyUserUsername(userId: string): Promise<{ username: string }> {
  const [user] = await db
    .select({ username: users.username })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.status, 'active'), isNull(users.deletedAt)))
    .limit(1);
  if (!user) throw new AppError('NOT_FOUND');
  return { username: user.username };
}

export async function listUserPublicPrompts(
  username: string,
  input: {
    cursor?: string;
    limit: number;
    type?: 'image' | 'video';
    sort?: 'newest' | 'popular' | 'random';
    seed?: string;
    viewer: ViewerContext | null;
  },
) {
  const user = await getActivePublicUserByUsername(username);
  return listPublicPrompts({
    ...input,
    ownerId: user.id,
  });
}
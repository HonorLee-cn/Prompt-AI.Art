import { and, desc, eq, gte, inArray, isNull, isNotNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/client';
import {
  favoriteFolders,
  favorites,
  media,
  prompts,
  promptTags,
  promptRevisions,
  reports,
  reviewLogs,
  tags,
  users,
} from '../db/schema';
import { AppError } from '../errors';
import type { MediaRecord } from '../media/service';
import { randomToken } from '../auth/tokens';
import { tagSlug, normalizeTagKey } from '../tags/keys';
import {
  loadPromptTags,
  refreshPromptSearchText,
  refreshPromptSearchTextBatch,
  setPromptTags,
} from '../tags/service';
import { decodeDateCursor, decodeRawCursor, encodeDateCursor, encodeRawCursor } from './cursor';
import { computeContentHash } from './hash';
import { isUuid, makeShortCode, makeSlug } from './ids';
import {
  bindMedia,
  getPromptMediaHashes,
  getPromptMediaIds,
  loadPromptMedia,
  releaseMedia,
} from './media-binding';
import type { AdminEditPromptInput, CreatePromptInput, UpdatePromptInput } from './schemas';
import { canViewPrompt, serializePrompt, type PromptRow, type ViewerContext } from './serializers';
import type { Tx } from './tx';

export interface Actor {
  id: string;
  role: string;
}

export interface PromptPage {
  data: Array<Record<string, unknown>>;
  nextCursor: string | null;
  seed?: string;
}

interface MediaHash {
  kind: string;
  sha256: string;
}

function viewerOf(actor: Actor | null, nsfwPref = false): ViewerContext | null {
  if (!actor) return null;
  return { id: actor.id, role: actor.role, nsfwPref };
}

function cleanText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function primaryLanguage(zh: string | null, en: string | null): string | null {
  if (zh && en) return 'zh';
  if (zh) return 'zh';
  if (en) return 'en';
  return null;
}

async function findPromptRow(identifier: string): Promise<PromptRow> {
  const where = isUuid(identifier)
    ? eq(prompts.id, identifier)
    : or(eq(prompts.slug, identifier), eq(prompts.shortCode, identifier));

  const [row] = await db.select().from(prompts).where(where).limit(1);
  if (!row || row.deletedAt) throw new AppError('NOT_FOUND', 'Prompt not found.');
  return row;
}

async function getOwner(userId: string | null) {
  if (!userId) return null;
  const [row] = await db
    .select({
      id: users.id,
      username: users.username,
      nickname: users.nickname,
      avatarMediaId: users.avatarMediaId,
      website: users.website,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row ?? null;
}

async function getFavoritePromptIds(
  userId: string | null,
  promptIds: string[],
): Promise<Set<string>> {
  if (!userId || promptIds.length === 0) return new Set();
  const rows = await db
    .select({ promptId: favorites.promptId })
    .from(favorites)
    .where(and(eq(favorites.userId, userId), inArray(favorites.promptId, promptIds)));
  return new Set(rows.map((row) => row.promptId));
}

async function serializeMany(
  rows: PromptRow[],
  viewer: ViewerContext | null,
  options: { includeReview?: boolean } = {},
): Promise<Array<Record<string, unknown>>> {
  const ids = rows.map((row) => row.id);
  const mediaMap = await loadPromptMedia(ids);
  const tagMap = await loadPromptTags(ids);
  const ownerIds = [
    ...new Set(rows.map((row) => row.ownerId).filter((id): id is string => Boolean(id))),
  ];
  const owners = ownerIds.length
    ? await db
        .select({
          id: users.id,
          username: users.username,
          nickname: users.nickname,
          avatarMediaId: users.avatarMediaId,
          website: users.website,
        })
        .from(users)
        .where(inArray(users.id, ownerIds))
    : [];
  const ownerMap = new Map(owners.map((owner) => [owner.id, owner]));
  const favoriteSet = await getFavoritePromptIds(viewer?.id ?? null, ids);

  return rows.map((row) =>
    serializePrompt(
      row,
      mediaMap.get(row.id) ?? [],
      row.ownerId ? (ownerMap.get(row.ownerId) ?? null) : null,
      viewer,
      {
        includeReview: options.includeReview ?? false,
        favorited: favoriteSet.has(row.id),
        tags: tagMap.get(row.id) ?? [],
      },
    ),
  );
}

async function loadMediaForInput(
  mediaIds: string[],
  ownerId: string | null,
  actor: Actor | null,
  isAdmin: boolean,
): Promise<MediaRecord[]> {
  if (mediaIds.length === 0) return [];

  const rows = await db.select().from(media).where(inArray(media.id, mediaIds));
  if (rows.length !== mediaIds.length) {
    throw new AppError('MEDIA_INVALID', 'One or more media items were not found.');
  }

  for (const item of rows) {
    if (item.status === 'deleted') {
      throw new AppError('MEDIA_INVALID', 'One or more media items are no longer available.');
    }
    const sameOwner = item.ownerId === ownerId;
    const adminOwned = isAdmin && actor !== null && item.ownerId === actor.id;
    if (!sameOwner && !adminOwned) {
      throw new AppError('MEDIA_INVALID', 'One or more media items belong to another user.');
    }
  }

  return rows;
}

function mediaHashesOf(rows: MediaRecord[]): MediaHash[] {
  return rows.map((row) => ({ kind: row.kind, sha256: row.sha256 }));
}

function snapshotOf(row: PromptRow, mediaHashes: MediaHash[]): Record<string, unknown> {
  return {
    title: row.title,
    titleEn: row.titleEn,
    promptZh: row.promptZh,
    promptEn: row.promptEn,
    negativePrompt: row.negativePrompt,
    negativePromptEn: row.negativePromptEn,
    nsfwLevel: row.nsfwLevel,
    adminNsfwLevel: row.adminNsfwLevel,
    featured: row.featured,
    media: mediaHashes,
  };
}

async function insertRevision(
  tx: Tx,
  input: {
    promptId: string;
    contentHash: string;
    snapshot: Record<string, unknown>;
    editorId: string | null;
  },
): Promise<void> {
  await tx.insert(promptRevisions).values({
    promptId: input.promptId,
    contentHash: input.contentHash,
    snapshot: input.snapshot,
    editorId: input.editorId,
  });
}

async function insertReviewLog(
  tx: Tx,
  input: {
    promptId: string;
    action: string;
    actorId: string | null;
    note?: string | null;
  },
): Promise<void> {
  await tx.insert(reviewLogs).values({
    promptId: input.promptId,
    action: input.action,
    actorId: input.actorId,
    note: input.note ?? null,
  });
}

export async function createPrompt(
  actor: Actor | null,
  input: CreatePromptInput,
): Promise<Record<string, unknown>> {
  const ownerId = actor?.id ?? null;
  const isAdmin = actor?.role === 'admin';
  const mediaRows = await loadMediaForInput(input.mediaIds, ownerId, actor, isAdmin);
  const hash = computeContentHash({
    type: input.type,
    title: cleanText(input.title),
    titleEn: cleanText(input.titleEn),
    promptZh: cleanText(input.promptZh),
    promptEn: cleanText(input.promptEn),
    negativePrompt: cleanText(input.negativePrompt),
    negativePromptEn: cleanText(input.negativePromptEn),
    nsfwLevel: input.nsfwLevel,
    media: mediaHashesOf(mediaRows),
  });

  const externalRef = input.clientRef ? `ext:${input.clientRef}` : null;
  const ownerCondition = ownerId ? eq(prompts.ownerId, ownerId) : isNull(prompts.ownerId);

  if (externalRef) {
    const [existing] = await db
      .select()
      .from(prompts)
      .where(and(eq(prompts.externalRef, externalRef), ownerCondition))
      .limit(1);

    if (existing) {
      if (actor) return detailForRow(existing, actor);
      return {
        id: existing.id,
        slug: existing.slug,
        shortCode: existing.shortCode,
        isPublic: false,
      };
    }
  }

  const [duplicate] = await db
    .select({ id: prompts.id, slug: prompts.slug })
    .from(prompts)
    .where(and(ownerCondition, eq(prompts.contentHash, hash), isNull(prompts.deletedAt)))
    .limit(1);

  if (duplicate) {
    throw new AppError('DUPLICATE_CONTENT', 'This prompt already exists.', {
      promptId: duplicate.id,
      slug: duplicate.slug,
    });
  }

  const shortCode = makeShortCode();
  const slug = makeSlug({
    title: cleanText(input.title) ?? cleanText(input.titleEn),
    promptZh: cleanText(input.promptZh),
    promptEn: cleanText(input.promptEn),
    shortCode,
  });

  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(prompts)
      .values({
        slug,
        shortCode,
        ownerId,
        type: input.type,
        title: cleanText(input.title),
        titleEn: cleanText(input.titleEn),
        promptZh: cleanText(input.promptZh),
        promptEn: cleanText(input.promptEn),
        negativePrompt: cleanText(input.negativePrompt),
        negativePromptEn: cleanText(input.negativePromptEn),
        langPrimary: primaryLanguage(cleanText(input.promptZh), cleanText(input.promptEn)),
        nsfwLevel: input.nsfwLevel,
        visibility: actor ? 'private' : 'public',
        reviewStatus: actor ? 'none' : 'pending',
        externalRef,
        contentHash: hash,
        source: input.source ?? 'web',
        sourceUrl: cleanText(input.sourceUrl),
        sourceSite: cleanText(input.sourceSite),
        credit: cleanText(input.credit),
        meta: input.meta ?? {},
      })
      .returning();

    if (!row) throw new AppError('INTERNAL_ERROR');

    await bindMedia(tx, {
      promptId: row.id,
      mediaIds: input.mediaIds,
      ownerId,
      actorId: actor?.id ?? null,
      isAdmin,
    });

    await setPromptTags(tx, row.id, input.tags ?? [], isAdmin ? 'admin' : 'user');

    await insertRevision(tx, {
      promptId: row.id,
      contentHash: hash,
      snapshot: snapshotOf(row, mediaHashesOf(mediaRows)),
      editorId: actor?.id ?? null,
    });

    return row;
  });

  await refreshPromptSearchText(created.id);

  if (!actor) {
    return {
      id: created.id,
      slug: created.slug,
      shortCode: created.shortCode,
      isPublic: false,
    };
  }

  return getPromptDetail(created.id, actor);
}

async function detailForRow(
  row: PromptRow,
  actor: Actor | null,
  nsfwPref = false,
): Promise<Record<string, unknown>> {
  const viewer = viewerOf(actor, nsfwPref);
  const isAdmin = actor?.role === 'admin';

  if (!isAdmin && !canViewPrompt(row, viewer)) {
    throw new AppError('NOT_FOUND', 'Prompt not found.');
  }

  const mediaMap = await loadPromptMedia([row.id]);
  const tagMap = await loadPromptTags([row.id]);
  const owner = await getOwner(row.ownerId);
  const favoriteSet = await getFavoritePromptIds(actor?.id ?? null, [row.id]);

  return serializePrompt(row, mediaMap.get(row.id) ?? [], owner, viewer, {
    includeReview: Boolean(actor && (isAdmin || actor.id === row.ownerId)),
    includeStorage: isAdmin,
    favorited: favoriteSet.has(row.id),
    tags: tagMap.get(row.id) ?? [],
  });
}

export async function getPromptDetail(
  identifier: string,
  actor: Actor | null,
  nsfwPref = false,
): Promise<Record<string, unknown>> {
  return detailForRow(await findPromptRow(identifier), actor, nsfwPref);
}

async function findAdminPromptRow(identifier: string): Promise<PromptRow> {
  const where = isUuid(identifier)
    ? eq(prompts.id, identifier)
    : or(eq(prompts.slug, identifier), eq(prompts.shortCode, identifier));

  const [row] = await db.select().from(prompts).where(where).limit(1);
  if (!row) throw new AppError('NOT_FOUND', 'Prompt not found.');
  return row;
}

export async function getAdminPrompt(identifier: string): Promise<Record<string, unknown>> {
  const row = await findAdminPromptRow(identifier);
  return detailForRow(row, { id: '', role: 'admin' });
}

export async function listAdminPrompts(
  actor: Actor,
  input: {
    cursor?: string;
    limit: number;
    q?: string;
    status?: 'pending' | 'public' | 'private' | 'blocked' | 'deleted' | 'all';
    type?: 'image' | 'video';
    tags?: string;
  },
): Promise<PromptPage> {
  const cursor = decodeDateCursor(input.cursor);
  const conditions: SQL[] = [];

  switch (input.status) {
    case 'pending':
      conditions.push(eq(prompts.reviewStatus, 'pending'), isNull(prompts.deletedAt));
      break;
    case 'public':
      conditions.push(
        eq(prompts.visibility, 'public'),
        eq(prompts.reviewStatus, 'approved'),
        isNull(prompts.blockedAt),
        isNull(prompts.deletedAt),
        sql`${prompts.contentHash} = ${prompts.reviewedHash}`,
      );
      break;
    case 'private':
      conditions.push(eq(prompts.visibility, 'private'), isNull(prompts.deletedAt));
      break;
    case 'blocked':
      conditions.push(isNotNull(prompts.blockedAt));
      break;
    case 'deleted':
      conditions.push(isNotNull(prompts.deletedAt));
      break;
    case 'all':
      break;
    default:
      conditions.push(isNull(prompts.deletedAt));
  }

  if (input.type) conditions.push(eq(prompts.type, input.type));
  if (input.q?.trim()) {
    conditions.push(sql`${prompts.searchText} ilike ${`%${normalizeTagKey(input.q)}%`}`);
  }
  if (input.tags?.trim()) {
    const slugs = [
      ...new Set(
        input.tags
          .split(',')
          .map((value) => tagSlug(value.trim()))
          .filter((value) => value.length > 0),
      ),
    ];
    if (slugs.length > 0) {
      conditions.push(inArray(prompts.id, tagFilterSubquery(slugs)));
    }
  }
  if (cursor) {
    const pageCondition = or(
      lt(prompts.createdAt, cursor.date),
      and(eq(prompts.createdAt, cursor.date), lt(prompts.id, cursor.id)),
    );
    if (pageCondition) conditions.push(pageCondition);
  }

  const rows = await db
    .select()
    .from(prompts)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(prompts.createdAt), desc(prompts.id))
    .limit(input.limit + 1);

  const hasMore = rows.length > input.limit;
  const pageRows = hasMore ? rows.slice(0, input.limit) : rows;
  const last = pageRows[pageRows.length - 1];

  return {
    data: await serializeMany(
      pageRows,
      { id: actor.id, role: 'admin', nsfwPref: true },
      { includeReview: true },
    ),
    nextCursor: hasMore && last ? encodeDateCursor(last.createdAt, last.id) : null,
  };
}

export async function adminDeletePrompt(
  actor: Actor,
  promptId: string,
): Promise<Record<string, unknown>> {
  const row = await findAdminPromptRow(promptId);
  if (!row.deletedAt) {
    await db.transaction(async (tx) => {
      await tx
        .update(prompts)
        .set({ deletedAt: new Date(), visibility: 'private', publishedAt: null })
        .where(eq(prompts.id, row.id));
      await insertReviewLog(tx, {
        promptId: row.id,
        action: 'admin_delete',
        actorId: actor.id,
      });
    });
  }
  return getAdminPrompt(row.id);
}

export async function adminRestorePrompt(
  actor: Actor,
  promptId: string,
): Promise<Record<string, unknown>> {
  const row = await findAdminPromptRow(promptId);
  if (row.deletedAt) {
    await db.transaction(async (tx) => {
      await tx
        .update(prompts)
        .set({ deletedAt: null, visibility: 'private', publishedAt: null })
        .where(eq(prompts.id, row.id));
      await insertReviewLog(tx, {
        promptId: row.id,
        action: 'admin_restore',
        actorId: actor.id,
      });
    });
  }
  return getAdminPrompt(row.id);
}

function tagFilterSubquery(slugs: string[]) {
  return db
    .select({ id: promptTags.promptId })
    .from(promptTags)
    .innerJoin(tags, eq(promptTags.tagId, tags.id))
    .where(and(inArray(tags.slug, slugs), eq(tags.status, 'active')));
}

export async function listPublicPrompts(input: {
  cursor?: string;
  limit: number;
  type?: 'image' | 'video';
  viewer: ViewerContext | null;
  ownerId?: string;
  q?: string;
  tags?: string;
  tagMode?: 'any' | 'all';
  sort?: 'newest' | 'popular' | 'random';
  seed?: string;
}): Promise<PromptPage> {
  // Admin accounts must still honor the public NSFW preference when browsing
  // public galleries/profiles; moderation surfaces use separate queries.
  const nsfwAllowed = Boolean(input.viewer?.nsfwPref);

  const conditions: SQL[] = [
    eq(prompts.visibility, 'public'),
    eq(prompts.reviewStatus, 'approved'),
    isNull(prompts.blockedAt),
    isNull(prompts.deletedAt),
    sql`${prompts.contentHash} = ${prompts.reviewedHash}`,
  ];

  if (input.type) conditions.push(eq(prompts.type, input.type));
  if (input.ownerId) conditions.push(eq(prompts.ownerId, input.ownerId));
  if (!nsfwAllowed) {
    conditions.push(
      sql`greatest(${prompts.nsfwLevel}, coalesce(${prompts.adminNsfwLevel}, 0)) = 0`,
    );
  }

  if (input.q?.trim()) {
    const like = `%${normalizeTagKey(input.q)}%`;
    conditions.push(sql`${prompts.searchText} ilike ${like}`);
  }

  if (input.tags?.trim()) {
    const slugs = [
      ...new Set(
        input.tags
          .split(',')
          .map((value) => tagSlug(value.trim()))
          .filter((value) => value.length > 0),
      ),
    ];

    if (slugs.length > 0) {
      if ((input.tagMode ?? 'any') === 'all') {
        for (const slug of slugs) {
          conditions.push(inArray(prompts.id, tagFilterSubquery([slug])));
        }
      } else {
        conditions.push(inArray(prompts.id, tagFilterSubquery(slugs)));
      }
    }
  }

  const sort = input.sort ?? 'newest';

  if (sort === 'random') {
    const seed = input.seed ?? randomToken(6);
    const randomKey = sql<string>`md5(${prompts.id}::text || ${seed})`;

    if (input.cursor) {
      const cursor = decodeRawCursor(input.cursor);
      const hash = typeof cursor['h'] === 'string' ? cursor['h'] : '';
      const id = typeof cursor['i'] === 'string' ? cursor['i'] : '';
      if (!hash || !isUuid(id)) throw new AppError('VALIDATION_FAILED', 'Invalid cursor.');

      const pageCondition = or(lt(randomKey, hash), and(eq(randomKey, hash), lt(prompts.id, id)));
      if (pageCondition) conditions.push(pageCondition);
    }

    const rows = await db
      .select({ prompt: prompts, randomKey })
      .from(prompts)
      .where(and(...conditions))
      .orderBy(desc(randomKey), desc(prompts.id))
      .limit(input.limit + 1);

    const hasMore = rows.length > input.limit;
    const pageRows = hasMore ? rows.slice(0, input.limit) : rows;
    const last = pageRows[pageRows.length - 1];

    return {
      data: await serializeMany(
        pageRows.map((row) => row.prompt),
        input.viewer,
      ),
      nextCursor:
        hasMore && last ? encodeRawCursor({ h: last.randomKey, i: last.prompt.id }) : null,
      seed,
    };
  }

  if (sort === 'popular') {
    if (input.cursor) {
      const cursor = decodeRawCursor(input.cursor);
      const favoriteCount = Number(cursor['f']);
      const date = typeof cursor['t'] === 'string' ? new Date(cursor['t']) : new Date(NaN);
      const id = typeof cursor['i'] === 'string' ? cursor['i'] : '';

      if (!Number.isFinite(favoriteCount) || Number.isNaN(date.getTime()) || !isUuid(id)) {
        throw new AppError('VALIDATION_FAILED', 'Invalid cursor.');
      }

      const pageCondition = or(
        lt(prompts.favoritesCount, favoriteCount),
        and(eq(prompts.favoritesCount, favoriteCount), lt(prompts.publishedAt, date)),
        and(
          eq(prompts.favoritesCount, favoriteCount),
          eq(prompts.publishedAt, date),
          lt(prompts.id, id),
        ),
      );
      if (pageCondition) conditions.push(pageCondition);
    }

    const rows = await db
      .select({ prompt: prompts })
      .from(prompts)
      .where(and(...conditions))
      .orderBy(desc(prompts.favoritesCount), desc(prompts.publishedAt), desc(prompts.id))
      .limit(input.limit + 1);

    const hasMore = rows.length > input.limit;
    const pageRows = hasMore ? rows.slice(0, input.limit) : rows;
    const last = pageRows[pageRows.length - 1];

    return {
      data: await serializeMany(
        pageRows.map((row) => row.prompt),
        input.viewer,
      ),
      nextCursor:
        hasMore && last?.prompt.publishedAt
          ? encodeRawCursor({
              f: last.prompt.favoritesCount,
              t: last.prompt.publishedAt.toISOString(),
              i: last.prompt.id,
            })
          : null,
    };
  }

  if (input.cursor) {
    const cursor = decodeDateCursor(input.cursor);
    const pageCondition = cursor
      ? or(
          lt(prompts.publishedAt, cursor.date),
          and(eq(prompts.publishedAt, cursor.date), lt(prompts.id, cursor.id)),
        )
      : undefined;
    if (pageCondition) conditions.push(pageCondition);
  }

  const rows = await db
    .select()
    .from(prompts)
    .where(and(...conditions))
    .orderBy(desc(prompts.publishedAt), desc(prompts.id))
    .limit(input.limit + 1);

  const hasMore = rows.length > input.limit;
  const pageRows = hasMore ? rows.slice(0, input.limit) : rows;
  const last = pageRows[pageRows.length - 1];

  return {
    data: await serializeMany(pageRows, input.viewer),
    nextCursor: hasMore && last?.publishedAt ? encodeDateCursor(last.publishedAt, last.id) : null,
  };
}

export async function listUserPrompts(
  userId: string,
  input: {
    cursor?: string;
    limit: number;
    status?: string;
    type?: 'image' | 'video';
    q?: string;
    tags?: string;
    nsfw?: boolean;
  },
): Promise<PromptPage> {
  const cursor = decodeDateCursor(input.cursor);
  const conditions = [eq(prompts.ownerId, userId), isNull(prompts.deletedAt)];

  if (input.type) conditions.push(eq(prompts.type, input.type));
  if (input.q?.trim()) {
    conditions.push(sql`${prompts.searchText} ilike ${`%${normalizeTagKey(input.q)}%`}`);
  }
  if (input.tags?.trim()) {
    const slugs = [
      ...new Set(
        input.tags
          .split(',')
          .map((value) => tagSlug(value.trim()))
          .filter((value) => value.length > 0),
      ),
    ];
    if (slugs.length > 0) {
      conditions.push(inArray(prompts.id, tagFilterSubquery(slugs)));
    }
  }
  if (input.status === 'pending') conditions.push(eq(prompts.reviewStatus, 'pending'));
  if (input.status === 'approved') conditions.push(eq(prompts.reviewStatus, 'approved'));
  if (input.status === 'public') conditions.push(eq(prompts.visibility, 'public'));
  if (input.status === 'private') conditions.push(eq(prompts.visibility, 'private'));
  if (input.nsfw === false) {
    conditions.push(
      sql`greatest(${prompts.nsfwLevel}, coalesce(${prompts.adminNsfwLevel}, 0)) = 0`,
    );
  }

  if (cursor) {
    const pageCondition = or(
      lt(prompts.createdAt, cursor.date),
      and(eq(prompts.createdAt, cursor.date), lt(prompts.id, cursor.id)),
    );
    if (pageCondition) conditions.push(pageCondition);
  }

  const rows = await db
    .select()
    .from(prompts)
    .where(and(...conditions))
    .orderBy(desc(prompts.createdAt), desc(prompts.id))
    .limit(input.limit + 1);

  const hasMore = rows.length > input.limit;
  const pageRows = hasMore ? rows.slice(0, input.limit) : rows;
  const last = pageRows[pageRows.length - 1];

  return {
    data: await serializeMany(pageRows, viewerOf({ id: userId, role: 'user' }), {
      includeReview: true,
    }),
    nextCursor: hasMore && last ? encodeDateCursor(last.createdAt, last.id) : null,
  };
}

export async function updatePrompt(
  actor: Actor,
  promptId: string,
  input: UpdatePromptInput & Partial<AdminEditPromptInput>,
): Promise<Record<string, unknown>> {
  const row = await findPromptRow(promptId);
  const isAdmin = actor.role === 'admin';
  if (!isAdmin && row.ownerId !== actor.id) throw new AppError('FORBIDDEN');

  const newMediaIds =
    input.mediaIds !== undefined ? input.mediaIds : await getPromptMediaIds(row.id);
  const mediaRows =
    input.mediaIds !== undefined
      ? await loadMediaForInput(newMediaIds, row.ownerId, actor, isAdmin)
      : null;
  const mediaHashes = mediaRows ? mediaHashesOf(mediaRows) : await getPromptMediaHashes(row.id);

  const title = input.title !== undefined ? cleanText(input.title) : row.title;
  const titleEn = input.titleEn !== undefined ? cleanText(input.titleEn) : row.titleEn;
  const promptZh = input.promptZh !== undefined ? cleanText(input.promptZh) : row.promptZh;
  const promptEn = input.promptEn !== undefined ? cleanText(input.promptEn) : row.promptEn;
  const negativePrompt =
    input.negativePrompt !== undefined ? cleanText(input.negativePrompt) : row.negativePrompt;
  const negativePromptEn =
    input.negativePromptEn !== undefined
      ? cleanText(input.negativePromptEn)
      : row.negativePromptEn;
  const nsfwLevel = input.nsfwLevel ?? row.nsfwLevel;
  const adminNsfwLevel =
    input.adminNsfwLevel !== undefined ? input.adminNsfwLevel : row.adminNsfwLevel;
  const featured = input.featured ?? row.featured;

  const hash = computeContentHash({
    type: row.type,
    title,
    titleEn,
    promptZh,
    promptEn,
    negativePrompt,
    negativePromptEn,
    nsfwLevel,
    media: mediaHashes,
  });

  const hashChanged = hash !== row.contentHash;
  const wasSubmitted =
    row.visibility === 'public' ||
    row.reviewStatus === 'pending' ||
    row.reviewStatus === 'approved';
  const shouldRepublish = Boolean(isAdmin && input.publish && !row.blockedAt);
  const shouldReturnPending = hashChanged && wasSubmitted && !shouldRepublish;

  const updated = await db.transaction(async (tx) => {
    const [next] = await tx
      .update(prompts)
      .set({
        title,
        titleEn,
        promptZh,
        promptEn,
        negativePrompt,
        negativePromptEn,
        langPrimary: primaryLanguage(promptZh, promptEn),
        nsfwLevel,
        adminNsfwLevel,
        featured,
        contentHash: hash,
        meta: input.meta ?? row.meta,
        sourceUrl: input.sourceUrl !== undefined ? cleanText(input.sourceUrl) : row.sourceUrl,
        sourceSite: input.sourceSite !== undefined ? cleanText(input.sourceSite) : row.sourceSite,
        credit: input.credit !== undefined ? cleanText(input.credit) : row.credit,
        visibility: shouldRepublish ? 'public' : shouldReturnPending ? 'private' : row.visibility,
        reviewStatus: shouldRepublish
          ? 'approved'
          : shouldReturnPending
            ? 'pending'
            : row.reviewStatus,
        reviewedHash: shouldRepublish ? hash : row.reviewedHash,
        reviewedBy: shouldRepublish ? actor.id : row.reviewedBy,
        reviewedAt: shouldRepublish ? new Date() : row.reviewedAt,
        publishedAt: shouldRepublish ? new Date() : shouldReturnPending ? null : row.publishedAt,
        reviewNote: input.reviewNote !== undefined ? input.reviewNote : row.reviewNote,
        updatedAt: new Date(),
      })
      .where(eq(prompts.id, row.id))
      .returning();

    if (!next) throw new AppError('INTERNAL_ERROR');

    if (input.mediaIds !== undefined) {
      const oldIds = await getPromptMediaIds(row.id);
      await releaseMedia(tx, row.id, oldIds);
      await bindMedia(tx, {
        promptId: row.id,
        mediaIds: newMediaIds,
        ownerId: row.ownerId,
        actorId: actor.id,
        isAdmin,
      });
    }

    if (input.tags !== undefined) {
      await setPromptTags(tx, row.id, input.tags, isAdmin ? 'admin' : 'user');
    }

    await insertRevision(tx, {
      promptId: row.id,
      contentHash: hash,
      snapshot: snapshotOf(next, mediaHashes),
      editorId: actor.id,
    });

    if (shouldRepublish) {
      await insertReviewLog(tx, {
        promptId: row.id,
        action: 'approve',
        actorId: actor.id,
        note: input.reviewNote ?? null,
      });
    } else if (shouldReturnPending && !isAdmin) {
      await insertReviewLog(tx, {
        promptId: row.id,
        action: 'submit',
        actorId: actor.id,
        note: 'Auto-resubmitted after edit.',
      });
    } else if (isAdmin) {
      await insertReviewLog(tx, {
        promptId: row.id,
        action: 'admin_edit',
        actorId: actor.id,
        note: input.reviewNote ?? null,
      });
    }

    return next;
  });

  await refreshPromptSearchText(updated.id);
  return getPromptDetail(updated.id, actor);
}

export async function publishPrompt(
  actor: Actor,
  promptId: string,
): Promise<Record<string, unknown>> {
  const row = await findPromptRow(promptId);
  if (row.ownerId !== actor.id && actor.role !== 'admin') throw new AppError('FORBIDDEN');
  if (row.blockedAt) throw new AppError('FORBIDDEN', 'This prompt has been blocked.');

  await db.transaction(async (tx) => {
    if (
      row.reviewStatus === 'approved' &&
      row.reviewedHash !== null &&
      row.reviewedHash === row.contentHash
    ) {
      await tx
        .update(prompts)
        .set({ visibility: 'public', publishedAt: row.publishedAt ?? new Date() })
        .where(eq(prompts.id, row.id));
      await insertReviewLog(tx, {
        promptId: row.id,
        action: 'publish',
        actorId: actor.id,
      });
      return;
    }

    await tx
      .update(prompts)
      .set({ visibility: 'public', reviewStatus: 'pending', publishedAt: null })
      .where(eq(prompts.id, row.id));
    await insertReviewLog(tx, {
      promptId: row.id,
      action: 'submit',
      actorId: actor.id,
    });
  });

  return getPromptDetail(row.id, actor);
}

export interface AdminBatchUpdateResult {
  updated: number;
  skipped: number;
}

export async function adminBatchUpdatePrompts(
  actor: Actor,
  input: {
    ids: string[];
    visibility?: 'public' | 'private';
    nsfwLevel?: number;
    ownerId?: string | null;
  },
): Promise<AdminBatchUpdateResult> {
  if (input.ownerId) {
    const [owner] = await db
      .select({ id: users.id, role: users.role, status: users.status })
      .from(users)
      .where(eq(users.id, input.ownerId))
      .limit(1);
    if (!owner || owner.role === 'system' || owner.status !== 'active') {
      throw new AppError('VALIDATION_FAILED', 'Target user is not an active account.', {
        field: 'ownerId',
      });
    }
  }

  const rows = await db.select().from(prompts).where(inArray(prompts.id, input.ids));
  const byId = new Map(rows.map((row) => [row.id, row]));
  const updatedIds: string[] = [];
  let skipped = 0;
  const now = new Date();

  await db.transaction(async (tx) => {
    for (const id of input.ids) {
      const row = byId.get(id);
      if (!row || row.deletedAt) {
        skipped += 1;
        continue;
      }
      if (input.visibility === 'public' && row.blockedAt) {
        skipped += 1;
        continue;
      }

      const changes: Partial<typeof prompts.$inferInsert> = { updatedAt: now };
      if (input.visibility === 'public') {
        changes.visibility = 'public';
        changes.reviewStatus = 'approved';
        changes.reviewedHash = row.contentHash;
        changes.reviewedBy = actor.id;
        changes.reviewedAt = now;
        changes.publishedAt = now;
      } else if (input.visibility === 'private') {
        changes.visibility = 'private';
        changes.publishedAt = null;
        if (row.reviewStatus === 'pending') changes.reviewStatus = 'none';
      }
      if (input.nsfwLevel !== undefined) {
        changes.nsfwLevel = input.nsfwLevel;
        changes.adminNsfwLevel = null;
      }
      if (input.ownerId !== undefined) changes.ownerId = input.ownerId;

      await tx.update(prompts).set(changes).where(eq(prompts.id, id));

      if (input.visibility) {
        await insertReviewLog(tx, {
          promptId: id,
          action: input.visibility === 'public' ? 'approve' : 'unpublish',
          actorId: actor.id,
          note: '批量设置',
        });
      }
      updatedIds.push(id);
    }
  });

  if (input.ownerId !== undefined && updatedIds.length > 0) {
    const mediaIds = new Set<string>();
    for (const promptId of updatedIds) {
      for (const mediaId of await getPromptMediaIds(promptId)) mediaIds.add(mediaId);
    }
    if (mediaIds.size > 0) {
      await db
        .update(media)
        .set({ ownerId: input.ownerId })
        .where(inArray(media.id, [...mediaIds]));
    }
  }

  if (updatedIds.length > 0) await refreshPromptSearchTextBatch(updatedIds);

  return { updated: updatedIds.length, skipped };
}

export async function unpublishPrompt(
  actor: Actor,
  promptId: string,
): Promise<Record<string, unknown>> {
  const row = await findPromptRow(promptId);
  if (row.ownerId !== actor.id && actor.role !== 'admin') throw new AppError('FORBIDDEN');

  await db.transaction(async (tx) => {
    await tx
      .update(prompts)
      .set({
        visibility: 'private',
        reviewStatus: row.reviewStatus === 'pending' ? 'none' : row.reviewStatus,
        publishedAt: null,
      })
      .where(eq(prompts.id, row.id));
    await insertReviewLog(tx, {
      promptId: row.id,
      action: 'unpublish',
      actorId: actor.id,
    });
  });

  return getPromptDetail(row.id, actor);
}

export async function adminPublishPrompt(
  actor: Actor,
  promptId: string,
  note?: string,
): Promise<Record<string, unknown>> {
  const row = await findPromptRow(promptId);
  if (row.blockedAt) throw new AppError('FORBIDDEN', 'Unblock this prompt first.');

  await db.transaction(async (tx) => {
    await tx
      .update(prompts)
      .set({
        visibility: 'public',
        reviewStatus: 'approved',
        reviewedHash: row.contentHash,
        reviewedBy: actor.id,
        reviewedAt: new Date(),
        publishedAt: new Date(),
        reviewNote: note ?? row.reviewNote,
      })
      .where(eq(prompts.id, row.id));
    await insertReviewLog(tx, {
      promptId: row.id,
      action: 'approve',
      actorId: actor.id,
      note: note ?? null,
    });
  });

  return getPromptDetail(row.id, actor);
}

export async function blockPrompt(
  actor: Actor,
  promptId: string,
  reason: string,
): Promise<Record<string, unknown>> {
  const row = await findPromptRow(promptId);

  await db.transaction(async (tx) => {
    await tx
      .update(prompts)
      .set({ blockedAt: new Date(), blockedReason: reason, publishedAt: null })
      .where(eq(prompts.id, row.id));
    await insertReviewLog(tx, {
      promptId: row.id,
      action: 'block',
      actorId: actor.id,
      note: reason,
    });
  });

  return getPromptDetail(row.id, actor);
}

export async function unblockPrompt(
  actor: Actor,
  promptId: string,
): Promise<Record<string, unknown>> {
  const row = await findPromptRow(promptId);

  await db.transaction(async (tx) => {
    const canRestore =
      row.reviewStatus === 'approved' &&
      row.reviewedHash !== null &&
      row.reviewedHash === row.contentHash;

    await tx
      .update(prompts)
      .set({
        blockedAt: null,
        blockedReason: null,
        visibility: canRestore ? 'public' : 'private',
        publishedAt: canRestore ? new Date() : null,
      })
      .where(eq(prompts.id, row.id));
    await insertReviewLog(tx, {
      promptId: row.id,
      action: 'unblock',
      actorId: actor.id,
    });
  });

  return getPromptDetail(row.id, actor);
}

export async function deletePrompt(actor: Actor, promptId: string): Promise<void> {
  const row = await findPromptRow(promptId);
  if (row.ownerId !== actor.id && actor.role !== 'admin') throw new AppError('FORBIDDEN');

  await db.transaction(async (tx) => {
    const ids = await getPromptMediaIds(row.id);
    await releaseMedia(tx, row.id, ids);
    await tx
      .update(prompts)
      .set({ deletedAt: new Date(), visibility: 'private', publishedAt: null })
      .where(eq(prompts.id, row.id));
    await insertReviewLog(tx, {
      promptId: row.id,
      action: 'delete',
      actorId: actor.id,
    });
  });
}

export async function listPromptRevisions(
  actor: Actor,
  promptId: string,
): Promise<Array<Record<string, unknown>>> {
  const row = await findPromptRow(promptId);
  if (row.ownerId !== actor.id && actor.role !== 'admin') throw new AppError('FORBIDDEN');

  const rows = await db
    .select()
    .from(promptRevisions)
    .where(eq(promptRevisions.promptId, row.id))
    .orderBy(desc(promptRevisions.createdAt))
    .limit(50);

  return rows.map((revision) => ({
    id: revision.id,
    contentHash: revision.contentHash,
    snapshot: revision.snapshot,
    editorId: revision.editorId,
    createdAt: revision.createdAt,
  }));
}

/* ------------------------------ favorites ------------------------------ */

export async function addFavorite(
  userId: string,
  promptId: string,
  folderId?: string | null,
): Promise<void> {
  const row = await findPromptRow(promptId);
  const viewer = viewerOf({ id: userId, role: 'user' });
  if (!canViewPrompt(row, viewer)) throw new AppError('NOT_FOUND', 'Prompt not found.');

  if (folderId) {
    const [folder] = await db
      .select({ id: favoriteFolders.id })
      .from(favoriteFolders)
      .where(and(eq(favoriteFolders.id, folderId), eq(favoriteFolders.userId, userId)))
      .limit(1);
    if (!folder) throw new AppError('NOT_FOUND', 'Folder not found.');
  }

  await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(favorites)
      .values({ userId, promptId, folderId: folderId ?? null })
      .onConflictDoNothing()
      .returning({ userId: favorites.userId });

    if (inserted.length > 0) {
      await tx
        .update(prompts)
        .set({ favoritesCount: sql`${prompts.favoritesCount} + 1` })
        .where(eq(prompts.id, promptId));
    }
  });
}

export async function removeFavorite(userId: string, promptId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const removed = await tx
      .delete(favorites)
      .where(and(eq(favorites.userId, userId), eq(favorites.promptId, promptId)))
      .returning({ userId: favorites.userId });

    if (removed.length > 0) {
      await tx
        .update(prompts)
        .set({ favoritesCount: sql`greatest(${prompts.favoritesCount} - 1, 0)` })
        .where(eq(prompts.id, promptId));
    }
  });
}

export async function listFavorites(
  userId: string,
  input: { cursor?: string; limit: number; folderId?: string },
): Promise<PromptPage> {
  const cursor = decodeDateCursor(input.cursor);
  const conditions = [eq(favorites.userId, userId), isNull(prompts.deletedAt)];
  if (input.folderId) conditions.push(eq(favorites.folderId, input.folderId));

  if (cursor) {
    const pageCondition = or(
      lt(favorites.createdAt, cursor.date),
      and(eq(favorites.createdAt, cursor.date), lt(favorites.promptId, cursor.id)),
    );
    if (pageCondition) conditions.push(pageCondition);
  }

  const rows = await db
    .select({
      prompt: prompts,
      favoritedAt: favorites.createdAt,
      folderId: favorites.folderId,
    })
    .from(favorites)
    .innerJoin(prompts, eq(favorites.promptId, prompts.id))
    .where(and(...conditions))
    .orderBy(desc(favorites.createdAt), desc(favorites.promptId))
    .limit(input.limit + 1);

  const hasMore = rows.length > input.limit;
  const pageRows = hasMore ? rows.slice(0, input.limit) : rows;
  const last = pageRows[pageRows.length - 1];
  const serialized = await serializeMany(
    pageRows.map((row) => row.prompt),
    viewerOf({ id: userId, role: 'user' }),
  );
  const folderMap = new Map(pageRows.map((row) => [row.prompt.id, row.folderId]));

  return {
    data: serialized.map((item) => ({
      ...item,
      favoriteFolderId: folderMap.get(String(item['id'])) ?? null,
    })),
    nextCursor: hasMore && last ? encodeDateCursor(last.favoritedAt, last.prompt.id) : null,
  };
}

export async function listFolders(userId: string): Promise<Array<Record<string, unknown>>> {
  const folders = await db
    .select()
    .from(favoriteFolders)
    .where(eq(favoriteFolders.userId, userId))
    .orderBy(favoriteFolders.sort, favoriteFolders.createdAt);

  const counts = await db
    .select({
      folderId: favorites.folderId,
      count: sql<number>`count(*)::int`,
    })
    .from(favorites)
    .where(eq(favorites.userId, userId))
    .groupBy(favorites.folderId);

  const countMap = new Map(counts.map((row) => [row.folderId, row.count]));

  return folders.map((folder) => ({
    id: folder.id,
    name: folder.name,
    sort: folder.sort,
    count: countMap.get(folder.id) ?? 0,
    createdAt: folder.createdAt,
  }));
}

export async function createFolder(
  userId: string,
  name: string,
  sort: number,
): Promise<Record<string, unknown>> {
  const [row] = await db.insert(favoriteFolders).values({ userId, name, sort }).returning();
  if (!row) throw new AppError('INTERNAL_ERROR');

  return { id: row.id, name: row.name, sort: row.sort, count: 0, createdAt: row.createdAt };
}

export async function updateFolder(
  userId: string,
  folderId: string,
  input: { name?: string; sort?: number },
): Promise<Record<string, unknown>> {
  const [row] = await db
    .update(favoriteFolders)
    .set({ name: input.name, sort: input.sort })
    .where(and(eq(favoriteFolders.id, folderId), eq(favoriteFolders.userId, userId)))
    .returning();

  if (!row) throw new AppError('NOT_FOUND', 'Folder not found.');
  return { id: row.id, name: row.name, sort: row.sort, createdAt: row.createdAt };
}

export async function deleteFolder(userId: string, folderId: string): Promise<void> {
  const deleted = await db
    .delete(favoriteFolders)
    .where(and(eq(favoriteFolders.id, folderId), eq(favoriteFolders.userId, userId)))
    .returning({ id: favoriteFolders.id });

  if (deleted.length === 0) throw new AppError('NOT_FOUND', 'Folder not found.');
}

export async function deletePrompts(actor: Actor, promptIds: string[]): Promise<number> {
  let deleted = 0;
  for (const promptId of [...new Set(promptIds)]) {
    await deletePrompt(actor, promptId);
    deleted += 1;
  }
  return deleted;
}

export async function moveFavorite(
  userId: string,
  promptId: string,
  folderId: string | null,
): Promise<void> {
  if (folderId) {
    const [folder] = await db
      .select({ id: favoriteFolders.id })
      .from(favoriteFolders)
      .where(and(eq(favoriteFolders.id, folderId), eq(favoriteFolders.userId, userId)))
      .limit(1);
    if (!folder) throw new AppError('NOT_FOUND', 'Folder not found.');
  }

  const updated = await db
    .update(favorites)
    .set({ folderId })
    .where(and(eq(favorites.userId, userId), eq(favorites.promptId, promptId)))
    .returning({ promptId: favorites.promptId });

  if (updated.length === 0) throw new AppError('NOT_FOUND', 'Favorite not found.');
}

/* ------------------------------- reports ------------------------------- */

export async function reportPrompt(
  actor: Actor | null,
  promptId: string,
  reason: string,
  detail?: string,
): Promise<void> {
  const row = await findPromptRow(promptId);
  if (!canViewPrompt(row, viewerOf(actor))) {
    throw new AppError('NOT_FOUND', 'Prompt not found.');
  }

  await db.insert(reports).values({
    promptId: row.id,
    reporterId: actor?.id ?? null,
    reason,
    detail: detail ?? null,
  });
}

export async function listOpenReports(): Promise<Array<Record<string, unknown>>> {
  const rows = await db
    .select({
      report: reports,
      promptId: prompts.id,
      slug: prompts.slug,
      title: prompts.title,
      nsfwLevel: prompts.nsfwLevel,
      adminNsfwLevel: prompts.adminNsfwLevel,
    })
    .from(reports)
    .innerJoin(prompts, eq(reports.promptId, prompts.id))
    .where(eq(reports.status, 'open'))
    .orderBy(desc(reports.createdAt))
    .limit(100);

  return rows.map((row) => ({
    id: row.report.id,
    promptId: row.promptId,
    promptSlug: row.slug,
    promptTitle: row.title,
    nsfwLevel: Math.max(row.nsfwLevel, row.adminNsfwLevel ?? 0),
    reason: row.report.reason,
    detail: row.report.detail,
    status: row.report.status,
    reporterId: row.report.reporterId,
    createdAt: row.report.createdAt,
  }));
}

export async function resolveReport(
  actor: Actor,
  reportId: string,
  action: 'resolve' | 'dismiss',
): Promise<void> {
  const status = action === 'resolve' ? 'resolved' : 'dismissed';
  const updated = await db
    .update(reports)
    .set({ status, handledBy: actor.id, handledAt: new Date() })
    .where(and(eq(reports.id, reportId), eq(reports.status, 'open')))
    .returning({ id: reports.id });

  if (updated.length === 0) throw new AppError('NOT_FOUND', 'Report not found.');
}

/* -------------------------------- admin -------------------------------- */

export async function listAdminQueue(): Promise<{
  pending: Array<Record<string, unknown>>;
  reports: Array<Record<string, unknown>>;
}> {
  const pendingRows = await db
    .select()
    .from(prompts)
    .where(and(eq(prompts.reviewStatus, 'pending'), isNull(prompts.deletedAt)))
    .orderBy(prompts.createdAt)
    .limit(100);

  return {
    pending: await serializeMany(pendingRows, null, { includeReview: true }),
    reports: await listOpenReports(),
  };
}

export async function adminStats(): Promise<Record<string, number>> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [pending] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(prompts)
    .where(and(eq(prompts.reviewStatus, 'pending'), isNull(prompts.deletedAt)));

  const [openReports] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(reports)
    .where(eq(reports.status, 'open'));

  const [createdToday] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(prompts)
    .where(and(gte(prompts.createdAt, startOfDay), isNull(prompts.deletedAt)));

  const [publicCount] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(prompts)
    .where(
      and(
        eq(prompts.visibility, 'public'),
        eq(prompts.reviewStatus, 'approved'),
        isNull(prompts.blockedAt),
        isNull(prompts.deletedAt),
      ),
    );

  return {
    pending: pending?.value ?? 0,
    openReports: openReports?.value ?? 0,
    createdToday: createdToday?.value ?? 0,
    public: publicCount?.value ?? 0,
  };
}

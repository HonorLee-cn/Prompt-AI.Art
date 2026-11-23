import { createHash } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/client';
import { promptTags, prompts, tagAliases, tags, users } from '../db/schema';
import { AppError } from '../errors';
import type { Tx } from '../prompts/tx';
import { normalizeTagKey, parseTagNames, tagSlug } from './keys';

export type TagRecord = typeof tags.$inferSelect;

export interface PublicTag {
  id: string;
  slug: string;
  nameZh: string;
  nameEn: string | null;
  category: string | null;
  status: 'active' | 'hidden';
  usageCount: number;
}

export function publicTag(tag: TagRecord): PublicTag {
  return {
    id: tag.id,
    slug: tag.slug,
    nameZh: tag.nameZh,
    nameEn: tag.nameEn,
    category: tag.category,
    status: tag.status === 'hidden' ? 'hidden' : 'active',
    usageCount: tag.usageCount,
  };
}

async function findTagByKey(tx: Tx, name: string): Promise<TagRecord | null> {
  const key = normalizeTagKey(name);
  const slug = tagSlug(name);

  const [row] = await tx
    .select()
    .from(tags)
    .where(
      or(
        eq(tags.slug, slug),
        sql`lower(${tags.nameZh}) = ${key}`,
        sql`lower(coalesce(${tags.nameEn}, '')) = ${key}`,
      ),
    )
    .limit(1);

  if (row) return row;

  const [alias] = await tx
    .select({ tagId: tagAliases.tagId })
    .from(tagAliases)
    .where(eq(tagAliases.alias, key))
    .limit(1);

  if (!alias) return null;

  const [aliased] = await tx.select().from(tags).where(eq(tags.id, alias.tagId)).limit(1);
  return aliased ?? null;
}

export async function resolveOrCreateTags(tx: Tx, names: string[]): Promise<TagRecord[]> {
  const resolved: TagRecord[] = [];

  for (const name of parseTagNames(names)) {
    const existing = await findTagByKey(tx, name);
    if (existing) {
      resolved.push(existing);
      continue;
    }

    let slug = tagSlug(name);
    const [conflict] = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(eq(tags.slug, slug))
      .limit(1);

    if (conflict) {
      slug = `${slug}-${createHash('sha1').update(name).digest('hex').slice(0, 6)}`;
    }

    const [created] = await tx.insert(tags).values({ slug, nameZh: name }).returning();

    if (!created) throw new AppError('INTERNAL_ERROR');
    resolved.push(created);
  }

  return resolved;
}

async function recalcTagCounts(tx: Tx, tagIds: string[]): Promise<void> {
  const unique = [...new Set(tagIds)];
  if (unique.length === 0) return;

  const counts = await tx
    .select({ tagId: promptTags.tagId, count: sql<number>`count(*)::int` })
    .from(promptTags)
    .where(inArray(promptTags.tagId, unique))
    .groupBy(promptTags.tagId);

  const countMap = new Map(counts.map((row) => [row.tagId, row.count]));

  for (const tagId of unique) {
    await tx
      .update(tags)
      .set({ usageCount: countMap.get(tagId) ?? 0 })
      .where(eq(tags.id, tagId));
  }
}

export async function setPromptTags(
  tx: Tx,
  promptId: string,
  names: string[],
  assignedBy: 'user' | 'admin',
): Promise<TagRecord[]> {
  const oldLinks = await tx
    .select({ tagId: promptTags.tagId })
    .from(promptTags)
    .where(eq(promptTags.promptId, promptId));

  const resolved = await resolveOrCreateTags(tx, names);
  const uniqueResolved = [...new Map(resolved.map((tag) => [tag.id, tag])).values()];

  await tx.delete(promptTags).where(eq(promptTags.promptId, promptId));

  if (uniqueResolved.length > 0) {
    await tx.insert(promptTags).values(
      uniqueResolved.map((tag) => ({
        promptId,
        tagId: tag.id,
        assignedBy,
      })),
    );
  }

  await recalcTagCounts(tx, [
    ...oldLinks.map((link) => link.tagId),
    ...uniqueResolved.map((tag) => tag.id),
  ]);

  return uniqueResolved;
}

export async function loadPromptTags(promptIds: string[]): Promise<Map<string, TagRecord[]>> {
  const result = new Map<string, TagRecord[]>();
  if (promptIds.length === 0) return result;

  const rows = await db
    .select({ promptId: promptTags.promptId, tag: tags })
    .from(promptTags)
    .innerJoin(tags, eq(promptTags.tagId, tags.id))
    .where(and(inArray(promptTags.promptId, promptIds), eq(tags.status, 'active')))
    .orderBy(desc(tags.usageCount), asc(tags.nameZh));

  for (const row of rows) {
    const list = result.get(row.promptId) ?? [];
    list.push(row.tag);
    result.set(row.promptId, list);
  }

  return result;
}

function buildSearchText(input: {
  title: string | null;
  titleEn: string | null;
  username: string | null;
  nickname: string | null;
  tagNames: string[];
}): string {
  return [input.title, input.titleEn, input.username, input.nickname, ...input.tagNames]
    .filter((value): value is string => Boolean(value))
    .join(' ')
    .normalize('NFKC')
    .toLowerCase();
}

export async function refreshPromptSearchText(promptId: string): Promise<void> {
  const [row] = await db
    .select({
      title: prompts.title,
      titleEn: prompts.titleEn,
      username: users.username,
      nickname: users.nickname,
    })
    .from(prompts)
    .leftJoin(users, eq(prompts.ownerId, users.id))
    .where(eq(prompts.id, promptId))
    .limit(1);

  if (!row) return;

  const tagRows = await db
    .select({ nameZh: tags.nameZh, nameEn: tags.nameEn })
    .from(promptTags)
    .innerJoin(tags, eq(promptTags.tagId, tags.id))
    .where(and(eq(promptTags.promptId, promptId), eq(tags.status, 'active')));

  const searchText = buildSearchText({
    title: row.title,
    titleEn: row.titleEn,
    username: row.username,
    nickname: row.nickname,
    tagNames: tagRows.flatMap((tag) => [tag.nameZh, tag.nameEn ?? '']),
  });

  await db
    .update(prompts)
    .set({ searchText: searchText.length > 0 ? searchText : null })
    .where(eq(prompts.id, promptId));
}

export async function refreshPromptSearchTextBatch(promptIds: string[]): Promise<void> {
  for (const promptId of promptIds) {
    await refreshPromptSearchText(promptId);
  }
}

function publicUsageCount(nsfwAllowed: boolean) {
  const nsfwCondition = nsfwAllowed
    ? sql``
    : sql`and greatest(p.nsfw_level, coalesce(p.admin_nsfw_level, 0)) = 0`;

  return sql<number>`(
    select count(*)::int
    from prompt_tags pt
    join prompts p on p.id = pt.prompt_id
    where pt.tag_id = ${sql.raw('"tags"."id"')}
      and p.visibility = 'public'
      and p.review_status = 'approved'
      and p.blocked_at is null
      and p.deleted_at is null
      and p.content_hash = p.reviewed_hash
      ${nsfwCondition}
  )`;
}

export async function listTags(input: {
  q?: string;
  category?: string;
  limit: number;
  includeHidden?: boolean;
  publicOnly?: boolean;
  nsfwAllowed?: boolean;
}): Promise<TagRecord[]> {
  const conditions = [];

  if (!input.includeHidden) conditions.push(eq(tags.status, 'active'));
  if (input.category) conditions.push(eq(tags.category, input.category));

  if (input.q?.trim()) {
    const like = `%${normalizeTagKey(input.q)}%`;
    conditions.push(
      or(
        sql`lower(${tags.nameZh}) like ${like}`,
        sql`lower(coalesce(${tags.nameEn}, '')) like ${like}`,
        sql`${tags.slug} like ${like}`,
        sql`exists (select 1 from "tag_aliases" where "tag_aliases"."tag_id" = ${tags.id} and "tag_aliases"."alias" like ${like})`,
      ),
    );
  }

  if (input.publicOnly) {
    const usage = publicUsageCount(input.nsfwAllowed ?? false);
    conditions.push(sql`${usage} > 0`);

    const rows = await db
      .select({ tag: tags, publicCount: usage })
      .from(tags)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(usage), asc(tags.nameZh))
      .limit(input.limit);

    return rows.map(({ tag, publicCount }) => ({
      ...tag,
      usageCount: publicCount,
    }));
  }

  return db
    .select()
    .from(tags)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(tags.usageCount), asc(tags.nameZh))
    .limit(input.limit);
}

export async function popularTags(limit: number, nsfwAllowed = false): Promise<TagRecord[]> {
  return listTags({ limit, publicOnly: true, nsfwAllowed });
}

export async function userPublicTags(
  ownerId: string,
  limit: number,
  nsfwAllowed = false,
): Promise<PublicTag[]> {
  const conditions: SQL[] = [
    eq(prompts.ownerId, ownerId),
    eq(prompts.visibility, 'public'),
    eq(prompts.reviewStatus, 'approved'),
    isNull(prompts.blockedAt),
    isNull(prompts.deletedAt),
    sql`${prompts.contentHash} = ${prompts.reviewedHash}`,
    eq(tags.status, 'active'),
  ];

  if (!nsfwAllowed) {
    conditions.push(
      sql`greatest(${prompts.nsfwLevel}, coalesce(${prompts.adminNsfwLevel}, 0)) = 0`,
    );
  }

  const usage = sql<number>`count(*)::int`;

  const rows = await db
    .select({ tag: tags, usage })
    .from(promptTags)
    .innerJoin(prompts, eq(promptTags.promptId, prompts.id))
    .innerJoin(tags, eq(promptTags.tagId, tags.id))
    .where(and(...conditions))
    .groupBy(tags.id)
    .orderBy(desc(usage), asc(tags.nameZh))
    .limit(limit);

  return rows.map(({ tag, usage: count }) => publicTag({ ...tag, usageCount: Number(count) }));
}

export async function getTagBySlug(
  slug: string,
  publicOnly = true,
  nsfwAllowed = false,
): Promise<TagRecord> {
  const conditions = [eq(tags.slug, slug), eq(tags.status, 'active')];
  if (publicOnly) {
    conditions.push(sql`${publicUsageCount(nsfwAllowed)} > 0`);
  }

  const [row] = await db
    .select()
    .from(tags)
    .where(and(...conditions))
    .limit(1);

  if (!row) throw new AppError('NOT_FOUND', 'Tag not found.');
  return row;
}

export async function createTag(input: {
  nameZh: string;
  nameEn?: string | null;
  category?: string | null;
  aliases?: string[];
}): Promise<TagRecord> {
  const name = input.nameZh.normalize('NFKC').trim();
  if (!name) throw new AppError('VALIDATION_FAILED', 'Tag name is required.');

  const key = normalizeTagKey(name);
  const nameEn = input.nameEn?.normalize('NFKC').trim() || null;
  const existingCondition = nameEn
    ? or(
        eq(tags.slug, tagSlug(name)),
        sql`lower(${tags.nameZh}) = ${key}`,
        sql`lower(coalesce(${tags.nameEn}, '')) = ${normalizeTagKey(nameEn)}`,
      )
    : or(eq(tags.slug, tagSlug(name)), sql`lower(${tags.nameZh}) = ${key}`);
  const [existing] = await db.select({ id: tags.id }).from(tags).where(existingCondition).limit(1);

  if (existing) throw new AppError('DUPLICATE_CONTENT', 'Tag already exists.');

  let slug = tagSlug(name);
  const [slugConflict] = await db
    .select({ id: tags.id })
    .from(tags)
    .where(eq(tags.slug, slug))
    .limit(1);
  if (slugConflict) {
    slug = `${slug}-${createHash('sha1').update(name).digest('hex').slice(0, 6)}`;
  }

  const [row] = await db
    .insert(tags)
    .values({
      slug,
      nameZh: name,
      nameEn,
      category: input.category?.trim() || null,
    })
    .returning();

  if (!row) throw new AppError('INTERNAL_ERROR');

  if (input.aliases?.length) {
    await db
      .insert(tagAliases)
      .values(
        input.aliases
          .map((alias) => normalizeTagKey(alias))
          .filter((alias) => alias.length > 0)
          .map((alias) => ({ tagId: row.id, alias })),
      )
      .onConflictDoNothing();
  }

  return row;
}

export async function updateTag(
  tagId: string,
  input: {
    nameZh?: string;
    nameEn?: string | null;
    category?: string | null;
    status?: 'active' | 'hidden';
    aliases?: string[];
  },
): Promise<TagRecord> {
  const [existing] = await db.select().from(tags).where(eq(tags.id, tagId)).limit(1);
  if (!existing) throw new AppError('NOT_FOUND', 'Tag not found.');

  const [row] = await db
    .update(tags)
    .set({
      nameZh: input.nameZh?.trim() || existing.nameZh,
      nameEn: input.nameEn !== undefined ? input.nameEn : existing.nameEn,
      category: input.category !== undefined ? input.category : existing.category,
      status: input.status ?? existing.status,
    })
    .where(eq(tags.id, tagId))
    .returning();

  if (!row) throw new AppError('INTERNAL_ERROR');

  if (input.aliases !== undefined) {
    await db.delete(tagAliases).where(eq(tagAliases.tagId, tagId));
    if (input.aliases.length > 0) {
      await db
        .insert(tagAliases)
        .values(
          input.aliases
            .map((alias) => normalizeTagKey(alias))
            .filter((alias) => alias.length > 0)
            .map((alias) => ({ tagId, alias })),
        )
        .onConflictDoNothing();
    }
  }

  if (input.nameZh !== undefined || input.nameEn !== undefined || input.status !== undefined) {
    const linked = await db
      .select({ promptId: promptTags.promptId })
      .from(promptTags)
      .where(eq(promptTags.tagId, tagId));
    await refreshPromptSearchTextBatch(linked.map((item) => item.promptId));
  }

  return row;
}

export async function mergeTags(sourceId: string, targetId: string): Promise<TagRecord> {
  if (sourceId === targetId) throw new AppError('VALIDATION_FAILED', 'Choose two different tags.');

  const [source] = await db.select().from(tags).where(eq(tags.id, sourceId)).limit(1);
  const [target] = await db.select().from(tags).where(eq(tags.id, targetId)).limit(1);
  if (!source || !target) throw new AppError('NOT_FOUND', 'Tag not found.');

  const linked = await db
    .select({ promptId: promptTags.promptId })
    .from(promptTags)
    .where(eq(promptTags.tagId, sourceId));

  const updated = await db.transaction(async (tx) => {
    await tx.execute(sql`
      INSERT INTO prompt_tags (prompt_id, tag_id, assigned_by, created_at)
      SELECT prompt_id, ${targetId}, assigned_by, created_at
      FROM prompt_tags
      WHERE tag_id = ${sourceId}
      ON CONFLICT DO NOTHING
    `);

    await tx.delete(promptTags).where(eq(promptTags.tagId, sourceId));

    await tx.update(tags).set({ status: 'hidden', usageCount: 0 }).where(eq(tags.id, sourceId));

    const sourceAliases = [source.nameZh, source.nameEn ?? '']
      .map((alias) => normalizeTagKey(alias))
      .filter((alias) => alias.length > 0);

    if (sourceAliases.length > 0) {
      await tx
        .insert(tagAliases)
        .values(sourceAliases.map((alias) => ({ tagId: targetId, alias })))
        .onConflictDoNothing();
    }

    await recalcTagCounts(tx, [targetId]);

    const [row] = await tx.select().from(tags).where(eq(tags.id, targetId)).limit(1);
    if (!row) throw new AppError('INTERNAL_ERROR');
    return row;
  });

  await refreshPromptSearchTextBatch(linked.map((item) => item.promptId));
  return updated;
}

export async function searchSuggestions(
  q: string,
  nsfwAllowed = false,
): Promise<{
  tags: PublicTag[];
  prompts: Array<{ id: string; slug: string; title: string | null; titleEn: string | null }>;
}> {
  const query = q.trim();
  if (!query) return { tags: [], prompts: [] };

  const tagRows = await listTags({
    q: query,
    limit: 5,
    publicOnly: true,
    nsfwAllowed,
  });
  const like = `%${normalizeTagKey(query)}%`;

  const promptConditions = [
    eq(prompts.visibility, 'public'),
    eq(prompts.reviewStatus, 'approved'),
    isNull(prompts.blockedAt),
    isNull(prompts.deletedAt),
    sql`${prompts.contentHash} = ${prompts.reviewedHash}`,
    sql`${prompts.searchText} ilike ${like}`,
  ];
  if (!nsfwAllowed) {
    promptConditions.push(
      sql`greatest(${prompts.nsfwLevel}, coalesce(${prompts.adminNsfwLevel}, 0)) = 0`,
    );
  }

  const promptRows = await db
    .select({ id: prompts.id, slug: prompts.slug, title: prompts.title, titleEn: prompts.titleEn })
    .from(prompts)
    .where(and(...promptConditions))
    .orderBy(desc(prompts.publishedAt))
    .limit(5);

  return { tags: tagRows.map(publicTag), prompts: promptRows };
}

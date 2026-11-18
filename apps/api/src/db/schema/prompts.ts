import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { media } from './media';
import { users } from './users';

export const prompts = pgTable(
  'prompts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique(),
    shortCode: text('short_code').notNull().unique(),
    externalRef: text('external_ref'),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'set null' }),
    type: text('type').notNull().default('image'),
    title: text('title'),
    titleEn: text('title_en'),
    promptZh: text('prompt_zh'),
    promptEn: text('prompt_en'),
    negativePrompt: text('negative_prompt'),
    negativePromptEn: text('negative_prompt_en'),
    langPrimary: text('lang_primary'),
    nsfwLevel: smallint('nsfw_level').notNull().default(0),
    adminNsfwLevel: smallint('admin_nsfw_level'),
    visibility: text('visibility').notNull().default('private'),
    reviewStatus: text('review_status').notNull().default('none'),
    reviewNote: text('review_note'),
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    contentHash: text('content_hash').notNull(),
    reviewedHash: text('reviewed_hash'),
    blockedAt: timestamp('blocked_at', { withTimezone: true }),
    blockedReason: text('blocked_reason'),
    source: text('source').notNull().default('web'),
    sourceUrl: text('source_url'),
    sourceSite: text('source_site'),
    credit: text('credit'),
    meta: jsonb('meta').notNull().default({}),
    searchText: text('search_text'),
    featured: boolean('featured').notNull().default(false),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    viewsCount: integer('views_count').notNull().default(0),
    copiesCount: integer('copies_count').notNull().default(0),
    favoritesCount: integer('favorites_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    index('prompts_owner_idx').on(table.ownerId, table.createdAt),
    index('prompts_pending_idx')
      .on(table.createdAt)
      .where(sql`${table.reviewStatus} = 'pending'`),
    index('prompts_public_idx')
      .on(table.publishedAt, table.id)
      .where(
        sql`${table.visibility} = 'public' and ${table.reviewStatus} = 'approved' and ${table.blockedAt} is null and ${table.deletedAt} is null and ${table.contentHash} = ${table.reviewedHash}`,
      ),
    uniqueIndex('prompts_external_ref_idx')
      .on(table.externalRef)
      .where(sql`${table.externalRef} is not null`),
    check('prompts_type_check', sql`${table.type} in ('image', 'video')`),
    check('prompts_visibility_check', sql`${table.visibility} in ('private', 'public')`),
    check(
      'prompts_review_status_check',
      sql`${table.reviewStatus} in ('none', 'pending', 'approved')`,
    ),
    check('prompts_nsfw_check', sql`${table.nsfwLevel} between 0 and 2`),
    check(
      'prompts_admin_nsfw_check',
      sql`${table.adminNsfwLevel} is null or ${table.adminNsfwLevel} between 0 and 2`,
    ),
    check(
      'prompts_source_check',
      sql`${table.source} in ('web', 'extension', 'comfyui', 'api', 'import')`,
    ),
    check(
      'prompts_lang_check',
      sql`${table.langPrimary} is null or ${table.langPrimary} in ('zh', 'en', 'other')`,
    ),
  ],
);

export const promptMedia = pgTable(
  'prompt_media',
  {
    promptId: uuid('prompt_id')
      .notNull()
      .references(() => prompts.id, { onDelete: 'cascade' }),
    mediaId: uuid('media_id')
      .notNull()
      .references(() => media.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('main'),
    sort: integer('sort').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.promptId, table.mediaId] }),
    index('prompt_media_media_idx').on(table.mediaId),
    check('prompt_media_role_check', sql`${table.role} in ('main', 'gallery')`),
  ],
);

export const promptRevisions = pgTable(
  'prompt_revisions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    promptId: uuid('prompt_id')
      .notNull()
      .references(() => prompts.id, { onDelete: 'cascade' }),
    contentHash: text('content_hash').notNull(),
    snapshot: jsonb('snapshot').notNull(),
    editorId: uuid('editor_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('prompt_revisions_prompt_idx').on(table.promptId, table.createdAt)],
);

export const reviewLogs = pgTable(
  'review_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    promptId: uuid('prompt_id')
      .notNull()
      .references(() => prompts.id, { onDelete: 'cascade' }),
    revisionId: uuid('revision_id').references(() => promptRevisions.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('review_logs_prompt_idx').on(table.promptId, table.createdAt)],
);

export const favoriteFolders = pgTable(
  'favorite_folders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sort: integer('sort').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('favorite_folders_user_idx').on(table.userId, table.sort)],
);

export const favorites = pgTable(
  'favorites',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    promptId: uuid('prompt_id')
      .notNull()
      .references(() => prompts.id, { onDelete: 'cascade' }),
    folderId: uuid('folder_id').references(() => favoriteFolders.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.promptId] }),
    index('favorites_user_idx').on(table.userId, table.createdAt),
    index('favorites_folder_idx').on(table.folderId),
  ],
);

export const reports = pgTable(
  'reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    promptId: uuid('prompt_id')
      .notNull()
      .references(() => prompts.id, { onDelete: 'cascade' }),
    reporterId: uuid('reporter_id').references(() => users.id, { onDelete: 'set null' }),
    reason: text('reason').notNull(),
    detail: text('detail'),
    status: text('status').notNull().default('open'),
    handledBy: uuid('handled_by').references(() => users.id, { onDelete: 'set null' }),
    handledAt: timestamp('handled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('reports_status_idx').on(table.status, table.createdAt),
    check('reports_status_check', sql`${table.status} in ('open', 'resolved', 'dismissed')`),
    check('reports_reason_check', sql`${table.reason} in ('copyright', 'nsfw', 'spam', 'other')`),
  ],
);

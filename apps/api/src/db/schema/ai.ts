import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { media } from './media';
import { users } from './users';

export const aiJobs = pgTable(
  'ai_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    mediaId: uuid('media_id').references(() => media.id, { onDelete: 'set null' }),
    sourceType: text('source_type').notNull().default('upload'),
    sourceUrl: text('source_url'),
    imageSha256: text('image_sha256').notNull(),
    model: text('model').notNull(),
    promptVersion: text('prompt_version').notNull().default('v1'),
    language: text('language').notNull().default('zh'),
    status: text('status').notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    cached: boolean('cached').notNull().default(false),
    result: jsonb('result').$type<Record<string, unknown>>(),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    debug: jsonb('debug').$type<Record<string, unknown>>(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('ai_jobs_user_created_idx').on(table.userId, table.createdAt),
    index('ai_jobs_status_idx').on(table.status),
    index('ai_jobs_cache_idx').on(
      table.imageSha256,
      table.model,
      table.promptVersion,
      table.language,
      table.status,
    ),
    check(
      'ai_jobs_status_check',
      sql`${table.status} in ('queued', 'running', 'succeeded', 'failed')`,
    ),
    check('ai_jobs_source_check', sql`${table.sourceType} in ('upload', 'url')`),
    check('ai_jobs_language_check', sql`${table.language} in ('zh', 'en')`),
  ],
);

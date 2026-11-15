import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './users';

export const media = pgTable(
  'media',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'set null' }),
    kind: text('kind').notNull().default('image'),
    storage: text('storage').notNull().default('local'),
    storageKey: text('storage_key').notNull(),
    remoteUrl: text('remote_url'),
    mime: text('mime').notNull(),
    bytes: bigint('bytes', { mode: 'number' }).notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    sha256: text('sha256').notNull(),
    blurhash: text('blurhash'),
    status: text('status').notNull().default('temp'),
    remoteState: text('remote_state').notNull().default('none'),
    remoteProvider: text('remote_provider'),
    remoteKey: text('remote_key'),
    remoteEtag: text('remote_etag'),
    remoteUploadedAt: timestamp('remote_uploaded_at', { withTimezone: true }),
    remoteError: text('remote_error'),
    remoteAttempts: integer('remote_attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('media_owner_idx').on(table.ownerId),
    index('media_sha256_idx').on(table.sha256),
    index('media_temp_idx').on(table.status, table.expiresAt),
    check('media_kind_check', sql`${table.kind} in ('image', 'video')`),
    check('media_storage_check', sql`${table.storage} in ('local', 'remote')`),
    check('media_status_check', sql`${table.status} in ('temp', 'active', 'deleted')`),
    check(
      'media_remote_state_check',
      sql`${table.remoteState} in ('none', 'pending', 'uploading', 'ready', 'failed')`,
    ),
    index('media_remote_state_idx').on(table.remoteState),
  ],
);

export const mediaVariants = pgTable(
  'media_variants',
  {
    mediaId: uuid('media_id')
      .notNull()
      .references(() => media.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    storageKey: text('storage_key').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    bytes: bigint('bytes', { mode: 'number' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.mediaId, table.name] })],
);


export const mediaMigrationJobs = pgTable(
  'media_migration_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    status: text('status').notNull().default('pending'),
    total: integer('total').notNull().default(0),
    completed: integer('completed').notNull().default(0),
    failed: integer('failed').notNull().default(0),
    totalBytes: bigint('total_bytes', { mode: 'number' }).notNull().default(0),
    completedBytes: bigint('completed_bytes', { mode: 'number' }).notNull().default(0),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'media_migration_jobs_status_check',
      sql`${table.status} in ('pending', 'running', 'paused', 'completed', 'failed', 'cancelled')`,
    ),
    index('media_migration_jobs_created_idx').on(table.createdAt),
  ],
);

export const mediaMigrationItems = pgTable(
  'media_migration_items',
  {
    jobId: uuid('job_id')
      .notNull()
      .references(() => mediaMigrationJobs.id, { onDelete: 'cascade' }),
    mediaId: uuid('media_id')
      .notNull()
      .references(() => media.id, { onDelete: 'cascade' }),
    state: text('state').notNull().default('queued'),
    bytes: bigint('bytes', { mode: 'number' }).notNull().default(0),
    attempts: integer('attempts').notNull().default(0),
    error: text('error'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.jobId, table.mediaId] }),
    check(
      'media_migration_items_state_check',
      sql`${table.state} in ('queued', 'uploading', 'ready', 'failed', 'skipped')`,
    ),
    index('media_migration_items_job_state_idx').on(table.jobId, table.state),
  ],
);

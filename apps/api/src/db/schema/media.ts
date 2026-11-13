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

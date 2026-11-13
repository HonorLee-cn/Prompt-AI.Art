import { sql } from 'drizzle-orm';
import { bigint, boolean, check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    username: text('username').notNull().unique(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull().default('user'),
    status: text('status').notNull().default('active'),
    nickname: text('nickname'),
    avatarMediaId: uuid('avatar_media_id'),
    website: text('website'),
    bio: text('bio'),
    locale: text('locale').notNull().default('zh-CN'),
    nsfwPref: boolean('nsfw_pref').notNull().default(false),
    quotaBytes: bigint('quota_bytes', { mode: 'number' })
      .notNull()
      .default(500 * 1024 * 1024),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    deletionRequestedAt: timestamp('deletion_requested_at', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    index('users_role_idx').on(table.role),
    check('users_role_check', sql`${table.role} in ('user', 'admin', 'system')`),
    check('users_status_check', sql`${table.status} in ('active', 'suspended', 'deleted')`),
  ],
);

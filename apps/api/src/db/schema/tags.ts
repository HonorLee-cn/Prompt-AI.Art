import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { prompts } from './prompts';

export const tags = pgTable(
  'tags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique(),
    nameZh: text('name_zh').notNull(),
    nameEn: text('name_en'),
    category: text('category'),
    status: text('status').notNull().default('active'),
    usageCount: integer('usage_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('tags_status_usage_idx').on(table.status, table.usageCount),
    index('tags_category_idx').on(table.category),
    check('tags_status_check', sql`${table.status} in ('active', 'hidden')`),
  ],
);

export const tagAliases = pgTable(
  'tag_aliases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
    alias: text('alias').notNull(),
    locale: text('locale').notNull().default('und'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('tag_aliases_alias_locale_idx').on(table.alias, table.locale),
    index('tag_aliases_tag_idx').on(table.tagId),
  ],
);

export const promptTags = pgTable(
  'prompt_tags',
  {
    promptId: uuid('prompt_id')
      .notNull()
      .references(() => prompts.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
    assignedBy: text('assigned_by').notNull().default('user'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.promptId, table.tagId] }),
    index('prompt_tags_tag_idx').on(table.tagId),
    index('prompt_tags_prompt_idx').on(table.promptId),
    check('prompt_tags_assigned_by_check', sql`${table.assignedBy} in ('user', 'admin')`),
  ],
);

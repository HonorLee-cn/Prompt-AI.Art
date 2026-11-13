import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * Baseline table so migrations/seed have something to operate on.
 * Domain tables are added in S1–S3.
 */
export const appMeta = pgTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

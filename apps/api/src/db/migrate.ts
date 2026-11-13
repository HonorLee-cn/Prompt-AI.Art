import path from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { config } from '../config/env';
import { db, pool } from './client';

export async function runMigrations(): Promise<void> {
  await pool.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  await pool.query('CREATE EXTENSION IF NOT EXISTS citext');
  await pool.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');

  await migrate(db, {
    migrationsFolder: path.resolve(config.workspaceRoot, 'apps/api/drizzle'),
  });
}

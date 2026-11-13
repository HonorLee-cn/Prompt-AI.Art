import { closeDb, pool } from '../src/db/client';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';
import { logger } from '../src/lib/logger';

try {
  await pool.query('DROP SCHEMA IF EXISTS public CASCADE');
  await pool.query('DROP SCHEMA IF EXISTS drizzle CASCADE');
  await pool.query('CREATE SCHEMA public');
  await runMigrations();
  await runSeed();
  logger.info('database reset completed');
} catch (error) {
  logger.error({ err: error }, 'database reset failed');
  process.exitCode = 1;
} finally {
  await closeDb();
}

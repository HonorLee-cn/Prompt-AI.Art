import { closeDb } from '../src/db/client';
import { runMigrations } from '../src/db/migrate';
import { logger } from '../src/lib/logger';

try {
  await runMigrations();
  logger.info('migrations applied');
} catch (error) {
  logger.error({ err: error }, 'migration failed');
  process.exitCode = 1;
} finally {
  await closeDb();
}

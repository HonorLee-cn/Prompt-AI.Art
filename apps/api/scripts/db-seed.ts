import { closeDb } from '../src/db/client';
import { runSeed } from '../src/db/seed';
import { logger } from '../src/lib/logger';

try {
  await runSeed();
  logger.info('seed completed');
} catch (error) {
  logger.error({ err: error }, 'seed failed');
  process.exitCode = 1;
} finally {
  await closeDb();
}

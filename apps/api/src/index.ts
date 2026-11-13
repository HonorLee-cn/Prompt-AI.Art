import { createApp } from './app';
import { config } from './config/env';
import { closeDb } from './db/client';
import { ensureDirs } from './lib/fs';
import { logger } from './lib/logger';

await ensureDirs([config.uploadDir, config.mailDir]);

const app = createApp();
const server = app.listen(config.PORT, () => {
  logger.info(
    { port: config.PORT, env: config.NODE_ENV, uploadDir: config.uploadDir },
    'api started',
  );
});

let closing = false;

async function shutdown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  logger.info({ signal }, 'shutting down');

  server.close(() => {
    void closeDb().finally(() => process.exit(0));
  });

  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

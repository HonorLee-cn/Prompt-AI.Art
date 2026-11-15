import { createApp } from './app';
import { config } from './config/env';
import { closeDb } from './db/client';
import { ensureDirs } from './lib/fs';
import { logger } from './lib/logger';
import { recoverAiJobs } from './ai/service';
import { cleanupExpiredMedia } from './media/service';
import { refreshMediaConfig } from './media/config';
import { resumePendingRemoteUploads } from './media/upload-queue';
import { pauseInterruptedMigrations } from './media/migration';

await ensureDirs([config.uploadDir, config.mailDir]);
await refreshMediaConfig().catch((error: unknown) => {
  logger.warn({ err: error }, 'media config load failed');
});
if (!config.isTest) await recoverAiJobs();
if (!config.isTest) {
  await pauseInterruptedMigrations().catch((error: unknown) => {
    logger.warn({ err: error }, 'media migration recovery failed');
  });
  await resumePendingRemoteUploads().catch((error: unknown) => {
    logger.warn({ err: error }, 'media upload recovery failed');
  });
}

const app = createApp();
const server = app.listen(config.PORT, config.HOST, () => {
  logger.info(
    {
      host: config.HOST,
      port: config.PORT,
      env: config.NODE_ENV,
      uploadDir: config.uploadDir,
    },
    'api started',
  );
});

if (!config.isTest) {
  const cleanup = () => {
    void cleanupExpiredMedia().catch((error: unknown) => {
      logger.error({ err: error }, 'media cleanup failed');
    });
  };

  cleanup();
  const timer = setInterval(cleanup, 60 * 60 * 1000);
  timer.unref();
}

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

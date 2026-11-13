import { rm } from 'node:fs/promises';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { closeDb, db } from '../src/db/client';
import { runMigrations } from '../src/db/migrate';
import { takeSentMails } from '../src/lib/mailer';
import { config } from '../src/config/env';

beforeAll(async () => {
  await runMigrations();
});

beforeEach(async () => {
  takeSentMails();
  await rm(config.uploadDir, { recursive: true, force: true });
  await db.execute(
    sql`truncate table media_variants, media, email_tokens, api_keys, sessions, users restart identity cascade`,
  );
});

afterAll(async () => {
  await rm(config.uploadDir, { recursive: true, force: true });
  await closeDb();
});

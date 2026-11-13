import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { closeDb, db } from '../src/db/client';
import { runMigrations } from '../src/db/migrate';
import { takeSentMails } from '../src/lib/mailer';

beforeAll(async () => {
  await runMigrations();
});

beforeEach(async () => {
  takeSentMails();
  await db.execute(
    sql`truncate table email_tokens, api_keys, sessions, users restart identity cascade`,
  );
});

afterAll(async () => {
  await closeDb();
});

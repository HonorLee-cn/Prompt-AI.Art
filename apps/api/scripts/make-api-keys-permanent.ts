import { closeDb, db } from '../src/db/client';
import { apiKeys } from '../src/db/schema';
import { sql } from 'drizzle-orm';

async function main(): Promise<void> {
  const [row] = await db
    .update(apiKeys)
    .set({ expiresAt: null })
    .where(sql`${apiKeys.expiresAt} is not null`)
    .returning({ id: apiKeys.id });
  process.stdout.write(`api keys made permanent (last updated: ${row?.id ?? 'none'})\n`);
}

main()
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

import { closeDb, db } from '../src/db/client';
import { prompts } from '../src/db/schema';
import { refreshPromptSearchTextBatch } from '../src/tags/service';

async function main(): Promise<void> {
  const rows = await db.select({ id: prompts.id }).from(prompts);
  await refreshPromptSearchTextBatch(rows.map((row) => row.id));
  process.stdout.write(`rebuilt search text for ${rows.length} prompts\n`);
}

main()
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

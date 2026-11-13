import { sql } from 'drizzle-orm';
import { SITE } from '@promptai/shared';
import { db } from './client';

export async function runSeed(): Promise<void> {
  const rows: Array<[string, string]> = [
    ['site_name', SITE.name],
    ['site_domain', SITE.domain],
    ['schema_version', '0'],
  ];

  for (const [key, value] of rows) {
    await db.execute(sql`
      INSERT INTO app_meta (key, value)
      VALUES (${key}, ${value})
      ON CONFLICT (key) DO UPDATE
      SET value = EXCLUDED.value, updated_at = now()
    `);
  }
}

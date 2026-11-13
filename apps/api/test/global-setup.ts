import { Client } from 'pg';

const TEST_DATABASE = 'prompt_ai_art_test';
const ADMIN_URL = process.env.TEST_PG_ADMIN_URL ?? 'postgres://localhost:5432/postgres';

export default async function globalSetup(): Promise<void> {
  const client = new Client({ connectionString: ADMIN_URL });
  await client.connect();

  try {
    const result = await client.query('select 1 from pg_database where datname = $1', [
      TEST_DATABASE,
    ]);
    if (result.rowCount === 0) {
      await client.query(`create database ${TEST_DATABASE}`);
    }
  } finally {
    await client.end();
  }
}

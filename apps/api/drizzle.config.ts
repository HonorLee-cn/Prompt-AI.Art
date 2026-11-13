import { defineConfig } from 'drizzle-kit';
import { loadEnv } from './src/config/load-env';

loadEnv();

export default defineConfig({
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://localhost:5432/prompt_ai_art_dev',
  },
  strict: true,
  verbose: true,
});

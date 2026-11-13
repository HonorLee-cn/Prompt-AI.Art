import { eq, sql } from 'drizzle-orm';
import { SITE } from '@promptai/shared';
import { config } from '../config/env';
import { logger } from '../lib/logger';
import { hashPassword } from '../auth/passwords';
import { randomToken } from '../auth/tokens';
import { db } from './client';
import { users } from './schema';

interface SeedUserInput {
  username: string;
  email: string;
  passwordHash: string;
  nickname: string;
  role: 'user' | 'admin' | 'system';
  emailVerifiedAt: Date | null;
}

async function ensureUser(input: SeedUserInput): Promise<{ id: string; created: boolean }> {
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, input.username))
    .limit(1);

  if (existing) return { id: existing.id, created: false };

  const [row] = await db.insert(users).values(input).returning({ id: users.id });
  if (!row) throw new Error(`Failed to seed user ${input.username}`);
  return { id: row.id, created: true };
}

export async function runSeed(): Promise<void> {
  const system = await ensureUser({
    username: 'system',
    email: 'system@prompt-ai.art',
    passwordHash: await hashPassword(randomToken(32)),
    nickname: SITE.name,
    role: 'system',
    emailVerifiedAt: new Date(),
  });

  if (system.created) logger.info({ userId: system.id }, 'seeded system user');

  if (config.seedAdmin.email && config.seedAdmin.password) {
    const admin = await ensureUser({
      username: 'admin',
      email: config.seedAdmin.email,
      passwordHash: await hashPassword(config.seedAdmin.password),
      nickname: 'Admin',
      role: 'admin',
      emailVerifiedAt: new Date(),
    });

    if (admin.created) {
      logger.info({ userId: admin.id, email: config.seedAdmin.email }, 'seeded admin user');
    } else {
      logger.info({ userId: admin.id }, 'admin user already exists');
    }
  }

  const rows: Array<[string, string]> = [
    ['site_name', SITE.name],
    ['site_domain', SITE.domain],
    ['schema_version', '1'],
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

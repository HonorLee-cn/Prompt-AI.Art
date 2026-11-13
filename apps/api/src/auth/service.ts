import { and, eq, gt, isNull, ne, or, sql } from 'drizzle-orm';
import { AppError } from '../errors';
import { db } from '../db/client';
import { apiKeys, emailTokens, sessions, users } from '../db/schema';
import { generateApiKey, hashToken, randomToken, safeEqualHex } from './tokens';

export type EmailTokenType = 'verify_email' | 'reset_password';
export type UserRow = typeof users.$inferSelect;
export type ApiKeyRow = typeof apiKeys.$inferSelect;

interface UniqueViolation {
  code: string;
  constraint?: string;
}

function findUniqueViolation(error: unknown): UniqueViolation | null {
  let current: unknown = error;

  for (let depth = 0; depth < 4; depth += 1) {
    if (typeof current !== 'object' || current === null) return null;

    const candidate = current as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (candidate.code === '23505') {
      return {
        code: '23505',
        constraint: typeof candidate.constraint === 'string' ? candidate.constraint : undefined,
      };
    }

    current = candidate.cause;
  }

  return null;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export async function findUserByIdentifier(identifier: string): Promise<UserRow | null> {
  const value = identifier.trim().toLowerCase();
  const [row] = await db
    .select()
    .from(users)
    .where(and(or(eq(users.username, value), eq(users.email, value)), isNull(users.deletedAt)))
    .limit(1);

  return row ?? null;
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const [row] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, normalizeEmail(email)), isNull(users.deletedAt)))
    .limit(1);

  return row ?? null;
}

export async function findUserById(id: string): Promise<UserRow | null> {
  const [row] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, id), isNull(users.deletedAt)))
    .limit(1);

  return row ?? null;
}

export async function createUser(input: {
  username: string;
  email: string;
  passwordHash: string;
  nickname?: string | null;
  locale?: string;
  role?: 'user' | 'admin' | 'system';
  emailVerifiedAt?: Date | null;
}): Promise<UserRow> {
  try {
    const [row] = await db
      .insert(users)
      .values({
        username: normalizeUsername(input.username),
        email: normalizeEmail(input.email),
        passwordHash: input.passwordHash,
        nickname: input.nickname ?? null,
        locale: input.locale ?? 'zh-CN',
        role: input.role ?? 'user',
        emailVerifiedAt: input.emailVerifiedAt ?? null,
      })
      .returning();

    if (!row) throw new AppError('INTERNAL_ERROR');
    return row;
  } catch (error) {
    const violation = findUniqueViolation(error);
    if (violation) {
      const constraint = violation.constraint ?? '';
      const field = constraint.includes('email')
        ? 'email'
        : constraint.includes('username')
          ? 'username'
          : undefined;
      throw new AppError(
        'DUPLICATE_CONTENT',
        'Email or username is already registered.',
        field ? { field } : undefined,
      );
    }
    throw error;
  }
}

export async function createSession(input: {
  userId: string;
  userAgent?: string | null;
  ip?: string | null;
}): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const [row] = await db
    .insert(sessions)
    .values({
      userId: input.userId,
      tokenHash: hashToken(token),
      userAgent: input.userAgent ?? null,
      ip: input.ip ?? null,
      expiresAt,
    })
    .returning({ id: sessions.id });

  if (!row) throw new AppError('INTERNAL_ERROR');
  return { token, sessionId: row.id, expiresAt };
}

export async function findSessionWithUser(
  tokenHash: string,
): Promise<{ session: typeof sessions.$inferSelect; user: UserRow } | null> {
  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1);

  return row ?? null;
}

export async function rotateSession(sessionId: string): Promise<string> {
  const token = randomToken(32);
  await db
    .update(sessions)
    .set({ tokenHash: hashToken(token), rotatedAt: new Date() })
    .where(eq(sessions.id, sessionId));
  return token;
}

export async function revokeSession(sessionId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
}

export async function revokeOtherSessions(userId: string, keepSessionId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(
      and(eq(sessions.userId, userId), ne(sessions.id, keepSessionId), isNull(sessions.revokedAt)),
    );
}

export async function revokeAllSessions(userId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
}

export async function touchLastLogin(userId: string): Promise<void> {
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
}

export interface ProfilePatch {
  nickname?: string | null;
  website?: string | null;
  bio?: string | null;
  locale?: string;
  nsfwPref?: boolean;
  avatarMediaId?: string | null;
}

export async function updateUserProfile(userId: string, patch: ProfilePatch): Promise<UserRow> {
  const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };

  if (patch.nickname !== undefined) updates.nickname = patch.nickname;
  if (patch.website !== undefined) updates.website = patch.website;
  if (patch.bio !== undefined) updates.bio = patch.bio;
  if (patch.locale !== undefined) updates.locale = patch.locale;
  if (patch.nsfwPref !== undefined) updates.nsfwPref = patch.nsfwPref;
  if (patch.avatarMediaId !== undefined) updates.avatarMediaId = patch.avatarMediaId;

  const [row] = await db.update(users).set(updates).where(eq(users.id, userId)).returning();

  if (!row) throw new AppError('NOT_FOUND', 'User not found.');
  return row;
}

export async function updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
  await db.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, userId));
}

export async function markEmailVerified(userId: string): Promise<void> {
  await db
    .update(users)
    .set({ emailVerifiedAt: new Date(), updatedAt: new Date() })
    .where(eq(users.id, userId));
}

export async function createEmailToken(
  userId: string,
  type: EmailTokenType,
  ttlMs: number,
): Promise<string> {
  const token = randomToken(32);

  await db
    .update(emailTokens)
    .set({ usedAt: new Date() })
    .where(
      and(eq(emailTokens.userId, userId), eq(emailTokens.type, type), isNull(emailTokens.usedAt)),
    );

  await db.insert(emailTokens).values({
    userId,
    type,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + ttlMs),
  });

  return token;
}

export async function consumeEmailToken(
  token: string,
  type: EmailTokenType,
): Promise<typeof emailTokens.$inferSelect | null> {
  const [row] = await db
    .update(emailTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(emailTokens.tokenHash, hashToken(token)),
        eq(emailTokens.type, type),
        isNull(emailTokens.usedAt),
        gt(emailTokens.expiresAt, new Date()),
      ),
    )
    .returning();

  return row ?? null;
}

const MAX_ACTIVE_KEYS = 5;

export async function countActiveApiKeys(userId: string): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(apiKeys)
    .where(
      and(
        eq(apiKeys.userId, userId),
        isNull(apiKeys.revokedAt),
        or(isNull(apiKeys.expiresAt), gt(apiKeys.expiresAt, new Date())),
      ),
    );

  return row?.value ?? 0;
}

export async function issueApiKey(input: {
  userId: string;
  name: string;
  expiresInDays?: number | null;
}): Promise<{ key: string; apiKey: ApiKeyRow }> {
  if ((await countActiveApiKeys(input.userId)) >= MAX_ACTIVE_KEYS) {
    throw new AppError('QUOTA_EXCEEDED', `At most ${MAX_ACTIVE_KEYS} active API keys are allowed.`);
  }

  const generated = generateApiKey();
  const expiresAt = input.expiresInDays
    ? new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000)
    : null;

  const [row] = await db
    .insert(apiKeys)
    .values({
      userId: input.userId,
      name: input.name,
      keyPrefix: generated.keyPrefix,
      secretHash: generated.secretHash,
      last4: generated.last4,
      expiresAt,
    })
    .returning();

  if (!row) throw new AppError('INTERNAL_ERROR');
  return { key: generated.key, apiKey: row };
}

export async function listApiKeys(userId: string): Promise<ApiKeyRow[]> {
  return db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.userId, userId))
    .orderBy(sql`${apiKeys.createdAt} desc`);
}

export async function findApiKeyWithUser(
  keyPrefix: string,
): Promise<{ apiKey: ApiKeyRow; user: UserRow } | null> {
  const [row] = await db
    .select({ apiKey: apiKeys, user: users })
    .from(apiKeys)
    .innerJoin(users, eq(apiKeys.userId, users.id))
    .where(eq(apiKeys.keyPrefix, keyPrefix))
    .limit(1);

  return row ?? null;
}

export function apiKeySecretMatches(apiKey: ApiKeyRow, secret: string): boolean {
  return safeEqualHex(hashToken(secret), apiKey.secretHash);
}

export async function touchApiKeyUsage(apiKeyId: string, ip?: string | null): Promise<void> {
  await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date(), lastUsedIp: ip ?? null })
    .where(eq(apiKeys.id, apiKeyId));
}

export async function revokeApiKey(userId: string, id: string): Promise<void> {
  const [row] = await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .returning({ id: apiKeys.id });

  if (!row) throw new AppError('NOT_FOUND', 'API key not found.');
}

export async function rotateApiKey(
  userId: string,
  id: string,
): Promise<{ key: string; apiKey: ApiKeyRow }> {
  const [existing] = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .limit(1);

  if (!existing) throw new AppError('NOT_FOUND', 'API key not found.');

  const generated = generateApiKey();
  const [row] = await db
    .update(apiKeys)
    .set({
      keyPrefix: generated.keyPrefix,
      secretHash: generated.secretHash,
      last4: generated.last4,
    })
    .where(eq(apiKeys.id, id))
    .returning();

  if (!row) throw new AppError('INTERNAL_ERROR');
  return { key: generated.key, apiKey: row };
}

export async function revokeAllApiKeys(userId: string): Promise<void> {
  await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)));
}

import request from 'supertest';
import { createApp } from '../src/app';
import { createUser } from '../src/auth/service';
import { hashPassword } from '../src/auth/passwords';

export type TestAgent = ReturnType<typeof request.agent>;

export function createAgent(): TestAgent {
  return request.agent(createApp());
}

export function cookieValue(response: request.Response, name: string): string | undefined {
  const header = response.headers['set-cookie'] as unknown;
  const cookies = Array.isArray(header) ? (header as string[]) : [];
  const entry = cookies.find((cookie) => cookie.startsWith(`${name}=`));
  if (!entry) return undefined;
  const raw = entry.slice(name.length + 1).split(';')[0];
  return raw ? decodeURIComponent(raw) : undefined;
}

export interface RegisteredUser {
  agent: TestAgent;
  response: request.Response;
  csrf: string;
  userId: string;
}

export async function registerUser(
  overrides: Partial<{ username: string; email: string; password: string; nickname: string }> = {},
): Promise<RegisteredUser> {
  const agent = createAgent();
  const username =
    overrides.username ?? `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const email = overrides.email ?? `${username}@example.com`;
  const password = overrides.password ?? 'Passw0rd!';

  const response = await agent
    .post('/api/v1/auth/register')
    .send({ username, email, password, nickname: overrides.nickname })
    .expect(201);

  const csrf = cookieValue(response, 'pa_csrf');
  if (!csrf) throw new Error('registration did not set CSRF cookie');

  return { agent, response, csrf, userId: response.body.user.id as string };
}

export async function createAdminUser(
  email = 'admin@test.local',
  password = 'Admin12345!',
): Promise<string> {
  const user = await createUser({
    username: 'admin',
    email,
    passwordHash: await hashPassword(password),
    role: 'admin',
    nickname: 'Admin',
    emailVerifiedAt: new Date(),
  });
  return user.id;
}

export function extractToken(text: string, key: 'token'): string {
  const match = new RegExp(`${key}=([A-Za-z0-9_-]+)`).exec(text);
  if (!match?.[1]) throw new Error(`token not found in mail: ${text}`);
  return match[1];
}

export interface LoggedInUser {
  agent: TestAgent;
  csrf: string;
  userId: string;
}

export async function loginUser(identifier: string, password: string): Promise<LoggedInUser> {
  const agent = createAgent();
  const response = await agent
    .post('/api/v1/auth/login')
    .send({ identifier, password })
    .expect(200);

  const csrf = cookieValue(response, 'pa_csrf');
  if (!csrf) throw new Error('login did not set CSRF cookie');

  return { agent, csrf, userId: response.body.user.id as string };
}

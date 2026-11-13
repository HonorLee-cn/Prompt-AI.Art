import type { users } from '../db/schema';

export type UserRow = typeof users.$inferSelect;

export interface SessionAuth {
  kind: 'session';
  user: UserRow;
  sessionId: string;
}

export interface ApiKeyAuth {
  kind: 'apiKey';
  user: UserRow;
  apiKeyId: string;
  scopes: string[];
}

export type AuthContext = SessionAuth | ApiKeyAuth;

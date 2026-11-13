import type { MeResponse, Prompt, PromptListParams, PromptPage, Tag, User } from '../types';

const BASE = '/api/v1';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function readCookie(name: string): string | undefined {
  return document.cookie
    .split('; ')
    .find((item) => item.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

function buildQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }

  const query = search.toString();
  return query.length > 0 ? `?${query}` : '';
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers = new Headers();

  if (options.body !== undefined) headers.set('content-type', 'application/json');
  if (method !== 'GET') {
    const csrf = readCookie('pa_csrf');
    if (csrf) headers.set('x-csrf-token', csrf);
  }

  const response = await fetch(`${BASE}${path}`, {
    method,
    credentials: 'include',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      error?: { code?: string; message?: string; details?: unknown };
    } | null;
    throw new ApiError(
      payload?.error?.code ?? 'INTERNAL_ERROR',
      payload?.error?.message ?? response.statusText,
      response.status,
      payload?.error?.details,
    );
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const api = {
  getPrompts(params: PromptListParams = {}) {
    return request<PromptPage>(
      `/prompts${buildQuery({
        cursor: params.cursor,
        limit: params.limit ?? 24,
        q: params.q,
        tags: params.tags,
        tagMode: params.tagMode,
        sort: params.sort,
        seed: params.seed,
        type: params.type,
      })}`,
    );
  },

  getPrompt(identifier: string) {
    return request<{ prompt: Prompt }>(`/prompts/${encodeURIComponent(identifier)}`);
  },

  getTags(params: { q?: string; category?: string; limit?: number } = {}) {
    return request<{ data: Tag[] }>(`/tags${buildQuery(params)}`);
  },

  getPopularTags(limit = 24) {
    return request<{ data: Tag[] }>(`/tags/popular${buildQuery({ limit })}`);
  },

  suggestTags(q: string, limit = 10) {
    return request<{ data: Tag[] }>(`/tags/suggest${buildQuery({ q, limit })}`);
  },

  suggestSearch(q: string) {
    return request<{
      tags: Tag[];
      prompts: Array<{ id: string; slug: string; title: string | null }>;
    }>(`/search/suggest${buildQuery({ q })}`);
  },

  getMe() {
    return request<MeResponse>('/auth/me');
  },

  login(identifier: string, password: string) {
    return request<{ user: User }>('/auth/login', {
      method: 'POST',
      body: { identifier, password },
    });
  },

  register(input: { username: string; email: string; password: string; nickname?: string }) {
    return request<{ user: User }>('/auth/register', {
      method: 'POST',
      body: input,
    });
  },

  logout() {
    return request<void>('/auth/logout', { method: 'POST' });
  },

  updateMe(input: {
    nickname?: string | null;
    website?: string | null;
    bio?: string | null;
    locale?: string;
    nsfwPref?: boolean;
  }) {
    return request<{ user: User }>('/me', { method: 'PATCH', body: input });
  },

  favorite(promptId: string, folderId?: string | null) {
    return request<void>(`/prompts/${promptId}/favorite`, {
      method: 'POST',
      body: { folderId: folderId ?? null },
    });
  },

  unfavorite(promptId: string) {
    return request<void>(`/prompts/${promptId}/favorite`, { method: 'DELETE' });
  },

  report(promptId: string, reason: string, detail?: string) {
    return request<{ ok: boolean }>(`/prompts/${promptId}/report`, {
      method: 'POST',
      body: { reason, detail },
    });
  },

  forgotPassword(email: string) {
    return request<{ ok: boolean }>('/auth/password/forgot', {
      method: 'POST',
      body: { email },
    });
  },

  resetPassword(token: string, password: string) {
    return request<void>('/auth/password/reset', {
      method: 'POST',
      body: { token, password },
    });
  },

  verifyEmail(token: string) {
    return request<{ verified: boolean }>('/auth/email/verify', {
      method: 'POST',
      body: { token },
    });
  },
};

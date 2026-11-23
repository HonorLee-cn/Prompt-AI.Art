import { withAdminApiPath } from './adminPath';
import type { LlmAdminConfig, AdminReport, AiJob, AiModelList, ReverseQuota, AdminMediaOverview, AdminSettings, AdminStats, AdminBatchUpdateInput, AdminBatchUpdateResult, AdminUser, ApiKey, FavoriteFolder, MediaUpload, MeResponse, Prompt, PromptListParams, PromptRevision, PromptPage, PublicModulePage, PublicShareLinks, AdminShareLink, PublicProfile, MediaMigrationJob, TranslationAdminConfig, TranslationPromptPreview, TranslationMode, TranslationProvider, TranslationScope, TranslationStreamEvent, Tag, User, ReasoningEffortList } from '../types';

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
  const resolvedPath = withAdminApiPath(path);
  const method = options.method ?? 'GET';
  const headers = new Headers();

  if (options.body !== undefined) headers.set('content-type', 'application/json');
  if (method !== 'GET') {
    const csrf = readCookie('pa_csrf');
    if (csrf) headers.set('x-csrf-token', csrf);
  }

  const response = await fetch(`${BASE}${resolvedPath}`, {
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

export interface TranslationStreamInput {
  text: string;
  from: 'zh' | 'en' | 'auto';
  to: 'zh' | 'en';
  kind?: TranslationScope;
}

async function readTranslationStream(
  path: string,
  input: TranslationStreamInput,
  onEvent: (event: TranslationStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const headers = new Headers();
  headers.set('content-type', 'application/json');
  const csrf = readCookie('pa_csrf');
  if (csrf) headers.set('x-csrf-token', csrf);

  const response = await fetch(`${BASE}${withAdminApiPath(path)}`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(input),
    signal,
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

  if (!response.body) throw new ApiError('INTERNAL_ERROR', '翻译流不可用。', 500);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const handleBlock = (block: string): void => {
    const data = block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .join('\n');
    if (!data) return;
    try {
      onEvent(JSON.parse(data) as TranslationStreamEvent);
    } catch {
      // Ignore malformed SSE events.
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        handleBlock(block);
        boundary = buffer.indexOf('\n\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleBlock(buffer);
  } finally {
    reader.releaseLock();
  }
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

  getUserProfile(username: string) {
    return request<{ user: PublicProfile }>(`/users/${encodeURIComponent(username)}`);
  },

  getModulePage(key: 'chrome' | 'comfyui') {
    return request<{ page: PublicModulePage }>(`/site/module-pages/${key}`);
  },

  shareLinks(tag?: string) {
    const query = tag ? `?tag=${encodeURIComponent(tag)}` : '';
    return request<PublicShareLinks>(`/share-links${query}`);
  },

  getUserTags(username: string, limit = 40) {
    return request<{ data: Tag[] }>(
      `/users/${encodeURIComponent(username)}/tags${buildQuery({ limit })}`,
    );
  },

  getUserPrompts(username: string, params: PromptListParams = {}) {
    return request<PromptPage>(
      `/users/${encodeURIComponent(username)}/prompts${buildQuery({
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

  getRevisions(id: string) {
    return request<{ data: PromptRevision[] }>(`/prompts/${id}/revisions`);
  },

  getTags(params: { q?: string; category?: string; limit?: number } = {}) {
    return request<{ data: Tag[] }>(`/tags${buildQuery(params)}`);
  },

  getAllTags(params: { q?: string; category?: string; limit?: number } = {}) {
    return request<{ data: Tag[] }>(`/tags/all${buildQuery(params)}`);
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
    return request<{ user: User; features?: { translate: boolean } }>('/auth/login', {
      method: 'POST',
      body: { identifier, password },
    });
  },

  register(input: { username: string; email: string; password: string; nickname?: string }) {
    return request<{ user: User; features?: { translate: boolean } }>('/auth/register', {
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
    avatarMediaId?: string | null;
  }) {
    return request<{ user: User }>('/me', { method: 'PATCH', body: input });
  },

  getMyPrompts(params: PromptListParams & { status?: string } = {}) {
    return request<PromptPage>(
      `/me/prompts${buildQuery({
        cursor: params.cursor,
        limit: params.limit ?? 24,
        q: params.q,
        tags: params.tags,
        status: params.status,
        type: params.type,
      })}`,
    );
  },

  createPrompt(input: Record<string, unknown>) {
    return request<{ prompt: Prompt }>('/prompts', { method: 'POST', body: input });
  },

  updatePrompt(id: string, input: Record<string, unknown>) {
    return request<{ prompt: Prompt }>(`/prompts/${id}`, { method: 'PATCH', body: input });
  },

  deletePrompt(id: string) {
    return request<void>(`/prompts/${id}`, { method: 'DELETE' });
  },

  batchDeletePrompts(ids: string[]) {
    return request<{ deleted: number }>('/me/prompts/batch-delete', {
      method: 'POST',
      body: { ids },
    });
  },

  publishPrompt(id: string) {
    return request<{ prompt: Prompt }>(`/prompts/${id}/publish`, { method: 'POST' });
  },

  unpublishPrompt(id: string) {
    return request<{ prompt: Prompt }>(`/prompts/${id}/unpublish`, { method: 'POST' });
  },

  async uploadMedia(file: File): Promise<MediaUpload> {
    const headers = new Headers();
    const csrf = readCookie('pa_csrf');
    if (csrf) headers.set('x-csrf-token', csrf);

    const form = new FormData();
    form.append('file', file);

    const response = await fetch(`${BASE}/media`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: form,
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

    const body = (await response.json()) as { media: MediaUpload };
    return body.media;
  },

  getFavorites(params: { cursor?: string; limit?: number; folderId?: string } = {}) {
    return request<PromptPage>(`/me/favorites${buildQuery(params)}`);
  },

  getFavoriteFolders() {
    return request<{ data: FavoriteFolder[] }>('/me/favorite-folders');
  },

  createFolder(name: string, sort = 0) {
    return request<{ folder: FavoriteFolder }>('/me/favorite-folders', {
      method: 'POST',
      body: { name, sort },
    });
  },

  updateFolder(id: string, input: { name?: string; sort?: number }) {
    return request<{ folder: FavoriteFolder }>(`/me/favorite-folders/${id}`, {
      method: 'PATCH',
      body: input,
    });
  },

  deleteFolder(id: string) {
    return request<void>(`/me/favorite-folders/${id}`, { method: 'DELETE' });
  },

  moveFavorite(promptId: string, folderId: string | null) {
    return request<void>(`/me/favorites/${promptId}`, {
      method: 'PATCH',
      body: { folderId },
    });
  },

  changePassword(currentPassword: string, newPassword: string) {
    return request<void>('/me/password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
  },

  requestEmailVerification() {
    return request<{ ok?: boolean; verified?: boolean }>('/auth/email/verify/request', {
      method: 'POST',
    });
  },

  exportData() {
    return request<Record<string, unknown>>('/me/export');
  },

  requestDeletion() {
    return request<{ deletionRequestedAt: string }>('/me/deletion', { method: 'POST' });
  },

  cancelDeletion() {
    return request<void>('/me/deletion/cancel', { method: 'POST' });
  },

  getApiKeys() {
    return request<{ data: ApiKey[] }>('/me/api-keys');
  },

  createApiKey(name: string) {
    return request<{ key: string; apiKey: ApiKey }>('/me/api-keys', {
      method: 'POST',
      body: { name },
    });
  },

  rotateApiKey(id: string) {
    return request<{ key: string; apiKey: ApiKey }>(`/me/api-keys/${id}/rotate`, {
      method: 'POST',
    });
  },

  revokeApiKey(id: string) {
    return request<void>(`/me/api-keys/${id}`, { method: 'DELETE' });
  },

  translate(
    text: string,
    from: 'zh' | 'en' | 'auto',
    to: 'zh' | 'en',
    kind: TranslationScope = 'prompt',
  ) {
    return request<{ text: string }>('/me/translate', {
      method: 'POST',
      body: { text, from, to, kind },
    });
  },

  streamTranslation(
    input: TranslationStreamInput,
    onEvent: (event: TranslationStreamEvent) => void,
    signal?: AbortSignal,
  ) {
    return readTranslationStream('/me/translate/stream', input, onEvent, signal);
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

function aiUpload(file: File, language: 'zh' | 'en') {
  const headers = new Headers();
  const csrf = readCookie('pa_csrf');
  if (csrf) headers.set('x-csrf-token', csrf);

  const form = new FormData();
  form.append('file', file);
  form.append('language', language);

  return fetch(`${BASE}/ai/reverse`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: form,
  }).then(async (response) => {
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
    return (await response.json()) as { job: AiJob };
  });
}

export const aiApi = {
  reverseUpload(file: File, language: 'zh' | 'en') {
    return aiUpload(file, language);
  },

  reverseUrl(url: string, language: 'zh' | 'en') {
    return request<{ job: AiJob }>('/ai/reverse/url', {
      method: 'POST',
      body: { url, language },
    });
  },

  getJob(id: string) {
    return request<{ job: AiJob }>(`/ai/jobs/${id}`);
  },

  quota() {
    return request<ReverseQuota>('/ai/quota');
  },
};

export const adminApi = {
  stats() {
    return request<AdminStats>('/admin/stats');
  },

  queue() {
    return request<{ pending: Prompt[]; reports: AdminReport[] }>('/admin/queue');
  },

  prompts(
    params: {
      q?: string;
      status?: string;
      tags?: string;
      cursor?: string;
      limit?: number;
    } = {},
  ) {
    return request<PromptPage>(`/admin/prompts${buildQuery(params)}`);
  },

  prompt(id: string) {
    return request<{ prompt: Prompt }>(`/admin/prompts/${id}`);
  },

  updatePrompt(id: string, body: Record<string, unknown>) {
    return request<{ prompt: Prompt }>(`/admin/prompts/${id}`, {
      method: 'PATCH',
      body,
    });
  },

  batchUpdatePrompts(input: AdminBatchUpdateInput) {
    return request<AdminBatchUpdateResult>('/admin/prompts/batch', {
      method: 'POST',
      body: input,
    });
  },

  unpublishPrompt(id: string) {
    return request<{ prompt: Prompt }>(`/prompts/${id}/unpublish`, {
      method: 'POST',
    });
  },

  publishPrompt(id: string, note?: string) {
    return request<{ prompt: Prompt }>(`/admin/prompts/${id}/publish`, {
      method: 'POST',
      body: { note },
    });
  },

  blockPrompt(id: string, reason: string) {
    return request<{ prompt: Prompt }>(`/admin/prompts/${id}/block`, {
      method: 'POST',
      body: { reason },
    });
  },

  unblockPrompt(id: string) {
    return request<{ prompt: Prompt }>(`/admin/prompts/${id}/unblock`, {
      method: 'POST',
    });
  },

  deletePrompt(id: string) {
    return request<{ prompt: Prompt }>(`/admin/prompts/${id}`, { method: 'DELETE' });
  },

  restorePrompt(id: string) {
    return request<{ prompt: Prompt }>(`/admin/prompts/${id}/restore`, {
      method: 'POST',
    });
  },

  resolveReport(id: string, action: 'resolve' | 'dismiss') {
    return request<void>(`/admin/reports/${id}/resolve`, {
      method: 'POST',
      body: { action },
    });
  },

  tags(q?: string) {
    return request<{ data: Tag[] }>(`/admin/tags${buildQuery({ q, limit: 500 })}`);
  },

  createTag(input: { nameZh: string; nameEn?: string | null; category?: string | null }) {
    return request<{ tag: Tag }>('/admin/tags', { method: 'POST', body: input });
  },

  updateTag(
    id: string,
    input: {
      nameZh?: string;
      nameEn?: string | null;
      category?: string | null;
      status?: 'active' | 'hidden';
      aliases?: string[];
    },
  ) {
    return request<{ tag: Tag }>(`/admin/tags/${id}`, { method: 'PATCH', body: input });
  },

  mergeTags(sourceId: string, targetId: string) {
    return request<{ tag: Tag }>('/admin/tags/merge', {
      method: 'POST',
      body: { sourceId, targetId },
    });
  },

  users(params: { q?: string; status?: string; limit?: number } = {}) {
    return request<{ data: AdminUser[] }>(`/admin/users${buildQuery(params)}`);
  },

  createUser(input: {
    username: string;
    email: string;
    password: string;
    nickname?: string | null;
    role: 'user' | 'admin';
  }) {
    return request<{ user: AdminUser }>('/admin/users', { method: 'POST', body: input });
  },

  updateUser(
    id: string,
    input: {
      nickname?: string | null;
      email?: string;
      role?: 'user' | 'admin';
      password?: string;
    },
  ) {
    return request<{ user: AdminUser }>(`/admin/users/${id}`, {
      method: 'PATCH',
      body: input,
    });
  },

  suspendUser(id: string) {
    return request<void>(`/admin/users/${id}/suspend`, { method: 'POST' });
  },

  activateUser(id: string) {
    return request<void>(`/admin/users/${id}/activate`, { method: 'POST' });
  },

  deleteUser(id: string) {
    return request<void>(`/admin/users/${id}`, { method: 'DELETE' });
  },

  settings() {
    return request<{ settings: AdminSettings }>('/admin/settings');
  },

  llmConfigs() {
    return request<LlmAdminConfig>('/admin/ai');
  },

  addLlmConfig(input: Record<string, unknown>) {
    return request<LlmAdminConfig>('/admin/ai/configs', {
      method: 'POST',
      body: input,
    });
  },

  updateLlmConfig(id: string, input: Record<string, unknown>) {
    return request<LlmAdminConfig>(`/admin/ai/configs/${id}`, {
      method: 'PATCH',
      body: input,
    });
  },

  deleteLlmConfig(id: string) {
    return request<LlmAdminConfig>(`/admin/ai/configs/${id}`, {
      method: 'DELETE',
    });
  },

  reorderLlmConfigs(ids: string[]) {
    return request<LlmAdminConfig>('/admin/ai/configs/reorder', {
      method: 'POST',
      body: { ids },
    });
  },

  testLlmConfig(id: string) {
    return request<{ ok: boolean; id: string; label: string; model: string; latencyMs: number }>(
      `/admin/ai/configs/${id}/test`,
      { method: 'POST' },
    );
  },

  aiModels(input: { configId?: string; baseUrl?: string; apiKey?: string } = {}) {
    return request<AiModelList>('/admin/ai/models', {
      method: 'POST',
      body: input,
    });
  },

  reasoningEfforts(input: { configId?: string; baseUrl?: string; apiKey?: string; model: string }) {
    return request<ReasoningEffortList>('/admin/ai/reasoning-efforts', {
      method: 'POST',
      body: input,
    });
  },

  updateSettings(input: Record<string, unknown>) {
    return request<{ settings: AdminSettings }>('/admin/settings', {
      method: 'PATCH',
      body: input,
    });
  },

  async uploadModulePreview(module: 'chrome' | 'comfyui', file: File) {
    const headers = new Headers();
    const csrf = readCookie('pa_csrf');
    if (csrf) headers.set('x-csrf-token', csrf);

    const form = new FormData();
    form.append('file', file);
    form.append('module', module);

    const response = await fetch(`${BASE}${withAdminApiPath('/admin/settings/module-previews')}`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: form,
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

    return (await response.json()) as { key: string; url: string };
  },

  deleteModulePreview(module: 'chrome' | 'comfyui', key: string) {
    return request<void>('/admin/settings/module-previews', {
      method: 'DELETE',
      body: { module, key },
    });
  },

  shareLinks() {
    return request<{ links: AdminShareLink[] }>('/admin/share-links');
  },

  createShareLink(input: {
    url: string;
    title?: string;
    description?: string;
    tags?: string[];
    active?: boolean;
    recommended?: boolean;
  }) {
    return request<{ link: AdminShareLink }>('/admin/share-links', {
      method: 'POST',
      body: input,
    });
  },

  updateShareLink(
    id: string,
    input: {
      url?: string;
      title?: string;
      description?: string;
      tags?: string[];
      active?: boolean;
      recommended?: boolean;
    },
  ) {
    return request<{ link: AdminShareLink }>(`/admin/share-links/${id}`, {
      method: 'PATCH',
      body: input,
    });
  },

  deleteShareLink(id: string) {
    return request<void>(`/admin/share-links/${id}`, { method: 'DELETE' });
  },

  reorderShareLinks(ids: string[]) {
    return request<{ links: AdminShareLink[] }>('/admin/share-links/reorder', {
      method: 'POST',
      body: { ids },
    });
  },

  translationConfig() {
    return request<{ config: TranslationAdminConfig }>('/admin/translation');
  },

  translationPreview(input: {
    text: string;
    from: 'zh' | 'en' | 'auto';
    to: 'zh' | 'en';
    kind?: TranslationScope;
  }) {
    return request<{ preview: TranslationPromptPreview }>('/admin/translation/preview', {
      method: 'POST',
      body: input,
    });
  },

  streamTranslation(
    input: TranslationStreamInput,
    onEvent: (event: TranslationStreamEvent) => void,
    signal?: AbortSignal,
  ) {
    return readTranslationStream('/admin/translation/stream', input, onEvent, signal);
  },

  setTranslationMode(mode: TranslationMode) {
    return request<{ config: TranslationAdminConfig }>('/admin/translation', {
      method: 'PATCH',
      body: { mode },
    });
  },

  setTranslationPreview(preview: boolean) {
    return request<{ config: TranslationAdminConfig }>('/admin/translation', {
      method: 'PATCH',
      body: { preview },
    });
  },

  addTranslationApi(input: {
    provider: TranslationProvider;
    label?: string;
    apiKey: string;
    secretKey?: string;
    region?: string;
    maxChars?: number;
    scopes?: TranslationScope[];
    enabled?: boolean;
  }) {
    return request<{ config: TranslationAdminConfig }>('/admin/translation/apis', {
      method: 'POST',
      body: input,
    });
  },

  updateTranslationApi(
    id: string,
    input: {
      label?: string;
      apiKey?: string;
      secretKey?: string;
      region?: string;
      maxChars?: number;
      scopes?: TranslationScope[];
      enabled?: boolean;
      clearApiKey?: boolean;
    },
  ) {
    return request<{ config: TranslationAdminConfig }>(`/admin/translation/apis/${id}`, {
      method: 'PATCH',
      body: input,
    });
  },

  deleteTranslationApi(id: string) {
    return request<{ config: TranslationAdminConfig }>(`/admin/translation/apis/${id}`, {
      method: 'DELETE',
    });
  },

  reorderTranslationApis(ids: string[]) {
    return request<{ config: TranslationAdminConfig }>('/admin/translation/apis/reorder', {
      method: 'POST',
      body: { ids },
    });
  },

  mediaOverview() {
    return request<AdminMediaOverview>('/admin/media/overview');
  },

  testR2() {
    return request<{ ok: boolean; bucket: string; latencyMs: number }>('/admin/media/test', {
      method: 'POST',
    });
  },

  purgeDeletedMedia() {
    return request<{ prompts: number; media: number; bytes: number }>(
      '/admin/media/purge-deleted',
      { method: 'POST' },
    );
  },

  startMigration() {
    return request<{ job: MediaMigrationJob }>('/admin/media/migration', { method: 'POST' });
  },

  setMigration(id: string, action: 'pause' | 'resume' | 'cancel') {
    return request<{ job: MediaMigrationJob }>(`/admin/media/migration/${id}/${action}`, {
      method: 'POST',
    });
  },

  retryMedia(id: string) {
    return request<{ ok: boolean }>(`/admin/media/retry/${id}`, { method: 'POST' });
  },
};

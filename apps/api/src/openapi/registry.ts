import { OpenAPIRegistry, extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

extendZodWithOpenApi(z);

export const registry = new OpenAPIRegistry();

registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'API Key',
});

registry.registerComponent('securitySchemes', 'cookieAuth', {
  type: 'apiKey',
  in: 'cookie',
  name: 'pa_session',
});

const healthResponse = z.object({
  ok: z.boolean(),
  name: z.string(),
  version: z.string(),
  env: z.string(),
  uptime: z.number(),
  now: z.string(),
});

const errorResponse = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional(),
  }),
});

const publicUser = z.object({
  id: z.string().uuid(),
  username: z.string(),
  nickname: z.string().nullable(),
  email: z.string().email(),
  role: z.enum(['user', 'admin', 'system']),
  avatarMediaId: z.string().uuid().nullable(),
  website: z.string().nullable(),
  bio: z.string().nullable(),
  locale: z.string(),
  nsfwPref: z.boolean(),
  emailVerified: z.boolean(),
  avatarUrl: z.string().nullable(),
  deletionRequestedAt: z.string().nullable(),
  createdAt: z.string(),
});

const apiKey = z.object({
  id: z.string().uuid(),
  name: z.string(),
  keyPrefix: z.string(),
  last4: z.string(),
  scopes: z.array(z.string()),
  lastUsedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  createdAt: z.string(),
});

const authResponse = z.object({
  user: publicUser,
  authKind: z.literal('session'),
  features: z.object({ translate: z.boolean() }),
});

const meResponse = z.object({
  user: publicUser,
  authKind: z.enum(['session', 'apiKey']),
  scopes: z.array(z.string()),
  features: z.object({ translate: z.boolean() }),
});

const registerRequest = z.object({
  username: z.string().min(3).max(32),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  nickname: z.string().max(50).optional(),
  locale: z.enum(['zh-CN', 'en']).optional(),
});

const loginRequest = z.object({
  identifier: z.string().min(1).max(254),
  password: z.string().min(1).max(128),
});

const forgotRequest = z.object({ email: z.string().email() });
const resetRequest = z.object({ token: z.string(), password: z.string().min(8).max(128) });
const verifyRequest = z.object({ token: z.string() });

const updateMeRequest = z.object({
  nickname: z.string().max(50).nullable().optional(),
  website: z.string().nullable().optional(),
  bio: z.string().max(500).nullable().optional(),
  locale: z.enum(['zh-CN', 'en']).optional(),
  nsfwPref: z.boolean().optional(),
  avatarMediaId: z.string().uuid().nullable().optional(),
});

const changePasswordRequest = z.object({
  currentPassword: z.string(),
  newPassword: z.string().min(8).max(128),
});

const createApiKeyRequest = z.object({
  name: z.string().min(1).max(50),
});

const createApiKeyResponse = z.object({
  key: z.string(),
  apiKey,
});

const okResponse = z.object({ ok: z.boolean() });
const verifiedResponse = z.object({ verified: z.boolean() });

registry.register('Health', healthResponse);
registry.register('ErrorResponse', errorResponse);
registry.register('PublicUser', publicUser);
registry.register('ApiKey', apiKey);
registry.register('AuthResponse', authResponse);
registry.register('MeResponse', meResponse);

registry.registerPath({
  method: 'get',
  path: '/healthz',
  tags: ['system'],
  summary: 'Liveness probe',
  responses: {
    200: {
      description: 'Service is alive',
      content: { 'application/json': { schema: healthResponse } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/healthz/ready',
  tags: ['system'],
  summary: 'Readiness probe (checks PostgreSQL)',
  responses: {
    200: {
      description: 'Database reachable',
      content: {
        'application/json': {
          schema: z.object({ ok: z.boolean(), db: z.string() }),
        },
      },
    },
    500: {
      description: 'Database unreachable',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/register',
  tags: ['auth'],
  summary: 'Register a user (email verification is optional, not blocking)',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: registerRequest } },
    },
  },
  responses: {
    201: {
      description: 'Registered and logged in',
      content: { 'application/json': { schema: authResponse } },
    },
    409: {
      description: 'Email or username already registered',
      content: { 'application/json': { schema: errorResponse } },
    },
    422: {
      description: 'Validation failed',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/login',
  tags: ['auth'],
  summary: 'Login with username or email',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: loginRequest } },
    },
  },
  responses: {
    200: {
      description: 'Logged in',
      content: { 'application/json': { schema: authResponse } },
    },
    401: {
      description: 'Invalid credentials',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/logout',
  tags: ['auth'],
  summary: 'Logout (session only)',
  security: [{ cookieAuth: [] }],
  responses: {
    204: { description: 'Logged out' },
    403: {
      description: 'Missing CSRF token or API key used',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/auth/me',
  tags: ['auth'],
  summary: 'Current user (session or API key)',
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  responses: {
    200: {
      description: 'Current user',
      content: { 'application/json': { schema: meResponse } },
    },
    401: {
      description: 'Not authenticated',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/password/forgot',
  tags: ['auth'],
  summary: 'Request a password reset email',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: forgotRequest } },
    },
  },
  responses: { 202: { description: 'Accepted (never reveals account existence)' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/password/reset',
  tags: ['auth'],
  summary: 'Reset password with an email token',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: resetRequest } },
    },
  },
  responses: {
    204: { description: 'Password updated; sessions and API keys revoked' },
    422: {
      description: 'Invalid or expired token',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/email/verify/request',
  tags: ['auth'],
  summary: 'Send (or resend) a verification email',
  security: [{ cookieAuth: [] }],
  responses: {
    202: {
      description: 'Verification email sent',
      content: { 'application/json': { schema: okResponse } },
    },
    200: {
      description: 'Already verified',
      content: { 'application/json': { schema: verifiedResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/email/verify',
  tags: ['auth'],
  summary: 'Verify email with a token',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: verifyRequest } },
    },
  },
  responses: {
    200: {
      description: 'Email verified',
      content: { 'application/json': { schema: verifiedResponse } },
    },
    422: {
      description: 'Invalid or expired token',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/me',
  tags: ['me'],
  summary: 'Current user profile',
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  responses: {
    200: {
      description: 'Current user',
      content: { 'application/json': { schema: meResponse } },
    },
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/me',
  tags: ['me'],
  summary: 'Update profile and preferences (session only)',
  security: [{ cookieAuth: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: updateMeRequest } },
    },
  },
  responses: {
    200: {
      description: 'Updated user',
      content: { 'application/json': { schema: z.object({ user: publicUser }) } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/me/password',
  tags: ['me'],
  summary: 'Change password (revokes other sessions and API keys)',
  security: [{ cookieAuth: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: changePasswordRequest } },
    },
  },
  responses: { 204: { description: 'Password changed' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/me/api-keys',
  tags: ['api-keys'],
  summary: 'List API keys (secrets are never returned)',
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: 'API keys',
      content: {
        'application/json': {
          schema: z.object({ data: z.array(apiKey) }),
        },
      },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/me/api-keys',
  tags: ['api-keys'],
  summary: 'Create an API key (plaintext returned once)',
  security: [{ cookieAuth: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: createApiKeyRequest } },
    },
  },
  responses: {
    201: {
      description: 'Created',
      content: { 'application/json': { schema: createApiKeyResponse } },
    },
    403: {
      description: 'Active key limit reached',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/me/api-keys/{id}/rotate',
  tags: ['api-keys'],
  summary: 'Rotate an API key (old secret invalid immediately)',
  security: [{ cookieAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
  },
  responses: {
    200: {
      description: 'Rotated',
      content: { 'application/json': { schema: createApiKeyResponse } },
    },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/me/api-keys/{id}',
  tags: ['api-keys'],
  summary: 'Revoke an API key',
  security: [{ cookieAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
  },
  responses: { 204: { description: 'Revoked' } },
});

const mediaSchema = z.object({
  id: z.string().uuid(),
  width: z.number(),
  height: z.number(),
  mime: z.string(),
  bytes: z.number(),
  blurhash: z.string().nullable(),
  status: z.enum(['temp', 'active', 'deleted']),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
  url: z.string(),
  variants: z.object({ s: z.string(), m: z.string(), l: z.string() }),
  variantSizes: z.array(
    z.object({ name: z.string(), width: z.number(), height: z.number(), bytes: z.number() }),
  ),
});

registry.register('Media', mediaSchema);

const mediaResponse = z.object({ media: mediaSchema });

registry.registerPath({
  method: 'post',
  path: '/api/v1/media',
  tags: ['media'],
  summary: 'Upload an image (multipart/form-data, field "file")',
  security: [{}, { cookieAuth: [] }, { bearerAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'multipart/form-data': {
          schema: {
            type: 'object',
            properties: { file: { type: 'string', format: 'binary' } },
            required: ['file'],
          },
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Media created (temp, 24h)',
      content: { 'application/json': { schema: mediaResponse } },
    },
    403: {
      description: 'Quota exceeded',
      content: { 'application/json': { schema: errorResponse } },
    },
    422: {
      description: 'Invalid image',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/media/from-url',
  tags: ['media'],
  summary: 'Download a remote image into local upload storage (SSRF protected)',
  security: [{}, { cookieAuth: [] }, { bearerAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'application/json': { schema: z.object({ url: z.string().url().max(2048) }) },
      },
    },
  },
  responses: {
    201: {
      description: 'Media created (temp, 24h)',
      content: { 'application/json': { schema: mediaResponse } },
    },
    422: {
      description: 'Blocked URL or invalid image',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/media/{id}',
  tags: ['media'],
  summary: 'Fetch media by id (signed URL or owner/admin)',
  security: [{}, { cookieAuth: [] }, { bearerAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    query: z.object({
      exp: z.string().optional(),
      sig: z.string().optional(),
      v: z.enum(['orig', 's', 'm', 'l']).optional(),
    }),
  },
  responses: {
    200: {
      description: 'Image bytes',
      content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } },
    },
    404: {
      description: 'Not found or not authorized',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

const tag = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  nameZh: z.string(),
  nameEn: z.string().nullable(),
  category: z.string().nullable(),
  status: z.enum(['active', 'hidden']),
  usageCount: z.number(),
});

const promptAuthor = z.object({
  id: z.string().uuid().nullable(),
  username: z.string(),
  nickname: z.string().nullable(),
  avatarMediaId: z.string().uuid().nullable(),
  website: z.string().nullable(),
});

const promptMedia = z.object({
  id: z.string().uuid(),
  width: z.number(),
  height: z.number(),
  mime: z.string(),
  bytes: z.number(),
  blurhash: z.string().nullable(),
  role: z.enum(['main', 'gallery']),
  sort: z.number(),
  url: z.string(),
  variants: z.record(z.string(), z.string()),
});

const promptReview = z.object({
  status: z.enum(['none', 'pending', 'approved']),
  visibility: z.enum(['private', 'public']),
  contentHash: z.string(),
  reviewedHash: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  note: z.string().nullable(),
  blockedAt: z.string().nullable(),
  blockedReason: z.string().nullable(),
});

const prompt = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  shortCode: z.string(),
  type: z.string(),
  title: z.string().nullable(),
  titleEn: z.string().nullable(),
  promptZh: z.string().nullable(),
  promptEn: z.string().nullable(),
  negativePrompt: z.string().nullable(),
  negativePromptEn: z.string().nullable(),
  langPrimary: z.string().nullable(),
  nsfwLevel: z.number(),
  tags: z.array(tag),
  media: z.array(promptMedia),
  author: promptAuthor,
  source: z.string(),
  sourceUrl: z.string().nullable(),
  sourceSite: z.string().nullable(),
  credit: z.string().nullable(),
  featured: z.boolean(),
  isPublic: z.boolean(),
  isOwner: z.boolean(),
  canEdit: z.boolean(),
  favoritesCount: z.number(),
  viewsCount: z.number(),
  copiesCount: z.number(),
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  favorited: z.boolean(),
  review: promptReview.optional(),
});

const promptPage = z.object({
  data: z.array(prompt),
  nextCursor: z.string().nullable(),
});

const promptResponse = z.object({ prompt });

const createPromptRequest = z.object({
  type: z.literal('image').optional(),
  title: z.string().max(200).optional(),
  titleEn: z.string().max(200).optional(),
  promptZh: z.string().max(20_000).optional(),
  promptEn: z.string().max(20_000).optional(),
  negativePrompt: z.string().max(20_000).optional(),
  negativePromptEn: z.string().max(20_000).optional(),
  nsfwLevel: z.number().int().min(0).max(2).optional(),
  mediaIds: z.array(z.string().uuid()).max(9).optional(),
  tags: z.array(z.string().max(50)).max(10).optional(),
  clientRef: z.string().min(8).max(100).optional(),
  meta: z.record(z.unknown()).optional(),
  source: z.enum(['web', 'extension', 'comfyui', 'api', 'import']).optional(),
  sourceUrl: z.string().url().optional(),
  sourceSite: z.string().max(100).optional(),
  credit: z.string().max(200).optional(),
});

const updatePromptRequest = createPromptRequest.omit({ type: true, source: true });

const folder = z.object({
  id: z.string().uuid(),
  name: z.string(),
  sort: z.number(),
  count: z.number(),
  createdAt: z.string(),
});

registry.register('Prompt', prompt);
registry.register('PromptPage', promptPage);

registry.registerPath({
  method: 'get',
  path: '/api/v1/prompts',
  tags: ['prompts'],
  summary: 'Public prompt feed (approved, hash-confirmed only)',
  request: {
    query: z.object({
      cursor: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(60).optional(),
      type: z.enum(['image', 'video']).optional(),
      q: z.string().max(200).optional(),
      tags: z.string().max(500).optional(),
      tagMode: z.enum(['any', 'all']).optional(),
      sort: z.enum(['newest', 'popular', 'random']).optional(),
      seed: z.string().max(32).optional(),
    }),
  },
  responses: {
    200: {
      description: 'Prompt page',
      content: { 'application/json': { schema: promptPage } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/prompts/{identifier}',
  tags: ['prompts'],
  summary: 'Prompt detail by id, slug or short code',
  request: { params: z.object({ identifier: z.string() }) },
  responses: {
    200: {
      description: 'Prompt detail',
      content: { 'application/json': { schema: promptResponse } },
    },
    404: {
      description: 'Not found or not visible',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/prompts',
  tags: ['prompts'],
  summary: 'Create a private prompt (anonymous or authenticated)',
  security: [{}, { cookieAuth: [] }, { bearerAuth: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: createPromptRequest } },
    },
  },
  responses: {
    201: {
      description: 'Created',
      content: { 'application/json': { schema: promptResponse } },
    },
    409: {
      description: 'Duplicate content',
      content: { 'application/json': { schema: errorResponse } },
    },
    422: {
      description: 'Validation failed',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/prompts/{id}',
  tags: ['prompts'],
  summary: 'Edit an owned prompt; public edits return to pending',
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      required: true,
      content: { 'application/json': { schema: updatePromptRequest } },
    },
  },
  responses: {
    200: {
      description: 'Updated',
      content: { 'application/json': { schema: promptResponse } },
    },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/prompts/{id}',
  tags: ['prompts'],
  summary: 'Soft-delete an owned prompt',
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: { 204: { description: 'Deleted' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/prompts/{id}/publish',
  tags: ['prompts'],
  summary: 'Request publication (or instant republish when hash is unchanged)',
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: {
      description: 'Publication requested or applied',
      content: { 'application/json': { schema: promptResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/prompts/{id}/unpublish',
  tags: ['prompts'],
  summary: 'Withdraw publication',
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: {
      description: 'Unpublished',
      content: { 'application/json': { schema: promptResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/prompts/{id}/favorite',
  tags: ['prompts'],
  summary: 'Add to favorites',
  security: [{ cookieAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      required: false,
      content: {
        'application/json': {
          schema: z.object({ folderId: z.string().uuid().nullable().optional() }),
        },
      },
    },
  },
  responses: { 204: { description: 'Favorited' } },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/prompts/{id}/favorite',
  tags: ['prompts'],
  summary: 'Remove from favorites',
  security: [{ cookieAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: { 204: { description: 'Removed' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/prompts/{id}/report',
  tags: ['prompts'],
  summary: 'Report a prompt',
  security: [{}, { cookieAuth: [] }, { bearerAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            reason: z.enum(['copyright', 'nsfw', 'spam', 'other']),
            detail: z.string().max(1000).optional(),
          }),
        },
      },
    },
  },
  responses: { 202: { description: 'Report accepted' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/prompts/{id}/revisions',
  tags: ['prompts'],
  summary: 'List prompt revisions (owner or admin)',
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: {
      description: 'Revisions',
      content: {
        'application/json': {
          schema: z.object({
            data: z.array(
              z.object({
                id: z.string().uuid(),
                contentHash: z.string(),
                snapshot: z.unknown(),
                editorId: z.string().uuid().nullable(),
                createdAt: z.string(),
              }),
            ),
          }),
        },
      },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/me/prompts',
  tags: ['prompts'],
  summary: 'List own prompts (includes private and pending)',
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  request: {
    query: z.object({
      cursor: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(60).optional(),
      status: z.enum(['private', 'public', 'pending', 'approved']).optional(),
      type: z.enum(['image', 'video']).optional(),
    }),
  },
  responses: {
    200: {
      description: 'Prompt page',
      content: { 'application/json': { schema: promptPage } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/me/favorites',
  tags: ['prompts'],
  summary: 'List favorites',
  security: [{ cookieAuth: [] }],
  request: {
    query: z.object({
      cursor: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(60).optional(),
      folderId: z.string().uuid().optional(),
    }),
  },
  responses: {
    200: {
      description: 'Prompt page',
      content: { 'application/json': { schema: promptPage } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/me/favorite-folders',
  tags: ['prompts'],
  summary: 'List favorite folders',
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: 'Folders',
      content: { 'application/json': { schema: z.object({ data: z.array(folder) }) } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/me/favorite-folders',
  tags: ['prompts'],
  summary: 'Create a favorite folder',
  security: [{ cookieAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({ name: z.string().min(1).max(50), sort: z.number().optional() }),
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Created',
      content: { 'application/json': { schema: z.object({ folder }) } },
    },
  },
});

const adminUser = z.object({
  id: z.string().uuid(),
  username: z.string(),
  email: z.string(),
  nickname: z.string().nullable(),
  role: z.string(),
  status: z.string(),
  avatarUrl: z.string().nullable(),
  emailVerified: z.boolean(),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
  deletedAt: z.string().nullable(),
  promptCount: z.number(),
});

const adminSettings = z.object({
  siteName: z.string(),
  siteDescription: z.string(),
  registrationEnabled: z.boolean(),
  uploadMaxBytes: z.number(),
  llmConfigs: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      baseUrl: z.string(),
      model: z.string(),
      enabled: z.boolean(),
      reverse: z.boolean(),
      translate: z.boolean(),
      reasoningEffort: z.string().nullable(),
      maxTokens: z.number(),
      temperature: z.number(),
      apiKeyMasked: z.string().nullable(),
      hasKey: z.boolean(),
    }),
  ),
  reversePrompt: z.string().nullable(),
  translationPrompt: z.string().nullable(),
});

const aiJob = z.object({
  id: z.string().uuid(),
  status: z.enum(['queued', 'running', 'succeeded', 'failed']),
  result: z.unknown().nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  cached: z.boolean(),
  attempts: z.number(),
  media: mediaSchema.nullable(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/ai/reverse',
  tags: ['ai'],
  summary: 'Queue reverse-prompt analysis for an uploaded image',
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'multipart/form-data': {
          schema: z.object({
            file: z.string().openapi({ type: 'string', format: 'binary' }),
          }),
        },
      },
    },
  },
  responses: {
    202: {
      description: 'Queued job',
      content: { 'application/json': { schema: z.object({ job: aiJob }) } },
    },
    429: {
      description: 'Daily quota exceeded',
      content: { 'application/json': { schema: errorResponse } },
    },
    503: {
      description: 'AI not configured',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/ai/reverse/url',
  tags: ['ai'],
  summary: 'Queue reverse-prompt analysis for an image URL',
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'application/json': { schema: z.object({ url: z.string().url() }) },
      },
    },
  },
  responses: {
    202: {
      description: 'Queued job',
      content: { 'application/json': { schema: z.object({ job: aiJob }) } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/ai/jobs/{id}',
  tags: ['ai'],
  summary: 'Poll an AI reverse job',
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: {
      description: 'Job status',
      content: { 'application/json': { schema: z.object({ job: aiJob }) } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/ai/configs/{id}/test',
  tags: ['admin'],
  summary: 'Test a configured LLM connectivity',
  security: [{ cookieAuth: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: 'Connection result',
      content: {
        'application/json': {
          schema: z.object({
            ok: z.boolean(),
            id: z.string(),
            label: z.string(),
            model: z.string(),
            latencyMs: z.number(),
          }),
        },
      },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/queue',
  tags: ['admin'],
  summary: 'Pending prompts and open reports',
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: 'Queue',
      content: {
        'application/json': {
          schema: z.object({ pending: z.array(prompt), reports: z.array(z.unknown()) }),
        },
      },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/stats',
  tags: ['admin'],
  summary: 'Admin counters',
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: 'Stats',
      content: {
        'application/json': {
          schema: z.object({
            pending: z.number(),
            openReports: z.number(),
            createdToday: z.number(),
            public: z.number(),
          }),
        },
      },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/prompts/{id}/publish',
  tags: ['admin'],
  summary: 'Approve and publish a prompt',
  security: [{ cookieAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      required: false,
      content: { 'application/json': { schema: z.object({ note: z.string().optional() }) } },
    },
  },
  responses: {
    200: {
      description: 'Published prompt',
      content: { 'application/json': { schema: promptResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/prompts/{id}/block',
  tags: ['admin'],
  summary: 'Block a prompt',
  security: [{ cookieAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      required: true,
      content: { 'application/json': { schema: z.object({ reason: z.string() }) } },
    },
  },
  responses: {
    200: {
      description: 'Blocked prompt',
      content: { 'application/json': { schema: promptResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/prompts/{id}/unblock',
  tags: ['admin'],
  summary: 'Unblock a prompt',
  security: [{ cookieAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: {
      description: 'Unblocked prompt',
      content: { 'application/json': { schema: promptResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/reports/{id}/resolve',
  tags: ['admin'],
  summary: 'Resolve or dismiss a report',
  security: [{ cookieAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({ action: z.enum(['resolve', 'dismiss']) }),
        },
      },
    },
  },
  responses: { 204: { description: 'Handled' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/tags',
  tags: ['admin'],
  summary: 'List all tags including hidden',
  security: [{ cookieAuth: [] }],
  request: {
    query: z.object({
      q: z.string().optional(),
      category: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(200).optional(),
    }),
  },
  responses: {
    200: {
      description: 'Tags',
      content: { 'application/json': { schema: z.object({ data: z.array(tag) }) } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/tags',
  tags: ['admin'],
  summary: 'Create a tag',
  security: [{ cookieAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            nameZh: z.string(),
            nameEn: z.string().nullable().optional(),
            category: z.string().nullable().optional(),
            aliases: z.array(z.string()).optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Created tag',
      content: { 'application/json': { schema: z.object({ tag }) } },
    },
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/admin/tags/{id}',
  tags: ['admin'],
  summary: 'Rename, categorize or hide a tag',
  security: [{ cookieAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            nameZh: z.string().optional(),
            nameEn: z.string().nullable().optional(),
            category: z.string().nullable().optional(),
            status: z.enum(['active', 'hidden']).optional(),
            aliases: z.array(z.string()).optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Updated tag',
      content: { 'application/json': { schema: z.object({ tag }) } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/tags/merge',
  tags: ['admin'],
  summary: 'Merge a tag into another',
  security: [{ cookieAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({ sourceId: z.string().uuid(), targetId: z.string().uuid() }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Target tag',
      content: { 'application/json': { schema: z.object({ tag }) } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/prompts',
  tags: ['admin'],
  summary: 'List prompts for content management',
  security: [{ cookieAuth: [] }],
  request: {
    query: z.object({
      q: z.string().optional(),
      status: z.enum(['pending', 'public', 'private', 'blocked', 'deleted', 'all']).optional(),
      type: z.enum(['image', 'video']).optional(),
      cursor: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(60).optional(),
    }),
  },
  responses: {
    200: {
      description: 'Prompt page',
      content: { 'application/json': { schema: promptPage } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/prompts/{id}',
  tags: ['admin'],
  summary: 'Admin prompt detail (includes deleted)',
  security: [{ cookieAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: {
      description: 'Prompt',
      content: { 'application/json': { schema: promptResponse } },
    },
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/admin/prompts/{id}',
  tags: ['admin'],
  summary: 'Edit or publish a prompt (revises reviewed hash)',
  security: [{ cookieAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      required: true,
      content: { 'application/json': { schema: z.record(z.unknown()) } },
    },
  },
  responses: {
    200: {
      description: 'Updated prompt',
      content: { 'application/json': { schema: promptResponse } },
    },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/admin/prompts/{id}',
  tags: ['admin'],
  summary: 'Soft-delete a prompt',
  security: [{ cookieAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: {
      description: 'Deleted prompt',
      content: { 'application/json': { schema: promptResponse } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/prompts/{id}/restore',
  tags: ['admin'],
  summary: 'Restore a soft-deleted prompt',
  security: [{ cookieAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: {
      description: 'Restored prompt',
      content: { 'application/json': { schema: promptResponse } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/users',
  tags: ['admin'],
  summary: 'List users',
  security: [{ cookieAuth: [] }],
  request: {
    query: z.object({
      q: z.string().optional(),
      status: z.enum(['active', 'suspended', 'deleted', 'all']).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    }),
  },
  responses: {
    200: {
      description: 'Users',
      content: {
        'application/json': { schema: z.object({ data: z.array(adminUser) }) },
      },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/users/{id}/suspend',
  tags: ['admin'],
  summary: 'Suspend a user and revoke sessions',
  security: [{ cookieAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: { 204: { description: 'Suspended' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/users/{id}/activate',
  tags: ['admin'],
  summary: 'Activate a user',
  security: [{ cookieAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: { 204: { description: 'Activated' } },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/admin/users/{id}',
  tags: ['admin'],
  summary: 'Delete a user and hide their public content',
  security: [{ cookieAuth: [] }],
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: { 204: { description: 'Deleted' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/settings',
  tags: ['admin'],
  summary: 'Site settings (AI key masked)',
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: 'Settings',
      content: {
        'application/json': { schema: z.object({ settings: adminSettings }) },
      },
    },
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/admin/settings',
  tags: ['admin'],
  summary: 'Update site and storage settings',
  security: [{ cookieAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            siteName: z.string().optional(),
            siteDescription: z.string().optional(),
            registrationEnabled: z.boolean().optional(),
            uploadMaxBytes: z.number().int().optional(),
            reversePrompt: z.string().nullable().optional(),
            translationPrompt: z.string().nullable().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Settings',
      content: {
        'application/json': { schema: z.object({ settings: adminSettings }) },
      },
    },
  },
});

registry.register('Tag', tag);

const publicProfileUser = z.object({
  id: z.string().uuid(),
  username: z.string(),
  nickname: z.string().nullable(),
  avatarMediaId: z.string().uuid().nullable(),
  avatarUrl: z.string().nullable(),
  website: z.string().nullable(),
  bio: z.string().nullable(),
  createdAt: z.string(),
  publicPromptCount: z.number().int(),
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/users/{username}',
  tags: ['users'],
  summary: 'Public user profile (username or legacy user id)',
  request: { params: z.object({ username: z.string().min(3).max(36) }) },
  responses: {
    200: {
      description: 'Profile',
      content: { 'application/json': { schema: z.object({ user: publicProfileUser }) } },
    },
    404: {
      description: 'Not found',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/users/{username}/tags',
  tags: ['users'],
  summary: 'Tags on user public prompts with per-user counts',
  request: {
    params: z.object({ username: z.string().min(3).max(36) }),
    query: z.object({
      limit: z.coerce.number().int().min(1).max(100).optional(),
    }),
  },
  responses: {
    200: {
      description: 'Tags',
      content: { 'application/json': { schema: z.object({ data: z.array(tag) }) } },
    },
    404: {
      description: 'Not found',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/users/{username}/prompts',
  tags: ['users'],
  summary: 'Public prompts by user (username or legacy user id)',
  request: {
    params: z.object({ username: z.string().min(3).max(36) }),
    query: z.object({
      cursor: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(60).optional(),
      type: z.enum(['image', 'video']).optional(),
      q: z.string().max(200).optional(),
      tags: z.string().max(500).optional(),
      tagMode: z.enum(['any', 'all']).optional(),
      sort: z.enum(['newest', 'popular', 'random']).optional(),
      seed: z.string().max(32).optional(),
    }),
  },
  responses: {
    200: {
      description: 'Prompt page',
      content: { 'application/json': { schema: promptPage } },
    },
    404: {
      description: 'Not found',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/tags',
  tags: ['tags'],
  summary: 'List active tags',
  request: {
    query: z.object({
      q: z.string().max(100).optional(),
      category: z.string().max(50).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    }),
  },
  responses: {
    200: {
      description: 'Tags',
      content: { 'application/json': { schema: z.object({ data: z.array(tag) }) } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/tags/popular',
  tags: ['tags'],
  summary: 'Popular tags',
  request: {
    query: z.object({ limit: z.coerce.number().int().min(1).max(100).optional() }),
  },
  responses: {
    200: {
      description: 'Tags',
      content: { 'application/json': { schema: z.object({ data: z.array(tag) }) } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/tags/suggest',
  tags: ['tags'],
  summary: 'Tag autocomplete',
  request: {
    query: z.object({
      q: z.string().max(100).optional(),
      limit: z.coerce.number().int().min(1).max(50).optional(),
    }),
  },
  responses: {
    200: {
      description: 'Tags',
      content: { 'application/json': { schema: z.object({ data: z.array(tag) }) } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/tags/{slug}',
  tags: ['tags'],
  summary: 'Tag detail',
  request: { params: z.object({ slug: z.string() }) },
  responses: {
    200: {
      description: 'Tag',
      content: { 'application/json': { schema: z.object({ tag }) } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/search/suggest',
  tags: ['tags'],
  summary: 'Search suggestions (tags + prompt titles)',
  request: { query: z.object({ q: z.string().min(1).max(100) }) },
  responses: {
    200: {
      description: 'Suggestions',
      content: {
        'application/json': {
          schema: z.object({
            tags: z.array(tag),
            prompts: z.array(
              z.object({
                id: z.string().uuid(),
                slug: z.string(),
                title: z.string().nullable(),
                titleEn: z.string().nullable(),
              }),
            ),
          }),
        },
      },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/me/prompts/batch-delete',
  tags: ['me'],
  summary: 'Soft-delete multiple owned prompts',
  security: [{ cookieAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({ ids: z.array(z.string().uuid()).min(1).max(50) }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Deleted count',
      content: { 'application/json': { schema: z.object({ deleted: z.number() }) } },
    },
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/me/favorites/{id}',
  tags: ['me'],
  summary: 'Move a favorite to a folder',
  security: [{ cookieAuth: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({ folderId: z.string().uuid().nullable() }),
        },
      },
    },
  },
  responses: { 204: { description: 'Moved' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/me/export',
  tags: ['me'],
  summary: 'Export account data as JSON',
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: 'Export payload',
      content: { 'application/json': { schema: z.record(z.unknown()) } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/me/deletion',
  tags: ['me'],
  summary: 'Request account deletion (7-day cooling-off)',
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: 'Deletion requested',
      content: {
        'application/json': { schema: z.object({ deletionRequestedAt: z.string() }) },
      },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/me/deletion/cancel',
  tags: ['me'],
  summary: 'Cancel account deletion',
  security: [{ cookieAuth: [] }],
  responses: { 204: { description: 'Cancelled' } },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/me/translate',
  tags: ['me'],
  summary: 'Translate prompt text (optional OpenAI-compatible provider)',
  security: [{ cookieAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            text: z.string().min(1).max(5000),
            from: z.enum(['zh', 'en', 'auto']).optional(),
            to: z.enum(['zh', 'en']),
            kind: z.enum(['title', 'prompt']).optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Translated text',
      content: { 'application/json': { schema: z.object({ text: z.string() }) } },
    },
    503: {
      description: 'Translation is not configured',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/ping',
  tags: ['admin'],
  summary: 'Admin guard probe (session + admin role only)',
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: 'Admin access granted',
      content: { 'application/json': { schema: okResponse } },
    },
    403: {
      description: 'Not an admin session',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

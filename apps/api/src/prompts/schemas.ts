import { z } from 'zod';

const promptText = z.string().trim().max(20_000).nullable().optional();

const mediaIds = z
  .array(z.string().uuid())
  .max(9)
  .refine((ids) => new Set(ids).size === ids.length, { message: 'Duplicate media ids.' });

export const createPromptSchema = z
  .object({
    type: z.literal('image').default('image'),
    title: z.string().trim().max(200).nullable().optional(),
    titleEn: z.string().trim().max(200).nullable().optional(),
    promptZh: promptText,
    promptEn: promptText,
    negativePrompt: promptText,
    negativePromptEn: promptText,
    nsfwLevel: z.number().int().min(0).max(2).default(0),
    mediaIds: mediaIds.default([]),
    tags: z.array(z.string().trim().min(1).max(50)).max(10).optional(),
    clientRef: z
      .string()
      .trim()
      .min(8)
      .max(100)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    meta: z.record(z.unknown()).optional(),
    source: z.enum(['web', 'extension', 'comfyui', 'api', 'import']).optional(),
    sourceUrl: z.string().trim().url().max(2048).nullable().optional(),
    sourceSite: z.string().trim().max(100).nullable().optional(),
    credit: z.string().trim().max(200).nullable().optional(),
  })
  .refine((value) => Boolean(value.title || value.titleEn || value.promptZh?.trim() || value.promptEn?.trim()), {
    message: 'At least one of title, titleEn, promptZh or promptEn is required.',
  });

export const updatePromptSchema = z
  .object({
    title: z.string().trim().max(200).nullable().optional(),
    titleEn: z.string().trim().max(200).nullable().optional(),
    promptZh: promptText,
    promptEn: promptText,
    negativePrompt: promptText,
    negativePromptEn: promptText,
    nsfwLevel: z.number().int().min(0).max(2).optional(),
    mediaIds: mediaIds.optional(),
    tags: z.array(z.string().trim().min(1).max(50)).max(10).optional(),
    clientRef: z
      .string()
      .trim()
      .min(8)
      .max(100)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    meta: z.record(z.unknown()).optional(),
    sourceUrl: z.string().trim().url().max(2048).nullable().optional(),
    sourceSite: z.string().trim().max(100).nullable().optional(),
    credit: z.string().trim().max(200).nullable().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field is required.',
  });

export const adminEditPromptSchema = z
  .object({
    title: z.string().trim().max(200).nullable().optional(),
    titleEn: z.string().trim().max(200).nullable().optional(),
    promptZh: promptText,
    promptEn: promptText,
    negativePrompt: promptText,
    negativePromptEn: promptText,
    nsfwLevel: z.number().int().min(0).max(2).optional(),
    adminNsfwLevel: z.number().int().min(0).max(2).nullable().optional(),
    mediaIds: mediaIds.optional(),
    tags: z.array(z.string().trim().min(1).max(50)).max(10).optional(),
    clientRef: z
      .string()
      .trim()
      .min(8)
      .max(100)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    meta: z.record(z.unknown()).optional(),
    featured: z.boolean().optional(),
    reviewNote: z.string().trim().max(1000).nullable().optional(),
    publish: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field is required.',
  });

export const adminBatchUpdatePromptSchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(50),
    visibility: z.enum(['public', 'private']).optional(),
    nsfwLevel: z.number().int().min(0).max(2).optional(),
    ownerId: z.string().uuid().nullable().optional(),
  })
  .refine(
    (value) =>
      value.visibility !== undefined ||
      value.nsfwLevel !== undefined ||
      value.ownerId !== undefined,
    { message: 'At least one batch field is required.' },
  );

export const publishPromptSchema = z.object({
  note: z.string().trim().max(1000).optional(),
});

export const blockPromptSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});

export const reportPromptSchema = z.object({
  reason: z.enum(['copyright', 'nsfw', 'spam', 'other']),
  detail: z.string().trim().max(1000).optional(),
});

export const resolveReportSchema = z.object({
  action: z.enum(['resolve', 'dismiss']),
});

export const favoriteSchema = z
  .object({
    folderId: z.string().uuid().nullable().optional(),
  })
  .default({});

export const folderSchema = z.object({
  name: z.string().trim().min(1).max(50),
  sort: z.number().int().min(0).max(9999).optional(),
});

export const folderUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(50).optional(),
    sort: z.number().int().min(0).max(9999).optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field is required.',
  });

export const listQuerySchema = z.object({
  cursor: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(60).default(24),
  type: z.enum(['image', 'video']).optional(),
  status: z.enum(['private', 'public', 'pending', 'approved']).optional(),
  folderId: z.string().uuid().optional(),
  tab: z.enum(['pending', 'reports']).optional(),
  q: z.string().trim().max(200).optional(),
  tags: z.string().trim().max(500).optional(),
  tagMode: z.enum(['any', 'all']).default('any'),
  sort: z.enum(['newest', 'popular', 'random']).default('newest'),
  seed: z.string().trim().max(32).optional(),
  nsfw: z.enum(['0', '1']).transform((value) => value === '1').optional(),
});

export type CreatePromptInput = z.infer<typeof createPromptSchema>;
export type UpdatePromptInput = z.infer<typeof updatePromptSchema>;
export type AdminEditPromptInput = z.infer<typeof adminEditPromptSchema>;

export const batchDeleteSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(50),
});

export const moveFavoriteSchema = z.object({
  folderId: z.string().uuid().nullable(),
});

export const adminPromptQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(['pending', 'public', 'private', 'blocked', 'deleted', 'all']).optional(),
  type: z.enum(['image', 'video']).optional(),
  tags: z.string().trim().max(500).optional(),
  cursor: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(60).default(24),
});

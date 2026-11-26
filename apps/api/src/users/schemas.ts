import { z } from 'zod';

export const userTagsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(40),
});

export const userPromptsQuerySchema = z.object({
  cursor: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(60).default(24),
  type: z.enum(['image', 'video']).optional(),
  q: z.string().trim().max(200).optional(),
  tags: z.string().trim().max(500).optional(),
  tagMode: z.enum(['any', 'all']).default('any'),
  sort: z.enum(['newest', 'popular', 'random']).default('newest'),
  seed: z.string().trim().max(32).optional(),
  nsfw: z.enum(['0', '1']).transform((value) => value === '1').optional(),
});
import { z } from 'zod';

export const localeSchema = z.enum(['zh-CN', 'en']);

const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters.')
  .max(32, 'Username must be at most 32 characters.')
  .regex(
    /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/,
    'Username may only contain letters, numbers, dot, dash and underscore.',
  );

const emailSchema = z.string().trim().toLowerCase().email('Invalid email address.');

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be at most 128 characters.')
  .regex(/[A-Za-z]/, 'Password must contain a letter.')
  .regex(/[0-9]/, 'Password must contain a number.');

export const registerSchema = z.object({
  username: usernameSchema,
  email: emailSchema,
  password: passwordSchema,
  nickname: z.string().trim().max(50).optional(),
  locale: localeSchema.optional(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(128),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(10).max(200),
  password: passwordSchema,
});

export const emailVerifySchema = z.object({
  token: z.string().trim().min(10).max(200),
});

export const updateMeSchema = z
  .object({
    nickname: z.string().trim().max(50).nullable().optional(),
    website: z.string().trim().max(200).url('Invalid URL.').or(z.literal('')).nullable().optional(),
    bio: z.string().trim().max(500).nullable().optional(),
    locale: localeSchema.optional(),
    nsfwPref: z.boolean().optional(),
    avatarMediaId: z.string().uuid().nullable().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field is required.',
  });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});

export const createApiKeySchema = z.object({
  name: z.string().trim().min(1).max(50),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateMeInput = z.infer<typeof updateMeSchema>;

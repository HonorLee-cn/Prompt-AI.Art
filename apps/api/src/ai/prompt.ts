import { z } from 'zod';

export const reverseResultSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    promptZh: z.string().trim().max(20_000).default(''),
    promptEn: z.string().trim().max(20_000).default(''),
    negativePrompt: z.string().trim().max(20_000).default(''),
    nsfwLevel: z.coerce.number().int().min(0).max(2).default(0),
  })
  .refine((value) => Boolean(value.promptZh || value.promptEn), {
    message: 'At least one prompt language is required.',
  });

export type ReverseResult = z.infer<typeof reverseResultSchema>;

export const SYSTEM_PROMPT = `You are an expert prompt reverse-engineer for AI image generation.
Analyze the provided image and return a strict JSON object with these fields:
- title: short descriptive title (max 80 chars)
- promptZh: natural Simplified Chinese prompt; leave empty when target language is English
- promptEn: English prompt with comma-separated keywords; leave empty when target language is Chinese
- negativePrompt: short negative prompt in the target language (may be empty)
- nsfwLevel: integer 0 (safe), 1 (suggestive) or 2 (explicit)

Do not output tags. Return only valid JSON, without markdown fences, comments or explanations.
Use the target language for the title, prompt and negative prompt.
Prefer concrete visual details. Do not invent artist names if uncertain.`;

export function parseJsonObject(content: string): unknown {
  const trimmed = content
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No JSON object found');
  return JSON.parse(trimmed.slice(start, end + 1));
}

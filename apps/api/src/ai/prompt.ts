import { z } from 'zod';

export const reverseResultSchema = z.object({
  title: z.string().trim().min(1).max(200),
  promptZh: z.string().trim().min(1).max(20_000),
  promptEn: z.string().trim().min(1).max(20_000),
  negativePrompt: z.string().trim().max(20_000).default(''),
  nsfwLevel: z.coerce.number().int().min(0).max(2).default(0),
  tags: z.array(z.string().trim().min(1).max(50)).max(10).default([]),
});

export type ReverseResult = z.infer<typeof reverseResultSchema>;

export const SYSTEM_PROMPT = `You are an expert prompt reverse-engineer for AI image generation.
Analyze the provided image and return a strict JSON object with these fields:
- title: short descriptive title (max 80 chars)
- promptZh: natural Simplified Chinese prompt describing subject, style, composition, lighting, colors, camera and medium
- promptEn: English prompt with comma-separated keywords suitable for Stable Diffusion/Flux
- negativePrompt: short English negative prompt (may be empty)
- nsfwLevel: integer 0 (safe), 1 (suggestive) or 2 (explicit)
- tags: 3-8 short Chinese tag strings

Return only valid JSON, without markdown fences, comments or explanations.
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

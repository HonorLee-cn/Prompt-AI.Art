import { createHash } from 'node:crypto';

export interface PromptContentInput {
  type: string;
  title: string | null;
  titleEn: string | null;
  promptZh: string | null;
  promptEn: string | null;
  negativePrompt: string | null;
  negativePromptEn: string | null;
  nsfwLevel: number;
  media: Array<{ kind: string; sha256: string }>;
}

export function normalizeText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const normalized = value.normalize('NFC').replace(/\s+/g, ' ').trim();
  return normalized.length > 0 ? normalized : null;
}

export function computeContentHash(input: PromptContentInput): string {
  const media = input.media
    .map((item) => ({ kind: item.kind, sha256: item.sha256 }))
    .sort((a, b) => a.sha256.localeCompare(b.sha256) || a.kind.localeCompare(b.kind));

  const payload = {
    type: input.type,
    title: normalizeText(input.title),
    titleEn: normalizeText(input.titleEn),
    promptZh: normalizeText(input.promptZh),
    promptEn: normalizeText(input.promptEn),
    negativePrompt: normalizeText(input.negativePrompt),
    negativePromptEn: normalizeText(input.negativePromptEn),
    nsfwLevel: input.nsfwLevel,
    media,
  };

  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

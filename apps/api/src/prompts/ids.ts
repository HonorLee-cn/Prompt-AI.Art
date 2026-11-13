import { randomBytes } from 'node:crypto';

export function makeShortCode(): string {
  return randomBytes(6).toString('base64url');
}

export function slugify(source: string): string {
  const base = source
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  return base.length > 0 ? base : 'prompt';
}

export function makeSlug(input: {
  title?: string | null;
  promptZh?: string | null;
  promptEn?: string | null;
  shortCode: string;
}): string {
  const source = input.title || input.promptEn || input.promptZh || 'prompt';
  return `${slugify(source)}-${input.shortCode}`;
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

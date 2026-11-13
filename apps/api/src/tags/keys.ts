import { createHash } from 'node:crypto';

export function normalizeTagKey(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function tagSlug(value: string): string {
  const slug = normalizeTagKey(value)
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  if (slug.length > 0) return slug;
  return `tag-${createHash('sha1').update(value).digest('hex').slice(0, 8)}`;
}

export function parseTagNames(input: string[] | undefined): string[] {
  if (!input) return [];

  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of input) {
    const name = raw.normalize('NFKC').trim().replace(/\s+/g, ' ');
    if (!name) continue;

    const key = normalizeTagKey(name);
    if (seen.has(key)) continue;

    seen.add(key);
    result.push(name);
  }

  return result.slice(0, 10);
}

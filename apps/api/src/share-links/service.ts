import { asc, desc, eq, max } from 'drizzle-orm';
import { db } from '../db/client';
import { shareLinks } from '../db/schema';
import { AppError } from '../errors';
import { assertPublicHttpUrl, downloadRemoteImage } from '../media/ssrf';

export interface ShareLinkInput {
  url: string;
  title?: string;
  description?: string;
  tags?: string[];
  active?: boolean;
  recommended?: boolean;
}

export interface PublicShareLink {
  id: string;
  url: string;
  title: string;
  description: string;
  tags: string[];
  faviconUrl: string | null;
  recommended: boolean;
}

export interface ShareLinkTagCount {
  name: string;
  count: number;
}

export interface PublicShareLinks {
  links: PublicShareLink[];
  tags: ShareLinkTagCount[];
}

export interface AdminShareLink extends PublicShareLink {
  active: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const MAX_TAGS = 12;
const MAX_TAG_LENGTH = 30;
const MAX_DESCRIPTION = 4000;
const MAX_TITLE = 200;
const MAX_FAVICON_LENGTH = 2048;

export function normalizeShareTags(input: string[] | undefined): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of input ?? []) {
    const name = raw.trim().replace(/^#/, '').trim();
    if (!name || name.length > MAX_TAG_LENGTH) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(name);
    if (result.length >= MAX_TAGS) break;
  }
  return result;
}

async function normalizeShareUrl(raw: string): Promise<string> {
  const value = raw.trim();
  if (!value) throw new AppError('VALIDATION_FAILED', '链接不能为空。');
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  const url = await assertPublicHttpUrl(candidate);
  url.hash = '';
  return url.toString();
}

function fallbackTitle(url: URL): string {
  return url.hostname.replace(/^www\./i, '') || url.toString();
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function attr(tag: string, name: string): string | null {
  const match = tag.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  const value = match?.[2] ?? match?.[3] ?? match?.[4];
  return value ? decodeEntities(value.trim()) : null;
}

function resolveFaviconUrl(href: string, pageUrl: URL): string | null {
  const value = href.trim();
  if (!value) return null;
  try {
    const url = new URL(value, pageUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const result = url.toString();
    return result.length <= MAX_FAVICON_LENGTH ? result : null;
  } catch {
    return null;
  }
}

async function discoverPageMeta(url: URL): Promise<{ title: string | null; faviconUrl: string }> {
  let html = '';
  let contentType = '';
  try {
    const page = await downloadRemoteImage(url.toString());
    contentType = page.contentType ?? '';
    if (!contentType || /html|xhtml/i.test(contentType)) {
      html = page.buffer.toString('utf8');
    }
  } catch {
    // Fall back to the conventional favicon location below.
  }

  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const title = titleTag ? decodeEntities(titleTag.replace(/<[^>]+>/g, '')).trim() : null;

  let faviconUrl: string | null = null;
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = attr(tag, 'rel')?.toLowerCase() ?? '';
    if (!/(^|\s)(icon|shortcut icon|apple-touch-icon)(\s|$)/.test(rel)) continue;
    const href = attr(tag, 'href');
    if (!href) continue;
    faviconUrl = resolveFaviconUrl(href, url);
    if (faviconUrl) break;
  }

  return {
    title: title && title.length > 0 ? title.slice(0, MAX_TITLE) : null,
    faviconUrl: faviconUrl ?? resolveFaviconUrl('/favicon.ico', url) ?? '',
  };
}

function cleanTitle(value: string | undefined, fallback: string): string {
  const title = (value ?? '').trim();
  return (title || fallback).slice(0, MAX_TITLE);
}

function cleanDescription(value: string | undefined): string {
  return (value ?? '').trim().slice(0, MAX_DESCRIPTION);
}

function toPublic(row: typeof shareLinks.$inferSelect): PublicShareLink {
  return {
    id: row.id,
    url: row.url,
    title: row.title,
    description: row.description,
    tags: row.tags,
    faviconUrl: row.faviconUrl,
    recommended: row.recommended,
  };
}

function toAdmin(row: typeof shareLinks.$inferSelect): AdminShareLink {
  return {
    ...toPublic(row),
    active: row.active,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listPublicShareLinks(tag?: string): Promise<PublicShareLinks> {
  const rows = await db
    .select()
    .from(shareLinks)
    .where(eq(shareLinks.active, true))
    .orderBy(asc(shareLinks.sortOrder), desc(shareLinks.createdAt));

  const counts = new Map<string, { name: string; count: number }>();
  for (const row of rows) {
    for (const name of row.tags) {
      const key = name.toLowerCase();
      const current = counts.get(key);
      if (current) current.count += 1;
      else counts.set(key, { name, count: 1 });
    }
  }

  const wanted = tag?.trim().toLowerCase();
  const filtered = wanted
    ? rows.filter((row) => row.tags.some((name) => name.toLowerCase() === wanted))
    : rows;

  return {
    links: filtered.map(toPublic),
    tags: [...counts.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name),
    ),
  };
}

export async function listAdminShareLinks(): Promise<AdminShareLink[]> {
  const rows = await db
    .select()
    .from(shareLinks)
    .orderBy(asc(shareLinks.sortOrder), desc(shareLinks.createdAt));
  return rows.map(toAdmin);
}

export async function createShareLink(input: ShareLinkInput): Promise<AdminShareLink> {
  const url = await normalizeShareUrl(input.url);
  const parsed = new URL(url);
  const meta = await discoverPageMeta(parsed);
  const [maxRow] = await db
    .select({ value: max(shareLinks.sortOrder) })
    .from(shareLinks);
  const maxOrder = maxRow?.value ?? 0;
  const [row] = await db
    .insert(shareLinks)
    .values({
      url,
      title: cleanTitle(input.title, meta.title ?? fallbackTitle(parsed)),
      description: cleanDescription(input.description),
      tags: normalizeShareTags(input.tags),
      faviconUrl: meta.faviconUrl || null,
      active: input.active ?? true,
      recommended: input.recommended ?? false,
      sortOrder: maxOrder + 1,
    })
    .returning();
  if (!row) throw new AppError('INTERNAL_ERROR', '创建分享链接失败。');
  return toAdmin(row);
}

export async function updateShareLink(
  id: string,
  input: Partial<ShareLinkInput>,
): Promise<AdminShareLink> {
  const [existing] = await db.select().from(shareLinks).where(eq(shareLinks.id, id)).limit(1);
  if (!existing) throw new AppError('NOT_FOUND', '分享链接不存在。');

  const url = input.url !== undefined ? await normalizeShareUrl(input.url) : existing.url;
  const parsed = new URL(url);
  const fallback = fallbackTitle(parsed);
  const inputTitle = input.title?.trim() ?? '';
  const inputTitleIsAuto =
    inputTitle.length === 0 || inputTitle.toLowerCase() === fallback.toLowerCase();
  const urlChanged = url !== existing.url;
  const needsMeta = urlChanged || !existing.faviconUrl || inputTitleIsAuto || !existing.title.trim();
  const meta = needsMeta ? await discoverPageMeta(parsed) : null;

  let nextTitle = existing.title;
  if (input.title !== undefined && !inputTitleIsAuto) {
    nextTitle = cleanTitle(input.title, meta?.title ?? fallback);
  } else if (meta?.title) {
    nextTitle = meta.title;
  } else if (input.title !== undefined || !existing.title.trim()) {
    nextTitle = fallback;
  }

  const [row] = await db
    .update(shareLinks)
    .set({
      url,
      title: nextTitle,
      description:
        input.description !== undefined ? cleanDescription(input.description) : existing.description,
      tags: input.tags !== undefined ? normalizeShareTags(input.tags) : existing.tags,
      faviconUrl: meta?.faviconUrl || existing.faviconUrl,
      active: input.active ?? existing.active,
      recommended: input.recommended ?? existing.recommended,
      updatedAt: new Date(),
    })
    .where(eq(shareLinks.id, id))
    .returning();
  if (!row) throw new AppError('INTERNAL_ERROR', '更新分享链接失败。');
  return toAdmin(row);
}

export async function deleteShareLink(id: string): Promise<void> {
  const result = await db
    .delete(shareLinks)
    .where(eq(shareLinks.id, id))
    .returning({ id: shareLinks.id });
  if (result.length === 0) throw new AppError('NOT_FOUND', '分享链接不存在。');
}


export async function reorderShareLinks(ids: string[]): Promise<AdminShareLink[]> {
  const rows = await db.select({ id: shareLinks.id }).from(shareLinks);
  const known = new Set(rows.map((row) => row.id));
  if (
    ids.length !== rows.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !known.has(id))
  ) {
    throw new AppError('VALIDATION_FAILED', '排序列表必须包含全部分享链接。');
  }

  await db.transaction(async (tx) => {
    for (const [index, id] of ids.entries()) {
      await tx
        .update(shareLinks)
        .set({ sortOrder: index, updatedAt: new Date() })
        .where(eq(shareLinks.id, id));
    }
  });

  return listAdminShareLinks();
}

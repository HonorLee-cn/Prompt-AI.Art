import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { API_PREFIX, SITE } from '@promptai/shared';
import { config } from '../config/env';
import { db } from '../db/client';
import { prompts, tags } from '../db/schema';
import { getPromptDetail } from '../prompts/service';
import { getTagBySlug } from '../tags/service';

const webDist = path.resolve(config.workspaceRoot, 'apps/web/dist');
const indexFile = path.join(webDist, 'index.html');

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function stripHtml(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function truncate(value: string, length = 160): string {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

interface PageMeta {
  title: string;
  description: string;
  image?: string;
  canonical?: string;
  type?: string;
  jsonLd?: Record<string, unknown>;
  noindex?: boolean;
}

function absoluteUrl(pathname: string): string {
  return new URL(pathname, config.APP_URL).toString();
}

function renderMeta(meta: PageMeta): string {
  const image = meta.image ? absoluteUrl(meta.image) : undefined;
  const canonical = meta.canonical ? absoluteUrl(meta.canonical) : undefined;
  const lines = [
    `<meta name="description" content="${escapeHtml(meta.description)}">`,
    `<meta property="og:site_name" content="${SITE.name}">`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}">`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}">`,
    `<meta property="og:type" content="${meta.type ?? 'website'}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}">`,
  ];

  if (image) {
    lines.push(
      `<meta property="og:image" content="${escapeHtml(image)}">`,
      `<meta name="twitter:image" content="${escapeHtml(image)}">`,
    );
  }
  if (canonical) {
    lines.push(`<link rel="canonical" href="${escapeHtml(canonical)}">`);
    lines.push(`<meta property="og:url" content="${escapeHtml(canonical)}">`);

    const canonicalUrl = new URL(canonical);
    const pathname = canonicalUrl.pathname;
    const zhPath =
      pathname === '/en' || pathname.startsWith('/en/')
        ? pathname.replace(/^\/en/, '') || '/'
        : pathname;
    const enPath = zhPath === '/' ? '/en' : `/en${zhPath}`;
    lines.push(
      `<link rel="alternate" hreflang="zh-CN" href="${escapeHtml(new URL(zhPath, canonicalUrl.origin).toString())}">`,
    );
    lines.push(
      `<link rel="alternate" hreflang="en" href="${escapeHtml(new URL(enPath, canonicalUrl.origin).toString())}">`,
    );
  }
  if (meta.noindex) {
    lines.push('<meta name="robots" content="noindex,nofollow">');
  }
  if (meta.jsonLd) {
    lines.push(
      `<script type="application/ld+json">${JSON.stringify(meta.jsonLd).replaceAll('<', '\\u003c')}</script>`,
    );
  }

  return lines.join('\n    ');
}

async function renderIndex(meta: PageMeta): Promise<string> {
  let template: string;

  try {
    template = await readFile(indexFile, 'utf8');
  } catch {
    template =
      '<!doctype html><html><head><title></title></head><body><div id="app"></div></body></html>';
  }

  const withTitle = template.replace(
    /<title>[\s\S]*?<\/title>/,
    `<title>${escapeHtml(meta.title)}</title>`,
  );
  const block = renderMeta(meta);
  const noscript = meta.noindex
    ? ''
    : `<noscript><h1>${escapeHtml(meta.title)}</h1><p>${escapeHtml(meta.description)}</p>${
        meta.image
          ? `<img src="${escapeHtml(absoluteUrl(meta.image))}" alt="${escapeHtml(meta.title)}">`
          : ''
      }</noscript>`;
  const withMeta = withTitle.includes('<!--APP_META-->')
    ? withTitle.replace('<!--APP_META-->', block)
    : withTitle.replace('</head>', `    ${block}\n  </head>`);

  return noscript
    ? withMeta.replace('<div id="app"></div>', `${noscript}\n    <div id="app"></div>`)
    : withMeta;
}

async function metaForPath(pathname: string): Promise<PageMeta> {
  const clean = pathname.replace(/^\/en(?=\/|$)/, '') || '/';
  const isEnglish = pathname === '/en' || pathname.startsWith('/en/');

  if (clean.startsWith('/p/') || clean.startsWith('/i/')) {
    const identifier = decodeURIComponent(clean.slice(3));
    try {
      const prompt = (await getPromptDetail(identifier, null)) as Record<string, unknown>;
      const title =
        (typeof prompt['title'] === 'string' && prompt['title']) ||
        (typeof prompt['promptZh'] === 'string' && prompt['promptZh']) ||
        (typeof prompt['promptEn'] === 'string' && prompt['promptEn']) ||
        'Prompt';
      const media = Array.isArray(prompt['media']) ? prompt['media'] : [];
      const first = media[0] as { url?: string } | undefined;
      const description = truncate(
        stripHtml(
          (typeof prompt['promptZh'] === 'string' && prompt['promptZh']) ||
            (typeof prompt['promptEn'] === 'string' && prompt['promptEn']) ||
            title,
        ),
      );
      const slug = typeof prompt['slug'] === 'string' ? prompt['slug'] : identifier;

      return {
        title: `${title} · ${SITE.name}`,
        description,
        image: first?.url,
        canonical: `${isEnglish ? '/en' : ''}/p/${slug}`,
        type: 'article',
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CreativeWork',
          name: title,
          description,
          image: first?.url ? absoluteUrl(first.url) : undefined,
          datePublished:
            typeof prompt['publishedAt'] === 'string' ? prompt['publishedAt'] : undefined,
          url: absoluteUrl(`/p/${slug}`),
        },
      };
    } catch {
      return {
        title: `${SITE.name} · Prompt`,
        description: SITE.name,
        noindex: true,
      };
    }
  }

  if (clean.startsWith('/tags/')) {
    const slug = decodeURIComponent(clean.slice(6));
    try {
      const tag = await getTagBySlug(slug);
      const title = isEnglish ? tag.nameEn || tag.nameZh : tag.nameZh;
      return {
        title: `${title} · ${SITE.name}`,
        description: `${title} prompts on ${SITE.name}`,
        canonical: `${isEnglish ? '/en' : ''}/tags/${tag.slug}`,
      };
    } catch {
      return { title: `${SITE.name} · Tag`, description: SITE.name, noindex: true };
    }
  }

  if (clean === '/gallery') {
    return {
      title: `${isEnglish ? 'Prompt gallery' : '提示词画廊'} · ${SITE.name}`,
      description: isEnglish
        ? 'Browse a curated public gallery of AI image prompts.'
        : '浏览公开收录的 AI 生图提示词与结果图。',
      canonical: `${isEnglish ? '/en' : ''}/gallery`,
    };
  }

  if (clean === '/share') {
    return {
      title: `${isEnglish ? "Curator's collection" : '站长收藏'} · ${SITE.name}`,
      description: isEnglish
        ? 'Useful AI tools and websites curated by the site owner.'
        : '站长收藏的实用 AI 工具与网站。',
      canonical: `${isEnglish ? '/en' : ''}/share`,
    };
  }

  if (clean === '/chrome-extension' || clean === '/comfyui') {
    const module = clean === '/chrome-extension' ? 'Chrome extension' : 'ComfyUI node';
    return {
      title: `${module} · ${SITE.name}`,
      description: isEnglish
        ? `Download and read the ${module} documentation.`
        : `下载并了解 ${module === 'Chrome extension' ? 'Chrome 插件' : 'ComfyUI 节点'}。`,
      canonical: `${isEnglish ? '/en' : ''}${clean}`,
    };
  }

  if (clean.startsWith('/u/')) {
    const username = decodeURIComponent(clean.slice(3));
    return {
      title: `@${username} · ${SITE.name}`,
      description: isEnglish
        ? `Public prompt collection by @${username}.`
        : `@${username} 的公开提示词收藏。`,
      canonical: `${isEnglish ? '/en' : ''}/u/${username}`,
    };
  }

  return {
    title: `${SITE.name} · AI prompt library`,
    description:
      'Collect, organize and reuse AI image prompts. Browse a curated public prompt gallery.',
    canonical: isEnglish ? '/en' : '/',
  };
}

export const siteRouter = Router();

siteRouter.get('/robots.txt', (_req, res) => {
  res
    .type('text/plain')
    .send(
      [
        'User-agent: *',
        'Allow: /',
        `Disallow: ${config.ADMIN_PATH}`,
        `Disallow: /en${config.ADMIN_PATH}`,
        `Disallow: /me`,
        `Disallow: /en/me`,
        `Disallow: ${API_PREFIX}`,
        '',
        `Sitemap: ${absoluteUrl('/sitemap.xml')}`,
        '',
      ].join('\n'),
    );
});

siteRouter.get('/sitemap.xml', async (_req, res) => {
  const publicCondition = and(
    eq(prompts.visibility, 'public'),
    eq(prompts.reviewStatus, 'approved'),
    isNull(prompts.blockedAt),
    isNull(prompts.deletedAt),
    sql`${prompts.contentHash} = ${prompts.reviewedHash}`,
    sql`greatest(${prompts.nsfwLevel}, coalesce(${prompts.adminNsfwLevel}, 0)) = 0`,
  );

  const promptRows = await db
    .select({ slug: prompts.slug, publishedAt: prompts.publishedAt })
    .from(prompts)
    .where(publicCondition)
    .orderBy(desc(prompts.publishedAt))
    .limit(5000);

  const tagRows = await db
    .select({ slug: tags.slug })
    .from(tags)
    .where(eq(tags.status, 'active'))
    .limit(2000);

  const urls = [
    `<url><loc>${escapeHtml(absoluteUrl('/'))}</loc><changefreq>daily</changefreq></url>`,
    `<url><loc>${escapeHtml(absoluteUrl('/en'))}</loc><changefreq>daily</changefreq></url>`,
    `<url><loc>${escapeHtml(absoluteUrl('/gallery'))}</loc><changefreq>daily</changefreq></url>`,
    `<url><loc>${escapeHtml(absoluteUrl('/en/gallery'))}</loc><changefreq>daily</changefreq></url>`,
    `<url><loc>${escapeHtml(absoluteUrl('/share'))}</loc><changefreq>weekly</changefreq></url>`,
    `<url><loc>${escapeHtml(absoluteUrl('/en/share'))}</loc><changefreq>weekly</changefreq></url>`,
    ...promptRows.map(
      (row) =>
        `<url><loc>${escapeHtml(absoluteUrl(`/p/${row.slug}`))}</loc>${
          row.publishedAt ? `<lastmod>${row.publishedAt.toISOString().slice(0, 10)}</lastmod>` : ''
        }</url>`,
    ),
    ...tagRows.map(
      (row) => `<url><loc>${escapeHtml(absoluteUrl(`/tags/${row.slug}`))}</loc></url>`,
    ),
  ];

  res
    .type('application/xml')
    .send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`,
    );
});

export async function renderSpa(reqPath: string): Promise<string> {
  return renderIndex(await metaForPath(reqPath));
}

export async function serveSpaIndex(res: import('express').Response, reqPath: string) {
  const html = await renderSpa(reqPath);
  res.type('html').send(html);
}

export const webDistPath = webDist;

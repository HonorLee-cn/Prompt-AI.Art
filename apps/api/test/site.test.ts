import { describe, expect, it } from 'vitest';
import { createAdminUser, createAgent, loginUser, registerUser } from './helpers';

async function adminSession() {
  await createAdminUser('admin@test.local', 'Admin12345!');
  return loginUser('admin@test.local', 'Admin12345!');
}

describe('public site shell and SEO', () => {
  it('serves robots, sitemap and injected prompt meta', async () => {
    const author = await registerUser({ username: 'seo-author' });
    const created = await author.agent
      .post('/api/v1/prompts')
      .set('x-csrf-token', author.csrf)
      .send({
        title: 'Meta Prompt',
        promptZh: '用于 SEO 的提示词',
        tags: ['MetaTag'],
      })
      .expect(201);

    const prompt = created.body.prompt;
    const admin = await adminSession();
    await author.agent
      .post(`/api/v1/prompts/${prompt.id}/publish`)
      .set('x-csrf-token', author.csrf)
      .expect(200);
    await admin.agent
      .post(`/api/v1/admin/prompts/${prompt.id}/publish`)
      .set('x-csrf-token', admin.csrf)
      .expect(200);

    const robots = await createAgent().get('/robots.txt').expect(200);
    expect(robots.text).toContain('Sitemap:');
    expect(robots.text).toContain('Disallow: /admin');

    const sitemap = await createAgent().get('/sitemap.xml').expect(200);
    expect(sitemap.text).toContain(`/p/${prompt.slug}`);
    expect(sitemap.text).toContain('/tags/metatag');

    const page = await createAgent().get(`/p/${prompt.slug}`).expect(200);
    expect(page.text).toContain(`<title>Meta Prompt · Prompt-AI.ART</title>`);
    expect(page.text).toContain('property="og:title"');
    expect(page.text).toContain(`/p/${prompt.slug}`);
    expect(page.text).toContain('hreflang="en"');
    expect(page.text).toContain('application/ld+json');

    const english = await createAgent().get(`/en/p/${prompt.slug}`).expect(200);
    expect(english.text).toContain('hreflang="zh-CN"');

    const short = await createAgent().get(`/i/${prompt.shortCode}`).expect(200);
    expect(short.text).toContain(
      `<link rel="canonical" href="http://localhost:5173/p/${prompt.slug}">`,
    );

    const tag = await createAgent().get('/tags/metatag').expect(200);
    expect(tag.text).toContain('MetaTag');

    for (const path of ['/gallery', '/share', '/chrome-extension', '/comfyui']) {
      const page = await createAgent().get(path).expect(200);
      expect(page.text).toContain('hreflang="en"');
      expect(page.headers['content-security-policy']).toContain("script-src 'self'");
      expect(page.headers['x-frame-options']).toBe('SAMEORIGIN');
    }

    const nsfw = await author.agent
      .post('/api/v1/prompts')
      .set('x-csrf-token', author.csrf)
      .send({
        title: 'NSFW sitemap exclusion',
        promptZh: 'nsfw prompt',
        nsfwLevel: 2,
      })
      .expect(201);
    await author.agent
      .post(`/api/v1/prompts/${nsfw.body.prompt.id}/publish`)
      .set('x-csrf-token', author.csrf)
      .expect(200);
    await admin.agent
      .post(`/api/v1/admin/prompts/${nsfw.body.prompt.id}/publish`)
      .set('x-csrf-token', admin.csrf)
      .expect(200);

    const sitemapAfter = await createAgent().get('/sitemap.xml').expect(200);
    expect(sitemapAfter.text).not.toContain(`/p/${nsfw.body.prompt.slug}`);

    await createAgent().get('/nope').expect(404);
  });
});

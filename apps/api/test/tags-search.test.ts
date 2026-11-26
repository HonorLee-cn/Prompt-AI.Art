import { describe, expect, it } from 'vitest';
import { createAdminUser, createAgent, loginUser, registerUser, type TestAgent } from './helpers';

function createPrompt(agent: TestAgent, csrf: string, body: Record<string, unknown>) {
  return agent.post('/api/v1/prompts').set('x-csrf-token', csrf).send(body);
}

async function adminSession() {
  await createAdminUser('admin@test.local', 'Admin12345!');
  return loginUser('admin@test.local', 'Admin12345!');
}

async function makePublic(
  author: { agent: TestAgent; csrf: string },
  admin: { agent: TestAgent; csrf: string },
  promptId: string,
): Promise<void> {
  await author.agent
    .post(`/api/v1/prompts/${promptId}/publish`)
    .set('x-csrf-token', author.csrf)
    .expect(200);
  await admin.agent
    .post(`/api/v1/admin/prompts/${promptId}/publish`)
    .set('x-csrf-token', admin.csrf)
    .expect(200);
}

describe('tags and search', () => {
  it('attaches tags, builds search text and supports tag filters', async () => {
    const author = await registerUser({ username: 'tag-author' });
    const admin = await adminSession();

    const created = await createPrompt(author.agent, author.csrf, {
      title: 'Neon Cat',
      promptZh: '霓虹猫',
      tags: ['Neon', 'cyberpunk'],
    }).expect(201);

    const prompt = created.body.prompt;
    expect(prompt.tags).toHaveLength(2);
    expect(prompt.tags.map((tag: { nameZh: string }) => tag.nameZh)).toContain('Neon');

    await makePublic(author, admin, prompt.id);

    const tags = await createAgent().get('/api/v1/tags?q=neon').expect(200);
    expect(tags.body.data[0].nameZh).toBe('Neon');
    expect(tags.body.data[0].usageCount).toBe(1);

    const suggest = await createAgent().get('/api/v1/tags/suggest?q=cyber').expect(200);
    expect(suggest.body.data[0].slug).toBe('cyberpunk');

    expect(
      (await createAgent().get(`/api/v1/prompts?q=${encodeURIComponent('Neon Cat')}`)).body.data,
    ).toHaveLength(1);
    // Prompt body is intentionally not indexed; only title/author/tags are searchable.
    expect(
      (await createAgent().get(`/api/v1/prompts?q=${encodeURIComponent('霓虹')}`)).body.data,
    ).toHaveLength(0);
    expect((await createAgent().get('/api/v1/prompts?q=cyberpunk')).body.data).toHaveLength(1);
    expect((await createAgent().get('/api/v1/prompts?tags=neon')).body.data).toHaveLength(1);

    const search = await createAgent().get('/api/v1/search/suggest?q=neon').expect(200);
    expect(search.body.tags.length).toBeGreaterThan(0);
    expect(search.body.prompts.length).toBeGreaterThan(0);
  });

  it('supports any/all tag filtering and empty results', async () => {
    const author = await registerUser({ username: 'filter-author' });
    const admin = await adminSession();

    const a = await createPrompt(author.agent, author.csrf, {
      title: 'A',
      promptZh: 'alpha',
      tags: ['alpha', 'beta'],
    }).expect(201);
    const b = await createPrompt(author.agent, author.csrf, {
      title: 'B',
      promptZh: 'alpha only',
      tags: ['alpha'],
    }).expect(201);

    await makePublic(author, admin, a.body.prompt.id);
    await makePublic(author, admin, b.body.prompt.id);

    expect((await createAgent().get('/api/v1/prompts?tags=alpha')).body.data).toHaveLength(2);
    expect((await createAgent().get('/api/v1/prompts?tags=alpha,beta')).body.data).toHaveLength(2);
    expect(
      (await createAgent().get('/api/v1/prompts?tags=alpha,beta&tagMode=all')).body.data,
    ).toHaveLength(1);
    expect((await createAgent().get('/api/v1/prompts?q=alpha')).body.data).toHaveLength(2);
    expect((await createAgent().get('/api/v1/prompts?q=zzz')).body.data).toHaveLength(0);
  });

  it('sorts by popularity and random seed with stable cursors', async () => {
    const author = await registerUser({ username: 'sort-author' });
    const fan = await registerUser({ username: 'sort-fan' });
    const admin = await adminSession();

    const created: string[] = [];
    for (const title of ['One', 'Two', 'Three']) {
      const response = await createPrompt(author.agent, author.csrf, {
        title,
        promptZh: title,
        tags: ['sort'],
      }).expect(201);
      created.push(response.body.prompt.id as string);
      await makePublic(author, admin, response.body.prompt.id);
    }

    await fan.agent
      .post(`/api/v1/prompts/${created[1]}/favorite`)
      .set('x-csrf-token', fan.csrf)
      .expect(204);

    const popular = await createAgent().get('/api/v1/prompts?sort=popular').expect(200);
    expect(popular.body.data[0].id).toBe(created[1]);

    const randomFirst = await createAgent()
      .get('/api/v1/prompts?sort=random&seed=abc&limit=2')
      .expect(200);
    expect(randomFirst.body.seed).toBe('abc');
    expect(randomFirst.body.data).toHaveLength(2);
    expect(randomFirst.body.nextCursor).toBeTruthy();

    const randomSecond = await createAgent()
      .get(
        `/api/v1/prompts?sort=random&seed=abc&limit=2&cursor=${encodeURIComponent(
          randomFirst.body.nextCursor,
        )}`,
      )
      .expect(200);
    expect(randomSecond.body.data).toHaveLength(1);

    const ids = new Set(
      [...randomFirst.body.data, ...randomSecond.body.data].map((item: { id: string }) => item.id),
    );
    expect(ids.size).toBe(3);
  });

  it('lets admin rename and merge tags, refreshing prompt search text', async () => {
    const author = await registerUser({ username: 'merge-author' });
    const admin = await adminSession();

    const created = await createPrompt(author.agent, author.csrf, {
      title: 'Merge test',
      promptZh: 'merge',
      tags: ['Neon A', 'Neon B'],
    }).expect(201);
    const promptId = created.body.prompt.id as string;
    await makePublic(author, admin, promptId);

    const detail = await createAgent().get(`/api/v1/prompts/${promptId}`).expect(200);
    const tagA = detail.body.prompt.tags.find(
      (tag: { nameZh: string }) => tag.nameZh === 'Neon A',
    ) as { id: string };
    const tagB = detail.body.prompt.tags.find(
      (tag: { nameZh: string }) => tag.nameZh === 'Neon B',
    ) as { id: string };

    await admin.agent
      .post('/api/v1/admin/tags/merge')
      .set('x-csrf-token', admin.csrf)
      .send({ sourceId: tagB.id, targetId: tagA.id })
      .expect(200);

    const merged = await createAgent().get(`/api/v1/prompts/${promptId}`).expect(200);
    expect(merged.body.prompt.tags).toHaveLength(1);
    expect(merged.body.prompt.tags[0].nameZh).toBe('Neon A');

    const adminTags = await admin.agent.get('/api/v1/admin/tags?q=neon').expect(200);
    const hidden = adminTags.body.data.find((tag: { nameZh: string }) => tag.nameZh === 'Neon B');
    expect(hidden.status).toBe('hidden');
    expect(
      (await createAgent().get(`/api/v1/prompts?q=${encodeURIComponent('Neon B')}`)).body.data,
    ).toHaveLength(0);

    await admin.agent
      .patch(`/api/v1/admin/tags/${tagA.id}`)
      .set('x-csrf-token', admin.csrf)
      .send({ nameZh: 'Neon Alpha' })
      .expect(200);

    expect((await createAgent().get('/api/v1/prompts?q=alpha')).body.data).toHaveLength(1);
  });

  it('resolves aliases when assigning tags and suggests them', async () => {
    const author = await registerUser({ username: 'alias-author' });
    const admin = await adminSession();

    await admin.agent
      .post('/api/v1/admin/tags')
      .set('x-csrf-token', admin.csrf)
      .send({ nameZh: 'Cinematic', nameEn: 'cinematic', aliases: ['电影感'] })
      .expect(201);

    const created = await createPrompt(author.agent, author.csrf, {
      title: 'Alias test',
      promptZh: 'alias',
      tags: ['电影感'],
    }).expect(201);

    expect(created.body.prompt.tags[0].nameZh).toBe('Cinematic');
    await makePublic(author, admin, created.body.prompt.id);

    const suggest = await createAgent()
      .get(`/api/v1/tags/suggest?q=${encodeURIComponent('电影感')}`)
      .expect(200);
    expect(suggest.body.data[0].nameZh).toBe('Cinematic');

    const second = await createPrompt(author.agent, author.csrf, {
      title: 'Alias test 2',
      promptZh: 'alias 2',
      tags: ['Cinematic'],
    }).expect(201);
    await makePublic(author, admin, second.body.prompt.id);

    const tags = await createAgent().get('/api/v1/tags?q=cinematic').expect(200);
    expect(tags.body.data[0].usageCount).toBe(2);
  });

  it('searches 2-character Chinese and returns empty results', async () => {
    const author = await registerUser({ username: 'zh-author' });
    const admin = await adminSession();

    const created = await createPrompt(author.agent, author.csrf, {
      title: 'Cat',
      promptZh: '霓虹猫',
      tags: ['霓虹'],
    }).expect(201);

    await makePublic(author, admin, created.body.prompt.id);

    expect(
      (await createAgent().get(`/api/v1/prompts?q=${encodeURIComponent('霓虹')}`)).body.data,
    ).toHaveLength(1);
    expect(
      (await createAgent().get(`/api/v1/prompts?q=${encodeURIComponent('猫')}`)).body.data,
    ).toHaveLength(0);
    expect(
      (await createAgent().get(`/api/v1/prompts?q=${encodeURIComponent('不存在')}`)).body.data,
    ).toHaveLength(0);
  });
});

describe('public tag visibility', () => {
  it('hides tags that only belong to private or pending prompts', async () => {
    const author = await registerUser({ username: 'private-tag-author' });

    await createPrompt(author.agent, author.csrf, {
      title: 'Private only',
      promptZh: '私有标签',
      tags: ['secret-only'],
    }).expect(201);

    const pending = await createPrompt(author.agent, author.csrf, {
      title: 'Pending only',
      promptZh: '待审核标签',
      tags: ['pending-only'],
    }).expect(201);
    await author.agent
      .post(`/api/v1/prompts/${pending.body.prompt.id}/publish`)
      .set('x-csrf-token', author.csrf)
      .expect(200);

    const tags = await createAgent().get('/api/v1/tags').expect(200);
    expect(tags.body.data).toHaveLength(0);

    const search = await createAgent()
      .get(`/api/v1/tags?q=${encodeURIComponent('secret-only')}`)
      .expect(200);
    expect(search.body.data).toHaveLength(0);

    const popular = await createAgent().get('/api/v1/tags/popular').expect(200);
    expect(popular.body.data).toHaveLength(0);

    const suggest = await createAgent()
      .get(`/api/v1/tags/suggest?q=${encodeURIComponent('secret-only')}`)
      .expect(200);
    expect(suggest.body.data).toHaveLength(0);

    const detail = await createAgent().get('/api/v1/tags/secret-only').expect(404);
    expect(detail.body.error.code).toBe('NOT_FOUND');

    const admin = await adminSession();
    const adminTags = await admin.agent
      .get(`/api/v1/admin/tags?q=${encodeURIComponent('secret-only')}`)
      .expect(200);
    expect(adminTags.body.data).toHaveLength(1);
    expect(adminTags.body.data[0].usageCount).toBe(1);
  });
});

describe('NSFW public tag gate', () => {
  it('hides NSFW-only tags and suggestions until NSFW preference is enabled', async () => {
    const author = await registerUser({ username: 'nsfw-tag-author' });
    const admin = await adminSession();

    const created = await createPrompt(author.agent, author.csrf, {
      title: 'Adult only',
      promptZh: '成人内容测试',
      tags: ['adult-only'],
      nsfwLevel: 2,
    }).expect(201);
    await makePublic(author, admin, created.body.prompt.id);

    const anonymousTags = await createAgent().get('/api/v1/tags').expect(200);
    expect(anonymousTags.body.data.some((tag: { slug: string }) => tag.slug === 'adult-only')).toBe(
      false,
    );

    await createAgent().get('/api/v1/tags/adult-only').expect(404);

    const anonymousSearch = await createAgent()
      .get(`/api/v1/search/suggest?q=${encodeURIComponent('adult')}`)
      .expect(200);
    expect(anonymousSearch.body.tags).toHaveLength(0);
    expect(anonymousSearch.body.prompts).toHaveLength(0);

    await author.agent
      .patch('/api/v1/me')
      .set('x-csrf-token', author.csrf)
      .send({ nsfwPref: true })
      .expect(200);

    const enabledTags = await author.agent.get('/api/v1/tags').expect(200);
    const adult = enabledTags.body.data.find((tag: { slug: string }) => tag.slug === 'adult-only');
    expect(adult.usageCount).toBe(1);
    await author.agent.get('/api/v1/tags/adult-only').expect(200);

    const enabledSearch = await author.agent
      .get(`/api/v1/search/suggest?q=${encodeURIComponent('adult')}`)
      .expect(200);
    expect(enabledSearch.body.tags.length).toBeGreaterThan(0);
    expect(enabledSearch.body.prompts.length).toBeGreaterThan(0);
  });
});

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { createAdminUser, createAgent, loginUser, registerUser, type TestAgent } from './helpers';

async function makePng(color = '#1e88e5', width = 640, height = 480): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: color },
  })
    .png()
    .toBuffer();
}

async function uploadImage(agent: TestAgent, csrf: string, color: string): Promise<string> {
  const response = await agent
    .post('/api/v1/media')
    .set('x-csrf-token', csrf)
    .attach('file', await makePng(color), 'x.png')
    .expect(201);

  return response.body.media.id as string;
}

function createPrompt(agent: TestAgent, csrf: string, body: Record<string, unknown>) {
  return agent.post('/api/v1/prompts').set('x-csrf-token', csrf).send(body);
}

async function adminSession() {
  await createAdminUser('admin@test.local', 'Admin12345!');
  return loginUser('admin@test.local', 'Admin12345!');
}

describe('prompts: create, visibility and review', () => {
  it('creates a private prompt visible only to its owner', async () => {
    const author = await registerUser({ username: 'author' });
    const mediaId = await uploadImage(author.agent, author.csrf, '#1e88e5');

    const response = await createPrompt(author.agent, author.csrf, {
      title: 'Neon cat',
      promptZh: '霓虹猫',
      promptEn: 'neon cat',
      mediaIds: [mediaId],
    }).expect(201);

    const prompt = response.body.prompt;
    expect(prompt.isPublic).toBe(false);
    expect(prompt.review.status).toBe('none');
    expect(prompt.media).toHaveLength(1);
    expect(prompt.media[0].role).toBe('main');
    expect(prompt.media[0].url).toContain('/api/v1/media/');
    expect(prompt.author.username).toBe('author');

    const publicList = await createAgent().get('/api/v1/prompts').expect(200);
    expect(publicList.body.data).toHaveLength(0);

    const mine = await author.agent.get('/api/v1/me/prompts').expect(200);
    expect(mine.body.data).toHaveLength(1);

    const other = await registerUser({ username: 'other' });
    await other.agent.get(`/api/v1/prompts/${prompt.id}`).expect(404);
  });

  it('publishes only after admin approval, and edits return to pending', async () => {
    const author = await registerUser({ username: 'flow' });
    const mediaId = await uploadImage(author.agent, author.csrf, '#43a047');
    const created = await createPrompt(author.agent, author.csrf, {
      title: 'Flow',
      promptZh: '流程测试',
      mediaIds: [mediaId],
    }).expect(201);
    const promptId = created.body.prompt.id as string;

    const requested = await author.agent
      .post(`/api/v1/prompts/${promptId}/publish`)
      .set('x-csrf-token', author.csrf)
      .expect(200);
    expect(requested.body.prompt.review.status).toBe('pending');
    expect((await createAgent().get('/api/v1/prompts')).body.data).toHaveLength(0);

    const admin = await adminSession();
    const queue = await admin.agent.get('/api/v1/admin/queue').expect(200);
    expect(queue.body.pending).toHaveLength(1);

    const approved = await admin.agent
      .post(`/api/v1/admin/prompts/${promptId}/publish`)
      .set('x-csrf-token', admin.csrf)
      .expect(200);
    expect(approved.body.prompt.isPublic).toBe(true);
    expect(approved.body.prompt.review.status).toBe('approved');

    const publicList = await createAgent().get('/api/v1/prompts').expect(200);
    expect(publicList.body.data).toHaveLength(1);

    const publicDetail = await createAgent()
      .get(`/api/v1/prompts/${approved.body.prompt.slug}`)
      .expect(200);
    expect(publicDetail.body.prompt.isPublic).toBe(true);
    expect(publicDetail.body.prompt.review).toBeUndefined();

    const publicMedia = await createAgent()
      .get(publicDetail.body.prompt.media[0].url as string)
      .expect(200);
    expect(publicMedia.headers['content-type']).toContain('image/webp');

    const edited = await author.agent
      .patch(`/api/v1/prompts/${promptId}`)
      .set('x-csrf-token', author.csrf)
      .send({ promptZh: '流程测试（修改）' })
      .expect(200);
    expect(edited.body.prompt.isPublic).toBe(false);
    expect(edited.body.prompt.review.status).toBe('pending');
    expect((await createAgent().get('/api/v1/prompts')).body.data).toHaveLength(0);

    await admin.agent
      .post(`/api/v1/admin/prompts/${promptId}/publish`)
      .set('x-csrf-token', admin.csrf)
      .expect(200);

    await author.agent
      .post(`/api/v1/prompts/${promptId}/unpublish`)
      .set('x-csrf-token', author.csrf)
      .expect(200);
    expect((await createAgent().get('/api/v1/prompts')).body.data).toHaveLength(0);

    const republished = await author.agent
      .post(`/api/v1/prompts/${promptId}/publish`)
      .set('x-csrf-token', author.csrf)
      .expect(200);
    expect(republished.body.prompt.isPublic).toBe(true);
    expect(republished.body.prompt.review.status).toBe('approved');
    expect((await createAgent().get('/api/v1/prompts')).body.data).toHaveLength(1);
  });

  it('blocks cross-user edits and deletes', async () => {
    const author = await registerUser({ username: 'owner2' });
    const mediaId = await uploadImage(author.agent, author.csrf, '#fb8c00');
    const created = await createPrompt(author.agent, author.csrf, {
      title: 'Owned',
      promptZh: '私有',
      mediaIds: [mediaId],
    }).expect(201);
    const promptId = created.body.prompt.id as string;

    const other = await registerUser({ username: 'intruder' });
    await other.agent
      .patch(`/api/v1/prompts/${promptId}`)
      .set('x-csrf-token', other.csrf)
      .send({ title: 'Hacked' })
      .expect(403);
    await other.agent
      .delete(`/api/v1/prompts/${promptId}`)
      .set('x-csrf-token', other.csrf)
      .expect(403);
  });

  it('normalizes content hashes and rejects duplicates', async () => {
    const author = await registerUser({ username: 'dupe' });

    const first = await createPrompt(author.agent, author.csrf, {
      title: 'Same',
      promptZh: 'a  b',
    }).expect(201);
    expect(first.status).toBe(201);

    const duplicate = await createPrompt(author.agent, author.csrf, {
      title: ' Same ',
      promptZh: 'a b',
    }).expect(409);

    expect(duplicate.body.error.code).toBe('DUPLICATE_CONTENT');
    expect(duplicate.body.error.details.promptId).toBe(first.body.prompt.id);
  });

  it('keeps revisions for owner review', async () => {
    const author = await registerUser({ username: 'reviser' });
    const created = await createPrompt(author.agent, author.csrf, {
      title: 'Revision test',
      promptZh: 'v1',
    }).expect(201);
    const promptId = created.body.prompt.id as string;

    await author.agent
      .patch(`/api/v1/prompts/${promptId}`)
      .set('x-csrf-token', author.csrf)
      .send({ promptZh: 'v2' })
      .expect(200);

    const revisions = await author.agent.get(`/api/v1/prompts/${promptId}/revisions`).expect(200);
    expect(revisions.body.data.length).toBeGreaterThanOrEqual(2);
  });
});

describe('prompts: favorites, reports and moderation', () => {
  it('supports favorites, folders and counters', async () => {
    const author = await registerUser({ username: 'fav-author' });
    const mediaId = await uploadImage(author.agent, author.csrf, '#8e24aa');
    const created = await createPrompt(author.agent, author.csrf, {
      title: 'Favorite me',
      promptZh: '收藏',
      mediaIds: [mediaId],
    }).expect(201);
    const promptId = created.body.prompt.id as string;

    const admin = await adminSession();
    await author.agent
      .post(`/api/v1/prompts/${promptId}/publish`)
      .set('x-csrf-token', author.csrf)
      .expect(200);
    await admin.agent
      .post(`/api/v1/admin/prompts/${promptId}/publish`)
      .set('x-csrf-token', admin.csrf)
      .expect(200);

    const fan = await registerUser({ username: 'fan' });
    await fan.agent
      .post(`/api/v1/prompts/${promptId}/favorite`)
      .set('x-csrf-token', fan.csrf)
      .expect(204);

    const detail = await fan.agent.get(`/api/v1/prompts/${promptId}`).expect(200);
    expect(detail.body.prompt.favorited).toBe(true);
    expect(detail.body.prompt.favoritesCount).toBe(1);

    const favorites = await fan.agent.get('/api/v1/me/favorites').expect(200);
    expect(favorites.body.data).toHaveLength(1);

    const folder = await fan.agent
      .post('/api/v1/me/favorite-folders')
      .set('x-csrf-token', fan.csrf)
      .send({ name: 'Inspiration' })
      .expect(201);
    const folderId = folder.body.folder.id as string;

    await fan.agent
      .delete(`/api/v1/prompts/${promptId}/favorite`)
      .set('x-csrf-token', fan.csrf)
      .expect(204);
    await fan.agent
      .post(`/api/v1/prompts/${promptId}/favorite`)
      .set('x-csrf-token', fan.csrf)
      .send({ folderId })
      .expect(204);

    const folderList = await fan.agent.get('/api/v1/me/favorite-folders').expect(200);
    expect(folderList.body.data[0].count).toBe(1);

    const inFolder = await fan.agent.get(`/api/v1/me/favorites?folderId=${folderId}`).expect(200);
    expect(inFolder.body.data).toHaveLength(1);

    await fan.agent
      .delete(`/api/v1/prompts/${promptId}/favorite`)
      .set('x-csrf-token', fan.csrf)
      .expect(204);
    expect((await fan.agent.get('/api/v1/me/favorites')).body.data).toHaveLength(0);
  });

  it('accepts reports and lets admin resolve them', async () => {
    const author = await registerUser({ username: 'report-author' });
    const created = await createPrompt(author.agent, author.csrf, {
      title: 'Report',
      promptZh: '举报测试',
    }).expect(201);
    const promptId = created.body.prompt.id as string;

    const admin = await adminSession();
    await author.agent
      .post(`/api/v1/prompts/${promptId}/publish`)
      .set('x-csrf-token', author.csrf)
      .expect(200);
    await admin.agent
      .post(`/api/v1/admin/prompts/${promptId}/publish`)
      .set('x-csrf-token', admin.csrf)
      .expect(200);

    await createAgent()
      .post(`/api/v1/prompts/${promptId}/report`)
      .send({ reason: 'copyright', detail: 'stolen' })
      .expect(202);

    const queue = await admin.agent.get('/api/v1/admin/queue').expect(200);
    expect(queue.body.reports).toHaveLength(1);
    const reportId = queue.body.reports[0].id as string;

    await admin.agent
      .post(`/api/v1/admin/reports/${reportId}/resolve`)
      .set('x-csrf-token', admin.csrf)
      .send({ action: 'resolve' })
      .expect(204);

    const after = await admin.agent.get('/api/v1/admin/queue').expect(200);
    expect(after.body.reports).toHaveLength(0);
  });

  it('blocks and restores public prompts', async () => {
    const author = await registerUser({ username: 'block-author' });
    const created = await createPrompt(author.agent, author.csrf, {
      title: 'Block me',
      promptZh: '下架测试',
    }).expect(201);
    const promptId = created.body.prompt.id as string;

    const admin = await adminSession();
    await author.agent
      .post(`/api/v1/prompts/${promptId}/publish`)
      .set('x-csrf-token', author.csrf)
      .expect(200);
    await admin.agent
      .post(`/api/v1/admin/prompts/${promptId}/publish`)
      .set('x-csrf-token', admin.csrf)
      .expect(200);
    expect((await createAgent().get('/api/v1/prompts')).body.data).toHaveLength(1);

    await admin.agent
      .post(`/api/v1/admin/prompts/${promptId}/block`)
      .set('x-csrf-token', admin.csrf)
      .send({ reason: 'test' })
      .expect(200);

    expect((await createAgent().get('/api/v1/prompts')).body.data).toHaveLength(0);
    await createAgent().get(`/api/v1/prompts/${promptId}`).expect(404);

    await admin.agent
      .post(`/api/v1/admin/prompts/${promptId}/unblock`)
      .set('x-csrf-token', admin.csrf)
      .expect(200);
    expect((await createAgent().get('/api/v1/prompts')).body.data).toHaveLength(1);
  });

  it('filters NSFW for anonymous and for users with NSFW disabled', async () => {
    const author = await registerUser({ username: 'nsfw-author' });
    const safe = await createPrompt(author.agent, author.csrf, {
      title: 'Safe',
      promptZh: '安全',
    }).expect(201);
    const nsfw = await createPrompt(author.agent, author.csrf, {
      title: 'NSFW',
      promptZh: '敏感',
      nsfwLevel: 2,
    }).expect(201);

    const admin = await adminSession();
    for (const prompt of [safe, nsfw]) {
      await author.agent
        .post(`/api/v1/prompts/${prompt.body.prompt.id}/publish`)
        .set('x-csrf-token', author.csrf)
        .expect(200);
      await admin.agent
        .post(`/api/v1/admin/prompts/${prompt.body.prompt.id}/publish`)
        .set('x-csrf-token', admin.csrf)
        .expect(200);
    }

    const anonymous = await createAgent().get('/api/v1/prompts').expect(200);
    expect(anonymous.body.data).toHaveLength(1);
    expect(anonymous.body.data[0].nsfwLevel).toBe(0);

    const viewer = await registerUser({ username: 'nsfw-viewer' });
    expect((await viewer.agent.get('/api/v1/prompts')).body.data).toHaveLength(1);

    await viewer.agent
      .patch('/api/v1/me')
      .set('x-csrf-token', viewer.csrf)
      .send({ nsfwPref: true })
      .expect(200);

    expect((await viewer.agent.get('/api/v1/prompts')).body.data).toHaveLength(2);
  });

  it('paginates public prompts with a stable cursor', async () => {
    const author = await registerUser({ username: 'pager' });
    const admin = await adminSession();

    for (const color of ['#ef5350', '#26a69a', '#5c6bc0']) {
      const mediaId = await uploadImage(author.agent, author.csrf, color);
      const created = await createPrompt(author.agent, author.csrf, {
        title: `Page ${color}`,
        promptZh: color,
        mediaIds: [mediaId],
      }).expect(201);
      await author.agent
        .post(`/api/v1/prompts/${created.body.prompt.id}/publish`)
        .set('x-csrf-token', author.csrf)
        .expect(200);
      await admin.agent
        .post(`/api/v1/admin/prompts/${created.body.prompt.id}/publish`)
        .set('x-csrf-token', admin.csrf)
        .expect(200);
    }

    const first = await createAgent().get('/api/v1/prompts?limit=2').expect(200);
    expect(first.body.data).toHaveLength(2);
    expect(first.body.nextCursor).toBeTruthy();

    const second = await createAgent()
      .get(`/api/v1/prompts?limit=2&cursor=${encodeURIComponent(first.body.nextCursor)}`)
      .expect(200);
    expect(second.body.data).toHaveLength(1);

    const ids = new Set(
      [...first.body.data, ...second.body.data].map((item: { id: string }) => item.id),
    );
    expect(ids.size).toBe(3);
  });
});

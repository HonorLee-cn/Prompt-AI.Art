import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  createAdminUser,
  createAgent,
  loginUser,
  registerUser,
  type TestAgent,
} from './helpers';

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
  await createAdminUser('admin-users@test.local', 'Admin12345!');
  return loginUser('admin-users@test.local', 'Admin12345!');
}

describe('users: public profile', () => {
  it('returns profile and public prompts for an active user', async () => {
    const author = await registerUser({ username: 'profile-user', nickname: '展示名' });
    const mediaId = await uploadImage(author.agent, author.csrf, '#1e88e5');
    const created = await createPrompt(author.agent, author.csrf, {
      title: 'Profile prompt',
      promptZh: '公开作品',
      mediaIds: [mediaId],
    }).expect(201);
    const promptId = created.body.prompt.id as string;

    await author.agent
      .post(`/api/v1/prompts/${promptId}/publish`)
      .set('x-csrf-token', author.csrf)
      .expect(200);

    const admin = await adminSession();
    await admin.agent
      .post(`/api/v1/admin/prompts/${promptId}/publish`)
      .set('x-csrf-token', admin.csrf)
      .expect(200);

    const profile = await createAgent().get('/api/v1/users/profile-user').expect(200);
    expect(profile.body.user.username).toBe('profile-user');
    expect(profile.body.user.nickname).toBe('展示名');
    expect(profile.body.user.publicPromptCount).toBe(1);
    expect(profile.body.user.email).toBeUndefined();

    const list = await createAgent().get('/api/v1/users/profile-user/prompts').expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].author.id).toBe(author.userId);

    const tagList = await createAgent().get('/api/v1/users/profile-user/tags').expect(200);
    expect(tagList.body.data).toEqual([]);
  });

  it('returns 404 for unknown or invalid username', async () => {
    await createAgent().get('/api/v1/users/ab').expect(404);
    await createAgent().get('/api/v1/users/no_such_user_404').expect(404);
  });

  it('accepts legacy user id route key and returns profile', async () => {
    const author = await registerUser({ username: 'legacy-uid' });
    const byId = await createAgent().get(`/api/v1/users/${author.userId}`).expect(200);
    expect(byId.body.user.username).toBe('legacy-uid');
  });
});
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { createAgent, registerUser } from './helpers';

async function uploadImage(agent: ReturnType<typeof createAgent>, csrf: string) {
  const png = await sharp({
    create: { width: 200, height: 200, channels: 3, background: '#0ea5e9' },
  })
    .png()
    .toBuffer();

  return agent
    .post('/api/v1/media')
    .set('x-csrf-token', csrf)
    .attach('file', png, 'avatar.png')
    .expect(201);
}

describe('user center', () => {
  it('batch deletes owned prompts', async () => {
    const user = await registerUser({ username: 'batch-user' });

    const first = await user.agent
      .post('/api/v1/prompts')
      .set('x-csrf-token', user.csrf)
      .send({ title: 'One', promptZh: 'one' })
      .expect(201);
    const second = await user.agent
      .post('/api/v1/prompts')
      .set('x-csrf-token', user.csrf)
      .send({ title: 'Two', promptZh: 'two' })
      .expect(201);

    const deleted = await user.agent
      .post('/api/v1/me/prompts/batch-delete')
      .set('x-csrf-token', user.csrf)
      .send({ ids: [first.body.prompt.id, second.body.prompt.id] })
      .expect(200);

    expect(deleted.body.deleted).toBe(2);
    const list = await user.agent.get('/api/v1/me/prompts').expect(200);
    expect(list.body.data).toHaveLength(0);
  });

  it('moves favorites between folders and filters by folder', async () => {
    const user = await registerUser({ username: 'folder-user' });
    const prompt = await user.agent
      .post('/api/v1/prompts')
      .set('x-csrf-token', user.csrf)
      .send({ title: 'Fav', promptZh: 'fav' })
      .expect(201);

    const a = await user.agent
      .post('/api/v1/me/favorite-folders')
      .set('x-csrf-token', user.csrf)
      .send({ name: 'A' })
      .expect(201);
    const b = await user.agent
      .post('/api/v1/me/favorite-folders')
      .set('x-csrf-token', user.csrf)
      .send({ name: 'B' })
      .expect(201);

    await user.agent
      .post(`/api/v1/prompts/${prompt.body.prompt.id}/favorite`)
      .set('x-csrf-token', user.csrf)
      .send({ folderId: a.body.folder.id })
      .expect(204);

    await user.agent
      .patch(`/api/v1/me/favorites/${prompt.body.prompt.id}`)
      .set('x-csrf-token', user.csrf)
      .send({ folderId: b.body.folder.id })
      .expect(204);

    const inB = await user.agent
      .get(`/api/v1/me/favorites?folderId=${b.body.folder.id}`)
      .expect(200);
    expect(inB.body.data).toHaveLength(1);
    expect(inB.body.data[0].favoriteFolderId).toBe(b.body.folder.id);

    const folders = await user.agent.get('/api/v1/me/favorite-folders').expect(200);
    const folderB = folders.body.data.find(
      (folder: { id: string }) => folder.id === b.body.folder.id,
    );
    expect(folderB.count).toBe(1);
  });

  it('exports data and supports account deletion cooling-off', async () => {
    const user = await registerUser({ username: 'export-user' });
    await user.agent
      .post('/api/v1/prompts')
      .set('x-csrf-token', user.csrf)
      .send({ title: 'Export me', promptZh: 'export' })
      .expect(201);

    const exported = await user.agent.get('/api/v1/me/export').expect(200);
    expect(exported.headers['content-disposition']).toContain('attachment');
    expect(exported.body.prompts).toHaveLength(1);
    expect(exported.body.user.passwordHash).toBeUndefined();

    const deletion = await user.agent
      .post('/api/v1/me/deletion')
      .set('x-csrf-token', user.csrf)
      .expect(200);
    expect(deletion.body.deletionRequestedAt).toBeTruthy();

    const me = await user.agent.get('/api/v1/auth/me').expect(200);
    expect(me.body.user.deletionRequestedAt).toBeTruthy();

    await user.agent.post('/api/v1/me/deletion/cancel').set('x-csrf-token', user.csrf).expect(204);

    const after = await user.agent.get('/api/v1/auth/me').expect(200);
    expect(after.body.user.deletionRequestedAt).toBeNull();
  });

  it('updates avatar and reports translation unavailable when unconfigured', async () => {
    const user = await registerUser({ username: 'avatar-user' });
    const uploaded = await uploadImage(user.agent, user.csrf);

    const updated = await user.agent
      .patch('/api/v1/me')
      .set('x-csrf-token', user.csrf)
      .send({ avatarMediaId: uploaded.body.media.id })
      .expect(200);

    expect(updated.body.user.avatarMediaId).toBe(uploaded.body.media.id);
    expect(updated.body.user.avatarUrl).toContain('/api/v1/media/');

    const translation = await user.agent
      .post('/api/v1/me/translate')
      .set('x-csrf-token', user.csrf)
      .send({ text: '霓虹猫', from: 'zh', to: 'en' })
      .expect(503);

    expect(translation.body.error.code).toBe('TRANSLATION_UNAVAILABLE');
  });

  it('rotates an API key and invalidates the old secret', async () => {
    const user = await registerUser({ username: 'rotate-user' });
    const created = await user.agent
      .post('/api/v1/me/api-keys')
      .set('x-csrf-token', user.csrf)
      .send({ name: 'extension' })
      .expect(201);

    const rotated = await user.agent
      .post(`/api/v1/me/api-keys/${created.body.apiKey.id}/rotate`)
      .set('x-csrf-token', user.csrf)
      .expect(200);
    expect(rotated.body.key).not.toBe(created.body.key);

    const oldKey = await createAgent()
      .get('/api/v1/auth/me')
      .set('authorization', `Bearer ${created.body.key}`)
      .expect(401);
    expect(oldKey.status).toBe(401);

    const newKey = await createAgent()
      .get('/api/v1/auth/me')
      .set('authorization', `Bearer ${rotated.body.key}`)
      .expect(200);
    expect(newKey.body.authKind).toBe('apiKey');
  });
});

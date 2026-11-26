import { describe, expect, it } from 'vitest';
import { createAdminUser, createAgent, loginUser, registerUser } from './helpers';

async function adminSession() {
  await createAdminUser('admin@test.local', 'Admin12345!');
  return loginUser('admin@test.local', 'Admin12345!');
}

describe('admin management', () => {
  it('lists, soft-deletes and restores prompts', async () => {
    const author = await registerUser({ username: 'admin-content' });
    const created = await author.agent
      .post('/api/v1/prompts')
      .set('x-csrf-token', author.csrf)
      .send({ title: 'Managed', promptZh: '内容管理' })
      .expect(201);

    const admin = await adminSession();
    const list = await admin.agent.get('/api/v1/admin/prompts?status=all').expect(200);
    expect(list.body.data).toHaveLength(1);

    await admin.agent
      .delete(`/api/v1/admin/prompts/${created.body.prompt.id}`)
      .set('x-csrf-token', admin.csrf)
      .expect(200);

    const deleted = await admin.agent.get('/api/v1/admin/prompts?status=deleted').expect(200);
    expect(deleted.body.data).toHaveLength(1);
    expect(deleted.body.data[0].deletedAt).toBeTruthy();

    await admin.agent
      .post(`/api/v1/admin/prompts/${created.body.prompt.id}/restore`)
      .set('x-csrf-token', admin.csrf)
      .expect(200);

    const restored = await admin.agent.get('/api/v1/admin/prompts?status=private').expect(200);
    expect(restored.body.data).toHaveLength(1);
    expect(restored.body.data[0].deletedAt).toBeNull();
  });

  it('suspends a user immediately and allows reactivation', async () => {
    const admin = await adminSession();
    const user = await registerUser({ username: 'ban-target' });

    await admin.agent
      .post(`/api/v1/admin/users/${user.userId}/suspend`)
      .set('x-csrf-token', admin.csrf)
      .expect(204);

    await user.agent.get('/api/v1/auth/me').expect(401);
    await createAgent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'ban-target', password: 'Passw0rd!' })
      .expect(403);

    await admin.agent
      .post(`/api/v1/admin/users/${user.userId}/activate`)
      .set('x-csrf-token', admin.csrf)
      .expect(204);

    await createAgent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'ban-target', password: 'Passw0rd!' })
      .expect(200);
  });

  it('masks LLM keys and enforces the registration switch', async () => {
    const admin = await adminSession();

    const initial = await admin.agent.get('/api/v1/admin/settings').expect(200);
    expect(initial.body.settings.registrationEnabled).toBe(true);
    expect(initial.body.settings.llmConfigs).toEqual([]);

    const created = await admin.agent
      .post('/api/v1/admin/ai/configs')
      .set('x-csrf-token', admin.csrf)
      .send({
        label: '测试模型',
        baseUrl: 'https://api.example.com/v1',
        model: 'gpt-test',
        apiKey: 'sk-test-secret-1234',
        reverse: true,
        translate: true,
      })
      .expect(201);

    expect(created.body.configs).toHaveLength(1);
    expect(created.body.configs[0].apiKeyMasked).toBe('••••1234');
    expect(created.body.configs[0].hasKey).toBe(true);
    expect(JSON.stringify(created.body)).not.toContain('sk-test-secret-1234');
    expect(created.body.configs[0].apiKeyEnc).toBeUndefined();

    const updated = await admin.agent
      .patch('/api/v1/admin/settings')
      .set('x-csrf-token', admin.csrf)
      .send({ registrationEnabled: false })
      .expect(200);

    expect(updated.body.settings.registrationEnabled).toBe(false);

    await createAgent()
      .post('/api/v1/auth/register')
      .send({
        username: 'closed-user',
        email: 'closed@example.com',
        password: 'Passw0rd!',
      })
      .expect(403);

    await admin.agent
      .patch('/api/v1/admin/settings')
      .set('x-csrf-token', admin.csrf)
      .send({ registrationEnabled: true })
      .expect(200);

    await createAgent()
      .post('/api/v1/auth/register')
      .send({
        username: 'open-user',
        email: 'open@example.com',
        password: 'Passw0rd!',
      })
      .expect(201);
  });
});

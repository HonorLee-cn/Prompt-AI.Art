import { describe, expect, it } from 'vitest';
import { createAdminUser, createAgent, loginUser, registerUser } from './helpers';

async function adminSession() {
  await createAdminUser('admin@test.local', 'Admin12345!');
  return loginUser('admin@test.local', 'Admin12345!');
}

describe('extension submission contract', () => {
  it('deduplicates authenticated submissions by clientRef', async () => {
    const user = await registerUser({ username: 'ext-idempotent' });
    const body = {
      title: 'Extension prompt',
      promptZh: '扩展收录',
      tags: ['扩展'],
      source: 'extension',
      clientRef: 'client-ref-auth-0001',
    };

    const first = await user.agent
      .post('/api/v1/prompts')
      .set('x-csrf-token', user.csrf)
      .send(body)
      .expect(201);
    const second = await user.agent
      .post('/api/v1/prompts')
      .set('x-csrf-token', user.csrf)
      .send(body)
      .expect(201);

    expect(second.body.prompt.id).toBe(first.body.prompt.id);

    const list = await user.agent.get('/api/v1/me/prompts').expect(200);
    expect(list.body.data).toHaveLength(1);
  });

  it('allows chrome-extension origins in CORS preflight', async () => {
    const response = await createAgent()
      .options('/api/v1/prompts')
      .set('Origin', 'chrome-extension://abcdefghijklmnopabcdefghijklmnop')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type')
      .expect(204);

    expect(response.headers['access-control-allow-origin']).toBe(
      'chrome-extension://abcdefghijklmnopabcdefghijklmnop',
    );
  });

  it('places anonymous extension submissions in the admin pending queue', async () => {
    const first = await createAgent()
      .post('/api/v1/prompts')
      .send({
        title: 'Anonymous extension',
        promptZh: '匿名扩展收录',
        source: 'extension',
        clientRef: 'client-ref-anon-0001',
      })
      .expect(201);

    const second = await createAgent()
      .post('/api/v1/prompts')
      .send({
        title: 'Anonymous extension',
        promptZh: '匿名扩展收录',
        source: 'extension',
        clientRef: 'client-ref-anon-0001',
      })
      .expect(201);

    expect(second.body.prompt.id).toBe(first.body.prompt.id);

    const publicFeed = await createAgent().get('/api/v1/prompts').expect(200);
    expect(publicFeed.body.data).toHaveLength(0);

    const admin = await adminSession();
    const queue = await admin.agent.get('/api/v1/admin/queue').expect(200);
    expect(queue.body.pending).toHaveLength(1);
    expect(queue.body.pending[0].author.id).toBeNull();
  });
});

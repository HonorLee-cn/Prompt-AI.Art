import { describe, expect, it } from 'vitest';
import { createAgent, registerUser } from './helpers';

describe('api keys', () => {
  it('creates a key, authenticates with it, and hides the secret afterwards', async () => {
    const { agent, csrf } = await registerUser({ username: 'keyuser' });

    const created = await agent
      .post('/api/v1/me/api-keys')
      .set('x-csrf-token', csrf)
      .send({ name: 'Chrome extension' })
      .expect(201);

    expect(created.body.key).toMatch(/^pa_[A-Za-z0-9_-]{8}_[A-Za-z0-9_-]{20,}$/);
    expect(created.body.apiKey.last4).toHaveLength(4);
    expect(created.body.apiKey.scopes).toContain('prompts:write');
    expect(created.body.apiKey).not.toHaveProperty('secretHash');

    const me = await createAgent()
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${created.body.key}`)
      .expect(200);
    expect(me.body.authKind).toBe('apiKey');
    expect(me.body.user.username).toBe('keyuser');
    expect(me.body.scopes).toContain('prompts:write');

    const listed = await agent.get('/api/v1/me/api-keys').expect(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0].keyPrefix).toBe(created.body.apiKey.keyPrefix);
    expect(listed.body.data[0]).not.toHaveProperty('key');
  });

  it('rejects invalid keys and keys for other users', async () => {
    await createAgent()
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer pa_aaaaaaaa_invalidsecretinvalidsecret')
      .expect(401);

    const a = await registerUser({ username: 'owner' });
    const key = await a.agent
      .post('/api/v1/me/api-keys')
      .set('x-csrf-token', a.csrf)
      .send({ name: 'owner-key' })
      .expect(201);

    const b = await registerUser({ username: 'other' });
    await b.agent
      .delete(`/api/v1/me/api-keys/${key.body.apiKey.id}`)
      .set('x-csrf-token', b.csrf)
      .expect(404);

    await createAgent()
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${key.body.key}`)
      .expect(200);
  });

  it('rotates a key and revokes the old secret immediately', async () => {
    const { agent, csrf } = await registerUser({ username: 'rotator' });
    const created = await agent
      .post('/api/v1/me/api-keys')
      .set('x-csrf-token', csrf)
      .send({ name: 'rotate-me' })
      .expect(201);

    const rotated = await agent
      .post(`/api/v1/me/api-keys/${created.body.apiKey.id}/rotate`)
      .set('x-csrf-token', csrf)
      .expect(200);

    expect(rotated.body.key).not.toBe(created.body.key);

    await createAgent()
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${created.body.key}`)
      .expect(401);

    await createAgent()
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rotated.body.key}`)
      .expect(200);
  });

  it('revokes keys and enforces the active-key limit', async () => {
    const { agent, csrf } = await registerUser({ username: 'limiter' });

    const keys: Array<{ id: string; key: string }> = [];
    for (let index = 0; index < 5; index += 1) {
      const created = await agent
        .post('/api/v1/me/api-keys')
        .set('x-csrf-token', csrf)
        .send({ name: `key-${index}` })
        .expect(201);
      keys.push({ id: created.body.apiKey.id as string, key: created.body.key as string });
    }

    const quota = await agent
      .post('/api/v1/me/api-keys')
      .set('x-csrf-token', csrf)
      .send({ name: 'key-6' })
      .expect(403);
    expect(quota.body.error.code).toBe('QUOTA_EXCEEDED');

    const first = keys[0];
    if (!first) throw new Error('expected at least one key');

    await agent.delete(`/api/v1/me/api-keys/${first.id}`).set('x-csrf-token', csrf).expect(204);

    await createAgent()
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${first.key}`)
      .expect(401);
  });

  it('does not allow API keys to manage account data', async () => {
    const { agent, csrf } = await registerUser({ username: 'keyaccount' });
    const created = await agent
      .post('/api/v1/me/api-keys')
      .set('x-csrf-token', csrf)
      .send({ name: 'readonly-key' })
      .expect(201);

    await createAgent()
      .get('/api/v1/me/api-keys')
      .set('Authorization', `Bearer ${created.body.key}`)
      .expect(403);

    await createAgent()
      .patch('/api/v1/me')
      .set('Authorization', `Bearer ${created.body.key}`)
      .send({ nickname: 'Hacked' })
      .expect(403);
  });
});

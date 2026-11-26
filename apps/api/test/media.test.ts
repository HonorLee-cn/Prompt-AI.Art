import { access } from 'node:fs/promises';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { db } from '../src/db/client';
import { media, users } from '../src/db/schema';
import { absolutePath } from '../src/media/paths';
import { cleanupExpiredMedia } from '../src/media/service';
import { createAgent, registerUser } from './helpers';

async function imageBuffer(width = 800, height = 600, color = '#1e88e5'): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: color,
    },
  })
    .png()
    .toBuffer();
}

function upload(agent: ReturnType<typeof createAgent>, buffer: Buffer, csrf?: string) {
  const request = agent.post('/api/v1/media').attach('file', buffer, 'test.png');
  if (csrf) request.set('x-csrf-token', csrf);
  return request;
}

describe('media upload', () => {
  it('uploads an image, generates variants and serves signed URLs', async () => {
    const { agent, csrf } = await registerUser({ username: 'mediauser' });
    const buffer = await imageBuffer(800, 600);

    const response = await upload(agent, buffer, csrf).expect(201);
    const record = response.body.media;

    expect(record.id).toBeTruthy();
    expect(record.width).toBe(800);
    expect(record.height).toBe(600);
    expect(record.mime).toBe('image/webp');
    expect(record.status).toBe('temp');
    expect(typeof record.blurhash).toBe('string');
    expect(record.blurhash.length).toBeGreaterThan(0);
    expect(record.variants.s).toContain('v=s');
    expect(record.variantSizes).toHaveLength(3);

    const signed = await createAgent().get(record.url).expect(200);
    expect(signed.headers['content-type']).toContain('image/webp');

    await createAgent().get(record.variants.s).expect(200);
    await agent.get(`/api/v1/media/${record.id}`).expect(200);

    await createAgent().get(`/api/v1/media/${record.id}`).expect(404);

    const tampered = String(record.url).replace(/sig=[0-9a-f]+/, `sig=${'0'.repeat(64)}`);
    await createAgent().get(tampered).expect(404);

    const malformed = String(record.url).replace(/sig=[0-9a-f]+/, `sig=${'z'.repeat(64)}`);
    await createAgent().get(malformed).expect(404);
  });

  it('deduplicates identical images per owner', async () => {
    const { agent, csrf } = await registerUser({ username: 'dedupe' });
    const buffer = await imageBuffer(640, 480, '#8e24aa');

    const first = await upload(agent, buffer, csrf).expect(201);
    const second = await upload(agent, buffer, csrf).expect(201);

    expect(second.body.media.id).toBe(first.body.media.id);
  });

  it('rejects non-image files', async () => {
    const { agent, csrf } = await registerUser({ username: 'badfile' });

    const response = await upload(agent, Buffer.from('this is not an image'), csrf).expect(422);
    expect(response.body.error.code).toBe('MEDIA_INVALID');
  });

  it('enforces the per-user storage quota', async () => {
    const { agent, csrf, userId } = await registerUser({ username: 'quota' });
    await db.update(users).set({ quotaBytes: 1 }).where(eq(users.id, userId));

    const response = await upload(agent, await imageBuffer(320, 240), csrf).expect(403);
    expect(response.body.error.code).toBe('QUOTA_EXCEEDED');
  });

  it('accepts anonymous uploads and signs their URLs', async () => {
    const response = await upload(createAgent(), await imageBuffer(400, 300), undefined).expect(
      201,
    );
    const record = response.body.media;

    expect(record.status).toBe('temp');
    await createAgent().get(record.url).expect(200);
  });

  it('cleans up expired temp media', async () => {
    const { agent, csrf } = await registerUser({ username: 'cleaner' });
    const response = await upload(agent, await imageBuffer(500, 400), csrf).expect(201);
    const record = response.body.media;

    const [row] = await db.select().from(media).where(eq(media.id, record.id)).limit(1);
    if (!row) throw new Error('media row missing');

    await access(absolutePath(row.storageKey));
    await db
      .update(media)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(media.id, record.id));

    expect(await cleanupExpiredMedia()).toBeGreaterThanOrEqual(1);

    await expect(access(absolutePath(row.storageKey))).rejects.toThrow();
    const [after] = await db.select().from(media).where(eq(media.id, record.id)).limit(1);
    expect(after?.status).toBe('deleted');
    await createAgent().get(record.url).expect(404);
  });
});

describe('media link import', () => {
  it('blocks private and loopback URLs (SSRF)', async () => {
    const agent = createAgent();

    for (const url of [
      'http://127.0.0.1:9/image.png',
      'http://localhost:8080/image.png',
      'http://169.254.169.254/latest/meta-data',
      'http://10.0.0.1/image.png',
      'http://[::1]/image.png',
    ]) {
      const response = await agent.post('/api/v1/media/from-url').send({ url }).expect(422);
      expect(response.body.error.code).toBe('REMOTE_FETCH_BLOCKED');
    }
  });

  it('rejects non-http protocols', async () => {
    const response = await createAgent()
      .post('/api/v1/media/from-url')
      .send({ url: 'file:///etc/passwd' })
      .expect(422);
    expect(response.body.error.code).toBe('REMOTE_FETCH_BLOCKED');
  });
});

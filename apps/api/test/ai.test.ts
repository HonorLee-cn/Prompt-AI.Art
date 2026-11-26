import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { createAdminUser, loginUser, registerUser } from './helpers';

const mockResult = {
  title: 'Mock image',
  promptZh: '测试反推提示词',
  promptEn: 'mock reverse prompt, cinematic lighting',
  negativePrompt: 'blurry',
  nsfwLevel: 0,
  tags: ['测试', 'cinematic'],
};

let server: Server | null = null;

async function startMockAi(): Promise<string> {
  server = createServer((req, res) => {
    if (req.url?.endsWith('/chat/completions')) {
      res.setHeader('content-type', 'application/json');
      res.end(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(mockResult) } }],
        }),
      );
      return;
    }
    res.statusCode = 404;
    res.end('not found');
  });

  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

async function adminSession() {
  await createAdminUser('admin@test.local', 'Admin12345!');
  return loginUser('admin@test.local', 'Admin12345!');
}

async function makeImage(): Promise<Buffer> {
  return sharp({
    create: { width: 400, height: 300, channels: 3, background: '#7c3aed' },
  })
    .png()
    .toBuffer();
}

describe('AI reverse prompt jobs', () => {
  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
      server = null;
    }
  });

  it('runs a job, caches the same image and passes the admin connectivity test', async () => {
    const baseUrl = await startMockAi();
    const admin = await adminSession();
    const createdConfig = await admin.agent
      .post('/api/v1/admin/ai/configs')
      .set('x-csrf-token', admin.csrf)
      .send({
        label: 'Mock Vision',
        baseUrl,
        model: 'mock-vision',
        apiKey: 'sk-mock-1234',
        reverse: true,
        translate: false,
      })
      .expect(201);
    const configId = createdConfig.body.configs[0].id as string;

    const user = await registerUser({ username: 'ai-user' });
    const image = await makeImage();

    const first = await user.agent
      .post('/api/v1/ai/reverse')
      .set('x-csrf-token', user.csrf)
      .attach('file', image, 'image.png')
      .expect(202);

    expect(first.body.job.cached).toBe(false);

    let job = first.body.job;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const response = await user.agent.get(`/api/v1/ai/jobs/${job.id}`).expect(200);
      job = response.body.job;
      if (job.status === 'succeeded' || job.status === 'failed') break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    expect(job.status).toBe('succeeded');
    expect(job.result.promptEn).toContain('mock reverse prompt');
    expect(job.media.id).toBeTruthy();

    const second = await user.agent
      .post('/api/v1/ai/reverse')
      .set('x-csrf-token', user.csrf)
      .attach('file', image, 'image.png')
      .expect(202);

    expect(second.body.job.cached).toBe(true);
    expect(second.body.job.status).toBe('succeeded');
    expect(second.body.job.result.title).toBe('Mock image');

    const test = await admin.agent
      .post(`/api/v1/admin/ai/configs/${configId}/test`)
      .set('x-csrf-token', admin.csrf)
      .expect(200);
    expect(test.body.ok).toBe(true);
    expect(test.body.model).toBe('mock-vision');
  });

  it('rejects reverse requests when AI is not configured', async () => {
    const user = await registerUser({ username: 'ai-unconfigured' });
    const image = await makeImage();

    const response = await user.agent
      .post('/api/v1/ai/reverse')
      .set('x-csrf-token', user.csrf)
      .attach('file', image, 'image.png')
      .expect(503);

    expect(response.body.error.code).toBe('AI_NOT_CONFIGURED');
  });
});

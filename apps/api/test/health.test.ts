import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

describe('system endpoints', () => {
  it('GET /healthz returns liveness payload', async () => {
    const response = await request(createApp()).get('/healthz').expect(200);

    expect(response.body.ok).toBe(true);
    expect(response.body.name).toBe('Prompt-AI.ART');
    expect(typeof response.body.uptime).toBe('number');
    expect(response.headers['x-request-id']).toBeTruthy();
  });

  it('unknown route returns a structured 404', async () => {
    const response = await request(createApp()).get('/nope').expect(404);

    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.error.requestId).toBeTruthy();
  });

  it('GET /api/v1 returns api metadata', async () => {
    const response = await request(createApp()).get('/api/v1').expect(200);

    expect(response.body.name).toBe('Prompt-AI.ART');
    expect(response.body.api).toBe('/api/v1');
  });
});

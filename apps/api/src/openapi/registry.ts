import { OpenAPIRegistry, extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

extendZodWithOpenApi(z);

export const registry = new OpenAPIRegistry();

registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'API Key',
});

const healthResponse = z.object({
  ok: z.boolean(),
  name: z.string(),
  version: z.string(),
  env: z.string(),
  uptime: z.number(),
  now: z.string(),
});

const errorResponse = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional(),
  }),
});

registry.register('Health', healthResponse);
registry.register('ErrorResponse', errorResponse);

registry.registerPath({
  method: 'get',
  path: '/healthz',
  tags: ['system'],
  summary: 'Liveness probe',
  responses: {
    200: {
      description: 'Service is alive',
      content: { 'application/json': { schema: healthResponse } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/healthz/ready',
  tags: ['system'],
  summary: 'Readiness probe (checks PostgreSQL)',
  responses: {
    200: {
      description: 'Database reachable',
      content: {
        'application/json': {
          schema: z.object({ ok: z.boolean(), db: z.string() }),
        },
      },
    },
    500: {
      description: 'Database unreachable',
      content: { 'application/json': { schema: errorResponse } },
    },
  },
});

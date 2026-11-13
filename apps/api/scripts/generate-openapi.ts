import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { config } from '../src/config/env';
import { registry } from '../src/openapi/registry';

const generator = new OpenApiGeneratorV31(registry.definitions);

const document = generator.generateDocument({
  openapi: '3.1.0',
  info: {
    title: 'Prompt-AI.ART API',
    version: '0.1.0',
    description: 'Prompt collection, review and reuse API.',
  },
  servers: [{ url: config.API_URL }],
  tags: [
    { name: 'system', description: 'Health and readiness' },
    { name: 'auth', description: 'Registration, login, email verification and password reset' },
    { name: 'me', description: 'Current user profile and preferences' },
    { name: 'api-keys', description: 'API keys for the Chrome extension and ComfyUI node' },
    { name: 'media', description: 'Image upload, link import and signed media access' },
    { name: 'prompts', description: 'Prompt collection, review state, favorites and reports' },
    { name: 'tags', description: 'Tags, autocomplete and search suggestions' },
    { name: 'admin', description: 'Single-admin moderation, users and site settings' },
    { name: 'ai', description: 'Reverse-prompt jobs and provider status' },
    { name: 'admin', description: 'Admin-only endpoints' },
  ],
});

const outDir = path.resolve(config.workspaceRoot, 'packages/contracts');
await mkdir(outDir, { recursive: true });
const outFile = path.join(outDir, 'openapi.json');
await writeFile(outFile, `${JSON.stringify(document, null, 2)}\n`, 'utf8');

console.log(`wrote ${outFile}`);

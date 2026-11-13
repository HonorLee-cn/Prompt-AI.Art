/* global process */
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

const extensionDir = path.resolve(
  import.meta.dirname,
  '../../Chrome-Extension/Prompt-AI.Art Collector',
);
const dist = path.join(extensionDir, 'dist');
const zip = path.join(extensionDir, 'prompt-ai-art-extension-0.1.0.zip');

execFileSync('pnpm', ['build:extension'], { stdio: 'inherit' });

if (!existsSync(dist)) throw new Error('Extension build output is missing.');
rmSync(zip, { force: true });
execFileSync('zip', ['-qr', zip, '.'], { cwd: dist, stdio: 'inherit' });

process.stdout.write(`Packaged ${zip} (${Math.round(statSync(zip).size / 1024)} KB)\n`);

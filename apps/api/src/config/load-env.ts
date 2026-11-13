import { existsSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

export function findWorkspaceRoot(start: string = process.cwd()): string {
  let dir = path.resolve(start);
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(path.join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(start);
}

let loaded = false;

/** Load `.env` / `.env.local` from the workspace root (not the package cwd). */
export function loadEnv(): string {
  const root = findWorkspaceRoot();
  if (loaded) return root;
  loaded = true;

  for (const name of ['.env', '.env.local']) {
    const file = path.join(root, name);
    if (existsSync(file)) {
      dotenv.config({ path: file, override: name === '.env.local' });
    }
  }

  return root;
}

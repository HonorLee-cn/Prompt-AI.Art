import { mkdir } from 'node:fs/promises';

export async function ensureDirs(dirs: string[]): Promise<void> {
  await Promise.all(dirs.map((dir) => mkdir(dir, { recursive: true })));
}

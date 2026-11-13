import path from 'node:path';
import { config } from '../config/env';
import { AppError } from '../errors';

export function datePrefix(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}/${month}/${day}`;
}

export function keyDirectory(storageKey: string): string {
  return path.dirname(storageKey);
}

export function absolutePath(storageKey: string): string {
  const root = path.resolve(config.uploadDir);
  const full = path.resolve(root, storageKey);

  if (full !== root && !full.startsWith(`${root}${path.sep}`)) {
    throw new AppError('MEDIA_INVALID', 'Invalid storage key.');
  }

  return full;
}

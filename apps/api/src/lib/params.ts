import { z } from 'zod';
import { AppError } from '../errors';

export function requireUuidParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) throw new AppError('NOT_FOUND');
  const parsed = z.string().uuid().safeParse(value);
  if (!parsed.success) throw new AppError('NOT_FOUND');
  return parsed.data;
}

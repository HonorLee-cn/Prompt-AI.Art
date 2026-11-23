import { usernameSchema } from '../auth/schemas';
import { normalizeUsername } from '../auth/service';
import { AppError } from '../errors';
import { isUuid } from '../prompts/ids';

export function requireUsernameParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) throw new AppError('NOT_FOUND');
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || isUuid(raw)) throw new AppError('NOT_FOUND');
  const parsed = usernameSchema.safeParse(raw);
  if (!parsed.success) throw new AppError('NOT_FOUND');
  return normalizeUsername(parsed.data);
}
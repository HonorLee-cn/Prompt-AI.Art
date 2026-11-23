import { usernameSchema } from '../auth/schemas';
import { normalizeUsername } from '../auth/service';
import { AppError } from '../errors';

export function requireUsernameParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) throw new AppError('NOT_FOUND');
  const parsed = usernameSchema.safeParse(value);
  if (!parsed.success) throw new AppError('NOT_FOUND');
  return normalizeUsername(parsed.data);
}
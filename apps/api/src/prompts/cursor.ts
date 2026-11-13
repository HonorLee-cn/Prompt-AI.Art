import { z } from 'zod';
import { AppError } from '../errors';

const cursorSchema = z.object({
  t: z.string(),
  i: z.string().uuid(),
});

export function encodeDateCursor(date: Date, id: string): string {
  return Buffer.from(JSON.stringify({ t: date.toISOString(), i: id })).toString('base64url');
}

export function decodeDateCursor(cursor: string | undefined): { date: Date; id: string } | null {
  if (!cursor) return null;

  try {
    const parsed = cursorSchema.parse(
      JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')),
    );
    const date = new Date(parsed.t);
    if (Number.isNaN(date.getTime())) throw new Error('invalid date');
    return { date, id: parsed.i };
  } catch {
    throw new AppError('VALIDATION_FAILED', 'Invalid cursor.');
  }
}

export function encodeRawCursor(data: Record<string, string | number>): string {
  return Buffer.from(JSON.stringify(data)).toString('base64url');
}

export function decodeRawCursor(cursor: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('invalid cursor');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new AppError('VALIDATION_FAILED', 'Invalid cursor.');
  }
}

import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { ERROR_CODES } from '@promptai/shared';
import { AppError } from '../errors';
import { logger } from '../lib/logger';

function requestIdOf(res: Parameters<RequestHandler>[1]): string | undefined {
  const value = res.locals['requestId'];
  return typeof value === 'string' ? value : undefined;
}

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route not found: ${req.method} ${req.path}`,
      requestId: requestIdOf(res),
    },
  });
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const requestId = requestIdOf(res);

  if (error instanceof ZodError) {
    res.status(422).json({
      error: {
        code: 'VALIDATION_FAILED',
        message: ERROR_CODES.VALIDATION_FAILED.message,
        details: error.issues,
        requestId,
      },
    });
    return;
  }

  if (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'MulterError'
  ) {
    const code = (error as { code?: unknown }).code;
    res.status(422).json({
      error: {
        code: 'MEDIA_INVALID',
        message: code === 'LIMIT_FILE_SIZE' ? 'File is too large.' : 'Invalid upload.',
        details: typeof code === 'string' ? { code } : undefined,
        requestId,
      },
    });
    return;
  }

  if (error instanceof AppError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
        requestId,
      },
    });
    return;
  }

  logger.error({ err: error, requestId }, 'unhandled error');
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: ERROR_CODES.INTERNAL_ERROR.message,
      requestId,
    },
  });
};

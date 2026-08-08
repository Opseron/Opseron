import type { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import pino from 'pino';
import { AppError, ErrorCategory } from '../errors/AppError.js';
import type { ValidationDetail } from '../errors/AppError.js';

const logger = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { service: 'global-error-handler' },
});

interface ErrorLogContext {
  requestId: string;
  code: string;
  category: ErrorCategory | string;
  status: number;
  method: string;
  path: string;
  tenantId?: string;
  userId?: string;
}

function toValidationDetail(issue: Record<string, unknown>): ValidationDetail {
  return {
    field: String(issue['path'] ?? 'unknown'),
    code: String(issue['code'] ?? 'invalid'),
    message: String(issue['message'] ?? 'Invalid value'),
    value: issue['value'],
  };
}

function isZodError(err: Error): { issues: Record<string, unknown>[] } | null {
  if (
    err.name === 'ZodError' &&
    'issues' in err &&
    Array.isArray((err as Record<string, unknown>)['issues'])
  ) {
    return { issues: (err as Record<string, unknown>)['issues'] as Record<string, unknown>[] };
  }
  return null;
}

function mapDbError(err: Error): AppError | null {
  const msg = err.message;

  if (msg.includes('duplicate key') || msg.includes('unique constraint')) {
    return new AppError('DUPLICATE_RESOURCE', ErrorCategory.CONFLICT, 409, 'Resource already exists');
  }
  if (msg.includes('foreign key constraint')) {
    return new AppError('INVALID_REFERENCE', ErrorCategory.VALIDATION, 400, 'Referenced resource does not exist');
  }
  if (msg.includes('not null constraint')) {
    return new AppError('MISSING_REQUIRED_FIELD', ErrorCategory.VALIDATION, 400, 'Required field is missing');
  }
  if (msg.includes('connection') || msg.includes('ECONNREFUSED')) {
    return new AppError('DB_CONNECTION_FAILED', ErrorCategory.INFRASTRUCTURE, 503, 'Database connection failed', true, 1000);
  }
  if (msg.includes('timeout')) {
    return new AppError('DB_TIMEOUT', ErrorCategory.INFRASTRUCTURE, 504, 'Database operation timed out', true, 5000);
  }
  if (msg.includes('permission denied') || msg.includes('authentication failed')) {
    return new AppError('DB_AUTH_ERROR', ErrorCategory.INFRASTRUCTURE, 503, 'Database authentication failed', true);
  }

  return null;
}

export function globalErrorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = (req.headers['x-request-id'] as string) ?? randomUUID();
  const tenantId = req.headers['x-tenant-id'] as string | undefined;
  const userId = req.headers['x-user-id'] as string | undefined;

  let appError: AppError;

  if (err instanceof AppError) {
    appError = err;
  } else {
    const zodIssues = isZodError(err);
    if (zodIssues) {
      const details = zodIssues.issues.map(toValidationDetail);
      appError = new AppError(
        'VALIDATION_REQUEST',
        ErrorCategory.VALIDATION,
        422,
        'Request validation failed',
        false,
        undefined,
        details,
      );
    } else {
      const mapped = mapDbError(err);
      if (mapped) {
        appError = mapped;
      } else {
        appError = new AppError(
          'INTERNAL_UNEXPECTED',
          ErrorCategory.INTERNAL,
          500,
          'An unexpected error occurred',
        );
      }
    }
  }

  const errorContext: ErrorLogContext = {
    requestId,
    code: appError.code,
    category: appError.category,
    status: appError.status,
    method: req.method,
    path: req.path,
    tenantId,
    userId,
  };

  if (appError.status >= 500) {
    logger.error({ err, ...errorContext }, `${req.method} ${req.path} — ${appError.code}`);
  } else {
    logger.warn({ ...errorContext }, `${req.method} ${req.path} — ${appError.code}`);
  }

  if (res.headersSent) {
    return;
  }

  res.status(appError.status).json(appError.toApiError(requestId));
}

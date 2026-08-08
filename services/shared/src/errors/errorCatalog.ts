import { AppError, ErrorCategory, type ValidationDetail } from './AppError.js';

export const Errors = {
  AUTH_INVALID_CREDENTIALS: (msg?: string) =>
    new AppError('AUTH_INVALID_CREDENTIALS', ErrorCategory.AUTHENTICATION, 401, msg ?? 'Invalid email or password'),

  AUTH_INSUFFICIENT_PERMISSIONS: (msg?: string) =>
    new AppError('AUTH_INSUFFICIENT_PERMISSIONS', ErrorCategory.AUTHORIZATION, 403, msg ?? 'Insufficient permissions'),

  AUTH_TOKEN_EXPIRED: (msg?: string) =>
    new AppError('AUTH_TOKEN_EXPIRED', ErrorCategory.AUTHENTICATION, 401, msg ?? 'Token has expired'),

  NOT_FOUND: (resourceType: string, id?: string) =>
    new AppError(`${resourceType.toUpperCase()}_NOT_FOUND`, ErrorCategory.NOT_FOUND, 404,
      id ? `${resourceType} with id ${id} not found` : `${resourceType} not found`),

  VALIDATION: (details: ValidationDetail[]) =>
    new AppError('VALIDATION_REQUEST', ErrorCategory.VALIDATION, 422, 'Request validation failed', false, undefined, details),

  CONFLICT: (code: string, message: string) =>
    new AppError(code, ErrorCategory.CONFLICT, 409, message),

  BUSINESS: (code: string, message: string) =>
    new AppError(code, ErrorCategory.BUSINESS, 409, message),

  DB_CONNECTION_FAILED: () =>
    new AppError('DB_CONNECTION_FAILED', ErrorCategory.INFRASTRUCTURE, 503, 'Database connection failed', true, 1000),

  DB_TIMEOUT: () =>
    new AppError('DB_TIMEOUT', ErrorCategory.INFRASTRUCTURE, 504, 'Database operation timed out', true, 5000),

  EXTERNAL_ERROR: (service: string, message: string) =>
    new AppError(`EXTERNAL_${service.toUpperCase()}_ERROR`, ErrorCategory.EXTERNAL, 502, message, true, 5000),

  RATE_LIMITED: (retryAfterMs: number) =>
    new AppError('RATE_LIMIT_EXCEEDED', ErrorCategory.RATE_LIMITED, 429, 'Too many requests', true, retryAfterMs),

  INTERNAL: (msg?: string) =>
    new AppError('INTERNAL_UNEXPECTED', ErrorCategory.INTERNAL, 500, msg ?? 'An unexpected error occurred'),
} as const;

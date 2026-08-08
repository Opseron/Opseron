import { describe, it, expect } from 'vitest';
import { AppError, ErrorCategory } from '../errors/AppError.js';
import { Errors } from '../errors/errorCatalog.js';

describe('AppError', () => {
  it('creates error with correct properties', () => {
    const err = new AppError('TEST_ERROR', ErrorCategory.BUSINESS, 409, 'Test message');
    expect(err.code).toBe('TEST_ERROR');
    expect(err.category).toBe(ErrorCategory.BUSINESS);
    expect(err.status).toBe(409);
    expect(err.message).toBe('Test message');
    expect(err.retryable).toBe(false);
  });

  it('creates retryable error', () => {
    const err = new AppError('RETRY_ERROR', ErrorCategory.INFRASTRUCTURE, 503, 'Retry later', true, 5000);
    expect(err.retryable).toBe(true);
    expect(err.retryAfterMs).toBe(5000);
  });

  it('formats API error response', () => {
    const err = new AppError('TEST_ERROR', ErrorCategory.BUSINESS, 409, 'Test');
    const apiError = err.toApiError('req-123');
    expect(apiError.error.code).toBe('TEST_ERROR');
    expect(apiError.error.requestId).toBe('req-123');
    expect(apiError.error.status).toBe(409);
    expect(apiError.error.category).toBe(ErrorCategory.BUSINESS);
    expect(apiError.error.retryable).toBe(false);
  });

  it('includes timestamp in API error', () => {
    const err = new AppError('TEST_ERROR', ErrorCategory.BUSINESS, 409, 'Test');
    const apiError = err.toApiError('req-123');
    expect(apiError.error.timestamp).toBeDefined();
    expect(typeof apiError.error.timestamp).toBe('string');
  });

  it('excludes stack trace in production', () => {
    const err = new AppError('TEST_ERROR', ErrorCategory.BUSINESS, 409, 'Test');
    const apiError = err.toApiError('req-123');
    expect(apiError.error.stack).toBeUndefined();
  });
});

describe('AppError with details', () => {
  it('includes validation details', () => {
    const details = [{ field: 'email', code: 'INVALID_FORMAT', message: 'Invalid email' }];
    const err = new AppError('VALIDATION_REQUEST', ErrorCategory.VALIDATION, 422, 'Validation failed', false, undefined, details);
    expect(err.details).toHaveLength(1);
    expect(err.details![0].field).toBe('email');

    const apiError = err.toApiError('req-456');
    expect(apiError.error.details).toHaveLength(1);
    expect(apiError.error.details![0].code).toBe('INVALID_FORMAT');
  });

  it('includes docs URL', () => {
    const err = new AppError('TEST_ERROR', ErrorCategory.BUSINESS, 409, 'Test', false, undefined, undefined, 'https://docs.example.com/errors/test');
    expect(err.docs).toBe('https://docs.example.com/errors/test');
    const apiError = err.toApiError('req-789');
    expect(apiError.error.docs).toBe('https://docs.example.com/errors/test');
  });
});

describe('ErrorCatalog', () => {
  it('creates NOT_FOUND error', () => {
    const err = Errors.NOT_FOUND('invoice', 'inv-001');
    expect(err.status).toBe(404);
    expect(err.message).toContain('invoice');
    expect(err.message).toContain('inv-001');
    expect(err.category).toBe(ErrorCategory.NOT_FOUND);
  });

  it('creates NOT_FOUND error without id', () => {
    const err = Errors.NOT_FOUND('invoice');
    expect(err.status).toBe(404);
    expect(err.message).toBe('invoice not found');
  });

  it('creates VALIDATION error with details', () => {
    const details = [{ field: 'email', code: 'INVALID_FORMAT', message: 'Invalid email' }];
    const err = Errors.VALIDATION(details);
    expect(err.status).toBe(422);
    expect(err.details).toHaveLength(1);
    expect(err.details![0].field).toBe('email');
    expect(err.code).toBe('VALIDATION_REQUEST');
  });

  it('creates AUTH_INVALID_CREDENTIALS error', () => {
    const err = Errors.AUTH_INVALID_CREDENTIALS();
    expect(err.status).toBe(401);
    expect(err.category).toBe(ErrorCategory.AUTHENTICATION);
    expect(err.message).toBe('Invalid email or password');
  });

  it('creates AUTH_INVALID_CREDENTIALS with custom message', () => {
    const err = Errors.AUTH_INVALID_CREDENTIALS('Custom message');
    expect(err.message).toBe('Custom message');
  });

  it('creates AUTH_INSUFFICIENT_PERMISSIONS error', () => {
    const err = Errors.AUTH_INSUFFICIENT_PERMISSIONS();
    expect(err.status).toBe(403);
    expect(err.category).toBe(ErrorCategory.AUTHORIZATION);
  });

  it('creates AUTH_TOKEN_EXPIRED error', () => {
    const err = Errors.AUTH_TOKEN_EXPIRED();
    expect(err.status).toBe(401);
    expect(err.category).toBe(ErrorCategory.AUTHENTICATION);
  });

  it('creates CONFLICT error', () => {
    const err = Errors.CONFLICT('EMAIL_EXISTS', 'Email already registered');
    expect(err.status).toBe(409);
    expect(err.code).toBe('EMAIL_EXISTS');
    expect(err.category).toBe(ErrorCategory.CONFLICT);
  });

  it('creates BUSINESS error', () => {
    const err = Errors.BUSINESS('INSUFFICIENT_FUNDS', 'Insufficient funds');
    expect(err.status).toBe(409);
    expect(err.category).toBe(ErrorCategory.BUSINESS);
  });

  it('creates DB_CONNECTION_FAILED error', () => {
    const err = Errors.DB_CONNECTION_FAILED();
    expect(err.status).toBe(503);
    expect(err.retryable).toBe(true);
    expect(err.retryAfterMs).toBe(1000);
    expect(err.category).toBe(ErrorCategory.INFRASTRUCTURE);
  });

  it('creates DB_TIMEOUT error', () => {
    const err = Errors.DB_TIMEOUT();
    expect(err.status).toBe(504);
    expect(err.retryable).toBe(true);
    expect(err.retryAfterMs).toBe(5000);
  });

  it('creates EXTERNAL_ERROR error', () => {
    const err = Errors.EXTERNAL_ERROR('stripe', 'Payment service unavailable');
    expect(err.status).toBe(502);
    expect(err.code).toBe('EXTERNAL_STRIPE_ERROR');
    expect(err.retryable).toBe(true);
  });

  it('creates RATE_LIMITED error', () => {
    const err = Errors.RATE_LIMITED(30000);
    expect(err.status).toBe(429);
    expect(err.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(err.retryAfterMs).toBe(30000);
  });

  it('creates INTERNAL error', () => {
    const err = Errors.INTERNAL();
    expect(err.status).toBe(500);
    expect(err.code).toBe('INTERNAL_UNEXPECTED');
    expect(err.category).toBe(ErrorCategory.INTERNAL);
  });

  it('creates INTERNAL error with custom message', () => {
    const err = Errors.INTERNAL('Something went terribly wrong');
    expect(err.message).toBe('Something went terribly wrong');
  });
});

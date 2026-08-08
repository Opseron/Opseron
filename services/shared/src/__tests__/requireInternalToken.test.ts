import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import {
  internalServiceToken,
  internalAuthHeaders,
  requireInternalToken,
} from '../middleware/requireInternalToken.js';

interface MockRes {
  statusCode: number;
  body: unknown;
  status(c: number): MockRes;
  json(body: unknown): MockRes;
}

function mockRes(): Response {
  const res: MockRes = {
    statusCode: 200,
    body: undefined,
    status(this: MockRes, c: number) { this.statusCode = c; return this; },
    json(this: MockRes, body: unknown) { this.body = body; return this; },
  };
  return res as unknown as Response;
}

function mockReq(path: string, headers: Record<string, unknown> = {}): Request {
  return { path, originalUrl: path, headers } as unknown as Request;
}

describe('internalServiceToken — P3.6.8', () => {
  const original = process.env['INTERNAL_SERVICE_TOKEN'];

  afterEach(() => {
    if (original === undefined) delete process.env['INTERNAL_SERVICE_TOKEN'];
    else process.env['INTERNAL_SERVICE_TOKEN'] = original;
  });

  it('returns undefined when unset', () => {
    delete process.env['INTERNAL_SERVICE_TOKEN'];
    expect(internalServiceToken()).toBeUndefined();
  });

  it('returns undefined for empty string', () => {
    process.env['INTERNAL_SERVICE_TOKEN'] = '';
    expect(internalServiceToken()).toBeUndefined();
  });

  it('returns the configured value', () => {
    process.env['INTERNAL_SERVICE_TOKEN'] = 'secret-token';
    expect(internalServiceToken()).toBe('secret-token');
  });
});

describe('internalAuthHeaders — P3.6.8', () => {
  const original = process.env['INTERNAL_SERVICE_TOKEN'];

  afterEach(() => {
    if (original === undefined) delete process.env['INTERNAL_SERVICE_TOKEN'];
    else process.env['INTERNAL_SERVICE_TOKEN'] = original;
  });

  it('returns empty object when no token configured (no header leak)', () => {
    delete process.env['INTERNAL_SERVICE_TOKEN'];
    expect(internalAuthHeaders()).toEqual({});
  });

  it('returns x-internal-token when configured', () => {
    process.env['INTERNAL_SERVICE_TOKEN'] = 'abc123';
    expect(internalAuthHeaders()).toEqual({ 'x-internal-token': 'abc123' });
  });
});

describe('requireInternalToken — P3.6.8', () => {
  const original = process.env['INTERNAL_SERVICE_TOKEN'];
  let next: ReturnType<typeof vi.fn>;

  beforeEach(() => { next = vi.fn(); });
  afterEach(() => {
    if (original === undefined) delete process.env['INTERNAL_SERVICE_TOKEN'];
    else process.env['INTERNAL_SERVICE_TOKEN'] = original;
  });

  it('lets public routes pass through without a token', () => {
    process.env['INTERNAL_SERVICE_TOKEN'] = 'secret';
    const res = mockRes();
    requireInternalToken(mockReq('/healthz'), res, next);
    expect(res.statusCode).toBe(200);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('denies /internal routes with 503 when token is not configured (fail-closed)', () => {
    delete process.env['INTERNAL_SERVICE_TOKEN'];
    const res = mockRes();
    requireInternalToken(mockReq('/internal/audit'), res, next);
    expect(res.statusCode).toBe(503);
    expect((res as unknown as { body: { error: string } }).body.error).toBe('INTERNAL_SERVICE_TOKEN_NOT_CONFIGURED');
    expect(next).not.toHaveBeenCalled();
  });

  it('denies /internal routes with 403 when header is missing', () => {
    process.env['INTERNAL_SERVICE_TOKEN'] = 'secret';
    const res = mockRes();
    requireInternalToken(mockReq('/internal/audit'), res, next);
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('denies /internal routes with 403 when header does not match', () => {
    process.env['INTERNAL_SERVICE_TOKEN'] = 'secret';
    const res = mockRes();
    requireInternalToken(mockReq('/internal/audit', { 'x-internal-token': 'wrong' }), res, next);
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('allows /internal routes with a matching token', () => {
    process.env['INTERNAL_SERVICE_TOKEN'] = 'secret';
    const res = mockRes();
    requireInternalToken(mockReq('/internal/audit', { 'x-internal-token': 'secret' }), res, next);
    expect(res.statusCode).toBe(200);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('guards nested internal paths (e.g. /crm/internal/summary/*)', () => {
    process.env['INTERNAL_SERVICE_TOKEN'] = 'secret';
    const res = mockRes();
    requireInternalToken(mockReq('/crm/internal/summary/revenue', { 'x-internal-token': 'secret' }), res, next);
    expect(res.statusCode).toBe(200);
    expect(next).toHaveBeenCalledTimes(1);
  });
});

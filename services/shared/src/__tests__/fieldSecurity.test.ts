import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import {
  maskValue,
  evaluateFieldCondition,
  applyFieldSecurity,
  filterWriteBody,
  fieldSecurityMiddleware,
  clearFieldSecurityPolicyCache,
  type FieldSecurityPolicy,
} from '../middleware/fieldSecurity.js';

const denyPolicy: FieldSecurityPolicy = {
  objectType: 'leads',
  fieldName: 'ssn',
  roles: ['viewer'],
  permission: 'deny',
  priority: 10,
};

const readOnlyPolicy: FieldSecurityPolicy = {
  objectType: 'leads',
  fieldName: 'status',
  roles: ['viewer'],
  permission: 'read-only',
  priority: 10,
};

const maskPolicy: FieldSecurityPolicy = {
  objectType: 'leads',
  fieldName: 'cardNumber',
  roles: ['viewer'],
  permission: 'mask',
  mask: 'partial',
  priority: 10,
};

describe('maskValue (P1 R10)', () => {
  it('fully masks with mode "full"', () => {
    expect(maskValue('123456789012', 'full')).toBe('****');
  });

  it('keeps last 4 with mode "partial"', () => {
    expect(maskValue('1234 5678 9012 3456', 'partial')).toBe('**** **** **** 3456');
    expect(maskValue('abc12345', 'partial')).toBe('****2345');
  });

  it('fully masks short values (<= 4 chars)', () => {
    expect(maskValue('1234', 'partial')).toBe('****');
    expect(maskValue('ab', 'partial')).toBe('****');
  });

  it('masks non-strings and empty strings', () => {
    expect(maskValue(12345, 'partial')).toBe('****');
    expect(maskValue('', 'partial')).toBe('****');
    expect(maskValue(null, 'full')).toBe('****');
  });

  it('defaults to full mode', () => {
    expect(maskValue('12345678')).toBe('****');
  });
});

describe('evaluateFieldCondition — real record support', () => {
  it('returns true for empty/null conditions (unconditional)', () => {
    expect(evaluateFieldCondition(null, { a: 1 })).toBe(true);
    expect(evaluateFieldCondition({}, { a: 1 })).toBe(true);
    expect(evaluateFieldCondition(undefined, undefined)).toBe(true);
  });

  it('returns false when a condition exists but no record is available', () => {
    expect(evaluateFieldCondition({ status: 'draft' }, null)).toBe(false);
    expect(evaluateFieldCondition({ status: 'draft' }, undefined)).toBe(false);
  });

  it('evaluates legacy equality form (AND over all keys)', () => {
    const cond = { status: 'draft', amount: '100' };
    expect(evaluateFieldCondition(cond, { status: 'draft', amount: 100 })).toBe(true);
    expect(evaluateFieldCondition(cond, { status: 'draft', amount: 200 })).toBe(false);
    expect(evaluateFieldCondition({ status: 'draft' }, { status: 'approved' })).toBe(false);
    expect(evaluateFieldCondition({ status: 'draft' }, {})).toBe(false);
  });

  it('evaluates operator form (eq/neq/in/contains/lt/gt)', () => {
    expect(evaluateFieldCondition({ op: 'eq', field: 'status', value: 'draft' }, { status: 'draft' })).toBe(true);
    expect(evaluateFieldCondition({ op: 'neq', field: 'status', value: 'draft' }, { status: 'approved' })).toBe(true);
    expect(evaluateFieldCondition({ op: 'in', field: 'role', value: ['admin', 'manager'] }, { role: 'manager' })).toBe(true);
    expect(evaluateFieldCondition({ op: 'in', field: 'role', value: ['admin'] }, { role: 'viewer' })).toBe(false);
    expect(evaluateFieldCondition({ op: 'contains', field: 'email', value: '@acme.com' }, { email: 'j.doe@acme.com' })).toBe(true);
    expect(evaluateFieldCondition({ op: 'lt', field: 'amount', value: 1000 }, { amount: 500 })).toBe(true);
    expect(evaluateFieldCondition({ op: 'lt', field: 'amount', value: 1000 }, { amount: 1500 })).toBe(false);
    expect(evaluateFieldCondition({ op: 'gt', field: 'amount', value: 1000 }, { amount: 1500 })).toBe(true);
  });

  it('returns false for unknown operators and missing fields', () => {
    expect(evaluateFieldCondition({ op: 'like', field: 'a', value: 'x' }, { a: 'x' })).toBe(false);
    expect(evaluateFieldCondition({ op: 'eq', field: 'missing', value: 'x' }, { a: 'x' })).toBe(false);
  });
});

describe('evaluateFieldCondition — logical groups (P1 R01)', () => {
  it('negates a nested condition with not', () => {
    expect(evaluateFieldCondition({ not: { status: 'draft' } }, { status: 'draft' })).toBe(false);
    expect(evaluateFieldCondition({ not: { status: 'draft' } }, { status: 'approved' })).toBe(true);
  });

  it('supports not in operator form', () => {
    const cond = { op: 'not', condition: { op: 'eq', field: 'status', value: 'draft' } };
    expect(evaluateFieldCondition(cond, { status: 'draft' })).toBe(false);
    expect(evaluateFieldCondition(cond, { status: 'approved' })).toBe(true);
  });

  it('all requires every nested condition to be true', () => {
    const cond = { all: [{ status: 'draft' }, { tier: 'enterprise' }] };
    expect(evaluateFieldCondition(cond, { status: 'draft', tier: 'enterprise' })).toBe(true);
    expect(evaluateFieldCondition(cond, { status: 'draft', tier: 'free' })).toBe(false);
  });

  it('all([]) is true (vacuous AND)', () => {
    expect(evaluateFieldCondition({ all: [] }, { a: 1 })).toBe(true);
    expect(evaluateFieldCondition({ op: 'all', conditions: [] }, { a: 1 })).toBe(true);
  });

  it('any requires at least one nested condition to be true', () => {
    const cond = { any: [{ status: 'draft' }, { tier: 'enterprise' }] };
    expect(evaluateFieldCondition(cond, { status: 'approved', tier: 'enterprise' })).toBe(true);
    expect(evaluateFieldCondition(cond, { status: 'approved', tier: 'free' })).toBe(false);
  });

  it('any([]) is false (vacuous OR)', () => {
    expect(evaluateFieldCondition({ any: [] }, { a: 1 })).toBe(false);
    expect(evaluateFieldCondition({ op: 'any', conditions: [] }, { a: 1 })).toBe(false);
  });

  it('supports and/or aliases in operator form', () => {
    expect(evaluateFieldCondition({ op: 'and', conditions: [{ a: '1' }, { b: '2' }] }, { a: '1', b: '2' })).toBe(true);
    expect(evaluateFieldCondition({ op: 'and', conditions: [{ a: '1' }, { b: '2' }] }, { a: '1', b: '9' })).toBe(false);
    expect(evaluateFieldCondition({ op: 'or', conditions: [{ a: '1' }, { b: '2' }] }, { a: '9', b: '2' })).toBe(true);
    expect(evaluateFieldCondition({ op: 'or', conditions: [{ a: '1' }, { b: '2' }] }, { a: '9', b: '9' })).toBe(false);
  });

  it('any([not eq, in]) combination', () => {
    const cond = {
      any: [
        { not: { op: 'eq', field: 'status', value: 'draft' } },
        { op: 'in', field: 'role', value: ['manager'] },
      ],
    };
    expect(evaluateFieldCondition(cond, { status: 'draft', role: 'viewer' })).toBe(false);
    expect(evaluateFieldCondition(cond, { status: 'approved', role: 'viewer' })).toBe(true);
    expect(evaluateFieldCondition(cond, { status: 'draft', role: 'manager' })).toBe(true);
  });

  it('all with contains + gt', () => {
    const cond = {
      all: [
        { op: 'contains', field: 'email', value: '@acme.com' },
        { op: 'gt', field: 'amount', value: 1000 },
      ],
    };
    expect(evaluateFieldCondition(cond, { email: 'j.doe@acme.com', amount: 2500 })).toBe(true);
    expect(evaluateFieldCondition(cond, { email: 'j.doe@acme.com', amount: 500 })).toBe(false);
    expect(evaluateFieldCondition(cond, { email: 'j.doe@other.com', amount: 2500 })).toBe(false);
  });

  it('supports arbitrary nesting depth', () => {
    const cond = {
      any: [
        { not: { op: 'eq', field: 'status', value: 'draft' } },
        {
          all: [
            { op: 'in', field: 'role', value: ['admin', 'manager'] },
            { op: 'contains', field: 'email', value: '@acme.com' },
          ],
        },
      ],
    };
    expect(evaluateFieldCondition(cond, { status: 'approved', role: 'viewer', email: 'x@acme.com' })).toBe(true);
    expect(evaluateFieldCondition(cond, { status: 'draft', role: 'manager', email: 'x@acme.com' })).toBe(true);
    expect(evaluateFieldCondition(cond, { status: 'draft', role: 'viewer', email: 'x@acme.com' })).toBe(false);
  });

  it('returns false for malformed logical groups (fail closed)', () => {
    expect(evaluateFieldCondition({ not: 'draft' }, { not: 'draft' })).toBe(true); // scalar → legacy equality
    expect(evaluateFieldCondition({ op: 'not' }, { a: 1 })).toBe(false); // no operand
    expect(evaluateFieldCondition({ op: 'all' }, { a: 1 })).toBe(false); // no conditions
    expect(evaluateFieldCondition({ all: [null, { a: '1' }] }, { a: '1' })).toBe(false);
  });

  it('logical groups with a missing record do not apply', () => {
    expect(evaluateFieldCondition({ any: [{ a: '1' }] }, null)).toBe(false);
    expect(evaluateFieldCondition({ not: { a: '1' } }, undefined)).toBe(false);
    expect(evaluateFieldCondition({ all: [{ a: '1' }] }, undefined)).toBe(false);
  });
});

describe('applyFieldSecurity — response filtering', () => {
  it('strips deny fields for matching roles', () => {
    const { result, filtered } = applyFieldSecurity({ id: '1', ssn: '123-45-6789', name: 'A' }, [denyPolicy], { roles: ['viewer'] });
    expect(result).toEqual({ id: '1', name: 'A' });
    expect(filtered).toBe(true);
  });

  it('strips read-only fields from responses', () => {
    const { result } = applyFieldSecurity({ id: '1', status: 'draft' }, [readOnlyPolicy], { roles: ['viewer'] });
    expect(result).toEqual({ id: '1' });
  });

  it('masks mask fields', () => {
    const { result, filtered } = applyFieldSecurity({ id: '1', cardNumber: '1234 5678 9012 3456' }, [maskPolicy], { roles: ['viewer'] });
    expect(result).toEqual({ id: '1', cardNumber: '**** **** **** 3456' });
    expect(filtered).toBe(true);
  });

  it('applies "*" fieldName to every field', () => {
    const p: FieldSecurityPolicy = { objectType: 'x', fieldName: '*', roles: ['viewer'], permission: 'mask', mask: 'full', priority: 1 };
    const { result } = applyFieldSecurity({ a: 'secret', b: 'also-secret' }, [p], { roles: ['viewer'] });
    expect(result).toEqual({ a: '****', b: '****' });
  });

  it('skips policies whose condition does not match the record', () => {
    const conditional: FieldSecurityPolicy = { ...denyPolicy, condition: { tier: 'enterprise' } };
    const { result, filtered } = applyFieldSecurity({ ssn: 'x' }, [conditional], { roles: ['viewer'], record: { tier: 'free' } });
    expect(result).toEqual({ ssn: 'x' });
    expect(filtered).toBe(false);
  });

  it('applies conditional policies when the record matches', () => {
    const conditional: FieldSecurityPolicy = { ...denyPolicy, condition: { tier: 'enterprise' } };
    const { result } = applyFieldSecurity({ ssn: 'x' }, [conditional], { roles: ['viewer'], record: { tier: 'enterprise' } });
    expect(result).toEqual({});
  });

  it('does not filter for non-matching roles', () => {
    const { result, filtered } = applyFieldSecurity({ ssn: 'x' }, [denyPolicy], { roles: ['admin'] });
    expect(result).toEqual({ ssn: 'x' });
    expect(filtered).toBe(false);
  });

  it('filters arrays of objects', () => {
    const { result, filtered } = applyFieldSecurity(
      [{ ssn: '1' }, { ssn: '2' }],
      [denyPolicy],
      { roles: ['viewer'] },
    );
    expect(result).toEqual([{}, {}]);
    expect(filtered).toBe(true);
  });

  it('leaves non-object payloads untouched', () => {
    expect(applyFieldSecurity('plain', [denyPolicy], { roles: ['viewer'] }).result).toBe('plain');
  });
});

describe('filterWriteBody — write filtering', () => {
  it('removes deny and read-only fields from the body', () => {
    const { body, removed, blocked } = filterWriteBody(
      { name: 'X', ssn: '123', status: 'draft' },
      [denyPolicy, readOnlyPolicy],
      { roles: ['viewer'] },
      true,
    );
    expect(body).toEqual({ name: 'X' });
    expect(removed.sort()).toEqual(['ssn', 'status']);
    expect(blocked).toBe(false);
  });

  it('blocks an update that contained ONLY read-only fields', () => {
    const { body, blocked } = filterWriteBody(
      { status: 'draft' },
      [readOnlyPolicy],
      { roles: ['viewer'] },
      true,
    );
    expect(body).toEqual({});
    expect(blocked).toBe(true);
  });

  it('does not block a create (POST) that contains only read-only fields — strips silently', () => {
    const { body, blocked } = filterWriteBody(
      { status: 'draft' },
      [readOnlyPolicy],
      { roles: ['viewer'] },
      false,
    );
    expect(body).toEqual({});
    expect(blocked).toBe(false);
  });

  it('passes through bodies for non-matching roles', () => {
    const { body, removed } = filterWriteBody({ status: 'draft' }, [readOnlyPolicy], { roles: ['admin'] }, true);
    expect(body).toEqual({ status: 'draft' });
    expect(removed).toEqual([]);
  });
});

describe('fieldSecurityMiddleware — integration', () => {
  beforeEach(() => {
    clearFieldSecurityPolicyCache();
  });

  function buildApp(policies: FieldSecurityPolicy[], opts: { admin?: boolean; enabled?: boolean } = {}) {
    const app = express();
    app.use(express.json());
    app.use(fieldSecurityMiddleware({
      enabled: opts.enabled,
      fetcher: async () => policies,
    }));
    app.get('/api/leads/:id', (_req, res) => {
      res.json({ id: '1', ssn: '123-45-6789', cardNumber: '1234 5678 9012 3456', name: 'A' });
    });
    app.patch('/api/leads/:id', (req, res) => {
      res.json({ id: '1', ...req.body });
    });
    app.post('/api/leads', (req, res) => {
      res.json(req.body);
    });
    return app;
  }

  const headers = (role: string) => ({ 'x-tenant-id': 't1', 'x-user-role': role });

  it('filters response bodies and sets X-Field-Security', async () => {
    const res = await request(buildApp([denyPolicy, maskPolicy])).get('/api/leads/1').set(headers('viewer'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: '1', cardNumber: '**** **** **** 3456', name: 'A' });
    expect(res.headers['x-field-security']).toBe('filtered');
  });

  it('bypasses filtering for admin roles', async () => {
    const res = await request(buildApp([denyPolicy])).get('/api/leads/1').set(headers('admin'));
    expect(res.status).toBe(200);
    expect(res.body.ssn).toBe('123-45-6789');
    expect(res.headers['x-field-security']).toBeUndefined();
  });

  it('blocks writes that contain only read-only fields (403 FIELD_READ_ONLY)', async () => {
    const res = await request(buildApp([readOnlyPolicy])).patch('/api/leads/1').set(headers('viewer')).send({ status: 'draft' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FIELD_READ_ONLY');
  });

  it('strips read-only fields from mixed write bodies and proceeds', async () => {
    const res = await request(buildApp([readOnlyPolicy])).patch('/api/leads/1').set(headers('viewer')).send({ status: 'draft', name: 'New' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: '1', name: 'New' });
  });

  it('strips deny fields from create bodies', async () => {
    const res = await request(buildApp([denyPolicy])).post('/api/leads').set(headers('viewer')).send({ name: 'X', ssn: '123' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ name: 'X' });
  });

  it('passes through when no policies match (fail-open availability)', async () => {
    const res = await request(buildApp([denyPolicy])).get('/api/leads/1').set({ 'x-tenant-id': 't1', 'x-user-role': 'sales' });
    expect(res.status).toBe(200);
    expect(res.body.ssn).toBe('123-45-6789');
  });

  it('can be disabled via enabled:false', async () => {
    const res = await request(buildApp([denyPolicy], { enabled: false })).get('/api/leads/1').set(headers('viewer'));
    expect(res.status).toBe(200);
    expect(res.body.ssn).toBe('123-45-6789');
  });

  it('recovers from fetcher errors (failing open)', async () => {
    const app = express();
    app.use(express.json());
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    app.use(fieldSecurityMiddleware({
      fetcher: async () => { throw new Error('auth-service down'); },
    }));
    app.get('/api/leads/:id', (_req, res) => { res.json({ ssn: 'x' }); });
    const res = await request(app).get('/api/leads/1').set(headers('viewer'));
    expect(res.status).toBe(200);
    expect(res.body.ssn).toBe('x');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

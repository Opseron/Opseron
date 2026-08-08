import { describe, it, expect } from 'vitest';
import {
  ACTION_PERMISSION_MAP,
  ADMIN_ROLES,
  hasModuleAccess,
  isActionAllowed,
  requirePermission,
} from '../middleware/requirePermission.js';

describe('ACTION_PERMISSION_MAP', () => {
  it('maps payroll and journal posting actions to module + level', () => {
    expect(ACTION_PERMISSION_MAP['hr:process_payroll']).toEqual({ module: 'hr', level: 'write' });
    expect(ACTION_PERMISSION_MAP['finance:post_journal']).toEqual({ module: 'finance', level: 'write' });
  });
});

describe('isActionAllowed — action permissions (P1: always-deny fix)', () => {
  it('allows hr_manager to process payroll (module hr + write)', () => {
    expect(isActionAllowed('hr:process_payroll', 'hr_manager')).toBe(true);
  });

  it('allows finance_manager to post journal entries', () => {
    expect(isActionAllowed('finance:post_journal', 'finance_manager')).toBe(true);
  });

  it('denies finance_manager payroll (wrong module)', () => {
    expect(isActionAllowed('hr:process_payroll', 'finance_manager')).toBe(false);
  });

  it('denies read-only roles even with module access', () => {
    expect(isActionAllowed('hr:process_payroll', 'viewer')).toBe(false);
    expect(isActionAllowed('hr:process_payroll', 'read_only')).toBe(false);
  });

  it('allows roles with "all" module scope and write capability', () => {
    expect(isActionAllowed('hr:process_payroll', 'manager')).toBe(true);
  });

  it('allows per-module role override that is admin', () => {
    expect(isActionAllowed('hr:process_payroll', 'viewer', { hr: 'admin' })).toBe(true);
  });

  it('allows admin and super_admin wildcards', () => {
    expect(isActionAllowed('hr:process_payroll', 'admin')).toBe(true);
    expect(isActionAllowed('hr:process_payroll', 'super_admin')).toBe(true);
    expect(isActionAllowed('hr:process_payroll', 'viewer', {}, 'admin')).toBe(true);
  });

  it('denies unknown actions for non-admin roles (fail closed)', () => {
    expect(isActionAllowed('sale:close_deal', 'sales')).toBe(false);
    expect(isActionAllowed('sale:close_deal', 'admin_fake_role')).toBe(false);
  });

  it('allows unknown actions for admin wildcards (admins bypass)', () => {
    expect(isActionAllowed('sale:close_deal', 'admin')).toBe(true);
    expect(isActionAllowed('sale:close_deal', 'viewer', {}, 'super_admin')).toBe(true);
  });

  it('still enforces classic read/write/delete/admin actions', () => {
    expect(isActionAllowed('write', 'hr_manager')).toBe(true);
    expect(isActionAllowed('delete', 'hr_manager')).toBe(true);
    expect(isActionAllowed('delete', 'finance_manager')).toBe(false);
    expect(isActionAllowed('admin', 'developer')).toBe(true);
    expect(isActionAllowed('admin', 'hr_manager')).toBe(false);
    expect(isActionAllowed('read', 'viewer')).toBe(true);
  });
});

describe('hasModuleAccess — fail closed (P1)', () => {
  it('denies absent header for non-admin', () => {
    expect(hasModuleAccess(undefined, 'finance')).toBe(false);
  });

  it('denies empty header string', () => {
    expect(hasModuleAccess('', 'finance')).toBe(false);
  });

  it('denies malformed JSON', () => {
    expect(hasModuleAccess('{not json', 'finance')).toBe(false);
  });

  it('denies non-object shapes', () => {
    expect(hasModuleAccess('[]', 'finance')).toBe(false);
    expect(hasModuleAccess('"str"', 'finance')).toBe(false);
    expect(hasModuleAccess('null', 'finance')).toBe(false);
  });

  it('denies empty map', () => {
    expect(hasModuleAccess('{}', 'finance')).toBe(false);
  });

  it('denies module that is not a key of the map', () => {
    expect(hasModuleAccess('{"finance":"finance_manager"}', 'hr')).toBe(false);
  });

  it('allows module present with any role', () => {
    expect(hasModuleAccess('{"finance":"finance_manager"}', 'finance')).toBe(true);
    expect(hasModuleAccess('{"hr":"viewer"}', 'hr')).toBe(true);
  });

  it('allows admin wildcard module roles', () => {
    expect(hasModuleAccess('{"hr":"admin"}', 'hr')).toBe(true);
    expect(hasModuleAccess('{"hr":"*"}', 'hr')).toBe(true);
    expect(hasModuleAccess('{"hr":"all"}', 'hr')).toBe(true);
  });

  it('allows admin/super_admin userRole regardless of header', () => {
    expect(hasModuleAccess(undefined, 'finance', 'admin')).toBe(true);
    expect(hasModuleAccess('{"finance":"x"}', 'hr', 'super_admin')).toBe(true);
    expect(hasModuleAccess(undefined, 'finance', 'viewer')).toBe(false);
  });
});

describe('requirePermission middleware — action permissions end-to-end', () => {
  function makeReq(headers: Record<string, string> = {}) {
    return {
      headers,
      method: 'POST',
      path: '/payroll-runs/:id/process',
      originalUrl: '/payroll-runs/abc/process',
      baseUrl: '',
      body: {},
      params: {},
      query: {},
      get: (h: string) => headers[h],
    } as never;
  }

  function makeRes() {
    const state: { status?: number; jsonBody?: unknown } = {};
    const res = {
      locals: {},
      status(code: number) { state.status = code; return this; },
      json(body: unknown) { state.jsonBody = body; return this; },
      setHeader() { return this; },
    };
    return { res, state };
  }

  it('allows hr_manager with module role override to process payroll', async () => {
    const { res, state } = makeRes();
    await requirePermission('hr:process_payroll')(makeReq({
      'x-user-role': 'hr_manager',
      'x-tenant-id': 't1',
      'x-module-roles': '{"hr":"hr_manager"}',
    }), res as never, () => { state.status = 200; });
    expect(state.status).toBe(200);
  });

  it('denies viewer (403) — previously this returned 403 for everyone', async () => {
    const { res, state } = makeRes();
    await requirePermission('hr:process_payroll')(makeReq({
      'x-user-role': 'viewer',
      'x-tenant-id': 't1',
      'x-module-roles': '{"hr":"viewer"}',
    }), res as never, () => { state.status = 200; });
    expect(state.status).toBe(403);
  });

  it('allows admin without any module roles header', async () => {
    const { res, state } = makeRes();
    await requirePermission('hr:process_payroll')(makeReq({
      'x-user-role': 'admin',
      'x-tenant-id': 't1',
    }), res as never, () => { state.status = 200; });
    expect(state.status).toBe(200);
  });

  it('denies non-admin without x-module-roles (fail closed)', async () => {
    const { res, state } = makeRes();
    await requirePermission('hr:process_payroll')(makeReq({
      'x-user-role': 'hr_manager',
      'x-tenant-id': 't1',
    }), res as never, () => { state.status = 200; });
    expect(state.status).toBe(403);
  });

  it('denies finance_manager on payroll action', async () => {
    const { res, state } = makeRes();
    await requirePermission('hr:process_payroll')(makeReq({
      'x-user-role': 'finance_manager',
      'x-tenant-id': 't1',
      'x-module-roles': '{"finance":"finance_manager"}',
    }), res as never, () => { state.status = 200; });
    expect(state.status).toBe(403);
  });

  it('still supports classic resource:action syntax', async () => {
    const { res, state } = makeRes();
    await requirePermission('finance_invoices', 'write')(makeReq({
      'x-user-role': 'finance_manager',
      'x-tenant-id': 't1',
      'x-module-roles': '{"finance":"finance_manager"}',
    }), res as never, () => { state.status = 200; });
    expect(state.status).toBe(200);
  });

  it('enforces x-selected-modules when present', async () => {
    const { res, state } = makeRes();
    await requirePermission('finance_invoices', 'read')(makeReq({
      'x-user-role': 'admin',
      'x-tenant-id': 't1',
      'x-selected-modules': 'hr,projects',
    }), res as never, () => { state.status = 200; });
    expect(state.status).toBe(403);
  });

  it('treats absent x-selected-modules as all modules selected (admin ok)', async () => {
    const { res, state } = makeRes();
    await requirePermission('finance_invoices', 'read')(makeReq({
      'x-user-role': 'admin',
      'x-tenant-id': 't1',
    }), res as never, () => { state.status = 200; });
    expect(state.status).toBe(200);
  });

  it('requires tenant context (401)', async () => {
    const { res, state } = makeRes();
    await requirePermission('hr:process_payroll')(makeReq({ 'x-user-role': 'admin' }), res as never, () => { state.status = 200; });
    expect(state.status).toBe(401);
  });
});

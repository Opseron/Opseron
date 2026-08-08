import { describe, it, expect } from 'vitest';
import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { getEffectiveDepartments, departmentFilterExpr } from '../utils/departmentScope.js';

const dialect = new PgDialect();

describe('getEffectiveDepartments', () => {
  it('parses the comma-separated x-department-ids header', () => {
    const headers = { 'x-department-ids': 'eng,sales, hr' };
    expect(getEffectiveDepartments(headers)).toEqual(['eng', 'sales', 'hr']);
  });

  it('trims whitespace and drops empty entries', () => {
    const headers = { 'x-department-ids': 'eng, ,sales' };
    expect(getEffectiveDepartments(headers)).toEqual(['eng', 'sales']);
  });

  it('returns null for absent or empty headers (caller applies no scope filter)', () => {
    expect(getEffectiveDepartments({})).toBeNull();
    expect(getEffectiveDepartments({ 'x-department-ids': '' })).toBeNull();
    expect(getEffectiveDepartments({ 'x-department-ids': '  ,  ' })).toBeNull();
  });
});

describe('departmentFilterExpr', () => {
  it('builds the ANY + IS NULL fragment', () => {
    const { sql: rendered, params } = dialect.sqlToQuery(departmentFilterExpr(sql`dept`, ['eng', 'sales']));
    expect(rendered).toContain('dept');
    expect(rendered).toContain('ANY');
    expect(rendered).toContain('IS NULL');
    expect(params).toEqual(['eng', 'sales']);
  });

  it('matches only tenant-global rows (NULL) when the list is empty', () => {
    const { sql: rendered } = dialect.sqlToQuery(departmentFilterExpr(sql`dept`, []));
    expect(rendered).toContain('ANY(()::uuid[])');
    expect(rendered).toContain('IS NULL');
  });
});

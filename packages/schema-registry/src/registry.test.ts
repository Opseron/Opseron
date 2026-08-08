import { describe, it, expect } from 'vitest';
import { SchemaRegistry } from './registry.js';
import { defaultRegistry } from './schemas.js';

describe('SchemaRegistry', () => {
  it('returns valid:true when no schema registered for topic', () => {
    const reg = new SchemaRegistry();
    expect(reg.validate('unknown-topic', { anything: true })).toEqual({ valid: true });
  });

  it('validates a valid payload against a registered schema', () => {
    const reg = new SchemaRegistry();
    reg.register('test', { type: 'object', required: ['id'], additionalProperties: true });
    expect(reg.validate('test', { id: '1' })).toEqual({ valid: true });
  });

  it('returns errors for an invalid payload', () => {
    const reg = new SchemaRegistry();
    reg.register('test', { type: 'object', required: ['id'], additionalProperties: true });
    const result = reg.validate('test', {});
    expect(result.valid).toBe(false);
    expect(result.errors).toBeDefined();
    expect(result.errors!.length).toBeGreaterThan(0);
  });

  it('getSchema returns the registered schema', () => {
    const reg = new SchemaRegistry();
    const schema = { type: 'object', required: ['id'], additionalProperties: true };
    reg.register('test', schema);
    expect(reg.getSchema('test')).toEqual(schema);
  });

  it('getSchema returns undefined for unknown topic', () => {
    const reg = new SchemaRegistry();
    expect(reg.getSchema('nope')).toBeUndefined();
  });
});

describe('defaultRegistry', () => {
  it('has all 13 topics registered', () => {
    const topics = [
      'leads', 'opportunities', 'quotes', 'orders', 'invoices',
      'payments', 'inventory', 'work-orders', 'tickets', 'contracts',
      'campaigns', 'hr-events', 'finance-events',
    ];
    for (const topic of topics) {
      expect(defaultRegistry.getSchema(topic)).toBeDefined();
    }
  });

  it('validates a valid leads payload', () => {
    expect(defaultRegistry.validate('leads', { id: '1', tenantId: 't1', status: 'new' }))
      .toEqual({ valid: true });
  });

  it('rejects a payments payload missing required fields', () => {
    const result = defaultRegistry.validate('payments', { id: '1', tenantId: 't1' });
    expect(result.valid).toBe(false);
  });

  it('accepts extra fields due to additionalProperties:true', () => {
    expect(defaultRegistry.validate('orders', { id: '1', tenantId: 't1', status: 'open', extra: 'ok' }))
      .toEqual({ valid: true });
  });
});

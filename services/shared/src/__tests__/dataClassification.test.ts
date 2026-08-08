import { describe, it, expect } from 'vitest';
import { classifyPayload } from '../utils/dataClassification.js';

describe('classifyPayload (P1 R07)', () => {
  it('flags email fields as restricted PII', () => {
    const { level, piiFields } = classifyPayload({ name: 'Jane Doe', email: 'jane@acme.com' });
    expect(level).toBe('restricted');
    expect(piiFields).toContain('email');
  });

  it('detects camelCase PII keys (contactEmail)', () => {
    const { level, piiFields } = classifyPayload({ contactEmail: 'jane@acme.com' });
    expect(level).toBe('restricted');
    expect(piiFields).toContain('contactEmail');
  });

  it('flags iban and national_id as restricted', () => {
    const { level, piiFields } = classifyPayload({ iban: 'DE89370400440532013000', national_id: '123456789' });
    expect(level).toBe('restricted');
    expect(piiFields).toEqual(expect.arrayContaining(['iban', 'national_id']));
  });

  it('flags card_number, salary, ssn, phone', () => {
    const { level, piiFields } = classifyPayload({
      card_number: '4111 1111 1111 1111',
      salary: 80000,
      ssn: '123-45-6789',
      phone: '+1 555 0100',
    });
    expect(level).toBe('restricted');
    expect(piiFields).toEqual(expect.arrayContaining(['card_number', 'salary', 'ssn', 'phone']));
  });

  it('classifies financial keys as confidential', () => {
    const { level, piiFields } = classifyPayload({ amount: 2500, total: 5000, revenue: 99999.5, price: 12.5 });
    expect(level).toBe('confidential');
    expect(piiFields).toEqual([]);
  });

  it('restricted wins over confidential', () => {
    const { level, piiFields } = classifyPayload({ amount: 100, email: 'x@y.com' });
    expect(level).toBe('restricted');
    expect(piiFields).toEqual(['email']);
  });

  it('defaults to internal for plain payloads', () => {
    const { level, piiFields } = classifyPayload({ name: 'Acme', status: 'draft', notes: 'hi' });
    expect(level).toBe('internal');
    expect(piiFields).toEqual([]);
  });

  it('handles null/undefined/non-object payloads defensively', () => {
    expect(classifyPayload(null as unknown as Record<string, unknown>).level).toBe('internal');
    expect(classifyPayload(undefined as unknown as Record<string, unknown>).level).toBe('internal');
    expect(classifyPayload([] as unknown as Record<string, unknown>).level).toBe('internal');
  });
});

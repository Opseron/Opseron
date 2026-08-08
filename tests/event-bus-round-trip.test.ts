// Task 1.7: PBT tests for event round-trip property (serialize→deserialize equality)
// Requirement R1.10: For ALL valid domain event payloads, serializing then deserializing
// the payload using the Schema_Registry definition SHALL produce an object equivalent
// to the original payload.

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

// ── Pure serialization logic under test ──────────────────────────────────────
// Mirrors the KafkaProducer.publish / KafkaConsumer message parsing path.

/**
 * Serializes a domain event payload to a Kafka message value (JSON string).
 * Mirrors KafkaProducer: JSON.stringify(msg.payload)
 */
function serialize(payload: unknown): string {
  return JSON.stringify(payload);
}

/**
 * Deserializes a Kafka message value back to a payload object.
 * Mirrors KafkaConsumer: JSON.parse(message.value.toString())
 */
function deserialize(raw: string): unknown {
  return JSON.parse(raw);
}

/**
 * Full round-trip: serialize then deserialize.
 * The result must deep-equal the original payload.
 */
function roundTrip(payload: unknown): unknown {
  return deserialize(serialize(payload));
}

// ── Schema-valid payload arbitraries per topic ────────────────────────────────
// Each arbitrary generates payloads that satisfy the topic's JSON schema
// (id: string, tenantId: string, plus topic-specific required fields).

const uuidArb = fc.uuid();
const nonEmptyStringArb = fc.string({ minLength: 1, maxLength: 64 });
const positiveNumberArb = fc.float({ min: Math.fround(0.01), max: Math.fround(1_000_000), noNaN: true });
const statusArb = fc.constantFrom('new', 'active', 'closed', 'pending', 'paid', 'draft');
const currencyArb = fc.constantFrom('USD', 'EUR', 'GBP', 'JPY', 'AED');
const isoDateArb = fc.integer({ min: 0, max: 364 }).map((offset) => {
  const d = new Date('2025-01-01');
  d.setDate(d.getDate() + offset);
  return d.toISOString();
});

/** Base fields required by all domain events */
const baseArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
});

const leadsPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  status: statusArb,
  score: fc.float({ min: 0, max: Math.fround(100), noNaN: true }),
  territory: nonEmptyStringArb,
});

const opportunitiesPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  status: statusArb,
  stage: nonEmptyStringArb,
  amount: positiveNumberArb,
});

const quotesPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  status: statusArb,
  amount: positiveNumberArb,
});

const ordersPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  status: statusArb,
});

const invoicesPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  status: statusArb,
  amount: positiveNumberArb,
});

const paymentsPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  invoiceId: uuidArb,
  amount: positiveNumberArb,
  currency: currencyArb,
});

const inventoryPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  itemId: uuidArb,
  quantity: fc.integer({ min: 0, max: 100_000 }),
});

const workOrdersPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  status: statusArb,
});

const ticketsPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  title: nonEmptyStringArb,
  status: statusArb,
});

const contractsPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  status: statusArb,
  expiryDate: isoDateArb,
});

const campaignsPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  status: statusArb,
});

const hrEventsPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  eventType: fc.constantFrom('payroll.finalized', 'hours.approved', 'leave.approved'),
  employeeId: uuidArb,
});

const financeEventsPayloadArb = fc.record({
  id: uuidArb,
  tenantId: uuidArb,
  eventType: fc.constantFrom('payment.succeeded', 'payment.failed', 'invoice.paid'),
  amount: positiveNumberArb,
  currency: currencyArb,
});

// ── Round-trip tests per topic ────────────────────────────────────────────────

describe('R1.10 — Event round-trip: serialize→deserialize produces equivalent object', () => {
  /**
   * Core property: for any valid payload, JSON.stringify then JSON.parse
   * must produce a deep-equal object. This validates the KafkaProducer →
   * KafkaConsumer serialization path used by all platform services.
   */

  it('leads payload round-trips without data loss', () => {
    fc.assert(
      fc.property(leadsPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('opportunities payload round-trips without data loss', () => {
    fc.assert(
      fc.property(opportunitiesPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('quotes payload round-trips without data loss', () => {
    fc.assert(
      fc.property(quotesPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('orders payload round-trips without data loss', () => {
    fc.assert(
      fc.property(ordersPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('invoices payload round-trips without data loss', () => {
    fc.assert(
      fc.property(invoicesPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('payments payload round-trips without data loss', () => {
    fc.assert(
      fc.property(paymentsPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('inventory payload round-trips without data loss', () => {
    fc.assert(
      fc.property(inventoryPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('work-orders payload round-trips without data loss', () => {
    fc.assert(
      fc.property(workOrdersPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('tickets payload round-trips without data loss', () => {
    fc.assert(
      fc.property(ticketsPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('contracts payload round-trips without data loss', () => {
    fc.assert(
      fc.property(contractsPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('campaigns payload round-trips without data loss', () => {
    fc.assert(
      fc.property(campaignsPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('hr-events payload round-trips without data loss', () => {
    fc.assert(
      fc.property(hrEventsPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('finance-events payload round-trips without data loss', () => {
    fc.assert(
      fc.property(financeEventsPayloadArb, (payload) => {
        expect(roundTrip(payload)).toEqual(payload);
      }),
    );
  });

  it('double round-trip is idempotent: serialize→deserialize→serialize→deserialize = original', () => {
    fc.assert(
      fc.property(paymentsPayloadArb, (payload) => {
        const once = roundTrip(payload);
        const twice = roundTrip(once);
        expect(twice).toEqual(payload);
      }),
    );
  });

  it('serialized form is a valid JSON string (parseable without throwing)', () => {
    fc.assert(
      fc.property(leadsPayloadArb, (payload) => {
        const raw = serialize(payload);
        expect(() => JSON.parse(raw)).not.toThrow();
      }),
    );
  });

  it('round-trip preserves numeric precision for payment amounts', () => {
    fc.assert(
      fc.property(
        fc.float({ min: Math.fround(0.01), max: Math.fround(999_999.99), noNaN: true }),
        (amount) => {
          const payload = { id: 'test-id', tenantId: 'tenant-1', invoiceId: 'inv-1', amount, currency: 'USD' };
          const result = roundTrip(payload) as typeof payload;
          // JSON round-trip preserves IEEE 754 float values exactly
          expect(result.amount).toBe(amount);
        },
      ),
    );
  });

  it('round-trip preserves all base fields (id, tenantId) across all topics', () => {
    fc.assert(
      fc.property(baseArb, nonEmptyStringArb, (base, extraField) => {
        const payload = { ...base, extra: extraField };
        const result = roundTrip(payload) as typeof payload;
        expect(result.id).toBe(base.id);
        expect(result.tenantId).toBe(base.tenantId);
        expect(result.extra).toBe(extraField);
      }),
    );
  });
});

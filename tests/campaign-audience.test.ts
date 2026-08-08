/**
 * Task 23.8: PBT test for campaign audience segment filters.
 *
 * **Validates: Requirement R23 — Marketing Automation Completeness**
 *
 * Properties verified:
 *   1. Audience segment filters are deterministic — same filter + same contacts = same result
 *   2. Audience segment filters are idempotent — applying filter twice = applying once
 *   3. Empty filter set matches all contacts
 *   4. Contradictory filters match no contacts
 *   5. Filter result is always a subset of the input contacts
 *   6. AND filters are more restrictive than individual filters
 *   7. OR filters are at least as permissive as individual filters
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

// ── Audience segment filter logic under test ──────────────────────────────────
// Mirrors the marketing-service audience segmentation (R23).

type FilterOperator = 'equals' | 'not_equals' | 'greater_than' | 'less_than' | 'contains' | 'in';
type LogicalOp = 'AND' | 'OR';

interface AudienceFilter {
  field: string;
  operator: FilterOperator;
  value: unknown;
}

interface AudienceSegment {
  filters: AudienceFilter[];
  logicalOp: LogicalOp;
}

interface Contact {
  id: string;
  email: string;
  country: string;
  industry: string;
  employeeCount: number;
  leadScore: number;
  tags: string[];
  isSubscribed: boolean;
}

function applyFilter(contact: Contact, filter: AudienceFilter): boolean {
  const actual = (contact as Record<string, unknown>)[filter.field];
  switch (filter.operator) {
    case 'equals': return actual === filter.value;
    case 'not_equals': return actual !== filter.value;
    case 'greater_than':
      return typeof actual === 'number' && typeof filter.value === 'number'
        ? actual > filter.value : false;
    case 'less_than':
      return typeof actual === 'number' && typeof filter.value === 'number'
        ? actual < filter.value : false;
    case 'contains':
      if (typeof actual === 'string' && typeof filter.value === 'string')
        return actual.includes(filter.value);
      if (Array.isArray(actual)) return actual.includes(filter.value);
      return false;
    case 'in':
      return Array.isArray(filter.value) ? filter.value.includes(actual) : false;
    default: return false;
  }
}

/**
 * Applies an audience segment to a list of contacts.
 * Returns the subset of contacts that match the segment filters.
 */
function applyAudienceSegment(contacts: Contact[], segment: AudienceSegment): Contact[] {
  if (segment.filters.length === 0) return [...contacts];

  return contacts.filter((contact) => {
    if (segment.logicalOp === 'OR') {
      return segment.filters.some((f) => applyFilter(contact, f));
    }
    // AND (default)
    return segment.filters.every((f) => applyFilter(contact, f));
  });
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const countryArb = fc.constantFrom('MA', 'FR', 'US', 'DE', 'GB', 'ES');
const industryArb = fc.constantFrom('tech', 'retail', 'manufacturing', 'finance', 'healthcare');

const contactArb: fc.Arbitrary<Contact> = fc.record({
  id: fc.uuid(),
  email: fc.emailAddress(),
  country: countryArb,
  industry: industryArb,
  employeeCount: fc.integer({ min: 1, max: 10_000 }),
  leadScore: fc.integer({ min: 0, max: 100 }),
  tags: fc.array(fc.constantFrom('vip', 'prospect', 'customer', 'churned'), { maxLength: 3 }),
  isSubscribed: fc.boolean(),
});

const contactsArb = fc.array(contactArb, { minLength: 0, maxLength: 50 });

const filterArb: fc.Arbitrary<AudienceFilter> = fc.oneof(
  fc.record({ field: fc.constant('country'), operator: fc.constant<FilterOperator>('equals'), value: countryArb }),
  fc.record({ field: fc.constant('industry'), operator: fc.constant<FilterOperator>('equals'), value: industryArb }),
  fc.record({ field: fc.constant('leadScore'), operator: fc.constant<FilterOperator>('greater_than'), value: fc.integer({ min: 0, max: 100 }) }),
  fc.record({ field: fc.constant('leadScore'), operator: fc.constant<FilterOperator>('less_than'), value: fc.integer({ min: 0, max: 100 }) }),
  fc.record({ field: fc.constant('isSubscribed'), operator: fc.constant<FilterOperator>('equals'), value: fc.boolean() }),
  fc.record({ field: fc.constant('employeeCount'), operator: fc.constant<FilterOperator>('greater_than'), value: fc.integer({ min: 0, max: 1000 }) }),
);

const segmentArb: fc.Arbitrary<AudienceSegment> = fc.record({
  filters: fc.array(filterArb, { minLength: 0, maxLength: 4 }),
  logicalOp: fc.constantFrom<LogicalOp>('AND', 'OR'),
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('R23 — Campaign Audience: filters are deterministic and idempotent', () => {

  /**
   * Property 1: Audience filters are deterministic.
   *
   * Applying the same segment to the same contact list twice must produce
   * the same result. No randomness or side effects.
   *
   * **Validates: Requirements R23**
   */
  it('audience filters are deterministic — same inputs produce same result', () => {
    fc.assert(
      fc.property(contactsArb, segmentArb, (contacts, segment) => {
        const result1 = applyAudienceSegment(contacts, segment);
        const result2 = applyAudienceSegment(contacts, segment);
        expect(result1.map((c) => c.id)).toEqual(result2.map((c) => c.id));
      }),
    );
  });

  /**
   * Property 2: Audience filters are idempotent.
   *
   * Applying the segment filter to an already-filtered result must produce
   * the same set (no contacts are added or removed on second application).
   *
   * **Validates: Requirements R23**
   */
  it('audience filters are idempotent — applying twice equals applying once', () => {
    fc.assert(
      fc.property(contactsArb, segmentArb, (contacts, segment) => {
        const once = applyAudienceSegment(contacts, segment);
        const twice = applyAudienceSegment(once, segment);
        // Applying the same filter to already-filtered results must be a no-op
        expect(twice.map((c) => c.id)).toEqual(once.map((c) => c.id));
      }),
    );
  });

  /**
   * Property 3: Filter result is always a subset of the input contacts.
   *
   * No contact can appear in the result that wasn't in the input.
   *
   * **Validates: Requirements R23**
   */
  it('filter result is always a subset of the input contacts', () => {
    fc.assert(
      fc.property(contactsArb, segmentArb, (contacts, segment) => {
        const result = applyAudienceSegment(contacts, segment);
        const inputIds = new Set(contacts.map((c) => c.id));
        for (const contact of result) {
          expect(inputIds.has(contact.id)).toBe(true);
        }
        expect(result.length).toBeLessThanOrEqual(contacts.length);
      }),
    );
  });

  /**
   * Property 4: Empty filter set matches all contacts.
   *
   * A segment with no filters is an unconditional "all contacts" segment.
   *
   * **Validates: Requirements R23**
   */
  it('empty filter set matches all contacts', () => {
    fc.assert(
      fc.property(contactsArb, fc.constantFrom<LogicalOp>('AND', 'OR'), (contacts, logicalOp) => {
        const segment: AudienceSegment = { filters: [], logicalOp };
        const result = applyAudienceSegment(contacts, segment);
        expect(result).toHaveLength(contacts.length);
        expect(result.map((c) => c.id)).toEqual(contacts.map((c) => c.id));
      }),
    );
  });

  /**
   * Property 5: AND segment is at most as large as each individual filter result.
   *
   * An AND segment can only be more restrictive than any single filter alone.
   *
   * **Validates: Requirements R23**
   */
  it('AND segment result size <= each individual filter result size', () => {
    fc.assert(
      fc.property(
        contactsArb,
        fc.array(filterArb, { minLength: 2, maxLength: 3 }),
        (contacts, filters) => {
          const andSegment: AudienceSegment = { filters, logicalOp: 'AND' };
          const andResult = applyAudienceSegment(contacts, andSegment);

          for (const filter of filters) {
            const singleSegment: AudienceSegment = { filters: [filter], logicalOp: 'AND' };
            const singleResult = applyAudienceSegment(contacts, singleSegment);
            expect(andResult.length).toBeLessThanOrEqual(singleResult.length);
          }
        },
      ),
    );
  });

  /**
   * Property 6: OR segment result size >= each individual filter result size.
   *
   * An OR segment is at least as permissive as any single filter alone.
   *
   * **Validates: Requirements R23**
   */
  it('OR segment result size >= each individual filter result size', () => {
    fc.assert(
      fc.property(
        contactsArb,
        fc.array(filterArb, { minLength: 2, maxLength: 3 }),
        (contacts, filters) => {
          const orSegment: AudienceSegment = { filters, logicalOp: 'OR' };
          const orResult = applyAudienceSegment(contacts, orSegment);

          for (const filter of filters) {
            const singleSegment: AudienceSegment = { filters: [filter], logicalOp: 'AND' };
            const singleResult = applyAudienceSegment(contacts, singleSegment);
            expect(orResult.length).toBeGreaterThanOrEqual(singleResult.length);
          }
        },
      ),
    );
  });

  /**
   * Property 7: No duplicate contacts in result.
   *
   * Each contact must appear at most once in the filtered result.
   *
   * **Validates: Requirements R23**
   */
  it('no duplicate contacts in filter result', () => {
    fc.assert(
      fc.property(contactsArb, segmentArb, (contacts, segment) => {
        const result = applyAudienceSegment(contacts, segment);
        const ids = result.map((c) => c.id);
        const uniqueIds = new Set(ids);
        expect(uniqueIds.size).toBe(ids.length);
      }),
    );
  });

  /**
   * Property 8: Contradictory AND filters match no contacts.
   *
   * A segment requiring isSubscribed=true AND isSubscribed=false
   * must match zero contacts.
   *
   * **Validates: Requirements R23**
   */
  it('contradictory AND filters match no contacts', () => {
    fc.assert(
      fc.property(contactsArb, (contacts) => {
        const segment: AudienceSegment = {
          filters: [
            { field: 'isSubscribed', operator: 'equals', value: true },
            { field: 'isSubscribed', operator: 'equals', value: false },
          ],
          logicalOp: 'AND',
        };
        const result = applyAudienceSegment(contacts, segment);
        expect(result).toHaveLength(0);
      }),
    );
  });

  // ── Concrete regression tests ─────────────────────────────────────────────

  it('country=MA filter returns only Moroccan contacts', () => {
    const contacts: Contact[] = [
      { id: '1', email: 'a@ma.com', country: 'MA', industry: 'tech', employeeCount: 10, leadScore: 80, tags: [], isSubscribed: true },
      { id: '2', email: 'b@fr.com', country: 'FR', industry: 'retail', employeeCount: 50, leadScore: 60, tags: [], isSubscribed: true },
      { id: '3', email: 'c@ma.com', country: 'MA', industry: 'finance', employeeCount: 5, leadScore: 90, tags: [], isSubscribed: false },
    ];
    const segment: AudienceSegment = {
      filters: [{ field: 'country', operator: 'equals', value: 'MA' }],
      logicalOp: 'AND',
    };
    const result = applyAudienceSegment(contacts, segment);
    expect(result).toHaveLength(2);
    expect(result.every((c) => c.country === 'MA')).toBe(true);
  });

  it('leadScore > 70 AND isSubscribed=true returns high-score subscribers', () => {
    const contacts: Contact[] = [
      { id: '1', email: 'a@x.com', country: 'US', industry: 'tech', employeeCount: 100, leadScore: 85, tags: [], isSubscribed: true },
      { id: '2', email: 'b@x.com', country: 'US', industry: 'tech', employeeCount: 100, leadScore: 85, tags: [], isSubscribed: false },
      { id: '3', email: 'c@x.com', country: 'US', industry: 'tech', employeeCount: 100, leadScore: 50, tags: [], isSubscribed: true },
    ];
    const segment: AudienceSegment = {
      filters: [
        { field: 'leadScore', operator: 'greater_than', value: 70 },
        { field: 'isSubscribed', operator: 'equals', value: true },
      ],
      logicalOp: 'AND',
    };
    const result = applyAudienceSegment(contacts, segment);
    expect(result).toHaveLength(1);
    expect(result[0]!.id).toBe('1');
  });
});

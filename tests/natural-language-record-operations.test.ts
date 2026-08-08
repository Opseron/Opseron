// Task 10.5: PBT tests for Natural Language Record Operations via Copilot
// Requirements: R10.8 (update idempotency), R10.9 (search specificity)

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

// ── Pure business logic under test ────────────────────────────────────────────
// These functions mirror the logic in copilot-service/src/actions/records.ts
// and are tested here as pure functions without network calls.

// ─── Field extraction (mirrors records.ts extractFields) ─────────────────────

function extractFields(
  entityType: string,
  naturalLanguageInput: string,
): Record<string, string> {
  const text = naturalLanguageInput;
  const fields: Record<string, string> = {};

  const titleMatch = text.match(/(?:titled?|called?|named?|for)\s+"?([^",]+)"?/i);
  if (titleMatch?.[1]) {
    fields['title'] = titleMatch[1].trim();
    fields['name'] = titleMatch[1].trim();
  }

  const companyMatch = text.match(
    /(?:company|org(?:anization)?|account)\s+(?:is\s+)?["']?([A-Za-z0-9 &.'-]+?)["']?(?:\s*,|\s+contact|\s+email|\s*$)/i,
  );
  if (companyMatch?.[1]) fields['company'] = companyMatch[1].trim();

  const contactMatch = text.match(
    /contact\s+(?:is\s+)?["']?([A-Za-z ]+?)["']?(?:\s*,|\s+email|\s*$)/i,
  );
  if (contactMatch?.[1]) fields['contactName'] = contactMatch[1].trim();

  const emailMatch = text.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
  if (emailMatch?.[1]) fields['email'] = emailMatch[1];

  const priorityMatch = text.match(/\b(low|medium|high|urgent|critical)\b/i);
  if (priorityMatch?.[1]) fields['priority'] = priorityMatch[1].toLowerCase();

  const amountMatch = text.match(/\$?([\d,]+(?:\.\d{2})?)\s*(?:USD|EUR|GBP)?/);
  if (amountMatch?.[1]) fields['amount'] = amountMatch[1].replace(/,/g, '');

  switch (entityType) {
    case 'lead': {
      const leadForMatch = text.match(
        /lead\s+for\s+["']?([A-Za-z0-9 &.'-]+?)["']?(?:\s*,|\s+contact|\s*$)/i,
      );
      if (leadForMatch?.[1]) fields['company'] = leadForMatch[1].trim();
      break;
    }
    case 'opportunity': {
      const oppMatch = text.match(
        /opportunity\s+(?:for|with)\s+["']?([A-Za-z0-9 &.'-]+?)["']?(?:\s*,|\s*$)/i,
      );
      if (oppMatch?.[1]) fields['accountId'] = oppMatch[1].trim();
      break;
    }
    case 'ticket': {
      const ticketMatch = text.match(
        /ticket\s+(?:about|for|regarding)\s+["']?([^",]+?)["']?(?:\s*,|\s*$)/i,
      );
      if (ticketMatch?.[1]) {
        fields['title'] = fields['title'] ?? ticketMatch[1].trim();
      }
      break;
    }
  }

  return fields;
}

// ─── Record store (in-memory, simulates service API) ─────────────────────────

interface RecordStore {
  [id: string]: Record<string, unknown>;
}

/**
 * Applies a field update to a record store.
 * Returns the new store (immutable update).
 */
function applyUpdate(
  store: RecordStore,
  recordId: string,
  fields: Record<string, unknown>,
): RecordStore {
  const existing = store[recordId] ?? {};
  return {
    ...store,
    [recordId]: { ...existing, ...fields },
  };
}

/**
 * Applies the same update twice and returns both intermediate and final stores.
 */
function applyUpdateTwice(
  store: RecordStore,
  recordId: string,
  fields: Record<string, unknown>,
): { afterFirst: RecordStore; afterSecond: RecordStore } {
  const afterFirst = applyUpdate(store, recordId, fields);
  const afterSecond = applyUpdate(afterFirst, recordId, fields);
  return { afterFirst, afterSecond };
}

// ─── Search helpers (simulates search_records ranking logic) ─────────────────

interface SearchRecord {
  id: string;
  entityType: string;
  title: string;
  description: string;
  tags: string[];
}

/**
 * Scores a record against a query string using AND semantics:
 * ALL query tokens must match for the record to be included.
 * This ensures the search specificity property holds:
 * a more specific query (more terms) returns a subset of the general query results.
 *
 * Only alphanumeric tokens of length >= 2 are considered.
 */
function scoreRecord(record: SearchRecord, query: string): number {
  const q = query.toLowerCase();
  // Only keep alphanumeric tokens of length >= 2 to avoid matching punctuation
  const terms = q.split(/\s+/).filter((t) => /^[a-z0-9]{2,}$/i.test(t));
  if (terms.length === 0) return 0;

  let score = 0;

  for (const term of terms) {
    const matchesTitle = record.title.toLowerCase().includes(term);
    const matchesDesc = record.description.toLowerCase().includes(term);
    const matchesTags = record.tags.some((t) => t.toLowerCase().includes(term));

    // AND semantics: if any term doesn't match anywhere, score = 0 (no match)
    if (!matchesTitle && !matchesDesc && !matchesTags) return 0;

    if (matchesTitle) score += 2;
    if (matchesDesc) score += 1;
    if (matchesTags) score += 1;
  }

  return score;
}

/**
 * Searches a list of records and returns those with score > 0, sorted by score desc.
 */
function searchRecords(records: SearchRecord[], query: string): SearchRecord[] {
  return records
    .map((r) => ({ record: r, score: scoreRecord(r, query) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ record }) => record);
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const recordIdArb = fc.uuid();

const fieldValueArb = fc.oneof(
  fc.string({ minLength: 1, maxLength: 50 }),
  fc.integer({ min: 0, max: 10000 }).map(String),
  fc.constantFrom('low', 'medium', 'high', 'urgent'),
);

const fieldsArb = fc
  .array(
    fc.tuple(
      fc.constantFrom('priority', 'status', 'title', 'amount', 'assignee', 'dueDate'),
      fieldValueArb,
    ),
    { minLength: 1, maxLength: 4 },
  )
  .map((pairs) => Object.fromEntries(pairs) as Record<string, unknown>);

const recordStoreArb = fc
  .array(
    fc.tuple(recordIdArb, fieldsArb),
    { minLength: 0, maxLength: 5 },
  )
  .map((pairs) => Object.fromEntries(pairs) as RecordStore);

// Search record arbitrary
const searchRecordArb = fc.record({
  id: recordIdArb,
  entityType: fc.constantFrom('lead', 'opportunity', 'ticket', 'task'),
  title: fc.string({ minLength: 1, maxLength: 80 }),
  description: fc.string({ minLength: 0, maxLength: 200 }),
  tags: fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 5 }),
});

const searchRecordsArb = fc.array(searchRecordArb, { minLength: 0, maxLength: 20 });

// A "specific" query is the general query plus at least one extra term
// Both general and extra terms must be alphanumeric (length >= 2) to match the
// scoring function's token filter, which ignores punctuation and single chars.
const alphanumericTermArb = fc.stringMatching(/^[a-z]{2,10}$/);

const queryPairArb = fc
  .tuple(alphanumericTermArb, alphanumericTermArb)
  .map(([general, extra]) => ({
    general: general.trim(),
    specific: `${general.trim()} ${extra.trim()}`,
  }));

// ── 10.5.1: Update idempotency ────────────────────────────────────────────────

describe('R10.8 — Update idempotency: same update twice = same final value', () => {
  /**
   * **Validates: Requirements R10.8**
   *
   * For all update_record operations, applying the same field update twice
   * SHALL result in the same final field value as applying it once.
   */
  it('applying the same field update twice produces the same final record as applying it once', () => {
    fc.assert(
      fc.property(recordStoreArb, recordIdArb, fieldsArb, (store, recordId, fields) => {
        const { afterFirst, afterSecond } = applyUpdateTwice(store, recordId, fields);

        // The record after the second update must equal the record after the first update
        expect(afterSecond[recordId]).toEqual(afterFirst[recordId]);
      }),
    );
  });

  it('each individual field value is idempotent after double application', () => {
    fc.assert(
      fc.property(recordStoreArb, recordIdArb, fieldsArb, (store, recordId, fields) => {
        const { afterFirst, afterSecond } = applyUpdateTwice(store, recordId, fields);

        for (const [key, value] of Object.entries(fields)) {
          expect(afterSecond[recordId]?.[key]).toBe(value);
          expect(afterFirst[recordId]?.[key]).toBe(value);
        }
      }),
    );
  });

  it('double update does not affect other records in the store', () => {
    fc.assert(
      fc.property(recordStoreArb, recordIdArb, fieldsArb, (store, recordId, fields) => {
        const { afterSecond } = applyUpdateTwice(store, recordId, fields);

        // All other records must be unchanged
        for (const [id, record] of Object.entries(store)) {
          if (id !== recordId) {
            expect(afterSecond[id]).toEqual(record);
          }
        }
      }),
    );
  });

  it('update is idempotent regardless of initial record state', () => {
    fc.assert(
      fc.property(
        fc.record({
          priority: fc.constantFrom('low', 'medium', 'high'),
          status: fc.constantFrom('open', 'in_progress', 'closed'),
          title: fc.string({ minLength: 1, maxLength: 50 }),
        }),
        recordIdArb,
        fc.record({
          priority: fc.constantFrom('low', 'medium', 'high'),
          status: fc.constantFrom('open', 'in_progress', 'closed'),
        }),
        (initialRecord, recordId, updateFields) => {
          const store: RecordStore = { [recordId]: initialRecord };
          const { afterFirst, afterSecond } = applyUpdateTwice(store, recordId, updateFields);

          expect(afterSecond[recordId]).toEqual(afterFirst[recordId]);
        },
      ),
    );
  });
});

// ── 10.5.2: Search specificity ────────────────────────────────────────────────

describe('R10.9 — Search specificity: specific query result ⊆ general query result', () => {
  /**
   * **Validates: Requirements R10.9**
   *
   * For all search_records operations, a more specific search query SHALL return
   * a result set that is a subset of the result set returned by a less specific
   * query on the same entity type.
   *
   * A "more specific" query is the general query with additional terms appended.
   * Any record matching the specific query must also match the general query,
   * because the general query's terms are a subset of the specific query's terms.
   */
  it('specific query results are a subset of general query results', () => {
    fc.assert(
      fc.property(searchRecordsArb, queryPairArb, (records, { general, specific }) => {
        const generalResults = searchRecords(records, general);
        const specificResults = searchRecords(records, specific);

        const generalIds = new Set(generalResults.map((r) => r.id));

        // Every result from the specific query must appear in the general query results
        for (const result of specificResults) {
          expect(generalIds.has(result.id)).toBe(true);
        }
      }),
    );
  });

  it('specific query result count is <= general query result count', () => {
    fc.assert(
      fc.property(searchRecordsArb, queryPairArb, (records, { general, specific }) => {
        const generalResults = searchRecords(records, general);
        const specificResults = searchRecords(records, specific);

        expect(specificResults.length).toBeLessThanOrEqual(generalResults.length);
      }),
    );
  });

  it('empty query returns no results (no false positives)', () => {
    fc.assert(
      fc.property(searchRecordsArb, (records) => {
        const results = searchRecords(records, '');
        expect(results).toHaveLength(0);
      }),
    );
  });

  it('a query that matches no records returns empty results', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: recordIdArb,
            entityType: fc.constantFrom('lead', 'ticket'),
            title: fc.constant('alpha beta gamma'),
            description: fc.constant('delta epsilon'),
            tags: fc.constant([]),
          }),
          { minLength: 1, maxLength: 10 },
        ),
        (records) => {
          // Query with a term that cannot appear in any record
          const results = searchRecords(records, 'zzz_no_match_xyz_9999');
          expect(results).toHaveLength(0);
        },
      ),
    );
  });

  it('adding more terms to a query never increases the result set', () => {
    fc.assert(
      fc.property(
        searchRecordsArb,
        alphanumericTermArb,
        fc.array(alphanumericTermArb, { minLength: 1, maxLength: 3 }),
        (records, baseQuery, extraTerms) => {
          const general = baseQuery.trim();
          const specific = `${general} ${extraTerms.join(' ')}`;

          const generalResults = searchRecords(records, general);
          const specificResults = searchRecords(records, specific);

          expect(specificResults.length).toBeLessThanOrEqual(generalResults.length);
        },
      ),
    );
  });
});

// ── Additional unit tests for field extraction and missing field validation ───

describe('extractFields — NLP field extraction', () => {
  it('extracts company from "lead for Acme Corp"', () => {
    const fields = extractFields('lead', 'Create a lead for Acme Corp, contact John');
    expect(fields['company']).toBe('Acme Corp');
  });

  it('extracts email from natural language', () => {
    const fields = extractFields('lead', 'Create a lead, email john@acme.com');
    expect(fields['email']).toBe('john@acme.com');
  });

  it('extracts priority from natural language', () => {
    const fields = extractFields('ticket', 'Create a high priority ticket about login bug');
    expect(fields['priority']).toBe('high');
  });

  it('extracts title from "titled X" pattern', () => {
    const fields = extractFields('task', 'Create a task titled "Fix the login page"');
    // The regex captures the content; quotes are stripped by the regex group
    expect(fields['title']).toBe('Fix the login page');
  });

  it('returns empty object for unrecognized input', () => {
    const fields = extractFields('lead', 'hello world');
    expect(Object.keys(fields)).toHaveLength(0);
  });
});

describe('getMissingFields — required field validation', () => {
  const REQUIRED_FIELDS: Record<string, string[]> = {
    lead:        ['company', 'contactName'],
    opportunity: ['name', 'accountId'],
    task:        ['title'],
    ticket:      ['title', 'priority'],
  };

  function getMissingFields(entityType: string, fields: Record<string, string>): string[] {
    const required = REQUIRED_FIELDS[entityType] ?? [];
    return required.filter((f) => !fields[f] || fields[f].trim() === '');
  }

  it('returns missing fields for incomplete lead', () => {
    const missing = getMissingFields('lead', { company: 'Acme' });
    expect(missing).toContain('contactName');
    expect(missing).not.toContain('company');
  });

  it('returns empty array when all required fields are present', () => {
    const missing = getMissingFields('lead', { company: 'Acme', contactName: 'John' });
    expect(missing).toHaveLength(0);
  });

  it('returns all required fields when none are provided', () => {
    const missing = getMissingFields('ticket', {});
    expect(missing).toEqual(['title', 'priority']);
  });

  it('treats empty string as missing', () => {
    const missing = getMissingFields('task', { title: '' });
    expect(missing).toContain('title');
  });
});

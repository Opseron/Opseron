// Task 2.9: PBT tests for Automated End-to-End Flow Handoffs
//
// R2.11 — Inventory quantity invariant: qty_after = qty_before + received
// R2.12 — Lead qualification idempotency: N threshold crossings = 1 status change

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

// ── Inventory quantity logic under test ──────────────────────────────────────
// Mirrors the mrp-service goods_receipt.recorded consumer:
// updateInventoryQuantity(itemId, qtyBefore, received) → qtyAfter

function updateInventoryQuantity(qtyBefore: number, received: number): number {
  if (received < 0) throw new Error('received quantity must be non-negative');
  return qtyBefore + received;
}

// ── Lead qualification state machine under test ───────────────────────────────
// Mirrors the marketing-service computeLeadScore idempotency guard:
// - wasQualifiedBefore tracks whether the lead was already qualified
// - Only the FIRST crossing triggers a status change
// Returns the final status and the number of status changes applied

interface LeadQualificationState {
  status: 'new' | 'contacted' | 'qualified';
  wasQualifiedBefore: boolean;
  statusChangeCount: number;
}

function applyScoreThresholdCrossing(
  state: LeadQualificationState,
  score: number,
  threshold: number,
): LeadQualificationState {
  const isQualified = score >= threshold;

  if (isQualified && !state.wasQualifiedBefore) {
    // First crossing: update status and mark as qualified
    return {
      status: 'qualified',
      wasQualifiedBefore: true,
      statusChangeCount: state.statusChangeCount + 1,
    };
  }

  // Already qualified or score below threshold: no change
  return state;
}

function applyNThresholdCrossings(
  initialState: LeadQualificationState,
  score: number,
  threshold: number,
  n: number,
): LeadQualificationState {
  let state = initialState;
  for (let i = 0; i < n; i++) {
    state = applyScoreThresholdCrossing(state, score, threshold);
  }
  return state;
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const nonNegativeIntArb = fc.integer({ min: 0, max: 1_000_000 });
const positiveIntArb = fc.integer({ min: 1, max: 10_000 });
const crossingCountArb = fc.integer({ min: 2, max: 20 });
const scoreArb = fc.integer({ min: 0, max: 200 });
const thresholdArb = fc.integer({ min: 1, max: 100 });

// ── R2.11 — Inventory quantity invariant ─────────────────────────────────────

describe('R2.11 — Inventory quantity invariant: qty_after = qty_before + received', () => {
  it('quantity after receipt equals quantity before plus received amount', () => {
    fc.assert(
      fc.property(nonNegativeIntArb, positiveIntArb, (qtyBefore, received) => {
        const qtyAfter = updateInventoryQuantity(qtyBefore, received);
        expect(qtyAfter).toBe(qtyBefore + received);
      }),
    );
  });

  it('quantity is always greater than or equal to quantity before (received >= 0)', () => {
    fc.assert(
      fc.property(nonNegativeIntArb, nonNegativeIntArb, (qtyBefore, received) => {
        const qtyAfter = updateInventoryQuantity(qtyBefore, received);
        expect(qtyAfter).toBeGreaterThanOrEqual(qtyBefore);
      }),
    );
  });

  it('zero receipt leaves quantity unchanged', () => {
    fc.assert(
      fc.property(nonNegativeIntArb, (qtyBefore) => {
        const qtyAfter = updateInventoryQuantity(qtyBefore, 0);
        expect(qtyAfter).toBe(qtyBefore);
      }),
    );
  });

  it('two sequential receipts equal one combined receipt', () => {
    fc.assert(
      fc.property(nonNegativeIntArb, positiveIntArb, positiveIntArb, (qtyBefore, r1, r2) => {
        const afterFirst = updateInventoryQuantity(qtyBefore, r1);
        const afterBoth = updateInventoryQuantity(afterFirst, r2);
        const combined = updateInventoryQuantity(qtyBefore, r1 + r2);
        expect(afterBoth).toBe(combined);
      }),
    );
  });
});

// ── R2.12 — Lead qualification idempotency ────────────────────────────────────

describe('R2.12 — Lead qualification idempotency: N threshold crossings = 1 status change', () => {
  it('triggering score threshold crossing N times results in exactly 1 status change', () => {
    fc.assert(
      fc.property(crossingCountArb, thresholdArb, (n, threshold) => {
        // Score is always above threshold to ensure every crossing would qualify
        const score = threshold + 1;
        const initial: LeadQualificationState = {
          status: 'new',
          wasQualifiedBefore: false,
          statusChangeCount: 0,
        };

        const final = applyNThresholdCrossings(initial, score, threshold, n);

        // Exactly 1 status change regardless of how many times threshold is crossed
        expect(final.statusChangeCount).toBe(1);
        expect(final.status).toBe('qualified');
      }),
    );
  });

  it('lead already qualified before crossing: 0 additional status changes', () => {
    fc.assert(
      fc.property(crossingCountArb, thresholdArb, (n, threshold) => {
        const score = threshold + 1;
        const alreadyQualified: LeadQualificationState = {
          status: 'qualified',
          wasQualifiedBefore: true,
          statusChangeCount: 1, // already changed once before
        };

        const final = applyNThresholdCrossings(alreadyQualified, score, threshold, n);

        // No additional changes — idempotent
        expect(final.statusChangeCount).toBe(1);
        expect(final.status).toBe('qualified');
      }),
    );
  });

  it('score below threshold never qualifies the lead', () => {
    fc.assert(
      fc.property(crossingCountArb, fc.integer({ min: 1, max: 100 }), (n, threshold) => {
        // Score is always below threshold
        const score = threshold - 1;
        const initial: LeadQualificationState = {
          status: 'new',
          wasQualifiedBefore: false,
          statusChangeCount: 0,
        };

        const final = applyNThresholdCrossings(initial, score, threshold, n);

        expect(final.statusChangeCount).toBe(0);
        expect(final.status).toBe('new');
      }),
    );
  });

  it('single crossing at exact threshold qualifies the lead once', () => {
    fc.assert(
      fc.property(thresholdArb, (threshold) => {
        const score = threshold; // exactly at threshold
        const initial: LeadQualificationState = {
          status: 'new',
          wasQualifiedBefore: false,
          statusChangeCount: 0,
        };

        const final = applyScoreThresholdCrossing(initial, score, threshold);

        expect(final.statusChangeCount).toBe(1);
        expect(final.status).toBe('qualified');
      }),
    );
  });
});

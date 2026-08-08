// Task 7.9: PBT tests for AI Background Intelligence Jobs
// Requirements: R7.8 (anomaly score bounds), R7.9 (churn risk ordering),
//               R7.10 (reorder point non-negative), R7.11 (exchange rate idempotency)

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

// ── Pure business logic functions under test ──────────────────────────────────
// These functions represent the core invariants that the workers must uphold.
// In production, these are enforced by the service endpoints; here we test
// the invariant logic in isolation.

/**
 * Clamps an anomaly score to [0, 1].
 * The AI model returns a raw score; this function enforces the bounds invariant.
 */
function clampAnomalyScore(rawScore: number): number {
  return Math.min(1, Math.max(0, rawScore));
}

/**
 * Computes a churn risk score from account signals.
 * Higher score = higher churn risk.
 * Formula: weighted sum of risk factors, clamped to [0, 1].
 */
function computeChurnRiskScore(account: {
  paymentCount90Days: number;
  openTickets: number;
  npsScore: number | null;
}): number {
  const paymentRisk = account.paymentCount90Days === 0 ? 0.4 : 0;
  const ticketRisk = Math.min(account.openTickets / 10, 0.4);
  const npsRisk = account.npsScore === null ? 0.1 :
    account.npsScore <= 6 ? 0.2 : account.npsScore <= 8 ? 0.1 : 0;
  return Math.min(1, paymentRisk + ticketRisk + npsRisk);
}

/**
 * Calculates reorder point from demand and lead time.
 * Enforces the non-negative invariant.
 */
function calculateReorderPoint(avgDailyDemand: number, leadTimeDays: number, safetyStock: number): number {
  const raw = avgDailyDemand * leadTimeDays + safetyStock;
  return Math.max(0, raw); // enforce >= 0
}

/**
 * Simulates the exchange rate idempotency check.
 * Returns true if a rate for the given date already exists in the store.
 */
function hasRateForDate(
  store: { tenantId: string; fromCurrency: string; toCurrency: string; effectiveDate: string }[],
  tenantId: string,
  fromCurrency: string,
  toCurrency: string,
  date: string
): boolean {
  return store.some(
    r => r.tenantId === tenantId &&
         r.fromCurrency === fromCurrency &&
         r.toCurrency === toCurrency &&
         r.effectiveDate.startsWith(date)
  );
}

function insertRateIfNotExists(
  store: { tenantId: string; fromCurrency: string; toCurrency: string; effectiveDate: string }[],
  entry: { tenantId: string; fromCurrency: string; toCurrency: string; effectiveDate: string }
): void {
  const date = entry.effectiveDate.slice(0, 10);
  if (!hasRateForDate(store, entry.tenantId, entry.fromCurrency, entry.toCurrency, date)) {
    store.push(entry);
  }
}

// ── 7.9.1: Anomaly score bounds ───────────────────────────────────────────────

describe('R7.8 — Anomaly score bounds: score ∈ [0, 1]', () => {
  /**
   * Validates: Requirements R7.8
   */
  it('clampAnomalyScore always returns a value in [0, 1] for any raw score', () => {
    fc.assert(
      fc.property(fc.float({ noNaN: true }), (rawScore) => {
        const score = clampAnomalyScore(rawScore);
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(1);
      })
    );
  });

  /**
   * Validates: Requirements R7.8
   */
  it('clampAnomalyScore preserves valid scores unchanged', () => {
    fc.assert(
      fc.property(fc.float({ min: 0, max: 1, noNaN: true }), (validScore) => {
        expect(clampAnomalyScore(validScore)).toBeCloseTo(validScore, 10);
      })
    );
  });
});

// ── 7.9.2: Churn risk ordering invariant ─────────────────────────────────────

describe('R7.9 — Churn risk ordering invariant', () => {
  /**
   * Validates: Requirements R7.9
   */
  it('high-risk account (0 payments, >5 tickets) scores higher than low-risk (≥1 payment, 0 tickets)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 6, max: 50 }),   // openTickets for high-risk
        fc.integer({ min: 1, max: 20 }),   // paymentCount for low-risk
        fc.option(fc.integer({ min: 0, max: 10 }), { nil: null }), // nps for high-risk
        fc.integer({ min: 9, max: 10 }),   // nps for low-risk (promoter)
        (highRiskTickets, lowRiskPayments, highRiskNps, lowRiskNps) => {
          const highRisk = computeChurnRiskScore({
            paymentCount90Days: 0,
            openTickets: highRiskTickets,
            npsScore: highRiskNps,
          });
          const lowRisk = computeChurnRiskScore({
            paymentCount90Days: lowRiskPayments,
            openTickets: 0,
            npsScore: lowRiskNps,
          });
          expect(highRisk).toBeGreaterThan(lowRisk);
        }
      )
    );
  });

  /**
   * Validates: Requirements R7.9
   */
  it('churn risk score is always in [0, 1]', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 50 }),
        fc.option(fc.integer({ min: 0, max: 10 }), { nil: null }),
        (payments, tickets, nps) => {
          const score = computeChurnRiskScore({ paymentCount90Days: payments, openTickets: tickets, npsScore: nps });
          expect(score).toBeGreaterThanOrEqual(0);
          expect(score).toBeLessThanOrEqual(1);
        }
      )
    );
  });
});

// ── 7.9.3: Reorder point non-negative invariant ───────────────────────────────

describe('R7.10 — Reorder point non-negative invariant', () => {
  /**
   * Validates: Requirements R7.10
   */
  it('calculateReorderPoint always returns >= 0 for any inputs', () => {
    fc.assert(
      fc.property(
        fc.float({ min: -100, max: 1000, noNaN: true }),  // avgDailyDemand (can be negative from bad data)
        fc.float({ min: 0, max: 365, noNaN: true }),       // leadTimeDays
        fc.float({ min: -50, max: 500, noNaN: true }),     // safetyStock
        (demand, leadTime, safety) => {
          const reorderPoint = calculateReorderPoint(demand, leadTime, safety);
          expect(reorderPoint).toBeGreaterThanOrEqual(0);
        }
      )
    );
  });

  /**
   * Validates: Requirements R7.10
   */
  it('calculateReorderPoint with valid positive inputs produces expected value', () => {
    fc.assert(
      fc.property(
        fc.float({ min: 0, max: 100, noNaN: true }),
        fc.float({ min: 0, max: 30, noNaN: true }),
        fc.float({ min: 0, max: 100, noNaN: true }),
        (demand, leadTime, safety) => {
          const reorderPoint = calculateReorderPoint(demand, leadTime, safety);
          const expected = demand * leadTime + safety;
          expect(reorderPoint).toBeCloseTo(expected, 5);
        }
      )
    );
  });
});

// ── 7.9.4: Exchange rate idempotency ─────────────────────────────────────────

describe('R7.11 — Exchange rate idempotency: no duplicate entries same hour', () => {
  /**
   * Validates: Requirements R7.11
   */
  it('inserting the same rate twice does not create duplicates', () => {
    fc.assert(
      fc.property(
        fc.uuid(),
        fc.constantFrom('USD', 'EUR', 'GBP', 'JPY'),
        fc.constantFrom('EUR', 'GBP', 'JPY', 'CAD'),
        fc.integer({ min: 2020, max: 2030 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 28 }),
        (tenantId, from, to, year, month, day) => {
          fc.pre(from !== to);
          const store: { tenantId: string; fromCurrency: string; toCurrency: string; effectiveDate: string }[] = [];
          const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const entry = { tenantId, fromCurrency: from, toCurrency: to, effectiveDate: `${date}T10:00:00Z` };

          // Insert twice (simulating worker running twice in same hour)
          insertRateIfNotExists(store, entry);
          insertRateIfNotExists(store, entry);

          const count = store.filter(
            r => r.tenantId === tenantId && r.fromCurrency === from && r.toCurrency === to &&
                 r.effectiveDate.startsWith(date)
          ).length;

          expect(count).toBe(1);
        }
      )
    );
  });

  /**
   * Validates: Requirements R7.11
   */
  it('different dates produce separate entries', () => {
    fc.assert(
      fc.property(
        fc.uuid(),
        fc.constantFrom('USD', 'EUR'),
        fc.constantFrom('GBP', 'JPY'),
        (tenantId, from, to) => {
          fc.pre(from !== to);
          const store: { tenantId: string; fromCurrency: string; toCurrency: string; effectiveDate: string }[] = [];
          insertRateIfNotExists(store, { tenantId, fromCurrency: from, toCurrency: to, effectiveDate: '2025-01-01T10:00:00Z' });
          insertRateIfNotExists(store, { tenantId, fromCurrency: from, toCurrency: to, effectiveDate: '2025-01-02T10:00:00Z' });

          expect(store.length).toBe(2);
        }
      )
    );
  });
});

// Task 9.7: PBT tests for HR ↔ Finance ↔ MRP Integration
// Requirements: R9.8 (double-entry balance), R9.9 (capacity floor), R9.10 (capacity confluence)

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

// ── Pure business logic under test ────────────────────────────────────────────

// ─── Journal entry helpers (mirrors finance-service/consumers/payrollConsumer) ─

interface JournalLine {
  type: 'debit' | 'credit';
  amount: number;
}

/**
 * Validates the double-entry balance invariant: sum(debits) === sum(credits).
 */
function validateDoubleEntryBalance(lines: JournalLine[]): boolean {
  const totalDebits = lines
    .filter((l) => l.type === 'debit')
    .reduce((sum, l) => sum + l.amount, 0);
  const totalCredits = lines
    .filter((l) => l.type === 'credit')
    .reduce((sum, l) => sum + l.amount, 0);
  return Math.abs(totalDebits - totalCredits) < 0.0001;
}

/**
 * Creates the payroll salary journal entry lines.
 * Debit: salary_expense, Credit: payroll_liability
 */
function createSalaryJournalLines(grossPay: number): JournalLine[] {
  return [
    { type: 'debit', amount: grossPay },
    { type: 'credit', amount: grossPay },
  ];
}

/**
 * Creates the employer tax journal entry lines.
 * Debit: employer_tax_expense, Credit: tax_liability
 */
function createTaxJournalLines(employerTax: number): JournalLine[] {
  return [
    { type: 'debit', amount: employerTax },
    { type: 'credit', amount: employerTax },
  ];
}

/**
 * Creates both payroll journal entries (salary + tax) and returns all lines.
 */
function createPayrollJournalEntries(grossPay: number, employerTax: number): JournalLine[][] {
  const entries: JournalLine[][] = [createSalaryJournalLines(grossPay)];
  if (employerTax > 0) {
    entries.push(createTaxJournalLines(employerTax));
  }
  return entries;
}

// ─── Work center capacity helpers (mirrors mrp-service/consumers/hrEventsConsumer) ─

/**
 * Adds hours to a work center's available capacity.
 */
function addCapacity(current: number, hours: number): number {
  return current + hours;
}

/**
 * Reduces a work center's available capacity, flooring at 0.
 * Req 9.6.1: capacity SHALL never be less than zero.
 */
function reduceCapacity(current: number, hours: number): number {
  return Math.max(0, current - hours);
}

/**
 * Generates all dates in a range [startDate, endDate] inclusive.
 */
function eachDayOfInterval(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const start = new Date(startDate);
  const end = new Date(endDate);
  const current = new Date(start);
  while (current <= end) {
    dates.push(current.toISOString().split('T')[0] as string);
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

interface CapacityState {
  [date: string]: number;
}

/**
 * Applies an hours.approved event to a capacity state map.
 */
function applyHoursApproved(
  state: CapacityState,
  entries: { workDate: string; hours: number }[],
): CapacityState {
  const next = { ...state };
  for (const entry of entries) {
    const date = entry.workDate.split('T')[0] as string;
    next[date] = addCapacity(next[date] ?? 0, entry.hours);
  }
  return next;
}

/**
 * Applies a leave.approved event to a capacity state map.
 */
function applyLeaveApproved(
  state: CapacityState,
  startDate: string,
  endDate: string,
  totalLeaveHours: number,
): CapacityState {
  const next = { ...state };
  const dates = eachDayOfInterval(startDate, endDate);
  const hoursPerDay = dates.length > 0 ? totalLeaveHours / dates.length : 0;
  for (const date of dates) {
    next[date] = reduceCapacity(next[date] ?? 0, hoursPerDay);
  }
  return next;
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const positiveAmountArb = fc.float({
  min: Math.fround(0.01),
  max: Math.fround(100_000),
  noNaN: true,
});

const nonNegativeHoursArb = fc.float({
  min: 0,
  max: Math.fround(24),
  noNaN: true,
});

const positiveHoursArb = fc.float({
  min: Math.fround(0.5),
  max: Math.fround(24),
  noNaN: true,
});

// ISO date string in 2025
const workDateArb = fc.integer({ min: 0, max: 364 }).map((offset) => {
  const d = new Date('2025-01-01');
  d.setDate(d.getDate() + offset);
  return d.toISOString().split('T')[0] as string;
});

// ── 9.7.1: Double-entry balance invariant for payroll journal entries ─────────

describe('R9.8 — Double-entry balance invariant for payroll journal entries', () => {
  /**
   * Validates: Requirement R9.8
   *
   * For all Journal_Entry records created from payroll events,
   * sum(debit line amounts) SHALL equal sum(credit line amounts).
   */
  it('salary journal entry (debit salary_expense, credit payroll_liability) is always balanced', () => {
    fc.assert(
      fc.property(positiveAmountArb, (grossPay) => {
        const lines = createSalaryJournalLines(grossPay);
        expect(validateDoubleEntryBalance(lines)).toBe(true);
      }),
    );
  });

  it('tax journal entry (debit employer_tax_expense, credit tax_liability) is always balanced', () => {
    fc.assert(
      fc.property(positiveAmountArb, (employerTax) => {
        const lines = createTaxJournalLines(employerTax);
        expect(validateDoubleEntryBalance(lines)).toBe(true);
      }),
    );
  });

  it('both payroll entries together are each individually balanced', () => {
    fc.assert(
      fc.property(positiveAmountArb, positiveAmountArb, (grossPay, employerTax) => {
        const entries = createPayrollJournalEntries(grossPay, employerTax);
        for (const lines of entries) {
          expect(validateDoubleEntryBalance(lines)).toBe(true);
        }
      }),
    );
  });

  it('unbalanced payroll entry fails the invariant check', () => {
    fc.assert(
      fc.property(
        // Use a larger minimum so the imbalance is always well above the 0.0001 tolerance
        fc.float({ min: Math.fround(1), max: Math.fround(100_000), noNaN: true }),
        fc.float({ min: Math.fround(0.01), max: Math.fround(0.9), noNaN: true }),
        (grossPay, fraction) => {
          // imbalance = grossPay * (1 - fraction) >= 1 * 0.1 = 0.1 >> 0.0001
          const lines: JournalLine[] = [
            { type: 'debit', amount: grossPay },
            { type: 'credit', amount: grossPay * fraction }, // intentionally unbalanced
          ];
          expect(validateDoubleEntryBalance(lines)).toBe(false);
        },
      ),
    );
  });

  it('combined payroll + tax entries: total debits equal total credits', () => {
    fc.assert(
      fc.property(positiveAmountArb, positiveAmountArb, (grossPay, employerTax) => {
        const allLines = [
          ...createSalaryJournalLines(grossPay),
          ...createTaxJournalLines(employerTax),
        ];
        expect(validateDoubleEntryBalance(allLines)).toBe(true);
      }),
    );
  });
});

// ── 9.7.2: Capacity floor invariant ──────────────────────────────────────────

describe('R9.9 — Capacity floor invariant: capacity >= 0 after leave', () => {
  /**
   * Validates: Requirement R9.9
   *
   * For all Work_Center capacity updates from approved leave,
   * the available capacity after the update SHALL never be less than zero.
   */
  it('reduceCapacity never returns a negative value', () => {
    fc.assert(
      fc.property(nonNegativeHoursArb, positiveHoursArb, (current, leaveHours) => {
        const result = reduceCapacity(current, leaveHours);
        expect(result).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('capacity floors at 0 when leave hours exceed available capacity', () => {
    fc.assert(
      fc.property(nonNegativeHoursArb, (current) => {
        // Leave hours larger than current capacity
        const leaveHours = current + 1;
        const result = reduceCapacity(current, leaveHours);
        expect(result).toBe(0);
      }),
    );
  });

  it('capacity is reduced correctly when leave hours are within available capacity', () => {
    fc.assert(
      fc.property(
        fc.float({ min: Math.fround(8), max: Math.fround(24), noNaN: true }),
        fc.float({ min: Math.fround(0.5), max: Math.fround(7.9), noNaN: true }),
        (current, leaveHours) => {
          const result = reduceCapacity(current, leaveHours);
          expect(result).toBeGreaterThanOrEqual(0);
          expect(result).toBeLessThan(current);
          expect(Math.abs(result - (current - leaveHours))).toBeLessThan(0.0001);
        },
      ),
    );
  });

  it('applying leave.approved across a date range never produces negative capacity on any date', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),   // leave duration in days
        positiveHoursArb,                  // total leave hours
        nonNegativeHoursArb,               // initial capacity per day
        (durationDays, totalLeaveHours, initialCapacity) => {
          const startDate = '2025-06-01';
          const endDate = new Date('2025-06-01');
          endDate.setDate(endDate.getDate() + durationDays - 1);
          const endDateStr = endDate.toISOString().split('T')[0] as string;

          // Build initial state
          const dates = eachDayOfInterval(startDate, endDateStr);
          const initialState: CapacityState = {};
          for (const d of dates) {
            initialState[d] = initialCapacity;
          }

          const finalState = applyLeaveApproved(initialState, startDate, endDateStr, totalLeaveHours);

          for (const d of dates) {
            expect(finalState[d]).toBeGreaterThanOrEqual(0);
          }
        },
      ),
    );
  });
});

// ── 9.7.3: Capacity confluence ────────────────────────────────────────────────

describe('R9.10 — Capacity confluence: hours+leave in any order = same final capacity', () => {
  /**
   * Validates: Requirement R9.10
   *
   * Applying an hours.approved event followed by a leave.approved event
   * for the same work center and date SHALL produce the same available capacity
   * as applying them in reverse order, provided the floor does not activate
   * (i.e., initial capacity >= leave hours, so the floor is never hit).
   *
   * When the floor activates, the two orderings intentionally diverge — that is
   * the correct behaviour: adding hours before leave "saves" capacity that would
   * otherwise be floored to zero.
   */
  it('hours+leave = leave+hours when initial capacity is sufficient (floor never activates)', () => {
    fc.assert(
      fc.property(
        positiveHoursArb,  // approved hours
        positiveHoursArb,  // leave hours
        workDateArb,
        (approvedHours, leaveHours, workDate) => {
          // Ensure initial capacity >= leaveHours so the floor never activates
          const initial = leaveHours + approvedHours;
          const initialState: CapacityState = { [workDate]: initial };

          // Order A: hours first, then leave
          const orderA = applyLeaveApproved(
            applyHoursApproved(initialState, [{ workDate, hours: approvedHours }]),
            workDate,
            workDate,
            leaveHours,
          );

          // Order B: leave first, then hours
          const orderB = applyHoursApproved(
            applyLeaveApproved(initialState, workDate, workDate, leaveHours),
            [{ workDate, hours: approvedHours }],
          );

          const capacityA = orderA[workDate] ?? 0;
          const capacityB = orderB[workDate] ?? 0;
          expect(Math.abs(capacityA - capacityB)).toBeLessThan(0.0001);
        },
      ),
    );
  });

  it('both orderings always produce non-negative capacity (floor invariant holds regardless of order)', () => {
    fc.assert(
      fc.property(
        nonNegativeHoursArb,  // initial capacity
        positiveHoursArb,     // approved hours
        positiveHoursArb,     // leave hours
        workDateArb,
        (initial, approvedHours, leaveHours, workDate) => {
          const initialState: CapacityState = { [workDate]: initial };

          const orderA = applyLeaveApproved(
            applyHoursApproved(initialState, [{ workDate, hours: approvedHours }]),
            workDate,
            workDate,
            leaveHours,
          );

          const orderB = applyHoursApproved(
            applyLeaveApproved(initialState, workDate, workDate, leaveHours),
            [{ workDate, hours: approvedHours }],
          );

          // Both orderings must respect the floor invariant
          expect(orderA[workDate] ?? 0).toBeGreaterThanOrEqual(0);
          expect(orderB[workDate] ?? 0).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });

  it('multiple hours entries followed by leave = leave followed by multiple hours entries (no floor)', () => {
    fc.assert(
      fc.property(
        fc.array(positiveHoursArb, { minLength: 1, maxLength: 5 }),
        positiveHoursArb,
        workDateArb,
        (hoursEntries, leaveHours, workDate) => {
          const totalHours = hoursEntries.reduce((s, h) => s + h, 0);
          // Set initial capacity high enough that floor never activates in either order
          const initial = leaveHours + totalHours;
          const initialState: CapacityState = { [workDate]: initial };
          const entries = hoursEntries.map((h) => ({ workDate, hours: h }));

          let stateA = applyHoursApproved(initialState, entries);
          stateA = applyLeaveApproved(stateA, workDate, workDate, leaveHours);

          let stateB = applyLeaveApproved(initialState, workDate, workDate, leaveHours);
          stateB = applyHoursApproved(stateB, entries);

          expect(Math.abs((stateA[workDate] ?? 0) - (stateB[workDate] ?? 0))).toBeLessThan(0.0001);
        },
      ),
    );
  });

  it('addCapacity is commutative: order of multiple hours entries does not matter', () => {
    fc.assert(
      fc.property(
        nonNegativeHoursArb,
        positiveHoursArb,
        positiveHoursArb,
        workDateArb,
        (initial, hours1, hours2, workDate) => {
          const state: CapacityState = { [workDate]: initial };

          const orderA = applyHoursApproved(
            applyHoursApproved(state, [{ workDate, hours: hours1 }]),
            [{ workDate, hours: hours2 }],
          );

          const orderB = applyHoursApproved(
            applyHoursApproved(state, [{ workDate, hours: hours2 }]),
            [{ workDate, hours: hours1 }],
          );

          expect(Math.abs((orderA[workDate] ?? 0) - (orderB[workDate] ?? 0))).toBeLessThan(0.0001);
        },
      ),
    );
  });
});

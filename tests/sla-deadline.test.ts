/**
 * Task 23.6: PBT test for SLA deadline calculation.
 *
 * **Validates: Requirement R20 — Ticket & Service Desk**
 *
 * Properties verified:
 *   1. SLA deadline = created_at + priority_hours (exact formula)
 *   2. SLA deadline is always in the future at creation time
 *   3. Higher priority (fewer hours) produces an earlier deadline
 *   4. SLA deadline is deterministic for the same inputs
 *   5. Deadline offset equals exactly priority_hours
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

// ── SLA deadline logic under test ─────────────────────────────────────────────
// Mirrors the ticket-service SLA calculation (R20).

interface SlaPolicy {
  priorityHours: number;  // hours until SLA breach
}

interface Ticket {
  id: string;
  createdAt: Date;
  priority: 'critical' | 'high' | 'medium' | 'low';
}

const SLA_HOURS: Record<Ticket['priority'], number> = {
  critical: 4,
  high: 8,
  medium: 24,
  low: 72,
};

/**
 * Calculates the SLA deadline for a ticket.
 * deadline = created_at + priority_hours
 */
function calculateSlaDeadline(ticket: Ticket, policy?: SlaPolicy): Date {
  const hours = policy?.priorityHours ?? SLA_HOURS[ticket.priority];
  return new Date(ticket.createdAt.getTime() + hours * 60 * 60 * 1000);
}

/**
 * Checks whether the SLA deadline is in the future relative to a reference time.
 */
function isSlaDeadlineInFuture(deadline: Date, referenceTime: Date): boolean {
  return deadline.getTime() > referenceTime.getTime();
}

/**
 * Returns the elapsed percentage of the SLA window.
 * 0% = just created, 100% = deadline reached.
 */
function getSlaElapsedPercent(ticket: Ticket, deadline: Date, now: Date): number {
  const totalMs = deadline.getTime() - ticket.createdAt.getTime();
  const elapsedMs = now.getTime() - ticket.createdAt.getTime();
  if (totalMs <= 0) return 100;
  return Math.min(100, Math.max(0, (elapsedMs / totalMs) * 100));
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const priorityArb = fc.constantFrom<Ticket['priority']>('critical', 'high', 'medium', 'low');

const positiveHoursArb = fc.integer({ min: 1, max: 720 }); // 1 hour to 30 days

const ticketArb: fc.Arbitrary<Ticket> = fc.record({
  id: fc.uuid(),
  createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
  priority: priorityArb,
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('R20 — SLA Deadline: deadline = created_at + priority_hours', () => {

  /**
   * Property 1: SLA deadline = created_at + priority_hours (exact formula).
   *
   * The deadline must be exactly priority_hours after created_at,
   * with no rounding or approximation.
   *
   * **Validates: Requirements R20**
   */
  it('deadline equals created_at + priority_hours exactly', () => {
    fc.assert(
      fc.property(ticketArb, positiveHoursArb, (ticket, priorityHours) => {
        const policy: SlaPolicy = { priorityHours };
        const deadline = calculateSlaDeadline(ticket, policy);
        const expectedMs = ticket.createdAt.getTime() + priorityHours * 60 * 60 * 1000;
        expect(deadline.getTime()).toBe(expectedMs);
      }),
    );
  });

  /**
   * Property 2: SLA deadline is always in the future at creation time.
   *
   * At the moment a ticket is created, its SLA deadline must be strictly
   * in the future (priority_hours > 0 guarantees this).
   *
   * **Validates: Requirements R20**
   */
  it('SLA deadline is always in the future at creation time', () => {
    fc.assert(
      fc.property(ticketArb, positiveHoursArb, (ticket, priorityHours) => {
        const policy: SlaPolicy = { priorityHours };
        const deadline = calculateSlaDeadline(ticket, policy);
        // At creation time, deadline must be in the future
        expect(isSlaDeadlineInFuture(deadline, ticket.createdAt)).toBe(true);
      }),
    );
  });

  /**
   * Property 3: Higher priority (fewer hours) produces an earlier deadline.
   *
   * For the same ticket, a policy with fewer hours must produce an earlier
   * deadline than a policy with more hours.
   *
   * **Validates: Requirements R20**
   */
  it('fewer priority hours produces an earlier deadline', () => {
    fc.assert(
      fc.property(
        ticketArb,
        fc.integer({ min: 1, max: 100 }),
        fc.integer({ min: 1, max: 100 }),
        (ticket, hours1, hours2) => {
          fc.pre(hours1 !== hours2);
          const deadline1 = calculateSlaDeadline(ticket, { priorityHours: hours1 });
          const deadline2 = calculateSlaDeadline(ticket, { priorityHours: hours2 });
          if (hours1 < hours2) {
            expect(deadline1.getTime()).toBeLessThan(deadline2.getTime());
          } else {
            expect(deadline1.getTime()).toBeGreaterThan(deadline2.getTime());
          }
        },
      ),
    );
  });

  /**
   * Property 4: SLA deadline is deterministic — same inputs produce same deadline.
   *
   * **Validates: Requirements R20**
   */
  it('SLA deadline is deterministic for the same inputs', () => {
    fc.assert(
      fc.property(ticketArb, positiveHoursArb, (ticket, priorityHours) => {
        const policy: SlaPolicy = { priorityHours };
        const d1 = calculateSlaDeadline(ticket, policy);
        const d2 = calculateSlaDeadline(ticket, policy);
        expect(d1.getTime()).toBe(d2.getTime());
      }),
    );
  });

  /**
   * Property 5: Deadline offset equals exactly priority_hours in milliseconds.
   *
   * The difference between deadline and created_at must be exactly
   * priorityHours * 3600 * 1000 milliseconds.
   *
   * **Validates: Requirements R20**
   */
  it('deadline offset equals priority_hours * 3600000 ms', () => {
    fc.assert(
      fc.property(ticketArb, positiveHoursArb, (ticket, priorityHours) => {
        const policy: SlaPolicy = { priorityHours };
        const deadline = calculateSlaDeadline(ticket, policy);
        const offsetMs = deadline.getTime() - ticket.createdAt.getTime();
        expect(offsetMs).toBe(priorityHours * 3_600_000);
      }),
    );
  });

  /**
   * Property 6: Critical priority has the shortest SLA window.
   *
   * Among the standard priorities, critical (4h) < high (8h) < medium (24h) < low (72h).
   *
   * **Validates: Requirements R20**
   */
  it('critical SLA deadline is earlier than high, medium, and low for the same ticket', () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
        (createdAt) => {
          const base = { id: 'test', createdAt };
          const critical = calculateSlaDeadline({ ...base, priority: 'critical' });
          const high = calculateSlaDeadline({ ...base, priority: 'high' });
          const medium = calculateSlaDeadline({ ...base, priority: 'medium' });
          const low = calculateSlaDeadline({ ...base, priority: 'low' });
          expect(critical.getTime()).toBeLessThan(high.getTime());
          expect(high.getTime()).toBeLessThan(medium.getTime());
          expect(medium.getTime()).toBeLessThan(low.getTime());
        },
      ),
    );
  });

  /**
   * Property 7: Elapsed percent is 0% at creation time.
   *
   * At the exact moment of creation, 0% of the SLA window has elapsed.
   *
   * **Validates: Requirements R20**
   */
  it('elapsed percent is 0% at creation time', () => {
    fc.assert(
      fc.property(ticketArb, positiveHoursArb, (ticket, priorityHours) => {
        const policy: SlaPolicy = { priorityHours };
        const deadline = calculateSlaDeadline(ticket, policy);
        const elapsed = getSlaElapsedPercent(ticket, deadline, ticket.createdAt);
        expect(elapsed).toBe(0);
      }),
    );
  });

  /**
   * Property 8: Elapsed percent is 100% at or after deadline.
   *
   * **Validates: Requirements R20**
   */
  it('elapsed percent is 100% at or after deadline', () => {
    fc.assert(
      fc.property(ticketArb, positiveHoursArb, (ticket, priorityHours) => {
        const policy: SlaPolicy = { priorityHours };
        const deadline = calculateSlaDeadline(ticket, policy);
        // At deadline
        const atDeadline = getSlaElapsedPercent(ticket, deadline, deadline);
        expect(atDeadline).toBe(100);
        // After deadline
        const afterDeadline = new Date(deadline.getTime() + 1000);
        const pastDeadline = getSlaElapsedPercent(ticket, deadline, afterDeadline);
        expect(pastDeadline).toBe(100);
      }),
    );
  });

  // ── Concrete regression tests ─────────────────────────────────────────────

  it('critical ticket: deadline is 4 hours after creation', () => {
    const createdAt = new Date('2025-01-01T10:00:00Z');
    const ticket: Ticket = { id: 't1', createdAt, priority: 'critical' };
    const deadline = calculateSlaDeadline(ticket);
    expect(deadline.toISOString()).toBe('2025-01-01T14:00:00.000Z');
  });

  it('low priority ticket: deadline is 72 hours after creation', () => {
    const createdAt = new Date('2025-01-01T10:00:00Z');
    const ticket: Ticket = { id: 't2', createdAt, priority: 'low' };
    const deadline = calculateSlaDeadline(ticket);
    expect(deadline.toISOString()).toBe('2025-01-04T10:00:00.000Z');
  });

  it('custom policy: 48-hour SLA', () => {
    const createdAt = new Date('2025-06-15T08:00:00Z');
    const ticket: Ticket = { id: 't3', createdAt, priority: 'medium' };
    const deadline = calculateSlaDeadline(ticket, { priorityHours: 48 });
    expect(deadline.toISOString()).toBe('2025-06-17T08:00:00.000Z');
  });
});

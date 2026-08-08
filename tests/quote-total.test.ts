/**
 * Task 23.7: PBT test for quote total calculation.
 *
 * **Validates: Requirement R29 — Presales & Quotation Completeness**
 *
 * Properties verified:
 *   1. Quote total = sum(line_totals) + tax - discount (exact formula)
 *   2. Quote total is always >= 0 (non-negative invariant)
 *   3. Adding a line item increases or maintains the total
 *   4. Discount cannot make total negative (clamped to 0)
 *   5. Tax is always non-negative
 *   6. Line total = unit_price * quantity
 *   7. Total is deterministic for the same inputs
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

// ── Quote total logic under test ──────────────────────────────────────────────
// Mirrors the quotation-service CPQ calculation (R29).

interface QuoteLine {
  id: string;
  description: string;
  unitPrice: number;
  quantity: number;
}

interface Quote {
  id: string;
  lines: QuoteLine[];
  taxRate: number;      // e.g. 0.20 for 20%
  discountAmount: number; // absolute discount in currency units
}

interface QuoteTotals {
  subtotal: number;       // sum of line totals
  taxAmount: number;      // subtotal * taxRate
  discountAmount: number; // clamped to [0, subtotal + taxAmount]
  total: number;          // subtotal + taxAmount - discountAmount, >= 0
  lineCount: number;
}

function calculateLineTotal(line: QuoteLine): number {
  return line.unitPrice * line.quantity;
}

function calculateQuoteTotals(quote: Quote): QuoteTotals {
  const subtotal = quote.lines.reduce((sum, line) => sum + calculateLineTotal(line), 0);
  const taxAmount = subtotal * quote.taxRate;
  const grossTotal = subtotal + taxAmount;
  // Clamp discount to prevent negative total
  const discountAmount = Math.min(quote.discountAmount, grossTotal);
  const total = Math.max(0, grossTotal - discountAmount);
  return {
    subtotal,
    taxAmount,
    discountAmount,
    total,
    lineCount: quote.lines.length,
  };
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const nonNegPriceArb = fc.float({ min: 0, max: 100_000, noNaN: true, noDefaultInfinity: true });
const positiveQtyArb = fc.integer({ min: 1, max: 1_000 });
const taxRateArb = fc.float({ min: 0, max: 0.5, noNaN: true, noDefaultInfinity: true }); // 0% to 50%
const discountArb = fc.float({ min: 0, max: 1_000_000, noNaN: true, noDefaultInfinity: true });

const quoteLineArb: fc.Arbitrary<QuoteLine> = fc.record({
  id: fc.uuid(),
  description: fc.string({ maxLength: 30 }),
  unitPrice: nonNegPriceArb,
  quantity: positiveQtyArb,
});

const quoteArb: fc.Arbitrary<Quote> = fc.record({
  id: fc.uuid(),
  lines: fc.array(quoteLineArb, { minLength: 0, maxLength: 10 }),
  taxRate: taxRateArb,
  discountAmount: discountArb,
});

const nonEmptyQuoteArb: fc.Arbitrary<Quote> = fc.record({
  id: fc.uuid(),
  lines: fc.array(quoteLineArb, { minLength: 1, maxLength: 10 }),
  taxRate: taxRateArb,
  discountAmount: discountArb,
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('R29 — Quote Total: sum(line_totals) + tax - discount, always >= 0', () => {

  /**
   * Property 1: Quote total is always >= 0.
   *
   * No matter how large the discount, the total must never go negative.
   * This is the primary invariant for the quotation module.
   *
   * **Validates: Requirements R29**
   */
  it('quote total is always >= 0 regardless of discount size', () => {
    fc.assert(
      fc.property(quoteArb, (quote) => {
        const totals = calculateQuoteTotals(quote);
        expect(totals.total).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  /**
   * Property 2: Total = subtotal + taxAmount - discountAmount (formula check).
   *
   * The total must equal the sum of line totals plus tax minus the
   * (clamped) discount amount.
   *
   * **Validates: Requirements R29**
   */
  it('total equals subtotal + taxAmount - discountAmount', () => {
    fc.assert(
      fc.property(quoteArb, (quote) => {
        const totals = calculateQuoteTotals(quote);
        const expected = totals.subtotal + totals.taxAmount - totals.discountAmount;
        expect(totals.total).toBeCloseTo(expected, 5);
      }),
    );
  });

  /**
   * Property 3: Subtotal equals sum of all line totals.
   *
   * **Validates: Requirements R29**
   */
  it('subtotal equals sum of all line totals', () => {
    fc.assert(
      fc.property(quoteArb, (quote) => {
        const totals = calculateQuoteTotals(quote);
        const expectedSubtotal = quote.lines.reduce(
          (sum, line) => sum + line.unitPrice * line.quantity,
          0,
        );
        expect(totals.subtotal).toBeCloseTo(expectedSubtotal, 5);
      }),
    );
  });

  /**
   * Property 4: Tax amount is always non-negative.
   *
   * Tax rate is non-negative and subtotal is non-negative, so tax must be >= 0.
   *
   * **Validates: Requirements R29**
   */
  it('tax amount is always non-negative', () => {
    fc.assert(
      fc.property(quoteArb, (quote) => {
        const totals = calculateQuoteTotals(quote);
        expect(totals.taxAmount).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  /**
   * Property 5: Line total = unit_price * quantity.
   *
   * Each line's contribution to the subtotal must equal unitPrice * quantity.
   *
   * **Validates: Requirements R29**
   */
  it('line total equals unit_price * quantity', () => {
    fc.assert(
      fc.property(quoteLineArb, (line) => {
        const lineTotal = calculateLineTotal(line);
        expect(lineTotal).toBeCloseTo(line.unitPrice * line.quantity, 5);
      }),
    );
  });

  /**
   * Property 6: Adding a line item with positive price increases subtotal.
   *
   * **Validates: Requirements R29**
   */
  it('adding a line item with positive price increases or maintains subtotal', () => {
    fc.assert(
      fc.property(
        quoteArb,
        fc.record({
          id: fc.uuid(),
          description: fc.string({ maxLength: 20 }),
          unitPrice: fc.float({ min: Math.fround(0.01), max: 10_000, noNaN: true, noDefaultInfinity: true }),
          quantity: positiveQtyArb,
        }),
        (quote, newLine) => {
          const before = calculateQuoteTotals(quote);
          const quoteWithLine: Quote = { ...quote, lines: [...quote.lines, newLine] };
          const after = calculateQuoteTotals(quoteWithLine);
          expect(after.subtotal).toBeGreaterThan(before.subtotal);
        },
      ),
    );
  });

  /**
   * Property 7: Empty quote has zero subtotal and zero total.
   *
   * A quote with no line items must have subtotal = 0 and total = 0.
   *
   * **Validates: Requirements R29**
   */
  it('empty quote has zero subtotal and zero total', () => {
    fc.assert(
      fc.property(taxRateArb, discountArb, (taxRate, discountAmount) => {
        const quote: Quote = { id: 'q1', lines: [], taxRate, discountAmount };
        const totals = calculateQuoteTotals(quote);
        expect(totals.subtotal).toBe(0);
        expect(totals.taxAmount).toBe(0);
        expect(totals.total).toBe(0);
      }),
    );
  });

  /**
   * Property 8: Discount is clamped — never exceeds gross total.
   *
   * The applied discount amount must never exceed subtotal + taxAmount.
   *
   * **Validates: Requirements R29**
   */
  it('applied discount never exceeds gross total (subtotal + tax)', () => {
    fc.assert(
      fc.property(quoteArb, (quote) => {
        const totals = calculateQuoteTotals(quote);
        const grossTotal = totals.subtotal + totals.taxAmount;
        expect(totals.discountAmount).toBeLessThanOrEqual(grossTotal + 1e-9);
      }),
    );
  });

  /**
   * Property 9: Total is deterministic — same inputs produce same output.
   *
   * **Validates: Requirements R29**
   */
  it('total calculation is deterministic', () => {
    fc.assert(
      fc.property(quoteArb, (quote) => {
        const t1 = calculateQuoteTotals(quote);
        const t2 = calculateQuoteTotals(quote);
        expect(t1.total).toBe(t2.total);
        expect(t1.subtotal).toBe(t2.subtotal);
        expect(t1.taxAmount).toBe(t2.taxAmount);
      }),
    );
  });

  /**
   * Property 10: Zero tax rate means taxAmount = 0.
   *
   * **Validates: Requirements R29**
   */
  it('zero tax rate produces zero tax amount', () => {
    fc.assert(
      fc.property(nonEmptyQuoteArb, (quote) => {
        const zeroTaxQuote: Quote = { ...quote, taxRate: 0 };
        const totals = calculateQuoteTotals(zeroTaxQuote);
        expect(totals.taxAmount).toBe(0);
        expect(totals.total).toBeCloseTo(totals.subtotal - totals.discountAmount, 5);
      }),
    );
  });

  // ── Concrete regression tests ─────────────────────────────────────────────

  it('simple quote: 2 lines, 20% tax, no discount', () => {
    const quote: Quote = {
      id: 'q1',
      lines: [
        { id: 'l1', description: 'Widget', unitPrice: 100, quantity: 2 },
        { id: 'l2', description: 'Gadget', unitPrice: 50, quantity: 1 },
      ],
      taxRate: 0.20,
      discountAmount: 0,
    };
    const totals = calculateQuoteTotals(quote);
    expect(totals.subtotal).toBeCloseTo(250, 5);
    expect(totals.taxAmount).toBeCloseTo(50, 5);
    expect(totals.total).toBeCloseTo(300, 5);
  });

  it('discount larger than total is clamped — total stays at 0', () => {
    const quote: Quote = {
      id: 'q2',
      lines: [{ id: 'l1', description: 'Item', unitPrice: 100, quantity: 1 }],
      taxRate: 0,
      discountAmount: 999_999,
    };
    const totals = calculateQuoteTotals(quote);
    expect(totals.total).toBe(0);
  });

  it('single line: total = price * qty * (1 + taxRate)', () => {
    const quote: Quote = {
      id: 'q3',
      lines: [{ id: 'l1', description: 'Service', unitPrice: 200, quantity: 3 }],
      taxRate: 0.10,
      discountAmount: 0,
    };
    const totals = calculateQuoteTotals(quote);
    expect(totals.subtotal).toBeCloseTo(600, 5);
    expect(totals.taxAmount).toBeCloseTo(60, 5);
    expect(totals.total).toBeCloseTo(660, 5);
  });
});

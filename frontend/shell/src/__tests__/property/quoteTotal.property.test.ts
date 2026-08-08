// Feature: sales-marketing-enhancement, Property P3: Quote Total Accuracy
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";

/**
 * P3 — Quote Total Accuracy
 * For any quotation, `total = subtotal − discount_amount + tax_amount`.
 * Line item totals MUST equal `quantity × unit_price − line_discount`.
 * Rounding MUST be consistent (2 decimal places).
 *
 * Validates: Requirements P3
 */

// ── Types ─────────────────────────────────────────────────────────────────────

type LineItem = {
  id: string;
  description: string;
  quantity: number;       // positive integer
  unitPrice: number;      // >= 0, 2 dp
  lineDiscount: number;   // absolute monetary discount >= 0
};

type Quotation = {
  id: string;
  lineItems: LineItem[];
  discountAmount: number; // quote-level discount >= 0
  taxAmount: number;      // >= 0
};

// ── Pure functions (mirror the requirements formula) ──────────────────────────

/**
 * Round to 2 decimal places (consistent monetary rounding).
 */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Line item total: quantity × unit_price − line_discount
 * Clamped to 0 so a line discount cannot make a line negative.
 */
function computeLineTotal(item: LineItem): number {
  return round2(Math.max(0, item.quantity * item.unitPrice - item.lineDiscount));
}

/**
 * Subtotal: sum of all line item totals.
 */
function computeSubtotal(lineItems: LineItem[]): number {
  return round2(lineItems.reduce((sum, item) => sum + computeLineTotal(item), 0));
}

/**
 * Quote total: subtotal − discount_amount + tax_amount
 * Clamped to 0 so the total is never negative.
 */
function computeTotal(quotation: Quotation): number {
  const subtotal = computeSubtotal(quotation.lineItems);
  return round2(Math.max(0, subtotal - quotation.discountAmount + quotation.taxAmount));
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

/** Monetary value: 0.00 to 99_999.99 */
const monetaryArb = fc
  .integer({ min: 0, max: 9_999_999 })
  .map(n => round2(n / 100));

/** Quantity: 1 to 1000 */
const quantityArb = fc.integer({ min: 1, max: 1000 });

const lineItemArb = fc.record<LineItem>({
  id: fc.uuid(),
  description: fc.string({ minLength: 1, maxLength: 50 }),
  quantity: quantityArb,
  unitPrice: monetaryArb,
  lineDiscount: monetaryArb,
});

const lineItemsArb = fc.array(lineItemArb, { minLength: 1, maxLength: 20 });

const quotationArb = fc.record<Quotation>({
  id: fc.uuid(),
  lineItems: lineItemsArb,
  discountAmount: monetaryArb,
  taxAmount: monetaryArb,
});

// ── Property tests ────────────────────────────────────────────────────────────

describe("Quote Total Accuracy (P3)", () => {

  /**
   * Property 1 — Line item total accuracy
   * lineTotal = quantity × unit_price − line_discount (clamped to 0)
   *
   * Validates: Requirements P3
   */
  it("P3-prop1: line item total equals quantity × unit_price − line_discount", () => {
    fc.assert(
      fc.property(lineItemArb, (item) => {
        const expected = round2(Math.max(0, item.quantity * item.unitPrice - item.lineDiscount));
        expect(computeLineTotal(item)).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 2 — Subtotal accuracy
   * subtotal = sum of all line item totals
   *
   * Validates: Requirements P3
   */
  it("P3-prop2: subtotal equals the sum of all line item totals", () => {
    fc.assert(
      fc.property(lineItemsArb, (items) => {
        const expected = round2(items.reduce((sum, item) => sum + computeLineTotal(item), 0));
        expect(computeSubtotal(items)).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 3 — Quote total formula
   * total = subtotal − discount_amount + tax_amount
   *
   * Validates: Requirements P3
   */
  it("P3-prop3: total equals subtotal − discount_amount + tax_amount", () => {
    fc.assert(
      fc.property(quotationArb, (quote) => {
        const subtotal = computeSubtotal(quote.lineItems);
        const expected = round2(Math.max(0, subtotal - quote.discountAmount + quote.taxAmount));
        expect(computeTotal(quote)).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 4 — Rounding consistency
   * All monetary values (line totals, subtotal, total) are rounded to exactly 2 decimal places.
   *
   * Validates: Requirements P3
   */
  it("P3-prop4: all monetary values are rounded to 2 decimal places", () => {
    fc.assert(
      fc.property(quotationArb, (quote) => {
        // Line totals
        for (const item of quote.lineItems) {
          const lt = computeLineTotal(item);
          expect(lt).toBe(round2(lt));
          // Verify at most 2 decimal places
          expect(Number.isFinite(lt)).toBe(true);
          expect(Math.round(lt * 100) % 1).toBe(0);
        }
        // Subtotal
        const subtotal = computeSubtotal(quote.lineItems);
        expect(subtotal).toBe(round2(subtotal));
        // Total
        const total = computeTotal(quote);
        expect(total).toBe(round2(total));
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 5 — Non-negativity
   * Line totals, subtotal, and total are always >= 0.
   *
   * Validates: Requirements P3
   */
  it("P3-prop5: line totals, subtotal, and total are always non-negative", () => {
    fc.assert(
      fc.property(quotationArb, (quote) => {
        for (const item of quote.lineItems) {
          expect(computeLineTotal(item)).toBeGreaterThanOrEqual(0);
        }
        expect(computeSubtotal(quote.lineItems)).toBeGreaterThanOrEqual(0);
        expect(computeTotal(quote)).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 6 — Adding a line item increases subtotal by exactly its line total
   * Appending a new line item increases the subtotal by exactly computeLineTotal(newItem).
   *
   * Validates: Requirements P3
   */
  it("P3-prop6: adding a line item increases subtotal by exactly its line total", () => {
    fc.assert(
      fc.property(lineItemsArb, lineItemArb, (items, newItem) => {
        const before = computeSubtotal(items);
        const after = computeSubtotal([...items, newItem]);
        const delta = round2(after - before);
        expect(delta).toBe(computeLineTotal(newItem));
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 7 — Tax increases total by exactly tax_amount (when discount is 0)
   * With no quote-level discount, total = subtotal + tax_amount.
   *
   * Validates: Requirements P3
   */
  it("P3-prop7: with zero discount, total equals subtotal + tax_amount", () => {
    fc.assert(
      fc.property(lineItemsArb, monetaryArb, (items, taxAmount) => {
        const quote: Quotation = { id: "q1", lineItems: items, discountAmount: 0, taxAmount };
        const subtotal = computeSubtotal(items);
        const expected = round2(subtotal + taxAmount);
        expect(computeTotal(quote)).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 8 — Discount reduces total (when discount ≤ subtotal + tax)
   * Increasing the quote-level discount never increases the total.
   *
   * Validates: Requirements P3
   */
  it("P3-prop8: increasing quote-level discount never increases the total", () => {
    fc.assert(
      fc.property(
        quotationArb,
        fc.integer({ min: 1, max: 10000 }).map(n => round2(n / 100)),
        (quote, extraDiscount) => {
          const totalBefore = computeTotal(quote);
          const quoteWithMoreDiscount: Quotation = {
            ...quote,
            discountAmount: round2(quote.discountAmount + extraDiscount),
          };
          const totalAfter = computeTotal(quoteWithMoreDiscount);
          expect(totalAfter).toBeLessThanOrEqual(totalBefore);
        },
      ),
      { numRuns: 200 },
    );
  });

  // ── Deterministic unit tests ──────────────────────────────────────────────

  it("empty line items → subtotal is 0", () => {
    expect(computeSubtotal([])).toBe(0);
  });

  it("single line item: 2 × $50.00 − $0 discount → line total $100.00", () => {
    const item: LineItem = { id: "i1", description: "Widget", quantity: 2, unitPrice: 50, lineDiscount: 0 };
    expect(computeLineTotal(item)).toBe(100);
  });

  it("line discount reduces line total correctly", () => {
    const item: LineItem = { id: "i1", description: "Widget", quantity: 3, unitPrice: 100, lineDiscount: 50 };
    // 3 × 100 − 50 = 250
    expect(computeLineTotal(item)).toBe(250);
  });

  it("line discount exceeding gross → line total clamped to 0", () => {
    const item: LineItem = { id: "i1", description: "Widget", quantity: 1, unitPrice: 10, lineDiscount: 999 };
    expect(computeLineTotal(item)).toBe(0);
  });

  it("quote total formula: subtotal=500, discount=50, tax=40 → total=490", () => {
    const items: LineItem[] = [
      { id: "i1", description: "A", quantity: 5, unitPrice: 100, lineDiscount: 0 },
    ];
    const quote: Quotation = { id: "q1", lineItems: items, discountAmount: 50, taxAmount: 40 };
    // subtotal=500, total=500−50+40=490
    expect(computeSubtotal(items)).toBe(500);
    expect(computeTotal(quote)).toBe(490);
  });

  it("quote total clamped to 0 when discount exceeds subtotal+tax", () => {
    const items: LineItem[] = [
      { id: "i1", description: "A", quantity: 1, unitPrice: 10, lineDiscount: 0 },
    ];
    const quote: Quotation = { id: "q1", lineItems: items, discountAmount: 1000, taxAmount: 0 };
    expect(computeTotal(quote)).toBe(0);
  });

  it("rounding: 1/3 unit price × 3 qty rounds correctly", () => {
    // 3 × 0.33 = 0.99 (not 1.00 due to rounding of 1/3)
    const item: LineItem = { id: "i1", description: "A", quantity: 3, unitPrice: 0.33, lineDiscount: 0 };
    expect(computeLineTotal(item)).toBe(round2(3 * 0.33));
  });

  it("multiple line items: subtotal is sum of individual line totals", () => {
    const items: LineItem[] = [
      { id: "i1", description: "A", quantity: 2, unitPrice: 100, lineDiscount: 10 },  // 190
      { id: "i2", description: "B", quantity: 1, unitPrice: 250, lineDiscount: 0 },   // 250
      { id: "i3", description: "C", quantity: 4, unitPrice: 25,  lineDiscount: 5 },   // 95
    ];
    // 190 + 250 + 95 = 535
    expect(computeSubtotal(items)).toBe(535);
  });

  it("zero tax and zero discount: total equals subtotal", () => {
    const items: LineItem[] = [
      { id: "i1", description: "A", quantity: 1, unitPrice: 200, lineDiscount: 0 },
    ];
    const quote: Quotation = { id: "q1", lineItems: items, discountAmount: 0, taxAmount: 0 };
    expect(computeTotal(quote)).toBe(200);
  });
});

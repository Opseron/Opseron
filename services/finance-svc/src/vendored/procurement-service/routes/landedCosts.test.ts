import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. The pure
// allocateLandedCost function never touches the DB, so a placeholder URL is
// sufficient to allow the module graph to load.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { allocateLandedCost } = await import("./landedCosts.js");

interface Line {
  id: string;
  skuId: string;
  quantity: number;
  unitCost: number;
  weight?: number;
}

function line(id: string, quantity: number, unitCost: number, weight?: number): Line {
  return { id, skuId: `sku-${id}`, quantity, unitCost, weight };
}

const totalAllocated = (results: { allocatedAmount: number }[]): number =>
  results.reduce((sum, r) => sum + r.allocatedAmount, 0);

describe("allocateLandedCost", () => {
  it("returns [] for no receipt lines", () => {
    expect(allocateLandedCost(100, [], "quantity")).toEqual([]);
  });

  it("quantity method allocates proportionally to quantity", () => {
    const result = allocateLandedCost(100, [line("a", 1, 10), line("b", 3, 10)], "quantity");
    expect(result[0]!.allocatedAmount).toBeCloseTo(25, 6);
    expect(result[1]!.allocatedAmount).toBeCloseTo(75, 6);
    expect(result[0]!.basis).toBeCloseTo(1, 6);
    expect(result[1]!.basis).toBeCloseTo(3, 6);
    expect(totalAllocated(result)).toBeCloseTo(100, 6);
  });

  it("value method allocates by quantity * unitCost", () => {
    const result = allocateLandedCost(
      300,
      [line("a", 2, 10), line("b", 1, 40)],
      "value"
    );
    expect(result[0]!.allocatedAmount).toBeCloseTo(100, 6);
    expect(result[1]!.allocatedAmount).toBeCloseTo(200, 6);
    expect(result[0]!.basis).toBeCloseTo(20, 6);
    expect(result[1]!.basis).toBeCloseTo(40, 6);
    expect(totalAllocated(result)).toBeCloseTo(300, 6);
  });

  it("weight method allocates by quantity * weight, defaulting weight to 1", () => {
    const result = allocateLandedCost(
      150,
      [line("a", 1, 10, 5), line("b", 2, 10)],
      "weight"
    );
    expect(result[0]!.allocatedAmount).toBeCloseTo(107.142857, 6);
    expect(result[1]!.allocatedAmount).toBeCloseTo(42.857143, 6);
    expect(result[0]!.basis).toBeCloseTo(5, 6);
    expect(result[1]!.basis).toBeCloseTo(2, 6);
    expect(totalAllocated(result)).toBeCloseTo(150, 6);
  });

  it("splits evenly with zero basis so the total is preserved", () => {
    const result = allocateLandedCost(100, [line("a", 0, 10), line("b", 0, 10)], "quantity");
    expect(result[0]!.allocatedAmount).toBeCloseTo(50, 6);
    expect(result[1]!.allocatedAmount).toBeCloseTo(50, 6);
    expect(result[0]!.basis).toBe(0);
    expect(result[1]!.basis).toBe(0);
  });

  it("rounds via a remainder adjustment so the sum equals the total exactly", () => {
    const result = allocateLandedCost(
      1e12,
      [line("a", 3, 1), line("b", 7, 1), line("c", 11, 1), line("d", 13, 1)],
      "quantity"
    );
    expect(totalAllocated(result)).toBeCloseTo(1e12, 0);
    expect(result[3]!.allocatedAmount).toBeGreaterThan(result[2]!.allocatedAmount);
  });
});

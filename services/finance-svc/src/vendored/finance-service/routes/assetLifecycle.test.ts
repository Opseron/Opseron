import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. The pure
// computeDepreciation function never touches the DB, so a placeholder URL is
// sufficient to allow the module graph to load.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { computeDepreciation } = await import("./assetLifecycle.js");

function elapsedMonths(purchaseDate: Date, asOfDate: Date): number {
  return (
    (asOfDate.getFullYear() - purchaseDate.getFullYear()) * 12 +
    (asOfDate.getMonth() - purchaseDate.getMonth())
  );
}

describe("computeDepreciation", () => {
  it("straight_line accrues monthly * elapsed months from purchase", () => {
    const purchaseDate = new Date(2024, 0, 1);
    const asOfDate = new Date(2024, 5, 1);
    const result = computeDepreciation({
      purchaseCost: 12000,
      salvageValue: 2000,
      usefulLifeMonths: 12,
      depreciationMethod: "straight_line",
      purchaseDate,
      asOfDate,
    });
    const monthly = (12000 - 2000) / 12;
    const elapsed = elapsedMonths(purchaseDate, asOfDate);
    expect(result.monthlyAmount).toBeCloseTo(monthly, 2);
    expect(result.accumulatedDepreciation).toBeCloseTo(monthly * elapsed, 2);
    expect(result.netBookValue).toBeCloseTo(12000 - monthly * elapsed, 2);
  });

  it("straight_line clamps accumulated depreciation to cost - salvage beyond useful life", () => {
    const result = computeDepreciation({
      purchaseCost: 12000,
      salvageValue: 2000,
      usefulLifeMonths: 12,
      depreciationMethod: "straight_line",
      purchaseDate: new Date(2024, 0, 1),
      asOfDate: new Date(2025, 5, 1),
    });
    expect(result.accumulatedDepreciation).toBeCloseTo(10000, 2);
    expect(result.netBookValue).toBeCloseTo(2000, 2);
    expect(result.monthlyAmount).toBeCloseTo((12000 - 2000) / 12, 2);
  });

  it("declining_balance never exceeds cost - salvage", () => {
    const result = computeDepreciation({
      purchaseCost: 10000,
      salvageValue: 0,
      usefulLifeMonths: 24,
      depreciationMethod: "declining_balance",
      purchaseDate: new Date(2024, 0, 1),
      asOfDate: new Date(2030, 0, 1),
    });
    expect(result.accumulatedDepreciation).toBeLessThanOrEqual(10000);
    expect(result.netBookValue).toBeGreaterThanOrEqual(0);
  });

  it("asOfDate before purchase produces zero accumulated depreciation", () => {
    const result = computeDepreciation({
      purchaseCost: 12000,
      salvageValue: 2000,
      usefulLifeMonths: 12,
      depreciationMethod: "straight_line",
      purchaseDate: new Date(2024, 0, 1),
      asOfDate: new Date(2023, 6, 1),
    });
    expect(result.accumulatedDepreciation).toBe(0);
    expect(result.netBookValue).toBe(12000);
  });

  it("straight_line with zero salvage at exact useful life is fully depreciated", () => {
    const result = computeDepreciation({
      purchaseCost: 6000,
      salvageValue: 0,
      usefulLifeMonths: 12,
      depreciationMethod: "straight_line",
      purchaseDate: new Date(2024, 0, 1),
      asOfDate: new Date(2025, 0, 1),
    });
    expect(result.monthlyAmount).toBeCloseTo(500, 2);
    expect(result.accumulatedDepreciation).toBeCloseTo(6000, 2);
    expect(result.netBookValue).toBeCloseTo(0, 2);
  });
});

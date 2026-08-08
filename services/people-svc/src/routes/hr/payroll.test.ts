import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. The helpers
// under test are pure and never touch the DB, so a placeholder is sufficient.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { periodFactor, computeDeduction } = await import("./payroll.js");

type DeductionRule = Parameters<typeof computeDeduction>[0];

describe("periodFactor", () => {
  it("returns 4 for weekly pay frequency", () => {
    expect(periodFactor("weekly", 0)).toBe(4);
  });

  it("returns 2 for biweekly pay frequency", () => {
    expect(periodFactor("biweekly", 0)).toBe(2);
  });

  it("returns the total hours worked for hourly pay frequency", () => {
    expect(periodFactor("hourly", 160)).toBe(160);
    expect(periodFactor("hourly", 0)).toBe(0);
  });

  it("returns 1 for monthly and any other cadence", () => {
    expect(periodFactor("monthly", 0)).toBe(1);
    expect(periodFactor("semimonthly", 0)).toBe(1);
    expect(periodFactor("bogus", 0)).toBe(1);
  });
});

describe("computeDeduction", () => {
  const rule = (overrides: Partial<DeductionRule>): DeductionRule => overrides as unknown as DeductionRule;

  it("computes a percentage-of-gross deduction", () => {
    expect(computeDeduction(rule({ calculationMethod: "percentage", value: "10" }), 2000)).toBe(200);
    expect(computeDeduction(rule({ calculationMethod: "percentage", value: "2.5" }), 2000)).toBe(50);
  });

  it("returns the fixed amount for a fixed_amount deduction", () => {
    expect(computeDeduction(rule({ calculationMethod: "fixed_amount", value: "50" }), 2000)).toBe(50);
  });

  it("computes a tiered_bracket deduction progressively", () => {
    const brackets = [
      { upTo: 1000, rate: 10 },
      { upTo: 2000, rate: 20 },
    ];
    // 1000 @ 10% + 1000 @ 20% = 300 (income above 2000 is untaxed by these brackets)
    expect(computeDeduction(rule({ calculationMethod: "tiered_bracket", value: "0", bracketDefinition: brackets }), 2500)).toBe(300);
    // Fully inside the first bracket: 500 @ 10% = 50
    expect(computeDeduction(rule({ calculationMethod: "tiered_bracket", value: "0", bracketDefinition: brackets }), 500)).toBe(50);
  });

  it("returns 0 for a tiered_bracket rule with no brackets", () => {
    expect(computeDeduction(rule({ calculationMethod: "tiered_bracket", value: "0", bracketDefinition: null }), 2000)).toBe(0);
  });

  it("returns 0 for an unknown calculation method", () => {
    expect(computeDeduction(rule({ calculationMethod: "unknown_method" as never, value: "10" }), 2000)).toBe(0);
  });
});

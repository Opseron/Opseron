// Feature: sales-marketing-enhancement, Property P1: Lead Score Consistency
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";

/**
 * P1 — Lead Score Consistency
 * For any lead, the displayed score MUST equal the sum of all active scoring
 * rule contributions minus any decay applied. Score MUST be >= 0 at all times.
 *
 * Validates: Requirements P1
 */

// ── Types ─────────────────────────────────────────────────────────────────────

type ScoringOperator = "eq" | "neq" | "gt" | "lt" | "contains" | "in";

type ScoringRule = {
  id: string;
  name: string;
  field: string;
  operator: ScoringOperator;
  value: unknown;
  points: number;
  isActive: boolean;
};

// ── Pure functions (mirror backend evaluateCondition + simulate logic) ────────

function evaluateRule(rule: ScoringRule, leadAttributes: Record<string, unknown>): boolean {
  const value = leadAttributes[rule.field];
  switch (rule.operator) {
    case "eq":       return value === rule.value;
    case "neq":      return value !== rule.value;
    case "gt":       return Number(value) > Number(rule.value);
    case "lt":       return Number(value) < Number(rule.value);
    case "contains": return String(value).toLowerCase().includes(String(rule.value).toLowerCase());
    case "in":       return Array.isArray(rule.value) && rule.value.includes(value);
    default:         return false;
  }
}

function computeScore(rules: ScoringRule[], leadAttributes: Record<string, unknown>): number {
  let sum = 0;
  for (const rule of rules) {
    if (rule.isActive && evaluateRule(rule, leadAttributes)) {
      sum += rule.points;
    }
  }
  return Math.max(0, sum);
}

/** Raw sum without the non-negativity clamp — used in decomposition property */
function rawScore(rules: ScoringRule[], leadAttributes: Record<string, unknown>): number {
  let sum = 0;
  for (const rule of rules) {
    if (rule.isActive && evaluateRule(rule, leadAttributes)) {
      sum += rule.points;
    }
  }
  return sum;
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const fieldArb = fc.constantFrom("industry", "companySize", "jobTitle", "country", "score", "source");

const operatorArb = fc.constantFrom<ScoringOperator>("eq", "neq", "gt", "lt", "contains", "in");

// Points: integers from -50 to +50, non-zero
const pointsArb = fc.integer({ min: -50, max: 50 }).filter(n => n !== 0);

const ruleArb = fc.record<ScoringRule>({
  id: fc.uuid(),
  name: fc.string({ minLength: 1 }),
  field: fieldArb,
  operator: operatorArb,
  value: fc.oneof(
    fc.string(),
    fc.integer({ min: 0, max: 1000 }),
    fc.constantFrom("tech", "finance", "healthcare"),
  ),
  points: pointsArb,
  isActive: fc.boolean(),
});

const leadAttributesArb = fc.record({
  industry:    fc.constantFrom("tech", "finance", "healthcare", "retail", "other"),
  companySize: fc.integer({ min: 1, max: 10000 }),
  jobTitle:    fc.constantFrom("CEO", "CTO", "VP Sales", "Manager", "Developer"),
  country:     fc.constantFrom("US", "UK", "DE", "FR", "CA"),
  score:       fc.integer({ min: 0, max: 100 }),
  source:      fc.constantFrom("web", "referral", "event", "cold"),
});

// ── Property tests ────────────────────────────────────────────────────────────

describe("Lead Score Consistency (P1)", () => {

  /**
   * Property 1 — Core consistency
   * computeScore(R, A) === clamp(sum of points for active matching rules)
   *
   * Validates: Requirements P1
   */
  it("P1-prop1: score equals clamped sum of active matching rule points", () => {
    fc.assert(
      fc.property(fc.array(ruleArb, { maxLength: 20 }), leadAttributesArb, (rules, attrs) => {
        const expected = Math.max(
          0,
          rules
            .filter(r => r.isActive && evaluateRule(r, attrs))
            .reduce((sum, r) => sum + r.points, 0),
        );
        expect(computeScore(rules, attrs)).toBe(expected);
      }),
      { numRuns: 100 },
    );
  });

  /**
   * Property 2 — Non-negativity
   * computeScore is always >= 0, even when all rules have negative points.
   *
   * Validates: Requirements P1
   */
  it("P1-prop2: score is never negative", () => {
    fc.assert(
      fc.property(fc.array(ruleArb, { maxLength: 20 }), leadAttributesArb, (rules, attrs) => {
        expect(computeScore(rules, attrs)).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 100 },
    );
  });

  /**
   * Property 3 — Inactive rules excluded
   * Setting all rules to isActive=false always yields score 0.
   *
   * Validates: Requirements P1
   */
  it("P1-prop3: all inactive rules yield score 0", () => {
    fc.assert(
      fc.property(fc.array(ruleArb, { maxLength: 20 }), leadAttributesArb, (rules, attrs) => {
        const inactiveRules = rules.map(r => ({ ...r, isActive: false }));
        expect(computeScore(inactiveRules, attrs)).toBe(0);
      }),
      { numRuns: 100 },
    );
  });

  /**
   * Property 4 — Additive decomposition
   * Splitting rules into two disjoint sets R1 and R2:
   * computeScore(R1∪R2, A) === Math.max(0, rawScore(R1,A) + rawScore(R2,A))
   *
   * Validates: Requirements P1
   */
  it("P1-prop4: score is additively decomposable across disjoint rule sets", () => {
    fc.assert(
      fc.property(
        fc.array(ruleArb, { minLength: 2, maxLength: 20 }),
        fc.integer({ min: 1 }),
        leadAttributesArb,
        (rules, splitSeed, attrs) => {
          const splitAt = (Math.abs(splitSeed) % (rules.length - 1)) + 1;
          const r1 = rules.slice(0, splitAt);
          const r2 = rules.slice(splitAt);
          const combined = computeScore(rules, attrs);
          const decomposed = Math.max(0, rawScore(r1, attrs) + rawScore(r2, attrs));
          expect(combined).toBe(decomposed);
        },
      ),
      { numRuns: 100 },
    );
  });

  /**
   * Property 5 — Decay rules reduce score
   * Adding a decay rule (negative points) that matches can only decrease or
   * maintain the score, never increase it.
   *
   * Validates: Requirements P1
   */
  it("P1-prop5: adding a matching decay rule never increases the score", () => {
    fc.assert(
      fc.property(
        fc.array(ruleArb, { maxLength: 20 }),
        leadAttributesArb,
        fc.integer({ min: -50, max: -1 }),
        (rules, attrs, decayPoints) => {
          // Build a decay rule that always matches (eq on a known field/value)
          const decayRule: ScoringRule = {
            id: "decay-rule",
            name: "decay",
            field: "source",
            operator: "eq",
            value: attrs.source, // guaranteed to match
            points: decayPoints,
            isActive: true,
          };
          const scoreBefore = computeScore(rules, attrs);
          const scoreAfter  = computeScore([...rules, decayRule], attrs);
          expect(scoreAfter).toBeLessThanOrEqual(scoreBefore);
        },
      ),
      { numRuns: 100 },
    );
  });

  // ── Deterministic unit tests ────────────────────────────────────────────────

  it("empty rules → score 0", () => {
    expect(computeScore([], { industry: "tech" })).toBe(0);
  });

  it("single matching active rule with points=50 → score 50", () => {
    const rule: ScoringRule = {
      id: "r1", name: "tech", field: "industry", operator: "eq",
      value: "tech", points: 50, isActive: true,
    };
    expect(computeScore([rule], { industry: "tech" })).toBe(50);
  });

  it("single non-matching active rule → score 0", () => {
    const rule: ScoringRule = {
      id: "r1", name: "tech", field: "industry", operator: "eq",
      value: "tech", points: 50, isActive: true,
    };
    expect(computeScore([rule], { industry: "finance" })).toBe(0);
  });

  it("negative-only matching rules → score 0 (clamped)", () => {
    const rules: ScoringRule[] = [
      { id: "r1", name: "neg1", field: "industry", operator: "eq", value: "tech", points: -30, isActive: true },
      { id: "r2", name: "neg2", field: "industry", operator: "eq", value: "tech", points: -20, isActive: true },
    ];
    expect(computeScore(rules, { industry: "tech" })).toBe(0);
  });

  it("mixed positive and negative rules where sum is negative → score 0", () => {
    const rules: ScoringRule[] = [
      { id: "r1", name: "pos", field: "industry", operator: "eq", value: "tech", points: 10, isActive: true },
      { id: "r2", name: "neg", field: "industry", operator: "eq", value: "tech", points: -40, isActive: true },
    ];
    expect(computeScore(rules, { industry: "tech" })).toBe(0);
  });

  it("eq operator: exact match", () => {
    const rule: ScoringRule = {
      id: "r1", name: "eq-test", field: "country", operator: "eq",
      value: "US", points: 20, isActive: true,
    };
    expect(computeScore([rule], { country: "US" })).toBe(20);
    expect(computeScore([rule], { country: "UK" })).toBe(0);
  });

  it("gt operator: numeric comparison", () => {
    const rule: ScoringRule = {
      id: "r1", name: "gt-test", field: "companySize", operator: "gt",
      value: 100, points: 15, isActive: true,
    };
    expect(computeScore([rule], { companySize: 200 })).toBe(15);
    expect(computeScore([rule], { companySize: 50 })).toBe(0);
  });

  it("contains operator: case-insensitive string match", () => {
    const rule: ScoringRule = {
      id: "r1", name: "contains-test", field: "jobTitle", operator: "contains",
      value: "vp", points: 25, isActive: true,
    };
    expect(computeScore([rule], { jobTitle: "VP Sales" })).toBe(25);
    expect(computeScore([rule], { jobTitle: "Manager" })).toBe(0);
  });

  it("in operator: array membership", () => {
    const rule: ScoringRule = {
      id: "r1", name: "in-test", field: "source", operator: "in",
      value: ["referral", "event"], points: 30, isActive: true,
    };
    expect(computeScore([rule], { source: "referral" })).toBe(30);
    expect(computeScore([rule], { source: "cold" })).toBe(0);
  });
});

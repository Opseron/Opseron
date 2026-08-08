// Feature: sales-marketing-enhancement, Property P4: Forecast Category Mapping
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";

/**
 * P4 — Forecast Category Mapping
 * Every opportunity stage MUST map to exactly one forecast category.
 * The forecast totals MUST equal the sum of opportunity amounts in each category.
 * Manager overrides MUST correctly override the category for an opportunity.
 *
 * Validates: Requirements P4
 */

// ── Types ─────────────────────────────────────────────────────────────────────

type OpportunityStage =
  | "prospect"
  | "qualification"
  | "proposal"
  | "negotiation"
  | "closed_won"
  | "closed_lost";

type ForecastCategory =
  | "pipeline"
  | "best_case"
  | "commit"
  | "closed_won"
  | "closed_lost";

type Opportunity = {
  id: string;
  stage: OpportunityStage;
  amount: number;           // >= 0
  forecastOverride?: ForecastCategory | null;
};

type ForecastTotals = Record<ForecastCategory, number>;

// ── Pure functions (mirror lead-service STAGE_FORECAST_MAP logic) ─────────────

/**
 * The canonical stage → forecast category mapping.
 * Mirrors services/lead-service/src/routes/leads.ts STAGE_FORECAST_MAP.
 */
const STAGE_FORECAST_MAP: Record<OpportunityStage, ForecastCategory> = {
  prospect:      "pipeline",
  qualification: "pipeline",
  proposal:      "best_case",
  negotiation:   "commit",
  closed_won:    "closed_won",
  closed_lost:   "closed_lost",
};

const ALL_STAGES: OpportunityStage[] = [
  "prospect",
  "qualification",
  "proposal",
  "negotiation",
  "closed_won",
  "closed_lost",
];

const ALL_CATEGORIES: ForecastCategory[] = [
  "pipeline",
  "best_case",
  "commit",
  "closed_won",
  "closed_lost",
];

/**
 * Determine the effective forecast category for an opportunity.
 * Manager override takes precedence over the stage-derived category.
 */
function forecastCategoryOf(opp: Opportunity): ForecastCategory {
  if (opp.forecastOverride != null) {
    return opp.forecastOverride;
  }
  return STAGE_FORECAST_MAP[opp.stage];
}

/**
 * Compute forecast totals: total amount per forecast category.
 */
function computeForecastTotals(opportunities: Opportunity[]): ForecastTotals {
  const totals = Object.fromEntries(ALL_CATEGORIES.map(c => [c, 0])) as ForecastTotals;
  for (const opp of opportunities) {
    const cat = forecastCategoryOf(opp);
    totals[cat] = round2(totals[cat] + opp.amount);
  }
  return totals;
}

/**
 * Round to 2 decimal places (consistent monetary rounding).
 */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const stageArb = fc.constantFrom<OpportunityStage>(
  "prospect",
  "qualification",
  "proposal",
  "negotiation",
  "closed_won",
  "closed_lost",
);

const categoryArb = fc.constantFrom<ForecastCategory>(
  "pipeline",
  "best_case",
  "commit",
  "closed_won",
  "closed_lost",
);

// Amounts: 0.00 to 9_999_999.99
const amountArb = fc
  .integer({ min: 0, max: 999_999_999 })
  .map(n => round2(n / 100));

const opportunityArb = fc.record<Opportunity>({
  id: fc.uuid(),
  stage: stageArb,
  amount: amountArb,
  forecastOverride: fc.option(categoryArb, { nil: null }),
});

const opportunitiesArb = fc.array(opportunityArb, { maxLength: 50 });

// ── Property tests ────────────────────────────────────────────────────────────

describe("Forecast Category Mapping (P4)", () => {

  /**
   * Property 1 — Every stage maps to exactly one forecast category
   * STAGE_FORECAST_MAP must define a mapping for every valid stage,
   * and each stage maps to exactly one (not zero, not multiple) category.
   *
   * Validates: Requirements P4
   */
  it("P4-prop1: every opportunity stage maps to exactly one forecast category", () => {
    fc.assert(
      fc.property(stageArb, (stage) => {
        const category = STAGE_FORECAST_MAP[stage];
        // Must be defined
        expect(category).toBeDefined();
        // Must be a valid forecast category
        expect(ALL_CATEGORIES).toContain(category);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 2 — Forecast totals equal sum of opportunity amounts per category
   * forecastTotals[category] === sum(o.amount for o in opportunities if forecastCategoryOf(o) === category)
   *
   * Validates: Requirements P4
   */
  it("P4-prop2: forecast totals equal the sum of opportunity amounts in each category", () => {
    fc.assert(
      fc.property(opportunitiesArb, (opps) => {
        const totals = computeForecastTotals(opps);
        for (const cat of ALL_CATEGORIES) {
          const expected = round2(
            opps
              .filter(o => forecastCategoryOf(o) === cat)
              .reduce((sum, o) => sum + o.amount, 0),
          );
          expect(totals[cat]).toBe(expected);
        }
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 3 — No stage is unmapped
   * For any opportunity with any valid stage, forecastCategoryOf returns a defined category.
   *
   * Validates: Requirements P4
   */
  it("P4-prop3: no opportunity stage is unmapped (every stage has a category)", () => {
    fc.assert(
      fc.property(opportunityArb.map(o => ({ ...o, forecastOverride: null })), (opp) => {
        const cat = forecastCategoryOf(opp);
        expect(cat).toBeDefined();
        expect(ALL_CATEGORIES).toContain(cat);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 4 — Manager override takes precedence over stage mapping
   * When forecastOverride is set, forecastCategoryOf returns the override,
   * regardless of the opportunity's stage.
   *
   * Validates: Requirements P4
   */
  it("P4-prop4: manager override takes precedence over stage-derived category", () => {
    fc.assert(
      fc.property(stageArb, categoryArb, (stage, override) => {
        const opp: Opportunity = { id: "o1", stage, amount: 1000, forecastOverride: override };
        expect(forecastCategoryOf(opp)).toBe(override);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 5 — Without override, stage determines category
   * When forecastOverride is null/undefined, forecastCategoryOf returns STAGE_FORECAST_MAP[stage].
   *
   * Validates: Requirements P4
   */
  it("P4-prop5: without override, stage determines the forecast category", () => {
    fc.assert(
      fc.property(stageArb, amountArb, (stage, amount) => {
        const opp: Opportunity = { id: "o1", stage, amount, forecastOverride: null };
        expect(forecastCategoryOf(opp)).toBe(STAGE_FORECAST_MAP[stage]);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 6 — Grand total consistency
   * Sum of all forecast category totals equals sum of all opportunity amounts.
   *
   * Validates: Requirements P4
   */
  it("P4-prop6: sum of all forecast category totals equals sum of all opportunity amounts", () => {
    fc.assert(
      fc.property(opportunitiesArb, (opps) => {
        const totals = computeForecastTotals(opps);
        const grandTotal = round2(ALL_CATEGORIES.reduce((sum, c) => sum + totals[c], 0));
        const directSum = round2(opps.reduce((sum, o) => sum + o.amount, 0));
        expect(grandTotal).toBe(directSum);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 7 — All categories always present in totals
   * computeForecastTotals always returns an entry for every defined category,
   * even if no opportunities exist for that category.
   *
   * Validates: Requirements P4
   */
  it("P4-prop7: forecast totals always contain all defined categories", () => {
    fc.assert(
      fc.property(opportunitiesArb, (opps) => {
        const totals = computeForecastTotals(opps);
        for (const cat of ALL_CATEGORIES) {
          expect(totals).toHaveProperty(cat);
          expect(totals[cat]).toBeGreaterThanOrEqual(0);
        }
      }),
      { numRuns: 100 },
    );
  });

  /**
   * Property 8 — Adding an opportunity increases only its category total
   * Appending a new opportunity increases exactly one category total by the
   * opportunity's amount, leaving all others unchanged.
   *
   * Validates: Requirements P4
   */
  it("P4-prop8: adding an opportunity increases only its forecast category total", () => {
    fc.assert(
      fc.property(opportunitiesArb, opportunityArb, (opps, newOpp) => {
        const before = computeForecastTotals(opps);
        const after = computeForecastTotals([...opps, newOpp]);
        const cat = forecastCategoryOf(newOpp);

        expect(round2(after[cat] - before[cat])).toBe(newOpp.amount);

        for (const c of ALL_CATEGORIES) {
          if (c !== cat) {
            expect(after[c]).toBe(before[c]);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  // ── Deterministic unit tests ──────────────────────────────────────────────

  it("empty opportunities → all category totals are 0", () => {
    const totals = computeForecastTotals([]);
    for (const cat of ALL_CATEGORIES) {
      expect(totals[cat]).toBe(0);
    }
  });

  it("prospect stage maps to pipeline category", () => {
    expect(STAGE_FORECAST_MAP["prospect"]).toBe("pipeline");
  });

  it("qualification stage maps to pipeline category", () => {
    expect(STAGE_FORECAST_MAP["qualification"]).toBe("pipeline");
  });

  it("proposal stage maps to best_case category", () => {
    expect(STAGE_FORECAST_MAP["proposal"]).toBe("best_case");
  });

  it("negotiation stage maps to commit category", () => {
    expect(STAGE_FORECAST_MAP["negotiation"]).toBe("commit");
  });

  it("closed_won stage maps to closed_won category", () => {
    expect(STAGE_FORECAST_MAP["closed_won"]).toBe("closed_won");
  });

  it("closed_lost stage maps to closed_lost category", () => {
    expect(STAGE_FORECAST_MAP["closed_lost"]).toBe("closed_lost");
  });

  it("all stages are covered — no stage is missing from the map", () => {
    for (const stage of ALL_STAGES) {
      expect(STAGE_FORECAST_MAP[stage]).toBeDefined();
    }
  });

  it("single opportunity in proposal stage → best_case total equals its amount", () => {
    const opp: Opportunity = { id: "o1", stage: "proposal", amount: 5000, forecastOverride: null };
    const totals = computeForecastTotals([opp]);
    expect(totals["best_case"]).toBe(5000);
    expect(totals["pipeline"]).toBe(0);
    expect(totals["commit"]).toBe(0);
    expect(totals["closed_won"]).toBe(0);
    expect(totals["closed_lost"]).toBe(0);
  });

  it("all opportunities in one stage → only that category has a non-zero total", () => {
    const opps: Opportunity[] = [
      { id: "o1", stage: "negotiation", amount: 10000, forecastOverride: null },
      { id: "o2", stage: "negotiation", amount: 25000, forecastOverride: null },
      { id: "o3", stage: "negotiation", amount: 5000,  forecastOverride: null },
    ];
    const totals = computeForecastTotals(opps);
    expect(totals["commit"]).toBe(40000);
    expect(totals["pipeline"]).toBe(0);
    expect(totals["best_case"]).toBe(0);
    expect(totals["closed_won"]).toBe(0);
    expect(totals["closed_lost"]).toBe(0);
  });

  it("mixed stages → each category total is correct", () => {
    const opps: Opportunity[] = [
      { id: "o1", stage: "prospect",      amount: 1000,  forecastOverride: null },
      { id: "o2", stage: "qualification", amount: 2000,  forecastOverride: null },
      { id: "o3", stage: "proposal",      amount: 5000,  forecastOverride: null },
      { id: "o4", stage: "negotiation",   amount: 10000, forecastOverride: null },
      { id: "o5", stage: "closed_won",    amount: 20000, forecastOverride: null },
      { id: "o6", stage: "closed_lost",   amount: 3000,  forecastOverride: null },
    ];
    const totals = computeForecastTotals(opps);
    expect(totals["pipeline"]).toBe(3000);    // prospect + qualification
    expect(totals["best_case"]).toBe(5000);   // proposal
    expect(totals["commit"]).toBe(10000);     // negotiation
    expect(totals["closed_won"]).toBe(20000); // closed_won
    expect(totals["closed_lost"]).toBe(3000); // closed_lost
  });

  it("manager override changes the category for an opportunity", () => {
    const opp: Opportunity = {
      id: "o1",
      stage: "proposal",           // would normally be best_case
      amount: 8000,
      forecastOverride: "commit",  // manager overrides to commit
    };
    expect(forecastCategoryOf(opp)).toBe("commit");
    const totals = computeForecastTotals([opp]);
    expect(totals["commit"]).toBe(8000);
    expect(totals["best_case"]).toBe(0);
  });

  it("manager override to pipeline moves amount from stage-derived category", () => {
    const opps: Opportunity[] = [
      { id: "o1", stage: "negotiation", amount: 5000, forecastOverride: null },
      { id: "o2", stage: "negotiation", amount: 3000, forecastOverride: "pipeline" },
    ];
    const totals = computeForecastTotals(opps);
    expect(totals["commit"]).toBe(5000);   // only o1 (no override)
    expect(totals["pipeline"]).toBe(3000); // o2 overridden to pipeline
  });

  it("zero-amount opportunity → category total remains 0", () => {
    const opp: Opportunity = { id: "o1", stage: "closed_won", amount: 0, forecastOverride: null };
    const totals = computeForecastTotals([opp]);
    expect(totals["closed_won"]).toBe(0);
  });

  it("grand total equals sum of all amounts regardless of category distribution", () => {
    const opps: Opportunity[] = [
      { id: "o1", stage: "prospect",    amount: 1000,  forecastOverride: null },
      { id: "o2", stage: "proposal",    amount: 2500,  forecastOverride: null },
      { id: "o3", stage: "closed_won",  amount: 7500,  forecastOverride: null },
      { id: "o4", stage: "negotiation", amount: 4000,  forecastOverride: "pipeline" },
    ];
    const totals = computeForecastTotals(opps);
    const grandTotal = round2(ALL_CATEGORIES.reduce((sum, c) => sum + totals[c], 0));
    expect(grandTotal).toBe(15000);
  });
});

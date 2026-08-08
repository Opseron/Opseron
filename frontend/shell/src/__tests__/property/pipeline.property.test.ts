// Feature: sales-marketing-enhancement, Property P2: Pipeline Value Integrity
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";

/**
 * P2 — Pipeline Value Integrity
 * The pipeline summary totals MUST equal the sum of individual opportunity
 * amounts for each stage. No opportunity MUST appear in more than one stage
 * simultaneously.
 *
 * Validates: Requirements P2
 */

// ── Types ─────────────────────────────────────────────────────────────────────

type OpportunityStage =
  | "prospecting"
  | "qualification"
  | "proposal"
  | "negotiation"
  | "closed_won"
  | "closed_lost";

type Opportunity = {
  id: string;
  name: string;
  stage: OpportunityStage;
  amount: number; // always >= 0
};

type PipelineSummary = Record<OpportunityStage, number>;

// ── Pure functions (mirror frontend pipeline summary logic) ───────────────────

const ALL_STAGES: OpportunityStage[] = [
  "prospecting",
  "qualification",
  "proposal",
  "negotiation",
  "closed_won",
  "closed_lost",
];

/**
 * Compute the pipeline summary: total amount per stage.
 * Each opportunity contributes its amount to exactly one stage bucket.
 */
function pipelineSummary(opportunities: Opportunity[]): PipelineSummary {
  const summary = Object.fromEntries(ALL_STAGES.map(s => [s, 0])) as PipelineSummary;
  for (const opp of opportunities) {
    summary[opp.stage] = round2(summary[opp.stage] + opp.amount);
  }
  return summary;
}

/**
 * Total pipeline value across all stages.
 */
function totalPipelineValue(summary: PipelineSummary): number {
  return round2(ALL_STAGES.reduce((sum, s) => sum + summary[s], 0));
}

/**
 * Round to 2 decimal places (consistent monetary rounding).
 */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const stageArb = fc.constantFrom<OpportunityStage>(
  "prospecting",
  "qualification",
  "proposal",
  "negotiation",
  "closed_won",
  "closed_lost",
);

// Amounts: 0.00 to 9_999_999.99 (realistic deal sizes)
const amountArb = fc
  .integer({ min: 0, max: 999_999_999 })
  .map(n => round2(n / 100));

const opportunityArb = fc.record<Opportunity>({
  id: fc.uuid(),
  name: fc.string({ minLength: 1, maxLength: 50 }),
  stage: stageArb,
  amount: amountArb,
});

const opportunitiesArb = fc.array(opportunityArb, { maxLength: 50 });

// ── Property tests ────────────────────────────────────────────────────────────

describe("Pipeline Value Integrity (P2)", () => {

  /**
   * Property 1 — Stage total accuracy
   * pipelineSummary(O)[stage] === sum of amounts for opportunities in that stage.
   *
   * Validates: Requirements P2
   */
  it("P2-prop1: each stage total equals the sum of opportunity amounts in that stage", () => {
    fc.assert(
      fc.property(opportunitiesArb, (opps) => {
        const summary = pipelineSummary(opps);
        for (const stage of ALL_STAGES) {
          const expected = round2(
            opps
              .filter(o => o.stage === stage)
              .reduce((sum, o) => sum + o.amount, 0),
          );
          expect(summary[stage]).toBe(expected);
        }
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 2 — No opportunity in multiple stages
   * Each opportunity ID appears in exactly one stage bucket.
   * Verified by checking that the count of IDs across all stage groups
   * equals the total number of opportunities (no duplicates).
   *
   * Validates: Requirements P2
   */
  it("P2-prop2: no opportunity appears in more than one stage bucket", () => {
    fc.assert(
      fc.property(opportunitiesArb, (opps) => {
        // Group IDs by stage
        const idsByStage: Record<string, string[]> = {};
        for (const stage of ALL_STAGES) {
          idsByStage[stage] = opps.filter(o => o.stage === stage).map(o => o.id);
        }
        // Flatten all IDs across stages
        const allIds = ALL_STAGES.flatMap(s => idsByStage[s]);
        // Each opportunity must appear exactly once
        expect(allIds.length).toBe(opps.length);
        // No ID should appear in more than one stage
        const uniqueIds = new Set(allIds);
        expect(uniqueIds.size).toBe(opps.length);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 3 — Grand total consistency
   * sum of all stage totals === sum of all opportunity amounts.
   *
   * Validates: Requirements P2
   */
  it("P2-prop3: grand total equals sum of all opportunity amounts", () => {
    fc.assert(
      fc.property(opportunitiesArb, (opps) => {
        const summary = pipelineSummary(opps);
        const grandTotal = totalPipelineValue(summary);
        const directSum = round2(opps.reduce((sum, o) => sum + o.amount, 0));
        expect(grandTotal).toBe(directSum);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * Property 4 — All stages always present in summary
   * pipelineSummary always returns an entry for every defined stage,
   * even if no opportunities exist for that stage.
   *
   * Validates: Requirements P2
   */
  it("P2-prop4: summary always contains all defined stages", () => {
    fc.assert(
      fc.property(opportunitiesArb, (opps) => {
        const summary = pipelineSummary(opps);
        for (const stage of ALL_STAGES) {
          expect(summary).toHaveProperty(stage);
          expect(summary[stage]).toBeGreaterThanOrEqual(0);
        }
      }),
      { numRuns: 100 },
    );
  });

  /**
   * Property 5 — Stage totals are non-negative
   * No stage can have a negative total (amounts are always >= 0).
   *
   * Validates: Requirements P2
   */
  it("P2-prop5: all stage totals are non-negative", () => {
    fc.assert(
      fc.property(opportunitiesArb, (opps) => {
        const summary = pipelineSummary(opps);
        for (const stage of ALL_STAGES) {
          expect(summary[stage]).toBeGreaterThanOrEqual(0);
        }
      }),
      { numRuns: 100 },
    );
  });

  /**
   * Property 6 — Moving an opportunity between stages updates totals correctly
   * After moving opp from stageA to stageB:
   *   summary[stageA] decreases by opp.amount
   *   summary[stageB] increases by opp.amount
   *   all other stages unchanged
   *
   * Validates: Requirements P2
   */
  it("P2-prop6: moving an opportunity between stages updates exactly two stage totals", () => {
    fc.assert(
      fc.property(
        fc.array(opportunityArb, { minLength: 1, maxLength: 30 }),
        fc.integer({ min: 0 }),
        stageArb,
        (opps, indexSeed, newStage) => {
          const idx = indexSeed % opps.length;
          const opp = opps[idx];
          const oldStage = opp.stage;

          if (oldStage === newStage) return; // skip trivial case

          const before = pipelineSummary(opps);
          const moved = opps.map((o, i) =>
            i === idx ? { ...o, stage: newStage } : o,
          );
          const after = pipelineSummary(moved);

          // The two affected stages change by exactly opp.amount
          expect(round2(after[newStage] - before[newStage])).toBe(opp.amount);
          expect(round2(before[oldStage] - after[oldStage])).toBe(opp.amount);

          // All other stages are unchanged
          for (const stage of ALL_STAGES) {
            if (stage !== oldStage && stage !== newStage) {
              expect(after[stage]).toBe(before[stage]);
            }
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  /**
   * Property 7 — Adding an opportunity increases only its stage total
   * Appending a new opportunity to the list increases exactly one stage total
   * by the opportunity's amount, leaving all others unchanged.
   *
   * Validates: Requirements P2
   */
  it("P2-prop7: adding an opportunity increases only its stage total", () => {
    fc.assert(
      fc.property(opportunitiesArb, opportunityArb, (opps, newOpp) => {
        const before = pipelineSummary(opps);
        const after = pipelineSummary([...opps, newOpp]);

        expect(round2(after[newOpp.stage] - before[newOpp.stage])).toBe(newOpp.amount);

        for (const stage of ALL_STAGES) {
          if (stage !== newOpp.stage) {
            expect(after[stage]).toBe(before[stage]);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  // ── Deterministic unit tests ──────────────────────────────────────────────

  it("empty opportunities → all stage totals are 0", () => {
    const summary = pipelineSummary([]);
    for (const stage of ALL_STAGES) {
      expect(summary[stage]).toBe(0);
    }
  });

  it("single opportunity → only its stage has a non-zero total", () => {
    const opp: Opportunity = { id: "o1", name: "Deal A", stage: "proposal", amount: 5000 };
    const summary = pipelineSummary([opp]);
    expect(summary["proposal"]).toBe(5000);
    expect(summary["prospecting"]).toBe(0);
    expect(summary["qualification"]).toBe(0);
    expect(summary["negotiation"]).toBe(0);
    expect(summary["closed_won"]).toBe(0);
    expect(summary["closed_lost"]).toBe(0);
  });

  it("multiple opportunities in same stage → totals are summed", () => {
    const opps: Opportunity[] = [
      { id: "o1", name: "Deal A", stage: "negotiation", amount: 10000 },
      { id: "o2", name: "Deal B", stage: "negotiation", amount: 25000 },
      { id: "o3", name: "Deal C", stage: "negotiation", amount: 5000 },
    ];
    const summary = pipelineSummary(opps);
    expect(summary["negotiation"]).toBe(40000);
  });

  it("opportunities spread across all stages → each stage total is correct", () => {
    const opps: Opportunity[] = ALL_STAGES.map((stage, i) => ({
      id: `o${i}`,
      name: `Deal ${i}`,
      stage,
      amount: (i + 1) * 1000,
    }));
    const summary = pipelineSummary(opps);
    ALL_STAGES.forEach((stage, i) => {
      expect(summary[stage]).toBe((i + 1) * 1000);
    });
  });

  it("zero-amount opportunity → stage total remains 0", () => {
    const opp: Opportunity = { id: "o1", name: "Free Deal", stage: "closed_won", amount: 0 };
    const summary = pipelineSummary([opp]);
    expect(summary["closed_won"]).toBe(0);
  });

  it("grand total matches direct sum across all stages", () => {
    const opps: Opportunity[] = [
      { id: "o1", name: "A", stage: "prospecting",  amount: 1000 },
      { id: "o2", name: "B", stage: "proposal",     amount: 2500 },
      { id: "o3", name: "C", stage: "closed_won",   amount: 7500 },
    ];
    const summary = pipelineSummary(opps);
    expect(totalPipelineValue(summary)).toBe(11000);
  });

  it("decimal amounts are rounded to 2 places", () => {
    const opps: Opportunity[] = [
      { id: "o1", name: "A", stage: "proposal", amount: 1000.005 },
      { id: "o2", name: "B", stage: "proposal", amount: 2000.004 },
    ];
    const summary = pipelineSummary(opps);
    // Each amount is individually rounded before summing
    expect(summary["proposal"]).toBe(round2(1000.005 + 2000.004));
  });
});

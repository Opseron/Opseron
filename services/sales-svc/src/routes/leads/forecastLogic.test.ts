import { describe, it, expect } from "vitest";

// Pure logic — no DB, no env required (forecastLogic.ts has zero deps).
import {
  computeForecastAnalytics,
  historicalStageWinRates,
  computeExplainableForecast,
  explainPrediction,
} from "./forecastLogic.js";

describe("computeForecastAnalytics", () => {
  const day = 86400000;
  const rows = [
    // closed won: $100k over 10 days
    { stage: "closed_won", estimatedValue: "100000", createdAt: new Date(0), updatedAt: new Date(10 * day) },
    // closed won: $50k over 20 days
    { stage: "closed_won", estimatedValue: 50000, createdAt: new Date(0), updatedAt: new Date(20 * day) },
    // closed lost: $200k over 30 days
    { stage: "closed_lost", estimatedValue: "200000", createdAt: new Date(0), updatedAt: new Date(30 * day) },
    // open: $30k
    { stage: "proposal", estimatedValue: "30000", createdAt: new Date(0), updatedAt: new Date(5 * day) },
  ];

  it("computes win/loss rates from closed rows only", () => {
    const r = computeForecastAnalytics(rows);
    expect(r.winRate).toBeCloseTo(2 / 3, 2); // 2 won / 3 closed
    expect(r.lossRate).toBeCloseTo(1 / 3, 2);
    expect(r.closedWonCount).toBe(2);
    expect(r.closedLostCount).toBe(1);
  });

  it("computes average cycle days from closed rows with dates", () => {
    const r = computeForecastAnalytics(rows);
    expect(r.avgCycleDays).toBeCloseTo((10 + 20 + 30) / 3, 2);
  });

  it("computes average won deal value and open pipeline value", () => {
    const r = computeForecastAnalytics(rows);
    expect(r.avgDealValue).toBeCloseTo((100000 + 50000) / 2, 2);
    expect(r.openPipelineValue).toBeCloseTo(30000, 2);
    expect(r.openCount).toBe(1);
  });

  it("sales velocity = open × avg won × win rate / avg cycle days", () => {
    const r = computeForecastAnalytics(rows);
    expect(r.salesVelocity).toBeCloseTo((1 * 75000 * (2 / 3)) / 20, 2);
  });

  it("returns 0 velocity when no closed rows (no cycle basis)", () => {
    const r = computeForecastAnalytics([{ stage: "prospect", estimatedValue: "100", createdAt: null, updatedAt: null }]);
    expect(r.salesVelocity).toBe(0);
    expect(r.winRate).toBe(0);
  });

  it("tolerates null/NaN values as 0", () => {
    const r = computeForecastAnalytics([
      { stage: "closed_won", estimatedValue: null, createdAt: null, updatedAt: null },
      { stage: "closed_won", estimatedValue: "abc", createdAt: null, updatedAt: null },
    ]);
    expect(r.closedWonValue).toBe(0);
    expect(r.avgDealValue).toBe(0);
  });
});

describe("historicalStageWinRates", () => {
  const visits = [
    { opportunityId: "o1", stage: "qualified" },
    { opportunityId: "o1", stage: "proposal" },
    { opportunityId: "o2", stage: "qualified" },
    { opportunityId: "o2", stage: "proposal" },
    { opportunityId: "o3", stage: "proposal" },
  ];
  const outcomes = [
    { opportunityId: "o1", finalStage: "closed_won" },
    { opportunityId: "o2", finalStage: "closed_lost" },
    { opportunityId: "o3", finalStage: "open" }, // not closed → excluded
  ];

  it("derives win rate per stage from closed opportunities only", () => {
    const rates = historicalStageWinRates(visits, outcomes, {});
    // qualified: o1 won + o2 lost → 0.5 ; proposal: o1 won + o2 lost (o3 open skipped) → 0.5
    expect(rates.get("qualified")).toBeCloseTo(0.5, 2);
    expect(rates.get("proposal")).toBeCloseTo(0.5, 2);
    expect(rates.has("open")).toBe(false);
  });

  it("falls back to deterministic probability when a stage has no closed history", () => {
    const rates = historicalStageWinRates(visits, outcomes, { discovery: 0.2 });
    expect(rates.get("discovery")).toBeCloseTo(0.2, 2);
  });

  it("does not overwrite real history with fallback", () => {
    const rates = historicalStageWinRates(visits, outcomes, { qualified: 0.9 });
    expect(rates.get("qualified")).toBeCloseTo(0.5, 2);
  });
});

describe("computeExplainableForecast", () => {
  const openRows = [
    { stage: "proposal", estimatedValue: "100000" },
    { stage: "proposal", estimatedValue: "50000" },
    { stage: "qualified", estimatedValue: "40000" },
    { stage: "discovery", estimatedValue: "10000" },
  ];
  const winRates = new Map<string, number>([
    ["proposal", 0.5],
    ["qualified", 0.25],
    ["discovery", 0.1],
  ]);

  it("sums open value per stage and applies the stage win rate", () => {
    const f = computeExplainableForecast(openRows, winRates);
    const proposal = f.byStage.find(s => s.stage === "proposal")!;
    expect(proposal.openValue).toBeCloseTo(150000, 2);
    expect(proposal.openCount).toBe(2);
    expect(proposal.winRate).toBeCloseTo(0.5, 2);
    expect(proposal.expectedValue).toBeCloseTo(75000, 2);
  });

  it("totals expected value across stages", () => {
    const f = computeExplainableForecast(openRows, winRates);
    expect(f.totalExpected).toBeCloseTo(75000 + 10000 + 1000, 2);
  });

  it("sorts stages by expected value descending", () => {
    const f = computeExplainableForecast(openRows, winRates);
    expect(f.byStage[0]!.stage).toBe("proposal");
  });

  it("uses win rate 0 for stages missing from the map", () => {
    const f = computeExplainableForecast([{ stage: "nohistory", estimatedValue: "1000" }], new Map());
    expect(f.byStage[0]!.expectedValue).toBe(0);
  });
});

describe("explainPrediction", () => {
  const forecast = computeExplainableForecast(
    [{ stage: "proposal", estimatedValue: "100000" }],
    new Map([["proposal", 0.5]]),
  );

  it("reports heuristic method when no AI provider is present", () => {
    const p = explainPrediction(forecast);
    expect(p.method).toBe("heuristic_stage_weighted");
    expect(p.forecasting).toBeCloseTo(50000, 2);
    expect(p.estimatedRevenue).toBe(p.forecasting);
  });

  it("reports ai method when provider is present", () => {
    const p = explainPrediction(forecast, { aiProviderPresent: true });
    expect(p.method).toBe("ai");
  });

  it("confidence = expected / open value, capped at 1", () => {
    const p = explainPrediction(forecast);
    expect(p.confidence).toBeCloseTo(0.5, 4);
    const p2 = explainPrediction(computeExplainableForecast(
      [{ stage: "proposal", estimatedValue: "100" }],
      new Map([["proposal", 2]]),
    ));
    expect(p2.confidence!).toBeLessThanOrEqual(1);
  });

  it("confidence is null when the open pipeline is empty", () => {
    const empty = computeExplainableForecast([], new Map());
    expect(explainPrediction(empty).confidence).toBeNull();
  });

  it("basedOn exposes every stage input and the method (auditability)", () => {
    const p = explainPrediction(forecast);
    expect(p.basedOn.join("\n")).toContain('stage "proposal"');
    expect(p.basedOn.join("\n")).toContain("historical win rate 50%");
    expect(p.basedOn.join("\n")).toContain("heuristic stage-weighted");
  });

  it("cites deterministic fallback probability when provided", () => {
    const p = explainPrediction(forecast, { stageProbabilities: { proposal: 0.4 } });
    expect(p.basedOn.join("\n")).toContain("deterministic fallback 40%");
  });
});

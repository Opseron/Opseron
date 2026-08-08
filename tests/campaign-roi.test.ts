/**
 * Pure-logic tests for campaign ROI + attribution (Agent 4 — Campaigns ROI
 * and Attribution). Imports the zero-dependency module directly via relative
 * path so it runs under pnpm's strict package isolation in the tests/ workspace.
 *
 * Validates the documented ROI/ROAS contract:
 *   roi% = (attributedRevenue − spend) / spend × 100  (0 when spend <= 0)
 *   roas = attributedRevenue / spend                  (0 when spend <= 0)
 * and the multi-touch attribution model weights (first/last/linear/time_decay).
 */

import { describe, it, expect } from "vitest";
import {
  computeAttributionWeight,
  computeRoiMetrics,
  aggregateCampaignRevenue,
  distributeByModel,
  campaignEffectiveWeight,
  campaignOpportunityBreakdown,
  type CampaignRevenueRow,
} from "../services/sales-svc/src/routes/marketing/attributionLogic.js";
import {
  computeForecastAnalytics,
  computeExplainableForecast,
  historicalStageWinRates,
} from "../services/sales-svc/src/routes/leads/forecastLogic.js";

function row(overrides: Partial<CampaignRevenueRow> & { campaignId: string; opportunityId: string }): CampaignRevenueRow {
  return {
    value: "0",
    currency: "USD",
    startDate: null,
    stage: "closed_won",
    opportunityName: null,
    ...overrides,
  };
}

describe("computeRoiMetrics — real ROI (no fabrication)", () => {
  it("computes roi% and roas from real attributed revenue and spend", () => {
    expect(computeRoiMetrics(1500, 1000)).toEqual({ roi: 50, roas: 1.5 });
  });

  it("returns negative roi when revenue is below spend", () => {
    expect(computeRoiMetrics(500, 1000)).toEqual({ roi: -50, roas: 0.5 });
  });

  it("returns zero roi/roas when attributed revenue is zero but spend > 0", () => {
    expect(computeRoiMetrics(0, 1000)).toEqual({ roi: -100, roas: 0 });
  });

  it("returns {roi: 0, roas: 0} when spend <= 0 (never fabricates a denominator)", () => {
    expect(computeRoiMetrics(5000, 0)).toEqual({ roi: 0, roas: 0 });
    expect(computeRoiMetrics(5000, -10)).toEqual({ roi: 0, roas: 0 });
    expect(computeRoiMetrics(0, 0)).toEqual({ roi: 0, roas: 0 });
  });

  it("rounds to 2 decimals", () => {
    expect(computeRoiMetrics(333.333, 100)).toEqual({ roi: 233.33, roas: 3.33 });
  });
});

describe("computeAttributionWeight — model weights over a touch sequence", () => {
  it("first_touch gives 100% to the first touch only", () => {
    expect(computeAttributionWeight("first_touch", 0, 3)).toBe(1);
    expect(computeAttributionWeight("first_touch", 1, 3)).toBe(0);
    expect(computeAttributionWeight("first_touch", 2, 3)).toBe(0);
  });

  it("last_touch gives 100% to the last touch only", () => {
    expect(computeAttributionWeight("last_touch", 2, 3)).toBe(1);
    expect(computeAttributionWeight("last_touch", 0, 3)).toBe(0);
    expect(computeAttributionWeight("last_touch", 1, 3)).toBe(0);
  });

  it("linear splits equally across all touches", () => {
    expect(computeAttributionWeight("linear", 0, 3)).toBeCloseTo(1 / 3);
    expect(computeAttributionWeight("linear", 1, 3)).toBeCloseTo(1 / 3);
    expect(computeAttributionWeight("linear", 2, 3)).toBeCloseTo(1 / 3);
  });

  it("time_decay weights later touches exponentially higher and sums to 1", () => {
    const total = 3;
    const weights = [0, 1, 2].map((i) => computeAttributionWeight("time_decay", i, total));
    expect(weights[0]).toBeCloseTo(1 / 7);
    expect(weights[1]).toBeCloseTo(2 / 7);
    expect(weights[2]).toBeCloseTo(4 / 7);
    expect(weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  it("returns 0 when there are no touches", () => {
    expect(computeAttributionWeight("first_touch", 0, 0)).toBe(0);
  });
});

describe("aggregateCampaignRevenue — revenue + pipeline, deduped", () => {
  it("sums closed-won revenue and open pipeline separately per campaign", () => {
    const rows: CampaignRevenueRow[] = [
      row({ campaignId: "A", opportunityId: "O1", value: "50000", stage: "closed_won" }),
      // duplicate member row for the same campaign/opportunity must NOT double count
      row({ campaignId: "A", opportunityId: "O1", value: "50000", stage: "closed_won" }),
      row({ campaignId: "A", opportunityId: "O2", value: "20000", stage: "proposal" }),
      row({ campaignId: "B", opportunityId: "O3", value: "10000", stage: "closed_won", currency: "EUR" }),
    ];
    const map = aggregateCampaignRevenue(rows);
    expect(map.get("A")).toEqual({
      attributedRevenue: 50000,
      attributedPipeline: 20000,
      currency: "USD",
      wonDeals: 1,
      openDeals: 1,
      currencies: [{ currency: "USD", amount: 70000 }],
    });
    expect(map.get("B")?.attributedRevenue).toBe(10000);
    expect(map.get("B")?.wonDeals).toBe(1);
    expect(map.get("B")?.currency).toBe("EUR");
  });

  it("open stages do not leak into attributedRevenue", () => {
    // The DB layer excludes closed_lost; the pure aggregator only separates
    // closed_won (revenue) from every other stage (pipeline).
    const map = aggregateCampaignRevenue([
      row({ campaignId: "A", opportunityId: "O1", value: "5000", stage: "prospect" }),
      row({ campaignId: "A", opportunityId: "O2", value: "4000", stage: "closed_lost" }),
    ]);
    expect(map.get("A")?.attributedRevenue).toBe(0);
    expect(map.get("A")?.attributedPipeline).toBe(9000);
    expect(map.get("A")?.openDeals).toBe(2);
  });

  it("returns an empty map for no rows", () => {
    expect(aggregateCampaignRevenue([]).size).toBe(0);
  });
});

describe("distributeByModel — full touch sequence per opportunity", () => {
  // One won opportunity ($1000) touched by campaign A (Jan) then B (Feb).
  const rows: CampaignRevenueRow[] = [
    row({
      campaignId: "A", opportunityId: "O1", value: "1000",
      startDate: new Date("2026-01-15T00:00:00Z"), opportunityName: "Deal 1",
    }),
    row({
      campaignId: "B", opportunityId: "O1", value: "1000",
      startDate: new Date("2026-02-15T00:00:00Z"), opportunityName: "Deal 1",
    }),
  ];

  it("first_touch credits the earliest campaign only", () => {
    const { perCampaign, total } = distributeByModel(rows, "first_touch");
    expect(perCampaign.get("A")).toBe(1000);
    expect(perCampaign.get("B")).toBe(0);
    expect(total).toBe(1000);
  });

  it("last_touch credits the most recent campaign only", () => {
    const { perCampaign } = distributeByModel(rows, "last_touch");
    expect(perCampaign.get("A")).toBe(0);
    expect(perCampaign.get("B")).toBe(1000);
  });

  it("linear splits the opportunity value equally", () => {
    const { perCampaign } = distributeByModel(rows, "linear");
    expect(perCampaign.get("A")).toBe(500);
    expect(perCampaign.get("B")).toBe(500);
  });

  it("time_decay splits with more credit to the later touch", () => {
    const { perCampaign } = distributeByModel(rows, "time_decay");
    expect(perCampaign.get("A")).toBeCloseTo(1000 / 3);
    expect(perCampaign.get("B")).toBeCloseTo(2000 / 3);
  });

  it("ignores open/pipeline rows when distributing", () => {
    const withPipeline = [
      ...rows,
      row({ campaignId: "A", opportunityId: "O2", value: "9000", stage: "proposal" }),
    ];
    const { perCampaign, total } = distributeByModel(withPipeline, "first_touch");
    expect(perCampaign.get("A")).toBe(1000);
    expect(total).toBe(1000);
  });
});

describe("campaignEffectiveWeight", () => {
  it("value-weighted share of the model credit", () => {
    const rows: CampaignRevenueRow[] = [
      row({ campaignId: "A", opportunityId: "O1", value: "1000", startDate: new Date("2026-01-01T00:00:00Z") }),
      row({ campaignId: "B", opportunityId: "O1", value: "1000", startDate: new Date("2026-02-01T00:00:00Z") }),
    ];
    expect(campaignEffectiveWeight(rows, "first_touch", "A")).toBe(1);
    expect(campaignEffectiveWeight(rows, "first_touch", "B")).toBe(0);
    expect(campaignEffectiveWeight(rows, "linear", "A")).toBe(0.5);
    expect(campaignEffectiveWeight(rows, "last_touch", "B")).toBe(1);
  });

  it("returns 0 when the campaign has no won touches", () => {
    const rows: CampaignRevenueRow[] = [
      row({ campaignId: "A", opportunityId: "O1", value: "1000" }),
    ];
    expect(campaignEffectiveWeight(rows, "first_touch", "Z")).toBe(0);
  });
});

describe("campaignOpportunityBreakdown", () => {
  it("builds a labeled per-deal breakdown for a campaign under the model", () => {
    const rows: CampaignRevenueRow[] = [
      row({
        campaignId: "A", opportunityId: "O1", value: "1000", opportunityName: "Deal 1",
        startDate: new Date("2026-01-01T00:00:00Z"),
      }),
      row({
        campaignId: "B", opportunityId: "O1", value: "1000", opportunityName: "Deal 1",
        startDate: new Date("2026-02-01T00:00:00Z"),
      }),
      row({
        campaignId: "A", opportunityId: "O2", value: "3000", opportunityName: "Deal 2",
        startDate: new Date("2026-01-10T00:00:00Z"),
      }),
    ];
    const breakdown = campaignOpportunityBreakdown(rows, "first_touch", "A");
    // Deal 2 ($3000) fully first-touched by A; Deal 1 ($1000) also first-touched by A
    expect(breakdown).toHaveLength(2);
    expect(breakdown[0]).toEqual({ label: "Deal 2", value: 3000, pct: 75 });
    expect(breakdown[1]).toEqual({ label: "Deal 1", value: 1000, pct: 25 });
  });

  it("returns an empty array when the campaign has no won deals", () => {
    expect(campaignOpportunityBreakdown([], "first_touch", "A")).toEqual([]);
  });
});

describe("computeForecastAnalytics — win rate, velocity, cycle time (3.1.8)", () => {
  const opp = (over: {
    stage: string;
    estimatedValue?: string | number | null;
    createdAt?: Date | null;
    updatedAt?: Date | null;
  }) => ({
    stage: over.stage,
    estimatedValue: over.estimatedValue ?? "0",
    createdAt: over.createdAt ?? null,
    updatedAt: over.updatedAt ?? null,
  });

  it("computes win/loss rate from closed opportunities", () => {
    const res = computeForecastAnalytics([
      opp({ stage: "closed_won" }),
      opp({ stage: "closed_won" }),
      opp({ stage: "closed_lost" }),
    ]);
    expect(res.winRate).toBeCloseTo(0.67);
    expect(res.lossRate).toBeCloseTo(0.33);
    expect(res.closedWonCount).toBe(2);
    expect(res.closedLostCount).toBe(1);
  });

  it("derives avg cycle days from createdAt→updatedAt of closed deals", () => {
    const res = computeForecastAnalytics([
      opp({ stage: "closed_won", createdAt: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-01-21T00:00:00Z") }),
      opp({ stage: "closed_lost", createdAt: new Date("2026-02-01T00:00:00Z"), updatedAt: new Date("2026-02-11T00:00:00Z") }),
    ]);
    expect(res.avgCycleDays).toBeCloseTo(15);
  });

  it("sales velocity = open count × avg deal value × win rate / cycle days", () => {
    // 10 open, avg won value 5000, win rate 0.5, cycle 10 days → 2500/day
    const rows = [
      opp({ stage: "closed_won", estimatedValue: "6000", createdAt: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-01-11T00:00:00Z") }),
      opp({ stage: "closed_won", estimatedValue: "4000", createdAt: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-01-11T00:00:00Z") }),
      opp({ stage: "closed_lost", estimatedValue: "1000", createdAt: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-01-11T00:00:00Z") }),
      ...Array.from({ length: 10 }, () => opp({ stage: "proposal", estimatedValue: "5000" })),
    ];
    const res = computeForecastAnalytics(rows);
    expect(res.winRate).toBeCloseTo(0.67);
    expect(res.avgDealValue).toBeCloseTo(5000);
    expect(res.avgCycleDays).toBeCloseTo(10);
    expect(res.openCount).toBe(10);
    expect(res.openPipelineValue).toBeCloseTo(50000);
    expect(res.salesVelocity).toBeCloseTo(10 * 5000 * (2 / 3) / 10);
  });

  it("returns zero velocity when no closed deals (no cycle basis)", () => {
    const res = computeForecastAnalytics([opp({ stage: "prospect", estimatedValue: "1000" })]);
    expect(res.salesVelocity).toBe(0);
    expect(res.winRate).toBe(0);
  });
});

describe("historicalStageWinRates — explainable win rates per stage", () => {
  const fallback = { prospect: 0.1, qualification: 0.25, proposal: 0.5, negotiation: 0.75 };

  it("computes win rate from closed opportunities that passed each stage", () => {
    const visits = [
      { opportunityId: "O1", stage: "prospect" },
      { opportunityId: "O1", stage: "qualification" },
      { opportunityId: "O2", stage: "prospect" },
      { opportunityId: "O2", stage: "qualification" },
    ];
    const outcomes = [
      { opportunityId: "O1", finalStage: "closed_won" },
      { opportunityId: "O2", finalStage: "closed_lost" },
    ];
    const rates = historicalStageWinRates(visits, outcomes, fallback);
    expect(rates.get("prospect")).toBeCloseTo(0.5);
    expect(rates.get("qualification")).toBeCloseTo(0.5);
  });

  it("falls back to deterministic stage probability when a stage has no history", () => {
    const rates = historicalStageWinRates([], [], fallback);
    expect(rates.get("prospect")).toBeCloseTo(0.1);
    expect(rates.get("negotiation")).toBeCloseTo(0.75);
  });

  it("ignores open (not yet closed) opportunities when computing history", () => {
    const visits = [
      { opportunityId: "O1", stage: "prospect" },
      { opportunityId: "O2", stage: "prospect" }, // O2 still open — no outcome
    ];
    const outcomes = [{ opportunityId: "O1", finalStage: "closed_won" }];
    const rates = historicalStageWinRates(visits, outcomes, fallback);
    expect(rates.get("prospect")).toBeCloseTo(1);
  });
});

describe("computeExplainableForecast — auditable rule-based prediction", () => {
  it("expected value = open value × stage win rate, line by line", () => {
    const winRates = new Map<string, number>([["prospect", 0.1], ["negotiation", 0.75]]);
    const prediction = computeExplainableForecast(
      [
        { stage: "prospect", estimatedValue: "100000" },
        { stage: "negotiation", estimatedValue: "40000" },
      ],
      winRates,
    );
    expect(prediction.model).toBe("explainable_stage_win_rate");
    expect(prediction.totalExpected).toBeCloseTo(10000 + 30000);
    const negotiation = prediction.byStage.find(s => s.stage === "negotiation");
    expect(negotiation).toMatchObject({ stage: "negotiation", openValue: 40000, winRate: 0.75, expectedValue: 30000 });
    expect(prediction.assumptions.length).toBeGreaterThan(0);
  });

  it("returns zero total when there is no open pipeline", () => {
    const prediction = computeExplainableForecast([], new Map());
    expect(prediction.totalExpected).toBe(0);
    expect(prediction.byStage).toEqual([]);
  });
});

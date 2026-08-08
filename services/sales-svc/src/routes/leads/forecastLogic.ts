/**
 * Pure sales-forecasting logic (zero external dependencies so it can be
 * unit-tested from any vitest workspace, mirroring campaign attributionLogic).
 *
 * Covers the 3.1.8 analytics gaps: sales velocity, win/loss rates, average
 * cycle time, and an EXPLAINABLE (rule-based) forecast prediction. The
 * prediction never hides its inputs — every stage returns the open value, the
 * historical win rate used, and the expected value, so the number is auditable.
 */

function round2(v: number): number {
  return parseFloat(v.toFixed(2));
}

export interface ForecastAnalyticsInput {
  stage: string;
  estimatedValue: string | number | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface ForecastAnalyticsResult {
  winRate: number;
  lossRate: number;
  avgCycleDays: number;
  avgDealValue: number;
  salesVelocity: number;
  openPipelineValue: number;
  openCount: number;
  closedWonValue: number;
  closedWonCount: number;
  closedLostCount: number;
}

/**
 * Sales velocity = (open opportunities × avg won deal value × win rate) /
 * avg sales-cycle length (days). 0 when no closed deals (no cycle basis).
 */
export function computeForecastAnalytics(rows: ForecastAnalyticsInput[]): ForecastAnalyticsResult {
  const valueOf = (v: string | number | null): number => {
    const n = typeof v === "number" ? v : parseFloat(String(v ?? "0"));
    return Number.isFinite(n) ? n : 0;
  };

  const won = rows.filter((r) => r.stage === "closed_won");
  const lost = rows.filter((r) => r.stage === "closed_lost");
  const closed = [...won, ...lost];
  const open = rows.filter((r) => r.stage !== "closed_won" && r.stage !== "closed_lost");

  const closedWithDates = closed.filter((r) => r.createdAt && r.updatedAt);
  const totalDays = closedWithDates.reduce(
    (s, r) => s + (new Date(r.updatedAt!).getTime() - new Date(r.createdAt!).getTime()) / 86400000,
    0,
  );
  const avgCycleDays = closedWithDates.length > 0 ? totalDays / closedWithDates.length : 0;
  const avgDealValue = won.length > 0 ? won.reduce((s, r) => s + valueOf(r.estimatedValue), 0) / won.length : 0;
  const winRate = closed.length > 0 ? won.length / closed.length : 0;
  const lossRate = closed.length > 0 ? lost.length / closed.length : 0;
  const openPipelineValue = open.reduce((s, r) => s + valueOf(r.estimatedValue), 0);
  const salesVelocity = avgCycleDays > 0 ? (open.length * avgDealValue * winRate) / avgCycleDays : 0;

  return {
    winRate: round2(winRate),
    lossRate: round2(lossRate),
    avgCycleDays: round2(avgCycleDays),
    avgDealValue: round2(avgDealValue),
    salesVelocity: round2(salesVelocity),
    openPipelineValue: round2(openPipelineValue),
    openCount: open.length,
    closedWonValue: round2(won.reduce((s, r) => s + valueOf(r.estimatedValue), 0)),
    closedWonCount: won.length,
    closedLostCount: lost.length,
  };
}

export interface StageVisitRow {
  opportunityId: string;
  stage: string;
}

export interface StageOutcomeRow {
  opportunityId: string;
  finalStage: string;
}

/**
 * Historical win rate per pipeline stage. A stage's win rate is the share of
 * CLOSED opportunities (won or lost) that ever passed through it and ended up
 * `closed_won`. Stages with no closed history fall back to the deterministic
 * stage probability so the model always yields a number — and the fallback is
 * returned in the assumptions, keeping the prediction explainable.
 */
export function historicalStageWinRates(
  visits: StageVisitRow[],
  outcomes: StageOutcomeRow[],
  fallback: Record<string, number>,
): Map<string, number> {
  const outcomeByOpp = new Map<string, string>();
  for (const o of outcomes) outcomeByOpp.set(o.opportunityId, o.finalStage);

  const byStage = new Map<string, { visited: number; won: number }>();
  for (const v of visits) {
    const outcome = outcomeByOpp.get(v.opportunityId);
    if (outcome !== "closed_won" && outcome !== "closed_lost") continue;
    const entry = byStage.get(v.stage) ?? { visited: 0, won: 0 };
    entry.visited += 1;
    if (outcome === "closed_won") entry.won += 1;
    byStage.set(v.stage, entry);
  }

  const result = new Map<string, number>();
  for (const [stage, { visited, won }] of byStage) {
    result.set(stage, round2(won / visited));
  }
  for (const [stage, prob] of Object.entries(fallback)) {
    if (!result.has(stage)) result.set(stage, prob);
  }
  return result;
}

export interface ExplainableForecastStage {
  stage: string;
  openValue: number;
  openCount: number;
  winRate: number;
  expectedValue: number;
}

export interface ExplainableForecastResult {
  model: string;
  totalExpected: number;
  byStage: ExplainableForecastStage[];
  assumptions: string[];
}

/**
 * Explainable forecast: expected revenue = Σ open_value(stage) × win_rate(stage).
 * Every stage reports its input open value and the win rate applied, so the
 * prediction can be audited line-by-line (no black box).
 */
export function computeExplainableForecast(
  openRows: Array<{ stage: string; estimatedValue: string | number | null }>,
  stageWinRates: Map<string, number>,
): ExplainableForecastResult {
  const valueOf = (v: string | number | null): number => {
    const n = typeof v === "number" ? v : parseFloat(String(v ?? "0"));
    return Number.isFinite(n) ? n : 0;
  };

  const byStage = new Map<string, { value: number; count: number }>();
  for (const r of openRows) {
    const entry = byStage.get(r.stage) ?? { value: 0, count: 0 };
    entry.value += valueOf(r.estimatedValue);
    entry.count += 1;
    byStage.set(r.stage, entry);
  }

  const byStageOut: ExplainableForecastStage[] = [];
  let totalExpected = 0;
  for (const [stage, { value, count }] of byStage) {
    const winRate = stageWinRates.get(stage) ?? 0;
    const expectedValue = round2(value * winRate);
    totalExpected += expectedValue;
    byStageOut.push({ stage, openValue: round2(value), openCount: count, winRate, expectedValue });
  }
  byStageOut.sort((a, b) => b.expectedValue - a.expectedValue);

  const assumptions = [
    "expected revenue = open stage value × historical win rate for that stage",
    "win rates derive from closed opportunities that passed through each stage (fallback: deterministic stage probability when no history exists)",
    "forecast is point-in-time and does not model seasonality or external factors",
  ];

  return {
    model: "explainable_stage_win_rate",
    totalExpected: round2(totalExpected),
    byStage: byStageOut,
    assumptions,
  };
}

export interface ExplainPredictionOptions {
  /**
   * When the platform AI provider produced/augmented the forecast, mark the
   * method as "ai". Omitted/false → the deterministic stage-weighted model is
   * reported, keeping the endpoint honest (3.1.8 explainability).
   */
  aiProviderPresent?: boolean;
  /** Optional deterministic stage probabilities cited in `basedOn` strings. */
  stageProbabilities?: Record<string, number>;
}

export interface ExplainPredictionResult {
  /** Total expected revenue — primary API contract on the dashboard. */
  forecasting: number;
  /** Alias of `forecasting` (backward-compat for clients reading this key). */
  estimatedRevenue: number;
  /**
   * Blended conversion confidence in [0,1] = totalExpected / Σ open value
   * (a rough weighted win rate of the open pipeline). null when there is no
   * open pipeline to forecast. When the AI method is used this value inherits
   * the heuristic underlay the AI refined — it is a floor, not an AI probability.
   */
  confidence: number | null;
  /** "ai" (provider present) or "heuristic_stage_weighted" (fallback). */
  method: "ai" | "heuristic_stage_weighted";
  /** Human-readable breakdown a manager can audit (3.1.8 explainability). */
  basedOn: string[];
}

/**
 * Wrap the explainable forecast into the public prediction envelope
 * `{ forecasting, estimatedRevenue, confidence, method, basedOn }` described
 * in 3.1.8. Pure — callable from a dashboard endpoint or the forecast API.
 *
 * REPORTED CALL-SITE (leads.ts is owned by Squad A — do not edit here):
 *   `GET /opportunities/forecast/prediction` currently does
 *   `res.json({ ...prediction, asOf: ... })` (leads.ts:738). Squads A should
 *   wire this helper so the response shape is stable:
 *   `res.json({ ...explainPrediction(prediction, { aiProviderPresent: false }), asOf: new Date().toISOString() })`
 *   pass `aiProviderPresent: true` when an AI provider enriched the forecast.
 */
export function explainPrediction(
  forecast: ExplainableForecastResult,
  options: ExplainPredictionOptions = {},
): ExplainPredictionResult {
  const method: "ai" | "heuristic_stage_weighted" = options.aiProviderPresent ? "ai" : "heuristic_stage_weighted";
  const totalOpen = forecast.byStage.reduce((s, st) => s + st.openValue, 0);
  const confidence = totalOpen > 0 ? parseFloat(Math.min(1, forecast.totalExpected / totalOpen).toFixed(4)) : null;

  const fmtMoney = (v: number): string => `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  const fmtPct = (v: number): string => `${Math.round(v * 100)}%`;
  const namedProbability = (stage: string): string | undefined =>
    options.stageProbabilities?.[stage] !== undefined ? fmtPct(options.stageProbabilities[stage]!) : undefined;

  const detail = forecast.byStage.map((st) => {
    const fallback = namedProbability(st.stage);
    const basis = fallback ? `deterministic fallback ${fallback} (no closed history)` : `historical win rate ${fmtPct(st.winRate)}`;
    return `stage "${st.stage}": open ${fmtMoney(st.openValue)} (${st.openCount}) × ${basis} → expected ${fmtMoney(st.expectedValue)}`;
  });

  const basedOn = [
    ...forecast.assumptions,
    `method: ${options.aiProviderPresent ? "AI-augmented prediction (provider present)" : "heuristic stage-weighted (no AI provider)"}`,
    ...detail,
  ];

  return {
    forecasting: forecast.totalExpected,
    estimatedRevenue: forecast.totalExpected,
    confidence,
    method,
    basedOn,
  };
}

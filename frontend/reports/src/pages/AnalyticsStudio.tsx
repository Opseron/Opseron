import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BarChart3, Database } from "lucide-react";
import api from "@shared/lib/apiClient";
import { AreaChartRenderer } from "@shared/components/widgets/AreaChartWidget";
import { DonutRenderer } from "@shared/components/widgets/DonutWidget";
import { formatNumber, formatDate } from "@shared/src/lib/formatters";

// ── Types ─────────────────────────────────────────────────────────────────────

type AnalysisType =
  | "trend"
  | "comparison"
  | "forecast"
  | "variance"
  | "cohort"
  | "funnel"
  | "segmentation"
  | "cross";

interface SchemaField {
  name: string;
  type: string;
}

interface DatasetInfo {
  id: string;
  code: string;
  name: string;
  module: string;
  schema_def: SchemaField[];
}

interface TrendPoint {
  period: string;
  value: number;
  [key: string]: unknown;
}

interface TrendData {
  dataset: string;
  measure: string;
  granularity: string;
  points: TrendPoint[];
  total: number;
}

interface PeriodTotal {
  from: string;
  to: string;
  total: number;
}

interface ByDimensionRow {
  dimension: string;
  current: number;
  previous: number;
  delta: number;
  deltaPct: number | null;
}

interface ComparisonData {
  current: PeriodTotal;
  previous: PeriodTotal;
  delta: number;
  deltaPct: number | null;
  byDimension: ByDimensionRow[];
}

interface ForecastData {
  historical: Array<{ period: string; value: number }>;
  forecast: Array<{ period: string; value: number }>;
  slope: number;
  intercept: number;
  rSquared: number;
}

interface VarianceRow {
  dimension: string;
  actual: number;
  target: number;
  variance: number;
  variancePct: number | null;
  status: string;
}

interface VarianceData {
  actual: number;
  target: number;
  variance: number;
  variancePct: number | null;
  status: "above" | "at" | "below";
  byDimension: VarianceRow[];
}

interface CohortPeriod {
  period: string;
  offset: number;
  count: number;
  retentionPct: number;
}

interface CohortRow {
  cohort: string;
  total: number;
  periods: CohortPeriod[];
}

interface CohortData {
  cohorts: CohortRow[];
}

interface FunnelStep {
  step: string;
  count: number;
  conversionPct: number;
  dropoffPct: number | null;
}

interface FunnelData {
  steps: FunnelStep[];
}

interface SegmentRow {
  segment: string;
  value: number;
  sharePct: number;
}

interface SegmentationData {
  segments: SegmentRow[];
  total: number;
}

interface CrossSeriesPoint {
  period: string;
  a: number;
  b: number;
  ratio: number | null;
}

interface CrossData {
  datasets: string[];
  measures: string[];
  series: CrossSeriesPoint[];
  totals: { a: number; b: number };
}

// ── Constants / helpers ───────────────────────────────────────────────────────

const ANALYSIS_TYPES: Array<{ key: AnalysisType; label: string }> = [
  { key: "trend", label: "Trend" },
  { key: "comparison", label: "Comparison" },
  { key: "forecast", label: "Forecast" },
  { key: "variance", label: "Variance" },
  { key: "cohort", label: "Cohort" },
  { key: "funnel", label: "Funnel" },
  { key: "segmentation", label: "Segmentation" },
  { key: "cross", label: "Cross-module" },
];

const GRANULARITIES = ["day", "week", "month", "quarter", "year"];
const DIM_COLORS = [
  "var(--op-accent)",
  "var(--op-success)",
  "var(--op-warning)",
  "var(--op-danger)",
  "var(--op-chart-2)",
  "var(--op-chart-3)",
];

const VARIANCE_BADGE: Record<string, string> = {
  above: "op-badge--success",
  at: "op-badge--neutral",
  below: "op-badge--danger",
};

function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function defaultRange(days: number): { from: string; to: string } {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - days);
  return { from: toISODate(from), to: toISODate(to) };
}

function isNoSnapshot(error: unknown): boolean {
  const e = error as { response?: { status?: number } } | null;
  return e?.response?.status === 409;
}

function setParam(p: Record<string, unknown>, key: string, value: string | number | undefined | null): void {
  if (value !== undefined && value !== null && value !== "") p[key] = value;
}

async function fetchDatasets(): Promise<DatasetInfo[]> {
  const { data } = await api.get<{ rows?: DatasetInfo[]; total?: number }>("/api/reports/datasets");
  return data?.rows ?? [];
}

// ── Tiny SVG line chart (0 deps) ─────────────────────────────────────────────

interface SvgPoint {
  label: string;
  value: number | null;
}

interface SvgSeries {
  name: string;
  color: string;
  dashed?: boolean;
  points: SvgPoint[];
}

function SvgLineChart({
  series,
  height = 260,
  yFormat,
}: {
  series: SvgSeries[];
  height?: number;
  yFormat?: (v: number) => string;
}) {
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const s of series) {
    for (const p of s.points) {
      if (!seen.has(p.label)) {
        seen.add(p.label);
        labels.push(p.label);
      }
    }
  }
  const values = series
    .flatMap((s) => s.points.map((p) => p.value))
    .filter((v): v is number => typeof v === "number");
  const max = values.length > 0 ? Math.max(...values) : 1;
  const min = values.length > 0 ? Math.min(...values) : 0;
  const range = max - min || 1;
  const W = 720;
  const padL = 10;
  const padR = 10;
  const padT = 16;
  const padB = 28;
  const iw = W - padL - padR;
  const ih = height - padT - padB;
  const xOf = (label: string): number => {
    const idx = labels.indexOf(label);
    const i = idx === -1 ? 0 : idx;
    return padL + (labels.length <= 1 ? iw / 2 : (i / (labels.length - 1)) * iw);
  };
  const yOf = (v: number): number => padT + ih - ((v - min) / range) * ih;
  const fmt = yFormat ?? ((v: number) => formatNumber(v, { maximumFractionDigits: 0 }));
  const gridSteps = 4;
  const labelEvery = Math.max(1, Math.ceil(labels.length / 8));

  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      width="100%"
      role="img"
      aria-label="Line chart"
      style={{ display: "block", overflow: "visible" }}
    >
      {Array.from({ length: gridSteps + 1 }, (_, gi) => {
        const val = min + (range * gi) / gridSteps;
        const y = yOf(val);
        return (
          <g key={`grid-${gi}`}>
            <line
              x1={padL}
              y1={y}
              x2={W - padR}
              y2={y}
              stroke="var(--op-border)"
              strokeWidth={1}
              strokeDasharray="3 4"
            />
            <text x={padL + 2} y={y - 4} fontSize={10} fill="var(--op-muted)">
              {fmt(val)}
            </text>
          </g>
        );
      })}
      {labels.map((label, i) =>
        i % labelEvery === 0 ? (
          <text
            key={label}
            x={xOf(label)}
            y={height - 8}
            fontSize={10}
            fill="var(--op-muted)"
            textAnchor="middle"
          >
            {label}
          </text>
        ) : null,
      )}
      {series.map((s) => {
        const pts = s.points
          .map((p) => (p.value == null ? null : { x: xOf(p.label), y: yOf(p.value) }))
          .filter((p): p is { x: number; y: number } => p !== null);
        if (pts.length < 2) return null;
        return (
          <polyline
            key={s.name}
            points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}
            fill="none"
            stroke={s.color}
            strokeWidth={2.5}
            strokeDasharray={s.dashed ? "6 4" : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
}

function ChartLegend({ series }: { series: SvgSeries[] }) {
  return (
    <div className="op-inline op-inline--gap-md op-mt-sm" style={{ justifyContent: "center", width: "100%" }}>
      {series.map((s) => (
        <span key={s.name} className="op-inline op-inline--align-center op-inline--gap-xs op-text-xs">
          <span style={{ width: 14, height: 3, background: s.color, borderRadius: 2, display: "inline-block" }} />
          {s.name}
        </span>
      ))}
    </div>
  );
}

// ── Shared UI bits ────────────────────────────────────────────────────────────

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="op-form-field">
      <label className="op-form-field__label">{label}</label>
      {children}
    </div>
  );
}

function DateRangeInput({
  from,
  to,
  onFrom,
  onTo,
}: {
  from: string;
  to: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
}) {
  return (
    <div className="op-inline op-inline--gap-sm op-w-full">
      <input
        type="date"
        className="op-input op-flex-1"
        value={from}
        onChange={(e) => onFrom(e.target.value)}
        aria-label="From date"
      />
      <input
        type="date"
        className="op-input op-flex-1"
        value={to}
        onChange={(e) => onTo(e.target.value)}
        aria-label="To date"
      />
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "good" | "bad";
}) {
  return (
    <div className="op-section-card op-section-card--pad-md">
      <div className="op-text-xs op-text-muted">{label}</div>
      <div
        className="op-text-2xl op-font-semibold op-mt-sm"
        style={{
          color:
            tone === "good" ? "var(--op-success)" : tone === "bad" ? "var(--op-danger)" : undefined,
        }}
      >
        {value}
      </div>
      {sub && <div className="op-text-xs op-text-muted op-mt-xs">{sub}</div>}
    </div>
  );
}

function NoSnapshotState() {
  return (
    <div className="op-empty-state">
      <div className="op-empty-state__icon">
        <Database size={22} />
      </div>
      <p className="op-empty-state__title">No data yet</p>
      <p className="op-empty-state__hint">
        Run a warehouse refresh to materialize snapshots for this dataset, then re-run this analysis.
      </p>
    </div>
  );
}

// ── Result renderers ──────────────────────────────────────────────────────────

function TrendResult({ data, dimension }: { data: TrendData; dimension?: string }) {
  const d = data;
  const hasDim = !!dimension && d.points.some((p) => p[dimension!] !== undefined);
  let chartData: unknown;

  if (hasDim) {
    const byDim = new Map<string, Map<string, number>>();
    for (const p of d.points) {
      const key = String(p[dimension!] ?? "N/A");
      if (!byDim.has(key)) byDim.set(key, new Map());
      byDim.get(key)!.set(p.period, (byDim.get(key)!.get(p.period) ?? 0) + (Number(p.value) || 0));
    }
    const periods = Array.from(new Set(d.points.map((p) => p.period))).sort();
    const items: Array<Record<string, string | number>> = periods.map((period) => {
      const row: Record<string, string | number> = { label: period };
      byDim.forEach((m, dimName) => {
        row[dimName] = m.get(period) ?? 0;
      });
      return row;
    });
    const series = Array.from(byDim.keys()).map((dimName, i) => ({
      key: dimName,
      label: dimName,
      color: DIM_COLORS[i % DIM_COLORS.length],
    }));
    chartData = { items, labelKey: "label", series };
  } else {
    chartData = {
      points: d.points.map((p) => ({ label: p.period, value: Number(p.value) || 0 })),
      color: "var(--op-accent)",
      title: d.measure,
    };
  }

  return (
    <div className="op-stack op-stack--gap-md">
      <div className="op-grid op-grid--3">
        <StatCard
          label="Total"
          value={formatNumber(d.total, { maximumFractionDigits: 2 })}
          sub={`${d.measure} · ${d.granularity}`}
        />
        <StatCard label="Periods" value={formatNumber(new Set(d.points.map((p) => p.period)).size)} />
        <StatCard label="Dataset" value={d.dataset} />
      </div>
      <div className="op-section-card op-section-card--pad-md" style={{ height: 300 }}>
        <AreaChartRenderer data={chartData} isLoading={false} error={null} />
      </div>
    </div>
  );
}

function ComparisonResult({ data }: { data: ComparisonData }) {
  const d = data;
  const pct = d.deltaPct == null ? "—" : `${formatNumber(d.deltaPct, { maximumFractionDigits: 1 })}%`;
  const tone = d.deltaPct != null ? (d.deltaPct >= 0 ? "good" : "bad") : undefined;
  return (
    <div className="op-stack op-stack--gap-md">
      <div className="op-grid op-grid--4">
        <StatCard
          label="Current"
          value={formatNumber(d.current.total, { maximumFractionDigits: 2 })}
          sub={`${formatDate(d.current.from)} → ${formatDate(d.current.to)}`}
        />
        <StatCard
          label="Previous"
          value={formatNumber(d.previous.total, { maximumFractionDigits: 2 })}
          sub={`${formatDate(d.previous.from)} → ${formatDate(d.previous.to)}`}
        />
        <StatCard label="Delta" value={formatNumber(d.delta, { maximumFractionDigits: 2 })} tone={tone} />
        <StatCard label="Delta %" value={pct} tone={tone} />
      </div>
      {d.byDimension.length > 0 && (
        <div className="op-section-card op-section-card--pad-md">
          <div className="op-text-xs op-font-semibold op-text-muted op-mb-sm">BY DIMENSION</div>
          <div className="op-overflow-x-auto">
            <table className="op-table">
              <thead>
                <tr>
                  <th>Dimension</th>
                  <th>Current</th>
                  <th>Previous</th>
                  <th>Delta</th>
                  <th>Δ %</th>
                </tr>
              </thead>
              <tbody>
                {d.byDimension.map((r) => (
                  <tr key={r.dimension}>
                    <td>{r.dimension}</td>
                    <td>{formatNumber(r.current, { maximumFractionDigits: 2 })}</td>
                    <td>{formatNumber(r.previous, { maximumFractionDigits: 2 })}</td>
                    <td style={{ color: r.delta >= 0 ? "var(--op-success)" : "var(--op-danger)" }}>
                      {formatNumber(r.delta, { maximumFractionDigits: 2 })}
                    </td>
                    <td
                      style={{
                        color: (r.deltaPct ?? 0) >= 0 ? "var(--op-success)" : "var(--op-danger)",
                      }}
                    >
                      {r.deltaPct == null ? "—" : `${formatNumber(r.deltaPct, { maximumFractionDigits: 1 })}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function ForecastResult({ data }: { data: ForecastData }) {
  const d = data;
  const lastHist = d.historical[d.historical.length - 1];
  const fcStart = lastHist ? { label: lastHist.period, value: lastHist.value } : null;
  const hist: SvgPoint[] = d.historical.map((p) => ({ label: p.period, value: p.value }));
  const fc: SvgPoint[] = [
    ...(fcStart ? [fcStart] : []),
    ...d.forecast.map((p) => ({ label: p.period, value: p.value })),
  ];
  const series: SvgSeries[] = [
    { name: "Historical", color: "var(--op-accent)", points: hist },
    { name: "Forecast", color: "var(--op-warning)", dashed: true, points: fc },
  ];
  return (
    <div className="op-stack op-stack--gap-md">
      <div className="op-grid op-grid--3">
        <StatCard label="Slope" value={formatNumber(d.slope, { maximumFractionDigits: 3 })} />
        <StatCard label="Intercept" value={formatNumber(d.intercept, { maximumFractionDigits: 3 })} />
        <StatCard label="R² fit" value={formatNumber(d.rSquared, { maximumFractionDigits: 3 })} />
      </div>
      <div className="op-section-card op-section-card--pad-md">
        <SvgLineChart series={series} height={280} />
        <ChartLegend series={series} />
      </div>
    </div>
  );
}

function VarianceResult({ data }: { data: VarianceData }) {
  const d = data;
  const pct = d.variancePct == null ? "—" : `${formatNumber(d.variancePct, { maximumFractionDigits: 1 })}%`;
  return (
    <div className="op-stack op-stack--gap-md">
      <div className="op-grid op-grid--4">
        <StatCard label="Actual" value={formatNumber(d.actual, { maximumFractionDigits: 2 })} />
        <StatCard label="Target" value={formatNumber(d.target, { maximumFractionDigits: 2 })} />
        <StatCard
          label="Variance"
          value={formatNumber(d.variance, { maximumFractionDigits: 2 })}
          tone={d.variance >= 0 ? "good" : "bad"}
        />
        <div className="op-section-card op-section-card--pad-md">
          <div className="op-text-xs op-text-muted">Status</div>
          <div className="op-mt-sm">
            <span className={`op-badge ${VARIANCE_BADGE[d.status] ?? "op-badge--neutral"}`}>{d.status}</span>
          </div>
          <div className="op-text-sm op-font-semibold op-mt-sm">{pct} vs target</div>
        </div>
      </div>
      {d.byDimension.length > 0 && (
        <div className="op-section-card op-section-card--pad-md">
          <div className="op-text-xs op-font-semibold op-text-muted op-mb-sm">BY DIMENSION</div>
          <div className="op-overflow-x-auto">
            <table className="op-table">
              <thead>
                <tr>
                  <th>Dimension</th>
                  <th>Actual</th>
                  <th>Target</th>
                  <th>Variance</th>
                  <th>%</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {d.byDimension.map((r) => (
                  <tr key={r.dimension}>
                    <td>{r.dimension}</td>
                    <td>{formatNumber(r.actual, { maximumFractionDigits: 2 })}</td>
                    <td>{formatNumber(r.target, { maximumFractionDigits: 2 })}</td>
                    <td style={{ color: r.variance >= 0 ? "var(--op-success)" : "var(--op-danger)" }}>
                      {formatNumber(r.variance, { maximumFractionDigits: 2 })}
                    </td>
                    <td>
                      {r.variancePct == null
                        ? "—"
                        : `${formatNumber(r.variancePct, { maximumFractionDigits: 1 })}%`}
                    </td>
                    <td>
                      <span className={`op-badge ${VARIANCE_BADGE[r.status] ?? "op-badge--neutral"}`}>
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function CohortResult({ data }: { data: CohortData }) {
  const d = data;
  const maxOffset = d.cohorts.reduce((acc, c) => {
    const m = c.periods.reduce((a, p) => Math.max(a, p.offset), 0);
    return Math.max(acc, m);
  }, 0);
  const offsets = Array.from({ length: maxOffset + 1 }, (_, i) => i);
  return (
    <div className="op-section-card op-section-card--pad-md">
      <div className="op-overflow-x-auto">
        <table className="op-table">
          <thead>
            <tr>
              <th>Cohort</th>
              <th>Size</th>
              {offsets.map((o) => (
                <th key={o}>M{o}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {d.cohorts.map((c) => (
              <tr key={c.cohort}>
                <td className="op-whitespace-nowrap">{c.cohort}</td>
                <td>{formatNumber(c.total)}</td>
                {offsets.map((o) => {
                  const p = c.periods.find((x) => x.offset === o);
                  return (
                    <td
                      key={o}
                      style={{ position: "relative", minWidth: 64, textAlign: "center" }}
                      title={p ? `${p.count} / ${c.total}` : undefined}
                    >
                      {p ? (
                        <>
                          <div
                            style={{
                              position: "absolute",
                              inset: 0,
                              background: "var(--op-accent)",
                              opacity: Math.min(0.9, Math.max(0.04, p.retentionPct / 100)),
                            }}
                          />
                          <span style={{ position: "relative" }}>
                            {formatNumber(p.retentionPct, { maximumFractionDigits: 1 })}%
                          </span>
                        </>
                      ) : (
                        <span className="op-text-muted">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function FunnelResult({ data }: { data: FunnelData }) {
  const d = data;
  return (
    <div className="op-section-card op-section-card--pad-md op-stack op-stack--gap-md">
      {d.steps.map((s, i) => (
        <div key={s.step} className="op-stack op-stack--gap-xs">
          <div className="op-inline op-inline--justify-between op-text-sm">
            <span className="op-font-semibold">
              {i + 1}. {s.step}
            </span>
            <span>
              {formatNumber(s.count, { maximumFractionDigits: 0 })} ·{" "}
              {formatNumber(s.conversionPct, { maximumFractionDigits: 1 })}%
            </span>
          </div>
          <div style={{ width: "100%", background: "var(--op-bg)", borderRadius: 6, height: 28 }}>
            <div
              style={{
                width: `${Math.max(0, Math.min(100, s.conversionPct))}%`,
                height: "100%",
                background: "var(--op-accent)",
                borderRadius: 6,
                opacity: 0.55 + 0.45 * Math.max(0, Math.min(1, s.conversionPct / 100)),
              }}
            />
          </div>
          {i > 0 && s.dropoffPct != null && (
            <div className="op-text-xs op-text-muted">
              Dropoff vs previous: {formatNumber(s.dropoffPct, { maximumFractionDigits: 1 })}%
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function SegmentationResult({ data }: { data: SegmentationData }) {
  const d = data;
  return (
    <div className="op-grid op-grid--2" style={{ alignItems: "start" }}>
      <div className="op-section-card op-section-card--pad-md" style={{ height: 320 }}>
        <DonutRenderer
          data={{
            segments: d.segments.map((s) => ({ label: s.segment, value: s.value })),
            centerLabel: "Total",
            centerValue: formatNumber(d.total, { maximumFractionDigits: 0 }),
          }}
          isLoading={false}
          error={null}
        />
      </div>
      <div className="op-section-card op-section-card--pad-md">
        <div className="op-overflow-x-auto">
          <table className="op-table">
            <thead>
              <tr>
                <th>Segment</th>
                <th>Value</th>
                <th>Share</th>
              </tr>
            </thead>
            <tbody>
              {d.segments.map((s) => (
                <tr key={s.segment}>
                  <td>{s.segment}</td>
                  <td>{formatNumber(s.value, { maximumFractionDigits: 2 })}</td>
                  <td>{formatNumber(s.sharePct, { maximumFractionDigits: 1 })}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function CrossModuleResult({ data }: { data: CrossData }) {
  const d = data;
  const aLabel = d.measures[0] ?? "A";
  const bLabel = d.measures[1] ?? "B";
  const items: Array<Record<string, string | number>> = d.series.map((s) => ({
    label: s.period,
    [aLabel]: s.a,
    [bLabel]: s.b,
  }));
  const series: Array<{ key: string; label: string; color: string }> = [
    { key: aLabel, label: aLabel, color: "var(--op-accent)" },
    { key: bLabel, label: bLabel, color: "var(--op-warning)" },
  ];
  const ratioPoints: SvgPoint[] = d.series
    .filter((s) => s.ratio != null)
    .map((s) => ({ label: s.period, value: s.ratio! }));
  return (
    <div className="op-stack op-stack--gap-md">
      <div className="op-grid op-grid--2">
        <StatCard
          label={aLabel}
          value={formatNumber(d.totals.a, { maximumFractionDigits: 2 })}
          sub={d.datasets[0]}
        />
        <StatCard
          label={bLabel}
          value={formatNumber(d.totals.b, { maximumFractionDigits: 2 })}
          sub={d.datasets[1]}
        />
      </div>
      <div className="op-section-card op-section-card--pad-md" style={{ height: 300 }}>
        <AreaChartRenderer data={{ items, labelKey: "label", series }} isLoading={false} error={null} />
      </div>
      {ratioPoints.length >= 2 && (
        <div className="op-section-card op-section-card--pad-md">
          <div className="op-text-xs op-font-semibold op-text-muted op-mb-sm">{aLabel} / {bLabel} RATIO</div>
          <SvgLineChart
            series={[{ name: "Ratio", color: "var(--op-chart-3)", points: ratioPoints }]}
            height={170}
            yFormat={(v) => formatNumber(v, { maximumFractionDigits: 2 })}
          />
        </div>
      )}
    </div>
  );
}

function ResultView({
  result,
}: {
  result: { type: AnalysisType; params: Record<string, unknown>; data: unknown };
}) {
  switch (result.type) {
    case "trend":
      return (
        <TrendResult
          data={result.data as TrendData}
          dimension={typeof result.params.dimension === "string" ? result.params.dimension : undefined}
        />
      );
    case "comparison":
      return <ComparisonResult data={result.data as ComparisonData} />;
    case "forecast":
      return <ForecastResult data={result.data as ForecastData} />;
    case "variance":
      return <VarianceResult data={result.data as VarianceData} />;
    case "cohort":
      return <CohortResult data={result.data as CohortData} />;
    case "funnel":
      return <FunnelResult data={result.data as FunnelData} />;
    case "segmentation":
      return <SegmentationResult data={result.data as SegmentationData} />;
    case "cross":
      return <CrossModuleResult data={result.data as CrossData} />;
    default:
      return null;
  }
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AnalyticsStudio() {
  const { t } = useTranslation();

  const [type, setType] = useState<AnalysisType>("trend");
  const [dataset, setDataset] = useState("");
  const [measure, setMeasure] = useState("");
  const [dimension, setDimension] = useState("");
  const [granularity, setGranularity] = useState("month");
  const [from, setFrom] = useState(() => defaultRange(365).from);
  const [to, setTo] = useState(() => defaultRange(365).to);
  const [target, setTarget] = useState("100000");
  const [periods, setPeriods] = useState("6");
  const [cohortField, setCohortField] = useState("");
  const [periodField, setPeriodField] = useState("");
  const [steps, setSteps] = useState("");
  const [stepField, setStepField] = useState("");
  const [segmentField, setSegmentField] = useState("");
  const [topN, setTopN] = useState("10");
  const [datasetA, setDatasetA] = useState("");
  const [measureA, setMeasureA] = useState("");
  const [datasetB, setDatasetB] = useState("");
  const [measureB, setMeasureB] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<{ type: AnalysisType; params: Record<string, unknown> } | null>(null);

  const { data: datasets, isLoading: datasetsLoading } = useQuery({
    queryKey: ["reports", "datasets"],
    queryFn: fetchDatasets,
  });

  const allDatasets = datasets ?? [];
  const firstDataset = allDatasets[0]?.code ?? "";
  const secondDataset = allDatasets[Math.min(1, allDatasets.length - 1)]?.code ?? "";

  const effectiveDataset = dataset || firstDataset;
  const effectiveDatasetA = datasetA || firstDataset;
  const effectiveDatasetB = datasetB || secondDataset;

  const selectedDataset = allDatasets.find((d) => d.code === effectiveDataset);
  const schemaDim = (selectedDataset?.schema_def ?? []).filter((f) => f.type === "dimension");
  const schemaMeasures = (selectedDataset?.schema_def ?? []).filter((f) => f.type === "measure");
  const schemaDates = (selectedDataset?.schema_def ?? []).filter((f) => f.type === "date");
  const allDimensionish = [...schemaDim, ...schemaDates];

  const effectiveMeasure = measure || schemaMeasures[0]?.name || "";
  const effectiveMeasureA =
    measureA ||
    allDatasets.find((d) => d.code === effectiveDatasetA)?.schema_def.find((f) => f.type === "measure")?.name ||
    "";
  const effectiveMeasureB =
    measureB ||
    allDatasets.find((d) => d.code === effectiveDatasetB)?.schema_def.find((f) => f.type === "measure")?.name ||
    "";

  const runMutation = useMutation({
    mutationFn: (req: { route: string; params: Record<string, unknown> }) =>
      api.get(req.route, { params: req.params }).then((r) => r.data),
  });

  function selectType(next: AnalysisType) {
    setType(next);
    setClientError(null);
    runMutation.reset();
    setLastRun(null);
  }

  function validateQuery(): string | null {
    if (type === "cross") {
      if (!effectiveDatasetA || !effectiveDatasetB) return "Select dataset A and dataset B.";
      if (!effectiveMeasureA || !effectiveMeasureB) return "Select a measure for each dataset.";
      return null;
    }
    if (!effectiveDataset) return "Select a dataset.";
    if (["trend", "comparison", "forecast", "variance", "segmentation"].includes(type) && !effectiveMeasure) {
      return "Select a measure.";
    }
    if (type === "variance" && (target === "" || Number.isNaN(Number(target)))) {
      return "Enter a valid target.";
    }
    if (type === "forecast") {
      const n = Number(periods);
      if (Number.isNaN(n) || n < 1 || n > 24) return "Forecast periods must be between 1 and 24.";
    }
    if (type === "cohort" && !cohortField) return "Select a cohort field.";
    if (type === "funnel") {
      const count = steps.split(",").map((s) => s.trim()).filter(Boolean).length;
      if (count < 2) return "Enter at least 2 comma-separated funnel steps.";
    }
    if (type === "segmentation" && !segmentField) return "Select a segment field.";
    return null;
  }

  function buildParams(): { route: string; params: Record<string, unknown> } {
    const p: Record<string, unknown> = {};
    switch (type) {
      case "trend":
        setParam(p, "dataset", effectiveDataset);
        setParam(p, "measure", effectiveMeasure);
        setParam(p, "granularity", granularity);
        setParam(p, "dimension", dimension);
        setParam(p, "from", from);
        setParam(p, "to", to);
        return { route: "/api/reports/analytics/trend", params: p };
      case "comparison":
        setParam(p, "dataset", effectiveDataset);
        setParam(p, "measure", effectiveMeasure);
        setParam(p, "dimension", dimension);
        setParam(p, "from", from);
        setParam(p, "to", to);
        return { route: "/api/reports/analytics/comparison", params: p };
      case "forecast":
        setParam(p, "dataset", effectiveDataset);
        setParam(p, "measure", effectiveMeasure);
        setParam(p, "periods", periods);
        setParam(p, "from", from);
        setParam(p, "to", to);
        return { route: "/api/reports/analytics/forecast", params: p };
      case "variance":
        setParam(p, "dataset", effectiveDataset);
        setParam(p, "measure", effectiveMeasure);
        setParam(p, "target", target);
        setParam(p, "dimension", dimension);
        setParam(p, "from", from);
        setParam(p, "to", to);
        return { route: "/api/reports/analytics/variance", params: p };
      case "cohort":
        setParam(p, "dataset", effectiveDataset);
        setParam(p, "cohortField", cohortField);
        setParam(p, "periodField", periodField);
        setParam(p, "from", from);
        setParam(p, "to", to);
        return { route: "/api/reports/analytics/cohort", params: p };
      case "funnel":
        setParam(p, "dataset", effectiveDataset);
        setParam(p, "steps", steps);
        setParam(p, "stepField", stepField);
        setParam(p, "from", from);
        setParam(p, "to", to);
        return { route: "/api/reports/analytics/funnel", params: p };
      case "segmentation":
        setParam(p, "dataset", effectiveDataset);
        setParam(p, "segmentField", segmentField);
        setParam(p, "measure", effectiveMeasure);
        setParam(p, "topN", topN);
        setParam(p, "from", from);
        setParam(p, "to", to);
        return { route: "/api/reports/analytics/segmentation", params: p };
      case "cross":
        setParam(p, "a_dataset", effectiveDatasetA);
        setParam(p, "a_measure", effectiveMeasureA);
        setParam(p, "b_dataset", effectiveDatasetB);
        setParam(p, "b_measure", effectiveMeasureB);
        setParam(p, "from", from);
        setParam(p, "to", to);
        return { route: "/api/reports/analytics/cross-module", params: p };
      default:
        return { route: "", params: p };
    }
  }

  function handleRun() {
    const err = validateQuery();
    if (err) {
      setClientError(err);
      return;
    }
    setClientError(null);
    const { route, params } = buildParams();
    setLastRun({ type, params });
    runMutation.mutate({ route, params });
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-header__title">{t("reports.analyticsStudio", "Analytics Studio")}</h1>
          <p className="op-page-header__sub">
            {t("reports.analyticsStudioSub", "Statistical analytics over the BI warehouse snapshots")}
          </p>
        </div>
      </div>

      <div className="op-section-card op-section-card--pad-md op-mb-lg">
        <div className="op-tabs">
          {ANALYSIS_TYPES.map((a) => (
            <button
              key={a.key}
              type="button"
              className={`op-tab ${type === a.key ? "op-tab--active" : ""}`}
              onClick={() => selectType(a.key)}
            >
              {a.label}
            </button>
          ))}
        </div>

        {datasetsLoading ? (
          <div className="op-spinner op-spinner--md op-mx-auto op-my-lg" />
        ) : (
          <div className="op-mt-md op-stack op-stack--gap-md">
            {type !== "cross" && (
              <div className="op-grid op-grid--2">
                <Field label="Dataset">
                  <select
                    className="op-select"
                    value={effectiveDataset}
                    onChange={(e) => setDataset(e.target.value)}
                  >
                    <option value="">Select dataset…</option>
                    {(datasets ?? []).map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.name} ({d.module})
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="op-form-field">
                  <label className="op-form-field__label">Available columns</label>
                  {selectedDataset ? (
                    <div className="op-stack op-stack--gap-xs">
                      <div className="op-inline op-inline--wrap op-inline--gap-xs">
                        {schemaDim.map((f) => (
                          <span key={f.name} className="op-badge op-badge--neutral" title="dimension">
                            {f.name}
                          </span>
                        ))}
                      </div>
                      <div className="op-inline op-inline--wrap op-inline--gap-xs">
                        {schemaMeasures.map((f) => (
                          <span key={f.name} className="op-badge op-badge--info" title="measure">
                            {f.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <span className="op-text-sm op-text-muted">Pick a dataset to see its columns</span>
                  )}
                </div>
              </div>
            )}

            <div className="op-grid op-grid--2">
              {type === "trend" && (
                <>
                  <Field label="Measure">
                    <select className="op-select" value={effectiveMeasure} onChange={(e) => setMeasure(e.target.value)}>
                      <option value="">Select measure…</option>
                      {schemaMeasures.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Granularity">
                    <select
                      className="op-select"
                      value={granularity}
                      onChange={(e) => setGranularity(e.target.value)}
                    >
                      {GRANULARITIES.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Dimension (optional)">
                    <select
                      className="op-select"
                      value={dimension}
                      onChange={(e) => setDimension(e.target.value)}
                    >
                      <option value="">None</option>
                      {schemaDim.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Date range">
                    <DateRangeInput from={from} to={to} onFrom={setFrom} onTo={setTo} />
                  </Field>
                </>
              )}

              {type === "comparison" && (
                <>
                  <Field label="Measure">
                    <select className="op-select" value={effectiveMeasure} onChange={(e) => setMeasure(e.target.value)}>
                      <option value="">Select measure…</option>
                      {schemaMeasures.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Dimension (optional)">
                    <select
                      className="op-select"
                      value={dimension}
                      onChange={(e) => setDimension(e.target.value)}
                    >
                      <option value="">None</option>
                      {schemaDim.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Date range">
                    <DateRangeInput from={from} to={to} onFrom={setFrom} onTo={setTo} />
                  </Field>
                </>
              )}

              {type === "forecast" && (
                <>
                  <Field label="Measure">
                    <select className="op-select" value={effectiveMeasure} onChange={(e) => setMeasure(e.target.value)}>
                      <option value="">Select measure…</option>
                      {schemaMeasures.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Periods to forecast (1–24)">
                    <input
                      type="number"
                      className="op-input"
                      value={periods}
                      min={1}
                      max={24}
                      onChange={(e) => setPeriods(e.target.value)}
                    />
                  </Field>
                  <Field label="Date range">
                    <DateRangeInput from={from} to={to} onFrom={setFrom} onTo={setTo} />
                  </Field>
                </>
              )}

              {type === "variance" && (
                <>
                  <Field label="Measure">
                    <select className="op-select" value={effectiveMeasure} onChange={(e) => setMeasure(e.target.value)}>
                      <option value="">Select measure…</option>
                      {schemaMeasures.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Target">
                    <input
                      type="number"
                      className="op-input"
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                    />
                  </Field>
                  <Field label="Dimension (optional)">
                    <select
                      className="op-select"
                      value={dimension}
                      onChange={(e) => setDimension(e.target.value)}
                    >
                      <option value="">None</option>
                      {schemaDim.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Date range">
                    <DateRangeInput from={from} to={to} onFrom={setFrom} onTo={setTo} />
                  </Field>
                </>
              )}

              {type === "cohort" && (
                <>
                  <Field label="Cohort field">
                    <select
                      className="op-select"
                      value={cohortField}
                      onChange={(e) => setCohortField(e.target.value)}
                    >
                      <option value="">Select cohort field…</option>
                      {allDimensionish.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Period field (optional)">
                    <select
                      className="op-select"
                      value={periodField}
                      onChange={(e) => setPeriodField(e.target.value)}
                    >
                      <option value="">None</option>
                      {allDimensionish.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Date range">
                    <DateRangeInput from={from} to={to} onFrom={setFrom} onTo={setTo} />
                  </Field>
                </>
              )}

              {type === "funnel" && (
                <>
                  <Field label="Steps (comma-separated)">
                    <input
                      className="op-input"
                      value={steps}
                      onChange={(e) => setSteps(e.target.value)}
                      placeholder="e.g. lead,qualified,customer"
                    />
                  </Field>
                  <Field label="Step field (optional)">
                    <select
                      className="op-select"
                      value={stepField}
                      onChange={(e) => setStepField(e.target.value)}
                    >
                      <option value="">Auto-detect</option>
                      {schemaDim.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Date range">
                    <DateRangeInput from={from} to={to} onFrom={setFrom} onTo={setTo} />
                  </Field>
                </>
              )}

              {type === "segmentation" && (
                <>
                  <Field label="Segment field">
                    <select
                      className="op-select"
                      value={segmentField}
                      onChange={(e) => setSegmentField(e.target.value)}
                    >
                      <option value="">Select segment field…</option>
                      {schemaDim.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Measure">
                    <select className="op-select" value={effectiveMeasure} onChange={(e) => setMeasure(e.target.value)}>
                      <option value="">Select measure…</option>
                      {schemaMeasures.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Top N">
                    <input
                      type="number"
                      className="op-input"
                      value={topN}
                      min={1}
                      max={50}
                      onChange={(e) => setTopN(e.target.value)}
                    />
                  </Field>
                  <Field label="Date range">
                    <DateRangeInput from={from} to={to} onFrom={setFrom} onTo={setTo} />
                  </Field>
                </>
              )}

              {type === "cross" && (
                <>
                  <Field label="Dataset A">
                    <select
                      className="op-select"
                      value={effectiveDatasetA}
                      onChange={(e) => setDatasetA(e.target.value)}
                    >
                      <option value="">Select dataset A…</option>
                      {(datasets ?? []).map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.name} ({d.module})
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Measure A">
                    <select
                      className="op-select"
                      value={effectiveMeasureA}
                      onChange={(e) => setMeasureA(e.target.value)}
                    >
                      <option value="">Select measure A…</option>
                      {(datasets ?? [])
                        .find((d) => d.code === datasetA)
                        ?.schema_def.filter((f) => f.type === "measure")
                        .map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field label="Dataset B">
                    <select
                      className="op-select"
                      value={effectiveDatasetB}
                      onChange={(e) => setDatasetB(e.target.value)}
                    >
                      <option value="">Select dataset B…</option>
                      {(datasets ?? []).map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.name} ({d.module})
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Measure B">
                    <select
                      className="op-select"
                      value={effectiveMeasureB}
                      onChange={(e) => setMeasureB(e.target.value)}
                    >
                      <option value="">Select measure B…</option>
                      {(datasets ?? [])
                        .find((d) => d.code === datasetB)
                        ?.schema_def.filter((f) => f.type === "measure")
                        .map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field label="Date range">
                    <DateRangeInput from={from} to={to} onFrom={setFrom} onTo={setTo} />
                  </Field>
                </>
              )}
            </div>

            <div className="op-form-actions op-form-actions--right">
              <button
                type="button"
                className="op-btn op-btn--primary"
                onClick={handleRun}
                disabled={runMutation.isPending}
              >
                {runMutation.isPending ? "Running…" : "▶ Run"}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="op-stack op-stack--gap-md">
        {clientError && <div className="op-alert op-alert--danger op-text-sm">{clientError}</div>}
        {runMutation.isPending && <div className="op-spinner op-spinner--lg op-mx-auto op-my-3xl" />}
        {runMutation.isError && !runMutation.isPending && (
          isNoSnapshot(runMutation.error) ? (
            <NoSnapshotState />
          ) : (
            <div className="op-alert op-alert--danger op-text-sm">
              {(runMutation.error as Error).message}
            </div>
          )
        )}
        {runMutation.data && !runMutation.isPending && !runMutation.isError && lastRun && (
          <ResultView result={{ type: lastRun.type, params: lastRun.params, data: runMutation.data }} />
        )}
        {!runMutation.data && !runMutation.isPending && !runMutation.isError && !clientError && (
          <div className="op-empty-state">
            <div className="op-empty-state__icon">
              <BarChart3 size={22} />
            </div>
            <p className="op-empty-state__title">No analysis yet</p>
            <p className="op-empty-state__hint">Configure a query above and click Run.</p>
          </div>
        )}
      </div>
    </div>
  );
}

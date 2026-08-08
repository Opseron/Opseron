import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Brain,
  Check,
  Database,
  ListChecks,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import api from "@shared/lib/apiClient";
import { formatNumber, formatDate } from "@shared/src/lib/formatters";

// ── Types ─────────────────────────────────────────────────────────────────────

type InsightType = "prediction" | "anomaly" | "recommendation";
type InsightStatus = "open" | "approved" | "dismissed";

interface BiInsight {
  id: string;
  insightType: InsightType;
  subject: string;
  title: string;
  summary: string;
  payload: Record<string, unknown> | null;
  explanation: Record<string, unknown> | null;
  status: InsightStatus;
  approvedById: string | null;
  approvedAt: string | null;
  generatedAt: string | null;
}

interface InsightsSummary {
  counts: { prediction: number; anomaly: number; recommendation: number };
  byStatus: { open: number; approved: number; dismissed: number };
  recent: Array<Record<string, unknown>>;
}

interface AnomalyPoint {
  period: string;
  value: number;
  zScore: number;
  iqrFlagged: boolean;
  direction: string;
}

interface AnomalyResult {
  points: AnomalyPoint[];
  anomaliesFound: number;
  created: number;
  updated: number;
}

interface RecommendationRow {
  subject: string;
  title: string;
  summary: string;
  payload: { suggestedActions?: string[] } & Record<string, unknown>;
  confidence: number;
}

interface RecommendationsResult {
  recommendations: RecommendationRow[];
  created: number;
}

interface DatasetInfo {
  id: string;
  code: string;
  name: string;
  module: string;
  schema_def: Array<{ name: string; type: string }>;
}

const FORECAST_SUBJECTS = [
  "revenue",
  "sales",
  "opportunities",
  "churn",
  "demand",
  "inventory",
  "cashflow",
  "workforce",
  "manufacturing",
];

const HORIZONS = ["month", "quarter", "week"];

const TYPE_BADGE: Record<InsightType, string> = {
  prediction: "op-badge--info",
  anomaly: "op-badge--warning",
  recommendation: "op-badge--success",
};

const STATUS_BADGE: Record<InsightStatus, string> = {
  open: "op-badge--neutral",
  approved: "op-badge--success",
  dismissed: "op-badge--neutral",
};

function isNoSnapshot(error: unknown): boolean {
  const e = error as { response?: { status?: number } } | null;
  return e?.response?.status === 409;
}

function parseJsonValue(value: unknown): Record<string, unknown> | null {
  if (value == null) return null;
  if (typeof value === "object") return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return null;
}

function normalizeInsight(r: Record<string, unknown>): BiInsight {
  const typeRaw = (r["insightType"] ?? r["insight_type"] ?? "recommendation") as InsightType;
  const statusRaw = (r["status"] ?? "open") as InsightStatus;
  return {
    id: String(r["id"] ?? ""),
    insightType: ["prediction", "anomaly", "recommendation"].includes(typeRaw) ? typeRaw : "recommendation",
    subject: String(r["subject"] ?? ""),
    title: String(r["title"] ?? ""),
    summary: String(r["summary"] ?? ""),
    payload: parseJsonValue(r["payload"]),
    explanation: parseJsonValue(r["explanation"]),
    status: ["open", "approved", "dismissed"].includes(statusRaw) ? statusRaw : "open",
    approvedById: (r["approvedById"] ?? r["approved_by_id"] ?? null) as string | null,
    approvedAt: (r["approvedAt"] ?? r["approved_at"] ?? null) as string | null,
    generatedAt: (r["generatedAt"] ?? r["generated_at"] ?? null) as string | null,
  };
}

async function fetchInsights(params: Record<string, string | number | undefined>): Promise<BiInsight[]> {
  const { data } = await api.get<{ rows?: Array<Record<string, unknown>>; total?: number }>(
    "/api/reports/insights",
    { params },
  );
  return (data?.rows ?? []).map(normalizeInsight);
}

async function fetchSummary(): Promise<InsightsSummary> {
  const { data } = await api.get<InsightsSummary>("/api/reports/insights/summary");
  return data;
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
  height = 240,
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

function NoSnapshotState() {
  return (
    <div className="op-empty-state">
      <div className="op-empty-state__icon">
        <Database size={22} />
      </div>
      <p className="op-empty-state__title">No data yet</p>
      <p className="op-empty-state__hint">
        Run a warehouse refresh to materialize snapshots for this dataset, then try again.
      </p>
    </div>
  );
}

function ConfidenceMeter({ confidence }: { confidence: number | null }) {
  if (confidence == null) return null;
  const pct = Math.max(0, Math.min(100, Math.round(confidence * 100)));
  return (
    <div className="op-stack op-stack--gap-xs">
      <div className="op-inline op-inline--justify-between op-text-xs">
        <span className="op-text-muted">Confidence</span>
        <span>{pct}%</span>
      </div>
      <div style={{ width: "100%", height: 8, background: "var(--op-bg)", borderRadius: 999 }}>
        <div
          style={{
            width: `${pct}%`,
            height: "100%",
            background: "var(--op-accent)",
            borderRadius: 999,
          }}
        />
      </div>
    </div>
  );
}

// ── Insight card ─────────────────────────────────────────────────────────────

function InsightCard({
  insight,
  expanded,
  onToggle,
  onApprove,
  onDismiss,
  onDelete,
  busy,
}: {
  insight: BiInsight;
  expanded: boolean;
  onToggle: () => void;
  onApprove: () => void;
  onDismiss: () => void;
  onDelete: () => void;
  busy: boolean;
}) {
  const payload = insight.payload ?? {};
  const confidence = typeof payload["confidence"] === "number" ? (payload["confidence"] as number) : null;
  return (
    <div className="op-section-card op-section-card--pad-md op-stack op-stack--gap-sm">
      <div className="op-inline op-inline--justify-between op-inline--align-start">
        <div className="op-inline op-inline--align-center op-inline--gap-sm op-flex-wrap">
          <span className={`op-badge ${TYPE_BADGE[insight.insightType] ?? "op-badge--neutral"}`}>
            {insight.insightType}
          </span>
          {insight.subject && <span className="op-badge op-badge--neutral">{insight.subject}</span>}
          <span className={`op-badge ${STATUS_BADGE[insight.status] ?? "op-badge--neutral"}`}>
            {insight.status}
          </span>
        </div>
        <span className="op-text-xs op-text-muted op-whitespace-nowrap">
          {insight.generatedAt ? formatDate(insight.generatedAt) : "—"}
        </span>
      </div>

      <div>
        <h3 className="op-text-base op-font-semibold op-m-0">{insight.title}</h3>
        <p className="op-text-sm op-text-muted op-mt-xs op-m-0">{insight.summary}</p>
      </div>

      {confidence != null && <ConfidenceMeter confidence={confidence} />}

      <div className="op-inline op-inline--wrap op-inline--gap-sm">
        {insight.status !== "approved" && (
          <button
            type="button"
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={onApprove}
            disabled={busy}
            title="Approve this insight"
          >
            <Check size={14} /> Approve
          </button>
        )}
        {insight.status !== "dismissed" && (
          <button
            type="button"
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={onDismiss}
            disabled={busy}
            title="Dismiss this insight"
          >
            <X size={14} /> Dismiss
          </button>
        )}
        <button
          type="button"
          className="op-btn op-btn--ghost op-btn--sm op-btn--danger"
          onClick={onDelete}
          disabled={busy}
          title="Delete this insight"
        >
          <Trash2 size={14} /> Delete
        </button>
        <button
          type="button"
          className="op-btn op-btn--ghost op-btn--sm"
          onClick={onToggle}
          aria-expanded={expanded}
        >
          {expanded ? "Hide details" : "Details"}
        </button>
      </div>

      {expanded && (
        <div className="op-stack op-stack--gap-sm op-border-t op-border-light op-pt-md">
          {insight.approvedById && (
            <div className="op-text-xs op-text-muted">
              Approved {insight.approvedAt ? formatDate(insight.approvedAt) : ""} by {insight.approvedById}
            </div>
          )}
          <div className="op-grid op-grid--2">
            <div>
              <div className="op-text-xs op-font-semibold op-text-muted op-mb-xs">PAYLOAD</div>
              <pre className="op-text-xs op-input--mono op-m-0" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                {JSON.stringify(insight.payload ?? {}, null, 2)}
              </pre>
            </div>
            <div>
              <div className="op-text-xs op-font-semibold op-text-muted op-mb-xs">EXPLANATION</div>
              <pre className="op-text-xs op-input--mono op-m-0" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                {JSON.stringify(insight.explanation ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AiInsights() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  // Filters
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Forecast form
  const [subject, setSubject] = useState("revenue");
  const [periods, setPeriods] = useState("6");
  const [horizon, setHorizon] = useState("month");

  // Anomaly form
  const [anomalyDataset, setAnomalyDataset] = useState("");
  const [windowDays, setWindowDays] = useState("90");
  const [threshold, setThreshold] = useState("3");

  // Recommendations form
  const [recSubject, setRecSubject] = useState("");

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["reports", "insights"] });
    qc.invalidateQueries({ queryKey: ["reports", "insights", "summary"] });
  };

  const { data: datasets } = useQuery({
    queryKey: ["reports", "datasets"],
    queryFn: fetchDatasets,
  });

  const { data: summary } = useQuery({
    queryKey: ["reports", "insights", "summary"],
    queryFn: fetchSummary,
  });

  const { data: insights, isLoading, isError, error } = useQuery({
    queryKey: ["reports", "insights", typeFilter, statusFilter],
    queryFn: () =>
      fetchInsights({
        type: typeFilter || undefined,
        status: statusFilter || undefined,
        limit: 100,
      }),
  });

  const forecastMutation = useMutation({
    mutationFn: (body: { subject: string; periods: number; horizon: string }) =>
      api.post<Record<string, unknown>>("/api/reports/insights/forecast", body).then((r) => r.data),
    onSuccess: invalidateAll,
  });

  const anomalyMutation = useMutation({
    mutationFn: (body: { dataset?: string; window: number; zScoreThreshold: number }) =>
      api.post<AnomalyResult>("/api/reports/insights/anomaly", body).then((r) => r.data),
    onSuccess: invalidateAll,
  });

  const recsMutation = useMutation({
    mutationFn: (body: { subject?: string }) =>
      api.post<RecommendationsResult>("/api/reports/insights/recommendations", body).then((r) => r.data),
    onSuccess: invalidateAll,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "dismissed" }) =>
      api.patch(`/api/reports/insights/${id}/status`, { status }).then((r) => r.data),
    onSuccess: invalidateAll,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/reports/insights/${id}`).then((r) => r.data),
    onSuccess: invalidateAll,
  });

  function handleForecast() {
    forecastMutation.mutate({
      subject,
      periods: Math.min(12, Math.max(1, Number(periods) || 6)),
      horizon,
    });
  }

  function handleAnomaly() {
    anomalyMutation.mutate({
      dataset: anomalyDataset || undefined,
      window: Math.min(365, Math.max(1, Number(windowDays) || 90)),
      zScoreThreshold: Math.min(6, Math.max(1, Number(threshold) || 3)),
    });
  }

  function handleRecommendations() {
    recsMutation.mutate({ subject: recSubject || undefined });
  }

  function confirmDelete(id: string) {
    if (window.confirm("Delete this insight? This cannot be undone.")) {
      deleteMutation.mutate(id);
    }
  }

  // Generated forecast result
  const createdInsight = forecastMutation.data ? normalizeInsight(forecastMutation.data) : null;
  const fcPayload = createdInsight?.payload ?? {};
  const fcSeries = Array.isArray(fcPayload["series"])
    ? (fcPayload["series"] as Array<{ period: string; actual?: number; forecast?: number }>)
    : [];
  const fcActual: SvgPoint[] = fcSeries
    .filter((s) => typeof s.actual === "number")
    .map((s) => ({ label: s.period, value: s.actual! }));
  const fcForecastRaw: SvgPoint[] = fcSeries
    .filter((s) => typeof s.forecast === "number")
    .map((s) => ({ label: s.period, value: s.forecast! }));
  const lastActual = fcActual[fcActual.length - 1];
  const fcForecast: SvgPoint[] = [
    ...(lastActual && fcForecastRaw.length ? [lastActual] : []),
    ...fcForecastRaw,
  ];
  const fcChartSeries: SvgSeries[] = [
    { name: "Actual", color: "var(--op-accent)", points: fcActual },
    { name: "Forecast", color: "var(--op-warning)", dashed: true, points: fcForecast },
  ];
  const fcConfidence =
    typeof fcPayload["confidence"] === "number" ? (fcPayload["confidence"] as number) : null;

  const anomalyResult = anomalyMutation.data;
  const recsResult = recsMutation.data;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-header__title">{t("reports.aiInsights", "AI Insights")}</h1>
          <p className="op-page-header__sub">
            {t("reports.aiInsightsSub", "Forecasts, anomaly detection and recommendations from the BI warehouse")}
          </p>
        </div>
      </div>

      {/* Summary header */}
      <div className="op-section-card op-section-card--pad-md op-mb-lg">
        <div className="op-text-xs op-font-semibold op-text-muted op-mb-sm">SUMMARY</div>
        {summary ? (
          <div className="op-grid op-grid--4">
            <div className="op-stack op-stack--gap-xs">
              <div className="op-inline op-inline--align-center op-inline--gap-sm">
                <Brain size={15} />
                <span className="op-badge op-badge--info">Prediction</span>
              </div>
              <div className="op-text-2xl op-font-semibold">{formatNumber(summary.counts.prediction)}</div>
            </div>
            <div className="op-stack op-stack--gap-xs">
              <div className="op-inline op-inline--align-center op-inline--gap-sm">
                <AlertTriangle size={15} />
                <span className="op-badge op-badge--warning">Anomaly</span>
              </div>
              <div className="op-text-2xl op-font-semibold">{formatNumber(summary.counts.anomaly)}</div>
            </div>
            <div className="op-stack op-stack--gap-xs">
              <div className="op-inline op-inline--align-center op-inline--gap-sm">
                <ListChecks size={15} />
                <span className="op-badge op-badge--success">Recommendation</span>
              </div>
              <div className="op-text-2xl op-font-semibold">{formatNumber(summary.counts.recommendation)}</div>
            </div>
            <div className="op-stack op-stack--gap-xs">
              <div className="op-inline op-inline--align-center op-inline--gap-sm op-flex-wrap">
                <span className="op-badge op-badge--neutral">open {formatNumber(summary.byStatus.open)}</span>
                <span className="op-badge op-badge--success">approved {formatNumber(summary.byStatus.approved)}</span>
                <span className="op-badge op-badge--neutral">dismissed {formatNumber(summary.byStatus.dismissed)}</span>
              </div>
              <div className="op-text-2xl op-font-semibold">
                {formatNumber(summary.byStatus.open + summary.byStatus.approved + summary.byStatus.dismissed)}
              </div>
            </div>
          </div>
        ) : (
          <div className="op-spinner op-spinner--md op-mx-auto op-my-md" />
        )}
      </div>

      {/* Generate panel */}
      <div className="op-grid op-grid--3 op-mb-lg">
        <div className="op-section-card op-section-card--pad-md op-stack op-stack--gap-sm">
          <div className="op-inline op-inline--align-center op-inline--gap-sm">
            <TrendingUp size={16} />
            <h2 className="op-text-base op-font-semibold op-m-0">Generate Forecast</h2>
          </div>
          <Field label="Subject">
            <select className="op-select" value={subject} onChange={(e) => setSubject(e.target.value)}>
              {FORECAST_SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <div className="op-grid op-grid--2">
            <Field label="Periods (1–12)">
              <input
                type="number"
                className="op-input"
                value={periods}
                min={1}
                max={12}
                onChange={(e) => setPeriods(e.target.value)}
              />
            </Field>
            <Field label="Horizon">
              <select className="op-select" value={horizon} onChange={(e) => setHorizon(e.target.value)}>
                {HORIZONS.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <button
            type="button"
            className="op-btn op-btn--primary"
            onClick={handleForecast}
            disabled={forecastMutation.isPending}
          >
            {forecastMutation.isPending ? "Generating…" : "Generate Forecast"}
          </button>
          {forecastMutation.isError && !forecastMutation.isPending && (
            isNoSnapshot(forecastMutation.error) ? (
              <NoSnapshotState />
            ) : (
              <div className="op-alert op-alert--danger op-text-sm">
                {(forecastMutation.error as Error).message}
              </div>
            )
          )}
        </div>

        <div className="op-section-card op-section-card--pad-md op-stack op-stack--gap-sm">
          <div className="op-inline op-inline--align-center op-inline--gap-sm">
            <AlertTriangle size={16} />
            <h2 className="op-text-base op-font-semibold op-m-0">Detect Anomalies</h2>
          </div>
          <Field label="Dataset (optional)">
            <select
              className="op-select"
              value={anomalyDataset}
              onChange={(e) => setAnomalyDataset(e.target.value)}
            >
              <option value="">Auto (all datasets)</option>
              {(datasets ?? []).map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name} ({d.module})
                </option>
              ))}
            </select>
          </Field>
          <div className="op-grid op-grid--2">
            <Field label="Window (days, 1–365)">
              <input
                type="number"
                className="op-input"
                value={windowDays}
                min={1}
                max={365}
                onChange={(e) => setWindowDays(e.target.value)}
              />
            </Field>
            <Field label="Z-score threshold (1–6)">
              <input
                type="number"
                className="op-input"
                value={threshold}
                min={1}
                max={6}
                step="0.5"
                onChange={(e) => setThreshold(e.target.value)}
              />
            </Field>
          </div>
          <button
            type="button"
            className="op-btn op-btn--primary"
            onClick={handleAnomaly}
            disabled={anomalyMutation.isPending}
          >
            {anomalyMutation.isPending ? "Scanning…" : "Detect Anomalies"}
          </button>
          {anomalyMutation.isError && !anomalyMutation.isPending && (
            isNoSnapshot(anomalyMutation.error) ? (
              <NoSnapshotState />
            ) : (
              <div className="op-alert op-alert--danger op-text-sm">
                {(anomalyMutation.error as Error).message}
              </div>
            )
          )}
        </div>

        <div className="op-section-card op-section-card--pad-md op-stack op-stack--gap-sm">
          <div className="op-inline op-inline--align-center op-inline--gap-sm">
            <Sparkles size={16} />
            <h2 className="op-text-base op-font-semibold op-m-0">Generate Recommendations</h2>
          </div>
          <Field label="Subject (optional)">
            <select
              className="op-select"
              value={recSubject}
              onChange={(e) => setRecSubject(e.target.value)}
            >
              <option value="">All subjects</option>
              {FORECAST_SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <div className="op-form-field">
            <label className="op-form-field__label">Scope</label>
            <p className="op-text-sm op-text-muted op-m-0">
              Rule-based recommendations derived from recent KPI/warehouse trends.
            </p>
          </div>
          <button
            type="button"
            className="op-btn op-btn--primary"
            onClick={handleRecommendations}
            disabled={recsMutation.isPending}
          >
            {recsMutation.isPending ? "Generating…" : "Generate Recommendations"}
          </button>
          {recsMutation.isError && !recsMutation.isPending && (
            isNoSnapshot(recsMutation.error) ? (
              <NoSnapshotState />
            ) : (
              <div className="op-alert op-alert--danger op-text-sm">
                {(recsMutation.error as Error).message}
              </div>
            )
          )}
        </div>
      </div>

      {/* Generate results */}
      {(forecastMutation.data || anomalyResult || recsResult) && (
        <div className="op-stack op-stack--gap-md op-mb-lg">
          {forecastMutation.data && createdInsight && (
            <div className="op-section-card op-section-card--pad-md op-stack op-stack--gap-md">
              <div className="op-inline op-inline--justify-between op-inline--align-center">
                <div>
                  <h2 className="op-text-base op-font-semibold op-m-0">{createdInsight.title}</h2>
                  <p className="op-text-sm op-text-muted op-mt-xs op-m-0">{createdInsight.summary}</p>
                </div>
                <span className={`op-badge ${TYPE_BADGE[createdInsight.insightType]}`}>
                  {createdInsight.insightType}
                </span>
              </div>
              {fcChartSeries.some((s) => s.points.length >= 2) ? (
                <>
                  <SvgLineChart series={fcChartSeries} height={260} />
                  <ChartLegend series={fcChartSeries} />
                </>
              ) : (
                <p className="op-text-sm op-text-muted">Not enough series points to render a chart.</p>
              )}
              <div className="op-grid op-grid--3">
                <ConfidenceMeter confidence={fcConfidence} />
                <div className="op-text-sm op-text-muted">
                  Method: <span className="op-font-semibold">{String(fcPayload["method"] ?? "—")}</span>
                </div>
                <div className="op-text-sm op-text-muted">
                  Horizon: <span className="op-font-semibold">{String(fcPayload["horizon"] ?? "—")}</span> ·
                  Periods: <span className="op-font-semibold">{String(fcPayload["periods"] ?? "—")}</span>
                </div>
              </div>
            </div>
          )}

          {anomalyResult && (
            <div className="op-section-card op-section-card--pad-md op-stack op-stack--gap-md">
              <div className="op-inline op-inline--justify-between op-inline--align-center">
                <div>
                  <h2 className="op-text-base op-font-semibold op-m-0">Anomaly scan complete</h2>
                  <p className="op-text-sm op-text-muted op-mt-xs op-m-0">
                    {anomalyResult.anomaliesFound} found · {anomalyResult.created} created ·{" "}
                    {anomalyResult.updated} updated
                  </p>
                </div>
                <span className="op-badge op-badge--warning">z-score + IQR</span>
              </div>
              {anomalyResult.points.length === 0 ? (
                <div className="op-text-sm op-text-muted">No anomalies detected above the threshold.</div>
              ) : (
                <div className="op-overflow-x-auto">
                  <table className="op-table">
                    <thead>
                      <tr>
                        <th>Period</th>
                        <th>Value</th>
                        <th>Z-score</th>
                        <th>IQR</th>
                        <th>Direction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {anomalyResult.points.map((p) => (
                        <tr key={`${p.period}-${p.value}`}>
                          <td>{p.period}</td>
                          <td>{formatNumber(p.value, { maximumFractionDigits: 2 })}</td>
                          <td>{formatNumber(p.zScore, { maximumFractionDigits: 2 })}</td>
                          <td>{p.iqrFlagged ? "yes" : "no"}</td>
                          <td>
                            <span
                              className={`op-badge ${
                                p.direction === "high" ? "op-badge--success" : "op-badge--danger"
                              }`}
                            >
                              {p.direction === "high" ? "▲ high" : "▼ low"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {recsResult && (
            <div className="op-section-card op-section-card--pad-md op-stack op-stack--gap-md">
              <h2 className="op-text-base op-font-semibold op-m-0">
                Recommendations generated ({recsResult.created})
              </h2>
              {recsResult.recommendations.length === 0 ? (
                <p className="op-text-sm op-text-muted">No recommendations generated.</p>
              ) : (
                recsResult.recommendations.map((r, i) => (
                  <div
                    key={`${r.subject}-${i}`}
                    className="op-section-card op-section-card--pad-md op-stack op-stack--gap-xs"
                  >
                    <div className="op-inline op-inline--justify-between op-inline--align-center">
                      <div className="op-inline op-inline--align-center op-inline--gap-sm">
                        <span className="op-badge op-badge--success">recommendation</span>
                        <span className="op-badge op-badge--neutral">{r.subject}</span>
                      </div>
                      <ConfidenceMeter confidence={r.confidence} />
                    </div>
                    <h3 className="op-text-base op-font-semibold op-m-0">{r.title}</h3>
                    <p className="op-text-sm op-text-muted op-m-0">{r.summary}</p>
                    {Array.isArray(r.payload.suggestedActions) && r.payload.suggestedActions.length > 0 && (
                      <ul className="op-text-sm op-m-0 op-px-md">
                        {(r.payload.suggestedActions as string[]).map((a) => (
                          <li key={a}>{a}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Insights list */}
      <div className="op-section-card op-section-card--pad-md">
        <div className="op-inline op-inline--justify-between op-inline--align-center op-mb-md">
          <div className="op-text-xs op-font-semibold op-text-muted">
            INSIGHTS {insights ? `(${insights.length})` : ""}
          </div>
          <div className="op-inline op-inline--gap-sm">
            <select
              className="op-select op-select--sm"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by type"
            >
              <option value="">All types</option>
              <option value="prediction">Prediction</option>
              <option value="anomaly">Anomaly</option>
              <option value="recommendation">Recommendation</option>
            </select>
            <select
              className="op-select op-select--sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
            >
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="approved">Approved</option>
              <option value="dismissed">Dismissed</option>
            </select>
          </div>
        </div>

        {isLoading && <div className="op-spinner op-spinner--lg op-mx-auto op-my-3xl" />}
        {isError && !isLoading && (
          isNoSnapshot(error) ? (
            <NoSnapshotState />
          ) : (
            <div className="op-alert op-alert--danger op-text-sm">{(error as Error).message}</div>
          )
        )}
        {!isLoading && !isError && (!insights || insights.length === 0) && (
          <div className="op-empty-state">
            <div className="op-empty-state__icon">
              <Sparkles size={22} />
            </div>
            <p className="op-empty-state__title">No insights yet</p>
            <p className="op-empty-state__hint">
              Generate a forecast, run an anomaly scan or create recommendations above.
            </p>
          </div>
        )}
        {!isLoading && !isError && insights && insights.length > 0 && (
          <div className="op-stack op-stack--gap-md">
            {insights.map((insight) => (
              <InsightCard
                key={insight.id}
                insight={insight}
                expanded={expandedId === insight.id}
                onToggle={() => setExpandedId((prev) => (prev === insight.id ? null : insight.id))}
                onApprove={() => statusMutation.mutate({ id: insight.id, status: "approved" })}
                onDismiss={() => statusMutation.mutate({ id: insight.id, status: "dismissed" })}
                onDelete={() => confirmDelete(insight.id)}
                busy={statusMutation.isPending || deleteMutation.isPending}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

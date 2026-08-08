import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import api from "@shared/lib/apiClient";
import { KpiRenderer } from "@shared/components/widgets/KpiRenderer";
import { formatNumber, formatCurrency, formatDate } from "@shared/src/lib/formatters";

type Period = "day" | "week" | "month" | "quarter" | "year";

const PERIODS_OPTIONS: { value: Period; label: string }[] = [
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
  { value: "quarter", label: "Quarterly" },
  { value: "year", label: "Yearly" },
];

interface ExecKpi {
  key: string;
  label: string;
  value: number | null;
  unit: string;
  trend: {
    deltaPct: number | null;
    direction: "up" | "down" | "flat" | "n/a";
  } | null;
  status: "ok" | "warning" | "critical" | "no_data";
  dataset: string;
}

interface KpisResponse {
  period: string;
  generatedAt: string;
  kpis: ExecKpi[];
}

interface ExecDashboard {
  id: string;
  name: string;
  role: string;
  description: string | null;
  widgetCount: number;
  updatedAt: string | null;
  isDefault: boolean;
}

interface DashboardsResponse {
  dashboards: ExecDashboard[];
}

interface SeedItem {
  role: string;
  dashboardId: string;
  name: string;
  created: boolean;
}

interface SeedResponse {
  seeded: SeedItem[];
}

interface InsightRow {
  id: string;
  insight_type: string;
  subject: string;
  title: string;
  summary?: string | null;
  payload?: unknown;
  status?: string | null;
  generated_at?: string | null;
}

interface InsightsResponse {
  insights: InsightRow[];
  counts: { prediction: number; anomaly: number; recommendation: number };
}

interface OverviewResponse {
  dataFreshness: { oldestSnapshot: string | null; latestSnapshot: string | null };
}

const SECTIONS: { title: string; keys: string[] }[] = [
  { title: "Financial", keys: ["revenue", "net_profit", "cashflow"] },
  { title: "Sales & Customers", keys: ["pipeline", "sales_conversion", "customer_growth"] },
  { title: "Operations & Manufacturing", keys: ["production_efficiency", "inventory_value", "procurement_spend"] },
  { title: "People", keys: ["headcount", "payroll_cost"] },
  { title: "Projects & Tickets", keys: ["project_health", "project_budget", "ticket_sla", "csat", "avg_resolution_time"] },
  { title: "Security", keys: ["security_incidents"] },
];

const STATUS_BADGE: Record<ExecKpi["status"], string> = {
  ok: "op-badge--success",
  warning: "op-badge--warning",
  critical: "op-badge--danger",
  no_data: "",
};

const INSIGHT_BADGE: Record<string, string> = {
  prediction: "op-badge--info",
  anomaly: "op-badge--warning",
  recommendation: "op-badge--success",
};

async function fetchKpis(period: Period): Promise<KpisResponse> {
  const { data } = await api.get("/api/reports/exec/kpis", { params: { period } });
  return data;
}

async function fetchDashboards(): Promise<ExecDashboard[]> {
  const { data } = await api.get<DashboardsResponse>("/api/reports/exec/dashboards");
  return data?.dashboards ?? [];
}

async function fetchInsights(): Promise<InsightsResponse> {
  const { data } = await api.get<InsightsResponse>("/api/reports/exec/insights");
  return data;
}

async function fetchOverview(): Promise<OverviewResponse> {
  const { data } = await api.get<OverviewResponse>("/api/reports/exec/overview");
  return data;
}

async function seedExecDashboards(): Promise<SeedItem[]> {
  const { data } = await api.post<SeedResponse>("/api/reports/exec/seed", {});
  return data?.seeded ?? [];
}

function formatKpiValue(kpi: ExecKpi): string {
  if (kpi.value === null || kpi.value === undefined) return "—";
  if (kpi.unit === "currency") return formatCurrency(kpi.value);
  if (kpi.unit === "%") return `${formatNumber(kpi.value)}%`;
  if (kpi.unit === "days") return `${formatNumber(kpi.value)}d`;
  return formatNumber(kpi.value);
}

function insightConfidence(insight: InsightRow): number | null {
  const payload = insight.payload;
  if (payload && typeof payload === "object") {
    const confidence = (payload as Record<string, unknown>).confidence;
    if (typeof confidence === "number") return confidence;
  }
  return null;
}

function KpiCard({ kpi }: { kpi: ExecKpi }) {
  const isNoData = kpi.status === "no_data" || kpi.value === null || kpi.value === undefined;
  const trend =
    kpi.trend && kpi.trend.deltaPct !== null && (kpi.trend.direction === "up" || kpi.trend.direction === "down")
      ? { value: kpi.trend.deltaPct, direction: kpi.trend.direction }
      : undefined;
  const alertState: "critical" | "warning" | "normal" =
    kpi.status === "critical" ? "critical" : kpi.status === "warning" ? "warning" : "normal";

  return (
    <div className="op-stack op-stack--gap-xs">
      <div className="op-inline op-inline--justify-end">
        <span className={`op-badge op-badge--sm ${STATUS_BADGE[kpi.status]}`}>
          {kpi.status.replace("_", " ")}
        </span>
      </div>
      <KpiRenderer
        data={{ label: kpi.label, value: isNoData ? "—" : formatKpiValue(kpi), trend, alertState }}
        isLoading={false}
        error={null}
      />
      {isNoData && (
        <div className="op-text-xs op-text-muted op-px-xs">
          <Link to="/reports/datasets" className="op-link">Run refresh →</Link>
        </div>
      )}
    </div>
  );
}

function DashboardCard({ dashboard }: { dashboard: ExecDashboard }) {
  return (
    <div className="op-card op-card--pad-md op-h-full op-stack op-stack--gap-sm">
      <div className="op-min-w-0">
        <h3 className="op-text-base op-font-semibold op-m-0 op-truncate">{dashboard.name}</h3>
        <div className="op-inline op-inline--gap-sm op-mt-xs op-flex-wrap">
          <span className="op-badge op-badge--sm op-badge--teal">{dashboard.role}</span>
          <span className="op-badge op-badge--sm op-badge--gray">
            {formatNumber(dashboard.widgetCount)} widgets
          </span>
          {dashboard.isDefault && (
            <span className="op-badge op-badge--sm op-badge--success">default</span>
          )}
        </div>
      </div>
      {dashboard.description && (
        <p className="op-text-sm op-text-muted op-m-0">{dashboard.description}</p>
      )}
      <div className="op-mt-auto op-pt-sm op-border-t op-border-light op-inline op-inline--justify-between op-inline--align-center">
        <span className="op-text-xs op-text-muted">
          {dashboard.updatedAt ? formatDate(dashboard.updatedAt) : "—"}
        </span>
        <Link to="/reports/dashboards" className="op-btn op-btn--ghost op-btn--sm">Open →</Link>
      </div>
    </div>
  );
}

function InsightCard({ insight }: { insight: InsightRow }) {
  const confidence = insightConfidence(insight);
  return (
    <div className="op-card op-card--pad op-h-full op-stack op-stack--gap-sm">
      <div className="op-inline op-inline--gap-sm op-flex-wrap op-inline--align-center">
        <span className={`op-badge op-badge--sm ${INSIGHT_BADGE[insight.insight_type] ?? "op-badge--neutral"}`}>
          {insight.insight_type}
        </span>
        {insight.subject && <span className="op-badge op-badge--sm op-badge--neutral">{insight.subject}</span>}
        {insight.status && <span className="op-badge op-badge--sm op-badge--gray">{insight.status}</span>}
      </div>
      <h3 className="op-text-base op-font-semibold op-m-0">{insight.title}</h3>
      {insight.summary && <p className="op-text-sm op-text-muted op-m-0">{insight.summary}</p>}
      <div className="op-mt-auto op-inline op-inline--justify-between op-inline--align-center">
        <span className="op-text-xs op-text-muted">
          {confidence !== null ? `Confidence ${Math.round(confidence * 100)}%` : ""}
        </span>
        {insight.generated_at && (
          <span className="op-text-xs op-text-muted">{formatDate(insight.generated_at)}</span>
        )}
      </div>
    </div>
  );
}

export default function ExecCommandCenter() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [period, setPeriod] = useState<Period>("month");
  const [seedResult, setSeedResult] = useState<SeedItem[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const kpisQuery = useQuery({
    queryKey: ["reports", "exec", "kpis", period],
    queryFn: () => fetchKpis(period),
    placeholderData: (previous) => previous,
  });

  const dashboardsQuery = useQuery({
    queryKey: ["reports", "exec", "dashboards"],
    queryFn: fetchDashboards,
  });

  const insightsQuery = useQuery({
    queryKey: ["reports", "exec", "insights"],
    queryFn: fetchInsights,
  });

  const overviewQuery = useQuery({
    queryKey: ["reports", "exec", "overview"],
    queryFn: fetchOverview,
  });

  const seedMutation = useMutation({
    mutationFn: seedExecDashboards,
    onSuccess: (seeded) => {
      setSeedResult(seeded);
      queryClient.invalidateQueries({ queryKey: ["reports", "exec"] });
    },
  });

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["reports", "exec", "kpis"] }),
        queryClient.refetchQueries({ queryKey: ["reports", "exec", "dashboards"] }),
        queryClient.refetchQueries({ queryKey: ["reports", "exec", "insights"] }),
        queryClient.refetchQueries({ queryKey: ["reports", "exec", "overview"] }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  const grouped = useMemo(
    () => {
      const kpis = kpisQuery.data?.kpis ?? [];
      return SECTIONS.map((section) => ({
        ...section,
        items: kpis.filter((kpi) => section.keys.includes(kpi.key)),
      })).filter((section) => section.items.length > 0);
    },
    [kpisQuery.data],
  );

  const dashboards = dashboardsQuery.data ?? [];
  const insights = insightsQuery.data ?? { insights: [], counts: { prediction: 0, anomaly: 0, recommendation: 0 } };
  const freshnessDates = overviewQuery.data?.dataFreshness ?? null;

  return (
    <div className="op-stack op-stack--gap-2xl">
      <header className="op-page-header op-inline op-inline--justify-between op-inline--wrap op-inline--align-end">
        <div className="op-stack op-stack--gap-xs">
          <h1 className="op-text-2xl op-font-semibold op-m-0">
            {t("reports.exec.title", "Executive Command Center")}
          </h1>
          <p className="op-text-sm op-text-muted op-m-0">
            {t(
              "reports.exec.subtitle",
              "Unified C-suite view across finance, customers, operations, people, projects and security.",
            )}
          </p>
        </div>
        <div className="op-inline op-inline--gap-sm op-inline--align-center">
          <select
            className="op-select op-select--sm"
            aria-label={t("reports.exec.periodLabel", "Period")}
            value={period}
            onChange={(e) => setPeriod(e.target.value as Period)}
          >
            {PERIODS_OPTIONS.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
          <button
            className="op-btn op-btn--secondary op-btn--sm"
            onClick={handleRefresh}
            disabled={refreshing || kpisQuery.isFetching}
          >
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => seedMutation.mutate()}
            disabled={seedMutation.isPending}
          >
            {seedMutation.isPending ? "Seeding…" : "Seed dashboards"}
          </button>
        </div>
      </header>

      {seedResult && (
        <div className="op-alert op-alert--success">
          <div className="op-stack op-stack--gap-xs">
            <span className="op-text-sm op-font-semibold">Dashboards seeded</span>
            <span className="op-text-sm">
              Created {seedResult.length} role dashboard{seedResult.length === 1 ? "" : "s"}:{" "}
              {seedResult.map((s) => s.role).join(", ")}.
            </span>
          </div>
        </div>
      )}

      {seedMutation.isError && (
        <div className="op-alert op-alert--danger">
          <span className="op-text-sm">Seeding failed. Check the warehouse snapshots before retrying.</span>
        </div>
      )}

      {kpisQuery.isError && (
        <div className="op-alert op-alert--danger">
          <span className="op-text-sm">Unable to load executive KPIs.</span>
        </div>
      )}

      {grouped.map((section) => (
        <section key={section.title} className="op-stack op-stack--gap-sm">
          <h2 className="op-text-sm op-uppercase op-text-muted op-font-semibold op-m-0">
            {section.title}
          </h2>
          <div className="op-grid op-grid--2 op-grid--3 op-grid--4">
            {section.items.map((kpi) => (
              <KpiCard key={kpi.key} kpi={kpi} />
            ))}
          </div>
        </section>
      ))}

      <section className="op-stack op-stack--gap-sm">
        <div className="op-inline op-inline--justify-between op-inline--align-center">
          <h2 className="op-text-xl op-font-semibold op-m-0">
            {t("reports.exec.dashboards", "Executive Dashboards")}
          </h2>
          <Link to="/reports/dashboards" className="op-link op-text-sm">Manage →</Link>
        </div>
        {dashboards.length === 0 ? (
          <div className="op-alert op-alert--info">
            <span className="op-text-sm">
              No dashboards yet. Seed creates 9 role dashboards (CEO/CFO/COO/CTO/CISO/HR/Sales/Ops/Manufacturing).
            </span>
          </div>
        ) : (
          <div className="op-grid op-grid--2 op-grid--3">
            {dashboards.map((dashboard) => (
              <DashboardCard key={dashboard.id} dashboard={dashboard} />
            ))}
          </div>
        )}
      </section>

      <section className="op-stack op-stack--gap-sm">
        <div className="op-inline op-inline--justify-between op-inline--align-center">
          <h2 className="op-text-xl op-font-semibold op-m-0">
            {t("reports.exec.insights", "AI Brief")}
          </h2>
          <Link to="/reports/ai-insights" className="op-link op-text-sm">View all →</Link>
        </div>

        <div className="op-inline op-inline--gap-sm op-flex-wrap">
          <span className="op-badge op-badge--info">
            {formatNumber(insights.counts.prediction)} prediction
          </span>
          <span className="op-badge op-badge--warning">
            {formatNumber(insights.counts.anomaly)} anomaly
          </span>
          <span className="op-badge op-badge--success">
            {formatNumber(insights.counts.recommendation)} recommendation
          </span>
        </div>

        {insights.insights.length === 0 ? (
          <div className="op-alert op-alert--info">
            <span className="op-text-sm">
              No AI insights generated yet. Insights appear once warehouse snapshots accumulate.
            </span>
          </div>
        ) : (
          <div className="op-grid op-grid--3">
            {insights.insights.slice(0, 3).map((insight) => (
              <InsightCard key={insight.id} insight={insight} />
            ))}
          </div>
        )}
      </section>

      {freshnessDates && (
        <footer className="op-border-t op-border-light op-pt-sm">
          <div className="op-inline op-inline--gap-md op-flex-wrap">
            <span className="op-text-xs op-text-muted">
              Oldest snapshot: {formatDate(freshnessDates.oldestSnapshot)}
            </span>
            <span className="op-text-xs op-text-muted">
              Latest snapshot: {formatDate(freshnessDates.latestSnapshot)}
            </span>
          </div>
        </footer>
      )}
    </div>
  );
}
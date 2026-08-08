import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import api from "@shared/lib/apiClient";

interface ReportDefinition {
  id: string;
  name: string;
  metrics: string[];
  dimensions: string[];
  updatedAt: string;
}

interface ReportResult {
  rows: Record<string, unknown>[];
  executedAt: string;
}

const POLL_OPTIONS = [
  { label: "30s",  value: 30 },
  { label: "1 min", value: 60 },
  { label: "5 min", value: 300 },
  { label: "15 min", value: 900 },
];

async function fetchReports(): Promise<ReportDefinition[]> {
  const { data } = await api.get("/api/reports/reports");
  return Array.isArray(data) ? data : data.items ?? data.reports ?? [];
}

async function fetchReportResult(report: ReportDefinition, bypassCache = false): Promise<ReportResult> {
  const { data } = await api.post<{ results: Record<string, unknown>; cachedAt: string }>(
    "/api/reports/reports/query",
    {
      metrics: report.metrics,
      dimensions: report.dimensions,
      filters: [],
      ...(bypassCache ? { refresh: true } : {}),
    }
  );
  const results = data?.results ?? {};
  const rows: Record<string, unknown>[] = [];
  const sampleMetric = report.metrics.find(
    (m) => results[m] && Array.isArray((results[m] as Record<string, unknown>).sample)
  );
  if (sampleMetric) {
    const sample = (results[sampleMetric] as Record<string, unknown>).sample as Record<string, unknown>[];
    sample.forEach((row) => {
      const merged: Record<string, unknown> = { ...row };
      report.metrics.forEach((m) => {
        if (m !== sampleMetric && results[m] && typeof results[m] === "object") {
          Object.entries(results[m] as Record<string, unknown>).forEach(([k, v]) => { merged[`${m}_${k}`] = v; });
        }
      });
      rows.push(merged);
    });
  } else {
    const row: Record<string, unknown> = {};
    report.metrics.forEach((m) => {
      const val = results[m];
      if (val && typeof val === "object") {
        Object.entries(val as Record<string, unknown>).forEach(([k, v]) => { row[`${m}_${k}`] = v; });
      } else {
        row[m] = val;
      }
    });
    if (Object.keys(row).length > 0) rows.push(row);
  }
  return { rows, executedAt: data?.cachedAt ?? new Date().toISOString() };
}

function ReportCard({ report, pollInterval }: { report: ReportDefinition; pollInterval: number }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [countdown, setCountdown] = useState(pollInterval);

  const { data, isLoading, error } = useQuery({
    queryKey: ["reports", "result", report.id],
    queryFn: () => fetchReportResult(report),
    staleTime: pollInterval * 1000,
    refetchInterval: pollInterval * 1000,
    enabled: report.metrics.length > 0,
  });

  useEffect(() => {
    Promise.resolve().then(() => setCountdown(pollInterval));
    const tick = setInterval(() => {
      setCountdown((c) => (c <= 1 ? pollInterval : c - 1));
    }, 1000);
    return () => clearInterval(tick);
  }, [pollInterval]);

  async function handleManualRefresh() {
    setManualRefreshing(true);
    setCountdown(pollInterval);
    await qc.fetchQuery({
      queryKey: ["reports", "result", report.id],
      queryFn: () => fetchReportResult(report, true),
      staleTime: 0,
    });
    setManualRefreshing(false);
  }

  const rowCount = data?.rows?.length ?? 0;
  const firstMetric = report.metrics[0];
  const metricSum = data?.rows?.reduce((acc: number, row: Record<string, unknown>) => {
    const v = row[firstMetric ?? ""];
    return acc + (typeof v === "number" ? v : parseFloat(String(v)) || 0);
  }, 0) ?? 0;

  return (
    <div className="op-card op-card--pad-md op-stack op-stack--gap-sm">
      <div className="op-inline op-inline--justify-between op-inline--align-start">
        <div>
          <h3 className="op-text-base op-font-semibold">{report.name}</h3>
          <div className="op-text-xs op-text-muted op-mt-xs">
            {report.metrics.length} {t("reports.metric", "metric")}{report.metrics.length !== 1 ? "s" : ""} ·{" "}
            {report.dimensions.length} {t("reports.dimension", "dimension")}{report.dimensions.length !== 1 ? "s" : ""}
          </div>
        </div>
        <div className="op-inline op-inline--align-center op-inline--gap-sm">
          <span className="op-text-xs op-text-muted">
            {manualRefreshing ? t("reports.refreshing", "Refreshing…") : `${t("reports.nextIn", "Next in")} ${countdown}s`}
          </span>
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={handleManualRefresh}
            disabled={manualRefreshing || isLoading}
            title={t("reports.manualRefresh", "Manual refresh (bypasses cache)")}
          >
            ↻
          </button>
        </div>
      </div>

      {isLoading && <div className="op-spinner op-spinner--md op-mx-auto op-mt-sm" />}
      {error && (
        <div className="op-alert op-alert--danger op-p-sm">{t("reports.failedToLoad", "Failed to load results")}</div>
      )}
      {data && !isLoading && (
        <div className="op-inline op-inline--gap-lg">
          <div>
            <div className="op-kpi__label">{t("reports.rows", "Rows")}</div>
            <div className="op-kpi__value op-text-2xl">{rowCount.toLocaleString()}</div>
          </div>
          {firstMetric && (
            <div>
              <div className="op-kpi__label">{firstMetric}</div>
              <div className="op-kpi__value op-text-2xl">
                {metricSum.toLocaleString("en-US", { maximumFractionDigits: 2 })}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="op-mt-auto op-pt-sm op-border-t op-border-light">
        <Link to={`reports/${report.id}`} className="op-btn op-btn--ghost op-btn--sm">
          {t("reports.viewReport", "View Report")} →
        </Link>
      </div>
    </div>
  );
}

export default function ReportsDashboard() {
  const { t } = useTranslation();
  const [pollInterval, setPollInterval] = useState(60);

  const { data: reports, isLoading } = useQuery({
    queryKey: ["reports", "definitions"],
    queryFn: fetchReports,
  });

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-header__title">{t("reports.dashboard", "Reports Dashboard")}</h1>
          <p className="op-page-header__sub">{t("reports.dashboardSubtitle", "Live overview of all saved reports")}</p>
        </div>
        <div className="op-page-header__actions op-inline op-inline--align-center op-inline--gap-md">
          <label className="op-form-field__label op-m-0 op-whitespace-nowrap" htmlFor="poll-interval">
            {t("reports.autoRefresh", "Auto-refresh")}:
          </label>
          <select
            id="poll-interval"
            className="op-select op-w-20"
            value={pollInterval}
            onChange={(e) => setPollInterval(Number(e.target.value))}
          >
            {POLL_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <Link to="builder" className="op-btn op-btn--primary">+ {t("reports.newReport", "New Report")}</Link>
        </div>
      </div>

      {isLoading && <div className="op-spinner op-spinner--lg op-mx-auto op-my-3xl" />}

      {!isLoading && (!reports || reports.length === 0) && (
        <div className="op-empty-state">
          <div className="op-empty-state__icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
              <polyline points="10 9 9 9 8 9" />
            </svg>
          </div>
          <p className="op-empty-state__title">{t("reports.noReports", "No reports yet")}</p>
          <p className="op-empty-state__description">{t("reports.noReportsDesc", "Create one in the Report Builder.")}</p>
          <Link to="builder" className="op-btn op-btn--primary">{t("reports.openBuilder", "Open Builder")}</Link>
        </div>
      )}

      {reports && reports.length > 0 && (
        <div
          className="op-grid op-grid--2 op-grid--3 op-grid--4"
          style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}
        >
          {reports.map((r: ReportDefinition) => (
            <ReportCard key={r.id} report={r} pollInterval={pollInterval} />
          ))}
        </div>
      )}
    </div>
  );
}
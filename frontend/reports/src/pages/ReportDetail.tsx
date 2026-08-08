import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { useQuery, useMutation } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { X } from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────

interface ReportDefinition {
  id: string;
  name: string;
  metrics: string[];
  dimensions: string[];
  filters: Array<{ field: string; operator: string; value: string }>;
}

interface QueryResult {
  rows: Record<string, unknown>[];
}

interface DrilldownResult {
  rows: Record<string, unknown>[];
  total: number;
}

type ChartType = "table" | "bar" | "line";
type SortDir = "asc" | "desc" | null;

// ── API helpers ────────────────────────────────────────────────────────────────

async function fetchReport(id: string): Promise<ReportDefinition> {
  const { data } = await api.get(`/api/reports/reports/${id}`);
  return data;
}

async function fetchReportResults(report: ReportDefinition): Promise<QueryResult> {
  const { data } = await api.post<RawQueryResponse>("/api/reports/reports/query", {
    metrics: report.metrics,
    dimensions: report.dimensions,
    filters: report.filters ?? [],
  });
  return normalizeQueryResponse(data, report.metrics, report.filters ?? []);
}

interface RawQueryResponse {
  results: Record<string, unknown>;
  cachedAt: string;
}

function normalizeQueryResponse(
  data: RawQueryResponse,
  metrics: string[],
  filters: Array<{ field: string; operator: string; value: string }>
): QueryResult {
  const results = data?.results ?? {};
  const allRows: Record<string, unknown>[] = [];

  const sampleMetric = metrics.find(
    (m) => results[m] && typeof results[m] === "object" && Array.isArray((results[m] as Record<string, unknown>).sample)
  );

  if (sampleMetric) {
    const sample = (results[sampleMetric] as Record<string, unknown>).sample as Record<string, unknown>[];
    sample.forEach((row) => {
      const merged: Record<string, unknown> = { ...row };
      metrics.forEach((m) => {
        if (m !== sampleMetric && results[m] && typeof results[m] === "object") {
          Object.entries(results[m] as Record<string, unknown>).forEach(([k, v]) => {
            merged[`${m}_${k}`] = v;
          });
        }
      });
      allRows.push(merged);
    });
  } else {
    const row: Record<string, unknown> = {};
    metrics.forEach((m) => {
      const val = results[m];
      if (val && typeof val === "object") {
        Object.entries(val as Record<string, unknown>).forEach(([k, v]) => { row[`${m}_${k}`] = v; });
      } else {
        row[m] = val;
      }
    });
    if (Object.keys(row).length > 0) allRows.push(row);
  }

  if (!filters.length) return { rows: allRows };
  return {
    rows: allRows.filter((row) =>
      filters.every((f) => {
        const cell = String(row[f.field] ?? "");
        switch (f.operator) {
          case "equals": return cell === f.value;
          case "not_equals": return cell !== f.value;
          case "contains": return cell.toLowerCase().includes(f.value.toLowerCase());
          case "greater_than": return parseFloat(cell) > parseFloat(f.value);
          case "less_than": return parseFloat(cell) < parseFloat(f.value);
          case "is_empty": return cell === "" || cell === "null" || cell === "undefined";
          default: return true;
        }
      })
    ),
  };
}

async function fetchDrilldown(payload: {
  reportId: string;
  metricField: string;
  metricValue: unknown;
  filters: Array<{ field: string; value: string }>;
}): Promise<DrilldownResult> {
  const params = new URLSearchParams({
    metricField: payload.metricField,
    metricValue: String(payload.metricValue),
  });
  payload.filters.forEach((f) => params.append(`filter_${f.field}`, f.value));
  const { data } = await api.get(`/api/reports/reports/${payload.reportId}/drilldown?${params}`);
  return data;
}

async function exportDrilldown(payload: {
  reportId: string;
  metricField: string;
  metricValue: unknown;
  filters: Array<{ field: string; value: string }>;
}): Promise<Blob> {
  const { data } = await api.post(
    `/api/reports/reports/${payload.reportId}/drilldown/export`,
    { metricField: payload.metricField, metricValue: payload.metricValue, filters: payload.filters },
    { responseType: "blob" }
  );
  return data;
}

async function exportReport(id: string, format: "csv" | "pdf"): Promise<Blob> {
  const { data } = await api.post(`/api/reports/reports/${id}/export`, { format }, { responseType: "blob" });
  return data;
}

// ── Simple chart components ────────────────────────────────────────────────────

function SimpleBarChart({ rows, metric }: { rows: Record<string, unknown>[]; metric: string }) {
  const values = rows.map((r) => Number(r[metric]) || 0);
  const max = Math.max(...values, 1);
  return (
    <div className="op-bar-chart">
      {values.slice(0, 30).map((v, i) => (
        <div key={i} className="op-bar-chart__bar" style={{ height: `${(v / max) * 100}%` }} />
      ))}
    </div>
  );
}

function SimpleLineChart({ rows, metric }: { rows: Record<string, unknown>[]; metric: string }) {
  const values = rows.map((r) => Number(r[metric]) || 0);
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const w = 500;
  const h = 140;
  const pts = values.slice(0, 50).map((v, i, arr) => {
    const x = (i / Math.max(arr.length - 1, 1)) * w;
    const y = h - ((v - min) / range) * h;
    return `${x},${y}`;
  });
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="op-line-chart">
      <polyline points={pts.join(" ")} fill="none" stroke="var(--op-accent)" strokeWidth="2" />
    </svg>
  );
}

// ── Slide-over panel ───────────────────────────────────────────────────────────

interface SlideOverProps {
  reportId: string;
  metricField: string;
  metricValue: unknown;
  dimensions: string[];
  onClose: () => void;
}

function DrilldownSlideOver({ reportId, metricField, metricValue, dimensions, onClose }: SlideOverProps) {
  const { t: _t } = useTranslation();
  const [dimFilters, setDimFilters] = useState<Record<string, string>>({});

  const activeFilters = Object.entries(dimFilters)
    .filter(([, v]) => v.trim() !== "")
    .map(([field, value]) => ({ field, value }));

  const { data, isLoading, error } = useQuery({
    queryKey: ["reports", "drilldown", reportId, metricField, metricValue, activeFilters],
    queryFn: () => fetchDrilldown({ reportId, metricField, metricValue, filters: activeFilters }),
  });

  const exportMutation = useMutation({
    mutationFn: () =>
      exportDrilldown({ reportId, metricField, metricValue, filters: activeFilters }),
    onSuccess: (blob: Blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `drilldown-${metricField}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    },
  });

  const columns = data?.rows?.[0] ? Object.keys(data.rows[0]) : [];

  return (
    <>
      {/* Backdrop */}
      <div
        className="op-overlay"
        onClick={onClose}
        aria-hidden="true"
      />
      {/* Panel */}
      <div
        role="dialog"
        aria-label={`Drilldown: ${metricField} = ${metricValue}`}
        className="op-slide-over"
      >
        {/* Header */}
        <div className="op-slide-over__header">
          <div>
            <div className="op-text-base op-font-semibold">Drilldown: {metricField}</div>
            <div className="op-text-xs op-text-muted">Value: {String(metricValue)}</div>
          </div>
          <button className="op-btn op-btn--ghost op-btn--sm op-btn--icon" onClick={onClose} aria-label="Close panel">
            <X size={14} />
          </button>
        </div>

        {/* Dimension filters */}
        {dimensions.length > 0 && (
          <div className="op-slide-over__filters">
            {dimensions.map((dim) => (
              <div key={dim} className="op-slide-over__filter-field">
                <label className="op-form-field__label op-text-xs">{dim}</label>
                <input
                  className="op-input op-w-36"
                  placeholder={`Filter ${dim}…`}
                  value={dimFilters[dim] ?? ""}
                  onChange={(e) =>
                    setDimFilters((prev) => ({ ...prev, [dim]: e.target.value }))
                  }
                />
              </div>
            ))}
          </div>
        )}

        {/* Export */}
        <div className="op-slide-over__export">
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => exportMutation.mutate()}
            disabled={exportMutation.isPending}
          >
            {exportMutation.isPending ? "Exporting…" : "Export CSV"}
          </button>
          {data && (
            <span className="op-text-xs op-text-muted op-ml-sm">
              {data.total.toLocaleString()} record{data.total !== 1 ? "s" : ""}
            </span>
          )}
        </div>

        {/* Records table */}
        <div className="op-slide-over__table">
          {isLoading && <div className="op-spinner op-spinner--md op-mx-auto op-my-lg" />}
          {error && (
            <div className="op-alert op-alert--danger">{(error as Error).message}</div>
          )}
          {data && !isLoading && (
            <div className="op-table-wrapper">
              <table className="op-table">
                <thead>
                  <tr>
                    {columns.map((col) => (
                      <th key={col} className="op-text-xs op-font-semibold op-text-muted op-uppercase">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row: Record<string, unknown>, i: number) => (
                    <tr key={i} className="op-table-tr--clickable">
                      {columns.map((col) => (
                        <td key={col} className="op-text-sm">
                          {String(row[col] ?? "—")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function ReportDetail() {
  const { t: _t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const [chartType, setChartType] = useState<ChartType>("table");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);
  const [drilldown, setDrilldown] = useState<{
    metricField: string;
    metricValue: unknown;
  } | null>(null);

  const { data: report, isLoading: reportLoading } = useQuery({
    queryKey: ["reports", "definition", id],
    queryFn: () => fetchReport(id!),
    enabled: !!id,
  });

  const { data: results, isLoading: resultsLoading } = useQuery({
    queryKey: ["reports", "results", id],
    queryFn: () => fetchReportResults(report!),
    enabled: !!report,
  });

  const exportMutation = useMutation({
    mutationFn: (format: "csv" | "pdf") => exportReport(id!, format),
    onSuccess: (blob: Blob, format: "csv" | "pdf") => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${report?.name ?? "report"}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    },
  });

  function handleSort(key: string) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : d === "desc" ? null : "asc"));
      if (sortDir === "desc") setSortKey(null);
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  const sortedRows = useMemo(() => {
    if (!results?.rows) return [];
    if (!sortKey || !sortDir) return results.rows;
    return [...results.rows].sort((a, b) => {
      const cmp = String(a[sortKey] ?? "").localeCompare(String(b[sortKey] ?? ""), undefined, { numeric: true });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [results, sortKey, sortDir]);

  const allColumns = results?.rows?.[0] ? Object.keys(results.rows[0]) : [];
  const isLoading = reportLoading || resultsLoading;

  if (isLoading) {
    return (
      <div className="op-page">
        <div className="op-spinner op-spinner--lg op-mx-auto op-my-3xl" />
      </div>
    );
  }

  if (!report) {
    return (
      <div className="op-page">
        <div className="op-alert op-alert--danger">Report not found.</div>
      </div>
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-header__title">{report.name}</h1>
          <p className="op-page-header__sub">
            {report.metrics.length} metric{report.metrics.length !== 1 ? "s" : ""} ·{" "}
            {report.dimensions.length} dimension{report.dimensions.length !== 1 ? "s" : ""}
          </p>
        </div>
        <div className="op-page-header__actions op-inline op-inline--gap-sm">
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => exportMutation.mutate("csv")}
            disabled={exportMutation.isPending}
          >
            Export CSV
          </button>
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => exportMutation.mutate("pdf")}
            disabled={exportMutation.isPending}
          >
            Export PDF
          </button>
        </div>
      </div>

      {/* Chart toggle */}
      <div className="op-inline op-inline--gap-sm op-mb-md">
        {(["table", "bar", "line"] as ChartType[]).map((ct) => (
          <button
            key={ct}
            type="button"
            className={`op-btn op-btn--sm ${chartType === ct ? "op-btn--primary" : "op-btn--ghost"}`}
            onClick={() => setChartType(ct)}
          >
            {ct.charAt(0).toUpperCase() + ct.slice(1)}
          </button>
        ))}
      </div>

      {/* Chart */}
      {chartType !== "table" && results && report.metrics[0] && (
        <div className="op-card op-card--pad-md op-mb-md">
          {chartType === "bar" && (
            <SimpleBarChart rows={results.rows} metric={report.metrics[0]} />
          )}
          {chartType === "line" && (
            <SimpleLineChart rows={results.rows} metric={report.metrics[0]} />
          )}
        </div>
      )}

      {/* Results table */}
      {chartType === "table" && (
        <div className="op-card op-overflow-x-auto">
          <div className="op-table-wrapper">
            <table className="op-table">
              <thead>
                <tr>
                  {allColumns.map((col) => (
                    <th
                      key={col}
                      className="op-table-th--sortable"
                      onClick={() => handleSort(col)}
                    >
                      {col}
                      {sortKey === col && (sortDir === "asc" ? " ↑" : " ↓")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((row: Record<string, unknown>, i: number) => (
                  <tr key={i} className="op-table-tr--clickable">
                    {allColumns.map((col) => {
                      const isMetric = report.metrics.includes(col);
                      const val = row[col];
                      return (
                        <td
                          key={col}
                          className={isMetric ? "op-table-td--metric" : ""}
                          onClick={() => {
                            if (isMetric) setDrilldown({ metricField: col, metricValue: val });
                          }}
                          title={isMetric ? `Click to drill down on ${col}` : undefined}
                        >
                          {String(val ?? "—")}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {results && results.rows.length === 0 && (
              <div className="op-text-center op-text-muted op-py-lg">No results found.</div>
            )}
          </div>
        </div>
      )}

      {/* Drilldown slide-over */}
      {drilldown && report && (
        <DrilldownSlideOver
          reportId={report.id}
          metricField={drilldown.metricField}
          metricValue={drilldown.metricValue}
          dimensions={report.dimensions}
          onClose={() => setDrilldown(null)}
        />
      )}
    </div>
  );
}
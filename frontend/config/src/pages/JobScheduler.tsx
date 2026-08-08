/**
 * Job Scheduler management page — REQ-BE-10 / Task 37.1
 *
 * Shows all scheduled jobs managed by job-service (BullMQ queues).
 * Displays queue name, waiting/active/completed/failed/delayed counts,
 * and allows admins to trigger a manual run.
 */

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { X, Loader2, RefreshCw, Play, AlertCircle, CheckCircle } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

interface QueueStats {
  queue: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
}

interface JobsResponse {
  queues: QueueStats[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Human-readable label derived from the queue name (kebab-case → Title Case). */
function formatQueueName(name: string): string {
  return name
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** Derive a rough "next run" description from the queue name using known cron patterns. */
const CRON_DESCRIPTIONS: Record<string, string> = {
  "depreciation-monthly": "1st of month, 02:00 UTC",
  "contract-renewal-check": "Daily, 06:00 UTC",
  "invoice-overdue-check": "Daily, 07:00 UTC",
  "lead-score-recompute": "Every 4 hours",
  "report-scheduled-delivery": "Every 15 minutes",
  "mrp-demand-refresh": "Every 6 hours",
  "leave-accrual": "1st of month, 03:00 UTC",
  "recurring-entries": "Daily, 04:00 UTC",
  "activity-due-check": "Every 15 minutes",
  "account-health-recompute": "Daily, 05:00 UTC",
  "maintenance-schedule-check": "Every 6 hours",
  "approval-escalation-check": "Every 30 minutes",
  "ai-recommendation-refresh": "Daily, 08:00 UTC",
  "daily-notification-digest": "Daily, 07:00 UTC",
  "cash-flow-forecast": "Mondays, 06:00 UTC",
  "anomaly-detection": "Daily, 02:00 UTC",
  "churn-risk-scoring": "Daily, 03:00 UTC",
  "inventory-optimization": "Sundays, 04:00 UTC",
  "sales-performance-analysis": "Fridays, 18:00 UTC",
  "exchange-rate-refresh": "Hourly",
  "monthly-revenue-view-refresh": "Daily, 02:00 UTC",
  "invoice-aging-view-refresh": "Hourly",
  "pipeline-value-view-refresh": "Every 15 minutes",
  "stock-valuation-view-refresh": "Daily, 03:00 UTC",
  "campaign-execution": "Every 2 minutes",
};

/** Category tags for grouping jobs in the UI. */
const JOB_CATEGORIES: Record<string, string> = {
  "depreciation-monthly": "Finance",
  "contract-renewal-check": "Commerce",
  "invoice-overdue-check": "Finance",
  "lead-score-recompute": "Sales",
  "report-scheduled-delivery": "Reports",
  "mrp-demand-refresh": "Operations",
  "leave-accrual": "HR",
  "recurring-entries": "Finance",
  "activity-due-check": "CRM",
  "account-health-recompute": "CRM",
  "maintenance-schedule-check": "Service",
  "approval-escalation-check": "Config",
  "ai-recommendation-refresh": "CRM",
  "daily-notification-digest": "Notifications",
  "cash-flow-forecast": "Finance",
  "anomaly-detection": "Analytics",
  "churn-risk-scoring": "CRM",
  "inventory-optimization": "Operations",
  "sales-performance-analysis": "Sales",
  "exchange-rate-refresh": "Finance",
  "monthly-revenue-view-refresh": "Finance",
  "invoice-aging-view-refresh": "Finance",
  "pipeline-value-view-refresh": "Sales",
  "stock-valuation-view-refresh": "Operations",
  "campaign-execution": "Marketing",
};

const CATEGORY_COLORS: Record<string, string> = {
  Finance: "var(--op-info)",
  Commerce: "var(--op-chart-3)",
  Sales: "var(--op-success)",
  Reports: "var(--op-chart-1)",
  Operations: "var(--op-warning)",
  HR: "var(--op-chart-6)",
  CRM: "var(--op-chart-7)",
  Service: "var(--op-chart-2)",
  Config: "var(--op-muted)",
  Notifications: "var(--op-chart-3)",
  Analytics: "var(--op-accent)",
  Marketing: "var(--op-badge-red)",
};

// ── API helpers ───────────────────────────────────────────────────────────────

async function fetchJobs(): Promise<JobsResponse> {
  const data = await customFetch("/api/admin/jobs");
  return data as Promise<JobsResponse>;
}

async function triggerJob(queueName: string): Promise<void> {
  await customFetch(`/api/jobs/${encodeURIComponent(queueName)}/run`, {
    method: "POST",
  });
}

// ── Query key ─────────────────────────────────────────────────────────────────

const QUERY_KEY = ["config", "jobs"] as const;

// ── Sub-components ────────────────────────────────────────────────────────────

function StatPill({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  const hasValue = value > 0;
  return (
    <span
      className="op-badge op-badge--stat"
      style={{
        background: hasValue ? `${color}18` : "var(--op-gray-100)",
        color: hasValue ? color : "var(--op-muted)",
        border: `1px solid ${hasValue ? `${color}30` : "transparent"}`,
      }}
      title={label}
    >
      {value}
    </span>
  );
}

function CategoryBadge({ category }: { category: string }) {
  const color = CATEGORY_COLORS[category] ?? "var(--op-muted)";
  return (
    <span
      className="op-badge"
      style={{
        background: `${color}18`,
        color,
        border: `1px solid ${color}30`,
      }}
    >
      {category}
    </span>
  );
}

function KPICard({ label, value, color, isLoading }: { label: string; value: number; color: string; isLoading: boolean }) {
  return (
    <div className="op-stat-card">
      <div className="op-stat-value" style={{ color }}>
        {isLoading ? <Loader2 className="w-6 h-6 animate-spin" /> : value}
      </div>
      <div className="op-stat-label">{label}</div>
    </div>
  );
}

function AlertBanner({ children, variant = "info", onDismiss }: { children: React.ReactNode; variant?: "success" | "danger" | "info"; onDismiss?: () => void }) {
  const variantClasses = {
    success: "op-alert op-alert--success",
    danger: "op-alert op-alert--danger",
    info: "op-alert op-alert--info",
  };
  const icons = {
    success: <CheckCircle className="w-4 h-4" />,
    danger: <AlertCircle className="w-4 h-4" />,
    info: <AlertCircle className="w-4 h-4" />,
  };

  return (
    <div className={variantClasses[variant]} role={variant === "danger" ? "alert" : "status"}>
      {icons[variant]} {children}
      {onDismiss && (
        <button className="op-btn op-btn--ghost op-btn--sm op-btn--icon" onClick={onDismiss} aria-label="Dismiss">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

function FilterBar({ search, onSearchChange, categories, activeCategory, onCategoryChange }: {
  search: string;
  onSearchChange: (value: string) => void;
  categories: string[];
  activeCategory: string;
  onCategoryChange: (cat: string) => void;
}) {
  return (
    <div className="op-filter-bar op-filter-bar--compact">
      <div className="op-filter-bar-search">
        <input
          className="op-input"
          placeholder="Search jobs…"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="Search jobs"
          style={{ maxWidth: "260px", flex: "1 1 200px" }}
        />
      </div>
      <div className="op-filter-bar-filters">
        {categories.map((cat) => (
          <button
            key={cat}
            className={`op-btn op-btn--sm ${activeCategory === cat ? "op-btn--primary" : "op-btn--ghost"}`}
            onClick={() => onCategoryChange(cat)}
            aria-pressed={activeCategory === cat}
          >
            {cat}
          </button>
        ))}
      </div>
    </div>
  );
}

function JobRow({
  job,
  category,
  schedule,
  isTriggering,
  triggerMutationPending,
  onTrigger,
  onConfirm,
  onCancel,
}: {
  job: QueueStats;
  category: string;
  schedule: string;
  isTriggering: boolean;
  triggerMutationPending: boolean;
  onTrigger: (queue: string) => void;
  onConfirm: (queue: string) => void;
  onCancel: () => void;
}) {
  return (
    <tr>
      <td>
        <div style={{ fontWeight: 500 }}>{formatQueueName(job.queue)}</div>
        <div className="op-text-muted" style={{ fontSize: "0.75rem", fontFamily: "monospace" }}>
          {job.queue}
        </div>
      </td>
      <td><CategoryBadge category={category} /></td>
      <td className="op-text-muted" style={{ fontSize: "0.8rem" }}>{schedule}</td>
      <td style={{ textAlign: "center" }}><StatPill label="Waiting" value={job.waiting} color="var(--op-warning)" /></td>
      <td style={{ textAlign: "center" }}><StatPill label="Active" value={job.active} color="var(--op-success)" /></td>
      <td style={{ textAlign: "center" }}><StatPill label="Completed" value={job.completed} color="var(--op-chart-1)" /></td>
      <td style={{ textAlign: "center" }}><StatPill label="Failed" value={job.failed} color="var(--op-danger)" /></td>
      <td style={{ textAlign: "center" }}><StatPill label="Delayed" value={job.delayed} color="var(--op-muted)" /></td>
      <td style={{ textAlign: "right" }}>
        {isTriggering && !triggerMutationPending ? (
          <div className="op-filter-bar" style={{ justifyContent: "flex-end" }}>
            <button className="op-btn op-btn--primary op-btn--xs" onClick={() => onConfirm(job.queue)}>
              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
              Confirm
            </button>
            <button className="op-btn op-btn--ghost op-btn--xs" onClick={onCancel}>Cancel</button>
          </div>
        ) : (
          <button
            className="op-btn op-btn--ghost op-btn--xs"
            disabled={isTriggering}
            onClick={() => onTrigger(job.queue)}
            aria-label={`Trigger ${formatQueueName(job.queue)}`}
          >
            {isTriggering ? (
              <>
                <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                Running…
              </>
            ) : (
              <>
                <Play className="w-3 h-3 mr-1" />
                Run
              </>
            )}
          </button>
        )}
      </td>
    </tr>
  );
}

function EmptyState({ message, icon = <AlertCircle className="w-8 h-8" /> }: { message: string; icon?: React.ReactNode }) {
  return (
    <div className="op-empty-state">
      {icon}
      <p>{message}</p>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="op-empty-state">
      <Loader2 className="w-8 h-8 animate-spin" style={{ color: "var(--op-accent)" }} />
      <p>Loading jobs…</p>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function JobScheduler() {
  const qc = useQueryClient();
  const { data, isLoading, isError, error, dataUpdatedAt } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchJobs,
    refetchInterval: 30_000, // auto-refresh every 30s
    staleTime: 15_000,
  });

  const [triggeringQueue, setTriggeringQueue] = useState<string | null>(null);
  const [triggerError, setTriggerError] = useState<string | null>(null);
  const [triggerSuccess, setTriggerSuccess] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<string>("All");
  const [search, setSearch] = useState("");

  const triggerMutation = useMutation({
    mutationFn: triggerJob,
    onSuccess: (_, queueName) => {
      setTriggeringQueue(null);
      setTriggerError(null);
      setTriggerSuccess(`"${formatQueueName(queueName)}" triggered successfully.`);
      setTimeout(() => setTriggerSuccess(null), 4000);
      void qc.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: (err: Error, queueName) => {
      setTriggeringQueue(null);
      setTriggerError(`Failed to trigger "${formatQueueName(queueName)}": ${err.message}`);
    },
  });

  const queues = data?.queues ?? [];

  // Derive unique categories from loaded queues
  const categories = ["All", ...Array.from(new Set(queues.map((q) => JOB_CATEGORIES[q.queue] ?? "Other"))).sort()];

  const filtered = queues.filter((q) => {
    const matchesCategory = filterCategory === "All" || (JOB_CATEGORIES[q.queue] ?? "Other") === filterCategory;
    const matchesSearch = !search || q.queue.toLowerCase().includes(search.toLowerCase()) || formatQueueName(q.queue).toLowerCase().includes(search.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  // Aggregate KPIs
  const totalJobs = queues.length;
  const totalActive = queues.reduce((s, q) => s + q.active, 0);
  const totalFailed = queues.reduce((s, q) => s + q.failed, 0);
  const totalWaiting = queues.reduce((s, q) => s + q.waiting, 0);

  const lastRefreshed = dataUpdatedAt ? new Date(dataUpdatedAt).toLocaleTimeString() : null;

  return (
    <div className="op-page">
      {/* ── Header ── */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Scheduled Jobs</h1>
          <p className="op-page-subtitle">
            All background jobs managed by the job scheduler. Refreshes automatically every 30 seconds.
            {lastRefreshed && (
              <span className="op-text-muted" style={{ marginLeft: "0.5rem", fontSize: "0.8em" }}>
                Last updated: {lastRefreshed}
              </span>
            )}
          </p>
        </div>
        <div className="op-header-actions">
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => void qc.invalidateQueries({ queryKey: QUERY_KEY })}
            disabled={isLoading}
            aria-label="Refresh job list"
          >
            <RefreshCw className="w-4 h-4 mr-1" />
            Refresh
          </button>
        </div>
      </div>

      {/* ── KPI strip ── */}
      <div className="op-stats-grid">
        {[
          { label: "Total Jobs", value: totalJobs, color: "var(--op-accent)" },
          { label: "Active Now", value: totalActive, color: "var(--op-success)" },
          { label: "Waiting", value: totalWaiting, color: "var(--op-warning)" },
          { label: "Failed", value: totalFailed, color: totalFailed > 0 ? "var(--op-danger)" : "var(--op-muted)" },
        ].map((kpi) => (
          <KPICard key={kpi.label} label={kpi.label} value={kpi.value} color={kpi.color} isLoading={isLoading} />
        ))}
      </div>

      {/* ── Feedback banners ── */}
      {triggerSuccess && (
        <AlertBanner variant="success" onDismiss={() => setTriggerSuccess(null)}>
          {triggerSuccess}
        </AlertBanner>
      )}
      {triggerError && (
        <AlertBanner variant="danger" onDismiss={() => setTriggerError(null)}>
          {triggerError}
        </AlertBanner>
      )}

      {/* ── Filters ── */}
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        categories={categories}
        activeCategory={filterCategory}
        onCategoryChange={setFilterCategory}
      />

      {/* ── Table ── */}
      <div className="op-section-card" style={{ overflow: "hidden" }}>
        {isLoading && <LoadingState />}
        {isError && <EmptyState message={(error as Error).message} />}
        {!isLoading && !isError && filtered.length === 0 && (
          <EmptyState message={queues.length === 0 ? "No scheduled jobs found. The job service may be unavailable." : "No jobs match the current filter."} />
        )}

        {!isLoading && !isError && filtered.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table className="op-data-table" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th>Job Name</th>
                  <th style={{ width: "100px" }}>Category</th>
                  <th style={{ width: "120px" }}>Schedule</th>
                  <th style={{ width: "72px", textAlign: "center" }}>Waiting</th>
                  <th style={{ width: "72px", textAlign: "center" }}>Active</th>
                  <th style={{ width: "80px", textAlign: "center" }}>Completed</th>
                  <th style={{ width: "72px", textAlign: "center" }}>Failed</th>
                  <th style={{ width: "72px", textAlign: "center" }}>Delayed</th>
                  <th style={{ width: "100px" }} />
                </tr>
              </thead>
              <tbody>
                {filtered.map((job) => {
                  const isTriggering = triggeringQueue === job.queue && triggerMutation.isPending;
                  const category = JOB_CATEGORIES[job.queue] ?? "Other";
                  const schedule = CRON_DESCRIPTIONS[job.queue] ?? "—";

                  return (
                    <JobRow
                      key={job.queue}
                      job={job}
                      category={category}
                      schedule={schedule}
                      isTriggering={isTriggering}
                      triggerMutationPending={triggerMutation.isPending}
                      onTrigger={setTriggeringQueue}
                      onConfirm={triggerMutation.mutate}
                      onCancel={() => setTriggeringQueue(null)}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Info callout ── */}
      <div className="op-alert op-alert--info" style={{ marginTop: "var(--op-space-4)" }}>
        <strong>How it works:</strong> All jobs run via BullMQ queues backed by Redis. The{" "}
        <em>Completed</em> count reflects the last 100 successful runs retained per queue.{" "}
        <em>Failed</em> jobs are kept indefinitely for inspection. Use{" "}
        <strong>
          <span style={{ display: "inline-flex", alignItems: "center" }}>
            <Play className="w-3 h-3 mr-1" /> Run
          </span>
        </strong> to trigger an immediate execution outside the normal schedule. Admin access is required.
      </div>
    </div>
  );
}
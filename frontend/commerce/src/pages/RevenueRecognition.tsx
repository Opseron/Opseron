import React, { useState } from "react";
import { useCommerceRevenueRecognition } from "@workspace/api-client-react";

interface RecognitionEntry {
  id: string;
  periodStart: string;
  periodEnd: string;
  amount: string;
  currency: string;
  status: "scheduled" | "recognized" | "reversed";
  recognizedAt?: string;
  journalEntryId?: string;
}

interface DeferredRevenueSchedule {
  id: string;
  contractId: string;
  totalAmount: string;
  recognizedAmount: string;
  deferredAmount: string;
  currency: string;
  startDate: string;
  endDate: string;
  status: "pending" | "in_progress" | "completed";
  entries: RecognitionEntry[];
}


function formatCurrency(value: string | number, currency = "USD"): string {
  const num = typeof value === "string" ? parseFloat(value) : value;
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(num);
}

function ProgressBar({ value, max, color = "var(--op-accent)" }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div style={{ height: 8, background: "var(--op-border)", borderRadius: 4, overflow: "hidden" }}>
      <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 4, transition: "width 0.3s ease" }} />
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const badgeClass: Record<string, string> = {
    scheduled:   "op-badge--info",
    recognized:  "op-badge--success",
    reversed:    "op-badge--danger",
    pending:     "op-badge--neutral",
    in_progress: "op-badge--warning",
    completed:   "op-badge--success",
  };
  return (
    <span className={`op-badge ${badgeClass[status] ?? "op-badge--neutral"}`}>
      {status.replace("_", " ")}
    </span>
  );
}

function ScheduleTimeline({ schedule }: { schedule: DeferredRevenueSchedule }) {
  const [expanded, setExpanded] = useState(false);
  const total = parseFloat(schedule.totalAmount);
  const recognized = parseFloat(schedule.recognizedAmount);
  const deferred = parseFloat(schedule.deferredAmount);

  return (
    <div style={{
      border: "1px solid var(--op-border)",
      borderRadius: "8px",
      overflow: "hidden",
      marginBottom: "1rem",
    }}>
      {/* Header */}
      <button
        onClick={() => setExpanded(e => !e)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "1rem 1.25rem",
          background: "var(--op-bg)",
          border: "none",
          cursor: "pointer",
          textAlign: "left",
          gap: "1rem",
        }}
      >
        <div style={{ flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.5rem" }}>
            <span style={{ fontWeight: 600, fontSize: "0.9rem" }}>
              Contract {schedule.contractId.slice(0, 8)}…
            </span>
            <StatusBadge status={schedule.status} />
          </div>
          <div style={{ display: "flex", gap: "2rem", fontSize: "0.8rem", color: "var(--op-muted)" }}>
            <span>Total: <strong style={{ color: "var(--op-text)" }}>{formatCurrency(total, schedule.currency)}</strong></span>
            <span>Recognized: <strong style={{ color: "var(--op-success)" }}>{formatCurrency(recognized, schedule.currency)}</strong></span>
            <span>Deferred: <strong style={{ color: "var(--op-badge-blue)" }}>{formatCurrency(deferred, schedule.currency)}</strong></span>
            <span>{new Date(schedule.startDate).toLocaleDateString()} – {new Date(schedule.endDate).toLocaleDateString()}</span>
          </div>
          <div style={{ marginTop: "0.5rem" }}>
            <ProgressBar value={recognized} max={total} color="var(--op-success)" />
          </div>
        </div>
        <svg
          width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          style={{ transform: expanded ? "rotate(180deg)" : "none", transition: "transform 0.2s", flexShrink: 0 }}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {/* Recognition entries timeline */}
      {expanded && (
        <div style={{ padding: "1rem 1.25rem" }}>
          <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--op-muted)", marginBottom: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Recognition Schedule ({schedule.entries.length} periods)
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {schedule.entries.length === 0 ? (
              <div style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>No recognition entries.</div>
            ) : (
              schedule.entries.map((entry, idx) => (
                <div
                  key={entry.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "1rem",
                    padding: "0.625rem 0.75rem",
                    background: entry.status === "recognized" ? "var(--op-accent-lt)" : "var(--op-bg)",
                    borderRadius: "6px",
                    border: "1px solid var(--op-border)",
                    fontSize: "0.875rem",
                  }}
                >
                  <div style={{
                    width: "24px", height: "24px", borderRadius: "50%",
                    background: entry.status === "recognized" ? "var(--op-success)" : entry.status === "reversed" ? "var(--op-danger)" : "var(--op-border)",
                    color: entry.status === "recognized" || entry.status === "reversed" ? "#fff" : "var(--op-muted)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: "0.7rem", fontWeight: 700, flexShrink: 0,
                  }}>
                    {idx + 1}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 500 }}>
                      {new Date(entry.periodStart).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
                      {" – "}
                      {new Date(entry.periodEnd).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
                    </div>
                    {entry.recognizedAt && (
                      <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>
                        Recognized {new Date(entry.recognizedAt).toLocaleDateString()}
                        {entry.journalEntryId && ` · JE ${entry.journalEntryId}`}
                      </div>
                    )}
                  </div>
                  <div style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                    {formatCurrency(entry.amount, entry.currency)}
                  </div>
                  <StatusBadge status={entry.status} />
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function RevenueRecognition() {
  const { data: rawSchedules, isLoading, isError } = useCommerceRevenueRecognition();
  const raw = rawSchedules as unknown;
  const schedules: DeferredRevenueSchedule[] = Array.isArray(raw)
    ? (raw as DeferredRevenueSchedule[])
    : (raw && typeof raw === "object" && !Array.isArray(raw)
        ? ((raw as Record<string, unknown>)["data"] ?? (raw as Record<string, unknown>)["items"] ?? [])
        : []) as DeferredRevenueSchedule[];

  const totalDeferred = schedules.reduce((sum, s) => sum + parseFloat(s.deferredAmount), 0);
  const totalRecognized = schedules.reduce((sum, s) => sum + parseFloat(s.recognizedAmount), 0);

  if (isLoading) {
    return (
      <div className="op-page" style={{ alignItems: "center", paddingTop: "4rem" }}>
        <div className="op-spinner" />
      </div>
    );
  }

  if (isError) {
    return <div className="op-alert op-alert--danger">Failed to load revenue recognition schedules.</div>;
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div className="op-page-header-left">
          <h1 className="op-page-title">Revenue Recognition</h1>
        </div>
      </div>

      <div className="op-stats-grid op-grid op-grid--3">
        {[
          { label: "Total Deferred", value: formatCurrency(totalDeferred), color: "var(--op-badge-blue)" },
          { label: "Total Recognized", value: formatCurrency(totalRecognized), color: "var(--op-success)" },
          { label: "Active Schedules", value: schedules.filter(s => s.status !== "completed").length, color: "var(--op-accent)" },
        ].map(kpi => (
          <div key={kpi.label} className="op-stat-card">
            <div className="op-stat-card__label">{kpi.label}</div>
            <div className="op-stat-card__value" style={{ color: kpi.color }}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {schedules.length === 0 ? (
        <div className="op-empty-state">
          <div className="op-empty-state__title">No deferred revenue schedules found.</div>
        </div>
      ) : (
        schedules.map(schedule => (
          <ScheduleTimeline key={schedule.id} schedule={schedule} />
        ))
      )}
    </div>
  );
}

import React from "react";

interface ActivityCalendarSummary {
  totalScheduled?: number;
  overdueCount?: number;
  todayCount?: number;
  thisWeekCount?: number;
}

export function ActivityCalendarWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const d = data as ActivityCalendarSummary | null;

  const stats = [
    { label: "Scheduled", icon: "SCH", count: d?.totalScheduled, color: "var(--op-accent)" },
    { label: "Today",     icon: "TDY", count: d?.todayCount,      color: "var(--op-success)" },
    { label: "This Week", icon: "WK", count: d?.thisWeekCount,   color: "var(--op-chart-3)" },
    { label: "Overdue",   icon: "OVR",  count: d?.overdueCount,   color: "var(--op-badge-red)" },
  ];

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>Failed to load activity summary</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>Activity Calendar</div>
      {isLoading ? (
        <div className="grid-4" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
          {[1, 2, 3, 4].map(i => (
            <div key={i} style={{ height: 48, background: "var(--op-bg)", borderRadius: 6 }} />
          ))}
        </div>
      ) : (
        <div className="grid-4" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
          {stats.map(s => (
            <div key={s.label} style={{
              display: "flex", flexDirection: "column", alignItems: "center",
              padding: "6px 4px", borderRadius: 6,
              background: s.color + "10", border: `1px solid ${s.color}20` }}>
              <span style={{ fontSize: "1rem" }}>{s.icon}</span>
              <span style={{ fontSize: 14, fontWeight: 700, color: s.color }}>
                {s.count ?? "—"}
              </span>
              <span style={{ fontSize: 9, color: "var(--op-muted)", textAlign: "center" }}>{s.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

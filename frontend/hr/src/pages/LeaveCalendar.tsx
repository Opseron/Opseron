import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useListLeaveRequests } from "@workspace/api-client-react";
import type { LeaveRequest } from "@workspace/api-client-react";
import api from "@shared/lib/apiClient";

type ViewMode = "month" | "week";

const LEAVE_COLORS: Record<string, string> = {
  annual: "var(--op-accent)",
  sick: "var(--op-warning)",
  unpaid: "var(--op-muted)",
  parental: "var(--op-badge-purple)",
};

const LEAVE_BG: Record<string, string> = {
  annual: "var(--op-accent-lt)",
  sick: "var(--op-warning-bg)",
  unpaid: "var(--op-bg)",
  parental: "var(--op-accent-lt)",
};

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function isoDate(d: Date): string {
  return d.toISOString().split("T")[0] as string;
}

function getMonthDays(year: number, month: number): Date[] {
  const days: Date[] = [];
  const d = new Date(year, month, 1);
  while (d.getMonth() === month) {
    days.push(new Date(d));
    d.setDate(d.getDate() + 1);
  }
  return days;
}

function getWeekDays(anchor: Date): Date[] {
  // Monday-based week
  const day = anchor.getDay(); // 0=Sun
  const diff = (day === 0 ? -6 : 1 - day);
  const monday = new Date(anchor);
  monday.setDate(anchor.getDate() + diff);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}

function leavesOnDate(leaves: LeaveRequest[], date: Date): LeaveRequest[] {
  const ds = isoDate(date);
  return leaves.filter(l => {
    if (l.status !== "approved") return false;
    const start = l.startDate.split("T")[0] as string;
    const end = l.endDate.split("T")[0] as string;
    return ds >= start && ds <= end;
  });
}

export default function LeaveCalendar() {
  const { t } = useTranslation();
  const { data: requests, isLoading } = useListLeaveRequests();
  const leaves = Array.isArray(requests) ? requests as LeaveRequest[] : [];

  const { data: empMap } = useQuery<Record<string, string>>({
    queryKey: ["hr-employee-map"],
    queryFn: async () => {
      const raw = await api.get("/api/hr/employees");
      const list: { id: string; firstName?: string; lastName?: string; email?: string }[] = Array.isArray(raw.data) ? raw.data : raw.data?.items ?? raw.data?.employees ?? [];
      const map: Record<string, string> = {};
      for (const e of list) {
        map[e.id] = `${e.firstName ?? ""} ${e.lastName ?? ""}`.trim() || e.email || e.id.slice(0, 8);
      }
      return map;
    },
    staleTime: 120_000,
  });

  const empName = (id: string) => empMap?.[id] ?? id.slice(0, 8);

  const today = new Date();
  const [view, setView] = useState<ViewMode>("month");
  const [anchor, setAnchor] = useState(new Date(today.getFullYear(), today.getMonth(), 1));

  function prevPeriod() {
    if (view === "month") {
      setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1));
    } else {
      const d = new Date(anchor);
      d.setDate(d.getDate() - 7);
      setAnchor(d);
    }
  }

  function nextPeriod() {
    if (view === "month") {
      setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1));
    } else {
      const d = new Date(anchor);
      d.setDate(d.getDate() + 7);
      setAnchor(d);
    }
  }

  const monthDays = useMemo(() => getMonthDays(anchor.getFullYear(), anchor.getMonth()), [anchor]);
  const weekDays = useMemo(() => getWeekDays(anchor), [anchor]);

  // For month view: compute leading empty cells (Mon=0)
  const firstDayOfWeek = useMemo(() => {
    const d = monthDays[0];
    if (!d) return 0;
    const day = d.getDay(); // 0=Sun
    return day === 0 ? 6 : day - 1; // convert to Mon-based
  }, [monthDays]);

  const periodLabel = view === "month"
    ? `${MONTH_NAMES[anchor.getMonth()]} ${anchor.getFullYear()}`
    : (() => {
        const days = getWeekDays(anchor);
        const first = days[0];
        const last = days[6];
        if (!first || !last) return "";
        return `${first.toLocaleDateString()} – ${last.toLocaleDateString()}`;
      })();

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("hr.leaveCalendar", "Leave Calendar")}</h1>
          <p className="op-page-subtitle">{t("hr.leaveCalendarSubtitle", "Team leave overview")}</p>
        </div>
        <div className="op-header-actions" style={{ display: "flex", gap: "var(--op-space-2)", alignItems: "center" }}>
          <button
            className={`op-btn op-btn--sm ${view === "month" ? "op-btn--primary" : "op-btn--ghost"}`}
            onClick={() => setView("month")}
          >
            Month
          </button>
          <button
            className={`op-btn op-btn--sm ${view === "week" ? "op-btn--primary" : "op-btn--ghost"}`}
            onClick={() => setView("week")}
          >
            Week
          </button>
        </div>
      </div>

      {/* Navigation */}
      <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)" }}>
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={prevPeriod}>‹ Prev</button>
        <span style={{ fontWeight: 600, fontSize: "var(--op-text-base)", minWidth: "200px", textAlign: "center" }}>
          {periodLabel}
        </span>
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={nextPeriod}>Next ›</button>
      </div>

      {/* Legend */}
      <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)", flexWrap: "wrap" }}>
        {Object.entries(LEAVE_COLORS).map(([type, color]) => (
          <div key={type} style={{ display: "flex", alignItems: "center", gap: "var(--op-space-1)", fontSize: "var(--op-text-sm)" }}>
            <span style={{ width: 12, height: 12, borderRadius: 2, background: color, display: "inline-block" }} />
            <span style={{ textTransform: "capitalize" }}>{type}</span>
          </div>
        ))}
      </div>

      {isLoading && <div className="op-spinner" style={{ margin: "2rem auto" }} />}

      {!isLoading && view === "month" && (
        <div className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
          {/* Day headers */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: 1,
            marginBottom: "var(--op-space-1)",
          }}>
            {DAY_NAMES.map(d => (
              <div key={d} style={{
                textAlign: "center",
                fontSize: "var(--op-text-xs)",
                fontWeight: 600,
                color: "var(--op-muted)",
                padding: "var(--op-space-1)",
              }}>
                {d}
              </div>
            ))}
          </div>

          {/* Calendar grid */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: 1,
          }}>
            {/* Leading empty cells */}
            {Array.from({ length: firstDayOfWeek }, (_, i) => (
              <div key={`empty-${i}`} style={{ minHeight: 80 }} />
            ))}

            {monthDays.map(day => {
              const dayLeaves = leavesOnDate(leaves, day);
              const isToday = isoDate(day) === isoDate(today);
              return (
                <div
                  key={isoDate(day)}
                  style={{
                    minHeight: 80,
                    border: "1px solid var(--op-border)",
                    borderRadius: 4,
                    padding: "var(--op-space-1)",
                    background: isToday ? "var(--op-info-bg)" : "var(--op-bg)",
                  }}
                >
                  <div style={{
                    fontSize: "var(--op-text-xs)",
                    fontWeight: isToday ? 700 : 400,
                    color: isToday ? "var(--op-accent)" : "var(--op-text)",
                    marginBottom: 2,
                  }}>
                    {day.getDate()}
                  </div>
                  {dayLeaves.slice(0, 3).map(l => (
                    <div
                      key={l.id}
                      title={`${empName(l.employeeId)} — ${l.leaveType}`}
                      style={{
                        fontSize: "10px",
                        background: LEAVE_BG[l.leaveType] ?? "#eee",
                        color: LEAVE_COLORS[l.leaveType] ?? "#333",
                        borderLeft: `3px solid ${LEAVE_COLORS[l.leaveType] ?? "#333"}`,
                        borderRadius: 2,
                        padding: "1px 3px",
                        marginBottom: 1,
                        overflow: "hidden",
                        whiteSpace: "nowrap",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {l.leaveType}
                    </div>
                  ))}
                  {dayLeaves.length > 3 && (
                    <div style={{ fontSize: "10px", color: "var(--op-muted)" }}>
                      +{dayLeaves.length - 3} more
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!isLoading && view === "week" && (
        <div className="op-section-card" style={{ padding: "var(--op-space-4)", overflow: "auto" }}>
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: "var(--op-space-2)",
          }}>
            {weekDays.map(day => {
              const dayLeaves = leavesOnDate(leaves, day);
              const isToday = isoDate(day) === isoDate(today);
              return (
                <div key={isoDate(day)} style={{ minWidth: 100 }}>
                  <div style={{
                    textAlign: "center",
                    padding: "var(--op-space-2)",
                    fontWeight: 600,
                    fontSize: "var(--op-text-sm)",
                    background: isToday ? "var(--op-accent)" : "var(--op-bg)",
                    color: isToday ? "#fff" : "var(--op-text)",
                    borderRadius: "4px 4px 0 0",
                    border: "1px solid var(--op-border)",
                  }}>
                    <div>{DAY_NAMES[weekDays.indexOf(day)]}</div>
                    <div style={{ fontSize: "var(--op-text-xs)", fontWeight: 400 }}>
                      {day.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                    </div>
                  </div>
                  <div style={{
                    border: "1px solid var(--op-border)",
                    borderTop: "none",
                    borderRadius: "0 0 4px 4px",
                    minHeight: 120,
                    padding: "var(--op-space-1)",
                  }}>
                    {dayLeaves.length === 0 && (
                      <div style={{ fontSize: "10px", color: "var(--op-muted)", textAlign: "center", paddingTop: "var(--op-space-2)" }}>
                        —
                      </div>
                    )}
                    {dayLeaves.map(l => (
                      <div
                        key={l.id}
                        title={`${empName(l.employeeId)} — ${l.leaveType}`}
                        style={{
                          fontSize: "11px",
                          background: LEAVE_BG[l.leaveType] ?? "#eee",
                          color: LEAVE_COLORS[l.leaveType] ?? "#333",
                          borderLeft: `3px solid ${LEAVE_COLORS[l.leaveType] ?? "#333"}`,
                          borderRadius: 2,
                          padding: "2px 4px",
                          marginBottom: 2,
                        }}
                      >
                        <div style={{ fontWeight: 600, textTransform: "capitalize" }}>{l.leaveType}</div>
                        <div style={{ fontSize: "10px" }}>
                          {empName(l.employeeId)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}




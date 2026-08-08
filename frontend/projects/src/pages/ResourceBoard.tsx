import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { format, addDays, startOfWeek } from "date-fns";
import { useResourceAssignments, useUsers } from "../hooks";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Daily capacity in hours — standard 8h workday */
const DAILY_CAPACITY = 8;

/** Returns a background color based on utilization ratio */
function utilizationColor(hours: number): { bg: string; text: string } {
  if (hours === 0) return { bg: "transparent", text: "var(--op-muted)" };
  const ratio = hours / DAILY_CAPACITY;
  if (ratio > 1) return { bg: "var(--op-danger-bg)", text: "var(--op-badge-red)" };   // over-allocated — red
  if (ratio >= 0.75) return { bg: "var(--op-warning-bg)", text: "var(--op-warning)" }; // near capacity — yellow
  return { bg: "var(--op-accent-lt)", text: "var(--op-badge-green)" };                    // normal — green
}

type AssignmentTask = Record<string, unknown>;

export default function ResourceBoard() {
  const { t } = useTranslation();
  const [weekStart, setWeekStart] = useState<Date>(() =>
    startOfWeek(new Date(), { weekStartsOn: 1 })
  );

  const weekStr = format(weekStart, "yyyy-MM-dd");
  const { data: assignmentsData, isLoading, isError } = useResourceAssignments(weekStr);
  const { data: usersData } = useUsers();

  const users: Record<string, unknown>[] = Array.isArray(usersData)
    ? usersData
    : (usersData as { users?: Record<string, unknown>[] })?.users ?? [];

  const assignments: Record<string, AssignmentTask[]> =
    (assignmentsData as { assignments?: Record<string, AssignmentTask[]> })?.assignments ?? {};

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const assigneeIds = Object.keys(assignments);

  function userName(uid: string) {
    const u = users.find(u => String(u.id ?? u.userId ?? "") === uid);
    if (!u) return "Unknown";
    return `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || String(u.email ?? "Unknown");
  }

  function hoursForDay(tasks: AssignmentTask[], dayKey: string): number {
    return tasks
      .filter(t => t.dueDate && format(new Date(String(t.dueDate)), "yyyy-MM-dd") === dayKey)
      .reduce((sum, t) => sum + (Number(t.estimatedHours) || 0), 0);
  }

  return (
    <div className="op-page">
      {/* Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("projects.resourceBoard", "Resource Board")}</h1>
          <p className="op-page-subtitle">
            {t("projects.resourceBoardWeek", "Week of")} {format(weekStart, "MMM d, yyyy")}
          </p>
        </div>
        <div style={{ display: "flex", gap: "var(--op-space-2)", alignItems: "center" }}>
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => setWeekStart(d => addDays(d, -7))}>
            ← {t("common.prev", "Prev")}
          </button>
          <button
            className="op-btn op-btn--secondary op-btn--sm"
            onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }))}
          >
            {t("common.today", "Today")}
          </button>
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => setWeekStart(d => addDays(d, 7))}>
            {t("common.next", "Next")} →
          </button>
        </div>
      </div>

      {/* Legend */}
      <div style={{ display: "flex", gap: "var(--op-space-4)", marginBottom: "var(--op-space-4)", fontSize: "var(--op-text-xs)" }}>
        <span style={{ display: "flex", alignItems: "center", gap: "var(--op-space-1)" }}>
          <span style={{ width: 12, height: 12, borderRadius: 2, background: "var(--op-accent-lt)", display: "inline-block" }} />
          {t("projects.normal", "Normal (≤75%)")}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: "var(--op-space-1)" }}>
          <span style={{ width: 12, height: 12, borderRadius: 2, background: "var(--op-warning-bg)", display: "inline-block" }} />
          {t("projects.nearCapacity", "Near capacity (75–100%)")}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: "var(--op-space-1)" }}>
          <span style={{ width: 12, height: 12, borderRadius: 2, background: "var(--op-danger-bg)", display: "inline-block" }} />
          {t("projects.overAllocated", "Over-allocated (>100%)")}
        </span>
      </div>

      {/* Error state */}
      {isError && (
        <div className="op-section-card" style={{ padding: "var(--op-space-6)", textAlign: "center", color: "var(--op-danger)" }}>
          {t("common.errorLoading", "Failed to load resource data. Please try again.")}
        </div>
      )}

      {/* Loading state */}
      {isLoading && !isError && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "12rem" }}>
          <div className="op-spinner" />
        </div>
      )}

      {/* Grid */}
      {!isLoading && !isError && (
        <div className="op-section-card" style={{ overflow: "auto" }}>
          <table className="op-table" style={{ minWidth: 800 }}>
            <thead>
              <tr>
                <th style={{ width: 180 }}>{t("projects.assignee", "Assignee")}</th>
                {weekDays.map((d, i) => {
                  const isToday = format(d, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd");
                  const isWeekend = d.getDay() === 0 || d.getDay() === 6;
                  return (
                    <th
                      key={i}
                      style={{
                        textAlign: "center",
                        background: isToday
                          ? "var(--op-accent-lt)"
                          : isWeekend
                          ? "var(--op-gray-50)"
                          : "transparent",
                        color: isToday
                          ? "var(--op-accent)"
                          : isWeekend
                          ? "var(--op-muted)"
                          : "inherit",
                        fontWeight: isToday ? 700 : 600,
                      }}
                    >
                      <div>{DAYS[i]}</div>
                      <div style={{ fontSize: "var(--op-text-xs)", fontWeight: 400 }}>{format(d, "MMM d")}</div>
                    </th>
                  );
                })}
                <th style={{ textAlign: "center" }}>{t("projects.total", "Total")}</th>
              </tr>
            </thead>
            <tbody>
              {assigneeIds.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    style={{ textAlign: "center", padding: "var(--op-space-8)", color: "var(--op-muted)" }}
                  >
                    {t("projects.noAssignments", "No resource assignments found for this week.")}
                  </td>
                </tr>
              ) : (
                assigneeIds.map(uid => {
                  const tasks = assignments[uid] ?? [];
                  const totalHours = tasks.reduce((s, t) => s + (Number(t.estimatedHours) || 0), 0);

                  return (
                    <tr key={uid}>
                      {/* Assignee cell */}
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
                          <div
                            style={{
                              width: "2rem",
                              height: "2rem",
                              borderRadius: "50%",
                              background: "var(--op-accent-lt)",
                              color: "var(--op-accent)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontWeight: 700,
                              fontSize: "var(--op-text-sm)",
                              flexShrink: 0,
                            }}
                          >
                            {userName(uid).charAt(0).toUpperCase()}
                          </div>
                          <span style={{ fontSize: "var(--op-text-sm)", fontWeight: 500 }}>{userName(uid)}</span>
                        </div>
                      </td>

                      {/* Day cells */}
                      {weekDays.map((d, i) => {
                        const dayKey = format(d, "yyyy-MM-dd");
                        const hours = hoursForDay(tasks, dayKey);
                        const isWeekend = d.getDay() === 0 || d.getDay() === 6;
                        const { bg, text } = utilizationColor(hours);
                        return (
                          <td
                            key={i}
                            style={{
                              textAlign: "center",
                              padding: "var(--op-space-2)",
                              background: isWeekend && hours === 0 ? "var(--op-gray-50)" : bg,
                            }}
                          >
                            {hours > 0 ? (
                              <span
                                style={{
                                  display: "inline-block",
                                  padding: "2px 8px",
                                  borderRadius: 4,
                                  fontSize: "var(--op-text-sm)",
                                  fontWeight: 600,
                                  color: text,
                                }}
                              >
                                {hours}h
                              </span>
                            ) : (
                              <span style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)" }}>—</span>
                            )}
                          </td>
                        );
                      })}

                      {/* Weekly total */}
                      <td style={{ textAlign: "center", fontWeight: 700, fontSize: "var(--op-text-sm)" }}>
                        {totalHours > 0 ? `${totalHours}h` : "—"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

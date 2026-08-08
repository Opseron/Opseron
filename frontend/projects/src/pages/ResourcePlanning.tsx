import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { format, addDays, startOfWeek } from "date-fns";
import { useResourceAssignments, useUsers } from "../hooks";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const STATUS_COLOR: Record<string, string> = {
  todo: "var(--op-gray-400)", in_progress: "var(--op-info)", review: "var(--op-warning)", done: "var(--op-success)", blocked: "var(--op-danger)",
};

export default function ResourcePlanning() {
  const { t: _t } = useTranslation();
  const [weekStart, setWeekStart] = useState<Date>(() => {
    const d = new Date();
    return startOfWeek(d, { weekStartsOn: 1 });
  });

  const weekStr = format(weekStart, "yyyy-MM-dd");
  const { data: assignmentsData, isLoading } = useResourceAssignments(weekStr);
  const { data: usersData } = useUsers();

  const users: Record<string, unknown>[] = Array.isArray(usersData) ? usersData : ((usersData as Record<string, unknown> | undefined)?.users as Record<string, unknown>[] | undefined ?? []);
  const assignments: Record<string, Record<string, unknown>[]> = (assignmentsData as { assignments?: Record<string, Record<string, unknown>[]> })?.assignments ?? {};

  function userName(uid: string) {
    const u = users.find(u => String(u.id ?? u.userId ?? "") === uid);
    if (!u) return "Unknown User";
    return `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || String(u.email ?? "Unknown User");
  }

  function prevWeek() { setWeekStart(d => addDays(d, -7)); }
  function nextWeek() { setWeekStart(d => addDays(d, 7)); }

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const assigneeIds = Object.keys(assignments);

  return (
    <div className="op-page">
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--op-space-4)" }}>
        <div>
          <h1 style={{ fontSize: "var(--op-text-xl)", fontWeight: 700, margin: 0 }}>Resource Planning</h1>
          <p style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)", margin: 0 }}>
            Week of {format(weekStart, "MMM d, yyyy")}
          </p>
        </div>
        <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={prevWeek}>← Prev</button>
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }))}>Today</button>
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={nextWeek}>Next →</button>
        </div>
      </div>

      {isLoading ? (
        <div className="op-flex-center" style={{ height: "12rem" }}>
          <div className="op-spinner op-spinner--lg" />
        </div>
      ) : (
        <div className="op-section-card" style={{ overflow: "auto" }}>
          <table className="op-table" style={{ minWidth: 800 }}>
            <thead>
              <tr>
                <th style={{ width: 180 }}>Team Member</th>
                {weekDays.map((d, i) => {
                  const isToday = format(d, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd");
                  const isWeekend = d.getDay() === 0 || d.getDay() === 6;
                  return (
                    <th key={i} style={{
                      textAlign: "center",
                      background: isToday ? "var(--op-accent-lt)" : isWeekend ? "var(--op-gray-50)" : "transparent",
                      color: isToday ? "var(--op-accent)" : isWeekend ? "var(--op-muted)" : "inherit",
                      fontWeight: isToday ? 700 : 600,
                    }}>
                      <div>{DAYS[i]}</div>
                      <div style={{ fontSize: "var(--op-text-xs)", fontWeight: 400 }}>{format(d, "MMM d")}</div>
                    </th>
                  );
                })}
                <th style={{ textAlign: "center" }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {assigneeIds.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: "center", padding: "var(--op-space-8)", color: "var(--op-muted)" }}>
                    No task assignments found for this week.
                  </td>
                </tr>
              ) : assigneeIds.map(uid => {
                const tasks = assignments[uid] ?? [];
                // Group tasks by due date day
                const tasksByDay: Record<string, typeof tasks> = {};
                for (const t of tasks) {
                  if (!t.dueDate) continue;
                  const dayKey = format(new Date(String(t.dueDate)), "yyyy-MM-dd");
                  if (!tasksByDay[dayKey]) tasksByDay[dayKey] = [];
                  tasksByDay[dayKey].push(t);
                }
                const totalHours = tasks.reduce((s, t) => s + (Number(t.estimatedHours) || 0), 0);

                return (
                  <tr key={uid}>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
                        <div style={{ width: "2rem", height: "2rem", borderRadius: "50%", background: "var(--op-accent-lt)", color: "var(--op-accent)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: "var(--op-text-sm)", flexShrink: 0 }}>
                          {userName(uid).charAt(0).toUpperCase()}
                        </div>
                        <span style={{ fontSize: "var(--op-text-sm)", fontWeight: 500 }}>{userName(uid)}</span>
                      </div>
                    </td>
                    {weekDays.map((d, i) => {
                      const dayKey = format(d, "yyyy-MM-dd");
                      const dayTasks = tasksByDay[dayKey] ?? [];
                      const isWeekend = d.getDay() === 0 || d.getDay() === 6;
                      return (
                          <td key={i} style={{ verticalAlign: "top", padding: "var(--op-space-1)", background: isWeekend ? "var(--op-gray-50)" : "transparent", minWidth: 100 }}>
                            {dayTasks.map(t => (
                              <div key={String(t.id)} style={{
                                fontSize: "var(--op-text-xs)", padding: "var(--op-space-0-5) var(--op-space-1-5)", borderRadius: "var(--op-radius-sm)", marginBottom: "var(--op-space-0-5)",
                                background: STATUS_COLOR[String(t.status)] ?? "var(--op-gray-400)",
                                color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                              }} title={String(t.title)}>
                              {String(t.title)}
                              {t.estimatedHours ? ` (${t.estimatedHours}h)` : ""}
                            </div>
                          ))}
                        </td>
                      );
                    })}
                    <td style={{ textAlign: "center", fontWeight: 600, fontSize: "var(--op-text-sm)" }}>
                      {totalHours > 0 ? `${totalHours}h` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

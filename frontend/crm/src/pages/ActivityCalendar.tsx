import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useListCrmActivities,
  getListCrmActivitiesQueryKey,
} from "@workspace/api-client-react";
import type { CrmActivity } from "@workspace/api-client-react";
import { toast } from "sonner";
import { customFetch } from "@workspace/api-client-react";
import { AlertTriangle } from "lucide-react";

type ViewMode = "day" | "week" | "month";

type ActivityOutcome = "reached" | "voicemail" | "no_answer" | "completed" | "cancelled";

const ACTIVITY_COLORS: Record<string, string> = {
  call: "var(--op-accent)",
  email: "var(--op-chart-3)",
  meeting: "var(--op-success)",
  task: "var(--op-chart-2)",
  note: "var(--op-muted)",
  demo: "var(--op-danger)",
  "site visit": "var(--op-badge-green)",
};

const ACTIVITY_TYPES = ["call", "email", "meeting", "task", "note", "demo", "site visit"];

const OUTCOME_OPTIONS: { value: ActivityOutcome; label: string }[] = [
  { value: "reached", label: "Reached" },
  { value: "voicemail", label: "Left Voicemail" },
  { value: "no_answer", label: "No Answer" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function startOfWeek(date: Date) {
  const d = new Date(date);
  d.setDate(d.getDate() - d.getDay());
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date: Date, n: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function getMonthGrid(year: number, month: number): Date[] {
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const grid: Date[] = [];
  for (let i = 0; i < first.getDay(); i++) grid.push(addDays(first, -first.getDay() + i));
  for (let d = 1; d <= last.getDate(); d++) grid.push(new Date(year, month, d));
  const remaining = 7 - (grid.length % 7);
  if (remaining < 7) for (let i = 1; i <= remaining; i++) grid.push(addDays(last, i));
  return grid;
}

function isOverdue(activity: CrmActivity): boolean {
  if (!activity.dueDate) return false;
  if (activity.status === "done" || activity.status === "cancelled") return false;
  return new Date(activity.dueDate) < new Date();
}

// ── Outcome Modal ──────────────────────────────────────────────────────────────

interface OutcomeModalProps {
  activity: CrmActivity;
  onClose: () => void;
  onSaved: () => void;
}

function OutcomeModal({ activity, onClose, onSaved }: OutcomeModalProps) {
  const { t } = useTranslation();
  const [outcome, setOutcome] = useState<ActivityOutcome | "">("");
  const [notes, setNotes] = useState("");

  const mutation = useMutation({
    mutationFn: async () => {
      return customFetch<unknown>(`/api/crm/activities/${activity.id}/outcome`, {
        method: "PATCH",
        body: JSON.stringify({ outcome, notes: notes || undefined }),
      });
    },
    onSuccess: () => {
      toast.success("Outcome logged successfully");
      onSaved();
      onClose();
    },
    onError: () => {
      toast.error("Failed to log outcome");
    },
  });

  const color = ACTIVITY_COLORS[activity.activityType] ?? "var(--op-muted)";
  const overdue = isOverdue(activity);

  return (
    <div
      style={{
        position: "fixed", inset: 0, background: "var(--op-overlay-strong)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000,
      }}
      onClick={onClose}
    >
      <div
        className="op-section-card"
        style={{ width: "500px", padding: "1.5rem", maxHeight: "85vh", overflow: "auto" }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "1.25rem" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "1rem" }}>{activity.subject}</h3>
            <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.4rem", flexWrap: "wrap" }}>
              <span className="op-badge" style={{ background: color + "20", color, fontSize: "0.7rem" }}>
                {activity.activityType}
              </span>
              {overdue && (
                <span className="op-badge" style={{ background: "var(--op-danger-bg)", color: "var(--op-badge-red)", fontSize: "0.7rem" }}>
                  {t("common.overdue", "Overdue")}
                </span>
              )}
              {activity.status === "done" && (
                <span className="op-badge" style={{ background: "var(--op-success-bg)", color: "var(--op-badge-green)", fontSize: "0.7rem" }}>
                  {t("status.done", "Done")}
                </span>
              )}
            </div>
          </div>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>{t("actions.close", "Close")}</button>
        </div>

        {/* Activity details */}
        <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem", fontSize: "0.875rem", marginBottom: "1.25rem" }}>
          <div><span style={{ color: "var(--op-muted)" }}>Status:</span> {activity.status}</div>
          <div><span style={{ color: "var(--op-muted)" }}>Entity:</span> {activity.entityType} ({activity.entityId})</div>
          {activity.dueDate && (
            <div>
              <span style={{ color: "var(--op-muted)" }}>Due:</span>{" "}
              <span style={{ color: overdue ? "var(--op-badge-red)" : undefined }}>
                {new Date(activity.dueDate).toLocaleString()}
                {overdue && " — overdue"}
              </span>
            </div>
          )}
          {activity.description && (
            <div><span style={{ color: "var(--op-muted)" }}>Notes:</span> {activity.description}</div>
          )}
        </div>

        {/* Outcome form */}
        <div style={{ borderTop: "1px solid var(--op-border)", paddingTop: "1rem" }}>
          <div style={{ fontWeight: 600, marginBottom: "0.75rem", fontSize: "0.875rem" }}>Log Outcome</div>

          <div style={{ marginBottom: "0.75rem" }}>
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 500, marginBottom: "0.35rem" }}>
              Outcome <span style={{ color: "var(--op-badge-red)" }}>*</span>
            </label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
              {OUTCOME_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setOutcome(opt.value)}
                  style={{
                    padding: "0.35rem 0.75rem",
                    borderRadius: "20px",
                    border: `1px solid ${outcome === opt.value ? color : "var(--op-border)"}`,
                    background: outcome === opt.value ? color + "20" : "transparent",
                    color: outcome === opt.value ? color : "var(--op-text)",
                    fontSize: "0.8rem",
                    cursor: "pointer",
                    fontWeight: outcome === opt.value ? 600 : 400,
                    transition: "all 0.15s",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: "1rem" }}>
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 500, marginBottom: "0.35rem" }}>
              Notes (optional)
            </label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={3}
              placeholder="Add any notes about this activity..."
              style={{
                width: "100%", padding: "0.5rem 0.75rem",
                border: "1px solid var(--op-border)", borderRadius: "6px",
                fontSize: "0.875rem", resize: "vertical", boxSizing: "border-box",
                fontFamily: "inherit",
              }}
            />
          </div>

          <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>Cancel</button>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              disabled={!outcome || mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              {mutation.isPending ? "Saving…" : "Save Outcome"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────

export default function ActivityCalendar() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [view, setView] = useState<ViewMode>("month");
  const [current, setCurrent] = useState(new Date());
  const [selectedActivity, setSelectedActivity] = useState<CrmActivity | null>(null);

  // Filters
  const [filterType, setFilterType] = useState<string>("");
  const [filterAssignee, setFilterAssignee] = useState<string>("");

  const { data: activities } = useListCrmActivities();

  // Overdue activities from dedicated endpoint
  const { data: overdueActivities } = useQuery<CrmActivity[]>({
    queryKey: ["crm-activities-overdue"],
    queryFn: async () => {
      try {
        return await customFetch<CrmActivity[]>("/api/crm/activities/overdue");
      } catch {
        return [];
      }
    },
    staleTime: 60_000,
  });

  const overdueIds = useMemo(() => new Set((overdueActivities ?? []).map(a => a.id)), [overdueActivities]);

  const list = Array.isArray(activities) ? activities as CrmActivity[] : [];
  const scheduled = list.filter(a => a.dueDate);

  // Unique assignees for filter dropdown
  const assignees = useMemo(() => {
    const ids = [...new Set(scheduled.map(a => a.assignedToUserId))];
    return ids;
  }, [scheduled]);

  // Apply filters
  const filtered = useMemo(() => {
    return scheduled.filter(a => {
      if (filterType && a.activityType !== filterType) return false;
      if (filterAssignee && a.assignedToUserId !== filterAssignee) return false;
      return true;
    });
  }, [scheduled, filterType, filterAssignee]);

  function activitiesForDay(day: Date): CrmActivity[] {
    return filtered.filter(a => isSameDay(new Date(a.dueDate!), day));
  }

  // Navigation
  function prev() {
    if (view === "month") setCurrent(d => new Date(d.getFullYear(), d.getMonth() - 1, 1));
    else if (view === "week") setCurrent(d => addDays(d, -7));
    else setCurrent(d => addDays(d, -1));
  }
  function next() {
    if (view === "month") setCurrent(d => new Date(d.getFullYear(), d.getMonth() + 1, 1));
    else if (view === "week") setCurrent(d => addDays(d, 7));
    else setCurrent(d => addDays(d, 1));
  }
  function goToday() { setCurrent(new Date()); }

  const title = useMemo(() => {
    if (view === "month") return `${MONTHS[current.getMonth()]} ${current.getFullYear()}`;
    if (view === "week") {
      const ws = startOfWeek(current);
      const we = addDays(ws, 6);
      return `${MONTHS[ws.getMonth()]} ${ws.getDate()} – ${ws.getMonth() !== we.getMonth() ? MONTHS[we.getMonth()] + " " : ""}${we.getDate()}, ${we.getFullYear()}`;
    }
    return `${DAYS[current.getDay()]}, ${MONTHS[current.getMonth()]} ${current.getDate()}, ${current.getFullYear()}`;
  }, [view, current]);

  const monthGrid = useMemo(() => {
    if (view !== "month") return [];
    return getMonthGrid(current.getFullYear(), current.getMonth());
  }, [view, current]);

  const weekDays = useMemo(() => {
    if (view !== "week") return [];
    const ws = startOfWeek(current);
    return Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  }, [view, current]);

  function ActivityChip({ activity }: { activity: CrmActivity }) {
    const color = ACTIVITY_COLORS[activity.activityType] ?? "var(--op-muted)";
    const overdue = overdueIds.has(activity.id);
    return (
      <div
        onClick={() => setSelectedActivity(activity)}
        style={{
          background: overdue ? "var(--op-danger-bg)" : color + "20",
          color: overdue ? "var(--op-badge-red)" : color,
          border: `1px solid ${overdue ? "var(--op-danger-bg)" : color + "40"}`,
          borderRadius: "4px", padding: "2px 6px", fontSize: "0.7rem",
          cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          marginBottom: "2px",
          display: "flex", alignItems: "center", gap: "3px",
        }}
        title={`${activity.subject}${overdue ? " (overdue)" : ""}`}
      >
        {overdue && <AlertTriangle size={10} color="var(--op-badge-red)" />}
        {activity.subject}
      </div>
    );
  }

  const today = new Date();
  const overdueCount = filtered.filter(a => overdueIds.has(a.id)).length;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("crm.activityCalendar")}</h1>
          <p className="op-page-subtitle">
            All scheduled activities across accounts, contacts, and opportunities
            {overdueCount > 0 && (
              <span className="op-badge" style={{
                marginLeft: "var(--space-3)", background: "var(--op-danger-bg)", color: "var(--op-badge-red)",
                fontSize: "var(--text-xs)",
              }}>
                {overdueCount} overdue
              </span>
            )}
          </p>
        </div>
        <div className="op-header-actions" style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", flexWrap: "wrap" }}>
          <div className="op-btn-group" style={{ display: "flex", border: "1px solid var(--op-border)", borderRadius: "var(--radius-md)", overflow: "hidden" }}>
            {(["day", "week", "month"] as ViewMode[]).map(v => (
              <button
                key={v}
                className={`op-btn op-btn--sm ${view === v ? "op-btn--primary" : "op-btn--ghost"}`}
                style={{ borderRadius: 0, borderRight: v !== "month" ? "1px solid var(--op-border)" : "none" }}
                onClick={() => setView(v)}
              >
                {v.charAt(0).toUpperCase() + v.slice(1)}
              </button>
            ))}
          </div>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={goToday}>Today</button>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={prev}>‹</button>
          <span style={{ minWidth: "12.5rem", textAlign: "center", fontWeight: 600, fontSize: "var(--text-sm)" }}>{title}</span>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={next}>›</button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="op-section-card" style={{
        display: "flex", gap: "var(--space-3)", alignItems: "center", flexWrap: "wrap",
        padding: "var(--space-3) var(--space-4)", marginBottom: "var(--space-4)",
      }}>
        <span style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--op-muted)" }}>Filter:</span>

        <select
          value={filterType}
          onChange={e => setFilterType(e.target.value)}
          className="op-input"
          style={{
            padding: "var(--space-1) var(--space-2)", width: "auto",
            fontSize: "var(--text-xs)",
            background: filterType ? "var(--op-badge-blue-bg)" : "var(--op-surface)",
            color: filterType ? "var(--op-badge-blue)" : undefined,
          }}
        >
          <option value="">All Types</option>
          {ACTIVITY_TYPES.map(t => (
            <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
          ))}
        </select>

        <select
          value={filterAssignee}
          onChange={e => setFilterAssignee(e.target.value)}
          className="op-input"
          style={{
            padding: "var(--space-1) var(--space-2)", width: "auto",
            fontSize: "var(--text-xs)",
            background: filterAssignee ? "var(--op-badge-blue-bg)" : "var(--op-surface)",
            color: filterAssignee ? "var(--op-badge-blue)" : undefined,
          }}
        >
          <option value="">All Assignees</option>
          {assignees.map(id => (
            <option key={id} value={id}>{id}</option>
          ))}
        </select>

        {(filterType || filterAssignee) && (
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}
            onClick={() => { setFilterType(""); setFilterAssignee(""); }}
          >
            {t("actions.clear", "Clear")} {t("common.filters", "filters")}
          </button>
        )}

        {/* Legend */}
        <div style={{ marginLeft: "auto", display: "flex", gap: "var(--space-3)", alignItems: "center", flexWrap: "wrap" }}>
          {Object.entries(ACTIVITY_COLORS).slice(0, 5).map(([type, color]) => (
            <span key={type} style={{ display: "flex", alignItems: "center", gap: "var(--space-1)", fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
              <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: color, display: "inline-block" }} />
              {type}
            </span>
          ))}
          <span style={{ display: "flex", alignItems: "center", gap: "var(--space-1)", fontSize: "var(--text-xs)", color: "var(--op-badge-red)" }}>
            <AlertTriangle size={12} color="var(--op-badge-red)" /> overdue
          </span>
        </div>
      </div>

      {/* Month View */}
      {view === "month" && (
        <div className="op-section-card" style={{ overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", borderBottom: "1px solid var(--op-border)" }}>
            {DAYS.map(d => (
              <div key={d} style={{ padding: "0.5rem", textAlign: "center", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-muted)" }}>{d}</div>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)" }}>
            {monthGrid.map((day, i) => {
              const isCurrentMonth = day.getMonth() === current.getMonth();
              const isToday = isSameDay(day, today);
              const dayActivities = activitiesForDay(day);
              const hasOverdue = dayActivities.some(a => overdueIds.has(a.id));
              return (
                <div key={i} style={{
                  minHeight: "100px", padding: "0.5rem",
                  borderRight: (i + 1) % 7 !== 0 ? "1px solid var(--op-border)" : undefined,
                  borderBottom: i < monthGrid.length - 7 ? "1px solid var(--op-border)" : undefined,
                  background: isToday ? "var(--op-accent-lt)" : undefined,
                  opacity: isCurrentMonth ? 1 : 0.4,
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                    <div style={{
                      fontSize: "0.8rem", fontWeight: isToday ? 700 : 400,
                      color: isToday ? "var(--op-accent-dk)" : "var(--op-text)",
                    }}>{day.getDate()}</div>
                    {hasOverdue && <AlertTriangle size={10} color="var(--op-badge-red)" />}
                  </div>
                  {dayActivities.slice(0, 3).map(a => <ActivityChip key={a.id} activity={a} />)}
                  {dayActivities.length > 3 && (
                    <div style={{ fontSize: "0.65rem", color: "var(--op-muted)" }}>+{dayActivities.length - 3} more</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Week View */}
      {view === "week" && (
        <div className="op-section-card" style={{ overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)" }}>
            {weekDays.map((day, i) => {
              const isToday = isSameDay(day, today);
              const dayActivities = activitiesForDay(day);
              return (
                <div key={i} style={{
                  borderRight: i < 6 ? "1px solid var(--op-border)" : undefined,
                  minHeight: "400px",
                }}>
                  <div style={{
                    padding: "0.75rem 0.5rem", textAlign: "center",
                    borderBottom: "1px solid var(--op-border)",
                    background: isToday ? "var(--op-accent-lt)" : undefined,
                  }}>
                    <div style={{ fontSize: "0.7rem", color: "var(--op-muted)" }}>{DAYS[day.getDay()]}</div>
                    <div style={{ fontWeight: isToday ? 700 : 400, color: isToday ? "var(--op-accent-dk)" : undefined }}>
                      {day.getDate()}
                    </div>
                  </div>
                  <div style={{ padding: "0.5rem" }}>
                    {dayActivities.map(a => <ActivityChip key={a.id} activity={a} />)}
                    {dayActivities.length === 0 && (
                      <div style={{ fontSize: "0.7rem", color: "var(--op-muted)", textAlign: "center", marginTop: "1rem" }}>—</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Day View */}
      {view === "day" && (
        <div className="op-section-card" style={{ padding: "1.5rem" }}>
          <div style={{ marginBottom: "1rem", fontWeight: 600 }}>
            {activitiesForDay(current).length} activities scheduled
          </div>
          {activitiesForDay(current).length === 0 ? (
            <div style={{ textAlign: "center", padding: "3rem", color: "var(--op-muted)" }}>No activities scheduled for this day.</div>
          ) : (
            activitiesForDay(current).map(activity => {
              const color = ACTIVITY_COLORS[activity.activityType] ?? "var(--op-muted)";
              const overdue = overdueIds.has(activity.id);
              return (
                <div
                  key={activity.id}
                  className="op-section-card"
                  style={{
                    padding: "1rem", marginBottom: "0.75rem",
                    borderLeft: `4px solid ${overdue ? "var(--op-badge-red)" : color}`,
                    cursor: "pointer",
                    background: overdue ? "var(--op-danger-bg)" : undefined,
                  }}
                  onClick={() => setSelectedActivity(activity)}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <span style={{ fontWeight: 600 }}>{activity.subject}</span>
                    <div style={{ display: "flex", gap: "0.4rem" }}>
                      {overdue && (
                        <span className="op-badge" style={{ background: "var(--op-danger-bg)", color: "var(--op-badge-red)", fontSize: "0.7rem", display: "inline-flex", alignItems: "center", gap: 4 }}><AlertTriangle size={11} /> Overdue</span>
                      )}
                      <span className="op-badge" style={{ background: color + "20", color }}>{activity.activityType}</span>
                    </div>
                  </div>
                  {activity.dueDate && (
                    <div style={{ fontSize: "0.75rem", color: overdue ? "var(--op-badge-red)" : "var(--op-muted)", marginTop: "0.25rem" }}>
                      {new Date(activity.dueDate).toLocaleTimeString()}
                    </div>
                  )}
                  {activity.description && (
                    <p style={{ margin: "0.5rem 0 0", fontSize: "0.875rem", color: "var(--op-muted)" }}>{activity.description}</p>
                  )}
                  <div style={{ marginTop: "0.5rem" }}>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                style={{ fontSize: "var(--text-xs)", color, background: color + "15", border: `1px solid ${color}30` }}
                onClick={e => { e.stopPropagation(); setSelectedActivity(activity); }}
              >
                Log Outcome
              </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Outcome Modal */}
      {selectedActivity && (
        <OutcomeModal
          activity={selectedActivity}
          onClose={() => setSelectedActivity(null)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: getListCrmActivitiesQueryKey() });
            qc.invalidateQueries({ queryKey: ["crm-activities-overdue"] });
          }}
        />
      )}
    </div>
  );
}

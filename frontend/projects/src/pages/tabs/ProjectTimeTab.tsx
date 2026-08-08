import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { useProjectTasks, useCreateTimeLog } from "../../hooks";

const STATUS_COLOR: Record<string, string> = { todo: "gray", in_progress: "blue", review: "yellow", done: "green", blocked: "red" };

export default function ProjectTimeTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: tasksData } = useProjectTasks(idSafe);
  const [selectedTaskId, setSelectedTaskId] = useState("");
  const [timeForm, setTimeForm] = useState({ hours: "", description: "", loggedAt: "" });
  const createTimeLog = useCreateTimeLog(selectedTaskId, idSafe);

  const tasks: Record<string, unknown>[] = Array.isArray(tasksData)
    ? tasksData
    : (tasksData as Record<string, unknown[]> | undefined)?.items ?? (tasksData as Record<string, unknown[]> | undefined)?.tasks ?? (tasksData as Record<string, unknown[]> | undefined)?.data ?? [];

  const totalLogged = tasks.reduce((s, t) => s + (Number(t.loggedHours) || 0), 0);
  const totalEstimated = tasks.reduce((s, t) => s + (Number(t.estimatedHours) || 0), 0);

  async function handleLogTime(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTaskId) return;
    await createTimeLog.mutateAsync({
      hours: parseInt(timeForm.hours, 10),
      description: timeForm.description || undefined,
      loggedAt: timeForm.loggedAt ? `${timeForm.loggedAt}T00:00:00.000Z` : undefined,
    });
    setTimeForm({ hours: "", description: "", loggedAt: "" });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Summary */}
      <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
        {[
          { label: t("projects.totalLogged", "Total Logged"), value: `${totalLogged}h` },
          { label: t("projects.totalEstimated", "Total Estimated"), value: totalEstimated ? `${totalEstimated}h` : "—" },
          { label: t("projects.completion", "Completion"), value: totalEstimated ? `${Math.round((totalLogged / totalEstimated) * 100)}%` : "—" },
        ].map((card) => (
          <div key={card.label} className="op-section-card" style={{ padding: 16 }}>
            <div style={{ fontSize: 11, color: "var(--op-muted)", marginBottom: 4 }}>{card.label}</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{card.value}</div>
          </div>
        ))}
      </div>

      {/* Log time form */}
      <div className="op-section-card">
        <div className="op-section-card__header"><span className="op-section-card__title">{t("projects.logTime", "Log Time")}</span></div>
        <div className="op-section-card__body">
          <form onSubmit={handleLogTime} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="grid-weighted" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 12 }}>
              <div className="op-form-group" style={{ margin: 0 }}>
                <label className="op-form-label">{t("projects.task", "Task")} *</label>
                <select className="op-input" value={selectedTaskId}
                  onChange={(e) => setSelectedTaskId(e.target.value)} required>
                  <option value="">Select a task…</option>
                  {tasks.filter((tk) => tk.status !== "done").map((tk) => (
                    <option key={String(tk.id)} value={String(tk.id)}>
                      {String(tk.title)}{tk.estimatedHours ? ` (est. ${tk.estimatedHours}h, logged ${tk.loggedHours ?? 0}h)` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="op-form-group" style={{ margin: 0 }}>
                <label className="op-form-label">{t("projects.hours", "Hours")} *</label>
                <input className="op-input" type="number" min="1" max="24" required value={timeForm.hours}
                  onChange={(e) => setTimeForm((p) => ({ ...p, hours: e.target.value }))} placeholder="e.g. 2" />
              </div>
              <div className="op-form-group" style={{ margin: 0 }}>
                <label className="op-form-label">{t("common.date", "Date")}</label>
                <input className="op-input" type="date" value={timeForm.loggedAt}
                  onChange={(e) => setTimeForm((p) => ({ ...p, loggedAt: e.target.value }))} />
              </div>
            </div>
            <div className="op-form-group" style={{ margin: 0 }}>
              <label className="op-form-label">{t("common.description", "Description")}</label>
              <input className="op-input" value={timeForm.description}
                onChange={(e) => setTimeForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="What did you work on?" />
            </div>
            <div>
              <button type="submit" className="op-btn op-btn--primary op-btn--sm"
                disabled={createTimeLog.isPending || !selectedTaskId}>
                {createTimeLog.isPending ? "Logging…" : t("projects.logTime", "Log Time")}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Per-task time summary */}
      <div className="op-section-card">
        <div className="op-section-card__header"><span className="op-section-card__title">Time by Task</span></div>
        <div className="op-section-card__body" style={{ padding: 0 }}>
          <table className="op-table">
            <thead>
              <tr><th>Task</th><th>Status</th><th>Estimated</th><th>Logged</th><th>Remaining</th></tr>
            </thead>
            <tbody>
              {tasks.filter((t) => t.estimatedHours || t.loggedHours).map((t) => {
                const est = Number(t.estimatedHours) || 0;
                const logged = Number(t.loggedHours) || 0;
                const remaining = est > 0 ? est - logged : null;
                const over = remaining !== null && remaining < 0;
                return (
                  <tr key={String(t.id)}>
                    <td style={{ fontWeight: 500 }}>{String(t.title)}</td>
                    <td>
                      <span className={`op-badge op-badge--${STATUS_COLOR[String(t.status)] ?? "gray"}`} style={{ fontSize: "0.6rem", textTransform: "capitalize" }}>
                        {String(t.status).replace(/_/g, " ")}
                      </span>
                    </td>
                    <td style={{ color: "var(--op-muted)" }}>{est ? `${est}h` : "—"}</td>
                    <td style={{ fontWeight: 600 }}>{logged ? `${logged}h` : "—"}</td>
                    <td style={{ color: over ? "var(--op-danger)" : "var(--op-muted)", fontWeight: over ? 600 : 400 }}>
                      {remaining !== null ? (over ? `+${Math.abs(remaining)}h over` : `${remaining}h left`) : "—"}
                    </td>
                  </tr>
                );
              })}
              {tasks.filter((t) => t.estimatedHours || t.loggedHours).length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", color: "var(--op-muted)", padding: 24 }}>
                    No time data yet. Log time on tasks above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

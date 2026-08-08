import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { format, isPast } from "date-fns";
import { useMilestones, useCreateMilestone, useCompleteMilestone } from "../../hooks";
import { Check, X } from "lucide-react";

function toISO(val: string) {
  if (!val) return undefined;
  return val.includes("T") ? val : `${val}T00:00:00.000Z`;
}

export default function ProjectMilestonesTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: milestonesData } = useMilestones(idSafe);
  const createMilestone = useCreateMilestone();
  const completeMilestone = useCompleteMilestone();

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", dueDate: "" });

  const milestones: Record<string, unknown>[] = Array.isArray(milestonesData)
    ? milestonesData
    : (milestonesData as Record<string, unknown[]> | undefined)?.items ?? (milestonesData as Record<string, unknown[]> | undefined)?.milestones ?? (milestonesData as Record<string, unknown[]> | undefined)?.data ?? [];

  async function handleAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload: { projectId: string; name: string; description?: string; dueDate?: string } = {
      projectId: idSafe,
      name: form.name,
    };
    if (form.description) payload.description = form.description;
    if (form.dueDate) payload.dueDate = toISO(form.dueDate);
    await createMilestone.mutateAsync(payload);
    setForm({ name: "", description: "", dueDate: "" });
    setShowAdd(false);
  }

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("projects.milestones", "Milestones")} ({milestones.length})</span>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowAdd(true)}>
          + {t("projects.addMilestone", "Add Milestone")}
        </button>
      </div>
      <div className="op-section-card__body" style={{ padding: 0 }}>
        {milestones.length === 0 ? (
          <div style={{ padding: 32, textAlign: "center" }}>
            <p className="text-muted text-sm">{t("projects.noMilestones", "No milestones yet")}</p>
            <button className="op-btn op-btn--primary op-btn--sm" style={{ marginTop: 12 }} onClick={() => setShowAdd(true)}>
              {t("projects.createFirstMilestone", "Create first milestone")}
            </button>
          </div>
        ) : (
          <table className="op-table">
            <thead>
              <tr>
                <th>{t("projects.milestone", "Milestone")}</th>
                <th>{t("common.dueDate", "Due Date")}</th>
                <th>{t("common.status", "Status")}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {milestones.map((m) => {
                const isComplete = !!m.completedAt;
                const isOverdue = !!(m.dueDate && !isComplete && isPast(new Date(String(m.dueDate))));
                return (
                  <tr key={String(m.id)}>
                    <td style={{ fontWeight: 500 }}>{String(m.name ?? m.title ?? "—")}</td>
                    <td style={{ fontSize: 12, color: isOverdue ? "var(--op-danger)" : "var(--op-muted)" }}>
                      {m.dueDate ? format(new Date(String(m.dueDate)), "MMM d, yyyy") : "—"}
                      {isOverdue && " (overdue)"}
                    </td>
                    <td>
                      <span className={`op-badge op-badge--${isComplete ? "green" : isOverdue ? "red" : "gray"}`}>
                        {isComplete ? "Complete" : isOverdue ? "Overdue" : "Pending"}
                      </span>
                    </td>
                    <td>
                      {!isComplete && (
                        <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => completeMilestone.mutate({ projectId: idSafe, milestoneId: String(m.id) })}>
                          <Check size={14} /> Complete
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t("projects.addMilestone", "Add Milestone")}</h2>
              <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={() => setShowAdd(false)}><X size={14} /></button>
            </div>
            <form onSubmit={handleAdd}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("common.name", "Name")}</label>
                  <input className="op-input" required value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder={t("projects.milestonePlaceholder", "Milestone name")} />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("common.description", "Description")}</label>
                  <textarea className="op-input" rows={2} value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("common.dueDate", "Due Date")}</label>
                  <input className="op-input" type="date" value={form.dueDate}
                    onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="op-btn op-btn--secondary" onClick={() => setShowAdd(false)}>
                  {t("actions.cancel", "Cancel")}
                </button>
                <button type="submit" className="op-btn op-btn--primary" disabled={createMilestone.isPending}>
                  {createMilestone.isPending ? "Creating…" : "Create Milestone"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

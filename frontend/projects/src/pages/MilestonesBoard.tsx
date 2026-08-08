import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { format, isPast } from "date-fns";
import { useProjects, useMilestones, useProject, useProjectTasks, useCreateMilestone, useCompleteMilestone } from "../hooks";
import { Check } from "lucide-react";

interface Milestone {
  id: string;
  name: string;
  description?: string | null;
  dueDate?: string | null;
  completedAt?: string | null;
  sortOrder?: number;
}

interface Task {
  id: string;
  title: string;
  status: string;
  milestoneId?: string | null;
}

export default function MilestonesBoard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: allProjectsData, isLoading: projectsLoading } = useProjects();
  const allProjects: { id: string; name?: string }[] = Array.isArray(allProjectsData)
    ? allProjectsData
    : ((allProjectsData as Record<string, unknown>)?.items as { id: string; name?: string }[] ?? []);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");

  const projectId = selectedProjectId;
  const { data: projectData } = useProject(projectId);
  const project = projectData as { name?: string } | undefined;
  const { data: milestonesData, isLoading } = useMilestones(projectId);
  const { data: tasksData } = useProjectTasks(projectId);
  const createMilestone = useCreateMilestone();
  const completeMilestone = useCompleteMilestone();

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", dueDate: "" });

  const milestones: Milestone[] = Array.isArray(milestonesData) ? milestonesData : [];
  const tasks: Task[] = Array.isArray(tasksData) ? tasksData : [];

  function getLinkedTasks(milestoneId: string) {
    return tasks.filter(t => t.milestoneId === milestoneId);
  }

  function milestoneStatus(m: Milestone): "complete" | "overdue" | "upcoming" | "pending" {
    if (m.completedAt) return "complete";
    if (m.dueDate && isPast(new Date(m.dueDate))) return "overdue";
    if (m.dueDate) {
      // eslint-disable-next-line react-hooks/purity -- Date.now() used for date comparison, not rendering
      const daysUntil = Math.ceil((new Date(m.dueDate).getTime() - Date.now()) / 86400000);
      if (daysUntil <= 7) return "upcoming";
    }
    return "pending";
  }

  const STATUS_STYLE: Record<string, { bg: string; border: string; badge: string }> = {
    complete: { bg: "var(--op-accent-lt)", border: "var(--op-success)", badge: "green" },
    overdue:  { bg: "var(--op-danger-bg)", border: "var(--op-danger)", badge: "red" },
    upcoming: { bg: "var(--op-warning-bg)", border: "var(--op-warning)", badge: "yellow" },
    pending:  { bg: "var(--op-surface)", border: "var(--op-border)", badge: "gray" },
  };

  async function handleAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await createMilestone.mutateAsync({
      projectId,
      name: form.name,
      ...(form.description ? { description: form.description } : {}),
      ...(form.dueDate ? { dueDate: `${form.dueDate}T00:00:00.000Z` } : {}),
    });
    setForm({ name: "", description: "", dueDate: "" });
    setShowAdd(false);
  }

  if (isLoading || projectsLoading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "12rem" }}>
      <div className="op-spinner" />
    </div>
  );

  const grouped = {
    overdue:  milestones.filter(m => milestoneStatus(m) === "overdue"),
    upcoming: milestones.filter(m => milestoneStatus(m) === "upcoming"),
    pending:  milestones.filter(m => milestoneStatus(m) === "pending"),
    complete: milestones.filter(m => milestoneStatus(m) === "complete"),
  };

  return (
    <div className="op-page">
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--op-space-4)" }}>
        <div>
          <h1 style={{ fontSize: "var(--op-text-xl)", fontWeight: 700, margin: 0 }}>
            {project ? String(project.name) : "Project"} — Milestones
          </h1>
          <p style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)", margin: 0 }}>
            {milestones.length} milestones · {grouped.complete.length} completed
          </p>
        </div>
        <div style={{ display: "flex", gap: "var(--op-space-2)", alignItems: "center" }}>
          <select
            className="op-input"
            style={{ width: "16rem", height: "1.75rem", fontSize: "0.75rem" }}
            value={projectId}
            onChange={e => setSelectedProjectId(e.target.value)}
          >
            <option value="">{t("projects.selectProject", "Select a project…")}</option>
            {allProjects.map(p => (
              <option key={p.id} value={p.id}>{p.name ?? p.id}</option>
            ))}
          </select>
          {projectId && (
            <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => navigate(`/projects/${projectId}`)}>← Back</button>
          )}
          {projectId && (
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowAdd(true)}>+ Milestone</button>
          )}
        </div>
      </div>

      {!projectId ? (
        <div className="op-section-card" style={{ padding: "var(--op-space-8)", textAlign: "center" }}>
          <p className="text-muted" style={{ marginBottom: "var(--op-space-3)" }}>{t("milestones.selectProject", "Select a project above to view its milestones.")}</p>
        </div>
      ) : milestones.length === 0 ? (
        <div className="op-section-card" style={{ padding: "var(--op-space-8)", textAlign: "center" }}>
          <p className="text-muted" style={{ marginBottom: "var(--op-space-3)" }}>No milestones yet.</p>
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowAdd(true)}>Create first milestone</button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-6)" }}>
          {(["overdue", "upcoming", "pending", "complete"] as const).map(group => {
            const items = grouped[group];
            if (items.length === 0) return null;
            const labels = { overdue: "Overdue", upcoming: "Due Soon", pending: "Upcoming", complete: "Completed" };
            return (
              <div key={group}>
                <h2 style={{ fontSize: "var(--op-text-sm)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)", marginBottom: "var(--op-space-3)" }}>
                  {labels[group]} ({items.length})
                </h2>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "var(--op-space-3)" }}>
                  {items.map(m => {
                    const status = milestoneStatus(m);
                    const style = STATUS_STYLE[status];
                    const linked = getLinkedTasks(m.id);
                    const doneTasks = linked.filter(t => t.status === "done").length;
                    return (
                      <div key={m.id} style={{ background: style.bg, border: `1px solid ${style.border}`, borderRadius: "var(--op-radius-2xl)", padding: "var(--op-space-4)", display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
                        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "var(--op-space-2)" }}>
                          <span style={{ fontWeight: 600, fontSize: "var(--op-text-sm)", flex: 1 }}>{m.name}</span>
                          <span className={`op-badge op-badge--${style.badge}`} style={{ flexShrink: 0, fontSize: "0.6rem" }}>
                            {status === "complete" ? <><Check size={14} /> Done</> : status === "overdue" ? "Overdue" : status === "upcoming" ? "Due Soon" : "Pending"}
                          </span>
                        </div>

                        {m.description && (
                          <p style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)", margin: 0 }}>{m.description}</p>
                        )}

                        <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-3)", fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                          {m.dueDate && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 3h-1V1h-2v2H7V1H5v2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 18H4V8h16v13z" fill="currentColor"/></svg>
                              {format(new Date(m.dueDate), "MMM d, yyyy")}
                            </span>
                          )}
                          {m.completedAt && (
                            <span style={{ color: "var(--op-success)" }}><Check size={14} /> {format(new Date(m.completedAt), "MMM d")}</span>
                          )}
                        </div>

                        {/* Linked tasks */}
                        {linked.length > 0 && (
                          <div style={{ borderTop: `1px solid ${style.border}`, paddingTop: "var(--op-space-2)", marginTop: "var(--op-space-1)" }}>
                            <div style={{ fontSize: "0.65rem", color: "var(--op-muted)", marginBottom: "var(--op-space-1)", fontWeight: 600 }}>
                              TASKS ({doneTasks}/{linked.length})
                            </div>
                            {/* Progress bar */}
                            {linked.length > 0 && (
                              <div style={{ height: 4, background: "rgba(0,0,0,0.1)", borderRadius: 2, marginBottom: "var(--op-space-2)", overflow: "hidden" }}>
                                <div style={{ height: "100%", width: `${Math.round((doneTasks / linked.length) * 100)}%`, background: "var(--op-success)", borderRadius: 2 }} />
                              </div>
                            )}
                            {linked.slice(0, 3).map(t => (
                              <div key={t.id} style={{ fontSize: "0.65rem", display: "flex", alignItems: "center", gap: "var(--op-space-1)", marginBottom: 2 }}>
                                <span style={{ color: t.status === "done" ? "var(--op-success)" : "var(--op-muted)" }}>
                                  {t.status === "done" ? <Check size={14} /> : "○"}
                                </span>
                                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textDecoration: t.status === "done" ? "line-through" : "none", color: t.status === "done" ? "var(--op-muted)" : "inherit" }}>
                                  {t.title}
                                </span>
                              </div>
                            ))}
                            {linked.length > 3 && (
                              <div style={{ fontSize: "0.65rem", color: "var(--op-muted)" }}>+{linked.length - 3} more</div>
                            )}
                          </div>
                        )}

                        {status !== "complete" && (
                          <button className="op-btn op-btn--ghost op-btn--xs" style={{ alignSelf: "flex-start", marginTop: "auto" }}
                            onClick={() => completeMilestone.mutate({ projectId, milestoneId: m.id })}>
                            <Check size={14} /> Mark Complete
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Milestone Modal */}
      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h2 className="modal-title">New Milestone</h2>
              <button className="modal-close" onClick={() => setShowAdd(false)}>×</button>
            </div>
            <form onSubmit={handleAdd}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
                <div className="op-form-group">
                  <label className="op-form-label">Name *</label>
                  <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="Milestone name" />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">Description</label>
                  <textarea className="op-input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2} placeholder="Optional description" />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">Due Date</label>
                  <input type="date" className="op-input" value={form.dueDate} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="op-btn op-btn--secondary" onClick={() => setShowAdd(false)}>Cancel</button>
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

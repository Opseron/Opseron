import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { format, isPast } from "date-fns";
import { useProjectTasks, useCreateTask, useUpdateTask, useUsers } from "../../hooks";
import { X } from "lucide-react";

const TASK_STATUSES = ["todo", "in_progress", "review", "done", "blocked"] as const;
const STATUS_COLOR: Record<string, string> = { todo: "gray", in_progress: "blue", review: "yellow", done: "green", blocked: "red" };
const STATUS_ICON: Record<string, string> = { todo: "○", in_progress: "◑", review: "◕", done: "●", blocked: "×" };
const PRI_COLOR: Record<string, string> = { low: "gray", medium: "blue", high: "yellow", critical: "red" };

function toISO(val: string) {
  if (!val) return undefined;
  return val.includes("T") ? val : `${val}T00:00:00.000Z`;
}

export default function ProjectTasksTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: tasksData } = useProjectTasks(idSafe);
  const { data: usersData } = useUsers();
  const createTask = useCreateTask();
  const updateTask = useUpdateTask();

  const [showAddTask, setShowAddTask] = useState(false);
  const [taskForm, setTaskForm] = useState({ title: "", description: "", priority: "medium", dueDate: "", assigneeId: "" });

  const tasks: Record<string, unknown>[] = Array.isArray(tasksData)
    ? tasksData
    : (tasksData as Record<string, unknown[]> | undefined)?.items ?? (tasksData as Record<string, unknown[]> | undefined)?.tasks ?? (tasksData as Record<string, unknown[]> | undefined)?.data ?? [];

  const users: Record<string, unknown>[] = Array.isArray(usersData)
    ? usersData
    : (usersData as Record<string, unknown[]> | undefined)?.items ?? (usersData as Record<string, unknown[]> | undefined)?.users ?? (usersData as Record<string, unknown[]> | undefined)?.data ?? [];

  function userName(uid: string) {
    const u = users.find((u) => String(u.id ?? u.userId ?? "") === uid);
    if (!u) return "Unknown";
    return `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || String(u.email ?? "Unknown");
  }

  async function handleAddTask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload: { projectId: string; title: string; priority: string; description?: string; dueDate?: string; assigneeId?: string } = {
      projectId: idSafe,
      title: taskForm.title,
      priority: taskForm.priority,
    };
    if (taskForm.description) payload.description = taskForm.description;
    if (taskForm.dueDate) payload.dueDate = toISO(taskForm.dueDate);
    if (taskForm.assigneeId) payload.assigneeId = taskForm.assigneeId;
    await createTask.mutateAsync(payload);
    setTaskForm({ title: "", description: "", priority: "medium", dueDate: "", assigneeId: "" });
    setShowAddTask(false);
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowAddTask(true)}>
          + {t("projects.addTask", "Add Task")}
        </button>
      </div>

      <div className="kanban-board">
        {TASK_STATUSES.map((status) => {
          const col = tasks.filter((t) => t.status === status);
          return (
            <div key={status} className="op-kanban-col">
              <div className="op-kanban-col__header">
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span className={`op-badge op-badge--${STATUS_COLOR[status]}`} style={{ fontSize: "0.65rem" }}>
                    {STATUS_ICON[status]}
                  </span>
                  <span style={{ textTransform: "capitalize" }}>{status.replace(/_/g, " ")}</span>
                </div>
                <span className="op-kanban-col__count">{col.length}</span>
              </div>
              {col.length === 0 ? (
                <p style={{ fontSize: 12, color: "var(--op-muted)", padding: 16, textAlign: "center" }}>
                  {t("projects.noTasks", "No tasks")}
                </p>
              ) : (
                col.map((task) => {
                  const isOverdue = !!(task.dueDate && isPast(new Date(String(task.dueDate))) && task.status !== "done");
                  return (
                    <div key={String(task.id)} className="op-kanban-card">
                      <p style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{String(task.title ?? "—")}</p>
                      {!!task.description && (
                        <p style={{ fontSize: 12, color: "var(--op-muted)", marginBottom: 8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {String(task.description)}
                        </p>
                      )}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                        {!!task.priority && (
                          <span className={`op-badge op-badge--${PRI_COLOR[String(task.priority)] ?? "gray"}`} style={{ fontSize: "0.6rem" }}>
                            {String(task.priority)}
                          </span>
                        )}
                        {!!task.dueDate && (
                          <span style={{ fontSize: 11, color: isOverdue ? "var(--op-danger)" : "var(--op-muted)", fontWeight: isOverdue ? 600 : 400 }}>
                            {isOverdue ? "! " : ""}{format(new Date(String(task.dueDate)), "MMM d")}
                          </span>
                        )}
                      </div>
                      {!!task.assigneeId && (
                        <div style={{ fontSize: 11, color: "var(--op-muted)", marginBottom: 4 }}>
                          {userName(String(task.assigneeId))}
                        </div>
                      )}
                      <div style={{ display: "flex", gap: 4, marginTop: 8, flexWrap: "wrap" }}>
                        {TASK_STATUSES.filter((s) => s !== status).slice(0, 2).map((s) => (
                          <button
                            key={s}
                            className="op-btn op-btn--ghost op-btn--xs"
                            style={{ fontSize: "0.6rem", padding: "2px 6px", height: "auto" }}
                            onClick={() => updateTask.mutate({ taskId: String(task.id), status: s })}
                          >
                            → {s.replace(/_/g, " ")}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          );
        })}
      </div>

      {showAddTask && (
        <div className="modal-overlay" onClick={() => setShowAddTask(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t("projects.addTask", "Add Task")}</h2>
              <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={() => setShowAddTask(false)}><X size={14} /></button>
            </div>
            <form onSubmit={handleAddTask}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("common.title", "Title")}</label>
                  <input className="op-input" required value={taskForm.title}
                    onChange={(e) => setTaskForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder={t("projects.taskTitlePlaceholder", "Task title")} />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("common.description", "Description")}</label>
                  <textarea className="op-input" rows={2} value={taskForm.description}
                    onChange={(e) => setTaskForm((p) => ({ ...p, description: e.target.value }))} />
                </div>
                <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                  <div className="op-form-group">
                    <label className="op-form-label">{t("common.priority", "Priority")}</label>
                    <select className="op-input" value={taskForm.priority}
                      onChange={(e) => setTaskForm((p) => ({ ...p, priority: e.target.value }))}>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="critical">Critical</option>
                    </select>
                  </div>
                  <div className="op-form-group">
                    <label className="op-form-label">{t("common.dueDate", "Due Date")}</label>
                    <input className="op-input" type="date" value={taskForm.dueDate}
                      onChange={(e) => setTaskForm((p) => ({ ...p, dueDate: e.target.value }))} />
                  </div>
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("tickets.assignTo", "Assign To")}</label>
                  <select className="op-input" value={taskForm.assigneeId}
                    onChange={(e) => setTaskForm((p) => ({ ...p, assigneeId: e.target.value }))}>
                    <option value="">Unassigned</option>
                    {users.map((u) => (
                      <option key={String(u.id ?? u.userId)} value={String(u.id ?? u.userId)}>
                        {`${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || String(u.email ?? "Unknown")}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="op-btn op-btn--secondary" onClick={() => setShowAddTask(false)}>
                  {t("actions.cancel", "Cancel")}
                </button>
                <button type="submit" className="op-btn op-btn--primary" disabled={createTask.isPending}>
                  {createTask.isPending ? t("projects.adding", "Adding…") : t("projects.addTask", "Add Task")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

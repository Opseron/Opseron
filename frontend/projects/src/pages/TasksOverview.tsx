import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMyTasks } from "@workspace/api-client-react";

export default function TasksOverview() {
  const { t: _t } = useTranslation();
  const navigate = useNavigate();
  const { data, isLoading } = useMyTasks();

  const tasks: Record<string, unknown>[] = Array.isArray(data) ? data : [];
  const byStatus: Record<string, number> = {};
  for (const t of tasks) { const s = String(t.status ?? "todo"); byStatus[s] = (byStatus[s] ?? 0) + 1; }

  const STATUS_COLOR: Record<string, string> = {
    todo: "gray", in_progress: "blue", review: "yellow", done: "green", blocked: "red",
  };

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">All Tasks</h1>
          <p className="op-page-subtitle">{tasks.length} tasks across all projects</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => navigate("/projects/board")}>Kanban View</button>
        </div>
      </div>

      {/* Status Summary */}
      <div style={{ display: "flex", gap: "var(--op-space-3)", marginBottom: "var(--op-space-6)", flexWrap: "wrap" }}>
        {Object.entries(byStatus).map(([status, count]) => (
          <div key={status} className="op-section-card" style={{ padding: "var(--op-space-3) var(--op-space-5)", display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: STATUS_COLOR[status] === "green" ? "var(--op-success)" : STATUS_COLOR[status] === "blue" ? "var(--op-accent)" : STATUS_COLOR[status] === "yellow" ? "var(--op-warning)" : STATUS_COLOR[status] === "red" ? "var(--op-danger)" : "var(--op-gray-400)" }} />
            <span style={{ fontSize: "var(--op-text-sm)", fontWeight: 600 }}>{status.replace(/_/g, " ")}</span>
            <span style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)" }}>{count}</span>
          </div>
        ))}
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : tasks.length === 0 ? (
        <div className="op-section-card" style={{ padding: "var(--op-space-12)", textAlign: "center" }}>
          <h3 className="op-empty-state__title">No tasks yet</h3>
          <p className="op-empty-state__description">Create tasks in your projects to see them here.</p>
        </div>
      ) : (
        <div className="op-section-card" style={{ overflow: "auto" }}>
          <table className="op-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Due Date</th>
                <th style={{ textAlign: "center" }}>Hours</th>
              </tr>
            </thead>
            <tbody>
              {tasks.slice(0, 100).map(task => (
                <tr key={String(task.id)} style={{ cursor: "pointer" }}
                  onClick={() => navigate(`/projects/${task.projectId}`)}>
                  <td>
                    <div style={{ fontWeight: 500, fontSize: "var(--op-text-sm)" }}>{String(task.title ?? "—")}</div>
                  </td>
                  <td>
                    <span className={`op-badge op-badge--${STATUS_COLOR[String(task.status)] ?? "gray"}`}>
                      {String(task.status ?? "—").replace(/_/g, " ")}
                    </span>
                  </td>
                  <td>
                    <span className={`op-badge op-badge--${task.priority === "critical" ? "red" : task.priority === "high" ? "yellow" : task.priority === "medium" ? "blue" : "gray"}`}>
                      {String(task.priority ?? "medium")}
                    </span>
                  </td>
                  <td style={{ fontSize: "var(--op-text-sm)", color: "var(--op-secondary)" }}>
                    {task.dueDate ? new Date(String(task.dueDate)).toLocaleDateString() : "—"}
                  </td>
                  <td style={{ textAlign: "center", fontSize: "var(--op-text-sm)" }}>
                    {task.loggedHours ? `${task.loggedHours}h` : "—"} / {task.estimatedHours ? `${task.estimatedHours}h` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

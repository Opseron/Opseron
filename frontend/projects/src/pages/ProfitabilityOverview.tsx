import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useProjects } from "../hooks";

export default function ProfitabilityOverview() {
  const { t: _t } = useTranslation();
  const navigate = useNavigate();
  const { data, isLoading } = useProjects();
  const rawData = data as Record<string, unknown> | Record<string, unknown>[] | undefined;
  const projects: Record<string, unknown>[] = Array.isArray(rawData) ? rawData : ((rawData?.items ?? rawData?.projects ?? rawData?.data ?? []) as Record<string, unknown>[]);

  const activeProjects = projects.filter(p => p.status !== "cancelled");
  const totalBudget = activeProjects.reduce((s, p) => s + (Number(p.budget) || 0), 0);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Project Profitability</h1>
          <p className="op-page-subtitle">
            {activeProjects.length} active projects · Total budget: ${totalBudget.toLocaleString()}
          </p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => navigate("/projects")}>All Projects</button>
        </div>
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : projects.length === 0 ? (
        <div className="op-section-card" style={{ padding: "var(--op-space-12)", textAlign: "center" }}>
          <h3 className="op-empty-state__title">No projects</h3>
          <p className="op-empty-state__description">Create projects to see profitability data.</p>
        </div>
      ) : (
        <div className="op-section-card" style={{ overflow: "auto" }}>
          <table className="op-table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Status</th>
                <th>Customer</th>
                <th style={{ textAlign: "right" }}>Budget</th>
                <th style={{ textAlign: "center" }}>Priority</th>
                <th style={{ textAlign: "center" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {activeProjects.map(project => (
                <tr key={String(project.id)} style={{ cursor: "pointer" }}
                  onClick={() => navigate(`/projects/${project.id}`)}>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: "var(--op-text-sm)", color: "var(--op-accent)" }}>
                      {String(project.name ?? "—")}
                    </div>
                  </td>
                  <td>
                    <span className={`op-badge op-badge--${project.status === "active" ? "green" : project.status === "planning" ? "blue" : project.status === "on_hold" ? "yellow" : "gray"}`}>
                      {String(project.status ?? "—").replace(/_/g, " ")}
                    </span>
                  </td>
                  <td style={{ fontSize: "var(--op-text-sm)", color: "var(--op-secondary)" }}>
                    {String(project.customerName ?? "—")}
                  </td>
                  <td style={{ textAlign: "right", fontSize: "var(--op-text-sm)", fontWeight: 600 }}>
                    {project.budget ? `$${Number(project.budget).toLocaleString()}` : "—"}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <span className={`op-badge op-badge--${project.priority === "critical" ? "red" : project.priority === "high" ? "yellow" : project.priority === "medium" ? "blue" : "gray"}`}>
                      {String(project.priority ?? "medium")}
                    </span>
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <button className="op-btn op-btn--ghost op-btn--sm" onClick={e => { e.stopPropagation(); navigate(`/projects/${project.id}`); }}>
                      View Details →
                    </button>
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

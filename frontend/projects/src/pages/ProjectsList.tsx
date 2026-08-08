import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useProjects } from "../hooks";
import { format, differenceInDays } from "date-fns";
import { FolderKanban } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";

const STATUS_COLORS: Record<string, string> = {
  planning: "blue", active: "green", on_hold: "yellow",
  completed: "gray", cancelled: "red",
};
const PRIORITY_COLORS: Record<string, string> = {
  low: "gray", medium: "blue", high: "yellow", critical: "red",
};

export default function ProjectsList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const { data, isLoading } = useProjects(status ? { status } : undefined);
  const rawData = data as Record<string, unknown> | Record<string, unknown>[] | undefined;
  let projects: Record<string, unknown>[] = Array.isArray(rawData) ? rawData : ((rawData?.items ?? rawData?.projects ?? rawData?.data ?? []) as Record<string, unknown>[]);

  if (search) {
    const q = search.toLowerCase();
    projects = projects.filter(p =>
      String(p.name ?? "").toLowerCase().includes(q) ||
      String(p.customerName ?? "").toLowerCase().includes(q)
    );
  }

  const activeCount = projects.filter(p => p.status === "active").length;
  const overdueCount = projects.filter(p => {
    if (!p.endDate || p.status === "completed" || p.status === "cancelled") return false;
    return new Date(String(p.endDate)) < new Date();
  }).length;
  const completedCount = projects.filter(p => p.status === "completed").length;

  return (
    <ListPageLayout
      title={t("projects.list", "Projects")}
      subtitle={t("projects.manageProjects", "Manage delivery projects and track progress")}
      icon={FolderKanban}
      onCreateNew={() => navigate("/projects/new")}
      createButtonLabel={t("projects.newProject", "New Project")}
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder={t("actions.search", "Search projects…")}
      isLoading={isLoading}
      showEmptyState={projects.length === 0}
      emptyState={{
        icon: FolderKanban,
        title: t("table.noResults", "No projects found"),
        description: search || status ? t("table.adjustFilters", "Try adjusting your filters") : t("projects.startNew", "Start a new delivery project"),
        actions: !search && !status ? (
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => navigate("/projects/new")}
          >
            + {t("projects.newProject", "New project")}
          </button>
        ) : undefined,
      }}
    >
      {/* Stats */}
      <div className="stats-bar">
        <div className="stats-grid">
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("projects.totalProjects", "Total Projects")}</div><div className="op-stat-card__value">{projects.length}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("status.active", "Active")}</div><div className="op-stat-card__value">{activeCount}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("status.completed", "Completed")}</div><div className="op-stat-card__value">{completedCount}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("status.overdue", "Overdue")}</div><div className="op-stat-card__value">{overdueCount}</div></div></div>
        </div>
      </div>

      {/* Filters */}
      <div className="op-filter-bar" style={{ padding: "0.75rem 1rem", borderBottom: "1px solid var(--op-border)" }}>
        <select
          className="op-select"
          style={{ width: "10rem", height: "1.75rem", fontSize: "0.75rem" }}
          value={status}
          onChange={e => setStatus(e.target.value)}
        >
          <option value="">{t("common.all", "All")} {t("common.status", "Statuses")}</option>
          {["planning","active","on_hold","completed","cancelled"].map(s =>
            <option key={s} value={s}>{s.replace(/_/g," ")}</option>)}
        </select>
      </div>

      {/* Projects Grid */}
      <div style={{ padding: "1rem" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(22rem, 1fr))", gap: "1rem" }}>
          {projects.map(project => {
            const endDate = project.endDate ? new Date(String(project.endDate)) : null;
            const daysLeft = endDate ? differenceInDays(endDate, new Date()) : null;
            const isOverdue = daysLeft != null && daysLeft < 0 && !["completed","cancelled"].includes(String(project.status));
            const isUrgent = daysLeft != null && daysLeft >= 0 && daysLeft <= 7 && !["completed","cancelled"].includes(String(project.status));

            return (
              <div
                key={String(project.id)}
                onClick={() => navigate(`/projects/${project.id}`)}
                style={{
                  background: "#fff",
                  border: "1px solid var(--op-border)",
                  borderRadius: "8px",
                  overflow: "hidden",
                  cursor: "pointer",
                  transition: "box-shadow 0.15s, transform 0.15s",
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.boxShadow = "0 4px 8px rgba(0,0,0,0.1)";
                  e.currentTarget.style.transform = "translateY(-1px)";
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.boxShadow = "none";
                  e.currentTarget.style.transform = "none";
                }}
              >
                {/* Status accent bar */}
                <div style={{
                  height: "3px",
                  background: STATUS_COLORS[String(project.status)] === "green" ? "var(--op-success)" :
                    STATUS_COLORS[String(project.status)] === "blue" ? "var(--op-accent)" :
                    STATUS_COLORS[String(project.status)] === "yellow" ? "var(--op-warning)" :
                    STATUS_COLORS[String(project.status)] === "red" ? "var(--op-danger)" : "var(--op-muted)",
                }} />
                <div style={{ padding: "1rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
                    <h3 style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--op-accent)", flex: 1, marginRight: "0.5rem" }}>
                      {String(project.name ?? "—")}
                    </h3>
                    <span className={`op-badge op-badge--${STATUS_COLORS[String(project.status)] ?? "gray"}`}>
                      {String(project.status ?? "—").replace(/_/g," ")}
                    </span>
                  </div>

                  {project.customerName != null && (
                    <p style={{ fontSize: "0.8125rem", color: "var(--op-muted)", marginBottom: "0.75rem" }}>
                      {String(project.customerName)}
                    </p>
                  )}

                  <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem", fontSize: "0.75rem", color: "var(--op-muted)" }}>
                    {project.startDate != null && (
                      <div>
                        <div style={{ fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "2px" }}>{t("common.start", "Start")}</div>
                        <div>{format(new Date(String(project.startDate)), "MMM d, yyyy")}</div>
                      </div>
                    )}
                    {endDate && (
                      <div>
                        <div style={{ fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "2px" }}>{t("projects.targetEnd", "Target End")}</div>
                        <div style={{ color: isOverdue ? "var(--op-danger)" : isUrgent ? "var(--op-warning)" : "inherit", fontWeight: isOverdue || isUrgent ? 600 : 400 }}>
                          {isOverdue ? `${Math.abs(daysLeft!)}${t("common.daysOverdue", "d overdue")}` : isUrgent ? `${daysLeft}${t("common.daysLeft", "d left")}` : format(endDate, "MMM d, yyyy")}
                        </div>
                      </div>
                    )}
                  </div>

                  {project.priority != null && (
                    <div style={{ marginTop: "0.75rem" }}>
                      <span className={`op-badge op-badge--${PRIORITY_COLORS[String(project.priority)] ?? "gray"}`} style={{ fontSize: "0.65rem" }}>
                        {String(project.priority)} {t("common.priority", "priority")}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </ListPageLayout>
  );
}

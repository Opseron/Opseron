import React from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { format, isPast } from "date-fns";
import { useProject, useProjectTasks, useMilestones, useProjectProfitability, useUsers } from "../../hooks";
import { CrossModuleLink } from "@shared/components/CrossModuleLink";
import { isUuid } from "@shared/lib/isUuid";

const PROJ_COLOR: Record<string, string> = {
  planning: "blue", active: "green", on_hold: "yellow", completed: "gray", cancelled: "red",
};

const HEALTH_CONFIG: { label: string; color: string; bg: string }[] = [
  { label: "At Risk",    color: "var(--op-badge-red)", bg: "var(--op-danger-bg)" },
  { label: "Needs Attention", color: "var(--op-warning)", bg: "var(--op-warning-bg)" },
  { label: "On Track",  color: "var(--op-success)", bg: "var(--op-accent-lt)" },
];

function getHealthIndex(progress: number, overdueCount: number, budgetUtilPct: number | null): number {
  if (overdueCount > 2 || (budgetUtilPct !== null && budgetUtilPct > 110)) return 0;
  if (overdueCount > 0 || (budgetUtilPct !== null && budgetUtilPct > 90)) return 1;
  return 2;
}

export default function ProjectOverviewTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: projectRaw } = useProject(idSafe);
  const { data: tasksData } = useProjectTasks(idSafe);
  const { data: milestonesData } = useMilestones(idSafe);
  const { data: profData } = useProjectProfitability(idSafe);
  const { data: usersData } = useUsers();

  if (!projectRaw) return null;
  const project = projectRaw as Record<string, unknown>;

  const tasks: Record<string, unknown>[] = Array.isArray(tasksData)
    ? tasksData
    : (tasksData as Record<string, unknown[]> | undefined)?.items ?? (tasksData as Record<string, unknown[]> | undefined)?.tasks ?? (tasksData as Record<string, unknown[]> | undefined)?.data ?? [];

  const milestones: Record<string, unknown>[] = Array.isArray(milestonesData)
    ? milestonesData
    : (milestonesData as Record<string, unknown[]> | undefined)?.items ?? (milestonesData as Record<string, unknown[]> | undefined)?.milestones ?? (milestonesData as Record<string, unknown[]> | undefined)?.data ?? [];

  const users: Record<string, unknown>[] = Array.isArray(usersData)
    ? usersData
    : (usersData as Record<string, unknown[]> | undefined)?.items ?? (usersData as Record<string, unknown[]> | undefined)?.users ?? (usersData as Record<string, unknown[]> | undefined)?.data ?? [];

  const prof = profData as Record<string, unknown> | undefined;
  const budget = prof?.budget as Record<string, number> | null | undefined;
  const actual = prof?.actualCosts as { total: number } | undefined;
  const utilPct = typeof prof?.budgetUtilizationPct === "number" ? prof.budgetUtilizationPct : null;
  const currency = String(prof?.currency ?? "USD");

  const doneTasks = tasks.filter((t) => t.status === "done").length;
  const progress = tasks.length > 0 ? Math.round((doneTasks / tasks.length) * 100) : 0;
  const overdue = tasks.filter(
    (t) => t.dueDate && isPast(new Date(String(t.dueDate))) && t.status !== "done",
  ).length;

  const healthIdx = getHealthIndex(progress, overdue, utilPct);
  const health = HEALTH_CONFIG[healthIdx];

  function userName(uid: string) {
    const u = users.find((u) => String(u.id ?? u.userId ?? "") === uid);
    if (!u) return "—";
    return `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || String(u.email ?? "—");
  }

  const fmt = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const opportunityId = project.opportunityId ? String(project.opportunityId) : null;
  const orderId = project.orderId ? String(project.orderId) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

      {/* Health indicator */}
      <div style={{
        display: "flex", alignItems: "center", gap: 12, padding: "12px 16px",
        background: health.bg, border: `1px solid ${health.color}30`, borderRadius: 8,
      }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: health.color }}>
          {healthIdx === 2 ? "OK" : healthIdx === 1 ? "Warn" : "Risk"}
        </span>
        <div>
          <div style={{ fontWeight: 700, fontSize: 14, color: health.color }}>{health.label}</div>
          <div style={{ fontSize: 12, color: "var(--op-muted)" }}>
            {progress}% complete · {overdue} overdue task{overdue !== 1 ? "s" : ""}
            {utilPct !== null ? ` · ${utilPct}% budget used` : ""}
          </div>
        </div>
      </div>

      {/* Cross-module links */}
      {(opportunityId || orderId) && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {opportunityId && isUuid(opportunityId) && (
            <CrossModuleLink
              module="opportunity"
              id={opportunityId}
              label={String(project.opportunityName ?? "Opportunity")}
              status="linked"
            />
          )}
          {orderId && isUuid(orderId) && (
            <CrossModuleLink
              module="order"
              id={orderId}
              label={String(project.orderNumber ?? `Order #${orderId.slice(0, 8)}`)}
              status="linked"
            />
          )}
        </div>
      )}

      <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        {/* Project details */}
        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">{t("projects.details", "Project Details")}</span>
          </div>
          <div className="op-section-card__body">
            <div className="op-detail-grid">
              {(
                [
                  [t("common.status", "Status"), String(project.status ?? "").replace(/_/g, " ")],
                  [t("common.priority", "Priority"), project.priority],
                  [t("projects.manager", "Manager"), project.managerId ? userName(String(project.managerId)) : null],
                  [t("projects.startDate", "Start Date"), project.startDate ? format(new Date(String(project.startDate)), "MMM d, yyyy") : null],
                  [t("projects.targetEnd", "Target End"), project.targetEndDate ? format(new Date(String(project.targetEndDate)), "MMM d, yyyy") : null],
                  [t("common.customer", "Customer"), project.customerName],
                ] as [string, unknown][]
              ).map(([l, v], idx) => (
                <div key={l} className="op-detail-field">
                  <span className="op-op-detail-grid__label">{l}</span>
                  {idx === 0 && project.status ? (
                    <span className={`op-badge op-badge--${PROJ_COLOR[String(project.status)] ?? "gray"}`}>
                      {String(project.status).replace(/_/g, " ")}
                    </span>
                  ) : (
                    <span className={`op-op-detail-grid__value ${!v ? "op-detail-value--empty" : ""}`}>
                      {v != null ? String(v) : "—"}
                    </span>
                  )}
                </div>
              ))}
            </div>
            {project.description != null && (
              <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--op-border)" }}>
                <div className="op-op-detail-grid__label" style={{ marginBottom: 4 }}>{t("common.description", "Description")}</div>
                <p style={{ fontSize: "var(--op-text-sm)", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
                  {String(project.description)}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Budget vs Actual */}
        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">{t("projects.budgetVsActual", "Budget vs Actual")}</span>
          </div>
          <div className="op-section-card__body">
            {!budget ? (
              <p style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)" }}>
                {t("projects.noBudget", "No budget set for this project.")}
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {[
                    { label: t("projects.totalBudget", "Total Budget"), value: `${currency} ${fmt(budget.total ?? 0)}`, color: "var(--op-badge-blue)" },
                    { label: t("projects.actualCost", "Actual Cost"), value: actual ? `${currency} ${fmt(actual.total)}` : "—", color: "var(--op-warning)" },
                  ].map((card) => (
                    <div key={card.label} style={{ padding: "10px 12px", background: "var(--op-bg)", borderRadius: 6, border: "1px solid var(--op-gray-200)" }}>
                      <div style={{ fontSize: 11, color: "var(--op-muted)", marginBottom: 4 }}>{card.label}</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: card.color }}>{card.value}</div>
                    </div>
                  ))}
                </div>
                {utilPct !== null && (
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontSize: 12 }}>
                      <span style={{ color: "var(--op-muted)" }}>{t("projects.budgetUtilization", "Budget Utilization")}</span>
                      <span style={{ fontWeight: 700, color: utilPct > 100 ? "var(--op-badge-red)" : "var(--op-success)" }}>{utilPct}%</span>
                    </div>
                    <div style={{ height: 6, background: "var(--op-border-light)", borderRadius: 9999, overflow: "hidden" }}>
                      <div style={{
                        width: `${Math.min(utilPct, 100)}%`, height: "100%",
                        background: utilPct > 100 ? "var(--op-badge-red)" : utilPct > 80 ? "var(--op-warning)" : "var(--op-success)",
                        borderRadius: 9999, transition: "width 0.5s",
                      }} />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Progress + task summary */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <span className="op-section-card__title">{t("projects.progress", "Progress")}</span>
        </div>
        <div className="op-section-card__body">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={{ fontSize: 13, color: "var(--op-muted)" }}>{doneTasks} of {tasks.length} tasks complete</span>
            <span style={{ fontWeight: 700, color: progress === 100 ? "var(--op-success)" : "var(--op-accent)" }}>{progress}%</span>
          </div>
          <div style={{ height: 8, background: "var(--op-border-light)", borderRadius: 9999, overflow: "hidden", marginBottom: 12 }}>
            <div style={{
              width: `${progress}%`, height: "100%",
              background: progress === 100 ? "var(--op-success)" : "var(--op-accent)",
              borderRadius: 9999, transition: "width 0.5s",
            }} />
          </div>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            {(["todo", "in_progress", "review", "done", "blocked"] as const).map((s) => {
              const count = tasks.filter((t) => t.status === s).length;
              if (!count) return null;
              const colors: Record<string, string> = { todo: "var(--op-muted)", in_progress: "var(--op-badge-blue)", review: "var(--op-warning)", done: "var(--op-success)", blocked: "var(--op-badge-red)" };
              return (
                <span key={s} style={{ fontSize: 12, color: colors[s], fontWeight: 600 }}>
                  {count} {s.replace(/_/g, " ")}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* Upcoming milestones */}
      {milestones.length > 0 && (
        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">{t("projects.upcomingMilestones", "Upcoming Milestones")}</span>
          </div>
          <div className="op-section-card__body" style={{ padding: 0 }}>
            <table className="op-table">
              <thead>
                <tr>
                  <th>{t("projects.milestone", "Milestone")}</th>
                  <th>{t("common.dueDate", "Due Date")}</th>
                  <th>{t("common.status", "Status")}</th>
                </tr>
              </thead>
              <tbody>
                {milestones.slice(0, 5).map((m) => {
                  const isComplete = !!m.completedAt;
                  const isOverdue = !!(m.dueDate && !isComplete && isPast(new Date(String(m.dueDate))));
                  return (
                    <tr key={String(m.id)}>
                      <td style={{ fontWeight: 500 }}>{String(m.name ?? m.title ?? "—")}</td>
                      <td style={{ fontSize: 12, color: isOverdue ? "var(--op-badge-red)" : "var(--op-muted)" }}>
                        {m.dueDate ? format(new Date(String(m.dueDate)), "MMM d, yyyy") : "—"}
                      </td>
                      <td>
                        <span className={`op-badge op-badge--${isComplete ? "green" : isOverdue ? "red" : "gray"}`}>
                          {isComplete ? "Complete" : isOverdue ? "Overdue" : "Pending"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

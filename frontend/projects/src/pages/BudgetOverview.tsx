import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useProjectBudget, useProjectCostEntries, useProjects } from "../hooks";

// ─── Types ────────────────────────────────────────────────────────────────────

interface BudgetData {
  totalBudget?: number;
  laborBudget?: number;
  materialsBudget?: number;
  equipmentBudget?: number;
  otherBudget?: number;
  totalSpent?: number;
  laborSpent?: number;
  materialsSpent?: number;
  equipmentSpent?: number;
  otherSpent?: number;
}

interface CostEntry {
  id?: string;
  type?: string;
  costType?: string;
  amount?: number;
  description?: string;
  date?: string;
  createdAt?: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const COST_TYPES = ["labor", "materials", "equipment", "other"] as const;
type CostType = (typeof COST_TYPES)[number];

const COST_TYPE_LABELS: Record<CostType, string> = {
  labor: "Labor",
  materials: "Materials",
  equipment: "Equipment",
  other: "Other",
};

const COST_TYPE_COLORS: Record<CostType, string> = {
  labor: "var(--op-chart-1)",
  materials: "var(--op-warning)",
  equipment: "var(--op-success)",
  other: "var(--op-gray-400)",
};

function fmt(n: number) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function pct(spent: number, budget: number): number {
  if (!budget) return 0;
  return Math.min(100, Math.round((spent / budget) * 100));
}

function varianceColor(variance: number): string {
  if (variance >= 0) return "var(--op-success)";
  return "var(--op-danger)";
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function SummaryCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: string;
}) {
  return (
    <div
      className="op-section-card"
      style={{ padding: "var(--op-space-5)", display: "flex", flexDirection: "column", gap: "var(--op-space-1)" }}
    >
      <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
        {label}
      </span>
      <span style={{ fontSize: "var(--op-text-2xl)", fontWeight: 700, color: accent ?? "var(--op-text)" }}>
        {value}
      </span>
      {sub && (
        <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>{sub}</span>
      )}
    </div>
  );
}

/** Horizontal progress bar with label */
function BudgetBar({
  label,
  budget,
  spent,
  color,
}: {
  label: string;
  budget: number;
  spent: number;
  color: string;
}) {
  const used = pct(spent, budget);
  const variance = budget - spent;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-1)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: "var(--op-text-sm)", fontWeight: 600 }}>{label}</span>
        <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-secondary)" }}>
          ${fmt(spent)} / ${fmt(budget)}
          <span
            style={{
              marginLeft: "var(--op-space-2)",
              fontWeight: 600,
              color: varianceColor(variance),
            }}
          >
            ({variance >= 0 ? "+" : ""}${fmt(variance)})
          </span>
        </span>
      </div>
      <div
        style={{
          height: 10,
          borderRadius: 5,
          background: "var(--op-gray-100)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${used}%`,
            background: used >= 100 ? "var(--op-danger)" : used >= 80 ? "var(--op-warning)" : color,
            borderRadius: 5,
            transition: "width 0.4s ease",
          }}
        />
      </div>
      <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>{used}% used</span>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function BudgetOverview() {
  const { t } = useTranslation();
  const { id: projectId } = useParams<{ id?: string }>();
  const navigate = useNavigate();

  const { data: projectsData, isLoading: projectsLoading } = useProjects();
  const projects: Record<string, unknown>[] = Array.isArray(projectsData)
    ? projectsData
    : (projectsData as { projects?: Record<string, unknown>[] })?.projects ?? [];

  // If a specific project is selected, fetch its budget + cost entries
  const { data: budgetRaw, isLoading: budgetLoading } = useProjectBudget(projectId ?? "");
  const { data: costRaw, isLoading: costLoading } = useProjectCostEntries(projectId ?? "");

  const isLoading = projectsLoading || (!!projectId && (budgetLoading || costLoading));

  // ── Derive budget data ──────────────────────────────────────────────────────

  const budget: BudgetData = (budgetRaw as BudgetData) ?? {};

  const costEntries: CostEntry[] = Array.isArray(costRaw)
    ? costRaw
    : (costRaw as { entries?: CostEntry[] })?.entries ?? [];

  // Aggregate spent by type from cost entries (fallback if budget API doesn't include it)
  const spentByType: Record<CostType, number> = { labor: 0, materials: 0, equipment: 0, other: 0 };
  for (const entry of costEntries) {
    const type = (entry.type ?? entry.costType ?? "other").toLowerCase() as CostType;
    const key: CostType = COST_TYPES.includes(type) ? type : "other";
    spentByType[key] += Number(entry.amount) || 0;
  }

  const totalBudget = budget.totalBudget ?? 0;
  const laborBudget = budget.laborBudget ?? 0;
  const materialsBudget = budget.materialsBudget ?? 0;
  const equipmentBudget = budget.equipmentBudget ?? 0;
  const otherBudget = budget.otherBudget ?? 0;

  const totalSpent =
    budget.totalSpent ??
    (spentByType.labor + spentByType.materials + spentByType.equipment + spentByType.other);
  const laborSpent = budget.laborSpent ?? spentByType.labor;
  const materialsSpent = budget.materialsSpent ?? spentByType.materials;
  const equipmentSpent = budget.equipmentSpent ?? spentByType.equipment;
  const otherSpent = budget.otherSpent ?? spentByType.other;

  const totalVariance = totalBudget - totalSpent;
  const pctUsed = pct(totalSpent, totalBudget);

  // ── Per-project summary (when no specific project selected) ─────────────────

  const projectSummaries = projects.map(p => {
    const b = Number(p.budget) || 0;
    const s = Number(p.spent ?? p.totalSpent ?? 0);
    return { id: String(p.id), name: String(p.name ?? "—"), budget: b, spent: s, variance: b - s, status: String(p.status ?? "") };
  });

  // ── Render ──────────────────────────────────────────────────────────────────

  const selectedProject = projectId
    ? projects.find(p => String(p.id) === projectId)
    : null;

  return (
    <div className="op-page">
      {/* Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">
            {selectedProject
              ? `${String(selectedProject.name ?? "Project")} — ${t("projects.budgetOverview", "Budget Overview")}`
              : t("projects.budgetOverview", "Budget Overview")}
          </h1>
          <p className="op-page-subtitle">
            {selectedProject
              ? t("projects.budgetSubtitleProject", "Budget vs actual with variance and cost breakdown")
              : t("projects.budgetSubtitleAll", "Budget vs actual across all projects")}
          </p>
        </div>
        <div className="op-header-actions">
          {selectedProject && (
            <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => navigate(`/projects/${projectId}`)}>
              ← {t("projects.backToProject", "Back to Project")}
            </button>
          )}
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => navigate("/projects/list")}>
            {t("projects.allProjects", "All Projects")}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "12rem" }}>
          <div className="op-spinner" />
        </div>
      ) : selectedProject ? (
        // ── Single-project view ──────────────────────────────────────────────
        <>
          {/* Summary cards */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
              gap: "var(--op-space-4)",
              marginBottom: "var(--op-space-6)",
            }}
          >
            <SummaryCard label={t("projects.totalBudget", "Total Budget")} value={`$${fmt(totalBudget)}`} />
            <SummaryCard
              label={t("projects.totalSpent", "Total Spent")}
              value={`$${fmt(totalSpent)}`}
              sub={`${pctUsed}% of budget`}
              accent={pctUsed >= 100 ? "var(--op-danger)" : pctUsed >= 80 ? "var(--op-warning)" : undefined}
            />
            <SummaryCard
              label={t("projects.remaining", "Remaining")}
              value={`$${fmt(Math.max(0, totalVariance))}`}
              accent={totalVariance < 0 ? "var(--op-danger)" : "var(--op-success)"}
            />
            <SummaryCard
              label={t("projects.variance", "Variance")}
              value={`${totalVariance >= 0 ? "+" : ""}$${fmt(totalVariance)}`}
              sub={totalVariance >= 0 ? "Under budget" : "Over budget"}
              accent={varianceColor(totalVariance)}
            />
          </div>

          {/* Variance chart — budget vs actual per cost type */}
          <div className="op-section-card" style={{ padding: "var(--op-space-6)", marginBottom: "var(--op-space-6)" }}>
            <h2 style={{ fontSize: "var(--op-text-base)", fontWeight: 700, marginBottom: "var(--op-space-5)" }}>
              {t("projects.varianceChart", "Budget vs Actual by Category")}
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-5)" }}>
              {totalBudget > 0 && (
                <BudgetBar
                  label="Total"
                  budget={totalBudget}
                  spent={totalSpent}
                  color="var(--op-accent)"
                />
              )}
              {laborBudget > 0 && (
                <BudgetBar label={COST_TYPE_LABELS.labor} budget={laborBudget} spent={laborSpent} color={COST_TYPE_COLORS.labor} />
              )}
              {materialsBudget > 0 && (
                <BudgetBar label={COST_TYPE_LABELS.materials} budget={materialsBudget} spent={materialsSpent} color={COST_TYPE_COLORS.materials} />
              )}
              {equipmentBudget > 0 && (
                <BudgetBar label={COST_TYPE_LABELS.equipment} budget={equipmentBudget} spent={equipmentSpent} color={COST_TYPE_COLORS.equipment} />
              )}
              {otherBudget > 0 && (
                <BudgetBar label={COST_TYPE_LABELS.other} budget={otherBudget} spent={otherSpent} color={COST_TYPE_COLORS.other} />
              )}
              {totalBudget === 0 && (
                <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>
                  {t("projects.noBudgetSet", "No budget has been set for this project yet.")}
                </p>
              )}
            </div>
          </div>

          {/* Cost-by-type breakdown table */}
          <div className="op-section-card" style={{ overflow: "auto" }}>
            <div style={{ padding: "var(--op-space-4) var(--op-space-6)", borderBottom: "1px solid var(--op-border)" }}>
              <h2 style={{ fontSize: "var(--op-text-base)", fontWeight: 700 }}>
                {t("projects.costByType", "Cost by Type")}
              </h2>
            </div>
            <table className="op-table">
              <thead>
                <tr>
                  <th>{t("projects.costType", "Type")}</th>
                  <th style={{ textAlign: "right" }}>{t("projects.budget", "Budget")}</th>
                  <th style={{ textAlign: "right" }}>{t("projects.actual", "Actual")}</th>
                  <th style={{ textAlign: "right" }}>{t("projects.variance", "Variance")}</th>
                  <th style={{ textAlign: "center" }}>{t("projects.utilization", "Utilization")}</th>
                </tr>
              </thead>
              <tbody>
                {COST_TYPES.map(type => {
                  const b = type === "labor" ? laborBudget : type === "materials" ? materialsBudget : type === "equipment" ? equipmentBudget : otherBudget;
                  const s = type === "labor" ? laborSpent : type === "materials" ? materialsSpent : type === "equipment" ? equipmentSpent : otherSpent;
                  const v = b - s;
                  const u = pct(s, b);
                  return (
                    <tr key={type}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
                          <span
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: "50%",
                              background: COST_TYPE_COLORS[type],
                              display: "inline-block",
                              flexShrink: 0,
                            }}
                          />
                          <span style={{ fontWeight: 500, fontSize: "var(--op-text-sm)" }}>{COST_TYPE_LABELS[type]}</span>
                        </div>
                      </td>
                      <td style={{ textAlign: "right", fontSize: "var(--op-text-sm)" }}>
                        {b > 0 ? `$${fmt(b)}` : <span style={{ color: "var(--op-muted)" }}>—</span>}
                      </td>
                      <td style={{ textAlign: "right", fontSize: "var(--op-text-sm)", fontWeight: 600 }}>
                        {s > 0 ? `$${fmt(s)}` : <span style={{ color: "var(--op-muted)" }}>$0</span>}
                      </td>
                      <td style={{ textAlign: "right", fontSize: "var(--op-text-sm)", fontWeight: 600, color: varianceColor(v) }}>
                        {b > 0 ? `${v >= 0 ? "+" : ""}$${fmt(v)}` : <span style={{ color: "var(--op-muted)" }}>—</span>}
                      </td>
                      <td style={{ textAlign: "center" }}>
                        {b > 0 ? (
                          <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", justifyContent: "center" }}>
                            <div
                              style={{
                                width: 80,
                                height: 6,
                                borderRadius: 3,
                                background: "var(--op-gray-100)",
                                overflow: "hidden",
                              }}
                            >
                              <div
                                style={{
                                  height: "100%",
                                  width: `${u}%`,
                                  background: u >= 100 ? "var(--op-danger)" : u >= 80 ? "var(--op-warning)" : COST_TYPE_COLORS[type],
                                  borderRadius: 3,
                                }}
                              />
                            </div>
                            <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-secondary)", minWidth: 32 }}>
                              {u}%
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)" }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {/* Totals row */}
                <tr style={{ borderTop: "2px solid var(--op-border)", fontWeight: 700 }}>
                  <td style={{ fontSize: "var(--op-text-sm)" }}>Total</td>
                  <td style={{ textAlign: "right", fontSize: "var(--op-text-sm)" }}>${fmt(totalBudget)}</td>
                  <td style={{ textAlign: "right", fontSize: "var(--op-text-sm)" }}>${fmt(totalSpent)}</td>
                  <td style={{ textAlign: "right", fontSize: "var(--op-text-sm)", color: varianceColor(totalVariance) }}>
                    {totalVariance >= 0 ? "+" : ""}${fmt(totalVariance)}
                  </td>
                  <td style={{ textAlign: "center", fontSize: "var(--op-text-sm)" }}>{pctUsed}%</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Recent cost entries */}
          {costEntries.length > 0 && (
            <div className="op-section-card" style={{ overflow: "auto", marginTop: "var(--op-space-6)" }}>
              <div style={{ padding: "var(--op-space-4) var(--op-space-6)", borderBottom: "1px solid var(--op-border)" }}>
                <h2 style={{ fontSize: "var(--op-text-base)", fontWeight: 700 }}>
                  {t("projects.recentCostEntries", "Recent Cost Entries")}
                </h2>
              </div>
              <table className="op-table">
                <thead>
                  <tr>
                    <th>{t("projects.date", "Date")}</th>
                    <th>{t("projects.costType", "Type")}</th>
                    <th>{t("projects.description", "Description")}</th>
                    <th style={{ textAlign: "right" }}>{t("projects.amount", "Amount")}</th>
                  </tr>
                </thead>
                <tbody>
                  {costEntries.slice(0, 10).map((entry, i) => {
                    const type = ((entry.type ?? entry.costType ?? "other") as string).toLowerCase() as CostType;
                    const key: CostType = COST_TYPES.includes(type) ? type : "other";
                    const dateStr = entry.date ?? entry.createdAt;
                    return (
                      <tr key={entry.id ?? i}>
                        <td style={{ fontSize: "var(--op-text-sm)", color: "var(--op-secondary)" }}>
                          {dateStr ? new Date(dateStr).toLocaleDateString() : "—"}
                        </td>
                        <td>
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "var(--op-space-1)",
                              fontSize: "var(--op-text-xs)",
                              fontWeight: 500,
                              padding: "2px 8px",
                              borderRadius: 4,
                              background: `${COST_TYPE_COLORS[key]}20`,
                              color: COST_TYPE_COLORS[key],
                            }}
                          >
                            {COST_TYPE_LABELS[key]}
                          </span>
                        </td>
                        <td style={{ fontSize: "var(--op-text-sm)" }}>{entry.description ?? "—"}</td>
                        <td style={{ textAlign: "right", fontSize: "var(--op-text-sm)", fontWeight: 600 }}>
                          ${fmt(Number(entry.amount) || 0)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        // ── All-projects view ────────────────────────────────────────────────
        <>
          {/* Aggregate summary */}
          {(() => {
            const aggBudget = projectSummaries.reduce((s, p) => s + p.budget, 0);
            const aggSpent = projectSummaries.reduce((s, p) => s + p.spent, 0);
            const aggVariance = aggBudget - aggSpent;
            const aggPct = pct(aggSpent, aggBudget);
            return (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                  gap: "var(--op-space-4)",
                  marginBottom: "var(--op-space-6)",
                }}
              >
                <SummaryCard label="Total Budget" value={`$${fmt(aggBudget)}`} sub={`${projectSummaries.length} projects`} />
                <SummaryCard
                  label="Total Spent"
                  value={`$${fmt(aggSpent)}`}
                  sub={`${aggPct}% of budget`}
                  accent={aggPct >= 100 ? "var(--op-danger)" : aggPct >= 80 ? "var(--op-warning)" : undefined}
                />
                <SummaryCard
                  label="Remaining"
                  value={`$${fmt(Math.max(0, aggVariance))}`}
                  accent={aggVariance < 0 ? "var(--op-danger)" : "var(--op-success)"}
                />
                <SummaryCard
                  label="Variance"
                  value={`${aggVariance >= 0 ? "+" : ""}$${fmt(aggVariance)}`}
                  sub={aggVariance >= 0 ? "Under budget" : "Over budget"}
                  accent={varianceColor(aggVariance)}
                />
              </div>
            );
          })()}

          {/* Per-project table */}
          {projectSummaries.length === 0 ? (
            <div className="op-section-card" style={{ padding: "var(--op-space-12)", textAlign: "center" }}>
              <h3 className="op-empty-state__title">{t("projects.noProjects", "No projects")}</h3>
              <p className="op-empty-state__description">
                {t("projects.createProjectFirst", "Create projects to see budget data.")}
              </p>
            </div>
          ) : (
            <div className="op-section-card" style={{ overflow: "auto" }}>
              <table className="op-table">
                <thead>
                  <tr>
                    <th>{t("projects.project", "Project")}</th>
                    <th>{t("projects.status", "Status")}</th>
                    <th style={{ textAlign: "right" }}>{t("projects.budget", "Budget")}</th>
                    <th style={{ textAlign: "right" }}>{t("projects.actual", "Actual")}</th>
                    <th style={{ textAlign: "right" }}>{t("projects.variance", "Variance")}</th>
                    <th style={{ textAlign: "center", minWidth: 120 }}>{t("projects.utilization", "Utilization")}</th>
                    <th style={{ textAlign: "center" }}>{t("common.actions", "Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {projectSummaries.map(p => {
                    const u = pct(p.spent, p.budget);
                    return (
                      <tr key={p.id} style={{ cursor: "pointer" }} onClick={() => navigate(`/projects/${p.id}/budget`)}>
                        <td>
                          <span style={{ fontWeight: 600, fontSize: "var(--op-text-sm)", color: "var(--op-accent)" }}>
                            {p.name}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`op-badge op-badge--${p.status === "active" ? "green" : p.status === "planning" ? "blue" : p.status === "on_hold" ? "yellow" : "gray"}`}
                          >
                            {p.status.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td style={{ textAlign: "right", fontSize: "var(--op-text-sm)" }}>
                          {p.budget > 0 ? `$${fmt(p.budget)}` : <span style={{ color: "var(--op-muted)" }}>—</span>}
                        </td>
                        <td style={{ textAlign: "right", fontSize: "var(--op-text-sm)", fontWeight: 600 }}>
                          {p.spent > 0 ? `$${fmt(p.spent)}` : <span style={{ color: "var(--op-muted)" }}>$0</span>}
                        </td>
                        <td style={{ textAlign: "right", fontSize: "var(--op-text-sm)", fontWeight: 600, color: varianceColor(p.variance) }}>
                          {p.budget > 0 ? `${p.variance >= 0 ? "+" : ""}$${fmt(p.variance)}` : <span style={{ color: "var(--op-muted)" }}>—</span>}
                        </td>
                        <td style={{ textAlign: "center" }}>
                          {p.budget > 0 ? (
                            <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", justifyContent: "center" }}>
                              <div
                                style={{
                                  width: 80,
                                  height: 6,
                                  borderRadius: 3,
                                  background: "var(--op-gray-100)",
                                  overflow: "hidden",
                                }}
                              >
                                <div
                                  style={{
                                    height: "100%",
                                    width: `${u}%`,
                                    background: u >= 100 ? "var(--op-danger)" : u >= 80 ? "var(--op-warning)" : "var(--op-accent)",
                                    borderRadius: 3,
                                  }}
                                />
                              </div>
                              <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-secondary)", minWidth: 32 }}>
                                {u}%
                              </span>
                            </div>
                          ) : (
                            <span style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)" }}>—</span>
                          )}
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <button
                            className="op-btn op-btn--ghost op-btn--sm"
                            onClick={e => { e.stopPropagation(); navigate(`/projects/${p.id}/budget`); }}
                          >
                            Details →
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
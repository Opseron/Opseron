import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { format } from "date-fns";
import { useProjectProfitability, useUpsertProjectBudget, useCreateCostEntry, useDeleteCostEntry } from "../../hooks";
import { X } from "lucide-react";

const COST_TYPE_COLOR: Record<string, string> = { labor: "blue", material: "green", expense: "yellow", other: "gray" };

export default function ProjectBudgetTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: profData, isLoading } = useProjectProfitability(idSafe);
  const upsertBudget = useUpsertProjectBudget();
  const createCostEntry = useCreateCostEntry();
  const deleteCostEntry = useDeleteCostEntry(idSafe);

  const [showBudgetForm, setShowBudgetForm] = useState(false);
  const [budgetForm, setBudgetForm] = useState({ totalBudget: "", laborBudget: "", materialBudget: "", expenseBudget: "", currency: "USD", notes: "" });
  const [showAddCost, setShowAddCost] = useState(false);
  const [costForm, setCostForm] = useState({ entryType: "other", description: "", amount: "", currency: "USD" });

  const prof = profData as Record<string, unknown> | undefined;
  const budget = prof?.budget as Record<string, number> | null | undefined;
  const actual = prof?.actualCosts as { total: number; byType: Record<string, number> } | undefined;
  const variance = typeof prof?.variance === "number" ? prof.variance : null;
  const utilPct = typeof prof?.budgetUtilizationPct === "number" ? prof.budgetUtilizationPct : null;
  const entries = Array.isArray(prof?.costEntries) ? (prof.costEntries as Record<string, unknown>[]) : [];
  const currency = String(prof?.currency ?? "USD");

  const fmt = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  async function handleSaveBudget(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await upsertBudget.mutateAsync({
      projectId: idSafe,
      totalBudget: budgetForm.totalBudget,
      laborBudget: budgetForm.laborBudget || "0",
      materialBudget: budgetForm.materialBudget || "0",
      expenseBudget: budgetForm.expenseBudget || "0",
      currency: budgetForm.currency,
      notes: budgetForm.notes,
    });
    setShowBudgetForm(false);
  }

  async function handleAddCost(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await createCostEntry.mutateAsync({ projectId: idSafe, ...costForm });
    setCostForm({ entryType: "other", description: "", amount: "", currency: "USD" });
    setShowAddCost(false);
  }

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Summary cards */}
      <div className="grid-4" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16 }}>
        {[
          { label: t("projects.totalBudget", "Total Budget"), value: budget ? fmt(budget.total) : "—", color: "blue" },
          { label: t("projects.actualCost", "Actual Cost"), value: actual ? fmt(actual.total) : "—", color: "orange" },
          { label: t("projects.variance", "Variance"), value: variance !== null ? fmt(variance) : "—", color: variance !== null && variance < 0 ? "red" : "green" },
          { label: t("projects.budgetUsed", "Budget Used"), value: utilPct !== null ? `${utilPct}%` : "—", color: utilPct !== null && utilPct > 100 ? "red" : "blue" },
        ].map((card) => (
          <div key={card.label} className="op-section-card" style={{ padding: 16 }}>
            <div style={{ fontSize: 11, color: "var(--op-muted)", marginBottom: 4 }}>{card.label}</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{card.value}</div>
          </div>
        ))}
      </div>

      {/* Utilization bar */}
      {utilPct !== null && (
        <div className="op-section-card" style={{ padding: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>{t("projects.budgetUtilization", "Budget Utilization")}</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: utilPct > 100 ? "var(--op-danger)" : "var(--op-accent)" }}>{utilPct}%</span>
          </div>
          <div style={{ height: 8, background: "var(--op-gray-100)", borderRadius: 9999, overflow: "hidden" }}>
            <div style={{ width: `${Math.min(utilPct, 100)}%`, height: "100%", background: utilPct > 100 ? "var(--op-danger)" : "var(--op-accent)", borderRadius: 9999, transition: "width 0.5s" }} />
          </div>
        </div>
      )}

      {/* Cost breakdown */}
      {actual && (
        <div className="op-section-card">
          <div className="op-section-card__header"><span className="op-section-card__title">{t("projects.costBreakdown", "Cost Breakdown by Type")}</span></div>
          <div className="op-section-card__body" style={{ padding: 0 }}>
            <table className="op-table">
              <thead><tr><th>Type</th><th>Actual</th><th>Budget</th><th>Variance</th></tr></thead>
              <tbody>
                {(["labor", "material", "expense", "other"] as const).map((type) => {
                  const act = actual.byType[type] ?? 0;
                  const bud = budget ? (budget[type as keyof typeof budget] ?? 0) : 0;
                  const v = bud - act;
                  return (
                    <tr key={type}>
                      <td><span className={`op-badge op-badge--${COST_TYPE_COLOR[type]}`} style={{ textTransform: "capitalize" }}>{type}</span></td>
                      <td style={{ fontWeight: 500 }}>{currency} {fmt(act)}</td>
                      <td style={{ color: "var(--op-muted)" }}>{bud ? `${currency} ${fmt(bud)}` : "—"}</td>
                      <td style={{ color: v < 0 ? "var(--op-danger)" : "var(--op-success)", fontWeight: 600 }}>
                        {bud ? `${v >= 0 ? "+" : ""}${fmt(v)}` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cost entries */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <span className="op-section-card__title">{t("projects.costEntries", "Cost Entries")} ({entries.length})</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => {
              if (budget) setBudgetForm({ totalBudget: String(budget.total), laborBudget: String(budget.labor ?? 0), materialBudget: String(budget.material ?? 0), expenseBudget: String(budget.expense ?? 0), currency, notes: "" });
              setShowBudgetForm(true);
            }}>
              {budget ? t("projects.editBudget", "Edit Budget") : t("projects.setBudget", "Set Budget")}
            </button>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowAddCost(true)}>
              + {t("projects.addCost", "Add Cost")}
            </button>
          </div>
        </div>
        <div className="op-section-card__body" style={{ padding: 0 }}>
          {entries.length === 0 ? (
            <div style={{ padding: 32, textAlign: "center" }}>
              <p className="text-muted text-sm">{t("projects.noCostEntries", "No cost entries yet")}</p>
            </div>
          ) : (
            <table className="op-table">
              <thead><tr><th>Type</th><th>Description</th><th>Amount</th><th>Date</th><th></th></tr></thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={String(e.id)}>
                    <td><span className={`op-badge op-badge--${COST_TYPE_COLOR[String(e.entryType)] ?? "gray"}`} style={{ textTransform: "capitalize" }}>{String(e.entryType)}</span></td>
                    <td style={{ maxWidth: "16rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{String(e.description ?? "—")}</td>
                    <td style={{ fontWeight: 600 }}>{String(e.currency ?? currency)} {fmt(parseFloat(String(e.amount ?? 0)))}</td>
                    <td style={{ fontSize: 12, color: "var(--op-muted)" }}>
                      {e.incurredAt ? format(new Date(String(e.incurredAt)), "MMM d, yyyy") : "—"}
                    </td>
                    <td>
                      <button className="op-btn op-btn--ghost op-btn--xs" style={{ color: "var(--op-danger)" }}
                        onClick={() => deleteCostEntry.mutate(String(e.id))}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Budget modal */}
      {showBudgetForm && (
        <div className="modal-overlay" onClick={() => setShowBudgetForm(false)}>
          <div className="modal" onClick={(ev) => ev.stopPropagation()}>
            <div className="modal-header">
              <h2>{budget ? t("projects.editBudget", "Edit Budget") : t("projects.setBudget", "Set Budget")}</h2>
              <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={() => setShowBudgetForm(false)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSaveBudget}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                  <div className="op-form-group">
                    <label className="op-form-label form-label-required">Total Budget</label>
                    <input className="op-input" type="number" step="0.01" required value={budgetForm.totalBudget}
                      onChange={(e) => setBudgetForm((p) => ({ ...p, totalBudget: e.target.value }))} placeholder="0.00" />
                  </div>
                  <div className="op-form-group">
                    <label className="op-form-label">Currency</label>
                    <input className="op-input" value={budgetForm.currency}
                      onChange={(e) => setBudgetForm((p) => ({ ...p, currency: e.target.value }))} placeholder="USD" />
                  </div>
                </div>
                <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16 }}>
                  {(["laborBudget", "materialBudget", "expenseBudget"] as const).map((field) => (
                    <div key={field} className="op-form-group">
                      <label className="op-form-label" style={{ textTransform: "capitalize" }}>
                        {field.replace("Budget", "").replace(/([A-Z])/g, " $1")} Budget
                      </label>
                      <input className="op-input" type="number" step="0.01" value={budgetForm[field]}
                        onChange={(e) => setBudgetForm((p) => ({ ...p, [field]: e.target.value }))} placeholder="0.00" />
                    </div>
                  ))}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="op-btn op-btn--secondary" onClick={() => setShowBudgetForm(false)}>Cancel</button>
                <button type="submit" className="op-btn op-btn--primary" disabled={upsertBudget.isPending}>
                  {upsertBudget.isPending ? "Saving…" : "Save Budget"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add cost modal */}
      {showAddCost && (
        <div className="modal-overlay" onClick={() => setShowAddCost(false)}>
          <div className="modal" onClick={(ev) => ev.stopPropagation()}>
            <div className="modal-header">
              <h2>{t("projects.addCostEntry", "Add Cost Entry")}</h2>
              <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={() => setShowAddCost(false)}><X size={14} /></button>
            </div>
            <form onSubmit={handleAddCost}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">Description</label>
                  <input className="op-input" required value={costForm.description}
                    onChange={(e) => setCostForm((p) => ({ ...p, description: e.target.value }))} />
                </div>
                <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16 }}>
                  <div className="op-form-group">
                    <label className="op-form-label">Type</label>
                    <select className="op-input" value={costForm.entryType}
                      onChange={(e) => setCostForm((p) => ({ ...p, entryType: e.target.value }))}>
                      <option value="labor">Labor</option>
                      <option value="material">Material</option>
                      <option value="expense">Expense</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div className="op-form-group">
                    <label className="op-form-label form-label-required">Amount</label>
                    <input className="op-input" type="number" step="0.01" required value={costForm.amount}
                      onChange={(e) => setCostForm((p) => ({ ...p, amount: e.target.value }))} placeholder="0.00" />
                  </div>
                  <div className="op-form-group">
                    <label className="op-form-label">Currency</label>
                    <input className="op-input" value={costForm.currency}
                      onChange={(e) => setCostForm((p) => ({ ...p, currency: e.target.value }))} placeholder="USD" />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="op-btn op-btn--secondary" onClick={() => setShowAddCost(false)}>Cancel</button>
                <button type="submit" className="op-btn op-btn--primary" disabled={createCostEntry.isPending}>
                  {createCostEntry.isPending ? "Adding…" : "Add Cost"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListBudgets,
  useGetBudget,
  useGetBudgetVariance,
  useCreateBudget,
  useUpdateBudget,
  useDeleteBudget,
  useCreateBudgetLine,
  useDeleteBudgetLine,
  getListBudgetsQueryKey,
  getGetBudgetQueryKey,
  getGetBudgetVarianceQueryKey,
  useListFinanceAccounts,
} from "@workspace/api-client-react";
import type {
  Budget as FinanceBudget,
  BudgetStatus as FinanceBudgetStatus,
  FinanceAccount,
} from "@workspace/api-client-react";

// Local type for variance line since API returns void — we cast the response
interface BudgetVarianceLine {
  lineId: string;
  accountId: string;
  periodMonth: number;
  plannedAmount: string;
  actualAmount: string;
  variance: string;
  variancePct: string;
  isOverrun: boolean;
}

interface BudgetVarianceResponse {
  summary: {
    totalPlanned: string;
    totalActual: string;
    totalVariance: string;
    overrunCount: number;
  };
  lines: BudgetVarianceLine[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const statusBadge: Record<string, string> = {
  draft: "op-badge--neutral",
  confirmed: "op-badge--primary",
  closed: "op-badge--success",
};

function fmt(v: string | number) {
  const n = typeof v === "string" ? parseFloat(v) : v;
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function varianceColor(pct: string, isOverrun: boolean) {
  if (isOverrun) return "var(--op-danger)";
  const n = parseFloat(pct);
  if (n < 0) return "var(--op-success)";
  return undefined;
}

// ─── Budget Form ──────────────────────────────────────────────────────────────

function BudgetForm({
  initial,
  onSave,
  onCancel,
  isPending,
}: {
  initial?: Partial<FinanceBudget>;
  onSave: (data: { name: string; fiscalYear: number; status: FinanceBudgetStatus }) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    name: initial?.name ?? "",
    fiscalYear: initial?.fiscalYear ?? new Date().getFullYear(),
    status: (initial?.status ?? "draft") as FinanceBudgetStatus,
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave(form);
  }

  return (
    <form className="op-section-card" onSubmit={handleSubmit}>
      <div className="op-form-grid op-grid--2">
        <div className="op-form-field" style={{ flex: 2 }}>
          <label className="op-form-field__label">{t("budgets.budgetName", "Budget Name")}</label>
          <input
            className="op-input"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder={t("budgets.budgetPlaceholder", "e.g. FY2026 Operating Budget")}
            required
          />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">{t("budgets.fiscalYear", "Fiscal Year")}</label>
          <input
            className="op-input"
            type="number"
            min={2000}
            max={2100}
            value={form.fiscalYear}
            onChange={(e) => setForm((f) => ({ ...f, fiscalYear: parseInt(e.target.value) }))}
            required
          />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">{t("common.status", "Status")}</label>
          <select
            className="op-select"
            value={form.status}
            onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as FinanceBudgetStatus }))}
          >
            <option value="draft">{t("common.draft", "Draft")}</option>
            <option value="confirmed">{t("budgets.confirmed", "Confirmed")}</option>
            <option value="closed">{t("budgets.closed", "Closed")}</option>
          </select>
        </div>
      </div>
      <div className="op-form-actions">
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
          {isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
        </button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.cancel", "Cancel")}</button>
      </div>
    </form>
  );
}

// ─── Add Line Form ────────────────────────────────────────────────────────────

function AddLineForm({
  budgetId,
  onSaved,
  onCancel,
}: {
  budgetId: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const createLine = useCreateBudgetLine({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetBudgetQueryKey(budgetId) });
        qc.invalidateQueries({ queryKey: getGetBudgetVarianceQueryKey(budgetId) });
        onSaved();
      },
    },
  });

  const { data: rawAccounts } = useListFinanceAccounts();
  const glAccounts = Array.isArray(rawAccounts) ? rawAccounts as FinanceAccount[] : [];

  const [form, setForm] = useState({
    accountId: "",
    periodMonth: 1,
    plannedAmount: "",
    currency: "USD",
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createLine.mutate({
      id: budgetId,
      data: {
        accountId: form.accountId,
        periodMonth: form.periodMonth,
        plannedAmount: form.plannedAmount,
        currency: form.currency,
      },
    });
  }

  return (
    <form className="op-section-card" style={{ marginTop: 8 }} onSubmit={handleSubmit}>
      <div className="op-form-grid op-grid--2">
        <div className="op-form-field" style={{ flex: 2 }}>
          <label className="op-form-field__label">{t("budgets.account", "Account")}</label>
          {glAccounts.length > 0 ? (
            <select className="op-select" value={form.accountId} onChange={e => setForm(f => ({ ...f, accountId: e.target.value }))} required>
              <option value="">{t("budgets.selectAccount", "Select GL account…")}</option>
              {glAccounts.map(a => (
                <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
              ))}
            </select>
          ) : (
            <input className="op-input" value={form.accountId} onChange={e => setForm(f => ({ ...f, accountId: e.target.value }))} placeholder={t("budgets.glAccountId", "GL Account ID")} required />
          )}
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">{t("budgets.month", "Month")}</label>
          <select className="op-select" value={form.periodMonth} onChange={e => setForm(f => ({ ...f, periodMonth: parseInt(e.target.value) }))}>
            {MONTHS.map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
          </select>
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">{t("budgets.plannedAmount", "Planned Amount")}</label>
          <input className="op-input" type="number" min={0} step="0.01" value={form.plannedAmount} onChange={e => setForm(f => ({ ...f, plannedAmount: e.target.value }))} placeholder={t("budgets.amountPlaceholder", "0.00")} required />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">{t("common.currency", "Currency")}</label>
          <input className="op-input" value={form.currency} maxLength={3} onChange={e => setForm(f => ({ ...f, currency: e.target.value.toUpperCase() }))} />
        </div>
      </div>
      <div className="op-form-actions">
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createLine.isPending}>
          {createLine.isPending ? t("actions.adding", "Adding…") : t("budgets.addLine", "Add Line")}
        </button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.cancel", "Cancel")}</button>
      </div>
    </form>
  );
}

// ─── Variance Table ───────────────────────────────────────────────────────────

function VarianceTable({ lines, accountMap }: { lines: BudgetVarianceLine[]; accountMap?: Map<string, string> }) {
  const { t } = useTranslation();
  if (lines.length === 0) {
    return (
      <p style={{ color: "var(--op-muted)", fontSize: 13, padding: "1rem 0" }}>
        {t("budgets.noLines", "No budget lines. Add lines to see variance data.")}
      </p>
    );
  }

  return (
    <table className="op-data-table" style={{ width: "100%", fontSize: 13 }}>
      <thead>
        <tr>
          <th>{t("budgets.month", "Month")}</th>
          <th>{t("budgets.account", "Account")}</th>
          <th style={{ textAlign: "right" }}>{t("budgets.planned", "Planned")}</th>
          <th style={{ textAlign: "right" }}>{t("budgets.actual", "Actual")}</th>
          <th style={{ textAlign: "right" }}>{t("budgets.variance", "Variance")}</th>
          <th style={{ textAlign: "right" }}>{t("budgets.variancePct", "Variance %")}</th>
          <th>{t("common.status", "Status")}</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.lineId} style={line.isOverrun ? { background: "rgba(192,57,43,0.05)" } : undefined}>
            <td>{MONTHS[(line.periodMonth - 1)] ?? line.periodMonth}</td>
            <td>
              {accountMap?.get(line.accountId)
                ? <span style={{ fontSize: 13 }}>{accountMap.get(line.accountId)}</span>
                : <code style={{ fontSize: 11 }}>{line.accountId.slice(0, 8)}…</code>}
            </td>
            <td style={{ textAlign: "right" }}>${fmt(line.plannedAmount)}</td>
            <td style={{ textAlign: "right" }}>${fmt(line.actualAmount)}</td>
            <td
              style={{
                textAlign: "right",
                fontWeight: 600,
                color: varianceColor(line.variancePct, line.isOverrun),
              }}
            >
              {parseFloat(line.variance) >= 0 ? "+" : ""}${fmt(line.variance)}
            </td>
            <td
              style={{
                textAlign: "right",
                fontWeight: 600,
                color: varianceColor(line.variancePct, line.isOverrun),
              }}
            >
              {parseFloat(line.variancePct) >= 0 ? "+" : ""}{parseFloat(line.variancePct).toFixed(1)}%
            </td>
            <td>
              {line.isOverrun ? (
                <span className="op-badge op-badge--danger">{t("budgets.overrun", "Overrun")}</span>
              ) : parseFloat(line.variancePct) < 0 ? (
                <span className="op-badge op-badge--success">{t("budgets.underBudget", "Under budget")}</span>
              ) : (
                <span className="op-badge op-badge--neutral">{t("budgets.onTrack", "On track")}</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ─── Budget Detail Panel ──────────────────────────────────────────────────────

function BudgetDetailPanel({
  budgetId,
  onClose,
}: {
  budgetId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: budget, isLoading } = useGetBudget(budgetId);
  const { data: varianceRaw, isLoading: varianceLoading } = useGetBudgetVariance(budgetId);
  const variance = varianceRaw as BudgetVarianceResponse | undefined;
  const { data: rawAccounts } = useListFinanceAccounts();
  const accountMap = new Map((Array.isArray(rawAccounts) ? rawAccounts as FinanceAccount[] : []).map(a => [a.id, `${a.code} — ${a.name}`]));
  const [showAddLine, setShowAddLine] = useState(false);
  const [activeTab, setActiveTab] = useState<"lines" | "variance">("variance");

  const deleteLine = useDeleteBudgetLine({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetBudgetQueryKey(budgetId) });
        qc.invalidateQueries({ queryKey: getGetBudgetVarianceQueryKey(budgetId) });
      },
    },
  });

  return (
    <div
      className="op-section-card"
      style={{ marginTop: 16, padding: 20, border: "1px solid var(--op-border)" }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <h3 style={{ margin: 0, fontSize: 16 }}>
          {budget ? `${budget.name} (FY${budget.fiscalYear})` : t("budgets.detail", "Budget Detail")}
        </h3>
        <button className="op-btn op-btn--ghost op-btn--xs" onClick={onClose}>{t("actions.close", "Close")}</button>
      </div>

      {(isLoading || varianceLoading) && <div className="op-spinner" style={{ margin: "2rem auto" }} />}

      {variance && (
        <div className="op-stats-grid op-grid op-grid--4" style={{ marginBottom: 16 }}>
          <div className="op-stat-card op-card op-card--pad-md">
            <div>
              <div className="op-stat-card__label">{t("budgets.totalPlanned", "Total Planned")}</div>
              <div className="op-stat-card__value">${fmt(variance.summary.totalPlanned)}</div>
            </div>
          </div>
          <div className="op-stat-card op-card op-card--pad-md">
            <div>
              <div className="op-stat-card__label">{t("budgets.totalActual", "Total Actual")}</div>
              <div className="op-stat-card__value">${fmt(variance.summary.totalActual)}</div>
            </div>
          </div>
          <div className="op-stat-card op-card op-card--pad-md">
            <div>
              <div className="op-stat-card__label">{t("budgets.totalVariance", "Total Variance")}</div>
              <div
                className="op-stat-card__value"
                style={{
                  color: parseFloat(variance.summary.totalVariance) > 0
                    ? "var(--op-danger)"
                    : "var(--op-success)",
                }}
              >
                {parseFloat(variance.summary.totalVariance) >= 0 ? "+" : ""}${fmt(variance.summary.totalVariance)}
              </div>
            </div>
          </div>
          <div className="op-stat-card op-card op-card--pad-md">
            <div>
              <div className="op-stat-card__label">{t("budgets.overrunLines", "Overrun Lines")}</div>
              <div
                className="op-stat-card__value"
                style={{ color: variance.summary.overrunCount > 0 ? "var(--op-danger)" : undefined }}
              >
                {variance.summary.overrunCount}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <nav className="module-nav-slot" style={{ marginBottom: 12 }}>
        {(["variance", "lines"] as const).map((tab) => (
          <button
            key={tab}
            className={`module-nav-slot__tab${activeTab === tab ? ' module-nav-slot__tab--active' : ''}`}
            onClick={() => setActiveTab(tab)}
          >
            {tab === "variance" ? t("budgets.varianceReport", "Variance Report") : t("budgets.budgetLines", "Budget Lines")}
          </button>
        ))}
      </nav>

      {activeTab === "variance" && variance && (
        <VarianceTable lines={variance.lines} accountMap={accountMap} />
      )}

      {activeTab === "lines" && budget && (() => {
          const budgetWithLines = budget as FinanceBudget & { lines: Array<{ id: string; accountId: string; periodMonth: number; plannedAmount: string; currency: string }> };
          return (
        <>
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
            <button
              className="op-btn op-btn--primary op-btn--xs"
              onClick={() => setShowAddLine(!showAddLine)}
            >
              {t("budgets.addLine", "+ Add Line")}
            </button>
          </div>

          {showAddLine && (
            <AddLineForm
              budgetId={budgetId}
              onSaved={() => setShowAddLine(false)}
              onCancel={() => setShowAddLine(false)}
            />
          )}

          {budgetWithLines.lines.length === 0 ? (
            <p style={{ color: "var(--op-muted)", fontSize: 13 }}>{t("budgets.noLinesYet", "No budget lines yet.")}</p>
          ) : (
            <table className="op-data-table" style={{ width: "100%", fontSize: 13 }}>
              <thead>
                <tr>
                  <th>{t("budgets.month", "Month")}</th>
                  <th>{t("budgets.account", "Account")}</th>
                  <th style={{ textAlign: "right" }}>{t("budgets.plannedAmount", "Planned Amount")}</th>
                  <th>{t("common.currency", "Currency")}</th>
                  <th>{t("table.actions", "Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {budgetWithLines.lines.map((line) => (
                  <tr key={line.id}>
                    <td>{MONTHS[(line.periodMonth - 1)] ?? line.periodMonth}</td>
                    <td><code style={{ fontSize: 11 }}>{line.accountId.slice(0, 8)}…</code></td>
                    <td style={{ textAlign: "right" }}>${fmt(line.plannedAmount)}</td>
                    <td>{line.currency}</td>
                    <td>
                      <button
                        className="op-btn op-btn--ghost op-btn--xs"
                        style={{ color: "var(--op-danger)" }}
                        onClick={() => deleteLine.mutate({ id: line.id })}
                        disabled={deleteLine.isPending}
                      >
                        {t("actions.delete", "Delete")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
          );
        })()}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function Budgets() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: rawBudgets, isLoading } = useListBudgets();
  const budgets = Array.isArray(rawBudgets) ? rawBudgets as FinanceBudget[] : [];

  const createBudget = useCreateBudget({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListBudgetsQueryKey() }) },
  });
  const updateBudget = useUpdateBudget({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListBudgetsQueryKey() }) },
  });
  const deleteBudget = useDeleteBudget({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListBudgetsQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<FinanceBudget | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const confirmedCount = budgets.filter((b) => b.status === "confirmed").length;
  const currentYear = new Date().getFullYear();
  const currentYearBudgets = budgets.filter((b) => b.fiscalYear === currentYear).length;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("finance.budgets", "Budgets")}</h1>
          <p className="op-page-subtitle">{t("budgets.subtitle", "Plan and track financial budgets with variance reporting")}</p>
        </div>
        <button
          className="op-btn op-btn--primary op-btn--sm"
          onClick={() => { setShowForm(!showForm); setEditing(null); }}
        >
          {t("budgets.newBudget", "+ New Budget")}
        </button>
      </div>

      <div className="op-stats-grid op-grid op-grid--3">
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">{t("budgets.totalBudgets", "Total Budgets")}</div>
            <div className="op-stat-card__value">{budgets.length}</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">{t("budgets.confirmed", "Confirmed")}</div>
            <div className="op-stat-card__value">{confirmedCount}</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">{t("budgets.currentYear", "Current Year ({{year}})", { year: currentYear })}</div>
            <div className="op-stat-card__value">{currentYearBudgets}</div>
          </div>
        </div>
      </div>

      {showForm && !editing && (
        <BudgetForm
          onSave={(data) =>
            createBudget.mutate({ data }, { onSuccess: () => setShowForm(false) })
          }
          onCancel={() => setShowForm(false)}
          isPending={createBudget.isPending}
        />
      )}

      {editing && (
        <BudgetForm
          initial={editing}
          onSave={(data) =>
            updateBudget.mutate(
              { id: editing.id, data },
              { onSuccess: () => setEditing(null) }
            )
          }
          onCancel={() => setEditing(null)}
          isPending={updateBudget.isPending}
        />
      )}

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : budgets.length === 0 ? (
        <div className="op-empty-state" style={{ padding: "3rem", textAlign: "center", color: "var(--op-muted)" }}>
          {t("budgets.noBudgets", "No budgets yet. Create one to start planning.")}
        </div>
      ) : (
        <table className="op-data-table" style={{ width: "100%" }}>
          <thead>
            <tr>
              <th>{t("common.name", "Name")}</th>
              <th>{t("budgets.fiscalYear", "Fiscal Year")}</th>
              <th>{t("common.status", "Status")}</th>
              <th>{t("common.created", "Created")}</th>
              <th>{t("table.actions", "Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {budgets.map((budget) => (
              <React.Fragment key={budget.id}>
                <tr>
                  <td style={{ fontWeight: 500 }}>{budget.name}</td>
                  <td>{budget.fiscalYear}</td>
                  <td>
                    <span className={`op-badge ${statusBadge[budget.status] ?? "op-badge--neutral"}`}>
                      {budget.status}
                    </span>
                  </td>
                  <td style={{ color: "var(--op-muted)", fontSize: 12 }}>
                    {new Date(budget.createdAt).toLocaleDateString()}
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button
                        className="op-btn op-btn--ghost op-btn--xs"
                        onClick={() => setSelectedId(selectedId === budget.id ? null : budget.id)}
                      >
                        {selectedId === budget.id ? t("actions.hide", "Hide") : t("actions.view", "View")}
                      </button>
                      <button
                        className="op-btn op-btn--ghost op-btn--xs"
                        onClick={() => { setEditing(budget); setShowForm(false); setSelectedId(null); }}
                      >
                        {t("actions.edit", "Edit")}
                      </button>
                      <button
                        className="op-btn op-btn--ghost op-btn--xs"
                        style={{ color: "var(--op-danger)" }}
                        onClick={() => deleteBudget.mutate({ id: budget.id })}
                        disabled={deleteBudget.isPending}
                      >
                        {t("actions.delete", "Delete")}
                      </button>
                    </div>
                  </td>
                </tr>
                {selectedId === budget.id && (
                  <tr>
                    <td colSpan={5} style={{ padding: 0 }}>
                      <BudgetDetailPanel
                        budgetId={budget.id}
                        onClose={() => setSelectedId(null)}
                      />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}


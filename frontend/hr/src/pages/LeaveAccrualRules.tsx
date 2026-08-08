import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

// ── Types ─────────────────────────────────────────────────────────────────────

interface AccrualRule {
  id: string;
  tenantId: string;
  name: string;
  leaveType: string;
  accrualMethod: string;
  accrualAmount: string;
  maxBalance: string | null;
  minTenureMonths: number;
  appliesTo: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface RuleForm {
  name: string;
  leaveType: string;
  accrualMethod: string;
  accrualAmount: string;
  maxBalance: string;
  minTenureMonths: number;
  appliesTo: string;
  isActive: boolean;
}

const EMPTY_FORM: RuleForm = {
  name: "",
  leaveType: "annual",
  accrualMethod: "monthly",
  accrualAmount: "1.67",
  maxBalance: "",
  minTenureMonths: 0,
  appliesTo: "all",
  isActive: true,
};

// ── API helpers ───────────────────────────────────────────────────────────────

async function fetchRules(): Promise<AccrualRule[]> {
  return customFetch<AccrualRule[]>("/api/hr/leave-accrual-rules");
}

async function createRule(data: RuleForm): Promise<AccrualRule> {
  return customFetch<AccrualRule>("/api/hr/leave-accrual-rules", {
    method: "POST",
    body: JSON.stringify({
      ...data,
      maxBalance: data.maxBalance !== "" ? data.maxBalance : null,
    }),
  });
}

async function updateRule(id: string, data: Partial<RuleForm>): Promise<AccrualRule> {
  return customFetch<AccrualRule>(`/api/hr/leave-accrual-rules/${id}`, {
    method: "PATCH",
    body: JSON.stringify({
      ...data,
      maxBalance: data.maxBalance !== undefined ? (data.maxBalance !== "" ? data.maxBalance : null) : undefined,
    }),
  });
}

async function deleteRule(id: string): Promise<void> {
  await customFetch<void>(`/api/hr/leave-accrual-rules/${id}`, { method: "DELETE" });
}

// ── Simulation helper ─────────────────────────────────────────────────────────

function simulateAccrual(
  accrualAmount: number,
  maxBalance: number | null,
  months: number,
): { month: number; balance: number }[] {
  const results: { month: number; balance: number }[] = [];
  let balance = 0;
  for (let m = 1; m <= months; m++) {
    balance = maxBalance !== null ? Math.min(balance + accrualAmount, maxBalance) : balance + accrualAmount;
    results.push({ month: m, balance: parseFloat(balance.toFixed(2)) });
  }
  return results;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function LeaveAccrualRules() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RuleForm>(EMPTY_FORM);
  const [simMonths, setSimMonths] = useState(12);
  const [simStartBalance, setSimStartBalance] = useState(0);

  const { data: rules = [], isLoading } = useQuery<AccrualRule[]>({
    queryKey: ["leave-accrual-rules"],
    queryFn: fetchRules,
  });

  const createMutation = useMutation({
    mutationFn: createRule,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leave-accrual-rules"] });
      setShowForm(false);
      setForm(EMPTY_FORM);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<RuleForm> }) => updateRule(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leave-accrual-rules"] });
      setShowForm(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteRule,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["leave-accrual-rules"] }),
  });

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function openEdit(rule: AccrualRule) {
    setEditingId(rule.id);
    setForm({
      name: rule.name,
      leaveType: rule.leaveType,
      accrualMethod: rule.accrualMethod,
      accrualAmount: rule.accrualAmount,
      maxBalance: rule.maxBalance ?? "",
      minTenureMonths: rule.minTenureMonths,
      appliesTo: rule.appliesTo,
      isActive: rule.isActive,
    });
    setShowForm(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (editingId) {
      updateMutation.mutate({ id: editingId, data: form });
    } else {
      createMutation.mutate(form);
    }
  }

  // Simulation data based on current form values
  const simAccrualAmount = parseFloat(form.accrualAmount) || 0;
  const simMaxBalance = form.maxBalance !== "" ? parseFloat(form.maxBalance) : null;
  const simData = simulateAccrual(simAccrualAmount, simMaxBalance, simMonths);
  // Adjust for starting balance
  const simDataWithStart = simData.map((d) => ({
    ...d,
    balance: simMaxBalance !== null
      ? Math.min(simStartBalance + d.balance, simMaxBalance)
      : simStartBalance + d.balance,
  }));

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("hr.leaveAccrualRules", "Leave Accrual Rules")}</h1>
          <p className="op-page-subtitle">
            Configure automatic leave balance accrual rules for employees
          </p>
        </div>
        <button className="op-btn op-btn--primary" onClick={openCreate}>
          + New Rule
        </button>
      </div>

      {showForm && (
        <div className="op-section-card" style={{ marginBottom: "var(--op-space-6)" }}>
          <h2 className="op-section-card__title" style={{ marginBottom: "var(--op-space-4)" }}>
            {editingId ? "Edit Accrual Rule" : "New Accrual Rule"}
          </h2>
          <form onSubmit={handleSubmit}>
            <div className="op-grid--3">
              <div className="op-form-group">
                <label className="op-form-label form-label-required">Name *</label>
                <input
                  className="op-input"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  required
                  placeholder="e.g. Annual Leave Monthly Accrual"
                />
              </div>
              <div className="op-form-group">
                <label className="op-form-label form-label-required">Leave Type *</label>
                <select
                  className="op-select"
                  value={form.leaveType}
                  onChange={(e) => setForm((f) => ({ ...f, leaveType: e.target.value }))}
                >
                  <option value="annual">Annual</option>
                  <option value="sick">Sick</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="parental">Parental</option>
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label form-label-required">Accrual Method *</label>
                <select
                  className="op-select"
                  value={form.accrualMethod}
                  onChange={(e) => setForm((f) => ({ ...f, accrualMethod: e.target.value }))}
                >
                  <option value="monthly">Monthly</option>
                  <option value="annual">Annual</option>
                </select>
              </div>
            </div>

            <div className="op-grid--4" style={{ marginTop: "var(--op-space-4)" }}>
              <div className="op-form-group">
                <label className="op-form-label form-label-required">
                  Accrual Amount (days/{form.accrualMethod === "monthly" ? "month" : "year"}) *
                </label>
                <input
                  className="op-input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.accrualAmount}
                  onChange={(e) => setForm((f) => ({ ...f, accrualAmount: e.target.value }))}
                  required
                />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Max Balance (days, blank = unlimited)</label>
                <input
                  className="op-input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.maxBalance}
                  onChange={(e) => setForm((f) => ({ ...f, maxBalance: e.target.value }))}
                  placeholder="Unlimited"
                />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Min Tenure (months)</label>
                <input
                  className="op-input"
                  type="number"
                  min="0"
                  value={form.minTenureMonths}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, minTenureMonths: parseInt(e.target.value) || 0 }))
                  }
                />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Applies To</label>
                <select
                  className="op-select"
                  value={form.appliesTo}
                  onChange={(e) => setForm((f) => ({ ...f, appliesTo: e.target.value }))}
                >
                  <option value="all">All Employees</option>
                  <option value="full_time">Full Time</option>
                  <option value="part_time">Part Time</option>
                  <option value="contractor">Contractor</option>
                </select>
              </div>
            </div>

            <div className="op-form-group" style={{ marginTop: "var(--op-space-4)", display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
              <input
                type="checkbox"
                id="isActive"
                checked={form.isActive}
                onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                style={{ width: "1rem", height: "1rem" }}
              />
              <label htmlFor="isActive" className="op-form-label" style={{ margin: 0 }}>
                Active
              </label>
            </div>

            {/* Simulation Tool */}
            <div
              className="op-section-card"
              style={{
                background: "var(--op-gray-50)",
                padding: "var(--op-space-4)",
                marginTop: "var(--op-space-4)",
                marginBottom: "var(--op-space-4)",
              }}
            >
              <h3
                style={{
                  fontSize: "var(--op-text-sm)",
                  fontWeight: 600,
                  marginBottom: "var(--op-space-3)",
                }}
              >
                Accrual Simulation
              </h3>
              <div className="op-grid--2" style={{ marginBottom: "var(--op-space-3)" }}>
                <div className="op-form-group" style={{ marginBottom: 0 }}>
                  <label className="op-form-label">Starting Balance (days)</label>
                  <input
                    className="op-input"
                    type="number"
                    min="0"
                    step="0.01"
                    value={simStartBalance}
                    onChange={(e) => setSimStartBalance(parseFloat(e.target.value) || 0)}
                    style={{ width: "9rem" }}
                  />
                </div>
                <div className="op-form-group" style={{ marginBottom: 0 }}>
                  <label className="op-form-label">Simulate (months)</label>
                  <input
                    className="op-input"
                    type="number"
                    min="1"
                    max="60"
                    value={simMonths}
                    onChange={(e) => setSimMonths(parseInt(e.target.value) || 12)}
                    style={{ width: "7rem" }}
                  />
                </div>
                {simMaxBalance !== null && (
                  <div
                    style={{
                      paddingTop: "1.5rem",
                      fontSize: "var(--op-text-sm)",
                      color: "var(--op-secondary)",
                    }}
                  >
                    Capped at <strong>{simMaxBalance} days</strong>
                  </div>
                )}
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--op-text-xs)" }}>
                  <thead>
                    <tr>
                      {simDataWithStart.map((d) => (
                        <th
                          key={d.month}
                          style={{
                            padding: "var(--op-space-1) var(--op-space-2)",
                            textAlign: "center",
                            color: "var(--op-muted)",
                            fontWeight: 600,
                            borderBottom: "1px solid var(--op-border)",
                          }}
                        >
                          M{d.month}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      {simDataWithStart.map((d) => (
                        <td
                          key={d.month}
                          style={{
                            padding: "var(--op-space-1) var(--op-space-2)",
                            textAlign: "center",
                            color:
                              simMaxBalance !== null && d.balance >= simMaxBalance
                                ? "var(--op-warning)"
                                : "var(--op-text)",
                            fontWeight: 500,
                          }}
                        >
                          {d.balance.toFixed(1)}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
              <p
                style={{
                  fontSize: "var(--op-text-xs)",
                  color: "var(--op-muted)",
                  marginTop: "var(--op-space-2)",
                }}
              >
                Values in days.{" "}
                {simMaxBalance !== null && (
                  <span style={{ color: "var(--op-warning)" }}>
                    Orange = balance capped at max.
                  </span>
                )}
              </p>
            </div>

            <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
              <button
                type="submit"
                className="op-btn op-btn--primary op-btn--sm"
                disabled={isPending}
              >
                {isPending ? t("actions.saving", "Saving…") : editingId ? "Update Rule" : "Create Rule"}
              </button>
              <button
                type="button"
                className="op-btn op-btn--ghost op-btn--sm"
                onClick={() => {
                  setShowForm(false);
                  setEditingId(null);
                  setForm(EMPTY_FORM);
                }}
              >
                {t("actions.cancel", "Cancel")}
              </button>
            </div>
          </form>
        </div>
      )}

      {isLoading ? (
        <div className="op-section-card" style={{ padding: "var(--op-space-8)", textAlign: "center" }}>
          <div className="op-spinner" style={{ margin: "0 auto" }} />
        </div>
      ) : rules.length === 0 ? (
        <div className="op-section-card">
          <div style={{ padding: "var(--op-space-16)", textAlign: "center" }}>
            <h3 className="op-empty-state__title">No accrual rules configured</h3>
            <p
              className="op-empty-state__description"
              style={{ margin: "var(--op-space-2) auto var(--op-space-5)" }}
            >
              Create your first accrual rule to automatically build up employee leave balances each
              month.
            </p>
            <button className="op-btn op-btn--primary" onClick={openCreate}>
              Create Rule
            </button>
          </div>
        </div>
      ) : (
        <div className="op-section-card" style={{ overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--op-border)" }}>
                {[
                  "Name",
                  "Leave Type",
                  "Method",
                  "Amount",
                  "Max Balance",
                  "Min Tenure",
                  "Applies To",
                  "Status",
                  "Actions",
                ].map((h) => (
                  <th
                    key={h}
                    style={{
                      padding: "var(--op-space-3) var(--op-space-4)",
                      textAlign: "left",
                      fontSize: "var(--op-text-xs)",
                      fontWeight: 600,
                      color: "var(--op-muted)",
                      textTransform: "uppercase",
                      letterSpacing: "0.05em",
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                  <td style={{ padding: "var(--op-space-3) var(--op-space-4)", fontWeight: 500 }}>
                    {rule.name}
                  </td>
                  <td style={{ padding: "var(--op-space-3) var(--op-space-4)" }}>
                    <span className="op-badge op-badge--neutral">{rule.leaveType}</span>
                  </td>
                  <td
                    style={{
                      padding: "var(--op-space-3) var(--op-space-4)",
                      fontSize: "var(--op-text-sm)",
                      color: "var(--op-secondary)",
                    }}
                  >
                    {rule.accrualMethod}
                  </td>
                  <td
                    style={{
                      padding: "var(--op-space-3) var(--op-space-4)",
                      fontSize: "var(--op-text-sm)",
                    }}
                  >
                    {rule.accrualAmount} days/{rule.accrualMethod === "monthly" ? "mo" : "yr"}
                  </td>
                  <td
                    style={{
                      padding: "var(--op-space-3) var(--op-space-4)",
                      fontSize: "var(--op-text-sm)",
                      color: "var(--op-secondary)",
                    }}
                  >
                    {rule.maxBalance ? `${rule.maxBalance} days` : "Unlimited"}
                  </td>
                  <td
                    style={{
                      padding: "var(--op-space-3) var(--op-space-4)",
                      fontSize: "var(--op-text-sm)",
                      color: "var(--op-secondary)",
                    }}
                  >
                    {rule.minTenureMonths > 0 ? `${rule.minTenureMonths} months` : "None"}
                  </td>
                  <td
                    style={{
                      padding: "var(--op-space-3) var(--op-space-4)",
                      fontSize: "var(--op-text-sm)",
                      color: "var(--op-secondary)",
                    }}
                  >
                    {rule.appliesTo.replace(/_/g, " ")}
                  </td>
                  <td style={{ padding: "var(--op-space-3) var(--op-space-4)" }}>
                    <span
                      className={`op-badge ${rule.isActive ? "op-badge--success" : "op-badge--neutral"}`}
                    >
                      {rule.isActive ? t("status.active", "Active") : t("status.inactive", "Inactive")}
                    </span>
                  </td>
                  <td style={{ padding: "var(--op-space-3) var(--op-space-4)" }}>
                    <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
                      <button
                        className="op-btn op-btn--ghost op-btn--sm"
                        onClick={() => openEdit(rule)}
                      >
                        {t("actions.edit", "Edit")}
                      </button>
                      <button
                        className="op-btn op-btn--ghost op-btn--sm"
                        style={{ color: "var(--op-danger)" }}
                        onClick={() => {
                          if (confirm(`Delete rule "${rule.name}"?`)) {
                            deleteMutation.mutate(rule.id);
                          }
                        }}
                        disabled={deleteMutation.isPending}
                      >
                        {t("actions.delete", "Delete")}
                      </button>
                    </div>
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




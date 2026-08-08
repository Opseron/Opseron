import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

// ── Types ─────────────────────────────────────────────────────────────────────

interface BracketRow {
  upTo: number;
  rate: number;
}

interface DeductionRule {
  id: string;
  tenantId: string;
  name: string;
  type: string;
  calculationMethod: string;
  value: string;
  bracketDefinition: BracketRow[] | null;
  appliesTo: string;
  isActive: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdAt: string;
}

interface RuleForm {
  name: string;
  type: string;
  calculationMethod: string;
  value: string;
  bracketDefinition: BracketRow[] | null;
  appliesTo: string;
  isActive: boolean;
  effectiveFrom: string;
  effectiveTo: string;
}

const EMPTY_FORM: RuleForm = {
  name: "",
  type: "tax",
  calculationMethod: "percentage",
  value: "0",
  bracketDefinition: null,
  appliesTo: "all",
  isActive: true,
  effectiveFrom: "",
  effectiveTo: "",
};

// ── API helpers ───────────────────────────────────────────────────────────────

async function fetchRules(isActiveFilter?: boolean): Promise<DeductionRule[]> {
  const qs = isActiveFilter !== undefined ? `?isActive=${isActiveFilter}` : "";
  return customFetch<DeductionRule[]>(`/api/hr/deduction-rules${qs}`);
}

async function createRule(data: Omit<RuleForm, "bracketDefinition"> & { bracketDefinition: BracketRow[] | null }): Promise<DeductionRule> {
  return customFetch<DeductionRule>("/api/hr/deduction-rules", {
    method: "POST",
    body: JSON.stringify({
      ...data,
      effectiveFrom: data.effectiveFrom ? new Date(data.effectiveFrom).toISOString() : undefined,
      effectiveTo: data.effectiveTo ? new Date(data.effectiveTo).toISOString() : null,
    }),
  });
}

async function updateRule(id: string, data: Partial<RuleForm> & { bracketDefinition?: BracketRow[] | null | undefined }): Promise<DeductionRule> {
  return customFetch<DeductionRule>(`/api/hr/deduction-rules/${id}`, {
    method: "PATCH",
    body: JSON.stringify({
      ...data,
      effectiveFrom: data.effectiveFrom ? new Date(data.effectiveFrom).toISOString() : undefined,
      effectiveTo: data.effectiveTo ? new Date(data.effectiveTo).toISOString() : (data.effectiveTo === "" ? null : undefined),
    }),
  });
}

async function deleteRule(id: string): Promise<void> {
  await customFetch<void>(`/api/hr/deduction-rules/${id}`, { method: "DELETE" });
}

// ── computeDeduction (client-side mirror of backend logic) ────────────────────

function computeDeduction(rule: Pick<DeductionRule, "calculationMethod" | "value" | "bracketDefinition">, grossPay: number): number {
  if (rule.calculationMethod === "percentage") {
    return grossPay * (parseFloat(rule.value) / 100);
  }
  if (rule.calculationMethod === "fixed_amount") {
    return parseFloat(rule.value);
  }
  if (rule.calculationMethod === "tiered_bracket") {
    const brackets = rule.bracketDefinition;
    if (!brackets || !Array.isArray(brackets)) return 0;
    let remaining = grossPay, total = 0, prev = 0;
    for (const bracket of brackets) {
      const taxable = Math.min(remaining, bracket.upTo - prev);
      total += taxable * (bracket.rate / 100);
      remaining -= taxable;
      prev = bracket.upTo;
      if (remaining <= 0) break;
    }
    return total;
  }
  return 0;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function DeductionRules() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [filterActive, setFilterActive] = useState<boolean | undefined>(undefined);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RuleForm>(EMPTY_FORM);
  const [previewGross, setPreviewGross] = useState("5000");

  const { data: rules = [], isLoading } = useQuery<DeductionRule[]>({
    queryKey: ["deduction-rules", filterActive],
    queryFn: () => fetchRules(filterActive),
  });

  const createMutation = useMutation({
    mutationFn: (data: Parameters<typeof createRule>[0]) => createRule(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deduction-rules"] });
      setShowForm(false);
      setForm(EMPTY_FORM);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof updateRule>[1] }) => updateRule(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deduction-rules"] });
      setShowForm(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteRule(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["deduction-rules"] }),
  });

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function openEdit(rule: DeductionRule) {
    setEditingId(rule.id);
    setForm({
      name: rule.name,
      type: rule.type,
      calculationMethod: rule.calculationMethod,
      value: rule.value,
      bracketDefinition: rule.bracketDefinition ?? null,
      appliesTo: rule.appliesTo,
      isActive: rule.isActive,
      effectiveFrom: rule.effectiveFrom ? rule.effectiveFrom.slice(0, 10) : "",
      effectiveTo: rule.effectiveTo ? rule.effectiveTo.slice(0, 10) : "",
    });
    setShowForm(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      ...form,
      bracketDefinition: form.calculationMethod === "tiered_bracket" ? form.bracketDefinition : null,
    };
    if (editingId) {
      updateMutation.mutate({ id: editingId, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  }

  function addBracket() {
    setForm(f => ({
      ...f,
      bracketDefinition: [...(f.bracketDefinition ?? []), { upTo: 0, rate: 0 }],
    }));
  }

  function removeBracket(idx: number) {
    setForm(f => ({
      ...f,
      bracketDefinition: (f.bracketDefinition ?? []).filter((_, i) => i !== idx),
    }));
  }

  function updateBracket(idx: number, field: keyof BracketRow, val: number) {
    setForm(f => ({
      ...f,
      bracketDefinition: (f.bracketDefinition ?? []).map((b, i) => i === idx ? { ...b, [field]: val } : b),
    }));
  }

  // Preview computation
  const grossNum = parseFloat(previewGross) || 0;
  const previewDeduction = showForm
    ? computeDeduction(
        {
          calculationMethod: form.calculationMethod,
          value: form.value,
          bracketDefinition: form.calculationMethod === "tiered_bracket" ? form.bracketDefinition : null,
        },
        grossNum,
      )
    : 0;

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("hr.deductionRules", "Deduction Rules")}</h1>
          <p className="op-page-subtitle">Configure payroll deduction rules for taxes, pension, and benefits</p>
        </div>
        <div className="op-header-actions">
          <select
            className="op-input"
            style={{ width: "10rem" }}
            value={filterActive === undefined ? "" : String(filterActive)}
            onChange={e => setFilterActive(e.target.value === "" ? undefined : e.target.value === "true")}
          >
            <option value="">All Rules</option>
            <option value="true">{t("status.active", "Active")} Only</option>
            <option value="false">{t("status.inactive", "Inactive")} Only</option>
          </select>
          <button className="op-btn op-btn--primary" onClick={openCreate}>+ New Rule</button>
        </div>
      </div>

      {showForm && (
        <div className="op-section-card" style={{ marginBottom: "var(--op-space-6)" }}>
          <h2 className="op-section-card__title" style={{ marginBottom: "var(--op-space-4)" }}>
            {editingId ? "Edit Rule" : "New Deduction Rule"}
          </h2>
          <form onSubmit={handleSubmit}>
            <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
              <div className="op-form-group">
                <label className="op-form-label">Name *</label>
                <input
                  className="op-input"
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  required
                  placeholder="e.g. Income Tax"
                />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Type *</label>
                <select
                  className="op-select"
                  value={form.type}
                  onChange={e => setForm(f => ({ ...f, type: e.target.value }))}
                >
                  <option value="tax">Tax</option>
                  <option value="pension">Pension</option>
                  <option value="health_insurance">Health Insurance</option>
                  <option value="social_security">Social Security</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Calculation Method *</label>
                <select
                  className="op-select"
                  value={form.calculationMethod}
                  onChange={e => setForm(f => ({ ...f, calculationMethod: e.target.value }))}
                >
                  <option value="percentage">Percentage</option>
                  <option value="fixed_amount">Fixed Amount</option>
                  <option value="tiered_bracket">Tiered Bracket</option>
                </select>
              </div>
            </div>

            <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
              {form.calculationMethod !== "tiered_bracket" && (
                <div className="op-form-group">
                  <label className="op-form-label">
                    {form.calculationMethod === "percentage" ? "Rate (%)" : "Amount"}
                  </label>
                  <input
                    className="op-input"
                    type="number"
                    step="0.0001"
                    min="0"
                    value={form.value}
                    onChange={e => setForm(f => ({ ...f, value: e.target.value }))}
                    required
                  />
                </div>
              )}
              <div className="op-form-group">
                <label className="op-form-label">Applies To</label>
                <select
                  className="op-select"
                  value={form.appliesTo}
                  onChange={e => setForm(f => ({ ...f, appliesTo: e.target.value }))}
                >
                  <option value="all">All Employees</option>
                  <option value="full_time">Full Time</option>
                  <option value="part_time">Part Time</option>
                  <option value="contractor">Contractor</option>
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Effective From *</label>
                <input
                  className="op-input"
                  type="date"
                  value={form.effectiveFrom}
                  onChange={e => setForm(f => ({ ...f, effectiveFrom: e.target.value }))}
                  required
                />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Effective To (optional)</label>
                <input
                  className="op-input"
                  type="date"
                  value={form.effectiveTo}
                  onChange={e => setForm(f => ({ ...f, effectiveTo: e.target.value }))}
                />
              </div>
            </div>

            <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
              <div className="op-form-group" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
                <input
                  type="checkbox"
                  id="isActive"
                  checked={form.isActive}
                  onChange={e => setForm(f => ({ ...f, isActive: e.target.checked }))}
                  style={{ width: "1rem", height: "1rem" }}
                />
                <label htmlFor="isActive" className="op-form-label" style={{ margin: 0 }}>Active</label>
              </div>
            </div>

            {form.calculationMethod === "tiered_bracket" && (
              <div style={{ marginBottom: "var(--op-space-4)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--op-space-2)" }}>
                  <label className="op-form-label">Bracket Definition</label>

                  <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={addBracket}>+ Add Bracket</button>
                </div>
                {form.bracketDefinition === null || form.bracketDefinition.length === 0 && (
                  <p style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)" }}>No brackets defined. Add at least one bracket.</p>
                )}
                {(form.bracketDefinition ?? []).map((bracket, idx) => (
                  <div key={idx} style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap",alignItems: "center" }}>
                    <div className="op-form-group">
                      <label className="op-form-label">Up To</label>
                      <input
                        className="op-input"
                        type="number"
                        min="0"
                        value={bracket.upTo}
                        onChange={e => updateBracket(idx, "upTo", parseFloat(e.target.value) || 0)}
                      />
                    </div>
                    <div className="op-form-group">
                      <label className="op-form-label">Rate (%)</label>
                      <input
                        className="op-input"
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={bracket.rate}
                        onChange={e => updateBracket(idx, "rate", parseFloat(e.target.value) || 0)}
                      />
                    </div>
                    <div style={{ paddingTop: "1.5rem" }}>
                      <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => removeBracket(idx)}>Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Sample Preview */}
            <div className="op-section-card" style={{ background: "var(--op-gray-50)", padding: "var(--op-space-4)", marginBottom: "var(--op-space-4)" }}>
              <h3 style={{ fontSize: "var(--op-text-sm)", fontWeight: 600, marginBottom: "var(--op-space-3)" }}>Sample Preview</h3>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-4)" }}>
                <div className="op-form-group" style={{ marginBottom: 0 }}>
                  <label className="op-form-label">Gross Pay</label>
                  <input
                    className="op-input"
                    type="number"
                    min="0"
                    value={previewGross}
                    onChange={e => setPreviewGross(e.target.value)}
                    style={{ width: "10rem" }}
                  />
                </div>
                <div style={{ paddingTop: "1.5rem" }}>
                  <span style={{ fontSize: "var(--op-text-sm)", color: "var(--op-secondary)" }}>
                    Deduction: <strong style={{ color: "var(--op-text)" }}>
                      {previewDeduction.toFixed(2)}
                    </strong>
                    {" "}({grossNum > 0 ? ((previewDeduction / grossNum) * 100).toFixed(2) : "0.00"}% of gross)
                  </span>
                </div>
              </div>
            </div>

            <div className="op-form-actions">
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
                {isPending ? t("actions.saving", "Saving…") : editingId ? "Update Rule" : "Create Rule"}
              </button>
              <button
                type="button"
                className="op-btn op-btn--ghost op-btn--sm"
                onClick={() => { setShowForm(false); setEditingId(null); setForm(EMPTY_FORM); }}
              >
                {t("actions.cancel")}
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
            <h3 className="op-empty-state__title">No deduction rules configured</h3>
            <p className="op-empty-state__description" style={{ margin: "var(--op-space-2) auto var(--op-space-5)" }}>
              Create your first deduction rule to start computing payroll deductions automatically.
            </p>
            <button className="op-btn op-btn--primary" onClick={openCreate}>Create Rule</button>
          </div>
        </div>
      ) : (
        <div className="op-section-card" style={{ overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--op-border)" }}>
                {["Name", "Type", "Method", "Value", "Applies To", "Status", "Effective From", "Actions"].map(h => (
                  <th key={h} style={{ padding: "var(--op-space-3) var(--op-space-4)", textAlign: "left", fontSize: "var(--op-text-xs)", fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rules.map(rule => (
                <tr key={rule.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                  <td style={{ padding: "var(--op-space-3) var(--op-space-4)", fontWeight: 500 }}>{rule.name}</td>
                  <td style={{ padding: "var(--op-space-3) var(--op-space-4)" }}>
                    <span className="op-badge op-badge--neutral">{rule.type.replace(/_/g, " ")}</span>
                  </td>
                  <td style={{ padding: "var(--op-space-3) var(--op-space-4)", fontSize: "var(--op-text-sm)", color: "var(--op-secondary)" }}>
                    {rule.calculationMethod.replace(/_/g, " ")}
                  </td>
                  <td style={{ padding: "var(--op-space-3) var(--op-space-4)", fontSize: "var(--op-text-sm)" }}>
                    {rule.calculationMethod === "tiered_bracket"
                      ? `${(rule.bracketDefinition ?? []).length} brackets`
                      : rule.calculationMethod === "percentage"
                        ? `${rule.value}%`
                        : rule.value}
                  </td>
                  <td style={{ padding: "var(--op-space-3) var(--op-space-4)", fontSize: "var(--op-text-sm)", color: "var(--op-secondary)" }}>
                    {rule.appliesTo.replace(/_/g, " ")}
                  </td>
                  <td style={{ padding: "var(--op-space-3) var(--op-space-4)" }}>
                    <span className={`op-badge ${rule.isActive ? "op-badge--success" : "op-badge--neutral"}`}>
                      {rule.isActive ? t("status.active") : t("status.inactive")}
                    </span>
                  </td>
                  <td style={{ padding: "var(--op-space-3) var(--op-space-4)", fontSize: "var(--op-text-sm)", color: "var(--op-secondary)" }}>
                    {rule.effectiveFrom ? new Date(rule.effectiveFrom).toLocaleDateString() : "—"}
                  </td>
                  <td style={{ padding: "var(--op-space-3) var(--op-space-4)" }}>
                    <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
                      <button
                        className="op-btn op-btn--ghost op-btn--sm"
                        onClick={() => openEdit(rule)}
                      >
                        {t("actions.edit")}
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
                        {t("actions.delete")}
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




import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  useAssignmentRules,
  useCreateAssignmentRule,
  useUpdateAssignmentRule,
  useDeleteAssignmentRule,
} from "../hooks";
import { Zap } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────
interface Condition {
  field: string;
  operator: string;
  value: string;
}

interface AssignmentRule {
  id: string;
  name: string;
  conditions: Condition[];
  assignTo?: string | null;
  method: "round_robin" | "specific";
  priority: number;
  isActive: boolean;
  createdAt?: string;
}

const FIELD_OPTIONS = [
  { value: "industry",        label: "Industry" },
  { value: "company_size",    label: "Company Size" },
  { value: "geography",       label: "Geography" },
  { value: "source",          label: "Source" },
  { value: "status",          label: "Status" },
  { value: "estimated_value", label: "Estimated Value" },
];

const OPERATOR_OPTIONS = [
  { value: "equals",        label: "Equals" },
  { value: "not_equals",    label: "Not Equals" },
  { value: "contains",      label: "Contains" },
  { value: "greater_than",  label: "Greater Than" },
  { value: "less_than",     label: "Less Than" },
  { value: "in",            label: "In (comma-separated)" },
];

const NUMERIC_FIELDS = new Set(["company_size", "estimated_value"]);

// ── Empty form state ──────────────────────────────────────────────────────────
function emptyForm(): Omit<AssignmentRule, "id" | "createdAt"> {
  return {
    name: "",
    method: "round_robin",
    assignTo: "",
    priority: 10,
    isActive: true,
    conditions: [{ field: "industry", operator: "equals", value: "" }],
  };
}

// ── Skeleton ──────────────────────────────────────────────────────────────────
function RulesSkeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
      {[...Array(3)].map((_, i) => (
        <div key={i} className="op-section-card" style={{ padding: "var(--space-4)" }}>
          <div style={{ display: "flex", gap: "var(--space-4)", alignItems: "center" }}>
            <div className="op-skeleton" style={{ height: "1rem", width: "14rem" }} />
            <div className="op-skeleton" style={{ height: "1rem", width: "7rem" }} />
            <div className="op-skeleton" style={{ height: "1rem", width: "4rem", marginLeft: "auto" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Condition Row ─────────────────────────────────────────────────────────────
function ConditionRow({
  condition,
  index,
  onChange,
  onRemove,
  canRemove,
}: {
  condition: Condition;
  index: number;
  onChange: (idx: number, updated: Condition) => void;
  onRemove: (idx: number) => void;
  canRemove: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", flexWrap: "wrap" }}>
      {index > 0 && (
        <span style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--op-muted)", minWidth: "2rem", textAlign: "center" }}>
          AND
        </span>
      )}
      {index === 0 && (
        <span style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--op-muted)", minWidth: "2rem", textAlign: "center" }}>
          IF
        </span>
      )}

      <select
        value={condition.field}
        onChange={e => onChange(index, { ...condition, field: e.target.value })}
        style={{ padding: "var(--space-1) var(--space-2)", borderRadius: "var(--radius-md)", border: "1px solid var(--op-border)", background: "var(--op-surface)", fontSize: "var(--text-sm)", minWidth: "10rem" }}
      >
        {FIELD_OPTIONS.map(f => (
          <option key={f.value} value={f.value}>{f.label}</option>
        ))}
      </select>

      <select
        value={condition.operator}
        onChange={e => onChange(index, { ...condition, operator: e.target.value })}
        style={{ padding: "var(--space-1) var(--space-2)", borderRadius: "var(--radius-md)", border: "1px solid var(--op-border)", background: "var(--op-surface)", fontSize: "var(--text-sm)", minWidth: "9rem" }}
      >
        {OPERATOR_OPTIONS.map(o => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>

      <input
        type={NUMERIC_FIELDS.has(condition.field) ? "number" : "text"}
        value={condition.value}
        onChange={e => onChange(index, { ...condition, value: e.target.value })}
        placeholder="Value…"
        style={{ padding: "var(--space-1) var(--space-2)", borderRadius: "var(--radius-md)", border: "1px solid var(--op-border)", background: "var(--op-surface)", fontSize: "var(--text-sm)", minWidth: "9rem", flex: 1 }}
      />

      {canRemove && (
        <button
          type="button"
          className="op-btn op-btn--ghost op-btn--xs"
          onClick={() => onRemove(index)}
          style={{ color: "var(--op-badge-red)" }}
          title={t("actions.remove", "Remove")}
        >
          {t("actions.remove", "Remove")}
        </button>
      )}
    </div>
  );
}

// ── Rule Form Panel ───────────────────────────────────────────────────────────
function RuleFormPanel({
  initial,
  onSave,
  onCancel,
  isSaving,
}: {
  initial: Omit<AssignmentRule, "id" | "createdAt">;
  onSave: (data: Omit<AssignmentRule, "id" | "createdAt">) => void;
  onCancel: () => void;
  isSaving: boolean;
}) {
  const [form, setForm] = useState(initial);

  function setField<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  function handleConditionChange(idx: number, updated: Condition) {
    const next = [...form.conditions];
    next[idx] = updated;
    setField("conditions", next);
  }

  function handleConditionRemove(idx: number) {
    setField("conditions", form.conditions.filter((_, i) => i !== idx));
  }

  function handleAddCondition() {
    setField("conditions", [...form.conditions, { field: "industry", operator: "equals", value: "" }]);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave(form);
  }

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">{initial.name ? "Edit Rule" : "New Rule"}</span>
      </div>
      <form onSubmit={handleSubmit}>
        <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>

          {/* Name */}
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
            <label style={{ fontSize: "var(--text-sm)", fontWeight: 600 }}>Rule Name</label>
            <input
              required
              type="text"
              value={form.name}
              onChange={e => setField("name", e.target.value)}
              placeholder="e.g. Enterprise EMEA → Alice"
              style={{ padding: "var(--space-2) var(--space-3)", borderRadius: "var(--radius-md)", border: "1px solid var(--op-border)", background: "var(--op-surface)", fontSize: "var(--text-sm)" }}
            />
          </div>

          {/* Method */}
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
            <label style={{ fontSize: "var(--text-sm)", fontWeight: 600 }}>Assignment Method</label>
            <div style={{ display: "flex", gap: "var(--space-3)" }}>
              {(["round_robin", "specific"] as const).map(m => (
                <label key={m} style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", cursor: "pointer", fontSize: "var(--text-sm)" }}>
                  <input
                    type="radio"
                    name="method"
                    value={m}
                    checked={form.method === m}
                    onChange={() => setField("method", m)}
                  />
                  {m === "round_robin" ? "Round Robin" : "Specific User"}
                </label>
              ))}
            </div>
          </div>

          {/* Assign To (only when specific) */}
          {form.method === "specific" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
              <label style={{ fontSize: "var(--text-sm)", fontWeight: 600 }}>Assign To (User ID)</label>
              <input
                type="text"
                value={form.assignTo ?? ""}
                onChange={e => setField("assignTo", e.target.value)}
                placeholder="User UUID…"
                style={{ padding: "var(--space-2) var(--space-3)", borderRadius: "var(--radius-md)", border: "1px solid var(--op-border)", background: "var(--op-surface)", fontSize: "var(--text-sm)" }}
              />
            </div>
          )}

          {/* Priority */}
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
            <label style={{ fontSize: "var(--text-sm)", fontWeight: 600 }}>
              Priority <span style={{ fontWeight: 400, color: "var(--op-muted)" }}>(lower = higher priority)</span>
            </label>
            <input
              type="number"
              min={1}
              value={form.priority}
              onChange={e => setField("priority", Number(e.target.value))}
              style={{ padding: "var(--space-2) var(--space-3)", borderRadius: "var(--radius-md)", border: "1px solid var(--op-border)", background: "var(--op-surface)", fontSize: "var(--text-sm)", width: "8rem" }}
            />
          </div>

          {/* Conditions */}
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <label style={{ fontSize: "var(--text-sm)", fontWeight: 600 }}>Conditions</label>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)", padding: "var(--space-3)", borderRadius: "var(--radius-md)", border: "1px solid var(--op-border)", background: "var(--op-surface)" }}>
              {form.conditions.map((cond, idx) => (
                <ConditionRow
                  key={idx}
                  condition={cond}
                  index={idx}
                  onChange={handleConditionChange}
                  onRemove={handleConditionRemove}
                  canRemove={form.conditions.length > 1}
                />
              ))}
              <button
                type="button"
                className="op-btn op-btn--ghost op-btn--sm"
                onClick={handleAddCondition}
                style={{ alignSelf: "flex-start", marginTop: "var(--space-1)" }}
              >
                + Add Condition
              </button>
            </div>
          </div>

          {/* Active toggle */}
          <label style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", cursor: "pointer" }}>
            <div
              onClick={() => setField("isActive", !form.isActive)}
              style={{
                width: "2.5rem", height: "1.25rem", borderRadius: "var(--radius-full)",
                background: form.isActive ? "var(--op-accent)" : "var(--op-gray-300)",
                position: "relative", transition: "background 0.2s", cursor: "pointer",
              }}
            >
              <div style={{
                position: "absolute", top: "2px",
                left: form.isActive ? "calc(100% - 1.05rem)" : "2px",
                width: "1rem", height: "1rem", borderRadius: "50%",
                background: "var(--op-white)", transition: "left 0.2s",
                boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
              }} />
            </div>
            <span style={{ fontSize: "var(--text-sm)", fontWeight: 600 }}>Active</span>
          </label>
        </div>

        <div style={{ padding: "var(--space-4)", display: "flex", justifyContent: "flex-end", gap: "var(--space-3)", borderTop: "1px solid var(--op-border)" }}>
          <button type="button" className="op-btn op-btn--ghost" onClick={onCancel} disabled={isSaving}>
            Cancel
          </button>
          <button type="submit" className="op-btn op-btn--primary" disabled={isSaving}>
            {isSaving ? "Saving…" : "Save Rule"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function LeadAssignmentRules() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data, isLoading } = useAssignmentRules();
  const createRule = useCreateAssignmentRule();
  const updateRule = useUpdateAssignmentRule();
  const deleteRule = useDeleteAssignmentRule();

  const [editingId, setEditingId] = useState<string | null>(null); // null = new, string = existing id
  const [showForm, setShowForm] = useState(false);

  const rules: AssignmentRule[] = Array.isArray(data) ? data : [];
  const sortedRules = [...rules].sort((a, b) => a.priority - b.priority);

  const editingRule = editingId ? rules.find(r => r.id === editingId) : null;

  function handleNew() {
    setEditingId(null);
    setShowForm(true);
  }

  function handleEdit(rule: AssignmentRule) {
    setEditingId(rule.id);
    setShowForm(true);
  }

  function handleCancel() {
    setShowForm(false);
    setEditingId(null);
  }

  function handleSave(formData: Omit<AssignmentRule, "id" | "createdAt">) {
    if (editingId) {
      updateRule.mutate(
        { id: editingId, ...formData } as { id: string } & Record<string, unknown>,
        { onSuccess: () => { setShowForm(false); setEditingId(null); } },
      );
    } else {
      createRule.mutate(formData as unknown as Record<string, unknown>, {
        onSuccess: () => { setShowForm(false); },
      });
    }
  }

  function handleDelete(id: string) {
    if (!confirm("Delete this assignment rule?")) return;
    deleteRule.mutate(id);
  }

  function handleToggleActive(rule: AssignmentRule) {
    updateRule.mutate({ id: rule.id, isActive: !rule.isActive } as { id: string } & Record<string, unknown>);
  }

  function handlePriorityUp(rule: AssignmentRule, idx: number) {
    if (idx === 0) return;
    const prev = sortedRules[idx - 1];
    updateRule.mutate({ id: rule.id, priority: prev.priority - 1 } as { id: string } & Record<string, unknown>);
  }

  function handlePriorityDown(rule: AssignmentRule, idx: number) {
    if (idx === sortedRules.length - 1) return;
    const next = sortedRules[idx + 1];
    updateRule.mutate({ id: rule.id, priority: next.priority + 1 } as { id: string } & Record<string, unknown>);
  }

  const isSaving = createRule.isPending || updateRule.isPending;

  return (
    <div className="op-page">
      {/* Breadcrumb */}
      <nav style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", marginBottom: "var(--space-3)", display: "flex", gap: "var(--space-1)", alignItems: "center" }}>
        <button className="op-btn op-btn--ghost op-btn--xs" style={{ padding: 0, fontWeight: 400, minHeight: 0 }} onClick={() => navigate("/leads")}>
          Leads
        </button>
        <span>/</span>
        <span style={{ color: "var(--op-text)" }}>Assignment Rules</span>
      </nav>

      {/* Page Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("leads.assignmentRules", "Assignment Rules")}</h1>
          <p className="op-page-subtitle">
            Automatically route incoming leads to the right rep based on conditions.
          </p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={handleNew}>
            + New Rule
          </button>
        </div>
      </div>

      {/* Form panel */}
      {showForm && (
        <div style={{ marginBottom: "var(--space-5)" }}>
          <RuleFormPanel
            initial={editingRule
              ? { name: editingRule.name, method: editingRule.method, assignTo: editingRule.assignTo, priority: editingRule.priority, isActive: editingRule.isActive, conditions: editingRule.conditions }
              : emptyForm()
            }
            onSave={handleSave}
            onCancel={handleCancel}
            isSaving={isSaving}
          />
        </div>
      )}

      {/* Rules list */}
      {isLoading ? (
        <RulesSkeleton />
      ) : sortedRules.length === 0 && !showForm ? (
        <div className="op-section-card">
          <div style={{ padding: "var(--space-16)", textAlign: "center" }}>
            <div style={{ marginBottom: "var(--space-4)" }}><Zap size={48} /></div>
            <h3 className="op-empty-state__title">No assignment rules yet</h3>
            <p className="op-empty-state__description" style={{ margin: "var(--space-2) auto var(--space-5)", maxWidth: "28rem" }}>
              Create rules to automatically assign incoming leads to the right sales rep based on industry, geography, deal size, and more.
            </p>
            <button className="op-btn op-btn--primary" onClick={handleNew}>
              Create First Rule
            </button>
          </div>
        </div>
      ) : sortedRules.length > 0 ? (
        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">Rules</span>
            <span style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
              Evaluated in priority order (lowest number first)
            </span>
          </div>
          <div className="op-section-card__body" style={{ padding: 0, overflowX: "auto" }}>
            <table className="op-table">
              <thead>
                <tr>
                  <th style={{ width: "3rem" }}>Priority</th>
                  <th>Name</th>
                  <th>Method</th>
                  <th>Conditions</th>
                  <th style={{ textAlign: "center" }}>Active</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedRules.map((rule, idx) => (
                  <tr key={rule.id}>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" }}>
                        <button
                          className="op-btn op-btn--ghost op-btn--xs"
                          onClick={() => handlePriorityUp(rule, idx)}
                          disabled={idx === 0}
                          title="Increase priority"
                          style={{ padding: "0 var(--space-1)", lineHeight: 1 }}
                        >
                          ▲
                        </button>
                        <span style={{ fontWeight: 700, fontSize: "var(--text-sm)" }}>{rule.priority}</span>
                        <button
                          className="op-btn op-btn--ghost op-btn--xs"
                          onClick={() => handlePriorityDown(rule, idx)}
                          disabled={idx === sortedRules.length - 1}
                          title="Decrease priority"
                          style={{ padding: "0 var(--space-1)", lineHeight: 1 }}
                        >
                          ▼
                        </button>
                      </div>
                    </td>
                    <td>
                      <span style={{ fontWeight: 600 }}>{rule.name}</span>
                    </td>
                    <td>
                      <span className={`op-badge ${rule.method === "round_robin" ? "op-badge--blue" : "op-badge--purple"}`}>
                        {rule.method === "round_robin" ? "Round Robin" : "Specific"}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontSize: "var(--text-sm)", color: "var(--op-muted)" }}>
                        {rule.conditions?.length ?? 0} condition{(rule.conditions?.length ?? 0) !== 1 ? "s" : ""}
                      </span>
                    </td>
                    <td style={{ textAlign: "center" }}>
                      <div
                        onClick={() => handleToggleActive(rule)}
                        style={{
                          display: "inline-flex",
                          width: "2.5rem", height: "1.25rem", borderRadius: "var(--radius-full)",
                          background: rule.isActive ? "var(--op-accent)" : "var(--op-gray-300)",
                          position: "relative", cursor: "pointer", transition: "background 0.2s",
                        }}
                      >
                        <div style={{
                          position: "absolute", top: "2px",
                          left: rule.isActive ? "calc(100% - 1.05rem)" : "2px",
                          width: "1rem", height: "1rem", borderRadius: "50%",
                          background: "var(--op-white)", transition: "left 0.2s",
                          boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                        }} />
                      </div>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "flex", gap: "var(--space-1)", justifyContent: "flex-end" }}>
                        <button
                          className="op-btn op-btn--ghost op-btn--xs"
                          onClick={() => handleEdit(rule)}
                          title="Edit rule"
                        >
                          Edit
                        </button>
                        <button
                          className="op-btn op-btn--ghost op-btn--xs"
                          onClick={() => handleDelete(rule.id)}
                          style={{ color: "var(--op-badge-red)" }}
                          title="Delete rule"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
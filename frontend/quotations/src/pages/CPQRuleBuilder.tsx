import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  useCpqRules,
  useCreateCpqRule,
  useUpdateCpqRule,
  useDeleteCpqRule,
  useSimulateCpqRules,
  useCpqRuleAnalytics,
} from "../hooks";

// ─── Types ────────────────────────────────────────────────────────────────────

export type RuleType = "inclusion" | "exclusion" | "recommendation" | "pricing";

export interface RuleCondition {
  field: string;
  operator: string;
  value: string;
}

export interface CpqRule {
  id: string;
  name: string;
  description?: string;
  type: RuleType;
  conditions: RuleCondition[];
  action: string;
  actionValue?: string;
  isActive: boolean;
  priority: number;
  triggerCount?: number;
  violationRate?: number;
}

interface SimulateLineItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
}

interface SimulateResult {
  violations: { ruleId: string; ruleName: string; message: string; type: RuleType }[];
  recommendations: { ruleId: string; ruleName: string; description: string; priceImpact?: number }[];
  adjustedPrice: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const RULE_TYPES: { value: RuleType; label: string; color: string; icon: string }[] = [
  { value: "inclusion",      label: "Inclusion",      color: "var(--op-success)", icon: "" },
  { value: "exclusion",      label: "Exclusion",      color: "var(--op-danger)", icon: "" },
  { value: "recommendation", label: "Recommendation", color: "var(--op-badge-blue)", icon: "" },
  { value: "pricing",        label: "Pricing",        color: "var(--op-chart-3)", icon: "" },
];

const CONDITION_FIELDS = [
  "product_id", "product_category", "quantity", "total_amount",
  "customer_segment", "account_tier", "discount_pct",
];

const CONDITION_OPERATORS = ["equals", "not_equals", "greater_than", "less_than", "contains", "in"];

const EMPTY_CONDITION: RuleCondition = { field: "product_id", operator: "equals", value: "" };

const EMPTY_RULE: Omit<CpqRule, "id"> = {
  name: "",
  description: "",
  type: "inclusion",
  conditions: [{ ...EMPTY_CONDITION }],
  action: "",
  actionValue: "",
  isActive: true,
  priority: 10,
};

// ─── Small helpers ─────────────────────────────────────────────────────────────

function ruleTypeMeta(type: RuleType) {
  return RULE_TYPES.find(r => r.value === type) ?? RULE_TYPES[0];
}

function RuleTypeBadge({ type }: { type: RuleType }) {
  const meta = ruleTypeMeta(type);
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: "0.25rem",
      padding: "0.125rem 0.5rem", borderRadius: "999px", fontSize: "0.7rem",
      fontWeight: 600, background: meta.color + "18", color: meta.color,
    }}>
      {meta.icon} {meta.label}
    </span>
  );
}

function SkeletonRow() {
  return (
    <tr>
      {[...Array(6)].map((_, i) => (
        <td key={i} style={{ padding: "0.75rem 1rem" }}>
          <div className="op-skeleton" style={{ height: "0.875rem", borderRadius: 4, width: i === 0 ? "60%" : "40%" }} />
        </td>
      ))}
    </tr>
  );
}

// ─── Rule Form Modal ──────────────────────────────────────────────────────────

function RuleFormModal({
  initial,
  onSave,
  onClose,
  isSaving,
}: {
  initial: Omit<CpqRule, "id"> & { id?: string };
  onSave: (rule: Omit<CpqRule, "id"> & { id?: string }) => void;
  onClose: () => void;
  isSaving: boolean;
}) {
  const [form, setForm] = useState({ ...initial });

  function setField<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm(prev => ({ ...prev, [k]: v }));
  }

  function addCondition() {
    setField("conditions", [...form.conditions, { ...EMPTY_CONDITION }]);
  }

  function removeCondition(idx: number) {
    setField("conditions", form.conditions.filter((_, i) => i !== idx));
  }

  function updateCondition(idx: number, patch: Partial<RuleCondition>) {
    setField("conditions", form.conditions.map((c, i) => i === idx ? { ...c, ...patch } : c));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) { toast.error("Rule name is required"); return; }
    if (!form.action.trim()) { toast.error("Action is required"); return; }
    if (form.conditions.some(c => !c.value.trim())) { toast.error("All condition values are required"); return; }
    onSave(form);
  }

  const isEdit = !!form.id;

  return (
    <div className="op-modal-overlay" onClick={onClose}>
      <div className="op-modal" style={{ maxWidth: "640px", width: "100%" }} onClick={e => e.stopPropagation()}>
        <div className="op-modal__header">
          <h2 style={{ fontSize: "1rem", fontWeight: 600 }}>{isEdit ? "Edit CPQ Rule" : "New CPQ Rule"}</h2>
          <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={onClose}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="op-modal__body" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>

            {/* Name + Type row */}
            <div className="op-grid op-grid--2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
              <div className="op-form-group">
                <label className="op-input__label">Rule Name *</label>
                <input className="op-input" value={form.name} onChange={e => setField("name", e.target.value)} placeholder="e.g. Require Support for Enterprise" />
              </div>
              <div className="op-form-group">
                <label className="op-input__label">Rule Type *</label>
                <select className="op-input" value={form.type} onChange={e => setField("type", e.target.value as RuleType)}>
                  {RULE_TYPES.map(rt => <option key={rt.value} value={rt.value}>{rt.icon} {rt.label}</option>)}
                </select>
              </div>
            </div>

            {/* Description */}
            <div className="op-form-group">
              <label className="op-input__label">Description</label>
              <input className="op-input" value={form.description ?? ""} onChange={e => setField("description", e.target.value)} placeholder="Optional description" />
            </div>

            {/* Conditions */}
            <div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
                <label className="op-input__label" style={{ margin: 0 }}>Conditions (IF)</label>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={addCondition}>+ Add Condition</button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                {form.conditions.map((cond, idx) => (
                  <div key={idx} className="op-grid op-grid--weighted" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: "0.5rem", alignItems: "center" }}>
                    <select className="op-input" value={cond.field} onChange={e => updateCondition(idx, { field: e.target.value })}>
                      {CONDITION_FIELDS.map(f => <option key={f} value={f}>{f.replace(/_/g, " ")}</option>)}
                    </select>
                    <select className="op-input" value={cond.operator} onChange={e => updateCondition(idx, { operator: e.target.value })}>
                      {CONDITION_OPERATORS.map(op => <option key={op} value={op}>{op.replace(/_/g, " ")}</option>)}
                    </select>
                    <input className="op-input" value={cond.value} onChange={e => updateCondition(idx, { value: e.target.value })} placeholder="Value" />
                    <button type="button" className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={() => removeCondition(idx)} disabled={form.conditions.length === 1} title="Remove condition">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Action */}
            <div className="op-grid op-grid--2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
              <div className="op-form-group">
                <label className="op-input__label">Action (THEN) *</label>
                <input className="op-input" value={form.action} onChange={e => setField("action", e.target.value)} placeholder="e.g. require_product:support-pkg" />
              </div>
              <div className="op-form-group">
                <label className="op-input__label">Action Value</label>
                <input className="op-input" value={form.actionValue ?? ""} onChange={e => setField("actionValue", e.target.value)} placeholder="e.g. 10% or product-id" />
              </div>
            </div>

            {/* Priority + Active */}
            <div className="op-grid op-grid--2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
              <div className="op-form-group">
                <label className="op-input__label">Priority (lower = higher)</label>
                <input type="number" className="op-input" value={form.priority} min={1} max={999} onChange={e => setField("priority", Number(e.target.value))} />
              </div>
              <div className="op-form-group" style={{ display: "flex", alignItems: "flex-end", paddingBottom: "0.25rem" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", fontSize: "0.875rem" }}>
                  <input type="checkbox" checked={form.isActive} onChange={e => setField("isActive", e.target.checked)} />
                  Active
                </label>
              </div>
            </div>

          </div>

          <div className="op-modal__footer">
            <button type="button" className="op-btn op-btn--ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="op-btn op-btn--primary" disabled={isSaving}>
              {isSaving ? "Saving…" : isEdit ? "Save Changes" : "Create Rule"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Simulate Panel ───────────────────────────────────────────────────────────

function SimulatePanel({ onClose }: { onClose: () => void }) {
  const simulate = useSimulateCpqRules();
  const [lineItems, setLineItems] = useState<SimulateLineItem[]>([
    { productId: "", productName: "", quantity: 1, unitPrice: 0 },
  ]);
  const [result, setResult] = useState<SimulateResult | null>(null);

  function addItem() {
    setLineItems(prev => [...prev, { productId: "", productName: "", quantity: 1, unitPrice: 0 }]);
  }

  function removeItem(idx: number) {
    setLineItems(prev => prev.filter((_, i) => i !== idx));
  }

  function updateItem(idx: number, patch: Partial<SimulateLineItem>) {
    setLineItems(prev => prev.map((it, i) => i === idx ? { ...it, ...patch } : it));
  }

  async function handleSimulate() {
    const payload = {
      lineItems: lineItems.map(it => ({
        productId: it.productId || `prod-${it.productName}`,
        productName: it.productName,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
      })),
      productConfig: {},
    };
    simulate.mutate(payload, {
      onSuccess: (data) => setResult(data as SimulateResult),
    });
  }

  const totalBase = lineItems.reduce((s, it) => s + it.quantity * it.unitPrice, 0);

  return (
    <div style={{
      background: "var(--op-surface, var(--op-bg))",
      border: "1px solid var(--op-border, var(--op-gray-200))",
      borderRadius: 12,
      padding: "1.25rem",
      display: "flex",
      flexDirection: "column",
      gap: "1rem",
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h3 style={{ fontSize: "0.9rem", fontWeight: 600, margin: 0 }}>Rule simulator</h3>
        <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={onClose} title="Close simulator">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>

      {/* Line items input */}
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 500, color: "var(--op-muted)" }}>Line Items</span>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={addItem}>+ Add Item</button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
          {lineItems.map((item, idx) => (
            <div key={idx} className="op-grid op-grid--weighted" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 5rem 6rem auto", gap: "0.4rem", alignItems: "center" }}>
              <input className="op-input" style={{ fontSize: "0.8rem" }} placeholder="Product ID" value={item.productId} onChange={e => updateItem(idx, { productId: e.target.value })} />
              <input className="op-input" style={{ fontSize: "0.8rem" }} placeholder="Product Name" value={item.productName} onChange={e => updateItem(idx, { productName: e.target.value })} />
              <input type="number" className="op-input" style={{ fontSize: "0.8rem" }} placeholder="Qty" min={1} value={item.quantity} onChange={e => updateItem(idx, { quantity: Number(e.target.value) })} />
              <input type="number" className="op-input" style={{ fontSize: "0.8rem" }} placeholder="Unit Price" min={0} step={0.01} value={item.unitPrice} onChange={e => updateItem(idx, { unitPrice: Number(e.target.value) })} />
              <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={() => removeItem(idx)} disabled={lineItems.length === 1}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          ))}
        </div>
        <div style={{ textAlign: "right", fontSize: "0.8rem", color: "var(--op-muted)", marginTop: "0.4rem" }}>
          Base total: <strong>{new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(totalBase)}</strong>
        </div>
      </div>

      <button className="op-btn op-btn--primary" onClick={handleSimulate} disabled={simulate.isPending} style={{ alignSelf: "flex-start" }}>
        {simulate.isPending ? "Running…" : "Run Simulation"}
      </button>

      {/* Results */}
      {result && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {/* Adjusted price */}
          <div style={{ background: "var(--op-bg, #fff)", border: "1px solid var(--op-border)", borderRadius: 8, padding: "0.75rem 1rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.875rem", fontWeight: 500 }}>Adjusted Total</span>
            <span style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--op-accent, var(--op-chart-1))" }}>
              {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(result.adjustedPrice)}
            </span>
          </div>

          {/* Violations */}
          {result.violations.length > 0 && (
            <div>
              <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--op-danger)", marginBottom: "0.4rem" }}>Violations ({result.violations.length})</div>
              {result.violations.map((v, i) => (
                <div key={i} style={{ background: "var(--op-danger-bg)", border: "1px solid var(--op-danger-bg)", borderRadius: 6, padding: "0.5rem 0.75rem", marginBottom: "0.3rem", fontSize: "0.8rem" }}>
                  <strong>{v.ruleName}</strong>: {v.message}
                  <RuleTypeBadge type={v.type} />
                </div>
              ))}
            </div>
          )}

          {/* Recommendations */}
          {result.recommendations.length > 0 && (
            <div>
              <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--op-badge-blue)", marginBottom: "0.4rem" }}>Recommendations ({result.recommendations.length})</div>
              {result.recommendations.map((r, i) => (
                <div key={i} style={{ background: "var(--op-accent-lt)", border: "1px solid var(--op-info-bg)", borderRadius: 6, padding: "0.5rem 0.75rem", marginBottom: "0.3rem", fontSize: "0.8rem" }}>
                  <strong>{r.ruleName}</strong>: {r.description}
                  {r.priceImpact !== undefined && (
                    <span style={{ marginLeft: "0.5rem", color: r.priceImpact > 0 ? "var(--op-danger)" : "var(--op-success)", fontWeight: 600 }}>
                      {r.priceImpact > 0 ? "+" : ""}{new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(r.priceImpact)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {result.violations.length === 0 && result.recommendations.length === 0 && (
            <div style={{ textAlign: "center", color: "var(--op-muted)", fontSize: "0.85rem", padding: "0.5rem" }}>
               No violations or recommendations — configuration looks good.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Analytics Bar ────────────────────────────────────────────────────────────

function AnalyticsBar({ isLoading, data }: { isLoading: boolean; data: { mostTriggered?: { name: string; count: number }[]; violationRate?: number; avgPriceImpact?: number } | undefined }) {
  const fmt = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

  const kpis = [
    { label: "Violation Rate",    value: data?.violationRate != null ? pct(data.violationRate) : "—",   color: "var(--op-danger)" },
    { label: "Avg Price Impact",  value: data?.avgPriceImpact != null ? fmt(data.avgPriceImpact) : "—", color: "var(--op-chart-3)" },
    { label: "Top Rule",          value: data?.mostTriggered?.[0]?.name ?? "—",                          color: "var(--op-badge-blue)" },
    { label: "Top Rule Triggers", value: data?.mostTriggered?.[0]?.count != null ? String(data.mostTriggered[0].count) : "—", color: "var(--op-success)" },
  ];

  return (
    <div className="op-grid op-grid--4" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "0.75rem", marginBottom: "1.25rem" }}>
      {kpis.map(kpi => (
        <div key={kpi.label} className="op-section-card" style={{ padding: "0.875rem 1rem" }}>
          {isLoading ? (
            <div className="op-skeleton" style={{ height: "1.5rem", borderRadius: 4, marginBottom: "0.25rem" }} />
          ) : (
            <div style={{ fontSize: "1.1rem", fontWeight: 700, color: kpi.color }}>{kpi.value}</div>
          )}
          <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: "0.125rem" }}>{kpi.label}</div>
        </div>
      ))}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CPQRuleBuilder() {
  const { t: _t } = useTranslation();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<RuleType | "">("");
  const [showSimulate, setShowSimulate] = useState(false);
  const [formState, setFormState] = useState<null | (Omit<CpqRule, "id"> & { id?: string })>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<CpqRule | null>(null);

  const { data, isLoading } = useCpqRules();
  const { data: analyticsData, isLoading: analyticsLoading } = useCpqRuleAnalytics();
  const createRule = useCreateCpqRule();
  const updateRule = useUpdateCpqRule();
  const deleteRule = useDeleteCpqRule();

  const rules: CpqRule[] = useMemo(() => {
    const raw = data as CpqRule[] | { rules?: CpqRule[]; data?: CpqRule[]; items?: CpqRule[] } | undefined;
    const list: CpqRule[] = Array.isArray(raw) ? raw : (raw?.items ?? raw?.rules ?? raw?.data ?? []);
    return list.filter(r => {
      const matchSearch = !search || r.name.toLowerCase().includes(search.toLowerCase());
      const matchType = !typeFilter || r.type === typeFilter;
      return matchSearch && matchType;
    });
  }, [data, search, typeFilter]);

  function openCreate() {
    setFormState({ ...EMPTY_RULE, conditions: [{ ...EMPTY_CONDITION }] });
  }

  function openEdit(rule: CpqRule) {
    setFormState({ ...rule });
  }

  function handleSave(form: Omit<CpqRule, "id"> & { id?: string }) {
    if (form.id) {
      updateRule.mutate({ id: form.id, ...form } as { id: string } & Record<string, unknown>, {
        onSuccess: () => setFormState(null),
      });
    } else {
      createRule.mutate(form as Record<string, unknown>, {
        onSuccess: () => setFormState(null),
      });
    }
  }

  function handleDeleteConfirm() {
    if (!deleteConfirm) return;
    deleteRule.mutate(deleteConfirm.id, {
      onSuccess: () => setDeleteConfirm(null),
    });
  }

  const hasFilters = !!search || !!typeFilter;
  const isSaving = createRule.isPending || updateRule.isPending;

  return (
    <div className="op-page-container">
      {/* Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">CPQ Rule Builder</h1>
          <p className="op-page-subtitle">
            {isLoading ? "Loading rules…" : `${rules.length} rule${rules.length !== 1 ? "s" : ""}${hasFilters ? " matching filters" : ""}`}
          </p>
        </div>
        <div className="op-page-actions">
          <button className="op-btn op-btn--secondary" onClick={() => setShowSimulate(s => !s)}>
            {showSimulate ? "Hide simulator" : "Simulate"}
          </button>
          <button className="op-btn op-btn--primary" onClick={openCreate}>+ New Rule</button>
        </div>
      </div>

      {/* Analytics KPIs */}
      <AnalyticsBar isLoading={analyticsLoading} data={analyticsData} />

      {/* Simulate panel */}
      {showSimulate && <SimulatePanel onClose={() => setShowSimulate(false)} />}

      {/* Filter bar */}
      <div className="op-filter-bar" style={{ marginTop: showSimulate ? "1rem" : undefined }}>
        <div className="op-filter-bar__search" style={{ flex: "0 1 20rem" }}>
          <input
            className="op-input"
            placeholder="Search rules…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select
          className="op-input"
          style={{ width: "11rem" }}
          value={typeFilter}
          onChange={e => setTypeFilter(e.target.value as RuleType | "")}
        >
          <option value="">All Types</option>
          {RULE_TYPES.map(rt => <option key={rt.value} value={rt.value}>{rt.icon} {rt.label}</option>)}
        </select>
        {hasFilters && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setSearch(""); setTypeFilter(""); }}>
            Clear filters
          </button>
        )}
      </div>

      {/* Rules table */}
      <div className="op-section-card" style={{ overflow: "hidden", marginTop: "1rem" }}>
        <table className="op-data-table" style={{ width: "100%" }}>
          <thead>
            <tr>
              <th>Rule Name</th>
              <th>Type</th>
              <th>Conditions</th>
              <th>Action</th>
              <th>Priority</th>
              <th>Status</th>
              <th style={{ width: "6rem" }}></th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              [...Array(5)].map((_, i) => <SkeletonRow key={i} />)
            ) : rules.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <div className="op-empty-state" style={{ padding: "3rem 1rem" }}>
                    <div className="op-empty-state__icon">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18" />
                      </svg>
                    </div>
                    <p className="op-empty-state__title">
                      {hasFilters ? "No rules match your filters" : "No CPQ rules yet"}
                    </p>
                    <p className="op-empty-state__description">
                      {hasFilters
                        ? "Try adjusting your search or type filter."
                        : "Create rules to automate product inclusions, exclusions, recommendations, and pricing logic."}
                    </p>
                    {!hasFilters && (
                      <button className="op-btn op-btn--primary" style={{ marginTop: "0.5rem" }} onClick={openCreate}>
                        Create your first rule
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              rules.map(rule => (
                <tr key={rule.id} className="table-row-hover">
                  <td style={{ padding: "0.75rem 1rem" }}>
                    <div style={{ fontWeight: 500, fontSize: "0.875rem" }}>{rule.name}</div>
                    {rule.description && (
                      <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: "0.125rem" }}>{rule.description}</div>
                    )}
                  </td>
                  <td style={{ padding: "0.75rem 1rem" }}>
                    <RuleTypeBadge type={rule.type} />
                  </td>
                  <td style={{ padding: "0.75rem 1rem", fontSize: "0.8rem", color: "var(--op-muted)" }}>
                    {rule.conditions?.length ?? 0} condition{(rule.conditions?.length ?? 0) !== 1 ? "s" : ""}
                  </td>
                  <td style={{ padding: "0.75rem 1rem", fontSize: "0.8rem", maxWidth: "12rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {rule.action}{rule.actionValue ? ` → ${rule.actionValue}` : ""}
                  </td>
                  <td style={{ padding: "0.75rem 1rem", fontSize: "0.8rem", textAlign: "center" }}>
                    {rule.priority}
                  </td>
                  <td style={{ padding: "0.75rem 1rem" }}>
                    <span style={{
                      display: "inline-block", padding: "0.125rem 0.5rem", borderRadius: "999px",
                      fontSize: "0.7rem", fontWeight: 600,
                      background: rule.isActive ? "var(--op-accent-lt)" : "var(--op-gray-50)",
                      color: rule.isActive ? "var(--op-success)" : "var(--op-muted)",
                    }}>
                      {rule.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td style={{ padding: "0.75rem 1rem" }}>
                    <div className="row-actions" style={{ display: "flex", gap: "0.25rem" }}>
                      <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" title="Edit" onClick={() => openEdit(rule)}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                      <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" title="Delete" onClick={() => setDeleteConfirm(rule)} style={{ color: "var(--op-danger)" }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Rule form modal */}
      {formState && (
        <RuleFormModal
          initial={formState}
          onSave={handleSave}
          onClose={() => setFormState(null)}
          isSaving={isSaving}
        />
      )}

      {/* Delete confirmation modal */}
      {deleteConfirm && (
        <div className="op-modal-overlay" onClick={() => setDeleteConfirm(null)}>
          <div className="op-modal" onClick={e => e.stopPropagation()}>
            <div className="op-modal__header">
              <h2>Delete CPQ Rule</h2>
              <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={() => setDeleteConfirm(null)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
            <div className="op-modal__body">
              <p style={{ fontSize: "0.875rem" }}>
                Are you sure you want to delete <strong>{deleteConfirm.name}</strong>? This cannot be undone.
              </p>
            </div>
            <div className="op-modal__footer">
              <button className="op-btn op-btn--ghost" onClick={() => setDeleteConfirm(null)}>Cancel</button>
              <button className="op-btn op-btn--destructive" onClick={handleDeleteConfirm} disabled={deleteRule.isPending}>
                {deleteRule.isPending ? "Deleting…" : "Delete Rule"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
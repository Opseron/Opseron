import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { customFetch } from "@workspace/api-client-react";
import { useCrmTerritories, useCreateCrmTerritory, useUpdateCrmTerritory, useDeleteCrmTerritory } from "../hooks";

// ── Types ──────────────────────────────────────────────────────────────────────

interface TerritoryRule {
  field: string;
  operator: string;
  value: string;
}

interface Territory {
  id: string;
  tenantId: string;
  name: string;
  assignedUserId: string;
  rules: TerritoryRule[];
  createdAt: string;
  updatedAt: string;
}

interface AssignResult {
  assigned: number;
  unassigned: number;
}

// ── Constants ──────────────────────────────────────────────────────────────────

const RULE_FIELDS = [
  { value: "industry",      label: "Industry" },
  { value: "companyName",   label: "Company Name" },
  { value: "billingAddress",label: "Billing Address" },
  { value: "sizeTier",      label: "Size Tier" },
  { value: "website",       label: "Website" },
];

const RULE_OPERATORS = [
  { value: "eq",          label: "equals" },
  { value: "neq",         label: "not equals" },
  { value: "contains",    label: "contains" },
  { value: "starts_with", label: "starts with" },
  { value: "in",          label: "in (comma-separated)" },
];

const EMPTY_RULE: TerritoryRule = { field: "industry", operator: "eq", value: "" };

// ── Territory Form Dialog ──────────────────────────────────────────────────────

interface TerritoryFormProps {
  initial?: Territory | null;
  onClose: () => void;
  onSave: (data: { name: string; assignedUserId: string; rules: TerritoryRule[] }) => void;
  isPending: boolean;
}

function TerritoryForm({ initial, onClose, onSave, isPending }: TerritoryFormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initial?.name ?? "");
  const [assignedUserId, setAssignedUserId] = useState(initial?.assignedUserId ?? "");
  const [rules, setRules] = useState<TerritoryRule[]>(initial?.rules ?? []);

  function addRule() {
    setRules(r => [...r, { ...EMPTY_RULE }]);
  }

  function removeRule(idx: number) {
    setRules(r => r.filter((_, i) => i !== idx));
  }

  function updateRule(idx: number, patch: Partial<TerritoryRule>) {
    setRules(r => r.map((rule, i) => i === idx ? { ...rule, ...patch } : rule));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (!assignedUserId.trim()) return;
    onSave({ name: name.trim(), assignedUserId: assignedUserId.trim(), rules });
  }

  return (
    <div className="op-overlay" onClick={onClose}>
      <div className="op-section-card" style={{ maxWidth: 600, width: "100%" }} onClick={e => e.stopPropagation()}>
        <div className="op-section-card__header">
          <h2>{initial ? "Edit Territory" : "New Territory"}</h2>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>{t("actions.close", "Close")}</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="op-form-field" style={{ marginBottom: "1rem" }}>
            <label className="op-form-field__label">Territory Name</label>
            <input
              className="op-input"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. North America - Tech"
              required
            />
          </div>
          <div className="op-form-field" style={{ marginBottom: "1.5rem" }}>
            <label className="op-form-field__label">Assigned User ID</label>
            <input
              className="op-input"
              value={assignedUserId}
              onChange={e => setAssignedUserId(e.target.value)}
              placeholder="User UUID"
              required
            />
          </div>

          <div style={{ marginBottom: "1rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
              <label className="op-form-field__label" style={{ margin: 0 }}>Assignment Rules</label>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={addRule}>+ Add Rule</button>
            </div>
            {rules.length === 0 && (
              <p className="text-muted" style={{ fontSize: "0.875rem" }}>No rules — territory won&apos;t auto-assign. Add at least one rule.</p>
            )}
            {rules.map((rule, idx) => (
              <div key={idx} style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.5rem" }}>
                <select
                  className="op-select"
                  style={{ flex: 1 }}
                  value={rule.field}
                  onChange={e => updateRule(idx, { field: e.target.value })}
                >
                  {RULE_FIELDS.map(f => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
                <select
                  className="op-select"
                  style={{ flex: 1 }}
                  value={rule.operator}
                  onChange={e => updateRule(idx, { operator: e.target.value })}
                >
                  {RULE_OPERATORS.map(op => (
                    <option key={op.value} value={op.value}>{op.label}</option>
                  ))}
                </select>
                <input
                  className="op-input"
                  style={{ flex: 2 }}
                  value={rule.value}
                  onChange={e => updateRule(idx, { value: e.target.value })}
                  placeholder="Value"
                />
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => removeRule(idx)}>{t("actions.remove", "Remove")}</button>
              </div>
            ))}
          </div>

          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
              {isPending ? "Saving…" : "Save"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function Territories() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<Territory | null>(null);

  const { data: rawTerritories = [], isLoading } = useCrmTerritories();
  const territories = rawTerritories as Territory[];

  const createMutation = useCreateCrmTerritory();
  const updateMutation = useUpdateCrmTerritory();
  const deleteMutation = useDeleteCrmTerritory();

  const assignMutation = useMutation({
    mutationFn: () => customFetch<AssignResult>("/api/crm/territories/assign", { method: "POST" }),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["crm-territories"] });
      toast.success(`Assignment complete: ${(result as AssignResult).assigned} assigned, ${(result as AssignResult).unassigned} unmatched`);
    },
    onError: () => toast.error("Assignment run failed"),
  });

  function handleSave(data: { name: string; assignedUserId: string; rules: TerritoryRule[] }) {
    if (editTarget) {
      updateMutation.mutate({ id: editTarget.id, ...data });
    } else {
      createMutation.mutate(data);
    }
  }

  const isSaving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("crm.territories")}</h1>
          <p className="op-page-subtitle">Define territory rules and auto-assign accounts to sales reps</p>
        </div>
        <div className="op-header-actions">
          <button
            className="op-btn op-btn--secondary"
            onClick={() => assignMutation.mutate()}
            disabled={assignMutation.isPending}
          >
            {assignMutation.isPending ? "Running…" : "Run Assignment"}
          </button>
          <button className="op-btn op-btn--primary" onClick={() => { setEditTarget(null); setShowForm(true); }}>
            + New Territory
          </button>
        </div>
      </div>

      <div className="op-stats-grid">
        <div className="op-stat-card">
          <div className="stat-icon" style={{ background: "var(--op-accent-lt)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
              <circle cx="12" cy="10" r="3"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">Total Territories</div>
            <div className="op-stat-card__value">{territories.length}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div className="stat-icon" style={{ background: "var(--op-success-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">With Rules</div>
            <div className="op-stat-card__value">{territories.filter(terr => terr.rules.length > 0).length}</div>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "var(--space-16) auto" }} />
      ) : territories.length === 0 ? (
        <div className="op-section-card" style={{ padding: "var(--space-12)", textAlign: "center" }}>
          <p style={{ color: "var(--op-muted)" }}>No territories yet. Create your first territory to start auto-assigning accounts.</p>
        </div>
      ) : (
        <div className="op-section-card" style={{ padding: 0, overflow: "auto" }}>
        <table className="op-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Assigned User</th>
              <th>Rules</th>
              <th>Created</th>
              <th style={{ width: "160px" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {territories.map(territory => (
              <tr key={territory.id}>
                <td><strong>{territory.name}</strong></td>
                <td><span className="text-muted" style={{ fontFamily: "monospace", fontSize: "0.8rem" }}>{territory.assignedUserId.slice(0, 8)}…</span></td>
                <td>
                  {territory.rules.length === 0 ? (
                    <span className="op-badge">No rules</span>
                  ) : (
                    <span className="op-badge">{territory.rules.length} rule{territory.rules.length !== 1 ? "s" : ""}</span>
                  )}
                </td>
                <td className="text-muted">{new Date(territory.createdAt).toLocaleDateString()}</td>
                <td>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <button
                      className="op-btn op-btn--ghost op-btn--sm"
                      onClick={() => { setEditTarget(territory); setShowForm(true); }}
                    >
                      Edit
                    </button>
                    <button
                      className="op-btn op-btn--ghost op-btn--sm"
                      style={{ color: "var(--op-danger)" }}
                      onClick={() => {
                        if (confirm(`Delete territory "${territory.name}"?`)) {
                          deleteMutation.mutate(territory.id);
                        }
                      }}
                      disabled={deleteMutation.isPending}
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
      )}

      {showForm && (
        <TerritoryForm
          initial={editTarget}
          onClose={() => { setShowForm(false); setEditTarget(null); }}
          onSave={handleSave}
          isPending={isSaving}
        />
      )}
    </div>
  );
}


import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery, useMutation } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

type DimensionType = "cost_center" | "department" | "project" | "branch" | "business_unit" | "profit_center" | "custom";

interface FinancialDimension {
  id: string;
  code: string;
  name: string;
  type: DimensionType;
  parentId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const DIMENSION_TYPES: DimensionType[] = ["cost_center", "department", "project", "branch", "business_unit", "profit_center", "custom"];

const TYPE_BADGE: Record<string, string> = {
  cost_center: "op-badge--primary",
  department: "op-badge--success",
  project: "op-badge--warning",
  branch: "op-badge--neutral",
  business_unit: "op-badge--outline",
  profit_center: "op-badge--danger",
  custom: "op-badge--neutral",
};

function typeLabel(type: string) {
  return type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

interface DimensionFormProps {
  initial?: Partial<FinancialDimension>;
  dimensions: FinancialDimension[];
  onSave: (data: { code: string; name: string; type: DimensionType; parentId?: string }) => void;
  onCancel: () => void;
  isPending: boolean;
}

function DimensionForm({ initial, dimensions, onSave, onCancel, isPending }: DimensionFormProps) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    code: initial?.code ?? "",
    name: initial?.name ?? "",
    type: (initial?.type ?? "cost_center") as DimensionType,
    parentId: initial?.parentId ?? "",
  });

  const parentOptions = dimensions.filter((d) => d.id !== initial?.id && d.isActive);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      code: form.code,
      name: form.name,
      type: form.type,
      parentId: form.parentId || undefined,
    });
  }

  return (
    <div className="op-overlay" onClick={onCancel}>
      <div className="op-section-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 480, position: "relative", margin: "10vh auto", padding: 0 }}>
        <div className="op-section-card__header">
          <h3 style={{ margin: 0, fontSize: 16 }}>{initial?.id ? "Edit Dimension" : "New Financial Dimension"}</h3>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.close", "Close")}</button>
        </div>
        <form onSubmit={handleSubmit} style={{ padding: "1.25rem" }}>
          <div style={{ display: "flex", gap: 12 }}>
            <div className="op-form-field" style={{ flex: 1 }}>
              <label className="op-form-field__label">Code *</label>
              <input className="op-input" required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} placeholder="e.g. CC-100" />
            </div>
            <div className="op-form-field" style={{ flex: 2 }}>
              <label className="op-form-field__label">Name *</label>
              <input className="op-input" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Marketing" />
            </div>
          </div>
          <div className="op-form-field" style={{ marginTop: 12 }}>
            <label className="op-form-field__label">Type *</label>
            <select className="op-input" value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as DimensionType }))}>
              {DIMENSION_TYPES.map((t) => <option key={t} value={t}>{typeLabel(t)}</option>)}
            </select>
          </div>
          <div className="op-form-field" style={{ marginTop: 12 }}>
            <label className="op-form-field__label">Parent Dimension</label>
            <select className="op-input" value={form.parentId} onChange={(e) => setForm((f) => ({ ...f, parentId: e.target.value }))}>
              <option value="">— None —</option>
              {parentOptions.map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
            </select>
          </div>
          <div className="op-form-actions" style={{ marginTop: 16 }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>{isPending ? "Saving…" : "Save"}</button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function FinancialDimensions() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery<FinancialDimension[]>({
    queryKey: ["finance-dimensions"],
    queryFn: () => customFetch<FinancialDimension[]>("/api/finance/financial-dimensions"),
  });

  const dimensions = useMemo(() => Array.isArray(data) ? data : [], [data]);

  const createDimension = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      customFetch("/api/finance/financial-dimensions", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["finance-dimensions"] });
      setShowForm(false);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const updateDimension = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      customFetch(`/api/finance/financial-dimensions/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["finance-dimensions"] });
      setEditing(null);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const deleteDimension = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/financial-dimensions/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance-dimensions"] }),
    onError: (err: Error) => setActionError(err.message),
  });

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<FinancialDimension | null>(null);
  const [filterType, setFilterType] = useState("");
  const [actionError, setActionError] = useState("");

  const filtered = useMemo(() => {
    if (!filterType) return dimensions;
    return dimensions.filter((d) => d.type === filterType);
  }, [dimensions, filterType]);

  function parentName(d: FinancialDimension) {
    if (!d.parentId) return "—";
    const parent = dimensions.find((p) => p.id === d.parentId);
    return parent ? `${parent.code} — ${parent.name}` : `${d.parentId.slice(0, 8)}…`;
  }

  const columns: Column<FinancialDimension>[] = [
    {
      key: "code",
      header: "Code",
      width: "130px",
      render: (v) => <code style={{ fontSize: 12 }}>{v as string}</code>,
    },
    { key: "name", header: t("common.name", "Name") },
    {
      key: "type",
      header: t("common.type", "Type"),
      width: "140px",
      render: (v) => <span className={`op-badge ${TYPE_BADGE[v as string] ?? "op-badge--neutral"}`}>{typeLabel(v as string)}</span>,
    },
    {
      key: "parentId",
      header: "Parent",
      render: (v, row) => <span style={{ color: v ? undefined : "var(--op-muted)", fontSize: 13 }}>{parentName(row)}</span>,
    },
    {
      key: "isActive",
      header: "Status",
      width: "90px",
      render: (v) => <span className={`op-badge ${v ? "op-badge--success" : "op-badge--neutral"}`}>{v ? "Active" : "Inactive"}</span>,
    },
    {
      key: "id",
      header: t("common.actions", "Actions"),
      width: "150px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: 4 }}>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => { setEditing(row); setShowForm(false); }}>Edit</button>
          {row.isActive && (
            <button
              className="op-btn op-btn--ghost op-btn--xs"
              style={{ color: "var(--op-danger)" }}
              onClick={() => { if (confirm(`Delete dimension "${row.name}"?`)) deleteDimension.mutate(row.id); }}
              disabled={deleteDimension.isPending}
            >
              Delete
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("finance.financialDimensions", "Financial Dimensions")}</h1>
          <p className="op-page-subtitle">Define reporting dimensions used to slice analytic account balances</p>
        </div>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => { setShowForm(!showForm); setEditing(null); }}>+ New Dimension</button>
      </div>

      {actionError && <div className="op-alert op-alert--error" style={{ marginBottom: 12 }}>{actionError}</div>}

      {showForm && !editing && (
        <DimensionForm
          dimensions={dimensions}
          onSave={(data) => createDimension.mutate(data as unknown as Record<string, unknown>)}
          onCancel={() => setShowForm(false)}
          isPending={createDimension.isPending}
        />
      )}
      {editing && (
        <DimensionForm
          initial={editing}
          dimensions={dimensions}
          onSave={(data) => updateDimension.mutate({ id: editing.id, data: data as unknown as Record<string, unknown> })}
          onCancel={() => setEditing(null)}
          isPending={updateDimension.isPending}
        />
      )}

      <div style={{ marginBottom: 12 }}>
        <select className="op-input" style={{ width: 200, height: "1.9rem" }} value={filterType} onChange={(e) => setFilterType(e.target.value)}>
          <option value="">All Types</option>
          {DIMENSION_TYPES.map((t) => <option key={t} value={t}>{typeLabel(t)}</option>)}
        </select>
      </div>

      <DataTable<FinancialDimension>
        columns={columns}
        data={filtered}
        loading={isLoading}
        emptyMessage="No dimensions configured. Create one to start tagging analytic accounts."
      />
    </div>
  );
}

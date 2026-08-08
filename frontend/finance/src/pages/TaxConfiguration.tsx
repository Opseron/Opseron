import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListTaxRates,
  getListTaxRatesQueryKey,
  useCreateTaxRate,
  useUpdateTaxRate,
  useDeleteTaxRate,
  useListFiscalPositions,
  getListFiscalPositionsQueryKey,
  useCreateFiscalPosition,
  useDeleteFiscalPosition,
} from "@workspace/api-client-react";
import type {
  TaxRate as FinanceTaxRate,
  FiscalPosition as FinanceFiscalPosition,
  TaxRateTaxType as FinanceTaxRateTaxType,
} from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const TAX_TYPES: FinanceTaxRateTaxType[] = ["vat", "sales_tax", "withholding", "custom"];

const taxTypeBadge: Record<string, string> = {
  vat: "op-badge--primary",
  sales_tax: "op-badge--warning",
  withholding: "op-badge--neutral",
  custom: "op-badge--outline",
};

// ─── Sample preview helper ────────────────────────────────────────────────────
function previewTax(rate: string, sampleAmount = 1000): string {
  const r = parseFloat(rate);
  if (isNaN(r)) return "—";
  return (sampleAmount * (r / 100)).toFixed(2);
}

// ─── Tax Rate Form ────────────────────────────────────────────────────────────
function TaxRateForm({
  initial,
  onSave,
  onCancel,
  isPending,
}: {
  initial?: Partial<FinanceTaxRate>;
  onSave: (data: { name: string; rate: string; taxType: FinanceTaxRateTaxType; country?: string; region?: string; isActive: boolean }) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const [form, setForm] = useState({
    name: initial?.name ?? "",
    rate: initial?.rate ?? "",
    taxType: (initial?.taxType ?? "vat") as FinanceTaxRateTaxType,
    country: initial?.country ?? "",
    region: initial?.region ?? "",
    isActive: initial?.isActive ?? true,
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      name: form.name,
      rate: form.rate,
      taxType: form.taxType,
      country: form.country || undefined,
      region: form.region || undefined,
      isActive: form.isActive,
    });
  }

  const sampleTax = previewTax(form.rate);

  return (
    <form className="op-section-card" onSubmit={handleSubmit}>
      <div className="op-form-grid op-grid--2">
        <div className="op-form-field">
          <label className="op-form-field__label">Name</label>
          <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">Rate (%)</label>
          <input className="op-input" type="number" step="0.0001" min="0" max="100" value={form.rate} onChange={e => setForm(f => ({ ...f, rate: e.target.value }))} required />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">Type</label>
          <select className="op-select" value={form.taxType} onChange={e => setForm(f => ({ ...f, taxType: e.target.value as FinanceTaxRateTaxType }))}>
            {TAX_TYPES.map(t => <option key={t} value={t}>{t.replace("_", " ")}</option>)}
          </select>
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">Country</label>
          <input className="op-input" value={form.country} onChange={e => setForm(f => ({ ...f, country: e.target.value }))} placeholder="e.g. US" />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">Region</label>
          <input className="op-input" value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value }))} placeholder="e.g. CA" />
        </div>
        <div className="op-form-field" style={{ display: "flex", alignItems: "center", gap: 8, paddingTop: 24 }}>
          <input type="checkbox" id="isActive" checked={form.isActive} onChange={e => setForm(f => ({ ...f, isActive: e.target.checked }))} />
          <label htmlFor="isActive" className="op-form-field__label" style={{ margin: 0 }}>Active</label>
        </div>
      </div>
      {form.rate && (
        <div className="op-alert op-alert--info" style={{ marginBottom: 8, fontSize: 13 }}>
          Preview: {form.rate}% on $1,000 = <strong>${sampleTax}</strong>
        </div>
      )}
      <div className="op-form-actions">
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
          {isPending ? "Saving…" : "Save"}
        </button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

// ─── Fiscal Position Form ─────────────────────────────────────────────────────
function FiscalPositionForm({
  onSave,
  onCancel,
  isPending,
}: {
  onSave: (data: { name: string; country?: string; region?: string }) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const [form, setForm] = useState({ name: "", country: "", region: "" });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave({ name: form.name, country: form.country || undefined, region: form.region || undefined });
  }

  return (
    <form className="op-section-card" onSubmit={handleSubmit}>
      <div className="op-form-grid op-grid--2">
        <div className="op-form-field">
          <label className="op-form-field__label">Name</label>
          <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">Country</label>
          <input className="op-input" value={form.country} onChange={e => setForm(f => ({ ...f, country: e.target.value }))} placeholder="e.g. US" />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">Region</label>
          <input className="op-input" value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value }))} placeholder="e.g. CA" />
        </div>
      </div>
      <div className="op-form-actions">
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
          {isPending ? "Saving…" : "Save"}
        </button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function TaxConfiguration() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: taxRates, isLoading: taxLoading } = useListTaxRates();
  const { data: fiscalPositions, isLoading: fpLoading } = useListFiscalPositions();

  const createTaxRate = useCreateTaxRate({
    onSuccess: () => qc.invalidateQueries({ queryKey: getListTaxRatesQueryKey() }),
  });
  const updateTaxRate = useUpdateTaxRate({
    onSuccess: () => qc.invalidateQueries({ queryKey: getListTaxRatesQueryKey() }),
  });
  const deleteTaxRate = useDeleteTaxRate({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListTaxRatesQueryKey() }) },
  });
  const createFiscalPosition = useCreateFiscalPosition({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListFiscalPositionsQueryKey() }) },
  });
  const deleteFiscalPosition = useDeleteFiscalPosition({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListFiscalPositionsQueryKey() }) },
  });

  const [showTaxForm, setShowTaxForm] = useState(false);
  const [editingTaxRate, setEditingTaxRate] = useState<FinanceTaxRate | null>(null);
  const [showFpForm, setShowFpForm] = useState(false);

  const rates = Array.isArray(taxRates) ? taxRates as FinanceTaxRate[] : [];
  const positions = Array.isArray(fiscalPositions) ? fiscalPositions as FinanceFiscalPosition[] : [];

  const activeCount = rates.filter(r => r.isActive).length;

  const taxColumns: Column<FinanceTaxRate>[] = [
    { key: "name", header: "Name" },
    {
      key: "rate",
      header: "Rate",
      width: "90px",
      render: (v) => `${parseFloat(v as string).toFixed(4)}%`,
    },
    {
      key: "taxType",
      header: "Type",
      width: "110px",
      render: (v) => (
        <span className={`op-badge ${taxTypeBadge[v as string] ?? "op-badge--neutral"}`}>
          {String(v ?? "").replace("_", " ")}
        </span>
      ),
    },
    { key: "country", header: "Country", width: "90px", render: (v) => (v as string) || "—" },
    { key: "region", header: "Region", width: "90px", render: (v) => (v as string) || "—" },
    {
      key: "isActive",
      header: "Status",
      width: "90px",
      render: (v) => (
        <span className={`op-badge ${v ? "op-badge--success" : "op-badge--neutral"}`}>
          {v ? "Active" : "Inactive"}
        </span>
      ),
    },
    {
      key: "rate",
      header: "Preview ($1k)",
      width: "120px",
      render: (v) => `$${previewTax(v as string)}`,
    },
    {
      key: "id",
      header: "Actions",
      width: "130px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: 4 }}>
          <button
            className="op-btn op-btn--ghost op-btn--xs"
            onClick={() => { setEditingTaxRate(row); setShowTaxForm(false); }}
          >
            Edit
          </button>
          <button
            className="op-btn op-btn--ghost op-btn--xs"
            style={{ color: "var(--op-danger)" }}
            onClick={() => deleteTaxRate.mutate({ id: row.id })}
            disabled={deleteTaxRate.isPending}
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  const fpColumns: Column<FinanceFiscalPosition>[] = [
    { key: "name", header: "Name" },
    { key: "country", header: "Country", width: "100px", render: (v) => (v as string) || "—" },
    { key: "region", header: "Region", width: "100px", render: (v) => (v as string) || "—" },
    {
      key: "taxMappings",
      header: "Tax Mappings",
      width: "130px",
      render: (v) => {
        const mappings = v as { fromTaxId: string; toTaxId: string }[] | null;
        return mappings?.length ? `${mappings.length} mapping(s)` : "None";
      },
    },
    {
      key: "id",
      header: "Actions",
      width: "90px",
      render: (_, row) => (
        <button
          className="op-btn op-btn--ghost op-btn--xs"
          style={{ color: "var(--op-danger)" }}
          onClick={() => deleteFiscalPosition.mutate({ id: row.id })}
          disabled={deleteFiscalPosition.isPending}
        >
          Delete
        </button>
      ),
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("finance.taxConfiguration", "Tax Configuration")}</h1>
          <p className="op-page-subtitle">Manage tax rates and fiscal positions for invoice compliance</p>
        </div>
      </div>

      <div className="op-stats-grid op-grid op-grid--2">
        <div className="op-stat-card op-card op-card--pad-md">
          <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: "var(--op-radius-md)", background: "var(--op-accent-lt)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
              <path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">Tax Rates</div>
            <div className="op-stat-card__value">{rates.length}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 2 }}>{activeCount} active</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: "var(--op-radius-md)", background: "var(--op-success-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/><path d="M8 12h8M12 8v8"/>
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">Fiscal Positions</div>
            <div className="op-stat-card__value">{positions.length}</div>
          </div>
        </div>
      </div>

      {/* ── Tax Rates Section ── */}
      <div className="op-section__header" style={{ marginTop: 24 }}>
        <h2 className="op-section__title">Tax Rates</h2>
        <button
          className="op-btn op-btn--primary op-btn--sm"
          onClick={() => { setShowTaxForm(!showTaxForm); setEditingTaxRate(null); }}
        >
          + New Tax Rate
        </button>
      </div>

      {showTaxForm && !editingTaxRate && (
        <TaxRateForm
          onSave={(data) =>
            createTaxRate.mutate({ data }, { onSuccess: () => setShowTaxForm(false) })
          }
          onCancel={() => setShowTaxForm(false)}
          isPending={createTaxRate.isPending}
        />
      )}

      {editingTaxRate && (
        <TaxRateForm
          initial={editingTaxRate}
          onSave={(data) =>
            updateTaxRate.mutate(
              { id: editingTaxRate.id, data },
              { onSuccess: () => setEditingTaxRate(null) }
            )
          }
          onCancel={() => setEditingTaxRate(null)}
          isPending={updateTaxRate.isPending}
        />
      )}

      <DataTable<FinanceTaxRate>
        columns={taxColumns}
        data={rates}
        loading={taxLoading}
        emptyMessage="No tax rates configured. Add one to get started."
      />

      {/* ── Fiscal Positions Section ── */}
      <div className="op-section__header" style={{ marginTop: 32 }}>
        <h2 className="op-section__title">Fiscal Positions</h2>
        <button
          className="op-btn op-btn--primary op-btn--sm"
          onClick={() => setShowFpForm(!showFpForm)}
        >
          + New Fiscal Position
        </button>
      </div>

      {showFpForm && (
        <FiscalPositionForm
          onSave={(data) =>
            createFiscalPosition.mutate({ data }, { onSuccess: () => setShowFpForm(false) })
          }
          onCancel={() => setShowFpForm(false)}
          isPending={createFiscalPosition.isPending}
        />
      )}

      <DataTable<FinanceFiscalPosition>
        columns={fpColumns}
        data={positions}
        loading={fpLoading}
        emptyMessage="No fiscal positions configured."
      />
    </div>
  );
}


import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery, useMutation } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface Currency {
  id: string;
  code: string;
  name: string | null;
  symbol: string | null;
  isBase: boolean;
  isReporting: boolean;
  decimalPlaces: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface CurrencyFormProps {
  initial?: Partial<Currency>;
  baseExists: boolean;
  onSave: (data: {
    code: string;
    name?: string;
    symbol?: string;
    isBase: boolean;
    isReporting: boolean;
    decimalPlaces: number;
  }) => void;
  onCancel: () => void;
  isPending: boolean;
}

function CurrencyForm({ initial, baseExists, onSave, onCancel, isPending }: CurrencyFormProps) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    code: initial?.code ?? "",
    name: initial?.name ?? "",
    symbol: initial?.symbol ?? "",
    isBase: initial?.isBase ?? false,
    isReporting: initial?.isReporting ?? false,
    decimalPlaces: initial?.decimalPlaces ?? 2,
  });

  const warnBase = form.isBase && !initial?.isBase && baseExists;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      code: form.code.toUpperCase(),
      name: form.name || undefined,
      symbol: form.symbol || undefined,
      isBase: form.isBase,
      isReporting: form.isReporting,
      decimalPlaces: Number(form.decimalPlaces),
    });
  }

  return (
    <div className="op-overlay" onClick={onCancel}>
      <div className="op-section-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 480, position: "relative", margin: "10vh auto", padding: 0 }}>
        <div className="op-section-card__header">
          <h3 style={{ margin: 0, fontSize: 16 }}>{initial?.id ? "Edit Currency" : "New Currency"}</h3>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.close", "Close")}</button>
        </div>
        <form onSubmit={handleSubmit} style={{ padding: "1.25rem" }}>
          {warnBase && (
            <div className="op-alert op-alert--warning" style={{ marginBottom: 12, fontSize: 12 }}>
              A base currency already exists. Saving will clear the current base currency flag.
            </div>
          )}
          <div style={{ display: "flex", gap: 12 }}>
            <div className="op-form-field" style={{ flex: 1 }}>
              <label className="op-form-field__label">Code *</label>
              <input className="op-input" required maxLength={8} value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} placeholder="USD" />
            </div>
            <div className="op-form-field" style={{ flex: 1 }}>
              <label className="op-form-field__label">Symbol</label>
              <input className="op-input" maxLength={8} value={form.symbol} onChange={(e) => setForm((f) => ({ ...f, symbol: e.target.value }))} placeholder="$" />
            </div>
          </div>
          <div className="op-form-field" style={{ marginTop: 12 }}>
            <label className="op-form-field__label">Name</label>
            <input className="op-input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. US Dollar" />
          </div>
          <div className="op-form-field" style={{ marginTop: 12 }}>
            <label className="op-form-field__label">Decimal Places</label>
            <select className="op-input" value={form.decimalPlaces} onChange={(e) => setForm((f) => ({ ...f, decimalPlaces: Number(e.target.value) }))}>
              {[0, 1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div style={{ display: "flex", gap: 20, marginTop: 12 }}>
            <div className="op-form-field--checkbox">
              <input type="checkbox" id="isBase" checked={form.isBase} onChange={(e) => setForm((f) => ({ ...f, isBase: e.target.checked }))} />
              <label className="op-form-label" htmlFor="isBase" style={{ margin: 0 }}>Base currency</label>
            </div>
            <div className="op-form-field--checkbox">
              <input type="checkbox" id="isReporting" checked={form.isReporting} onChange={(e) => setForm((f) => ({ ...f, isReporting: e.target.checked }))} />
              <label className="op-form-label" htmlFor="isReporting" style={{ margin: 0 }}>Reporting currency</label>
            </div>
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

export default function Currencies() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery<Currency[]>({
    queryKey: ["finance-currencies"],
    queryFn: () => customFetch<Currency[]>("/api/finance/currencies"),
  });

  const currencies = useMemo(() => Array.isArray(data) ? data : [], [data]);
  const baseExists = currencies.some((c) => c.isBase);
  const baseCode = currencies.find((c) => c.isBase)?.code ?? null;

  const createCurrency = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      customFetch("/api/finance/currencies", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["finance-currencies"] });
      setShowForm(false);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const updateCurrency = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      customFetch(`/api/finance/currencies/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["finance-currencies"] });
      setEditing(null);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const deleteCurrency = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/currencies/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance-currencies"] }),
    onError: (err: Error) => setActionError(err.message),
  });

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Currency | null>(null);
  const [actionError, setActionError] = useState("");

  const columns: Column<Currency>[] = [
    {
      key: "code",
      header: "Code",
      width: "90px",
      render: (v) => <code style={{ fontSize: 13, fontWeight: 600 }}>{v as string}</code>,
    },
    {
      key: "name",
      header: t("common.name", "Name"),
      render: (v) => <span style={{ color: v ? undefined : "var(--op-muted)" }}>{(v as string) || "—"}</span>,
    },
    {
      key: "symbol",
      header: "Symbol",
      width: "80px",
      render: (v) => <span style={{ fontSize: 14 }}>{(v as string) || "—"}</span>,
    },
    {
      key: "decimalPlaces",
      header: "Decimals",
      width: "80px",
      render: (v) => v as number,
    },
    {
      key: "isBase",
      header: "Base",
      width: "70px",
      render: (v) => v ? <span className="op-badge op-badge--primary">Base</span> : <span style={{ color: "var(--op-muted)" }}>—</span>,
    },
    {
      key: "isReporting",
      header: "Reporting",
      width: "100px",
      render: (v) => v ? <span className="op-badge op-badge--warning">Reporting</span> : <span style={{ color: "var(--op-muted)" }}>—</span>,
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
              disabled={row.isBase}
              title={row.isBase ? "The base currency cannot be deleted" : undefined}
              onClick={() => { if (confirm(`Delete currency ${row.code}?`)) deleteCurrency.mutate(row.id); }}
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
          <h1 className="op-page-title">{t("finance.currencies", "Currencies")}</h1>
          <p className="op-page-subtitle">Configure the currencies used for accounting and multi-currency reporting</p>
        </div>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => { setShowForm(!showForm); setEditing(null); }}>+ New Currency</button>
      </div>

      {actionError && <div className="op-alert op-alert--error" style={{ marginBottom: 12 }}>{actionError}</div>}

      {showForm && !editing && (
        <CurrencyForm
          baseExists={baseExists}
          onSave={(data) => createCurrency.mutate(data as unknown as Record<string, unknown>)}
          onCancel={() => setShowForm(false)}
          isPending={createCurrency.isPending}
        />
      )}
      {editing && (
        <CurrencyForm
          initial={editing}
          baseExists={baseExists}
          onSave={(data) => updateCurrency.mutate({ id: editing.id, data: data as unknown as Record<string, unknown> })}
          onCancel={() => setEditing(null)}
          isPending={updateCurrency.isPending}
        />
      )}

      {baseCode && (
        <div className="op-alert op-alert--info" style={{ marginBottom: 12, fontSize: 13 }}>
          Base currency is <strong>{baseCode}</strong>. Only one base currency is allowed per tenant.
        </div>
      )}

      <DataTable<Currency>
        columns={columns}
        data={currencies}
        loading={isLoading}
        emptyMessage="No currencies configured. Add your first currency, marking one as the base."
      />
    </div>
  );
}

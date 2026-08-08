import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useTaxRates, useCreateTaxRate, useUpdateTaxRate, useDeleteTaxRate } from "../hooks";

// ─── Types ────────────────────────────────────────────────────────────────────

interface TaxRate {
  id: string;
  name: string;
  rate: number | string;
  region?: string;
  is_default?: boolean;
}

interface TaxRateFormValues {
  name: string;
  rate: string;
  region: string;
  is_default: boolean;
}

const EMPTY_FORM: TaxRateFormValues = { name: "", rate: "", region: "", is_default: false };

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatRate(rate: number | string): string {
  const n = Number(rate);
  if (isNaN(n)) return "—";
  // stored as decimal (0.20) → display as 20%
  return n <= 1 ? `${(n * 100).toFixed(2).replace(/\.?0+$/, "")}%` : `${n.toFixed(2).replace(/\.?0+$/, "")}%`;
}

function parseRateInput(raw: string): number {
  // Accept "20", "20%", "0.20" — normalise to decimal
  const cleaned = raw.replace(/%/g, "").trim();
  const n = parseFloat(cleaned);
  if (isNaN(n)) return NaN;
  return n > 1 ? n / 100 : n;
}

function validateForm(values: TaxRateFormValues): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!values.name.trim()) errors.name = "Name is required";
  if (!values.rate.trim()) {
    errors.rate = "Rate is required";
  } else {
    const n = parseRateInput(values.rate);
    if (isNaN(n) || n < 0 || n > 1) errors.rate = "Enter a valid rate (e.g. 20 or 20%)";
  }
  return errors;
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function SkeletonRow() {
  return (
    <tr>
      {[140, 80, 100, 60, 80].map((w, i) => (
        <td key={i}>
          <div className="op-skeleton" style={{ height: "1rem", width: w, borderRadius: 4 }} />
        </td>
      ))}
    </tr>
  );
}

// ─── Tax Rate Form Modal ──────────────────────────────────────────────────────

interface TaxRateModalProps {
  initial?: TaxRate | null;
  onClose: () => void;
}

function TaxRateModal({ initial, onClose }: TaxRateModalProps) {
  const isEdit = !!initial;

  const [values, setValues] = useState<TaxRateFormValues>(() =>
    initial
      ? {
          name: initial.name,
          rate: initial.rate != null ? String(Number(initial.rate) <= 1 ? Number(initial.rate) * 100 : Number(initial.rate)) : "",
          region: initial.region ?? "",
          is_default: initial.is_default ?? false,
        }
      : EMPTY_FORM
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const create = useCreateTaxRate();
  const update = useUpdateTaxRate();
  const isPending = create.isPending || update.isPending;

  function set(field: keyof TaxRateFormValues, value: string | boolean) {
    setValues(prev => ({ ...prev, [field]: value }));
    setErrors(prev => { const e = { ...prev }; delete e[field]; return e; });
  }

  function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    const errs = validateForm(values);
    if (Object.keys(errs).length) { setErrors(errs); return; }

    const payload = {
      name: values.name.trim(),
      rate: parseRateInput(values.rate),
      region: values.region.trim() || undefined,
      is_default: values.is_default,
    };

    if (isEdit && initial) {
      update.mutate({ id: initial.id, ...payload }, { onSuccess: onClose });
    } else {
      create.mutate(payload, { onSuccess: onClose });
    }
  }

  return (
    <div className="op-modal-overlay" onClick={onClose}>
      <div className="op-modal" style={{ maxWidth: "26rem" }} onClick={e => e.stopPropagation()}>
        <div className="op-modal__header">
          <h2 style={{ fontSize: "1rem", fontWeight: 600, margin: 0 }}>
            {isEdit ? "Edit Tax Rate" : "New Tax Rate"}
          </h2>
          <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={onClose} aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="op-modal__body" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {/* Name */}
            <div>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "0.375rem", color: "var(--op-text)" }}>
                Name <span style={{ color: "var(--op-danger)" }}>*</span>
              </label>
              <input
                className="op-input"
                placeholder="e.g. Standard VAT"
                value={values.name}
                onChange={e => set("name", e.target.value)}
                autoFocus
              />
              {errors.name && <p style={{ fontSize: "0.75rem", color: "var(--op-danger)", marginTop: "0.25rem" }}>{errors.name}</p>}
            </div>

            {/* Rate */}
            <div>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "0.375rem", color: "var(--op-text)" }}>
                Rate <span style={{ color: "var(--op-danger)" }}>*</span>
              </label>
              <div style={{ position: "relative" }}>
                <input
                  className="op-input"
                  placeholder="e.g. 20"
                  value={values.rate}
                  onChange={e => set("rate", e.target.value)}
                  style={{ paddingRight: "2.5rem" }}
                />
                <span style={{
                  position: "absolute", right: "0.75rem", top: "50%", transform: "translateY(-50%)",
                  fontSize: "0.875rem", color: "var(--op-muted)", pointerEvents: "none",
                }}>%</span>
              </div>
              {errors.rate && <p style={{ fontSize: "0.75rem", color: "var(--op-danger)", marginTop: "0.25rem" }}>{errors.rate}</p>}
            </div>

            {/* Region */}
            <div>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: "0.375rem", color: "var(--op-text)" }}>
                Region <span style={{ color: "var(--op-muted)", fontWeight: 400 }}>(optional)</span>
              </label>
              <input
                className="op-input"
                placeholder="e.g. EU, US-CA, UK"
                value={values.region}
                onChange={e => set("region", e.target.value)}
              />
            </div>

            {/* Default toggle */}
            <label style={{ display: "flex", alignItems: "center", gap: "0.625rem", cursor: "pointer", userSelect: "none" }}>
              <input
                type="checkbox"
                checked={values.is_default}
                onChange={e => set("is_default", e.target.checked)}
                style={{ width: "1rem", height: "1rem", accentColor: "var(--op-accent)" }}
              />
              <span style={{ fontSize: "0.875rem", color: "var(--op-text)" }}>Set as default tax rate</span>
            </label>
          </div>

          <div className="op-modal__footer">
            <button type="button" className="op-btn op-btn--ghost" onClick={onClose} disabled={isPending}>
              Cancel
            </button>
            <button type="submit" className="op-btn op-btn--primary" disabled={isPending}>
              {isPending ? (isEdit ? "Saving…" : "Creating…") : (isEdit ? "Save Changes" : "Create Tax Rate")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Delete Confirm Modal ─────────────────────────────────────────────────────

interface DeleteModalProps {
  taxRate: TaxRate;
  onClose: () => void;
}

function DeleteModal({ taxRate, onClose }: DeleteModalProps) {
  const del = useDeleteTaxRate();

  function handleDelete() {
    del.mutate(taxRate.id, { onSuccess: onClose });
  }

  return (
    <div className="op-modal-overlay" onClick={onClose}>
      <div className="op-modal" style={{ maxWidth: "22rem" }} onClick={e => e.stopPropagation()}>
        <div className="op-modal__header">
          <h2 style={{ fontSize: "1rem", fontWeight: 600, margin: 0 }}>Delete Tax Rate</h2>
          <button className="op-btn op-btn--ghost op-btn--icon op-btn--sm" onClick={onClose} aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div className="op-modal__body">
          <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--op-text)" }}>
            Are you sure you want to delete <strong>{taxRate.name}</strong>? This cannot be undone.
          </p>
          {taxRate.is_default && (
            <p style={{ marginTop: "0.75rem", fontSize: "0.8rem", color: "var(--op-warning)", background: "var(--op-warning-bg)", padding: "0.5rem 0.75rem", borderRadius: 6 }}>
              This is the default tax rate. Deleting it will leave no default.
            </p>
          )}
        </div>
        <div className="op-modal__footer">
          <button className="op-btn op-btn--ghost" onClick={onClose} disabled={del.isPending}>Cancel</button>
          <button className="op-btn op-btn--destructive" onClick={handleDelete} disabled={del.isPending}>
            {del.isPending ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function TaxRateSettings() {
  const { t: _t } = useTranslation();
  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<TaxRate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaxRate | null>(null);
  const [search, setSearch] = useState("");

  const { data, isLoading, isError } = useTaxRates();
  const setDefault = useUpdateTaxRate();

  const taxRates: TaxRate[] = useMemo(() => {
    const raw: TaxRate[] = Array.isArray(data)
      ? data as TaxRate[]
      : ((data as { items?: TaxRate[] } | undefined)?.items
        ?? (data as { taxRates?: TaxRate[] } | undefined)?.taxRates
        ?? (data as { data?: TaxRate[] } | undefined)?.data
        ?? []);
    if (!search.trim()) return raw;
    const q = search.toLowerCase();
    return raw.filter(t =>
      t.name.toLowerCase().includes(q) || (t.region ?? "").toLowerCase().includes(q)
    );
  }, [data, search]);

  function handleSetDefault(taxRate: TaxRate) {
    setDefault.mutate({ id: taxRate.id, is_default: true });
  }

  return (
    <div className="op-page-container">
      {/* Breadcrumb */}
      <nav style={{ fontSize: "0.8rem", color: "var(--op-muted)", marginBottom: "0.5rem", display: "flex", alignItems: "center", gap: "0.25rem" }}>
        <a href="/quotations" style={{ color: "var(--op-muted)", textDecoration: "none" }}>Quotations</a>
        <span>/</span>
        <span style={{ color: "var(--op-muted)" }}>Settings</span>
        <span>/</span>
        <span style={{ color: "var(--op-text)" }}>Tax Rates</span>
      </nav>

      {/* Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Tax Rates</h1>
          <p className="op-page-subtitle">
            {isLoading ? "Loading…" : `${taxRates.length} tax rate${taxRates.length !== 1 ? "s" : ""}${search ? " (filtered)" : ""}`}
          </p>
        </div>
        <div className="op-page-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowCreate(true)}>
            + New Tax Rate
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div className="op-filter-bar">
        <div className="op-filter-bar__search" style={{ flex: "0 1 20rem" }}>
          <input
            className="op-input"
            placeholder="Search by name or region…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        {search && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setSearch("")}>
            Clear
          </button>
        )}
      </div>

      {/* Error */}
      {isError && (
        <div className="op-section-card" style={{ padding: "1.25rem", borderLeft: "4px solid var(--op-danger)" }}>
          <p style={{ margin: 0, color: "var(--op-danger)", fontSize: "0.875rem" }}>
            Failed to load tax rates. Please refresh the page.
          </p>
        </div>
      )}

      {/* Table */}
      {!isError && (
        isLoading ? (
          <div className="op-table-container">
            <table className="op-table">
              <thead>
                <tr>
                  <th>Name</th><th>Rate</th><th>Region</th><th>Default</th><th style={{ width: "1px" }} />
                </tr>
              </thead>
              <tbody>{[...Array(4)].map((_, i) => <SkeletonRow key={i} />)}</tbody>
            </table>
          </div>
        ) : taxRates.length === 0 ? (
          <div className="op-section-card">
            <div className="op-empty-state">
              <div className="op-empty-state__icon">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2L2 7l10 5 10-5-10-5z" />
                  <path d="M2 17l10 5 10-5" />
                  <path d="M2 12l10 5 10-5" />
                </svg>
              </div>
              <p className="op-empty-state__title">
                {search ? "No tax rates match your search" : "No tax rates configured"}
              </p>
              <p className="op-empty-state__description">
                {search
                  ? "Try a different name or region."
                  : "Add tax rates to apply them to your quotations."}
              </p>
              {!search && (
                <button className="op-btn op-btn--primary" style={{ marginTop: "0.5rem" }} onClick={() => setShowCreate(true)}>
                  + New Tax Rate
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="op-table-container">
            <table className="op-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Rate</th>
                  <th>Region</th>
                  <th>Default</th>
                  <th style={{ width: "1px" }} />
                </tr>
              </thead>
              <tbody>
                {taxRates.map(t => (
                  <tr key={t.id} className="table-row-hover">
                    <td>
                      <span style={{ fontWeight: 600, color: "var(--op-text)" }}>{t.name}</span>
                    </td>
                    <td>
                      <span style={{ fontFamily: "var(--op-font-mono)", fontSize: "0.875rem" }}>
                        {formatRate(t.rate)}
                      </span>
                    </td>
                    <td style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>
                      {t.region || <span style={{ color: "var(--op-muted)", opacity: 0.5 }}>—</span>}
                    </td>
                    <td>
                      {t.is_default ? (
                        <span className="op-badge op-badge--success">Default</span>
                      ) : (
                        <button
                          className="op-btn op-btn--ghost op-btn--sm"
                          style={{ fontSize: "0.75rem", padding: "0.2rem 0.6rem" }}
                          onClick={() => handleSetDefault(t)}
                          disabled={setDefault.isPending}
                          title="Set as default"
                        >
                          Set default
                        </button>
                      )}
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: "0.25rem", justifyContent: "flex-end" }}>
                        <button
                          className="op-btn op-btn--ghost op-btn--icon op-btn--sm"
                          onClick={() => setEditTarget(t)}
                          title="Edit"
                          aria-label={`Edit ${t.name}`}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                        </button>
                        <button
                          className="op-btn op-btn--ghost op-btn--icon op-btn--sm"
                          onClick={() => setDeleteTarget(t)}
                          title="Delete"
                          aria-label={`Delete ${t.name}`}
                          style={{ color: "var(--op-danger)" }}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                            <path d="M10 11v6" /><path d="M14 11v6" />
                            <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Modals */}
      {showCreate && <TaxRateModal onClose={() => setShowCreate(false)} />}
      {editTarget && <TaxRateModal initial={editTarget} onClose={() => setEditTarget(null)} />}
      {deleteTarget && <DeleteModal taxRate={deleteTarget} onClose={() => setDeleteTarget(null)} />}
    </div>
  );
}

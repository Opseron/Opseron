import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery, useMutation } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface FiscalYear {
  id: string;
  year: number;
  startDate: string;
  endDate: string;
  status: "open" | "closing" | "closed";
  closedById: string | null;
  closedAt: string | null;
  reopenedById: string | null;
  reopenedAt: string | null;
  openingBalanceEntryId: string | null;
  createdAt: string;
}

const STATUS_BADGE: Record<string, string> = {
  open: "op-badge--success",
  closing: "op-badge--warning",
  closed: "op-badge--neutral",
};

function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

interface CreateFiscalYearFormProps {
  onSave: (data: { year: number; startDate: string; endDate: string }) => void;
  onCancel: () => void;
  isPending: boolean;
}

function CreateFiscalYearForm({ onSave, onCancel, isPending }: CreateFiscalYearFormProps) {
  const { t } = useTranslation();
  const currentYear = new Date().getFullYear();
  const [form, setForm] = useState({
    year: currentYear,
    startDate: `${currentYear}-01-01`,
    endDate: `${currentYear}-12-31`,
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      year: Number(form.year),
      startDate: new Date(form.startDate).toISOString(),
      endDate: new Date(form.endDate).toISOString(),
    });
  }

  return (
    <div className="op-overlay" onClick={onCancel}>
      <div className="op-section-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 460, position: "relative", margin: "10vh auto", padding: 0 }}>
        <div className="op-section-card__header">
          <h3 style={{ margin: 0, fontSize: 16 }}>New Fiscal Year</h3>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.close", "Close")}</button>
        </div>
        <form onSubmit={handleSubmit} style={{ padding: "1.25rem" }}>
          <div className="op-form-field" style={{ marginBottom: 12 }}>
            <label className="op-form-field__label">Year *</label>
            <input className="op-input" type="number" min={1900} max={2200} required value={form.year} onChange={(e) => setForm((f) => ({ ...f, year: Number(e.target.value) }))} />
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <div className="op-form-field" style={{ flex: 1 }}>
              <label className="op-form-field__label">Start Date *</label>
              <input className="op-input" type="date" required value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} />
            </div>
            <div className="op-form-field" style={{ flex: 1 }}>
              <label className="op-form-field__label">End Date *</label>
              <input className="op-input" type="date" required value={form.endDate} onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions" style={{ marginTop: 16 }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>{isPending ? "Saving…" : "Create"}</button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function FiscalYears() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery<FiscalYear[]>({
    queryKey: ["finance-fiscal-years"],
    queryFn: () => customFetch<FiscalYear[]>("/api/finance/fiscal-years"),
  });

  const fiscalYears = useMemo(() => Array.isArray(data) ? data : [], [data]);

  const createYear = useMutation({
    mutationFn: (body: { year: number; startDate: string; endDate: string }) =>
      customFetch("/api/finance/fiscal-years", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["finance-fiscal-years"] });
      setShowForm(false);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const closeYear = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/fiscal-years/${id}/close`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["finance-fiscal-years"] });
      setActionError("");
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const reopenYear = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/fiscal-years/${id}/reopen`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["finance-fiscal-years"] });
      setActionError("");
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const [showForm, setShowForm] = useState(false);
  const [actionError, setActionError] = useState("");

  const columns: Column<FiscalYear>[] = [
    {
      key: "year",
      header: t("finance.fiscalYear", "Year"),
      width: "90px",
      render: (v) => <strong>{v as number}</strong>,
    },
    {
      key: "startDate",
      header: "Start Date",
      width: "130px",
      render: (v) => fmtDate(v as string),
    },
    {
      key: "endDate",
      header: "End Date",
      width: "130px",
      render: (v) => fmtDate(v as string),
    },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "120px",
      render: (v) => <span className={`op-badge ${STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>{String(v).replace("_", " ")}</span>,
    },
    {
      key: "closedAt",
      header: "Closed At",
      width: "120px",
      render: (v) => fmtDate(v as string),
    },
    {
      key: "openingBalanceEntryId",
      header: "Opening Balance",
      width: "120px",
      render: (v) => v
        ? <span className="op-badge op-badge--success">Created</span>
        : <span style={{ color: "var(--op-muted)" }}>—</span>,
    },
    {
      key: "id",
      header: t("common.actions", "Actions"),
      width: "190px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: 4 }}>
          {row.status !== "closed" && (
            <button
              className="op-btn op-btn--ghost op-btn--xs"
              style={{ color: "var(--op-danger)" }}
              onClick={() => {
                if (confirm(`Close fiscal year ${row.year}? This posts opening balances for ${row.year + 1} to the next fiscal year.`)) closeYear.mutate(row.id);
              }}
              disabled={closeYear.isPending || row.status === "closing"}
            >
              Close
            </button>
          )}
          {row.status === "closed" && (
            <button
              className="op-btn op-btn--ghost op-btn--xs"
              style={{ color: "var(--op-warning)" }}
              onClick={() => { if (confirm(`Reopen fiscal year ${row.year}?`)) reopenYear.mutate(row.id); }}
              disabled={reopenYear.isPending}
            >
              Reopen
            </button>
          )}
        </div>
      ),
    },
  ];

  const openCount = fiscalYears.filter((y) => y.status === "open").length;
  const closedCount = fiscalYears.filter((y) => y.status === "closed").length;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("finance.fiscalYears", "Fiscal Years")}</h1>
          <p className="op-page-subtitle">Define accounting periods and run year-end closing</p>
        </div>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(!showForm)}>+ New Fiscal Year</button>
      </div>

      <div className="op-stats-grid op-grid op-grid--3" style={{ marginBottom: 16 }}>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Fiscal Years</div><div className="op-stat-card__value">{fiscalYears.length}</div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Open</div><div className="op-stat-card__value" style={{ color: "var(--op-success)" }}>{openCount}</div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Closed</div><div className="op-stat-card__value" style={{ color: "var(--op-muted)" }}>{closedCount}</div></div>
      </div>

      <div className="op-alert" style={{ marginBottom: 16, fontSize: 13 }}>
        Year-end closing verifies all periods are closed, then creates an opening-balance entry (OPEN-&lt;year+1&gt;)
        carrying balance-sheet accounts into the next fiscal year.
      </div>

      {actionError && <div className="op-alert op-alert--error" style={{ marginBottom: 12 }}>{actionError}</div>}

      {showForm && (
        <CreateFiscalYearForm
          onSave={(data) => createYear.mutate(data)}
          onCancel={() => setShowForm(false)}
          isPending={createYear.isPending}
        />
      )}

      <DataTable<FiscalYear>
        columns={columns}
        data={fiscalYears}
        loading={isLoading}
        emptyMessage="No fiscal years configured. Create one to start a new accounting period."
      />
    </div>
  );
}

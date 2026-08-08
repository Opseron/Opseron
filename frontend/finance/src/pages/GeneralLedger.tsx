import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery, useMutation } from "@tanstack/react-query";
import {
  useListFinanceAccounts,
  getListFinanceAccountsQueryKey,
  useCreateFinanceAccount,
  useCreateJournalEntry,
  useListFiscalPeriods,
  useCreateFiscalPeriod,
  useLockFiscalPeriod,
  customFetch,
} from "@workspace/api-client-react";
import type {
  FinanceAccount,
  FiscalPeriod,
  CreateFinanceAccountRequestType,
} from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

/* ─── Chart of Accounts ─────────────────────────────────────────────────── */
function ChartOfAccounts() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: accounts, isLoading } = useListFinanceAccounts();
  const createAccount = useCreateFinanceAccount({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListFinanceAccountsQueryKey() }) },
  });

  const [form, setForm] = useState({ code: "", name: "", type: "asset" as CreateFinanceAccountRequestType });
  const [showForm, setShowForm] = useState(false);

  const columns: Column<FinanceAccount>[] = [
    { key: "code", header: t("finance.accountCode", "Code"), width: "100px" },
    { key: "name", header: t("common.name", "Name") },
    { key: "type", header: t("common.type", "Type"), width: "120px" },
    {
      key: "runningBalance",
      header: t("finance.balance", "Balance"),
      width: "140px",
      render: (v) => (
        <span style={{ fontVariantNumeric: "tabular-nums" }}>
          {Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      key: "isActive",
      header: t("common.status", "Status"),
      width: "90px",
      render: (v) => (
        <span className={`op-badge ${v ? "op-badge--success" : "op-badge--neutral"}`}>
          {v ? t("status.active", "Active") : t("status.inactive", "Inactive")}
        </span>
      ),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createAccount.mutate({ data: form }, { onSuccess: () => { setShowForm(false); setForm({ code: "", name: "", type: "asset" }); } });
  }

  return (
    <section>
      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t("finance.chartOfAccounts", "Chart of Accounts")}</h2>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(!showForm)}>
          + {t("finance.newAccount", "New Account")}
        </button>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">{t("finance.accountCode", "Code")}</label>
              <input className="op-input" value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("common.name", "Name")}</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("common.type", "Type")}</label>
              <select className="op-input" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as CreateFinanceAccountRequestType }))}>
                <option value="asset">{t("finance.asset", "Asset")}</option>
                <option value="liability">{t("finance.liability", "Liability")}</option>
                <option value="equity">{t("finance.equity", "Equity")}</option>
                <option value="revenue">{t("finance.revenue", "Revenue")}</option>
                <option value="expense">{t("finance.expense", "Expense")}</option>
              </select>
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createAccount.isPending}>
              {createAccount.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}

      <DataTable<FinanceAccount>
        columns={columns}
        data={Array.isArray(accounts) ? accounts as FinanceAccount[] : []}
        loading={isLoading}
        emptyMessage="No accounts found. Create your first account above."
      />
    </section>
  );
}

/* ─── Journal Entries ────────────────────────────────────────────────────── */
interface JournalEntryRow {
  id: string;
  entryNumber: string;
  status: "draft" | "posted" | "voided";
  description: string | null;
  periodYear: number;
  periodMonth: number;
  postedAt: string | null;
  createdAt: string;
}

const JE_STATUS_BADGE: Record<string, string> = {
  draft: "op-badge--warning",
  posted: "op-badge--success",
  voided: "op-badge--neutral",
};

function JournalEntries() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: accounts } = useListFinanceAccounts();
  const accountList = Array.isArray(accounts) ? accounts as FinanceAccount[] : [];

  const createEntry = useCreateJournalEntry({
    mutation: { onSuccess: () => { qc.invalidateQueries({ queryKey: ["gl-journal-entries"] }); setShowForm(false); resetForm(); } },
  });

  const postEntry = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/journal-entries/${id}/post`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["gl-journal-entries"] }),
  });

  const voidEntry = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/journal-entries/${id}/void`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["gl-journal-entries"] }),
  });

  const { data: entriesData, isLoading: entriesLoading } = useQuery({
    queryKey: ["gl-journal-entries"],
    queryFn: () => customFetch<{ data: JournalEntryRow[] } | JournalEntryRow[]>("/api/finance/journal-entries?limit=50"),
  });

  const entries = useMemo(() => {
    if (!entriesData) return [];
    return Array.isArray(entriesData) ? entriesData : (entriesData.data ?? []);
  }, [entriesData]);

  const [showForm, setShowForm] = useState(false);
  const [description, setDescription] = useState("");
  const [lines, setLines] = useState([
    { accountId: "", debit: "", credit: "", description: "" },
    { accountId: "", debit: "", credit: "", description: "" },
  ]);

  function resetForm() {
    setDescription("");
    setLines([
      { accountId: "", debit: "", credit: "", description: "" },
      { accountId: "", debit: "", credit: "", description: "" },
    ]);
  }

  function addLine() {
    setLines(l => [...l, { accountId: "", debit: "", credit: "", description: "" }]);
  }

  function removeLine(i: number) {
    if (lines.length <= 2) return;
    setLines(l => l.filter((_, idx) => idx !== i));
  }

  function updateLine(i: number, field: string, value: string) {
    setLines(l => l.map((line, idx) => idx === i ? { ...line, [field]: value } : line));
  }

  const totalDebits  = lines.reduce((s, l) => s + parseFloat(l.debit  || "0"), 0);
  const totalCredits = lines.reduce((s, l) => s + parseFloat(l.credit || "0"), 0);
  const isBalanced   = Math.abs(totalDebits - totalCredits) < 0.0001;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isBalanced) return;
    createEntry.mutate({
      data: {
        description,
        periodYear: new Date().getFullYear(),
        periodMonth: new Date().getMonth() + 1,
        lines: lines.map(l => ({
          accountId: l.accountId,
          debit: l.debit || "0",
          credit: l.credit || "0",
          description: l.description,
        })),
      },
    });
  }

  const columns: Column<JournalEntryRow>[] = [
    { key: "entryNumber", header: "Entry #", width: "130px", render: (v) => <code style={{ fontSize: 12 }}>{v as string}</code> },
    { key: "status", header: "Status", width: "90px", render: (v) => <span className={`op-badge ${JE_STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>{v as string}</span> },
    { key: "periodYear", header: "Period", width: "90px", render: (v, row) => `${v}/${String(row.periodMonth).padStart(2, "0")}` },
    { key: "description", header: "Description", render: (v) => <span style={{ color: v ? undefined : "var(--op-muted)", fontSize: 13 }}>{(v as string) || "—"}</span> },
    { key: "postedAt", header: "Posted", width: "120px", render: (v) => v ? new Date(v as string).toLocaleDateString() : "—" },
    {
      key: "id", header: "Actions", width: "160px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: 4 }}>
          {row.status === "draft" && (
            <button className="op-btn op-btn--ghost op-btn--xs" style={{ color: "var(--op-success)" }}
              onClick={() => postEntry.mutate(row.id)} disabled={postEntry.isPending}>
              Post
            </button>
          )}
          {row.status === "posted" && (
            <button className="op-btn op-btn--ghost op-btn--xs" style={{ color: "var(--op-danger)" }}
              onClick={() => { if (window.confirm(`Void entry ${row.entryNumber}?`)) voidEntry.mutate(row.id); }}
              disabled={voidEntry.isPending}>
              Void
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <section style={{ marginTop: "var(--space-8)" }}>
      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t("finance.journalEntries", "Journal Entries")}</h2>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(s => !s)}>
          + {t("finance.newEntry", "New Entry")}
        </button>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div className="op-form-group">
            <label className="op-form-label">{t("common.description", "Description")}</label>
            <input className="op-input" value={description} onChange={e => setDescription(e.target.value)} placeholder="Optional memo" />
          </div>

          <div style={{ marginTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <label className="op-form-label" style={{ margin: 0 }}>Journal Lines</label>
              <button type="button" className="op-btn op-btn--ghost op-btn--xs" onClick={addLine}>+ Add Line</button>
            </div>
            {lines.map((line, i) => (
              <div key={i} style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap",alignItems:"flex-end",marginBottom:4}}>
                <div className="op-form-group" style={{ flex: 2 }}>
                  {i === 0 && <label className="op-form-label" style={{ fontSize: 11 }}>Account</label>}
                  <select className="op-input" value={line.accountId} onChange={e => updateLine(i, "accountId", e.target.value)} required>
                    <option value="">Select account…</option>
                    {accountList.map(a => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
                  </select>
                </div>
                <div className="op-form-group" style={{ flex: 2 }}>
                  {i === 0 && <label className="op-form-label" style={{ fontSize: 11 }}>Description</label>}
                  <input className="op-input" value={line.description} onChange={e => updateLine(i, "description", e.target.value)} placeholder="Optional" />
                </div>
                <div className="op-form-group">
                  {i === 0 && <label className="op-form-label" style={{ fontSize: 11 }}>Debit</label>}
                  <input className="op-input" type="number" min={0} step="0.01" value={line.debit} onChange={e => updateLine(i, "debit", e.target.value)} />
                </div>
                <div className="op-form-group">
                  {i === 0 && <label className="op-form-label" style={{ fontSize: 11 }}>Credit</label>}
                  <input className="op-input" type="number" min={0} step="0.01" value={line.credit} onChange={e => updateLine(i, "credit", e.target.value)} />
                </div>
                <div style={{ paddingBottom: 4 }}>
                  <button type="button" className="op-btn op-btn--ghost op-btn--xs" style={{ color: "var(--op-danger)" }}
                    onClick={() => removeLine(i)} disabled={lines.length <= 2}>{t("actions.remove", "Remove")}</button>
                </div>
              </div>
            ))}

            {/* Balance indicator */}
            <div style={{
              display: "flex", gap: 24, fontSize: 13, marginTop: 8, padding: "8px 12px",
              background: isBalanced ? "var(--op-success-bg)" : "var(--op-danger-bg)",
              borderRadius: 6, border: `1px solid ${isBalanced ? "var(--op-success)" : "var(--op-danger)"}22`,
            }}>
              <span>Debits: <strong>{totalDebits.toLocaleString("en-US", { minimumFractionDigits: 2 })}</strong></span>
              <span>Credits: <strong>{totalCredits.toLocaleString("en-US", { minimumFractionDigits: 2 })}</strong></span>
              <span style={{ color: isBalanced ? "var(--op-success)" : "var(--op-danger)", fontWeight: 600 }}>
                {isBalanced
                  ? t("common.balanced", "Balanced")
                  : `${t("common.difference", "Difference")}: ${Math.abs(totalDebits - totalCredits).toLocaleString("en-US", { minimumFractionDigits: 2 })}`
                }
              </span>
            </div>
          </div>

          <div className="op-form-actions" style={{ marginTop: 12 }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createEntry.isPending || !isBalanced}>
              {createEntry.isPending ? "Posting…" : "Post Entry"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setShowForm(false); resetForm(); }}>Cancel</button>
          </div>
          {createEntry.isError && (
            <p className="op-form-error" style={{ marginTop: 8 }}>
              Failed to post entry. Check that debits equal credits and the period is not locked.
            </p>
          )}
        </form>
      )}

      <DataTable<JournalEntryRow>
        columns={columns}
        data={entries}
        loading={entriesLoading}
        emptyMessage="No journal entries yet. Create one above."
      />
    </section>
  );
}

/* ─── Fiscal Periods ─────────────────────────────────────────────────────── */
function FiscalPeriods() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: periods, isLoading } = useListFiscalPeriods();
  const createPeriod = useCreateFiscalPeriod({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: ["listFiscalPeriods"] }) },
  });
  const lockPeriod = useLockFiscalPeriod({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: ["listFiscalPeriods"] }) },
  });

  const columns: Column<FiscalPeriod>[] = [
    { key: "name", header: t("finance.period", "Period") },
    { key: "fiscalYear", header: t("finance.year", "Year"), width: "80px" },
    { key: "periodMonth", header: t("finance.month", "Month"), width: "80px" },
    {
      key: "isClosed",
      header: t("common.status", "Status"),
      width: "100px",
      render: (v) => (
        <span className={`op-badge ${v ? "op-badge--danger" : "op-badge--success"}`}>
          {v ? t("finance.locked", "Locked") : t("status.open", "Open")}
        </span>
      ),
    },
    {
      key: "id",
      header: t("table.actions", "Actions"),
      width: "120px",
      render: (_, row) =>
        !row.isClosed ? (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => lockPeriod.mutate({ id: row.id })}>
            {t("finance.lock", "Lock")}
          </button>
        ) : null,
    },
  ];

  function addCurrentPeriod() {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const startDate = new Date(year, month - 1, 1).toISOString();
    const endDate = new Date(year, month, 0, 23, 59, 59).toISOString();
    createPeriod.mutate({
      data: {
        name: `${year}-${String(month).padStart(2, "0")}`,
        startDate,
        endDate,
        fiscalYear: year,
        periodMonth: month,
      },
    });
  }

  return (
    <section style={{ marginTop: "var(--space-8)" }}>
      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t("finance.fiscalPeriods", "Fiscal Periods")}</h2>
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={addCurrentPeriod} disabled={createPeriod.isPending}>
          + {t("finance.addCurrentPeriod", "Add Current Period")}
        </button>
      </div>
      <DataTable<FiscalPeriod>
        columns={columns}
        data={Array.isArray(periods) ? periods as FiscalPeriod[] : []}
        loading={isLoading}
        emptyMessage="No fiscal periods configured."
      />
    </section>
  );
}

/* ─── Page ───────────────────────────────────────────────────────────────── */
export default function GeneralLedger() {
  const { t } = useTranslation();
  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("finance.generalLedger", "General Ledger")}</h1>
          <p className="op-page-subtitle">{t("finance.generalLedgerSubtitle", "Chart of accounts, journal entries, and fiscal period management")}</p>
        </div>
      </div>
      <ChartOfAccounts />
      <JournalEntries />
      <FiscalPeriods />
    </div>
  );
}


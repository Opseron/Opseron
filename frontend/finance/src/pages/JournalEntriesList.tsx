import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery, useMutation } from "@tanstack/react-query";
import {
  useCreateJournalEntry,
  useListFinanceAccounts,
  customFetch,
} from "@workspace/api-client-react";
import type { FinanceAccount } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

// ─── Types ────────────────────────────────────────────────────────────────────

interface JournalLine {
  id: string;
  accountId: string;
  accountCode?: string;
  accountName?: string;
  debit: string;
  credit: string;
  description: string | null;
  analyticAccountId?: string | null;
}

interface JournalEntry {
  id: string;
  entryNumber: string;
  status: "draft" | "pending_approval" | "posted" | "voided" | "reversed";
  description: string | null;
  referenceType: string | null;
  referenceId: string | null;
  periodYear: number;
  periodMonth: number;
  branchId: string | null;
  postedAt: string | null;
  createdAt: string;
  lines?: JournalLine[];
}

interface JournalEntriesResponse {
  data: JournalEntry[];
  items?: JournalEntry[];
  page: number;
  limit: number;
  total?: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_BADGE: Record<string, string> = {
  draft: "op-badge--warning",
  pending_approval: "op-badge--warning",
  posted: "op-badge--success",
  voided: "op-badge--neutral",
  reversed: "op-badge--danger",
};

function fmt(v: string | number | null | undefined) {
  const n = typeof v === "string" ? parseFloat(v) : (v ?? 0);
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

// ─── New Entry Form ───────────────────────────────────────────────────────────

interface LineFormState {
  accountId: string;
  debit: string;
  credit: string;
  description: string;
}

function defaultLine(): LineFormState {
  return { accountId: "", debit: "0", credit: "0", description: "" };
}

function NewEntryForm({
  accounts,
  onSave,
  onCancel,
  isPending,
}: {
  accounts: FinanceAccount[];
  onSave: (data: {
    description?: string;
    periodYear: number;
    periodMonth: number;
    lines: { accountId: string; debit: string; credit: string; description?: string }[];
  }) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const { t } = useTranslation();
  const now = new Date();
  const [description, setDescription] = useState("");
  const [periodYear, setPeriodYear] = useState(now.getFullYear());
  const [periodMonth, setPeriodMonth] = useState(now.getMonth() + 1);
  const [lines, setLines] = useState<LineFormState[]>([defaultLine(), defaultLine()]);

  const totalDebits = lines.reduce((s, l) => s + parseFloat(l.debit || "0"), 0);
  const totalCredits = lines.reduce((s, l) => s + parseFloat(l.credit || "0"), 0);
  const isBalanced = Math.abs(totalDebits - totalCredits) < 0.0001;

  function updateLine(i: number, field: keyof LineFormState, value: string) {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, [field]: value } : l)));
  }

  function addLine() {
    setLines((prev) => [...prev, defaultLine()]);
  }

  function removeLine(i: number) {
    if (lines.length <= 2) return;
    setLines((prev) => prev.filter((_, idx) => idx !== i));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isBalanced) return;
    onSave({
      description: description || undefined,
      periodYear,
      periodMonth,
      lines: lines.map((l) => ({
        accountId: l.accountId,
        debit: l.debit,
        credit: l.credit,
        description: l.description || undefined,
      })),
    });
  }

  return (
    <form className="op-section-card" onSubmit={handleSubmit}>
      <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
        <div className="op-form-group" style={{ flex: 3 }}>
          <label className="op-form-label">Description</label>
          <input className="op-input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional memo" />
        </div>
        <div className="op-form-group">
          <label className="op-form-label">Year</label>
          <input className="op-input" type="number" value={periodYear} onChange={(e) => setPeriodYear(parseInt(e.target.value))} min={2000} max={2100} required />
        </div>
        <div className="op-form-group">
          <label className="op-form-label">Month</label>
          <select className="op-input" value={periodMonth} onChange={(e) => setPeriodMonth(parseInt(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>{new Date(2000, i, 1).toLocaleString("default", { month: "long" })}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Lines */}
      <div style={{ marginTop: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <label className="op-form-label" style={{ margin: 0 }}>Journal Lines</label>
          <button type="button" className="op-btn op-btn--ghost op-btn--xs" onClick={addLine}>+ Add Line</button>
        </div>
        {lines.map((line, i) => (
          <div key={i} style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap",alignItems:"flex-end",marginBottom:4}}>
            <div className="op-form-group" style={{ flex: 2 }}>
              {i === 0 && <label className="op-form-label" style={{ fontSize: 11 }}>Account</label>}
              <select className="op-input" value={line.accountId} onChange={(e) => updateLine(i, "accountId", e.target.value)} required>
                <option value="">Select account…</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
              </select>
            </div>
            <div className="op-form-group" style={{ flex: 2 }}>
              {i === 0 && <label className="op-form-label" style={{ fontSize: 11 }}>Description</label>}
              <input className="op-input" value={line.description} onChange={(e) => updateLine(i, "description", e.target.value)} placeholder="Optional" />
            </div>
            <div className="op-form-group">
              {i === 0 && <label className="op-form-label" style={{ fontSize: 11 }}>Debit</label>}
              <input className="op-input" type="number" min={0} step="0.01" value={line.debit} onChange={(e) => updateLine(i, "debit", e.target.value)} />
            </div>
            <div className="op-form-group">
              {i === 0 && <label className="op-form-label" style={{ fontSize: 11 }}>Credit</label>}
              <input className="op-input" type="number" min={0} step="0.01" value={line.credit} onChange={(e) => updateLine(i, "credit", e.target.value)} />
            </div>
            <div style={{ paddingBottom: 4 }}>
              <button type="button" className="op-btn op-btn--ghost op-btn--xs" style={{ color: "var(--op-danger)" }} onClick={() => removeLine(i)} disabled={lines.length <= 2}>{t("actions.remove", "Remove")}</button>
            </div>
          </div>
        ))}

        {/* Balance indicator */}
        <div style={{ display: "flex", gap: 24, fontSize: 13, marginTop: 8, padding: "8px 12px", background: isBalanced ? "var(--op-success-bg)" : "var(--op-danger-bg)", borderRadius: 6 }}>
          <span>Debits: <strong>${fmt(totalDebits)}</strong></span>
          <span>Credits: <strong>${fmt(totalCredits)}</strong></span>
          <span style={{ color: isBalanced ? "var(--op-success)" : "var(--op-danger)", fontWeight: 600 }}>
            {isBalanced
              ? t("common.balanced", "Balanced")
              : `${t("common.difference", "Difference")}: $${fmt(Math.abs(totalDebits - totalCredits))}`
            }
          </span>
        </div>
      </div>

      <div className="op-form-actions" style={{ marginTop: 12 }}>
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending || !isBalanced}>
          {isPending ? t("actions.saving", "Saving…") : t("finance.createEntry", "Create Entry")}
        </button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.cancel", "Cancel")}</button>
      </div>
    </form>
  );
}

// ─── Entry Lines Detail ───────────────────────────────────────────────────────

function EntryLinesPanel({ entry, onClose }: { entry: JournalEntry; onClose: () => void }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<JournalEntry>({
    queryKey: ["journal-entry-detail", entry.id],
    queryFn: () => customFetch<JournalEntry>(`/api/finance/journal-entries/${entry.id}`),
    initialData: entry.lines ? entry : undefined,
    enabled: !entry.lines,
  });

  const lines = data?.lines ?? entry.lines ?? [];
  const totalDebit = lines.reduce((s, l) => s + parseFloat(l.debit), 0);
  const totalCredit = lines.reduce((s, l) => s + parseFloat(l.credit), 0);

  return (
    <div className="op-section-card" style={{ marginTop: 8, padding: 16, border: "1px solid var(--op-border)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div>
          <span style={{ fontWeight: 600, fontSize: 14 }}>{entry.entryNumber}</span>
          {entry.description && <span style={{ marginLeft: 8, color: "var(--op-muted)", fontSize: 13 }}>{entry.description}</span>}
        </div>
        <button className="op-btn op-btn--ghost op-btn--xs" onClick={onClose}>{t("actions.close", "Close")}</button>
      </div>

      {isLoading && <div className="op-spinner" style={{ margin: "1rem auto" }} />}

      {lines.length > 0 && (
        <table className="op-data-table" style={{ width: "100%", fontSize: 13 }}>
          <thead>
            <tr>
              <th>Account</th>
              <th style={{ textAlign: "right" }}>Debit</th>
              <th style={{ textAlign: "right" }}>Credit</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td>
                  {l.accountCode ? (
                    <><code style={{ fontSize: 11 }}>{l.accountCode}</code> {l.accountName}</>
                  ) : (
                    <code style={{ fontSize: 11 }}>{l.accountId.slice(0, 8)}…</code>
                  )}
                </td>
                <td style={{ textAlign: "right" }}>{parseFloat(l.debit) > 0 ? `$${fmt(l.debit)}` : "—"}</td>
                <td style={{ textAlign: "right" }}>{parseFloat(l.credit) > 0 ? `$${fmt(l.credit)}` : "—"}</td>
                <td style={{ color: "var(--op-muted)", fontSize: 12 }}>{l.description ?? "—"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ fontWeight: 700, borderTop: "2px solid var(--op-border)" }}>
              <td>Total</td>
              <td style={{ textAlign: "right" }}>${fmt(totalDebit)}</td>
              <td style={{ textAlign: "right" }}>${fmt(totalCredit)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function JournalEntriesList() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const [page, setPage] = useState(1);
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [filterYear, setFilterYear] = useState<string>("");
  const [filterMonth, setFilterMonth] = useState<string>("");
  const [searchRef, setSearchRef] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const queryKey = ["journal-entries", page, filterStatus, filterYear, filterMonth, searchRef];

  const { data, isLoading } = useQuery<JournalEntriesResponse>({
    queryKey,
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (filterStatus) params.set("status", filterStatus);
      if (filterYear) params.set("periodYear", filterYear);
      if (filterMonth) params.set("periodMonth", filterMonth);
      if (searchRef) params.set("search", searchRef);
      return customFetch<JournalEntriesResponse>(`/api/finance/journal-entries?${params}`);
    },
  });

  const { data: rawAccounts } = useListFinanceAccounts();
  const accounts = useMemo(() => Array.isArray(rawAccounts) ? rawAccounts as FinanceAccount[] : [], [rawAccounts]);

  const createEntry = useCreateJournalEntry({
    mutation: { onSuccess: () => { qc.invalidateQueries({ queryKey: ["journal-entries"] }); setShowForm(false); } },
  });

  const postEntry = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/journal-entries/${id}/post`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["journal-entries"] }),
  });

  const voidEntry = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/journal-entries/${id}/void`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["journal-entries"] }),
  });

  const reverseEntry = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/journal-entries/${id}/reverse`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["journal-entries"] }),
  });

  const entries = useMemo(() => {
    if (!data) return [];
    return Array.isArray(data) ? data : (data.items ?? data.data ?? []);
  }, [data]);

  const draftCount = entries.filter((e: JournalEntry) => e.status === "draft").length;
  const postedCount = entries.filter((e: JournalEntry) => e.status === "posted").length;

  const columns: Column<JournalEntry>[] = [
    {
      key: "entryNumber",
      header: t("finance.entryNumber", "Entry #"),
      width: "130px",
      render: (v) => <code style={{ fontSize: 12 }}>{v as string}</code>,
    },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "90px",
      render: (v) => <span className={`op-badge ${STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>{v as string}</span>,
    },
    {
      key: "periodYear",
      header: t("finance.period", "Period"),
      width: "90px",
      render: (v, row) => `${v}/${String(row.periodMonth).padStart(2, "0")}`,
    },
    {
      key: "description",
      header: t("common.description", "Description"),
      render: (v) => <span style={{ color: v ? undefined : "var(--op-muted)", fontSize: 13 }}>{(v as string) || "—"}</span>,
    },
    {
      key: "referenceType",
      header: t("finance.reference", "Reference"),
      width: "120px",
      render: (v) => v ? <span className="op-badge op-badge--neutral" style={{ fontSize: 11 }}>{v as string}</span> : <span style={{ color: "var(--op-muted)" }}>—</span>,
    },
    {
      key: "postedAt",
      header: t("finance.postedAt", "Posted"),
      width: "120px",
      render: (v) => <span style={{ fontSize: 12 }}>{fmtDate(v as string)}</span>,
    },
    {
      key: "id",
      header: t("common.actions", "Actions"),
      width: "200px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: 4 }}>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => setExpandedId(expandedId === row.id ? null : row.id)}>
            {expandedId === row.id ? "Hide" : "Lines"}
          </button>
          {row.status === "draft" && (
            <>
              <button
                className="op-btn op-btn--ghost op-btn--xs"
                style={{ color: "var(--op-success)" }}
                onClick={() => postEntry.mutate(row.id)}
                disabled={postEntry.isPending}
              >
                Post
              </button>
              <button
                className="op-btn op-btn--ghost op-btn--xs"
                style={{ color: "var(--op-danger)" }}
                onClick={() => { if (confirm(`Void entry ${row.entryNumber}?`)) voidEntry.mutate(row.id); }}
                disabled={voidEntry.isPending}
              >
                Void
              </button>
            </>
          )}
          {row.status === "posted" && (
            <button
              className="op-btn op-btn--ghost op-btn--xs"
              style={{ color: "var(--op-danger)" }}
              onClick={() => {
                if (confirm(`Reverse entry ${row.entryNumber}? A reversal entry will be created and posted.`)) reverseEntry.mutate(row.id);
              }}
              disabled={reverseEntry.isPending}
            >
              Reverse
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
          <h1 className="op-page-title">{t("finance.journalEntries", "Journal Entries")}</h1>
          <p className="op-page-subtitle">Double-entry bookkeeping ledger — all financial transactions</p>
        </div>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(!showForm)}>
          + {t("finance.newEntry", "New Entry")}
        </button>
      </div>

      {/* Stats */}
      <div className="op-stats-grid op-grid op-grid--3">
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Total (page)</div><div className="op-stat-card__value">{entries.length}</div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Draft</div><div className="op-stat-card__value" style={{ color: "var(--op-warning)" }}>{draftCount}</div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Posted</div><div className="op-stat-card__value" style={{ color: "var(--op-success)" }}>{postedCount}</div></div>
      </div>

      {showForm && (
        <NewEntryForm
          accounts={accounts}
          onSave={(data) => createEntry.mutate({ data })}
          onCancel={() => setShowForm(false)}
          isPending={createEntry.isPending}
        />
      )}

      {/* Filters */}
      <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap",marginBottom:12,alignItems:"flex-end"}}>
        <div className="op-form-group" style={{ maxWidth: 200 }}>
          <label className="op-form-label">Search</label>
          <input className="op-input" value={searchRef} onChange={(e) => { setSearchRef(e.target.value); setPage(1); }} placeholder="Entry # or description…" />
        </div>
        <div className="op-form-group" style={{ maxWidth: 130 }}>
          <label className="op-form-label">Status</label>
          <select className="op-input" value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }}>
            <option value="">All</option>
            <option value="draft">Draft</option>
            <option value="pending_approval">Pending Approval</option>
            <option value="posted">Posted</option>
            <option value="voided">Voided</option>
            <option value="reversed">Reversed</option>
          </select>
        </div>
        <div className="op-form-group" style={{ maxWidth: 100 }}>
          <label className="op-form-label">Year</label>
          <input className="op-input" value={filterYear} onChange={(e) => { setFilterYear(e.target.value); setPage(1); }} placeholder="2025" />
        </div>
        <div className="op-form-group" style={{ maxWidth: 100 }}>
          <label className="op-form-label">Month</label>
          <select className="op-input" value={filterMonth} onChange={(e) => { setFilterMonth(e.target.value); setPage(1); }}>
            <option value="">All</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>{new Date(2000, i, 1).toLocaleString("default", { month: "short" })}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Table with expandable rows */}
      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : entries.length === 0 ? (
        <div className="op-empty-state" style={{ padding: "3rem", textAlign: "center", color: "var(--op-muted)" }}>
          No journal entries found. Create one to get started.
        </div>
      ) : (
        <>
          <DataTable<JournalEntry>
            columns={columns}
            data={entries}
            loading={false}
            emptyMessage="No entries."
          />
          {expandedId && (() => {
            const entry = entries.find((e: JournalEntry) => e.id === expandedId);
            return entry ? <EntryLinesPanel entry={entry} onClose={() => setExpandedId(null)} /> : null;
          })()}

          {/* Pagination */}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>← Prev</button>
            <span style={{ lineHeight: "32px", fontSize: 13, color: "var(--op-muted)" }}>Page {page}</span>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setPage((p) => p + 1)} disabled={entries.length < 50}>Next →</button>
          </div>
        </>
      )}
    </div>
  );
}


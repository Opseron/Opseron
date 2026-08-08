import React, { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery, useMutation } from "@tanstack/react-query";
import {
  useListBankAccounts,
  getListBankAccountsQueryKey,
  useCreateBankAccount,
  customFetch,
} from "@workspace/api-client-react";
import type { BankAccount } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

/* ─── Types ──────────────────────────────────────────────────────────────── */
interface StatementLine {
  id: string;
  bankAccountId: string;
  transactionDate: string;   // schema field name
  description: string;
  amount: string;
  currency: string;
  isReconciled: boolean;     // schema uses boolean, not status enum
  journalEntryId: string | null;
  createdAt: string;
}

interface ReconciliationSummary {
  bankAccountId: string;
  bankAccountName: string;
  currency: string;
  currentBalance: number;
  totalLines: number;
  matched: number;
  unmatched: number;
  reconciledBalance: number;
}

interface JournalEntry {
  id: string;
  entryNumber: string;
  description: string | null;
  status: string;
  lines?: JournalLine[];
}

interface JournalLine {
  id: string;
  journalEntryId: string;
  accountId: string;
  debit: string;
  credit: string;
  description: string | null;
}
interface ReconciliationSuggestion {
  statementLineId: string;
  journalLineId: string;
  confidence: "high" | "medium";
  matchReason: string;
}


/* ─── CSV parser ─────────────────────────────────────────────────────────── */
function parseCsvToLines(text: string) {
  const rows = text.split(/\r?\n/).filter((r) => r.trim());
  return rows
    .slice(1)
    .map((row) => {
      const [date, description, amount, reference] = row
        .split(",")
        .map((c) => c.trim().replace(/^"|"$/g, ""));
      return {
        date,
        description: description ?? "",
        amount: parseFloat(amount ?? "0"),
        reference: reference || undefined,
      };
    })
    .filter((l) => l.date && !isNaN(l.amount));
}

/* ─── Status badge ───────────────────────────────────────────────────────── */
function StatusBadge({ isReconciled }: { isReconciled: boolean }) {
  return isReconciled
    ? <span className="op-badge op-badge--success">reconciled</span>
    : <span className="op-badge op-badge--warning">unmatched</span>;
}


/* ─── Reconciliation Workspace ───────────────────────────────────────────── */
function ReconciliationWorkspace({
  account,
  onClose,
}: {
  account: BankAccount;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [draggedLineId, setDraggedLineId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [pendingMatch, setPendingMatch] = useState<{
    statementLineId: string;
    journalEntry: JournalEntry;
  } | null>(null);
  const [journalLineIdInput, setJournalLineIdInput] = useState("");
  const [dismissedSuggestions, setDismissedSuggestions] = useState<Set<string>>(new Set());

  const { data: statementLinesRaw = [], isLoading: linesLoading } = useQuery({
    queryKey: ["bank-statement-lines", account.id],
    queryFn: () =>
      customFetch<StatementLine[] | { data?: StatementLine[] }>(
        `/api/finance/bank-accounts/${account.id}/statement-lines`
      ),
    enabled: !!account.id,
  });

  const { data: summary } = useQuery({
    queryKey: ["reconciliation-summary", account.id],
    queryFn: () =>
      customFetch<ReconciliationSummary>(
        `/api/finance/bank-accounts/${account.id}/reconciliation-summary`
      ),
    enabled: !!account.id,
  });

  const { data: journalEntriesRaw = [], isLoading: entriesLoading } = useQuery({
    queryKey: ["journal-entries-list"],
    queryFn: () =>
      customFetch<JournalEntry[] | { data?: JournalEntry[] }>(`/api/finance/journal-entries`),
  });
  const { data: suggestionsRaw = [] } = useQuery({
    queryKey: ["reconciliation-suggestions", account.id],
    queryFn: () =>
      customFetch<ReconciliationSuggestion[] | { data?: ReconciliationSuggestion[] }>(
        `/api/finance/bank-accounts/${account.id}/reconciliation-suggestions`
      ),
    enabled: !!account.id,
  });

  // Normalize API responses to arrays
  const statementLines = Array.isArray(statementLinesRaw)
    ? statementLinesRaw
    : (statementLinesRaw as { items?: StatementLine[]; data?: StatementLine[] })?.items ?? (statementLinesRaw as { data?: StatementLine[] })?.data ?? [];
  
  const journalEntries = Array.isArray(journalEntriesRaw)
    ? journalEntriesRaw
    : (journalEntriesRaw as { items?: JournalEntry[]; data?: JournalEntry[] })?.items ?? (journalEntriesRaw as { data?: JournalEntry[] })?.data ?? [];
  
  const suggestions = Array.isArray(suggestionsRaw)
    ? suggestionsRaw
    : (suggestionsRaw as { items?: ReconciliationSuggestion[]; data?: ReconciliationSuggestion[] })?.items ?? (suggestionsRaw as { data?: ReconciliationSuggestion[] })?.data ?? [];

  const importCsv = useMutation({
    mutationFn: (
      lines: { date: string; description: string; amount: number; reference?: string }[]
    ) =>
      customFetch(`/api/finance/bank-accounts/${account.id}/statements`, {
        method: "POST",
        body: JSON.stringify({ lines }),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["bank-statement-lines", account.id] });
      qc.invalidateQueries({ queryKey: ["reconciliation-summary", account.id] });
    },
  });

  const matchLine = useMutation({
    mutationFn: ({
      statementLineId,
      journalLineId,
    }: {
      statementLineId: string;
      journalLineId: string;
    }) =>
      customFetch(`/api/finance/bank-statement-lines/${statementLineId}/match`, {
        method: "POST",
        body: JSON.stringify({ journalLineId }),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["bank-statement-lines", account.id] });
      qc.invalidateQueries({ queryKey: ["reconciliation-summary", account.id] });
      setPendingMatch(null);
      setJournalLineIdInput("");
    },
  });

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      const lines = parseCsvToLines(text);
      if (lines.length > 0) importCsv.mutate(lines);
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function handleDragStart(lineId: string) {
    setDraggedLineId(lineId);
  }

  function handleDragEnd() {
    setDraggedLineId(null);
    setDropTargetId(null);
  }

  function handleDragOver(e: React.DragEvent, entryId: string) {
    e.preventDefault();
    setDropTargetId(entryId);
  }

  function handleDragLeave() {
    setDropTargetId(null);
  }

  function handleDrop(e: React.DragEvent, entry: JournalEntry) {
    e.preventDefault();
    setDropTargetId(null);
    if (!draggedLineId) return;
    setPendingMatch({ statementLineId: draggedLineId, journalEntry: entry });
    setJournalLineIdInput(entry.lines?.[0]?.id ?? "");
    setDraggedLineId(null);
  }

  function confirmMatch() {
    if (!pendingMatch || !journalLineIdInput.trim()) return;
    matchLine.mutate({
      statementLineId: pendingMatch.statementLineId,
      journalLineId: journalLineIdInput.trim(),
    });
  }

  const allLines = statementLines as StatementLine[];
  const unmatched = allLines.filter((l) => !l.isReconciled);
  const activeSuggestions = (suggestions as ReconciliationSuggestion[]).filter((s) => !dismissedSuggestions.has(`${s.statementLineId}:${s.journalLineId}`));
  const postedEntries = (journalEntries as JournalEntry[]).filter(
    (e) => e.status === "posted"
  );


  return (
    <div className="op-section-card" style={{ marginTop: "var(--space-6)", padding: "var(--space-5)" }}>
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "var(--space-3)",
          marginBottom: "var(--space-4)",
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: "1.125rem", fontWeight: 600 }}>
            Reconciling: {account.name}
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: "0.875rem", color: "var(--op-muted)" }}>
            {account.bankName} · {account.currency}
          </p>
        </div>

        <div style={{ display: "flex", gap: "var(--space-4)", alignItems: "center", flexWrap: "wrap" }}>
          {summary && (
            <>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>Matched</div>
                <div style={{ fontWeight: 600, color: "var(--op-success)" }}>
                  {summary.matched}
                </div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>Unmatched</div>
                <div style={{ fontWeight: 600, color: "var(--op-warning)" }}>
                  {summary.unmatched}
                </div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>Balance</div>
                <div style={{ fontWeight: 600 }}>
                  {Number(summary.reconciledBalance).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </div>
              </div>
            </>
          )}

          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              style={{ display: "none" }}
              onChange={handleFileChange}
            />
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={importCsv.isPending}
            >
              {importCsv.isPending ? "Importing…" : "Import CSV"}
            </button>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>

      {importCsv.isError && (
        <p style={{ color: "var(--op-danger)", fontSize: "0.875rem", marginBottom: "var(--space-3)" }}>
          CSV import failed. Please check the file format and try again.
        </p>
      )}

      {/* Pending match confirmation */}
      {pendingMatch && (
        <div
          className="op-section-card"
          style={{
            background: "var(--op-accent-lt)",
            padding: "var(--space-3)",
            marginBottom: "var(--space-4)",
            border: "1px solid var(--op-accent)",
          }}
        >
          <p style={{ margin: "0 0 var(--space-2)", fontSize: "0.875rem", fontWeight: 500 }}>
            Match statement line to journal entry:{" "}
            <strong>{pendingMatch.journalEntry.entryNumber}</strong>
            {pendingMatch.journalEntry.description && (
              <span style={{ color: "var(--op-muted)", fontWeight: 400 }}> — {pendingMatch.journalEntry.description}</span>
            )}
          </p>
          <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", flexWrap: "wrap" }}>
            {pendingMatch.journalEntry.lines && pendingMatch.journalEntry.lines.length > 0 ? (
              <select
                className="op-input"
                style={{ maxWidth: 380 }}
                value={journalLineIdInput}
                onChange={(e) => setJournalLineIdInput(e.target.value)}
              >
                <option value="">Select journal line…</option>
                {pendingMatch.journalEntry.lines.map(line => (
                  <option key={line.id} value={line.id}>
                    {line.description ?? "Line"} — Dr: {parseFloat(line.debit).toFixed(2)} / Cr: {parseFloat(line.credit).toFixed(2)}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className="op-input"
                style={{ maxWidth: 320 }}
                placeholder="Journal line ID"
                value={journalLineIdInput}
                onChange={(e) => setJournalLineIdInput(e.target.value)}
              />
            )}
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={confirmMatch}
              disabled={matchLine.isPending || !journalLineIdInput.trim()}
            >
              {matchLine.isPending ? "Matching…" : "Confirm Match"}
            </button>
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={() => { setPendingMatch(null); setJournalLineIdInput(""); }}
            >
              Cancel
            </button>
          </div>
          {matchLine.isError && (
            <p style={{ color: "var(--op-danger)", fontSize: "0.875rem", marginTop: "var(--space-2)" }}>
              Match failed. Please verify the journal line.
            </p>
          )}
        </div>
      )}

      {/* Two-column layout */}
      <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
        {/* LEFT: Statement Lines */}
        <div>
          <h4 style={{ margin: "0 0 var(--space-3)", fontSize: "1rem", fontWeight: 600 }}>
            Statement Lines ({unmatched.length} unmatched)
          </h4>
          {linesLoading ? (
            <div className="op-spinner" style={{ margin: "2rem auto" }} />
          ) : allLines.length === 0 ? (
            <p style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>
              No statement lines. Import a CSV to get started.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
              {allLines.map((line) => {
                const isDraggable = !line.isReconciled;
                const suggestionForLine = activeSuggestions.find((s) => s.statementLineId === line.id);
                return (
                  <div
                    key={line.id}
                    draggable={isDraggable}
                    onDragStart={() => isDraggable && handleDragStart(line.id)}
                    onDragEnd={handleDragEnd}
                    style={{
                      padding: "var(--space-3)",
                      border: `1px solid ${!line.isReconciled ? "var(--op-border)" : "var(--op-border)"}`,
                      borderRadius: "var(--op-radius-md)",
                      background:
                        draggedLineId === line.id
                          ? "var(--op-accent-lt)"
                          : suggestionForLine
                            ? "var(--op-accent-lt)"
                          : "var(--op-surface)",
                      cursor: !line.isReconciled ? "grab" : "default",
                      opacity: draggedLineId === line.id ? 0.6 : 1,
                      transition: "border-color 0.15s, background 0.15s",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div>
                        <div style={{ fontWeight: 500, fontSize: "0.875rem" }}>
                          {line.description ?? "(no description)"}
                        </div>
                        <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 2 }}>
                          {line.transactionDate}
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>
                          {Number(line.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </div>
                        <div style={{ marginTop: 4 }}>
                          <StatusBadge isReconciled={line.isReconciled} />
                        </div>
                      </div>
                    </div>
                    {!line.isReconciled && (
                      <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 4 }}>
                        {suggestionForLine ? suggestionForLine.matchReason : "Drag to a journal entry to match"}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT: Journal Entries */}
        <div>
          <h4 style={{ margin: "0 0 var(--space-3)", fontSize: "1rem", fontWeight: 600 }}>
            Journal Lines
          </h4>
          {entriesLoading ? (
            <div className="op-spinner" style={{ margin: "2rem auto" }} />
          ) : postedEntries.length === 0 ? (
            <p style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>
              No posted journal entries available.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
              {postedEntries.map((entry) => {
                const isTarget = dropTargetId === entry.id;
                const suggestionForEntry = activeSuggestions.find((s) => s.journalLineId === (entry.lines?.[0]?.id ?? ""));
                return (
                  <div
                    key={entry.id}
                    onDragOver={(e) => handleDragOver(e, entry.id)}
                    onDragLeave={handleDragLeave}
                    onDrop={(e) => handleDrop(e, entry)}
                    style={{
                      padding: "var(--space-3)",
                      border: `2px ${isTarget ? "solid" : "dashed"} ${
                        isTarget ? "var(--op-accent-dk)" : "var(--op-border)"
                      }`,
                      borderRadius: "var(--op-radius-md)",
                      background: isTarget
                        ? "var(--op-accent-lt)"
                        : suggestionForEntry
                          ? "rgba(1,118,211,0.06)"
                        : "var(--op-surface)",
                      transition: "border-color 0.15s, background 0.15s",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div>
                        <div style={{ fontWeight: 500, fontSize: "0.875rem" }}>
                          {entry.entryNumber}
                        </div>
                        <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 2 }}>
                          {entry.description ?? "(no description)"}
                        </div>
                      </div>
                      <span className="op-badge op-badge--success" style={{ fontSize: "0.75rem" }}>
                        {entry.status}
                      </span>
                    </div>
                    {isTarget && (
                      <div
                        style={{
                          marginTop: "var(--space-2)",
                          fontSize: "0.75rem",
                          color: "var(--op-accent-dk)",
                          fontWeight: 500,
                        }}
                      >
                        Drop to match
                      </div>
                    )}
                    {suggestionForEntry && entry.lines?.[0]?.id && (
                      <div style={{ marginTop: "var(--space-2)", display: "flex", gap: "var(--space-2)" }}>
                        <span className={`op-badge ${suggestionForEntry.confidence === "high" ? "op-badge--success" : "op-badge--warning"}`}>
                          {suggestionForEntry.confidence}
                        </span>
                        <button
                          className="op-btn op-btn--primary op-btn--xs"
                          onClick={() => matchLine.mutate({
                            statementLineId: suggestionForEntry.statementLineId,
                            journalLineId: suggestionForEntry.journalLineId,
                          })}
                        >
                          Accept
                        </button>
                        <button
                          className="op-btn op-btn--ghost op-btn--xs"
                          onClick={() => setDismissedSuggestions((prev) => new Set(prev).add(`${suggestionForEntry.statementLineId}:${suggestionForEntry.journalLineId}`))}
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}


/* ─── Page ───────────────────────────────────────────────────────────────── */
export default function BankReconciliation() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: accounts, isLoading } = useListBankAccounts();
  const createAccount = useCreateBankAccount({
    mutation: {
      onSuccess: () =>
        qc.invalidateQueries({ queryKey: getListBankAccountsQueryKey() }),
    },
  });

  const [showForm, setShowForm] = useState(false);
  const [reconciling, setReconciling] = useState<BankAccount | null>(null);
  const [form, setForm] = useState({ accountName: "", bankName: "", currency: "USD" });

  const columns: Column<BankAccount>[] = [
    { key: "accountName", header: "Account Name" },
    { key: "bankName", header: "Bank" },
    { key: "currency", header: "Currency", width: "90px" },
    {
      key: "currentBalance",
      header: "Balance",
      width: "140px",
      render: (v) =>
        Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 }),
    },
    {
      key: "id",
      header: "Actions",
      width: "130px",
      render: (_, row) => (
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setReconciling(row)}>
          Reconcile
        </button>
      ),
    },
  ];

  function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    createAccount.mutate(
      { data: { name: form.accountName, bankName: form.bankName, currency: form.currency } },
      {
        onSuccess: () => {
          setShowForm(false);
          setForm({ accountName: "", bankName: "", currency: "USD" });
        },
      }
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("finance.bankReconciliation", "Bank Reconciliation")}</h1>
          <p className="op-page-subtitle">Reconcile bank statements against ledger entries</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>
            + New Account
          </button>
        </div>
      </div>

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">Bank Accounts</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleCreate}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">Account Name</label>
              <input
                className="op-input"
                value={form.accountName}
                onChange={(e) => setForm((f) => ({ ...f, accountName: e.target.value }))}
                required
              />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Bank Name</label>
              <input
                className="op-input"
                value={form.bankName}
                onChange={(e) => setForm((f) => ({ ...f, bankName: e.target.value }))}
                required
              />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Currency</label>
              <input
                className="op-input"
                value={form.currency}
                onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
              />
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createAccount.isPending}>
              {createAccount.isPending ? "Saving…" : "Save"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <DataTable<BankAccount>
        columns={columns}
        data={Array.isArray(accounts) ? accounts as BankAccount[] : []}
        loading={isLoading}
        emptyMessage="No bank accounts found."
      />

      {reconciling && (
        <ReconciliationWorkspace
          account={reconciling}
          onClose={() => setReconciling(null)}
        />
      )}
    </div>
  );
}

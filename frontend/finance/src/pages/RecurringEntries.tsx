import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import {
  useListRecurringEntries,
  useCreateRecurringEntry,
  useUpdateRecurringEntry,
  useDeleteRecurringEntry,
  useGetRecurringEntrySchedule,
  getListRecurringEntriesQueryKey,
  getGetRecurringEntryScheduleQueryKey,
  customFetch,
} from "@workspace/api-client-react";
import type {
  RecurringEntry as FinanceRecurringEntry,
  RecurringEntryFrequency,
} from "@workspace/api-client-react";

// Local type for journal line (not in generated types)
interface RecurringEntryJournalLine {
  accountId: string;
  description: string;
  debit: string;
  credit: string;
}

// Extended type for full recurring entry with journal lines
type FinanceRecurringEntryFull = FinanceRecurringEntry & {
  description?: string;
  dayOfMonth: number;
  endDate?: string;
  currency: string;
  totalAmount: string;
  journalLines: RecurringEntryJournalLine[];
  lastRunDate?: string;
};

const FREQUENCIES: RecurringEntryFrequency[] = ["monthly", "quarterly", "yearly"];

function fmt(v: string | number) {
  const n = typeof v === "string" ? parseFloat(v) : v;
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

// ─── Journal Lines Editor ─────────────────────────────────────────────────────

function JournalLinesEditor({
  lines,
  onChange,
}: {
  lines: RecurringEntryJournalLine[];
  onChange: (lines: RecurringEntryJournalLine[]) => void;
}) {
  const { t } = useTranslation();
  function updateLine(i: number, field: keyof RecurringEntryJournalLine, value: string) {
    const next = lines.map((l, idx) => (idx === i ? { ...l, [field]: value } : l));
    onChange(next);
  }

  function addLine() {
    onChange([...lines, { accountId: "", description: "", debit: "0", credit: "0" }]);
  }

  function removeLine(i: number) {
    onChange(lines.filter((_, idx) => idx !== i));
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <label className="op-form-field__label" style={{ margin: 0 }}>Journal Lines</label>
        <button type="button" className="op-btn op-btn--ghost op-btn--xs" onClick={addLine}>+ Add Line</button>
      </div>
      {lines.length === 0 && (
        <p style={{ color: "var(--op-muted)", fontSize: 12 }}>No lines. Add at least 2.</p>
      )}
      {lines.map((line, i) => (
        <div key={i} className="op-form-grid op-grid--2" style={{ alignItems: "flex-end", marginBottom: 4 }}>
          <div className="op-form-field" style={{ flex: 2 }}>
            {i === 0 && <label className="op-form-field__label" style={{ fontSize: 11 }}>Account ID</label>}
            <input
              className="op-input"
              value={line.accountId}
              onChange={(e) => updateLine(i, "accountId", e.target.value)}
              placeholder="UUID"
              required
            />
          </div>
          <div className="op-form-field" style={{ flex: 2 }}>
            {i === 0 && <label className="op-form-field__label" style={{ fontSize: 11 }}>Description</label>}
            <input
              className="op-input"
              value={line.description}
              onChange={(e) => updateLine(i, "description", e.target.value)}
              placeholder="Description"
            />
          </div>
          <div className="op-form-field">
            {i === 0 && <label className="op-form-field__label" style={{ fontSize: 11 }}>Debit</label>}
            <input
              className="op-input"
              type="number"
              min={0}
              step="0.01"
              value={line.debit}
              onChange={(e) => updateLine(i, "debit", e.target.value)}
            />
          </div>
          <div className="op-form-field">
            {i === 0 && <label className="op-form-field__label" style={{ fontSize: 11 }}>Credit</label>}
            <input
              className="op-input"
              type="number"
              min={0}
              step="0.01"
              value={line.credit}
              onChange={(e) => updateLine(i, "credit", e.target.value)}
            />
          </div>
          <div style={{ paddingBottom: 4 }}>
            <button
              type="button"
              className="op-btn op-btn--ghost op-btn--xs"
              style={{ color: "var(--op-danger)" }}
              onClick={() => removeLine(i)}
            >
              {t("actions.remove", "Remove")}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Schedule Preview ─────────────────────────────────────────────────────────

function SchedulePreview({ entryId }: { entryId: string }) {
  const { data, isLoading } = useGetRecurringEntrySchedule(entryId);
  const scheduledDates = Array.isArray(data) ? data as string[] : [];

  if (isLoading) return <div className="op-spinner" style={{ margin: "1rem auto" }} />;

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Next 12 Scheduled Dates</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {scheduledDates.map((d, i) => (
          <span key={i} className="op-badge op-badge--neutral" style={{ fontSize: 11 }}>
            {fmtDate(d)}
          </span>
        ))}
        {scheduledDates.length === 0 && (
          <span style={{ color: "var(--op-muted)", fontSize: 12 }}>No upcoming dates.</span>
        )}
      </div>
    </div>
  );
}

// ─── Entry Form ───────────────────────────────────────────────────────────────

type FormState = {
  name: string;
  description: string;
  frequency: RecurringEntryFrequency;
  dayOfMonth: number;
  nextRunDate: string;
  endDate: string;
  currency: string;
  totalAmount: string;
  journalLines: RecurringEntryJournalLine[];
};

function defaultForm(): FormState {
  return {
    name: "",
    description: "",
    frequency: "monthly",
    dayOfMonth: 1,
    nextRunDate: new Date().toISOString().slice(0, 10),
    endDate: "",
    currency: "USD",
    totalAmount: "0",
    journalLines: [
      { accountId: "", description: "", debit: "0", credit: "0" },
      { accountId: "", description: "", debit: "0", credit: "0" },
    ],
  };
}

function entryToForm(entry: FinanceRecurringEntryFull): FormState {
  return {
    name: entry.name,
    description: entry.description ?? "",
    frequency: entry.frequency,
    dayOfMonth: entry.dayOfMonth,
    nextRunDate: entry.nextRunDate.slice(0, 10),
    endDate: entry.endDate ? entry.endDate.slice(0, 10) : "",
    currency: entry.currency,
    totalAmount: entry.totalAmount,
    journalLines: entry.journalLines,
  };
}

function RecurringEntryForm({
  initial,
  onSave,
  onCancel,
  isPending,
}: {
  initial?: FinanceRecurringEntryFull;
  onSave: (data: FormState) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const [form, setForm] = useState<FormState>(initial ? entryToForm(initial) : defaultForm());

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave(form);
  }

  return (
    <form className="op-section-card" onSubmit={handleSubmit}>
      <div className="op-form-grid op-grid--2">
        <div className="op-form-field" style={{ flex: 3 }}>
          <label className="op-form-field__label">Name</label>
          <input
            className="op-input"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="e.g. Monthly Rent"
            required
          />
        </div>
        <div className="op-form-field" style={{ flex: 2 }}>
          <label className="op-form-field__label">Description</label>
          <input
            className="op-input"
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Optional"
          />
        </div>
      </div>

      <div className="op-form-grid op-grid--2">
        <div className="op-form-field">
          <label className="op-form-field__label">Frequency</label>
          <select
            className="op-select"
            value={form.frequency}
            onChange={(e) => setForm((f) => ({ ...f, frequency: e.target.value as RecurringEntryFrequency }))}
          >
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>{f.charAt(0).toUpperCase() + f.slice(1)}</option>
            ))}
          </select>
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">Day of Month</label>
          <input
            className="op-input"
            type="number"
            min={1}
            max={28}
            value={form.dayOfMonth}
            onChange={(e) => setForm((f) => ({ ...f, dayOfMonth: parseInt(e.target.value) }))}
          />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">Next Run Date</label>
          <input
            className="op-input"
            type="date"
            value={form.nextRunDate}
            onChange={(e) => setForm((f) => ({ ...f, nextRunDate: e.target.value }))}
            required
          />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">End Date (optional)</label>
          <input
            className="op-input"
            type="date"
            value={form.endDate}
            onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
          />
        </div>
      </div>

      <div className="op-form-grid op-grid--2">
        <div className="op-form-field">
          <label className="op-form-field__label">Currency</label>
          <input
            className="op-input"
            value={form.currency}
            maxLength={3}
            onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))}
          />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">Total Amount</label>
          <input
            className="op-input"
            type="number"
            min={0}
            step="0.01"
            value={form.totalAmount}
            onChange={(e) => setForm((f) => ({ ...f, totalAmount: e.target.value }))}
            required
          />
        </div>
      </div>

      <JournalLinesEditor
        lines={form.journalLines}
        onChange={(lines) => setForm((f) => ({ ...f, journalLines: lines }))}
      />

      <div className="op-form-actions" style={{ marginTop: 12 }}>
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
          {isPending ? "Saving…" : "Save"}
        </button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function RecurringEntries() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: listData, isLoading } = useListRecurringEntries();
  const entries = (Array.isArray(listData) ? listData : (listData as { items?: FinanceRecurringEntryFull[]; data?: FinanceRecurringEntryFull[] } | undefined)?.items ?? (listData as { data?: FinanceRecurringEntryFull[] } | undefined)?.data ?? []) as FinanceRecurringEntryFull[];

  const createEntry = useCreateRecurringEntry({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListRecurringEntriesQueryKey() }) },
  });
  const updateEntry = useUpdateRecurringEntry({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListRecurringEntriesQueryKey() }) },
  });
  const deleteEntry = useDeleteRecurringEntry({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListRecurringEntriesQueryKey() }) },
  });

  const executeEntry = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/api/finance/recurring-entries/${id}/execute`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: getListRecurringEntriesQueryKey() }),
  });

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<FinanceRecurringEntryFull | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const activeCount = entries.filter((e) => e.isActive).length;

  function buildPayload(form: FormState) {
    return {
      name: form.name,
      description: form.description || undefined,
      frequency: form.frequency,
      dayOfMonth: form.dayOfMonth,
      nextRunDate: new Date(form.nextRunDate).toISOString(),
      endDate: form.endDate ? new Date(form.endDate).toISOString() : undefined,
      currency: form.currency,
      totalAmount: form.totalAmount,
      journalLines: form.journalLines,
    };
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("finance.recurringEntries", "Recurring Entries")}</h1>
          <p className="op-page-subtitle">Automate repeating journal entries on a schedule</p>
        </div>
        <button
          className="op-btn op-btn--primary op-btn--sm"
          onClick={() => { setShowForm(!showForm); setEditing(null); }}
        >
          + New Recurring Entry
        </button>
      </div>

      <div className="op-stats-grid op-grid op-grid--3">
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">Total</div>
            <div className="op-stat-card__value">{entries.length}</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">Active</div>
            <div className="op-stat-card__value">{activeCount}</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">Inactive</div>
            <div className="op-stat-card__value">{entries.length - activeCount}</div>
          </div>
        </div>
      </div>

      {showForm && !editing && (
        <RecurringEntryForm
          onSave={(form) =>
            createEntry.mutate({ data: buildPayload(form) }, { onSuccess: () => setShowForm(false) })
          }
          onCancel={() => setShowForm(false)}
          isPending={createEntry.isPending}
        />
      )}

      {editing && (
        <RecurringEntryForm
          initial={editing}
          onSave={(form) =>
            updateEntry.mutate(
              { id: editing.id, data: buildPayload(form) },
              {
                onSuccess: () => {
                  setEditing(null);
                  qc.invalidateQueries({ queryKey: getGetRecurringEntryScheduleQueryKey(editing.id) });
                },
              }
            )
          }
          onCancel={() => setEditing(null)}
          isPending={updateEntry.isPending}
        />
      )}

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : entries.length === 0 ? (
        <div className="op-empty-state" style={{ padding: "3rem", textAlign: "center", color: "var(--op-muted)" }}>
          No recurring entries yet. Create one to automate journal posting.
        </div>
      ) : (
        <table className="op-data-table" style={{ width: "100%" }}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Frequency</th>
              <th>Next Run</th>
              <th>Last Run</th>
              <th style={{ textAlign: "right" }}>Total Amount</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <React.Fragment key={entry.id}>
                <tr style={!entry.isActive ? { opacity: 0.6 } : undefined}>
                  <td style={{ fontWeight: 500 }}>{entry.name}</td>
                  <td>
                    <span className="op-badge op-badge--neutral" style={{ textTransform: "capitalize" }}>
                      {entry.frequency}
                    </span>
                  </td>
                  <td style={{ fontSize: 12 }}>{fmtDate(entry.nextRunDate)}</td>
                  <td style={{ fontSize: 12, color: "var(--op-muted)" }}>
                    {entry.lastRunDate ? fmtDate(entry.lastRunDate) : "—"}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    {entry.currency} {fmt(entry.totalAmount)}
                  </td>
                  <td>
                    {entry.isActive ? (
                      <span className="op-badge op-badge--success">Active</span>
                    ) : (
                      <span className="op-badge op-badge--neutral">Inactive</span>
                    )}
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button
                        className="op-btn op-btn--ghost op-btn--xs"
                        style={{ color: "var(--op-success)" }}
                        onClick={() => executeEntry.mutate(entry.id)}
                        disabled={executeEntry.isPending || !entry.isActive}
                        title="Execute now — posts a journal entry immediately"
                      >
                        Run
                      </button>
                      <button
                        className="op-btn op-btn--ghost op-btn--xs"
                        onClick={() => setSelectedId(selectedId === entry.id ? null : entry.id)}
                      >
                        {selectedId === entry.id ? "Hide" : "Schedule"}
                      </button>
                      <button
                        className="op-btn op-btn--ghost op-btn--xs"
                        onClick={() => { setEditing(entry); setShowForm(false); setSelectedId(null); }}
                      >
                        Edit
                      </button>
                      <button
                        className="op-btn op-btn--ghost op-btn--xs"
                        style={{ color: "var(--op-danger)" }}
                        onClick={() => deleteEntry.mutate({ id: entry.id })}
                        disabled={deleteEntry.isPending || !entry.isActive}
                      >
                        Deactivate
                      </button>
                    </div>
                  </td>
                </tr>
                {selectedId === entry.id && (
                  <tr>
                    <td colSpan={7} style={{ padding: "8px 16px", background: "var(--op-gray-50)" }}>
                      <SchedulePreview entryId={entry.id} />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}


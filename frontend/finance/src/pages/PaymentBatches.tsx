import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery, useMutation } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface Payment {
  id: string;
  direction: "inbound" | "outbound";
  paymentDate: string;
  amount: string;
  currency: string;
  method: string;
  reference: string | null;
  batchId: string | null;
  journalEntryId: string | null;
}

interface PaymentBatch {
  id: string;
  name: string;
  paymentDate: string;
  currency: string;
  totalAmount: string;
  status: "draft" | "pending_approval" | "approved" | "paid" | "reversed";
  createdById: string;
  approvedById: string | null;
  approvedAt: string | null;
  reversedById: string | null;
  reversedAt: string | null;
  reversalJournalEntryId: string | null;
  createdAt: string;
  updatedAt: string;
  payments?: Payment[];
}

const STATUS_BADGE: Record<string, string> = {
  draft: "op-badge--neutral",
  pending_approval: "op-badge--warning",
  approved: "op-badge--primary",
  paid: "op-badge--success",
  reversed: "op-badge--danger",
};

const METHOD_LABELS: Record<string, string> = {
  bank_transfer: "Bank Transfer", check: "Check", cash: "Cash", card: "Card", other: "Other",
};

function fmt(v: string | number | null | undefined) {
  const n = typeof v === "string" ? parseFloat(v) : (v ?? 0);
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

interface CreateBatchFormProps {
  payments: Payment[];
  onSave: (data: { name: string; paymentDate: string; currency: string; paymentIds: string[] }) => void;
  onCancel: () => void;
  isPending: boolean;
}

function CreateBatchForm({ payments, onSave, onCancel, isPending }: CreateBatchFormProps) {
  const { t } = useTranslation();
  const outbound = useMemo(() => payments.filter((p) => p.direction === "outbound"), [payments]);
  const [form, setForm] = useState({
    name: "",
    paymentDate: new Date().toISOString().slice(0, 10),
    currency: "USD",
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const selectedTotal = outbound
    .filter((p) => selected.has(p.id))
    .reduce((s, p) => s + parseFloat(p.amount), 0);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selected.size === 0) return;
    onSave({
      name: form.name,
      paymentDate: new Date(form.paymentDate).toISOString(),
      currency: form.currency,
      paymentIds: Array.from(selected),
    });
  }

  return (
    <div className="op-overlay" onClick={onCancel}>
      <div className="op-section-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 620, maxHeight: "90vh", overflowY: "auto", position: "relative", margin: "5vh auto", padding: 0 }}>
        <div className="op-section-card__header">
          <h3 style={{ margin: 0, fontSize: 16 }}>New Payment Batch</h3>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.close", "Close")}</button>
        </div>
        <form onSubmit={handleSubmit} style={{ padding: "1.25rem" }}>
          <div style={{ display: "flex", gap: 12 }}>
            <div className="op-form-field" style={{ flex: 2 }}>
              <label className="op-form-field__label">Name *</label>
              <input className="op-input" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Vendor Payments — July" />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Payment Date *</label>
              <input className="op-input" type="date" required value={form.paymentDate} onChange={(e) => setForm((f) => ({ ...f, paymentDate: e.target.value }))} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Currency</label>
              <input className="op-input" value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))} style={{ width: 90 }} maxLength={8} />
            </div>
          </div>

          <div style={{ fontWeight: 600, fontSize: 13, margin: "16px 0 8px" }}>
            Select Outbound Payments ({selected.size} of {outbound.length} selected — total {fmt(selectedTotal)} {form.currency})
          </div>
          {outbound.length === 0 ? (
            <div className="op-empty-state" style={{ padding: "1.5rem", textAlign: "center", color: "var(--op-muted)" }}>
              No outbound payments available. Record an outbound payment first.
            </div>
          ) : (
            <div style={{ maxHeight: 320, overflowY: "auto", border: "1px solid var(--op-border)", borderRadius: 6 }}>
              <table className="op-data-table" style={{ width: "100%", fontSize: 13 }}>
                <thead>
                  <tr>
                    <th style={{ width: 40 }} />
                    <th>Reference</th>
                    <th>Date</th>
                    <th>Method</th>
                    <th style={{ textAlign: "right" }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {outbound.map((p) => {
                    const disabled = !!p.batchId;
                    const checked = selected.has(p.id);
                    return (
                      <tr key={p.id} style={{ opacity: disabled ? 0.5 : 1 }}>
                        <td style={{ textAlign: "center" }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggle(p.id)}
                            title={disabled ? "Already in another batch" : undefined}
                          />
                        </td>
                        <td>{p.reference ?? <span style={{ color: "var(--op-muted)" }}>{p.id.slice(0, 8)}…</span>}</td>
                        <td>{fmtDate(p.paymentDate)}</td>
                        <td>{METHOD_LABELS[p.method] ?? p.method}</td>
                        <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(p.amount)} {p.currency}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="op-form-actions" style={{ marginTop: 16 }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending || selected.size === 0}>
              {isPending ? "Saving…" : "Create Batch"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function BatchPaymentsPanel({ batch, onClose }: { batch: PaymentBatch; onClose: () => void }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<PaymentBatch>({
    queryKey: ["finance-payment-batch", batch.id],
    queryFn: () => customFetch<PaymentBatch>(`/api/finance/payment-batches/${batch.id}`),
    initialData: batch.payments ? batch : undefined,
    enabled: !batch.payments,
  });

  const payments = data?.payments ?? batch.payments ?? [];

  return (
    <div className="op-section-card" style={{ marginTop: 8, padding: 16, border: "1px solid var(--op-border)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div>
          <span style={{ fontWeight: 600, fontSize: 14 }}>{batch.name}</span>
          <span className="op-badge op-badge--neutral" style={{ marginLeft: 8, fontSize: 11 }}>{batch.status.replace("_", " ")}</span>
        </div>
        <button className="op-btn op-btn--ghost op-btn--xs" onClick={onClose}>{t("actions.close", "Close")}</button>
      </div>
      {isLoading ? (
        <div className="op-spinner" style={{ margin: "1rem auto" }} />
      ) : payments.length === 0 ? (
        <p style={{ color: "var(--op-muted)", fontSize: 13 }}>No payments in this batch.</p>
      ) : (
        <table className="op-data-table" style={{ width: "100%", fontSize: 13 }}>
          <thead>
            <tr>
              <th>Reference</th>
              <th>Date</th>
              <th>Method</th>
              <th>Currency</th>
              <th style={{ textAlign: "right" }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}>
                <td>{p.reference ?? <code style={{ fontSize: 11 }}>{p.id.slice(0, 8)}…</code>}</td>
                <td>{fmtDate(p.paymentDate)}</td>
                <td>{METHOD_LABELS[p.method] ?? p.method}</td>
                <td>{p.currency}</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(p.amount)}</td>
              </tr>
            ))}
            <tr style={{ fontWeight: 700, borderTop: "2px solid var(--op-border)" }}>
              <td colSpan={4}>Total</td>
              <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(batch.totalAmount)} {batch.currency}</td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function PaymentBatches() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery<PaymentBatch[]>({
    queryKey: ["finance-payment-batches"],
    queryFn: () => customFetch<PaymentBatch[]>("/api/finance/payment-batches"),
  });

  const { data: rawPayments } = useQuery<Payment[]>({
    queryKey: ["finance-payments"],
    queryFn: () => customFetch<Payment[]>("/api/finance/payments"),
  });

  const batches = useMemo(() => Array.isArray(data) ? data : [], [data]);
  const payments = useMemo(() => Array.isArray(rawPayments) ? rawPayments : [], [rawPayments]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["finance-payment-batches"] });
    qc.invalidateQueries({ queryKey: ["finance-payments"] });
  };

  const createBatch = useMutation({
    mutationFn: (body: { name: string; paymentDate: string; currency: string; paymentIds: string[] }) =>
      customFetch("/api/finance/payment-batches", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      invalidate();
      setShowForm(false);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const submitBatch = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/payment-batches/${id}/submit`, { method: "POST" }),
    onSuccess: invalidate,
    onError: (err: Error) => setActionError(err.message),
  });

  const approveBatch = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/payment-batches/${id}/approve`, { method: "POST" }),
    onSuccess: invalidate,
    onError: (err: Error) => setActionError(err.message),
  });

  const payBatch = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/payment-batches/${id}/pay`, { method: "POST" }),
    onSuccess: invalidate,
    onError: (err: Error) => setActionError(err.message),
  });

  const reverseBatch = useMutation({
    mutationFn: (id: string) => customFetch(`/api/finance/payment-batches/${id}/reverse`, { method: "POST" }),
    onSuccess: invalidate,
    onError: (err: Error) => setActionError(err.message),
  });

  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  const pendingCount = batches.filter((b) => b.status === "pending_approval").length;
  const paidTotal = batches.filter((b) => b.status === "paid").reduce((s, b) => s + parseFloat(b.totalAmount), 0);

  const columns: Column<PaymentBatch>[] = [
    {
      key: "name",
      header: t("common.name", "Name"),
      render: (v) => <strong style={{ fontSize: 13 }}>{v as string}</strong>,
    },
    {
      key: "paymentDate",
      header: "Payment Date",
      width: "120px",
      render: (v) => fmtDate(v as string),
    },
    {
      key: "currency",
      header: "Currency",
      width: "80px",
      render: (v) => <span className="op-badge op-badge--neutral">{v as string}</span>,
    },
    {
      key: "totalAmount",
      header: "Total Amount",
      width: "130px",
      render: (v, row) => <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{fmt(v as string)} {row.currency}</span>,
    },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "130px",
      render: (v) => <span className={`op-badge ${STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>{String(v).replace("_", " ")}</span>,
    },
    {
      key: "id",
      header: t("common.actions", "Actions"),
      width: "290px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => setExpandedId(expandedId === row.id ? null : row.id)}>
            {expandedId === row.id ? "Hide" : "Payments"}
          </button>
          {row.status === "draft" && (
            <button className="op-btn op-btn--ghost op-btn--xs" style={{ color: "var(--op-accent)" }} onClick={() => submitBatch.mutate(row.id)} disabled={submitBatch.isPending}>Submit</button>
          )}
          {row.status === "pending_approval" && (
            <button className="op-btn op-btn--ghost op-btn--xs" style={{ color: "var(--op-success)" }} onClick={() => approveBatch.mutate(row.id)} disabled={approveBatch.isPending}>Approve</button>
          )}
          {row.status === "approved" && (
            <button className="op-btn op-btn--ghost op-btn--xs" style={{ color: "var(--op-success)" }} onClick={() => payBatch.mutate(row.id)} disabled={payBatch.isPending}>Mark Paid</button>
          )}
          {(row.status === "approved" || row.status === "paid") && (
            <button
              className="op-btn op-btn--ghost op-btn--xs"
              style={{ color: "var(--op-danger)" }}
              onClick={() => { if (confirm(`Reverse batch "${row.name}"? A reversal journal entry will be posted.`)) reverseBatch.mutate(row.id); }}
              disabled={reverseBatch.isPending}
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
          <h1 className="op-page-title">{t("finance.paymentBatches", "Payment Batches")}</h1>
          <p className="op-page-subtitle">Group outbound payments and move them through approval to payment</p>
        </div>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(!showForm)}>+ New Payment Batch</button>
      </div>

      <div className="op-stats-grid op-grid op-grid--3" style={{ marginBottom: 16 }}>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Batches</div><div className="op-stat-card__value">{batches.length}</div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Pending Approval</div><div className="op-stat-card__value" style={{ color: "var(--op-warning)" }}>{pendingCount}</div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Paid Total</div><div className="op-stat-card__value" style={{ color: "var(--op-success)" }}>{fmt(paidTotal)}</div></div>
      </div>

      {actionError && <div className="op-alert op-alert--error" style={{ marginBottom: 12 }}>{actionError}</div>}

      {showForm && (
        <CreateBatchForm
          payments={payments}
          onSave={(data) => createBatch.mutate(data)}
          onCancel={() => setShowForm(false)}
          isPending={createBatch.isPending}
        />
      )}

      <DataTable<PaymentBatch>
        columns={columns}
        data={batches}
        loading={isLoading}
        emptyMessage="No payment batches yet. Create one to start batching outbound payments."
      />

      {expandedId && (() => {
        const batch = batches.find((b) => b.id === expandedId);
        return batch ? <BatchPaymentsPanel batch={batch} onClose={() => setExpandedId(null)} /> : null;
      })()}
    </div>
  );
}

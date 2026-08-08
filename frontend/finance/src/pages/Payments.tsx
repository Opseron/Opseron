import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { customFetch, useFinancePayments, useRecordFinancePayment, financeKeys } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

interface PaymentAllocation {
  invoiceType: "customer_invoice" | "vendor_invoice";
  invoiceId: string;
  allocatedAmount: string;
}

interface Payment {
  id: string;
  direction: "inbound" | "outbound";
  paymentDate: string;
  amount: string;
  currency: string;
  method: string;
  reference?: string;
  bankAccountId?: string;
  notes?: string;
  journalEntryId?: string;
  createdAt: string;
  allocations?: PaymentAllocation[];
}

const METHOD_LABELS: Record<string, string> = {
  bank_transfer: "Bank Transfer", check: "Check", cash: "Cash", card: "Card", other: "Other",
};

const fmt = (v: string | number) =>
  Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 });

/* ─── Payment Detail Modal ───────────────────────────────────────────────── */
function PaymentDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<Payment>({
    queryKey: ["payment", id],
    queryFn: () => customFetch<Payment>(`/api/finance/payments/${id}`),
  });

  return (
    <div className="op-overlay" onClick={onClose}>
      <div className="op-section-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 520, position: "relative", margin: "10vh auto", padding: 0 }}>
        <div className="op-section-card__header">
          <h3 style={{ margin: 0, fontSize: 16 }}>Payment Detail</h3>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>{t("actions.close", "Close")}</button>
        </div>
        {isLoading ? <div className="op-spinner" style={{ margin: "2rem auto" }} /> : !data ? null : (
          <div style={{ padding: "var(--space-4)" }}>
            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
              {[
                { label: "Direction", value: <span className={`op-badge ${data.direction === "inbound" ? "op-badge--success" : "op-badge--warning"}`}>{data.direction}</span> },
                { label: "Amount", value: <strong style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(data.amount)} {data.currency}</strong> },
                { label: "Date", value: new Date(data.paymentDate).toLocaleDateString() },
                { label: "Method", value: METHOD_LABELS[data.method] ?? data.method },
                { label: "Reference", value: data.reference ?? "—" },
                { label: "Journal Entry", value: data.journalEntryId ? <code style={{ fontSize: 11 }}>{data.journalEntryId.slice(0, 8)}…</code> : "—" },
              ].map(f => (
                <div key={f.label}>
                  <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 500 }}>{f.label}</div>
                  <div>{f.value}</div>
                </div>
              ))}
            </div>
            {data.notes && <div className="text-muted" style={{ fontSize: 12, marginBottom: 12 }}>{data.notes}</div>}
            {data.allocations && data.allocations.length > 0 && (
              <>
                <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>Allocations</div>
                <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "var(--op-gray-50)" }}>
                      <th style={{ padding: "4px 8px", textAlign: "left" }}>Type</th>
                      <th style={{ padding: "4px 8px", textAlign: "left" }}>Invoice ID</th>
                      <th style={{ padding: "4px 8px", textAlign: "right" }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.allocations.map((a, i) => (
                      <tr key={i} style={{ borderBottom: "1px solid var(--op-border)" }}>
                        <td style={{ padding: "4px 8px" }}><span className="op-badge op-badge--neutral" style={{ fontSize: 10 }}>{(a.invoiceType ?? "").replace("_", " ")}</span></td>
                        <td style={{ padding: "4px 8px" }}><code style={{ fontSize: 11 }}>{a.invoiceId.slice(0, 8)}…</code></td>
                        <td style={{ padding: "4px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(a.allocatedAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Create Payment Form ────────────────────────────────────────────────── */
function CreatePaymentForm({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    direction: "inbound" as "inbound" | "outbound",
    paymentDate: new Date().toISOString().slice(0, 10),
    amount: "",
    currency: "USD",
    method: "bank_transfer",
    reference: "",
    bankAccountId: "",
    arAccountId: "",
    apAccountId: "",
    bankGlAccountId: "",
    notes: "",
  });
  const [allocations, setAllocations] = useState<PaymentAllocation[]>([
    { invoiceType: "customer_invoice", invoiceId: "", allocatedAmount: "" },
  ]);
  const [error, setError] = useState("");

  const create = useRecordFinancePayment({
    onSuccess: () => { onCreated(); onClose(); },
    onError: (e: Error) => setError(e.message),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    create.mutate({
      ...form,
      paymentDate: new Date(form.paymentDate).toISOString(),
      allocations: allocations.filter(a => a.invoiceId && a.allocatedAmount),
    });
  }

  return (
    <div className="op-overlay" onClick={onClose}>
      <div className="op-section-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 600, maxHeight: "90vh", overflowY: "auto", position: "relative", margin: "5vh auto", padding: 0 }}>
        <div className="op-section-card__header">
          <h3 style={{ margin: 0, fontSize: 16 }}>Record Payment</h3>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>{t("actions.close", "Close")}</button>
        </div>
        <form onSubmit={submit} style={{ padding: "var(--space-4)" }}>
          {error && <div className="op-alert op-alert--danger" style={{ marginBottom: 12 }}>{error}</div>}
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">Direction *</label>
              <select className="op-input" value={form.direction} onChange={e => setForm(f => ({ ...f, direction: e.target.value as "inbound" | "outbound" }))}>
                <option value="inbound">Inbound (AR)</option>
                <option value="outbound">Outbound (AP)</option>
              </select>
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Method</label>
              <select className="op-input" value={form.method} onChange={e => setForm(f => ({ ...f, method: e.target.value }))}>
                {Object.entries(METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          </div>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">Amount *</label>
              <input className="op-input" required type="number" min="0" step="0.01" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Currency</label>
              <input className="op-input" value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))} style={{ width: 80 }} />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Date *</label>
              <input className="op-input" type="date" required value={form.paymentDate} onChange={e => setForm(f => ({ ...f, paymentDate: e.target.value }))} />
            </div>
          </div>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">Reference</label>
              <input className="op-input" value={form.reference} onChange={e => setForm(f => ({ ...f, reference: e.target.value }))} />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Bank GL Account ID</label>
              <input className="op-input" value={form.bankGlAccountId} onChange={e => setForm(f => ({ ...f, bankGlAccountId: e.target.value }))} placeholder="UUID (optional)" />
            </div>
          </div>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            {form.direction === "inbound" ? (
              <div className="op-form-group">
                <label className="op-form-label">AR Account ID</label>
                <input className="op-input" value={form.arAccountId} onChange={e => setForm(f => ({ ...f, arAccountId: e.target.value }))} placeholder="UUID (optional)" />
              </div>
            ) : (
              <div className="op-form-group">
                <label className="op-form-label">AP Account ID</label>
                <input className="op-input" value={form.apAccountId} onChange={e => setForm(f => ({ ...f, apAccountId: e.target.value }))} placeholder="UUID (optional)" />
              </div>
            )}
          </div>
          <div className="op-form-group">
            <label className="op-form-label">Notes</label>
            <input className="op-input" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
          </div>

          <div style={{ fontWeight: 600, fontSize: 13, margin: "16px 0 8px" }}>Invoice Allocations *</div>
          {allocations.map((a, i) => (
            <div key={i} style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap",alignItems:"flex-end"}}>
              <div className="op-form-group">
                <label className="op-form-label">Type</label>
                <select className="op-input" value={a.invoiceType} onChange={e => {
                  const upd = [...allocations]; upd[i] = { ...upd[i]!, invoiceType: e.target.value as PaymentAllocation["invoiceType"] }; setAllocations(upd);
                }}>
                  <option value="customer_invoice">Customer Invoice</option>
                  <option value="vendor_invoice">Vendor Invoice</option>
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Invoice ID</label>
                <input className="op-input" required value={a.invoiceId} onChange={e => {
                  const upd = [...allocations]; upd[i] = { ...upd[i]!, invoiceId: e.target.value }; setAllocations(upd);
                }} placeholder="UUID" />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Amount</label>
                <input className="op-input" required type="number" min="0" step="0.01" value={a.allocatedAmount} onChange={e => {
                  const upd = [...allocations]; upd[i] = { ...upd[i]!, allocatedAmount: e.target.value }; setAllocations(upd);
                }} />
              </div>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" style={{ marginBottom: 8 }} onClick={() => setAllocations(allocations.filter((_, j) => j !== i))}>{t("actions.remove", "Remove")}</button>
            </div>
          ))}
          <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setAllocations([...allocations, { invoiceType: "customer_invoice", invoiceId: "", allocatedAmount: "" }])}>
            + Add Allocation
          </button>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 20 }}>
            <button type="button" className="op-btn op-btn--ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="op-btn op-btn--primary" disabled={create.isPending}>
              {create.isPending ? "Saving…" : "Record Payment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── Main Page ──────────────────────────────────────────────────────────── */
export default function Payments() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: paymentsData, isLoading } = useFinancePayments();
  const payments = (paymentsData as Payment[] | undefined);
  const [showCreate, setShowCreate] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [dirFilter, setDirFilter] = useState("");

  const list = (payments ?? []).filter(p => !dirFilter || p.direction === dirFilter);
  const totalInbound = (payments ?? []).filter(p => p.direction === "inbound").reduce((s, p) => s + parseFloat(p.amount), 0);
  const totalOutbound = (payments ?? []).filter(p => p.direction === "outbound").reduce((s, p) => s + parseFloat(p.amount), 0);

  const columns: Column<Payment>[] = [
    { key: "paymentDate", header: "Date", width: "110px", render: v => new Date(v as string).toLocaleDateString() },
    {
      key: "direction", header: "Direction", width: "110px",
      render: v => <span className={`op-badge ${v === "inbound" ? "op-badge--success" : "op-badge--warning"}`}>{v as string}</span>,
    },
    { key: "amount", header: "Amount", width: "130px", render: (v, row) => `${fmt(v as string)} ${row.currency}` },
    { key: "method", header: "Method", width: "130px", render: v => METHOD_LABELS[v as string] ?? String(v) },
    { key: "reference", header: "Reference", render: v => v ? String(v) : "—" },
    {
      key: "id", header: "", width: "80px",
      render: (_v, row) => <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setDetailId(row.id)}>View</button>,
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <h1 className="op-page-title">{t("finance.payments", "Payments")}</h1>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowCreate(true)}>+ Record Payment</button>
      </div>

      <div className="op-stats-grid op-grid op-grid--3" style={{ marginBottom: 20 }}>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Total Payments</div><div className="op-stat-card__value">{(payments ?? []).length}</div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Total Inbound</div><div className="op-stat-card__value" style={{ color: "var(--op-success)" }}>{fmt(totalInbound)}</div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div className="op-stat-card__label">Total Outbound</div><div className="op-stat-card__value" style={{ color: "var(--op-danger)" }}>{fmt(totalOutbound)}</div></div>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <select className="op-input" style={{ width: 160 }} value={dirFilter} onChange={e => setDirFilter(e.target.value)}>
          <option value="">All Directions</option>
          <option value="inbound">Inbound</option>
          <option value="outbound">Outbound</option>
        </select>
      </div>

      <DataTable columns={columns} data={list} isLoading={isLoading} emptyMessage="No payments recorded" />

      {showCreate && <CreatePaymentForm onClose={() => setShowCreate(false)} onCreated={() => qc.invalidateQueries({ queryKey: financeKeys.payments() })} />}
      {detailId && <PaymentDetail id={detailId} onClose={() => setDetailId(null)} />}
    </div>
  );
}


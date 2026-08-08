import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListCustomerInvoices,
  getListCustomerInvoicesQueryKey,
  useCreateCustomerInvoice,
  useRecordCustomerPayment,
  useCreateCreditNote,
  useListCrmAccounts,
} from "@workspace/api-client-react";
import type { CustomerInvoice } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { ListPageLayout } from "@shared/components/ListPageLayout";

/* ─── Aging badge helper ─────────────────────────────────────────────────── */
function agingBucket(dueDateStr: string): { label: string; cls: string } {
  const today = new Date();
  const due = new Date(dueDateStr);
  const days = Math.floor((today.getTime() - due.getTime()) / 86_400_000);
  if (days <= 0) return { label: "Current", cls: "op-badge--success" };
  if (days <= 30) return { label: "0–30 days", cls: "op-badge--warning" };
  if (days <= 60) return { label: "31–60 days", cls: "op-badge--warning" };
  if (days <= 90) return { label: "61–90 days", cls: "op-badge--danger" };
  return { label: "90+ days", cls: "op-badge--danger" };
}

/* ─── Customer Invoices ──────────────────────────────────────────────────── */
function CustomerInvoices() {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: invoices, isLoading } = useListCustomerInvoices();
  const { data: accountsData } = useListCrmAccounts();
  const accounts = Array.isArray(accountsData) ? accountsData as Array<{ id: string; name?: string; companyName?: string }> : [];
  const accountMap = new Map(accounts.map(a => [a.id, a.name ?? a.companyName ?? a.id]));

  const createInvoice = useCreateCustomerInvoice({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListCustomerInvoicesQueryKey() }) },
  });
  const recordPayment = useRecordCustomerPayment({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListCustomerInvoicesQueryKey() }) },
  });
  const createCreditNote = useCreateCreditNote({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListCustomerInvoicesQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(() => searchParams.get("new") === "1");
  const [payingId, setPayingId] = useState<string | null>(null);
  const [creditId, setCreditId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [creditAmount, setCreditAmount] = useState("");
  const [form, setForm] = useState({
    customerId: "",
    salesOrderId: "",
    invoiceNumber: "",
    invoiceDate: "",
    dueDate: "",
    currency: "USD",
    subtotal: "",
    taxAmount: "0",
    total: "",
  });

  useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    const next = new URLSearchParams(searchParams);
    next.delete("new");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const columns: Column<CustomerInvoice>[] = [
    { key: "invoiceNumber", header: "Invoice #", width: "140px" },
    { key: "customerId", header: "Customer", render: (v) => accountMap.get(v as string) ?? (v as string) ?? "—" },
    { key: "invoiceDate", header: "Date", width: "110px", render: (v) => v ? new Date(v as string).toLocaleDateString() : "—" },
    { key: "dueDate", header: "Due", width: "110px", render: (v) => v ? new Date(v as string).toLocaleDateString() : "—" },
    { key: "total", header: "Total", width: "120px", render: (v) => Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 }) },
    { key: "outstanding", header: "Outstanding", width: "120px", render: (v) => Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 }) },
    {
      key: "aging",
      header: "Aging",
      width: "120px",
      render: (_v, row) => {
        const v = row.dueDate;
        if (!v || row.status === "paid") return <span className="op-badge op-badge--success">Paid</span>;
        const { label, cls } = agingBucket(v as string);
        return <span className={`op-badge ${cls}`}>{label}</span>;
      },
    },
    {
      key: "status",
      header: "Status",
      width: "110px",
      render: (v) => {
        const s = v as string;
        const cls = s === "paid" ? "op-badge--success" : s === "overdue" ? "op-badge--danger" : "op-badge--neutral";
        return <span className={`op-badge ${cls}`}>{s}</span>;
      },
    },
    {
      key: "id",
      header: "Actions",
      width: "160px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: "var(--space-2)" }}>
          {Number((row as CustomerInvoice & { outstanding?: string | number }).outstanding ?? 0) > 0 && row.status !== "paid" && (
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setPayingId(row.id); setPayAmount(""); }}>
              Pay
            </button>
          )}
          {row.status !== "voided" && (
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setCreditId(row.id); setCreditAmount(""); }}>
              Credit
            </button>
          )}
        </div>
      ),
    },
  ];

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    createInvoice.mutate(
      {
        data: {
          salesOrderId: form.salesOrderId || undefined,
          customerId: form.customerId || undefined,
          invoiceNumber: form.invoiceNumber,
          invoiceDate: form.invoiceDate,
          dueDate: form.dueDate,
          currency: form.currency,
          total: form.total,
          outstanding: form.total,
          arAccountId: "default-ar",
          revenueAccountId: "default-revenue",
        },
      },
      { onSuccess: () => { setShowForm(false); setForm({ customerId: "", salesOrderId: "", invoiceNumber: "", invoiceDate: "", dueDate: "", currency: "USD", subtotal: "", taxAmount: "0", total: "" }); } }
    );
  }

  function handlePay(e: React.FormEvent) {
    e.preventDefault();
    if (!payingId) return;
    recordPayment.mutate(
      { id: payingId, data: { amount: payAmount, paymentDate: new Date().toISOString() } },
      { onSuccess: () => setPayingId(null) }
    );
  }

  function handleCredit(e: React.FormEvent) {
    e.preventDefault();
    if (!creditId) return;
    createCreditNote.mutate(
      { id: creditId, data: { amount: creditAmount, reason: "Credit note" } },
      { onSuccess: () => setCreditId(null) }
    );
  }

  return (
    <section>
      <div className="op-section__header" style={{ padding: "0.75rem 1rem", borderBottom: "1px solid var(--op-border)" }}>
        <div className="op-section__title">Customer Invoices</div>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(!showForm)}>+ New Invoice</button>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleCreate}>
          <div className="op-form-grid op-grid--2">
            <div className="op-form-field">
              <label className="op-form-field__label">Invoice Number</label>
              <input className="op-input" value={form.invoiceNumber} onChange={e => setForm(f => ({ ...f, invoiceNumber: e.target.value }))} required placeholder="INV-001" />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Customer</label>
              {accounts.length > 0 ? (
                <select className="op-select" value={form.customerId} onChange={e => setForm(f => ({ ...f, customerId: e.target.value }))}>
                  <option value="">Select customer…</option>
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.name ?? a.companyName ?? a.id}</option>)}
                </select>
              ) : (
                <input className="op-input" value={form.customerId} onChange={e => setForm(f => ({ ...f, customerId: e.target.value }))} placeholder="Customer ID" />
              )}
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Sales Order ID</label>
              <input className="op-input" value={form.salesOrderId} onChange={e => setForm(f => ({ ...f, salesOrderId: e.target.value }))} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Invoice Date</label>
              <input className="op-input" type="date" value={form.invoiceDate} onChange={e => setForm(f => ({ ...f, invoiceDate: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Due Date</label>
              <input className="op-input" type="date" value={form.dueDate} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Subtotal</label>
              <input className="op-input" type="number" step="0.01" value={form.subtotal} onChange={e => setForm(f => ({ ...f, subtotal: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Tax</label>
              <input className="op-input" type="number" step="0.01" value={form.taxAmount} onChange={e => setForm(f => ({ ...f, taxAmount: e.target.value }))} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Total</label>
              <input className="op-input" type="number" step="0.01" value={form.total} onChange={e => setForm(f => ({ ...f, total: e.target.value }))} required />
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createInvoice.isPending}>
              {createInvoice.isPending ? "Saving…" : "Save"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      {payingId && (
        <div className="op-overlay">
          <form className="op-section-card" onSubmit={handlePay}>
            <h3>Record Payment</h3>
            <div className="op-form-field">
              <label className="op-form-field__label">Amount</label>
              <input className="op-input" type="number" step="0.01" min="0.01" value={payAmount} onChange={e => setPayAmount(e.target.value)} required autoFocus />
            </div>
            <div className="op-form-actions">
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={recordPayment.isPending}>
                {recordPayment.isPending ? "Processing…" : "Record Payment"}
              </button>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setPayingId(null)}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {creditId && (
        <div className="op-overlay">
          <form className="op-section-card" onSubmit={handleCredit}>
            <h3>Issue Credit Note</h3>
            <div className="op-form-field">
              <label className="op-form-field__label">Credit Amount</label>
              <input className="op-input" type="number" step="0.01" min="0.01" value={creditAmount} onChange={e => setCreditAmount(e.target.value)} required autoFocus />
            </div>
            <div className="op-form-actions">
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createCreditNote.isPending}>
                {createCreditNote.isPending ? "Issuing…" : "Issue Credit Note"}
              </button>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setCreditId(null)}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      <DataTable<CustomerInvoice>
        columns={columns}
        data={Array.isArray(invoices) ? invoices as CustomerInvoice[] : []}
        loading={isLoading}
        emptyMessage="No customer invoices found."
      />
    </section>
  );
}

/* ─── Aging Summary ──────────────────────────────────────────────────────── */
function AgingSummary({ invoices }: { invoices: CustomerInvoice[] }) {
  const [now] = useState(() => Date.now());
  const buckets = { current: 0, "0-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
  for (const inv of invoices) {
    if (!inv.dueDate || inv.status === "paid") continue;
    const days = Math.floor((now - new Date(inv.dueDate).getTime()) / 86_400_000);
    const bal = Number((inv as CustomerInvoice & { outstanding?: string | number }).outstanding ?? 0);
    if (days <= 0) buckets.current += bal;
    else if (days <= 30) buckets["0-30"] += bal;
    else if (days <= 60) buckets["31-60"] += bal;
    else if (days <= 90) buckets["61-90"] += bal;
    else buckets["90+"] += bal;
  }

  const fmt = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2 });

  return (
    <section style={{ marginTop: "var(--space-8)" }}>
      <div className="op-section__title" style={{ marginBottom: "0.75rem" }}>Aging Summary</div>
      <div className="op-stats-grid op-grid op-grid--5">
          {Object.entries(buckets).map(([label, val]) => (
            <div className="op-stat-card op-card op-card--pad-md" key={label}>
              <div className="op-stat-card__label">{label === "current" ? "Current" : `${label} days`}</div>
              <div className="op-stat-card__value">{fmt(val)}</div>
            </div>
          ))}
      </div>
    </section>
  );
}

export default function AccountsReceivable() {
  const { t } = useTranslation();
  const { data: invoices } = useListCustomerInvoices();
  return (
    <ListPageLayout
      title={t("finance.accountsReceivable", "Accounts Receivable")}
      subtitle="Customer invoices, collections, and aging analysis"
      isLoading={false}
      showEmptyState={false}
    >
      <CustomerInvoices />
      <div style={{ borderTop: "1px solid var(--op-border)" }}>
        <AgingSummary invoices={Array.isArray(invoices) ? invoices as CustomerInvoice[] : []} />
      </div>
    </ListPageLayout>
  );
}


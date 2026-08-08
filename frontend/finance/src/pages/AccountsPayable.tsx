import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListVendorInvoices,
  getListVendorInvoicesQueryKey,
  useCreateVendorInvoice,
  useApproveVendorInvoice,
  useRecordVendorPayment,
  useListExpenseReports,
  useCreateExpenseReport,
  useListVendors,
} from "@workspace/api-client-react";
import type { VendorInvoice } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { ListPageLayout } from "@shared/components/ListPageLayout";

const STATUS_BADGE: Record<string, string> = {
  pending:  "op-badge--warning",
  approved: "op-badge--primary",
  paid:     "op-badge--success",
};

function StatCard({ label, value, sub, color }: { label: string; value: string; sub?: string; color: string }) {
  return (
    <div className="op-stat-card op-card op-card--pad-md">
      <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: "var(--op-radius-md)", background: color + "22" }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>
        </svg>
      </div>
      <div>
        <div className="op-stat-card__label">{label}</div>
        <div className="op-stat-card__value">{value}</div>
        {sub && <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: 2 }}>{sub}</div>}
      </div>
    </div>
  );
}

function VendorInvoices() {
  const qc = useQueryClient();
  const { data: invoices, isLoading } = useListVendorInvoices();
  const { data: vendorsData } = useListVendors();
  const vendors = Array.isArray(vendorsData)
    ? (vendorsData as Array<{ id: string; name?: string; companyName?: string }>)
    : ((vendorsData as { data?: Array<{ id: string; name?: string; companyName?: string }>; items?: Array<{ id: string; name?: string; companyName?: string }> } | undefined)?.data
      ?? (vendorsData as { data?: Array<{ id: string; name?: string; companyName?: string }>; items?: Array<{ id: string; name?: string; companyName?: string }> } | undefined)?.items
      ?? []);
  const vendorMap = new Map(vendors.map(v => [v.id, v.name ?? v.companyName ?? v.id]));

  const createInvoice = useCreateVendorInvoice({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListVendorInvoicesQueryKey() }) },
  });
  const approveInvoice = useApproveVendorInvoice({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListVendorInvoicesQueryKey() }) },
  });
  const recordPayment = useRecordVendorPayment({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListVendorInvoicesQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [form, setForm] = useState({
    vendorId: "", invoiceNumber: "", invoiceDate: "", dueDate: "",
    currency: "USD", subtotal: "", taxAmount: "0", total: "",
  });

  const list = Array.isArray(invoices)
    ? (invoices as VendorInvoice[])
    : ((invoices as { data?: VendorInvoice[]; items?: VendorInvoice[] } | undefined)?.data
      ?? (invoices as { data?: VendorInvoice[]; items?: VendorInvoice[] } | undefined)?.items
      ?? []);
  const filtered = list.filter(inv => {
    const q = search.toLowerCase();
    const vendorName = vendorMap.get(inv.vendorId ?? "") ?? "";
    const matchSearch = !q || inv.invoiceNumber?.toLowerCase().includes(q) || vendorName.toLowerCase().includes(q);
    const matchStatus = !statusFilter || inv.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const totalOutstanding = list.reduce((s, i) => s + Number((i as VendorInvoice & { outstanding?: string | number }).outstanding ?? 0), 0);
  const pendingCount = list.filter(i => i.status === "pending").length;
  const overdueCount = list.filter(i => i.status !== "paid" && i.dueDate && new Date(i.dueDate as string) < new Date()).length;

  const columns: Column<VendorInvoice>[] = [
    { key: "invoiceNumber", header: "Invoice #", width: "140px" },
    { key: "vendorId", header: "Vendor", render: (v) => vendorMap.get(v as string) ?? (v as string) },
    { key: "invoiceDate", header: "Date", width: "110px", render: (v) => v ? new Date(v as string).toLocaleDateString() : "—" },
    { key: "dueDate", header: "Due", width: "110px", render: (v) => {
      if (!v) return "—";
      const d = new Date(v as string);
      const overdue = d < new Date();
      return <span style={{ color: overdue ? "var(--op-danger)" : undefined }}>{d.toLocaleDateString()}</span>;
    }},
    { key: "total", header: "Total", width: "120px", render: (v, row) => `${row.currency ?? "USD"} ${Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}` },
    { key: "outstanding", header: "Outstanding", width: "120px", render: (v) => Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 }) },
    { key: "status", header: "Status", width: "100px", render: (v) => {
      const s = v as string;
      return <span className={`op-badge ${STATUS_BADGE[s] ?? "op-badge--neutral"}`}>{s}</span>;
    }},
    { key: "id", header: "Actions", width: "160px", render: (_, row) => (
      <div style={{ display: "flex", gap: "0.5rem" }}>
        {row.status === "pending" && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => approveInvoice.mutate({ id: row.id })}>Approve</button>
        )}
        {row.status === "approved" && Number((row as VendorInvoice & { outstanding?: string | number }).outstanding ?? 0) > 0 && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setPayingId(row.id); setPayAmount(""); }}>Pay</button>
        )}
      </div>
    )},
  ];

  function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    createInvoice.mutate(
      {
        data: {
          vendorId: form.vendorId,
          invoiceNumber: form.invoiceNumber,
          invoiceDate: form.invoiceDate,
          dueDate: form.dueDate,
          currency: form.currency,
          total: form.total,
          outstanding: form.total,
          expenseAccountId: "default-expense",
          apAccountId: "default-ap",
        },
      },
      { onSuccess: () => { setShowForm(false); setForm({ vendorId: "", invoiceNumber: "", invoiceDate: "", dueDate: "", currency: "USD", subtotal: "", taxAmount: "0", total: "" }); } }
    );
  }

  function handlePay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!payingId) return;
    recordPayment.mutate(
      { id: payingId, data: { amount: payAmount, paymentDate: new Date().toISOString(), bankAccountId: "default-bank", apAccountId: "default-ap" } },
      { onSuccess: () => setPayingId(null) }
    );
  }

  return (
    <section>
      <div className="op-stats-grid op-grid op-grid--4">
        <StatCard label="Total Outstanding" value={`$${totalOutstanding.toLocaleString("en-US", { minimumFractionDigits: 2 })}`} sub="across all vendors" color="var(--op-accent)" />
        <StatCard label="Pending Approval" value={String(pendingCount)} sub="invoices awaiting review" color="var(--op-warning)" />
        <StatCard label="Overdue" value={String(overdueCount)} sub="past due date" color="var(--op-danger)" />
        <StatCard label="Total Invoices" value={String(list.length)} sub="all time" color="var(--op-success)" />
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title">Vendor Invoices</h2>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(!showForm)}>+ New Invoice</button>
      </div>

      <div className="op-filter-bar">
        <div style={{ flex: 1 }}>
          <input className="op-input" placeholder="Search by invoice # or vendor…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="op-input" style={{ width: "10rem" }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="paid">Paid</option>
        </select>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleCreate}>
          <div className="op-form-grid op-grid--2">
            <div className="op-form-field">
              <label className="op-form-field__label">Vendor</label>
              {vendors.length > 0 ? (
                <select className="op-select" value={form.vendorId} onChange={e => setForm(f => ({ ...f, vendorId: e.target.value }))} required>
                  <option value="">Select vendor…</option>
                  {vendors.map(v => <option key={v.id} value={v.id}>{v.name ?? v.companyName ?? v.id}</option>)}
                </select>
              ) : (
                <input className="op-input" value={form.vendorId} onChange={e => setForm(f => ({ ...f, vendorId: e.target.value }))} placeholder="Vendor ID" required />
              )}
            </div>
            <div className="op-form-field"><label className="op-form-field__label">Invoice #</label><input className="op-input" value={form.invoiceNumber} onChange={e => setForm(f => ({ ...f, invoiceNumber: e.target.value }))} required /></div>
            <div className="op-form-field"><label className="op-form-field__label">Invoice Date</label><input className="op-input" type="date" value={form.invoiceDate} onChange={e => setForm(f => ({ ...f, invoiceDate: e.target.value }))} required /></div>
            <div className="op-form-field"><label className="op-form-field__label">Due Date</label><input className="op-input" type="date" value={form.dueDate} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} required /></div>
            <div className="op-form-field"><label className="op-form-field__label">Subtotal</label><input className="op-input" type="number" step="0.01" value={form.subtotal} onChange={e => setForm(f => ({ ...f, subtotal: e.target.value }))} required /></div>
            <div className="op-form-field"><label className="op-form-field__label">Tax</label><input className="op-input" type="number" step="0.01" value={form.taxAmount} onChange={e => setForm(f => ({ ...f, taxAmount: e.target.value }))} /></div>
            <div className="op-form-field"><label className="op-form-field__label">Total</label><input className="op-input" type="number" step="0.01" value={form.total} onChange={e => setForm(f => ({ ...f, total: e.target.value }))} required /></div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createInvoice.isPending}>{createInvoice.isPending ? "Saving…" : "Save"}</button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      {payingId && (
        <div className="op-overlay">
          <div className="op-section-card">
            <div className="op-section-card__header"><h2>Record Payment</h2></div>
            <form onSubmit={handlePay}>
              <div className="op-section-card__body">
                <div className="op-form-field">
                  <label className="op-form-field__label">Amount</label>
                  <input className="op-input" type="number" step="0.01" min="0.01" value={payAmount} onChange={e => setPayAmount(e.target.value)} required autoFocus />
                </div>
                {recordPayment.isError && <p className="op-form-error" style={{ marginTop: "0.5rem" }}>Payment failed. Amount may exceed outstanding balance.</p>}
              </div>
              <div className="op-section-card__footer">
                <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => setPayingId(null)}>Cancel</button>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={recordPayment.isPending}>{recordPayment.isPending ? "Processing…" : "Record Payment"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DataTable columns={columns as unknown as never} data={filtered as unknown as never} loading={isLoading} emptyMessage="No vendor invoices found." />
    </section>
  );
}

function ExpenseReports() {
  const qc = useQueryClient();
  const { data: reports, isLoading } = useListExpenseReports();
  const createReport = useCreateExpenseReport({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: ["listExpenseReports"] }) },
  });
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");

  const columns = [
    { key: "title" as const, header: "Title" },
    { key: "totalAmount" as const, header: "Amount", width: "120px" },
    { key: "status" as const, header: "Status", width: "110px", render: (v: unknown) => {
      const s = v as string;
      const cls = s === "approved" ? "op-badge--success" : s === "pending" ? "op-badge--warning" : "op-badge--neutral";
      return <span className={`op-badge ${cls}`}>{s}</span>;
    }},
  ];

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    createReport.mutate(
      { data: { title, totalAmount: amount, currency: "USD", submittedAt: new Date().toISOString() } },
      { onSuccess: () => { setShowForm(false); setTitle(""); setAmount(""); } }
    );
  }

  return (
    <section>
      <div className="op-section__header">
        <h2 className="op-section__title">Expense Reports</h2>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(!showForm)}>+ New Report</button>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div className="op-form-grid op-grid--2">
            <div className="op-form-field"><label className="op-form-field__label">Title</label><input className="op-input" value={title} onChange={e => setTitle(e.target.value)} required /></div>
            <div className="op-form-field"><label className="op-form-field__label">Total Amount</label><input className="op-input" type="number" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required /></div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createReport.isPending}>{createReport.isPending ? "Submitting…" : "Submit"}</button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      <DataTable columns={columns} data={Array.isArray(reports) ? (reports as Record<string, unknown>[]) : ((reports as { items?: Record<string, unknown>[]; data?: Record<string, unknown>[] } | undefined)?.items ?? (reports as { data?: Record<string, unknown>[] } | undefined)?.data ?? [])} loading={isLoading} emptyMessage="No expense reports found." />
    </section>
  );
}

export default function AccountsPayable() {
  const { t } = useTranslation();
  return (
    <ListPageLayout
      title={t("finance.accountsPayable", "Accounts Payable")}
      subtitle="Manage vendor invoices, payments, and expense reports"
      isLoading={false}
      showEmptyState={false}
    >
      <VendorInvoices />
      <div style={{ borderTop: "1px solid var(--op-border)", marginTop: "0.5rem" }}>
        <ExpenseReports />
      </div>
    </ListPageLayout>
  );
}


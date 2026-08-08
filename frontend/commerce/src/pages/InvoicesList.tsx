import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListCommerceInvoices,
  getListCommerceInvoicesQueryKey,
  useCreateCommerceInvoice,
  useRecordCommercePayment,
  useCreateCommerceCreditNote,
} from "@workspace/api-client-react";
import type { CommerceInvoice } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const STATUS_BADGE: Record<string, string> = {
  draft:    "op-badge--neutral",
  issued:   "op-badge--info",
  paid:     "op-badge--success",
  overdue:  "op-badge--danger",
  voided:   "op-badge--neutral",
};

export default function InvoicesList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: invoices, isLoading } = useListCommerceInvoices();
  const createInvoice = useCreateCommerceInvoice({
    onSuccess: () => qc.invalidateQueries({ queryKey: getListCommerceInvoicesQueryKey() }),
  });
  const recordPayment = useRecordCommercePayment({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListCommerceInvoicesQueryKey() }) },
  });
  const createCreditNote = useCreateCommerceCreditNote({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListCommerceInvoicesQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [form, setForm] = useState({ salesOrderId: "", invoiceNumber: "", invoiceDate: "", dueDate: "" });

  const columns: Column<CommerceInvoice>[] = [
    { key: "invoiceNumber", header: t("finance.invoices", "Invoice #"),   width: "140px" },
    { key: "customerId",    header: t("common.company", "Customer") },
    { key: "total",         header: t("common.total", "Total"),           width: "120px", render: (v) => Number(v ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD" }) },
    { key: "outstandingBalance", header: t("commerce.outstanding", "Outstanding"), width: "120px", render: (v) => Number(v ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD" }) },
    { key: "dueDate",       header: t("common.dueDate", "Due"),           width: "110px", render: (v) => v ? new Date(v as string).toLocaleDateString() : "—" },
    { key: "status",        header: t("common.status", "Status"),         width: "100px", render: (v) => { const s = v as string; return <span className={`op-badge ${STATUS_BADGE[s] ?? "op-badge--neutral"}`}>{s}</span>; } },
    {
      key: "id",
      header: t("table.actions", "Actions"),
      width: "160px",
      render: (_, row) => (
        <div className="op-header-actions">
          {row.status === "issued" && Number(row.outstandingBalance) > 0 && (
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setPayingId(row.id); setPayAmount(""); }}>
              {t("commerce.recordPayment", "Pay")}
            </button>
          )}
          {row.status === "issued" && (
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => createCreditNote.mutate({ id: row.id, data: { amount: "0", reason: "Credit note" } })}>
              {t("commerce.credit", "Credit")}
            </button>
          )}
        </div>
      ),
    },
  ];

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    createInvoice.mutate(
      { data: { orderId: form.salesOrderId || undefined, invoiceNumber: form.invoiceNumber, invoiceDate: form.invoiceDate, dueDate: form.dueDate, lineItems: [] } },
      { onSuccess: () => { setShowForm(false); setForm({ salesOrderId: "", invoiceNumber: "", invoiceDate: "", dueDate: "" }); } },
    );
  }

  function handlePay(e: React.FormEvent) {
    e.preventDefault();
    if (!payingId) return;
    recordPayment.mutate(
      { id: payingId, data: { amount: payAmount, paymentDate: new Date().toISOString(), paymentMethod: "bank_transfer" } },
      { onSuccess: () => setPayingId(null) },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("finance.invoices", "Invoices")}</h1>
          <p className="op-page-subtitle">{t("commerce.invoicesSubtitle", "Manage customer invoices, payments, and credit notes")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ {t("commerce.newInvoice", "New Invoice")}</button>
        </div>
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title">{t("commerce.allInvoices", "All Invoices")}</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleCreate}>
          <div className="op-form-grid op-grid--4">
            <div className="op-form-field">
              <label className="op-form-field__label">{t("commerce.salesOrderRef", "Sales Order")} ({t("form.optional", "optional")})</label>
              <input className="op-input" value={form.salesOrderId} onChange={e => setForm(f => ({ ...f, salesOrderId: e.target.value }))} placeholder={t("commerce.salesOrderRefPlaceholder", "Order reference")} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("commerce.invoiceNumber", "Invoice Number")}</label>
              <input className="op-input" value={form.invoiceNumber} onChange={e => setForm(f => ({ ...f, invoiceNumber: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("commerce.invoiceDate", "Invoice Date")}</label>
              <input className="op-input" type="date" value={form.invoiceDate} onChange={e => setForm(f => ({ ...f, invoiceDate: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.dueDate", "Due Date")}</label>
              <input className="op-input" type="date" value={form.dueDate} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} required />
            </div>
          </div>
          <div className="op-form-actions op-form-actions--right">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createInvoice.isPending}>
              {createInvoice.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}

      {payingId && (
        <div className="op-overlay">
          <form className="op-section-card" style={{ maxWidth: 440, width: "100%" }} onSubmit={handlePay}>
            <div className="op-section-card__header">
              <h3 className="op-section-card__title">{t("commerce.recordPayment", "Record Payment")}</h3>
            </div>
            <div className="op-section-card__body">
              <div className="op-form-field">
                <label className="op-form-field__label">{t("common.amount", "Amount")}</label>
                <input className="op-input" type="number" step="0.01" min="0.01" value={payAmount} onChange={e => setPayAmount(e.target.value)} required autoFocus />
              </div>
            </div>
            <div className="op-section-card__footer">
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={recordPayment.isPending}>
                {recordPayment.isPending ? t("actions.processing", "Processing…") : t("commerce.recordPayment", "Record Payment")}
              </button>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setPayingId(null)}>{t("actions.cancel", "Cancel")}</button>
            </div>
            {recordPayment.isError && <p className="op-form-error">{t("commerce.paymentFailed", "Payment failed.")}</p>}
          </form>
        </div>
      )}

      <DataTable<CommerceInvoice>
        columns={columns}
        data={Array.isArray(invoices) ? invoices as CommerceInvoice[] : (invoices as unknown as { items?: CommerceInvoice[] })?.items ?? []}
        loading={isLoading}
        emptyMessage={t("commerce.noInvoicesFound", "No invoices found.")}
      />
    </div>
  );
}


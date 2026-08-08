import React from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { RecordDetailShell } from "@shared/components/RecordDetailShell";
import { ActivityTimeline } from "@shared/components/ActivityTimeline";
import type { TimelineEvent } from "@shared/components/ActivityTimeline";
import { RelatedRecordList } from "@shared/components/RelatedRecordList";
import { QueryStaleBanner } from "@shared/components/QueryStaleBanner";
import { useCollabStream } from "@shared/hooks/useCollabStream";
import { ConflictResolutionModal } from "@shared/components/ConflictResolutionModal";
import { useOptimisticSave } from "@shared/hooks/useOptimisticSave";
import {
  customFetch,
  useFinanceInvoice,
  useFinanceInvoicePayments,
  useFinanceInvoiceJournal,
  useFinanceInvoiceTimeline,
} from "@workspace/api-client-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface InvoiceLine {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate?: number;
  total: number;
}

interface PaymentRecord {
  id: string;
  amount: number;
  currency: string;
  method: string;
  paidAt: string;
  reference?: string;
  status: string;
}

interface JournalEntry {
  id: string;
  entryNumber: string;
  date: string;
  description: string;
  debit: number;
  credit: number;
  account: string;
}

interface Invoice {
  id: string;
  invoiceNumber: string;
  status: string;
  customerId?: string;
  customerName?: string;
  issueDate?: string;
  dueDate?: string;
  currency?: string;
  subtotal?: number;
  taxAmount?: number;
  total?: number;
  notes?: string;
  lines?: InvoiceLine[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_COLOR_MAP: Record<string, "green" | "yellow" | "red" | "blue" | "gray"> = {
  draft: "gray", sent: "blue", paid: "green", overdue: "red",
  cancelled: "gray", partial: "yellow",
};

function fmt(n?: number, currency = "USD") {
  if (n == null) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
}

// ─── Tab components ───────────────────────────────────────────────────────────

export function InvoiceOverviewTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data: invoice, isLoading, dataUpdatedAt, refetch, isFetching } = useFinanceInvoice(id ?? "") as {
    data: Invoice | undefined;
    isLoading: boolean;
    dataUpdatedAt: number;
    refetch: () => void;
    isFetching: boolean;
  };

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {[120, 200, 80].map((h, i) => (
          <div key={i} style={{ height: h, background: "var(--op-bg)", borderRadius: 8 }} />
        ))}
      </div>
    );
  }

  if (!invoice) return <div className="op-alert op-alert--danger">{t("finance.invoiceNotFound", "Invoice not found")}</div>;

  const currency = invoice.currency ?? "USD";

  return (
    <div>
      <QueryStaleBanner dataUpdatedAt={dataUpdatedAt} onRefresh={() => void refetch()} isFetching={isFetching} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 280px", gap: "1.25rem", alignItems: "start" }}>
        {/* Line items */}
        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">{t("finance.lineItems", "Line Items")}</span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="op-table">
              <thead>
                <tr>
                  <th>{t("common.description", "Description")}</th>
                  <th style={{ textAlign: "right" }}>{t("finance.qty", "Qty")}</th>
                  <th style={{ textAlign: "right" }}>{t("finance.unitPrice", "Unit Price")}</th>
                  <th style={{ textAlign: "right" }}>{t("finance.tax", "Tax %")}</th>
                  <th style={{ textAlign: "right" }}>{t("finance.total", "Total")}</th>
                </tr>
              </thead>
              <tbody>
                {(invoice.lines ?? []).map((line) => (
                  <tr key={line.id}>
                    <td>{line.description}</td>
                    <td style={{ textAlign: "right" }}>{line.quantity}</td>
                    <td style={{ textAlign: "right" }}>{fmt(line.unitPrice, currency)}</td>
                    <td style={{ textAlign: "right" }}>{line.taxRate != null ? `${line.taxRate}%` : "—"}</td>
                    <td style={{ textAlign: "right", fontWeight: 600 }}>{fmt(line.total, currency)}</td>
                  </tr>
                ))}
                {(!invoice.lines || invoice.lines.length === 0) && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: "center", color: "var(--op-muted)", padding: "2rem" }}>
                      {t("finance.noLineItems", "No line items")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {/* Totals */}
          <div style={{ padding: "1rem 1.25rem", borderTop: "1px solid var(--op-border)", display: "flex", flexDirection: "column", gap: "0.375rem", alignItems: "flex-end" }}>
            <div style={{ display: "flex", gap: "2rem", fontSize: "0.875rem" }}>
              <span style={{ color: "var(--op-muted)" }}>{t("finance.subtotal", "Subtotal")}</span>
              <span>{fmt(invoice.subtotal, currency)}</span>
            </div>
            <div style={{ display: "flex", gap: "2rem", fontSize: "0.875rem" }}>
              <span style={{ color: "var(--op-muted)" }}>{t("finance.tax", "Tax")}</span>
              <span>{fmt(invoice.taxAmount, currency)}</span>
            </div>
            <div style={{ display: "flex", gap: "2rem", fontSize: "1rem", fontWeight: 700, borderTop: "1px solid var(--op-border)", paddingTop: "0.375rem", marginTop: "0.25rem" }}>
              <span>{t("finance.total", "Total")}</span>
              <span>{fmt(invoice.total, currency)}</span>
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div className="op-section-card">
            <div className="op-section-card__header"><span className="op-section-card__title">{t("common.details", "Details")}</span></div>
            <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              {[
                { label: t("finance.invoiceNumber", "Invoice #"), value: invoice.invoiceNumber },
                { label: t("common.status", "Status"), value: invoice.status },
                { label: t("finance.issueDate", "Issue Date"), value: invoice.issueDate ? new Date(invoice.issueDate).toLocaleDateString() : "—" },
                { label: t("finance.dueDate", "Due Date"), value: invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : "—" },
                { label: t("finance.currency", "Currency"), value: currency },
                ...(invoice.customerName ? [{ label: t("finance.customer", "Customer"), value: invoice.customerName }] : []),
              ].map(({ label, value }) => (
                <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <span style={{ fontSize: "0.75rem", color: "var(--op-muted)", fontWeight: 500 }}>{label}</span>
                  <span style={{ fontSize: "0.75rem", color: "var(--op-text)", textAlign: "right", maxWidth: "60%", textTransform: "capitalize" }}>{value}</span>
                </div>
              ))}
            </div>
          </div>
          {invoice.notes && (
            <div className="op-section-card">
              <div className="op-section-card__header"><span className="op-section-card__title">{t("common.notes", "Notes")}</span></div>
              <div className="op-section-card__body">
                <p style={{ fontSize: "0.875rem", color: "var(--op-muted)", margin: 0, whiteSpace: "pre-wrap" }}>{invoice.notes}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function InvoicePaymentsTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data, isLoading } = useFinanceInvoicePayments(id ?? "") as {
    data: { payments: PaymentRecord[] } | undefined;
    isLoading: boolean;
  };

  const payments = data?.payments ?? [];

  return (
    <RelatedRecordList
      title={t("finance.payments", "Payments")}
      records={payments.map((p) => ({
        id: p.id,
        title: fmt(p.amount, p.currency),
        subtitle: `${p.method} · ${new Date(p.paidAt).toLocaleDateString()}${p.reference ? ` · Ref: ${p.reference}` : ""}`,
        status: p.status,
        href: `/finance/payments`,
      }))}
      isLoading={isLoading}
      emptyMessage={t("finance.noPayments", "No payments recorded for this invoice")}
    />
  );
}

export function InvoiceJournalTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data, isLoading } = useFinanceInvoiceJournal(id ?? "") as {
    data: { entries: JournalEntry[] } | undefined;
    isLoading: boolean;
  };

  const entries = data?.entries ?? [];

  if (isLoading) {
    return <div style={{ height: 200, background: "var(--op-bg)", borderRadius: 8 }} />;
  }

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("finance.journalEntries", "Journal Entries")}</span>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="op-table">
          <thead>
            <tr>
              <th>{t("finance.entryNumber", "Entry #")}</th>
              <th>{t("common.date", "Date")}</th>
              <th>{t("common.description", "Description")}</th>
              <th>{t("finance.account", "Account")}</th>
              <th style={{ textAlign: "right" }}>{t("finance.debit", "Debit")}</th>
              <th style={{ textAlign: "right" }}>{t("finance.credit", "Credit")}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id}>
                <td style={{ fontFamily: "monospace", fontSize: "0.8rem" }}>{entry.entryNumber}</td>
                <td>{new Date(entry.date).toLocaleDateString()}</td>
                <td>{entry.description}</td>
                <td>{entry.account}</td>
                <td style={{ textAlign: "right" }}>{entry.debit > 0 ? fmt(entry.debit) : "—"}</td>
                <td style={{ textAlign: "right" }}>{entry.credit > 0 ? fmt(entry.credit) : "—"}</td>
              </tr>
            ))}
            {entries.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", color: "var(--op-muted)", padding: "2rem" }}>
                  {t("finance.noJournalEntries", "No journal entries for this invoice")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function InvoiceActivityTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data, isLoading } = useFinanceInvoiceTimeline(id ?? "") as {
    data: { events: TimelineEvent[] } | undefined;
    isLoading: boolean;
  };

  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <ActivityTimeline
        events={data?.events ?? []}
        isLoading={isLoading}
        emptyMessage={t("finance.noInvoiceActivity", "No activity recorded for this invoice yet")}
      />
    </div>
  );
}

// ─── InvoiceDetail shell ──────────────────────────────────────────────────────

export default function InvoiceDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: invoice, isLoading, refetch } = useFinanceInvoice(id ?? "") as {
    data: Invoice | undefined;
    isLoading: boolean;
    refetch: () => void;
  };

  useCollabStream("invoice", id ?? "", {
    enabled: !!id,
    onEvent: (e) => { if (e.type === "update") void refetch(); },
  });

  const {
    save: _saveInvoice,
    conflict: invoiceConflict,
    resolveConflict: resolveInvoiceConflict,
    dismissConflict: dismissInvoiceConflict,
  } = useOptimisticSave<Record<string, unknown>, Record<string, unknown>>({
    mutationFn: (variables) =>
      customFetch<Record<string, unknown>>(`/api/finance/customer-invoices/${id}`, {
        method: "PATCH",
        body: JSON.stringify(variables),
      }),
    onSuccess: () => void refetch(),
  });

  if (isLoading) {
    return (
      <div className="op-page">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[40, 100, 48, 300].map((h, i) => (
            <div key={i} style={{ height: h, background: "var(--op-bg)", borderRadius: 8 }} />
          ))}
        </div>
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="op-page">
        <div className="op-alert op-alert--danger">{t("finance.invoiceNotFound", "Invoice not found")}</div>
      </div>
    );
  }

  const base = `/finance/invoices/${id}`;
  const statusColor = STATUS_COLOR_MAP[invoice.status ?? "draft"] ?? "gray";

  const tabs = [
    { id: "overview",  label: t("common.overview", "Overview"),  href: `${base}/overview` },
    { id: "payments",  label: t("finance.payments", "Payments"), href: `${base}/payments` },
    { id: "journal",   label: t("finance.journal", "Journal"),   href: `${base}/journal` },
    { id: "activity",  label: t("common.activity", "Activity"),  href: `${base}/activity` },
  ];

  return (
    <>
      {invoiceConflict && (
        <ConflictResolutionModal
          isOpen={true}
          serverVersion={invoiceConflict.serverVersion}
          clientVersion={invoiceConflict.clientVersion}
          onResolve={(resolved) => void resolveInvoiceConflict(resolved)}
          onClose={dismissInvoiceConflict}
        />
      )}
      <RecordDetailShell
        breadcrumbs={[
          { label: t("nav.finance", "Finance"), href: "/finance" },
          { label: t("finance.invoices", "Invoices"), href: "/finance/receivable" },
          { label: invoice.invoiceNumber, href: base },
        ]}
        title={invoice.invoiceNumber}
        subtitle={invoice.customerName}
        status={{ label: invoice.status ?? "draft", color: statusColor }}
        actions={[
          { label: t("finance.recordPayment", "Record Payment"), onClick: () => navigate(`/finance/payments`), variant: "primary" },
          { label: t("common.print", "Print"), onClick: () => window.print(), variant: "secondary" },
        ]}
        tabs={tabs}
      >
        <Outlet />
      </RecordDetailShell>
    </>
  );
}

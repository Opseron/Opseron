import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

type PortalTab = "Purchase Orders" | "Invoices" | "RFQs";
const TABS: PortalTab[] = ["Purchase Orders", "Invoices", "RFQs"];

const PO_STATUS_MAP: Record<string, { badge: string; dot: string }> = {
  draft:              { badge: "op-badge--gray",   dot: "var(--op-muted)" },
  sent:               { badge: "op-badge--info",   dot: "var(--op-accent)" },
  acknowledged:       { badge: "op-badge--warning", dot: "var(--op-warning)" },
  partially_received: { badge: "op-badge--purple",  dot: "var(--op-chart-3)" },
  received:           { badge: "op-badge--success", dot: "var(--op-success)" },
  cancelled:          { badge: "op-badge--danger",  dot: "var(--op-danger)" },
};

const RFQ_STATUS_MAP: Record<string, { badge: string; dot: string }> = {
  draft:     { badge: "op-badge--gray",   dot: "var(--op-muted)" },
  sent:      { badge: "op-badge--info",   dot: "var(--op-accent)" },
  closed:    { badge: "op-badge--warning", dot: "var(--op-warning)" },
  awarded:   { badge: "op-badge--success", dot: "var(--op-success)" },
  cancelled: { badge: "op-badge--danger",  dot: "var(--op-danger)" },
};

const INVOICE_STATUS_MAP: Record<string, { badge: string; dot: string }> = {
  paid:      { badge: "op-badge--success", dot: "var(--op-success)" },
  overdue:   { badge: "op-badge--danger",  dot: "var(--op-danger)" },
  pending:   { badge: "op-badge--info",   dot: "var(--op-accent)" },
  draft:     { badge: "op-badge--gray",   dot: "var(--op-muted)" },
};

function StatusBadge({ status, styleMap }: { status: string; styleMap: Record<string, { badge: string; dot: string }> }) {
  const s = styleMap[status] ?? styleMap.draft ?? { badge: "op-badge--gray", dot: "var(--op-muted)" };
  return (
    <span className={`op-inline op-inline--align-center op-badge ${s.badge}`} style={{ gap: "var(--op-space-1)" }}>
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: s.dot, flexShrink: 0 }} />
      {status.replace(/_/g, " ")}
    </span>
  );
}

interface PurchaseOrder {
  id: string; poNumber: string; status: string; total: string; currency: string; createdAt: string;
}
interface Invoice {
  id: string; invoiceNumber?: string; status: string; total?: string; currency?: string; dueDate?: string;
}
interface RFQ {
  id: string; rfqNumber: string; title: string; status: string; responseDeadline?: string;
}

export default function VendorPortal() {
  const { t } = useTranslation();
  const { tenantSlug } = useParams<{ tenantSlug?: string }>();
  const [tab, setTab] = useState<PortalTab>("Purchase Orders");

  const vendorId = new URLSearchParams(window.location.search).get("vendorId");

  const toArray = <T,>(v: unknown): T[] => Array.isArray(v) ? v as T[] : [];

  const { data: pos = [], isLoading: posLoading } = useQuery<PurchaseOrder[]>({
    queryKey: ["portal-pos", vendorId],
    queryFn: () => api.get("/api/procurement/purchase-orders", { params: vendorId ? { vendorId } : {} }).then(r => toArray(r.data)),
    enabled: tab === "Purchase Orders",
  });

  const { data: invoices = [], isLoading: invoicesLoading } = useQuery<Invoice[]>({
    queryKey: ["portal-invoices", vendorId],
    queryFn: () => api.get("/api/finance/vendor-invoices", { params: vendorId ? { vendorId } : {} }).then(r => toArray(r.data)),
    enabled: tab === "Invoices",
  });

  const { data: rfqs = [], isLoading: rfqsLoading } = useQuery<RFQ[]>({
    queryKey: ["portal-rfqs", vendorId],
    queryFn: () => api.get("/api/procurement/rfq", { params: vendorId ? { vendorId } : {} }).then(r => toArray(r.data)),
    enabled: tab === "RFQs",
  });

  const isLoading = posLoading || invoicesLoading || rfqsLoading;

  return (
    <div className="op-page">
      {/* Page header */}
      <div className="op-page-header">
        <div className="op-page-header__row">
          <div className="op-page-header__left">
            <div className="op-w-11 op-h-11 op-rounded-lg op-bg-accent-lt op-inline op-inline--align-center op-inline--justify-center">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M20 6h-2.18c.07-.44.18-.88.18-1.35C18 2.53 15.47 0 12.35 0c-1.7 0-3.21.78-4.22 2l-1.13 1.35L5.87 2C4.86.78 3.35 0 1.65 0H0v2h1.65c1.07 0 2.04.5 2.68 1.35L6.5 5.5 4.33 8.15C3.69 8.99 2.72 9.5 1.65 9.5H0v2h1.65c1.7 0 3.21-.78 4.22-2l1.13-1.35 1.13 1.35c1.01 1.22 2.52 2 4.22 2 3.12 0 5.65-2.53 5.65-5.65 0-.47-.11-.91-.18-1.35H20V6z" fill="var(--op-accent)"/>
              </svg>
            </div>
            <div>
              <h1 className="op-page-header__title">{t("vendors.portal", "Vendor Portal")}</h1>
              <p className="op-page-header__sub">{tenantSlug ? `${t("vendors.tenant", "Tenant")}: ${tenantSlug}` : t("vendors.portalSubtitle", "Purchase orders, invoices, and RFQs")}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="op-inline op-inline--gap-xs op-bg-base op-rounded-md op-p-xs" style={{ width: "fit-content" }} role="tablist">
        {TABS.map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            role="tab"
            aria-selected={tab === t}
            className={`op-btn op-btn--sm ${tab === t ? "op-btn--secondary" : "op-btn--ghost"}`}
            style={{ boxShadow: tab === t ? "0 1px 3px rgba(0,0,0,0.08)" : "none" }}
          >
            {t}
          </button>
        ))}
      </div>

      {isLoading && (
        <div className="op-stack op-stack--gap-sm op-mt-md">
          {[1,2,3].map(i => (
            <div key={i} className="op-skeleton" style={{ height: 56, borderRadius: "var(--op-radius-xl)", border: "1px solid var(--op-border)", background: "var(--op-surface)" }} />
          ))}
        </div>
      )}

      {/* Purchase Orders */}
      {tab === "Purchase Orders" && !posLoading && (
        <div className="op-card">
          {pos.length === 0 ? (
            <div className="op-card--pad-lg op-text-center op-text-muted">{t("vendors.noPurchaseOrders", "No purchase orders found.")}</div>
          ) : (
            <>
              <div className="op-grid--4 op-px-lg op-py-md op-border-b op-bg-base">
                {[t("vendors.poNumber", "PO Number"), t("common.status", "Status"), t("common.total", "Total"), t("common.date", "Date")].map(h => (
                  <div key={h} className="op-text-xs op-font-semibold op-text-muted op-uppercase" style={{ letterSpacing: "0.05em" }}>{h}</div>
                ))}
              </div>
              {pos.map(po => (
                <div key={po.id} className="op-grid--4 op-px-lg op-py-md op-border-b op-last:op-border-0" style={{ alignItems: "center" }}>
                  <span className="op-font-mono op-text-sm op-text-secondary">{po.poNumber}</span>
                  <StatusBadge status={po.status} styleMap={PO_STATUS_MAP} />
                  <span className="op-font-semibold op-text-sm">{po.currency} {parseFloat(po.total).toLocaleString()}</span>
                  <span className="op-text-sm op-text-muted">{new Date(po.createdAt).toLocaleDateString()}</span>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* Invoices */}
      {tab === "Invoices" && !invoicesLoading && (
        <div className="op-card">
          {invoices.length === 0 ? (
            <div className="op-card--pad-lg op-text-center op-text-muted">{t("vendors.noInvoices", "No invoices found.")}</div>
          ) : (
            <>
              <div className="op-grid--4 op-px-lg op-py-md op-border-b op-bg-base">
                {[t("vendors.invoiceNumber", "Invoice #"), t("common.status", "Status"), t("common.total", "Total"), t("vendors.dueDate", "Due Date")].map(h => (
                  <div key={h} className="op-text-xs op-font-semibold op-text-muted op-uppercase" style={{ letterSpacing: "0.05em" }}>{h}</div>
                ))}
              </div>
              {invoices.map(inv => {
                const isOverdue = inv.dueDate && new Date(inv.dueDate) < new Date() && inv.status !== "paid";
                const statusKey = isOverdue ? "overdue" : inv.status;
                const s = INVOICE_STATUS_MAP[statusKey] ?? INVOICE_STATUS_MAP.pending;
                return (
                  <div key={inv.id} className="op-grid--4 op-px-lg op-py-md op-border-b op-last:op-border-0" style={{ alignItems: "center" }}>
                    <span className="op-font-mono op-text-sm op-text-secondary">{inv.invoiceNumber ?? "—"}</span>
                    <span className={`op-inline op-inline--align-center op-badge ${s.badge}`} style={{ gap: "var(--op-space-1)" }}>
                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: s.dot, flexShrink: 0 }} />
                      {inv.status}
                    </span>
                    <span className="op-font-semibold op-text-sm">{inv.currency ?? "USD"} {inv.total ? parseFloat(inv.total).toLocaleString() : "—"}</span>
                    <span className="op-text-sm" style={{ color: isOverdue ? "var(--op-danger)" : "var(--op-muted)", fontWeight: isOverdue ? 600 : 400 }}>
                      {inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : "—"}
                    </span>
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}

      {/* RFQs */}
      {tab === "RFQs" && !rfqsLoading && (
        <div className="op-card">
          {rfqs.length === 0 ? (
            <div className="op-card--pad-lg op-text-center op-text-muted">{t("vendors.noRfqs", "No RFQs found.")}</div>
          ) : (
            <>
              <div className="op-px-lg op-py-md op-border-b op-bg-base" style={{ display: "grid", gridTemplateColumns: "1fr 2fr 1fr 1fr", gap: "0.75rem" }}>
                {[t("vendors.rfqNumber", "RFQ #"), t("common.title", "Title"), t("common.status", "Status"), t("vendors.rfqDeadline", "Deadline")].map(h => (
                  <div key={h} className="op-text-xs op-font-semibold op-text-muted op-uppercase" style={{ letterSpacing: "0.05em" }}>{h}</div>
                ))}
              </div>
              {rfqs.map(rfq => (
                <div key={rfq.id} className="op-px-lg op-py-md op-border-b op-last:op-border-0" style={{ display: "grid", gridTemplateColumns: "1fr 2fr 1fr 1fr", gap: "0.75rem", alignItems: "center" }}>
                  <span className="op-font-mono op-text-sm op-text-secondary">{rfq.rfqNumber}</span>
                  <span className="op-font-semibold op-text-sm">{rfq.title}</span>
                  <StatusBadge status={rfq.status} styleMap={RFQ_STATUS_MAP} />
                  <span className="op-text-sm op-text-muted">
                    {rfq.responseDeadline ? new Date(rfq.responseDeadline).toLocaleDateString() : "—"}
                  </span>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
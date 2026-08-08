import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  customFetch,
  useCommerceOrder,
  useUpdateCommerceOrder,
  useConfirmCommerceOrder,
  useCancelCommerceOrder,
  useCommerceOrderInvoices,
  useCommerceOrderShipments,
  useCommerceOrderReturns,
  useCommerceOrderActivity,
  commerceOrdersKeys,
} from "@workspace/api-client-react";
import type { SalesOrder, CommerceInvoice } from "@workspace/api-client-react";
import { QueryStaleBanner } from "@shared/components/QueryStaleBanner";
import { useCollabStream } from "@shared/hooks/useCollabStream";
import { ConflictResolutionModal } from "@shared/components/ConflictResolutionModal";
import { useOptimisticSave } from "@shared/hooks/useOptimisticSave";
import { RecordDetailShell } from "@shared/components/RecordDetailShell";
import { RelatedRecordList } from "@shared/components/RelatedRecordList";
import { ActivityTimeline } from "@shared/components/ActivityTimeline";
import type { TimelineEvent } from "@shared/components/ActivityTimeline";
import { CrossModuleLink } from "@shared/components/CrossModuleLink";
import { Check } from "lucide-react";

// ─── Status helpers ───────────────────────────────────────────────────────────

const STATUS_COLOR_MAP: Record<string, "green" | "yellow" | "red" | "blue" | "gray"> = {
  draft:             "gray",
  confirmed:         "blue",
  in_fulfillment:    "blue",
  partially_shipped: "yellow",
  shipped:           "yellow",
  delivered:         "green",
  cancelled:         "red",
};

const STATUS_STEPS = [
  "draft",
  "confirmed",
  "in_fulfillment",
  "partially_shipped",
  "shipped",
  "delivered",
];

// ─── Status timeline ──────────────────────────────────────────────────────────

function StatusTimeline({ currentStatus }: { currentStatus: string }) {
  const { t } = useTranslation();
  if (currentStatus === "cancelled") {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", padding: "var(--op-space-3) 0" }}>
        <span className="op-badge op-badge--danger">{t("status.cancelled", "Cancelled")}</span>
      </div>
    );
  }
  const currentIdx = STATUS_STEPS.indexOf(currentStatus);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 0, overflowX: "auto", padding: "var(--op-space-2) 0" }}>
      {STATUS_STEPS.map((step, idx) => {
        const done    = idx < currentIdx;
        const active  = idx === currentIdx;
        const pending = idx > currentIdx;
        return (
          <React.Fragment key={step}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", minWidth: "80px" }}>
              <div style={{
                width: 28, height: 28, borderRadius: "50%",
                display: "flex", alignItems: "center", justifyContent: "center",
                background: done ? "var(--op-success)" : active ? "var(--op-accent)" : "var(--op-border)",
                color: done || active ? "#fff" : "var(--op-muted)",
                fontWeight: 700, fontSize: "0.75rem", flexShrink: 0,
              }}>
                {done ? <Check size={14} /> : idx + 1}
              </div>
              <span style={{
                fontSize: "0.65rem", marginTop: 4,
                color: pending ? "var(--op-muted)" : "var(--op-text)",
                fontWeight: active ? 700 : 400, textAlign: "center", whiteSpace: "nowrap",
              }}>
                {step.replace(/_/g, " ")}
              </span>
            </div>
            {idx < STATUS_STEPS.length - 1 && (
              <div style={{
                flex: 1, height: 2,
                background: done ? "var(--op-success)" : "var(--op-border)",
                minWidth: 16, marginBottom: 20,
              }} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Tab: Overview ────────────────────────────────────────────────────────────

export function OrderOverviewTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const [newStatus, setNewStatus] = useState("");

  const { data: order, isLoading, dataUpdatedAt, refetch, isFetching } = useCommerceOrder(id ?? "") as {
    data: SalesOrder | undefined;
    isLoading: boolean;
    dataUpdatedAt: number;
    refetch: () => void;
    isFetching: boolean;
  };

  useCollabStream("order", id ?? "", {
    enabled: !!id,
    onEvent: (e) => {
      if (e.type === "update") qc.invalidateQueries({ queryKey: commerceOrdersKeys.detail(id ?? "") });
    },
  });

  const updateStatus = useUpdateCommerceOrder({
    onSuccess: () => { qc.invalidateQueries({ queryKey: commerceOrdersKeys.detail(id ?? "") }); setNewStatus(""); },
  });

  const confirmOrder = useConfirmCommerceOrder({
    onSuccess: () => qc.invalidateQueries({ queryKey: commerceOrdersKeys.detail(id ?? "") }),
  });

  const cancelOrder = useCancelCommerceOrder({
    onSuccess: () => qc.invalidateQueries({ queryKey: commerceOrdersKeys.detail(id ?? "") }),
  });

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;
  if (!order) return <div className="op-alert op-alert--danger">{t("commerce.orderNotFound", "Order not found.")}</div>;
  const autoProjectId = (order as SalesOrder & { autoProjectId?: string }).autoProjectId;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-6)" }}>
      <QueryStaleBanner dataUpdatedAt={dataUpdatedAt} onRefresh={refetch} isFetching={isFetching} />

      {/* Status timeline */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">{t("commerce.orderStatus", "Order Status")}</h3>
          {order.status !== "cancelled" && order.status !== "delivered" && (
            <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
              <select
                className="op-select"
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
              >
                <option value="">{t("commerce.advanceStatus", "Advance status…")}</option>
                {["confirmed", "in_fulfillment", "partially_shipped", "shipped", "delivered"]
                  .filter((s) => s !== order.status)
                  .map((s) => (
                    <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
                  ))}
              </select>
              {newStatus && (
                <button
                  className="op-btn op-btn--primary op-btn--sm"
                  disabled={updateStatus.isPending}
                  onClick={() => updateStatus.mutate({ id: id ?? "", status: newStatus })}
                >
                  {t("actions.apply", "Apply")}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="op-section-card__body">
          <StatusTimeline currentStatus={order.status} />
        </div>
      </div>

      {/* Order info */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">{t("commerce.orderInfo", "Order Info")}</h3>
          <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
            {order.status === "draft" && (
              <button
                className="op-btn op-btn--primary op-btn--sm"
                disabled={confirmOrder.isPending}
                onClick={() => confirmOrder.mutate(id ?? "")}
              >
                {t("actions.confirm", "Confirm Order")}
              </button>
            )}
            {(order.status === "draft" || order.status === "confirmed") && (
              <button
                className="op-btn op-btn--destructive op-btn--sm"
                disabled={cancelOrder.isPending}
                onClick={() => {
                  if (confirm(t("commerce.confirmCancel", "Cancel this order?"))) cancelOrder.mutate({ id: id ?? "", reason: "Cancelled by user" });
                }}
              >
                {t("actions.cancel", "Cancel")}
              </button>
            )}
          </div>
        </div>
        <div className="op-section-card__body">
          {[
            [t("common.company", "Customer"), order.customerId ?? "—"],
            [t("common.currency", "Currency"), order.currency],
            [t("common.amount", "Total"), order.total != null
              ? Number(order.total).toLocaleString("en-US", { style: "currency", currency: order.currency || "USD" })
              : "—"],
            [t("common.createdAt", "Created"), new Date(order.createdAt).toLocaleString()],
          ].map(([label, value]) => (
            <div key={label} style={{
              display: "flex", justifyContent: "space-between",
              padding: "var(--op-space-2) 0", borderBottom: "1px solid var(--op-border)",
            }}>
              <span style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>{label}</span>
              <span style={{ fontWeight: 500 }}>{value}</span>
            </div>
          ))}
          {autoProjectId && (
            <div style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "var(--op-space-2) 0", borderBottom: "1px solid var(--op-border)",
            }}>
              <span style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>
                {t("commerce.autoProject", "Auto-Provisioned Project")}
              </span>
              <CrossModuleLink
                module="project"
                id={autoProjectId}
                label={t("commerce.viewProject", "View Project")}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Line Items ──────────────────────────────────────────────────────────

export function OrderLineItemsTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data: order, isLoading } = useCommerceOrder(id ?? "") as {
    data: SalesOrder | undefined;
    isLoading: boolean;
  };

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;
  if (!order) return null;

  const lineItems = (order as unknown as Record<string, unknown>)["lineItems"] as
    | Array<Record<string, unknown>>
    | undefined;

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <h3 className="op-section-card__title">{t("commerce.lineItems", "Line Items")}</h3>
      </div>
      <div className="op-section-card__body">
        {!lineItems || lineItems.length === 0 ? (
          <p style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>
            {t("commerce.noLineItems", "No line items on this order.")}
          </p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
            <thead>
              <tr style={{ borderBottom: "2px solid var(--op-border)" }}>
                {[
                  t("common.description", "Description"),
                  t("catalog.sku", "SKU"),
                  t("common.quantity", "Qty"),
                  t("commerce.unitPrice", "Unit Price"),
                  t("commerce.lineTotal", "Line Total"),
                ].map((h) => (
                  <th key={h} style={{ textAlign: h === "Description" || h === "SKU" ? "left" : "right", padding: "var(--op-space-2)", color: "var(--op-muted)", fontWeight: 500 }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lineItems.map((line, idx) => {
                const qty       = Number(line["quantity"] ?? 0);
                const unitPrice = Number(line["unitPrice"] ?? 0);
                const lineTotal = qty * unitPrice;
                const skuId     = String(line["skuId"] ?? "");
                return (
                  <tr key={idx} style={{ borderBottom: "1px solid var(--op-border)" }}>
                    <td style={{ padding: "var(--op-space-2)" }}>{String(line["description"] ?? "—")}</td>
                    <td style={{ padding: "var(--op-space-2)" }}>
                      {skuId ? (
                        <CrossModuleLink module="catalog-sku" id={skuId} label={skuId.slice(0, 8)} />
                      ) : (
                        <code style={{ fontSize: "0.75rem" }}>—</code>
                      )}
                    </td>
                    <td style={{ padding: "var(--op-space-2)", textAlign: "right" }}>{qty}</td>
                    <td style={{ padding: "var(--op-space-2)", textAlign: "right" }}>
                      {unitPrice.toLocaleString("en-US", { style: "currency", currency: order.currency || "USD" })}
                    </td>
                    <td style={{ padding: "var(--op-space-2)", textAlign: "right", fontWeight: 500 }}>
                      {lineTotal.toLocaleString("en-US", { style: "currency", currency: order.currency || "USD" })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {order.total != null && (
              <tfoot>
                <tr style={{ borderTop: "2px solid var(--op-border)" }}>
                  <td colSpan={4} style={{ padding: "var(--op-space-2)", textAlign: "right", fontWeight: 600 }}>
                    {t("common.total", "Total")}
                  </td>
                  <td style={{ padding: "var(--op-space-2)", textAlign: "right", fontWeight: 700 }}>
                    {Number(order.total).toLocaleString("en-US", { style: "currency", currency: order.currency || "USD" })}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        )}
      </div>
    </div>
  );
}

// ─── Tab: Invoices ────────────────────────────────────────────────────────────

export function OrderInvoicesTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data: invoices, isLoading } = useCommerceOrderInvoices(id ?? "") as {
    data: CommerceInvoice[] | undefined;
    isLoading: boolean;
  };

  const records = (invoices ?? []).map((inv) => ({
    id: inv.id,
    title: `Invoice #${inv.invoiceNumber}`,
    subtitle: new Date(inv.dueDate).toLocaleDateString(),
    status: inv.status,
    href: `/finance/invoices/${inv.id}/overview`,
  }));

  return (
    <RelatedRecordList
      title={t("commerce.linkedInvoices", "Linked Invoices")}
      records={records}
      isLoading={isLoading}
      emptyMessage={t("commerce.noInvoices", "No invoices linked to this order.")}
    />
  );
}

// ─── Tab: Shipments ───────────────────────────────────────────────────────────

export function OrderShipmentsTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data, isLoading } = useCommerceOrderShipments(id ?? "") as {
    data: Array<Record<string, unknown>> | undefined;
    isLoading: boolean;
  };

  const records = (data ?? []).map((s) => ({
    id: String(s["id"] ?? ""),
    title: `Shipment ${String(s["trackingNumber"] ?? s["id"] ?? "").slice(0, 12)}`,
    subtitle: String(s["carrier"] ?? ""),
    status: String(s["status"] ?? ""),
    href: `/procurement/shipments/${String(s["id"] ?? "")}`,
  }));

  return (
    <RelatedRecordList
      title={t("commerce.shipments", "Shipments")}
      records={records}
      isLoading={isLoading}
      emptyMessage={t("commerce.noShipments", "No shipments for this order.")}
    />
  );
}

// ─── Tab: Returns ─────────────────────────────────────────────────────────────

export function OrderReturnsTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data, isLoading } = useCommerceOrderReturns(id ?? "") as {
    data: Array<Record<string, unknown>> | undefined;
    isLoading: boolean;
  };

  const records = (data ?? []).map((r) => ({
    id: String(r["id"] ?? ""),
    title: `Return #${String(r["id"] ?? "").slice(0, 8)}`,
    subtitle: String(r["reason"] ?? ""),
    status: String(r["status"] ?? ""),
    href: `/commerce/return-orders`,
  }));

  return (
    <RelatedRecordList
      title={t("commerce.returns", "Returns")}
      records={records}
      isLoading={isLoading}
      emptyMessage={t("commerce.noReturns", "No returns for this order.")}
    />
  );
}

// ─── Tab: Activity ────────────────────────────────────────────────────────────

export function OrderActivityTab() {
  const { id } = useParams<{ id: string }>();

  const { data: events = [], isLoading } = useCommerceOrderActivity(id ?? "") as {
    data: TimelineEvent[];
    isLoading: boolean;
  };

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;

  return <ActivityTimeline events={events} />;
}

// ─── Shell ────────────────────────────────────────────────────────────────────

export default function OrderDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: order, isLoading, refetch } = useCommerceOrder(id ?? "") as {
    data: SalesOrder | undefined;
    isLoading: boolean;
    refetch: () => void;
  };

  const {
    save: _saveOrder,
    conflict: orderConflict,
    resolveConflict: resolveOrderConflict,
    dismissConflict: dismissOrderConflict,
  } = useOptimisticSave<Record<string, unknown>, Record<string, unknown>>({
    mutationFn: (variables) =>
      customFetch<Record<string, unknown>>(`/api/commerce/orders/${id}`, {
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

  if (!order) return <div className="op-alert op-alert--danger">{t("commerce.orderNotFound", "Order not found.")}</div>;

  const base = `/commerce/orders/${id}`;
  const statusColor = STATUS_COLOR_MAP[order.status] ?? "gray";

  const tabs = [
    { id: "overview",    label: t("common.overview", "Overview"),         href: `${base}/overview` },
    { id: "line-items",  label: t("commerce.lineItems", "Line Items"),     href: `${base}/line-items` },
    { id: "invoices",    label: t("commerce.invoices", "Invoices"),        href: `${base}/invoices` },
    { id: "shipments",   label: t("commerce.shipments", "Shipments"),      href: `${base}/shipments` },
    { id: "returns",     label: t("commerce.returns", "Returns"),          href: `${base}/returns` },
    { id: "activity",    label: t("common.activity", "Activity"),          href: `${base}/activity` },
  ];

  return (
    <>
      {orderConflict && (
        <ConflictResolutionModal
          isOpen={true}
          serverVersion={orderConflict.serverVersion}
          clientVersion={orderConflict.clientVersion}
          onResolve={(resolved) => void resolveOrderConflict(resolved)}
          onClose={dismissOrderConflict}
        />
      )}
      <RecordDetailShell
        breadcrumbs={[
          { label: t("nav.commerce", "Commerce"), href: "/commerce" },
          { label: t("commerce.orders", "Orders"), href: "/commerce/orders" },
          { label: `Order #${order.id.slice(0, 8)}`, href: base },
        ]}
        title={`${t("commerce.orderDetail", "Sales Order")} #${order.id.slice(0, 8)}`}
        subtitle={order.customerId ?? ""}
        status={{ label: order.status.replace(/_/g, " "), color: statusColor }}
        actions={[
          { label: t("actions.back", "Back"), onClick: () => navigate("/commerce/orders"), variant: "secondary" },
        ]}
        tabs={tabs}
      >
        <Outlet />
      </RecordDetailShell>
    </>
  );
}


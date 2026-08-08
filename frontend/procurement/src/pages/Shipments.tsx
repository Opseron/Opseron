import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListShipments,
  getListShipmentsQueryKey,
  useCreateShipment,
  useUpdateShipment,
} from "@workspace/api-client-react";
import type { Shipment } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { useTranslation } from "react-i18next";

const STATUS_BADGE: Record<string, string> = {
  pending:           "op-badge--neutral",
  picked_up:         "op-badge--info",
  in_transit:        "op-badge--info",
  out_for_delivery:  "op-badge--warning",
  delivered:         "op-badge--success",
  failed_delivery:   "op-badge--danger",
  returned:          "op-badge--danger",
};

const EMPTY_FORM = {
  orderId: "",
  orderType: "sales_order" as const,
  carrier: "",
  trackingNumber: "",
  originAddress: "",
  destinationAddress: "",
  estimatedDelivery: "",
};

export default function Shipments() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: shipments, isLoading } = useListShipments();
  const createShipment = useCreateShipment({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListShipmentsQueryKey() }) },
  });
  const updateShipment = useUpdateShipment({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListShipmentsQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const columns: Column<Shipment>[] = [
    { key: "trackingNumber", header: t("procurement.trackingNumber", "Tracking #"), width: "150px" },
    { key: "carrier",        header: t("procurement.carrier", "Carrier"),           width: "110px" },
    { key: "orderId",        header: t("procurement.orderRef", "Order Ref"),        render: (v) => <span className="op-text-muted op-text-xs">{String(v).slice(0, 8)}…</span> },
    { key: "orderType",      header: t("common.type", "Type"),                      width: "120px", render: (v) => <span className="op-badge op-badge--neutral">{String(v ?? "").replace(/_/g, " ")}</span> },
    {
      key: "estimatedDelivery",
      header: t("procurement.estDelivery", "Est. Delivery"),
      width: "120px",
      render: (v) => v ? new Date(v as string).toLocaleDateString() : "—",
    },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "150px",
      render: (v) => {
        const s = v as string;
        return <span className={`op-badge ${STATUS_BADGE[s] ?? "op-badge--neutral"}`}>{String(s ?? "").replace(/_/g, " ")}</span>;
      },
    },
    {
      key: "id",
      header: t("table.actions", "Actions"),
      width: "140px",
      render: (_, row) => {
        const nextStatus: Record<string, string> = {
          pending:          "picked_up",
          picked_up:        "in_transit",
          in_transit:       "out_for_delivery",
          out_for_delivery: "delivered",
        };
        const next = nextStatus[row.status as string];
        if (!next) return null;
        return (
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => updateShipment.mutate({ id: row.id, data: { status: next as Shipment["status"] } })}
            disabled={updateShipment.isPending}
          >
            → {next.replace(/_/g, " ")}
          </button>
        );
      },
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createShipment.mutate(
      { data: { ...form, estimatedDelivery: form.estimatedDelivery || undefined } },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("procurement.shipments", "Shipments")}</h1>
          <p className="op-page-subtitle">{t("procurement.shipmentsSubtitle", "Track shipment status and delivery progress")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ {t("procurement.newShipment", "New Shipment")}</button>
        </div>
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title">{t("procurement.allShipments", "All Shipments")}</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div className="op-form-grid op-grid--3">
            <div className="op-form-field">
              <label className="op-form-field__label">{t("procurement.orderRef", "Order Reference")}</label>
              <input className="op-input" value={form.orderId} onChange={e => setForm(f => ({ ...f, orderId: e.target.value }))} required placeholder={t("procurement.orderRefPlaceholder", "e.g. PO-2024-001")} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.type", "Order Type")}</label>
              <select className="op-select" value={form.orderType} onChange={e => setForm(f => ({ ...f, orderType: e.target.value as typeof form.orderType }))}>
                <option value="sales_order">{t("procurement.salesOrder", "Sales Order")}</option>
                <option value="purchase_order">{t("procurement.purchaseOrders", "Purchase Order")}</option>
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("procurement.carrier", "Carrier")}</label>
              <input className="op-input" value={form.carrier} onChange={e => setForm(f => ({ ...f, carrier: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("procurement.trackingNumber", "Tracking Number")}</label>
              <input className="op-input" value={form.trackingNumber} onChange={e => setForm(f => ({ ...f, trackingNumber: e.target.value }))} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("procurement.originAddress", "Origin Address")}</label>
              <input className="op-input" value={form.originAddress} onChange={e => setForm(f => ({ ...f, originAddress: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("procurement.destinationAddress", "Destination Address")}</label>
              <input className="op-input" value={form.destinationAddress} onChange={e => setForm(f => ({ ...f, destinationAddress: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("procurement.estDelivery", "Est. Delivery")}</label>
              <input className="op-input" type="date" value={form.estimatedDelivery} onChange={e => setForm(f => ({ ...f, estimatedDelivery: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createShipment.isPending}>
              {createShipment.isPending ? t("actions.saving", "Creating…") : t("actions.create", "Create")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}

      <DataTable<Shipment>
        columns={columns}
        data={Array.isArray(shipments) ? shipments as Shipment[] : []}
        loading={isLoading}
        emptyMessage={t("procurement.noShipments", "No shipments found.")}
      />
    </div>
  );
}


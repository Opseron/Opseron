import React, { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { useListPurchaseOrders, getListPurchaseOrdersQueryKey, useCreatePurchaseOrder } from "@workspace/api-client-react";
import type { PurchaseOrder } from "@workspace/api-client-react";
import { FileText } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import api from "@shared/lib/apiClient";

const STATUS_BADGE: Record<string, string> = { draft: "op-badge--neutral", sent: "op-badge--info", acknowledged: "op-badge--info", partially_received: "op-badge--warning", received: "op-badge--success", cancelled: "op-badge--danger" };
const EMPTY_FORM = { vendorId: "", deliveryAddress: "", paymentTerms: "net_30", currency: "USD" };

export default function PurchaseOrdersList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: orders, isLoading } = useListPurchaseOrders();
  const createOrder = useCreatePurchaseOrder({ mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListPurchaseOrdersQueryKey() }) } });
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const { data: vendors = [] } = useQuery<{ id: string; name: string }[]>({ queryKey: ["vendors-list"], queryFn: () => api.get("/api/procurement/vendors").then(r => r.data), staleTime: 60_000 });

  React.useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    setShowForm(true);
    const next = new URLSearchParams(searchParams);
    next.delete("new");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const list: PurchaseOrder[] = Array.isArray(orders) ? orders as PurchaseOrder[] : [];
  const openCount = list.filter((o: PurchaseOrder) => o.status === "sent" || o.status === "acknowledged").length;
  const totalValue = list.reduce((s: number, o: PurchaseOrder) => s + Number(o.total ?? 0), 0);

  const columns: Column<PurchaseOrder>[] = [
    { key: "poNumber", header: t("procurement.poNumber", "PO #"), width: "130px" },
    { key: "vendorId", header: t("procurement.vendor", "Vendor"), render: (v) => { const vendor = vendors.find(vd => vd.id === String(v)); return vendor ? vendor.name : <span className="stat-sublabel">{String(v).slice(0, 8)}…</span>; } },
    { key: "total", header: t("common.total", "Total"), width: "120px", render: (v, row) => `${row.currency} ${Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}` },
    { key: "status", header: t("common.status", "Status"), width: "150px", render: (v) => { const s = v as string; return <span className={`op-badge ${STATUS_BADGE[s] ?? "op-badge--neutral"}`}>{s.replace(/_/g, " ")}</span>; } },
    { key: "createdAt", header: t("common.createdAt", "Created"), width: "110px", render: (v) => v ? new Date(v as string).toLocaleDateString() : "—" },
  ];

  return (
    <ListPageLayout title={t("procurement.purchaseOrders", "Purchase Orders")} subtitle={t("procurement.poSubtitle", "Manage vendor purchase orders and track delivery status")} icon={FileText} onCreateNew={() => setShowForm(true)} createButtonLabel={t("procurement.newPO", "New PO")} isLoading={isLoading} showEmptyState={list.length === 0 && !showForm} emptyState={{ icon: FileText, title: t("procurement.noPOs", "No purchase orders found"), description: t("procurement.createFirstPO", "Create your first PO above") }}>
      <div className="stats-bar">
        <div className="stats-grid">
          <div className="stat-card"><div><div className="stat-label">{t("procurement.totalPOs", "Total POs")}</div><div className="stat-value">{list.length}</div></div></div>
          <div className="stat-card"><div><div className="stat-label">{t("common.open", "Open")}</div><div className="stat-value">{openCount}</div></div></div>
          <div className="stat-card"><div><div className="stat-label">{t("procurement.totalValue", "Total Value")}</div><div className="stat-value">${totalValue.toLocaleString("en-US", { minimumFractionDigits: 0 })}</div></div></div>
        </div>
      </div>
      {showForm && (
        <form onSubmit={(e) => { e.preventDefault(); createOrder.mutate({ data: { ...form, lineItems: [] } }, { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } }); }} className="op-section-card">
          <div className="grid-2">
            <div className="op-form-group"><label className="op-form-label form-label-required">{t("procurement.vendor", "Vendor")}</label><select className="op-input" value={form.vendorId} onChange={e => setForm(f => ({ ...f, vendorId: e.target.value }))} required><option value="">{t("procurement.selectVendor", "Select vendor…")}</option>{vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
            <div className="op-form-group"><label className="op-form-label">{t("procurement.deliveryAddress", "Delivery Address")}</label><input className="op-input" value={form.deliveryAddress} onChange={e => setForm(f => ({ ...f, deliveryAddress: e.target.value }))} /></div>
            <div className="op-form-group"><label className="op-form-label">{t("procurement.paymentTerms", "Payment Terms")}</label><select className="op-input" value={form.paymentTerms} onChange={e => setForm(f => ({ ...f, paymentTerms: e.target.value }))}><option value="net_15">{t("procurement.net15", "Net 15")}</option><option value="net_30">{t("procurement.net30", "Net 30")}</option><option value="net_60">{t("procurement.net60", "Net 60")}</option><option value="due_on_receipt">{t("procurement.dueOnReceipt", "Due on Receipt")}</option></select></div>
            <div className="op-form-group"><label className="op-form-label">{t("common.currency", "Currency")}</label><select className="op-input" value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}><option value="USD">USD</option><option value="EUR">EUR</option><option value="GBP">GBP</option></select></div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createOrder.isPending}>{createOrder.isPending ? t("actions.creating", "Creating…") : t("actions.create", "Create")}</button>
            <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => setShowForm(false)}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}
      <DataTable<PurchaseOrder> columns={columns} data={list} loading={isLoading} emptyMessage={t("procurement.noPOsFound", "No purchase orders found.")} />
    </ListPageLayout>
  );
}


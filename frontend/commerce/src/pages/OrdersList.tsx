import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListSalesOrders,
  getListSalesOrdersQueryKey,
  useCreateSalesOrder,
  useConfirmSalesOrder,
  useCancelSalesOrder,
} from "@workspace/api-client-react";
import type { SalesOrder } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const STATUS_BADGE: Record<string, string> = {
  draft:             "op-badge--neutral",
  confirmed:         "op-badge--info",
  in_fulfillment:    "op-badge--info",
  partially_shipped: "op-badge--warning",
  shipped:           "op-badge--warning",
  delivered:         "op-badge--success",
  cancelled:         "op-badge--danger",
};

export default function OrdersList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: orders, isLoading } = useListSalesOrders();
  const createOrder = useCreateSalesOrder({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListSalesOrdersQueryKey() }) },
  });
  const confirmOrder = useConfirmSalesOrder({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListSalesOrdersQueryKey() }) },
  });
  const cancelOrder = useCancelSalesOrder({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListSalesOrdersQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(() => searchParams.get("new") === "1");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [form, setForm] = useState({ customerId: "", notes: "" });

  useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    const next = new URLSearchParams(searchParams);
    next.delete("new");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const list: SalesOrder[] = Array.isArray(orders) ? orders as SalesOrder[] : (orders as unknown as { items?: SalesOrder[] })?.items ?? [];
  const filtered = list.filter((o: SalesOrder) => {
    const matchSearch = !search || String(o.id).toLowerCase().includes(search.toLowerCase()) || String(o.customerId ?? "").toLowerCase().includes(search.toLowerCase());
    const matchStatus = !statusFilter || o.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const confirmedCount = list.filter((o: SalesOrder) => o.status === "confirmed" || o.status === "in_fulfillment").length;
  const deliveredCount = list.filter((o: SalesOrder) => o.status === "delivered").length;
  const totalRevenue = list.filter((o: SalesOrder) => o.status !== "cancelled").reduce((s: number, o: SalesOrder) => s + Number(o.total ?? 0), 0);

  const columns: Column<SalesOrder>[] = [
    { key: "id",         header: t("commerce.orderNumber", "Order #"),  render: (v) => <code style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{String(v).slice(0, 8)}…</code> },
    { key: "customerId", header: t("common.company", "Customer") },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "150px",
      render: (v) => {
        const s = v as string;
        return <span className={`op-badge ${STATUS_BADGE[s] ?? "op-badge--neutral"}`}>{s.replace(/_/g, " ")}</span>;
      },
    },
    {
      key: "createdAt",
      header: t("common.createdAt", "Created"),
      width: "110px",
      render: (v) => v ? new Date(v as string).toLocaleDateString() : "—",
    },
    {
      key: "actions",
      header: t("table.actions", "Actions"),
      width: "180px",
      render: (_, row) => (
        <div className="op-header-actions">
          {row.status === "draft" && (
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => confirmOrder.mutate({ id: row.id })}>
              {t("actions.confirm", "Confirm")}
            </button>
          )}
          {(row.status === "draft" || row.status === "confirmed") && (
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => cancelOrder.mutate({ id: row.id, data: { reason: "Cancelled by user" } })}>
              {t("actions.cancel", "Cancel")}
            </button>
          )}
        </div>
      ),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createOrder.mutate(
      { data: { customerId: form.customerId, lineItems: [] } },
      { onSuccess: () => { setShowForm(false); setForm({ customerId: "", notes: "" }); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("commerce.orders", "Sales Orders")}</h1>
          <p className="op-page-subtitle">{t("commerce.ordersSubtitle", "Manage the full sales order lifecycle from draft to delivery")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ {t("commerce.newOrder", "New Order")}</button>
        </div>
      </div>

      <div className="op-stats-grid op-grid op-grid--4">
        <div className="op-stat-card"><div style={{ width: 40, height: 40, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--op-accent-lt)" }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg></div><div><div className="op-stat-card__label">{t("commerce.totalOrders", "Total Orders")}</div><div className="op-stat-card__value">{list.length}</div></div></div>
        <div className="op-stat-card"><div style={{ width: 40, height: 40, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--op-warning-bg)" }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-warning)" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></div><div><div className="op-stat-card__label">{t("status.inProgress", "In Progress")}</div><div className="op-stat-card__value">{confirmedCount}</div></div></div>
        <div className="op-stat-card"><div style={{ width: 40, height: 40, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--op-success-bg)" }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2"><polyline points="20 6 9 17 4 12"/></svg></div><div><div className="op-stat-card__label">{t("commerce.delivered", "Delivered")}</div><div className="op-stat-card__value">{deliveredCount}</div></div></div>
        <div className="op-stat-card"><div style={{ width: 40, height: 40, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--op-accent-lt)" }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg></div><div><div className="op-stat-card__label">{t("commerce.totalRevenue", "Total Revenue")}</div><div className="op-stat-card__value">${totalRevenue.toLocaleString("en-US", { minimumFractionDigits: 0 })}</div></div></div>
      </div>

      <div className="op-inline" style={{ gap: "var(--op-space-2)", flexWrap: "wrap", marginBottom: "var(--op-space-4)" }}>
        <div className="op-search-wrap">
          <input className="op-search-input" placeholder={t("commerce.searchOrders", "Search by order ID or customer…")} value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="op-select" style={{ width: "12rem" }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">{t("common.all", "All")} {t("common.status", "Statuses")}</option>
          <option value="draft">{t("status.draft", "Draft")}</option>
          <option value="confirmed">{t("commerce.confirmed", "Confirmed")}</option>
          <option value="in_fulfillment">{t("commerce.inFulfillment", "In Fulfillment")}</option>
          <option value="shipped">{t("commerce.shipped", "Shipped")}</option>
          <option value="delivered">{t("commerce.delivered", "Delivered")}</option>
          <option value="cancelled">{t("status.cancelled", "Cancelled")}</option>
        </select>
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title">{t("commerce.allOrders", "All Orders")}</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div className="op-form-grid op-grid--2">
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.company", "Customer")}</label>
              <input className="op-input" value={form.customerId} onChange={e => setForm(f => ({ ...f, customerId: e.target.value }))} required placeholder={t("crm.searchAccounts", "Customer name or ID")} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.notes", "Notes")}</label>
              <input className="op-input" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions op-form-actions--right">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createOrder.isPending}>
              {createOrder.isPending ? t("actions.saving", "Creating…") : t("actions.create", "Create")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}

      <DataTable<SalesOrder>
        columns={columns}
        data={filtered}
        loading={isLoading}
        emptyMessage={t("commerce.noOrders", "No sales orders found.")}
      />
    </div>
  );
}


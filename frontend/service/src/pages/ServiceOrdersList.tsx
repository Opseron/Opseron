import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { serviceOrdersApi } from "../api";
import { format } from "date-fns";
import { Wrench } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";

const STATUS_BADGE_VARIANTS: Record<string, string> = {
  draft: "gray", scheduled: "blue", in_progress: "yellow",
  on_hold: "yellow", completed: "green", cancelled: "red",
};
const PRIORITY_BADGE_VARIANTS: Record<string, string> = {
  low: "gray", medium: "blue", high: "yellow", critical: "red",
};

export default function ServiceOrdersList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [status, setStatus]   = useState("");
  const [priority, setPriority] = useState("");
  const [search, setSearch]   = useState("");

  const params: Record<string, string> = {};
  if (status)   params["status"]   = status;
  if (priority) params["priority"] = priority;

  const { data = [], isLoading } = useQuery({
    queryKey: ["service-orders", params],
    queryFn: () => serviceOrdersApi.list(params),
  });

  const allOrders: Record<string, unknown>[] = Array.isArray(data) ? data : (data as { items?: Record<string, unknown>[] } | undefined)?.items ?? [];
  let orders = allOrders;
  if (search) {
    const q = search.toLowerCase();
    orders = orders.filter(o =>
      String(o["title"] ?? "").toLowerCase().includes(q) ||
      String(o["orderNumber"] ?? "").toLowerCase().includes(q),
    );
  }

  const openCount      = allOrders.filter(o => !["completed","cancelled"].includes(String(o["status"]))).length;
  const criticalCount  = allOrders.filter(o => o["priority"] === "critical" && !["completed","cancelled"].includes(String(o["status"]))).length;
  const overdueCount   = allOrders.filter(o => {
    const sched = o["scheduledAt"] ? new Date(String(o["scheduledAt"])) : null;
    return sched && sched < new Date() && !["completed","cancelled"].includes(String(o["status"]));
  }).length;

  const subtitle = [
    `${openCount} ${t("status.open", "open")}`,
    ...(criticalCount > 0 ? [`${criticalCount} ${t("tickets.critical", "critical")}`] : []),
    ...(overdueCount > 0 ? [`${overdueCount} ${t("status.overdue", "overdue")}`] : []),
  ].join(" · ");

  return (
    <ListPageLayout
      title={t("service.serviceOrders", "Service Orders")}
      subtitle={subtitle}
      icon={Wrench}
      onCreateNew={() => navigate("/service/new")}
      createButtonLabel={t("service.createOrder", "New Order")}
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder={t("actions.search", "Search orders…")}
      additionalActions={
        <button
          onClick={() => navigate("/service/dispatch")}
          className="op-btn op-btn--ghost"
        >
          {t("service.dispatchBoard", "Dispatch Board")}
        </button>
      }
      isLoading={isLoading}
      showEmptyState={orders.length === 0}
      emptyState={{
        icon: Wrench,
        title: search || status || priority ? t("table.noResults", "No orders match your filters") : t("service.noOrders", "No service orders yet"),
        description: search || status || priority ? t("table.adjustFilters", "Try adjusting your filters") : t("service.addFirstOrder", "Create your first service order to get started"),
        actions: !search && !status && !priority ? (
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => navigate("/service/new")}
          >
            + {t("service.createOrder", "Create service order")}
          </button>
        ) : undefined,
      }}
    >
      {/* Stats */}
      <div className="op-stats-grid op-mb-lg">
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("service.totalOrders", "Total Orders")}</div><div className="op-stat-card__value">{allOrders.length}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("status.open", "Open")}</div><div className="op-stat-card__value">{openCount}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("tickets.critical", "Critical")}</div><div className="op-stat-card__value">{criticalCount}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("status.overdue", "Overdue")}</div><div className="op-stat-card__value">{overdueCount}</div></div></div>
      </div>

      {/* Filters */}
      <div className="op-filter-bar op-border-b op-border-light">
        <select
          className="op-input op-select--sm"
          value={status}
          onChange={e => setStatus(e.target.value)}
        >
          <option value="">{t("common.all", "All")} {t("common.status", "Statuses")}</option>
          {["draft","scheduled","in_progress","on_hold","completed","cancelled"].map(s =>
            <option key={s} value={s}>{s.replace(/_/g," ")}</option>)}
        </select>
        <select
          className="op-input op-select--sm"
          value={priority}
          onChange={e => setPriority(e.target.value)}
        >
          <option value="">{t("common.all", "All")} {t("common.priority", "Priorities")}</option>
          {["critical","high","medium","low"].map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        {(search || status || priority) && (
          <button
            className="op-btn op-btn--secondary op-btn--sm"
            onClick={() => { setSearch(""); setStatus(""); setPriority(""); }}
          >
            {t("actions.clear", "Clear filters")}
          </button>
        )}
      </div>

      {/* Table */}
      <div className="op-table-wrapper">
        <table className="op-table">
          <thead>
            <tr>
              <th style={{ width: "8rem" }}>{t("common.number", "#")}</th>
              <th>{t("common.title", "Title")}</th>
              <th>{t("common.type", "Type")}</th>
              <th>{t("common.status", "Status")}</th>
              <th>{t("common.priority", "Priority")}</th>
              <th>{t("service.scheduled", "Scheduled")}</th>
              <th>{t("service.equipment", "Equipment")}</th>
            </tr>
          </thead>
          <tbody>
            {orders.map(order => (
              <tr key={String(order["id"])} onClick={() => navigate(`/service/${order["id"]}`)} className="op-table-tr--clickable">
                <td>
                  <span className="op-font-mono op-text-xs op-text-muted">
                    {String(order["orderNumber"] ?? "—")}
                  </span>
                </td>
                <td>
                  <span className="op-font-semibold op-text-accent">
                    {String(order["title"] ?? "—")}
                  </span>
                </td>
                <td className="op-text-sm op-text-muted">
                  {String(order["type"] ?? "—").replace(/_/g," ")}
                </td>
                <td>
                  <span className={`op-badge op-badge--${STATUS_BADGE_VARIANTS[String(order["status"])] ?? "gray"}`}>
                    {String(order["status"] ?? "—").replace(/_/g," ")}
                  </span>
                </td>
                <td>
                  <span className={`op-badge op-badge--${PRIORITY_BADGE_VARIANTS[String(order["priority"])] ?? "gray"}`}>
                    {String(order["priority"] ?? "—")}
                  </span>
                </td>
                <td className="op-text-muted op-text-xs">
                  {order["scheduledAt"] ? format(new Date(String(order["scheduledAt"])), "MMM d, HH:mm") : "—"}
                </td>
                <td className="op-text-sm op-text-muted">
                  {String(order["customerName"] ?? "—")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ListPageLayout>
  );
}
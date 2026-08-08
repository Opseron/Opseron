import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListReturnOrders,
  getListReturnOrdersQueryKey,
  useCreateReturnOrder,
  useReceiveReturnOrder,
  useCancelReturnOrder,
} from "@workspace/api-client-react";
import type { ReturnOrder } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { X } from "lucide-react";

const STATUS_BADGE: Record<string, string> = {
  pending:   "op-badge--neutral",
  approved:  "op-badge--info",
  received:  "op-badge--info",
  refunded:  "op-badge--success",
  cancelled: "op-badge--danger",
};

const REFUND_STATUS_BADGE: Record<string, string> = {
  pending:   "op-badge--neutral",
  processing: "op-badge--info",
  completed: "op-badge--success",
  failed:    "op-badge--danger",
  not_applicable: "op-badge--neutral",
};

const REASON_CODES: { value: string; label: string }[] = [
  { value: "defective",          label: "Defective Product" },
  { value: "wrong_item",         label: "Wrong Item Shipped" },
  { value: "not_needed",         label: "No Longer Needed" },
  { value: "damaged_in_transit", label: "Damaged in Transit" },
  { value: "other",              label: "Other" },
];

const REASON_LABEL: Record<string, string> = Object.fromEntries(
  REASON_CODES.map((r) => [r.value, r.label]),
);

type LineForm = {
  originalOrderLineId: string;
  skuId: string;
  quantity: string;
  unitPrice: string;
  condition: "resalable" | "damaged" | "destroyed";
  restockLocation: string;
};

const emptyLine = (): LineForm => ({
  originalOrderLineId: "",
  skuId: "",
  quantity: "1",
  unitPrice: "0.00",
  condition: "resalable",
  restockLocation: "",
});

export default function ReturnOrders() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: returns, isLoading } = useListReturnOrders();
  const createReturn = useCreateReturnOrder({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListReturnOrdersQueryKey() }) },
  });
  const receiveReturn = useReceiveReturnOrder({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListReturnOrdersQueryKey() }) },
  });
  const cancelReturn = useCancelReturnOrder({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListReturnOrdersQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [reasonFilter, setReasonFilter] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ originalOrderId: "", reason: "defective", notes: "" });
  const [lines, setLines] = useState<LineForm[]>([emptyLine()]);

  const list: ReturnOrder[] = Array.isArray(returns) ? returns as ReturnOrder[] : (returns as unknown as { items?: ReturnOrder[] })?.items ?? [];
  const filtered = list.filter((r: ReturnOrder) => {
    const matchSearch =
      !search ||
      r.id.toLowerCase().includes(search.toLowerCase()) ||
      r.originalOrderId.toLowerCase().includes(search.toLowerCase());
    const matchStatus = !statusFilter || r.status === statusFilter;
    const matchReason = !reasonFilter || r.reason === reasonFilter;
    return matchSearch && matchStatus && matchReason;
  });

  const pendingCount   = list.filter((r: ReturnOrder) => r.status === "pending").length;
  const receivedCount  = list.filter((r: ReturnOrder) => r.status === "received").length;
  const refundedCount  = list.filter((r: ReturnOrder) => r.status === "refunded").length;
  const cancelledCount = list.filter((r: ReturnOrder) => r.status === "cancelled").length;

  const columns: Column<ReturnOrder>[] = [
    {
      key: "id",
      header: t("commerce.returnNumber", "Return #"),
      width: "130px",
      render: (v) => (
        <code style={{ fontSize: "0.75rem", fontFamily: "monospace" }}>
          {String(v ?? "—").slice(0, 8)}…
        </code>
      ),
    },
    {
      key: "originalOrderId",
      header: t("commerce.originalOrder", "Original Order"),
      width: "130px",
      render: (v) => (
        <code style={{ fontSize: "0.75rem", fontFamily: "monospace" }}>
          {String(v ?? "—").slice(0, 8)}…
        </code>
      ),
    },
    {
      key: "reason",
      header: t("commerce.reasonCode", "Reason Code"),
      width: "180px",
      render: (v) => {
        const label = REASON_LABEL[v as string] ?? String(v ?? "—");
        return (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "var(--op-space-1)",
              fontSize: "0.8125rem",
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background:
                  v === "defective" || v === "damaged_in_transit"
                    ? "var(--op-danger)"
                    : v === "wrong_item"
                    ? "var(--op-warning)"
                    : "var(--op-muted)",
                flexShrink: 0,
              }}
            />
            {label}
          </span>
        );
      },
    },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "110px",
      render: (v) => {
        const s = v as string;
        return (
          <span className={`op-badge ${STATUS_BADGE[s] ?? "op-badge--neutral"}`}>
            {s.replace(/_/g, " ")}
          </span>
        );
      },
    },
    {
      key: "status",
      header: t("commerce.refundStatus", "Refund Status"),
      width: "130px",
      render: (v) => {
        // Derive refund status from order status: refunded = completed refund
        const s = v as string;
        const refund = s === "refunded" ? "completed" : s === "cancelled" ? "not_applicable" : "pending";
        const label = refund === "not_applicable" ? "N/A" : refund.replace(/_/g, " ");
        return (
          <span className={`op-badge ${REFUND_STATUS_BADGE[refund] ?? "op-badge--neutral"}`}>{label}</span>
        );
      },
    },
    {
      key: "createdAt",
      header: t("common.requestedAt", "Requested"),
      width: "110px",
      render: (v) => (v ? new Date(v as string).toLocaleDateString() : "—"),
    },
    {
      key: "id",
      header: t("table.actions", "Actions"),
      width: "160px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
          {row.status === "pending" && (
            <>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                disabled={receiveReturn.isPending}
                onClick={() => receiveReturn.mutate({ id: row.id })}
              >
                {t("commerce.receive", "Receive")}
              </button>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                disabled={cancelReturn.isPending}
                onClick={() => cancelReturn.mutate({ id: row.id })}
              >
                {t("actions.cancel", "Cancel")}
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  function addLine() {
    setLines((prev) => [...prev, emptyLine()]);
  }

  function removeLine(idx: number) {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateLine(idx: number, field: keyof LineForm, value: string) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, [field]: value } : l)));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createReturn.mutate(
      {
        data: {
          originalOrderId: form.originalOrderId,
          reason: form.reason as ReturnOrder["reason"],
          lines: lines.map((l) => ({
            originalOrderLineId: l.originalOrderLineId,
            skuId: l.skuId,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            condition: l.condition,
            restockLocation: l.restockLocation || undefined,
          })),
        },
      },
      {
        onSuccess: () => {
          setShowForm(false);
          setForm({ originalOrderId: "", reason: "defective", notes: "" });
          setLines([emptyLine()]);
        },
      },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("commerce.returnOrders", "Return Orders")}</h1>
          <p className="op-page-subtitle">
            {t(
              "commerce.returnOrdersSubtitle",
              "Track return requests, reason codes, and refund processing status",
            )}
          </p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>
            + {t("commerce.newReturn", "New Return")}
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="op-stats-grid op-grid op-grid--4">
        <div className="op-stat-card">
          <div style={{ width: 40, height: 40, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--op-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-muted)" strokeWidth="2">
              <polyline points="1 4 1 10 7 10" />
              <path d="M3.51 15a9 9 0 1 0 .49-3.51" />
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("status.pending", "Pending")}</div>
            <div className="op-stat-card__value">{pendingCount}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div style={{ width: 40, height: 40, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--op-accent-lt)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
              <path d="M20 7H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z" />
              <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("commerce.received", "Received")}</div>
            <div className="op-stat-card__value">{receivedCount}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div style={{ width: 40, height: 40, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--op-success-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2">
              <line x1="12" y1="1" x2="12" y2="23" />
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("commerce.refunded", "Refunded")}</div>
            <div className="op-stat-card__value">{refundedCount}</div>
          </div>
        </div>
        <div className="op-stat-card">
          <div style={{ width: 40, height: 40, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--op-danger-bg)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-danger)" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="15" y1="9" x2="9" y2="15" />
              <line x1="9" y1="9" x2="15" y2="15" />
            </svg>
          </div>
          <div>
            <div className="op-stat-card__label">{t("status.cancelled", "Cancelled")}</div>
            <div className="op-stat-card__value">{cancelledCount}</div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="op-inline" style={{ gap: "var(--op-space-2)", flexWrap: "wrap", marginBottom: "var(--op-space-4)" }}>
        <div className="op-search-wrap">
          <input
            className="op-search-input"
            placeholder={t("commerce.searchReturns", "Search by return # or order ID…")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="op-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">{t("common.all", "All")} {t("common.status", "Statuses")}</option>
          {["pending", "approved", "received", "refunded", "cancelled"].map((s) => (
            <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
          ))}
        </select>
        <select
          className="op-select"
          value={reasonFilter}
          onChange={(e) => setReasonFilter(e.target.value)}
        >
          <option value="">{t("common.all", "All")} {t("commerce.reasonCodes", "Reason Codes")}</option>
          {REASON_CODES.map((r) => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
      </div>

      {/* New Return Form */}
      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <h3 style={{ marginBottom: "var(--op-space-4)", fontWeight: 600 }}>
            {t("commerce.newReturnOrder", "New Return Order")}
          </h3>

          <div className="op-form-grid op-grid--2">
            <div className="op-form-field">
              <label className="op-form-field__label">{t("commerce.originalOrderId", "Original Order ID")} *</label>
              <input
                className="op-input"
                value={form.originalOrderId}
                onChange={(e) => setForm((f) => ({ ...f, originalOrderId: e.target.value }))}
                required
                placeholder="UUID of the original sales order"
              />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("commerce.reasonCode", "Reason Code")} *</label>
              <select
                className="op-select"
                value={form.reason}
                onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                required
              >
                {REASON_CODES.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="op-form-field">
            <label className="op-form-field__label">{t("common.notes", "Notes")}</label>
            <textarea
              className="op-input"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder={t("commerce.returnNotesPlaceholder", "Optional notes about this return")}
            />
          </div>

          {/* Return Lines */}
          <div style={{ marginTop: "var(--op-space-4)" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "var(--op-space-2)",
              }}
            >
              <h4 style={{ fontWeight: 600 }}>{t("commerce.returnLines", "Return Lines")}</h4>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={addLine}>
                + {t("actions.addLine", "Add Line")}
              </button>
            </div>

            {lines.map((line, idx) => (
              <div
                key={idx}
                className="op-form-grid op-grid--6"
                style={{
                  alignItems: "flex-end",
                  borderBottom: "1px solid var(--op-border)",
                  paddingBottom: "var(--op-space-3)",
                  marginBottom: "var(--op-space-3)",
                }}
              >
                <div className="op-form-field" style={{ gridColumn: "span 2" }}>
                  <label className="op-form-field__label">{t("commerce.orderLineId", "Order Line ID")} *</label>
                  <input
                    className="op-input"
                    value={line.originalOrderLineId}
                    onChange={(e) => updateLine(idx, "originalOrderLineId", e.target.value)}
                    required
                    placeholder="UUID"
                  />
                </div>
                <div className="op-form-field" style={{ gridColumn: "span 2" }}>
                  <label className="op-form-field__label">{t("catalog.skuId", "SKU ID")} *</label>
                  <input
                    className="op-input"
                    value={line.skuId}
                    onChange={(e) => updateLine(idx, "skuId", e.target.value)}
                    required
                    placeholder="UUID"
                  />
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("common.qty", "Qty")} *</label>
                  <input
                    className="op-input"
                    type="number"
                    min="0.0001"
                    step="0.0001"
                    value={line.quantity}
                    onChange={(e) => updateLine(idx, "quantity", e.target.value)}
                    required
                  />
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("common.unitPrice", "Unit Price")} *</label>
                  <input
                    className="op-input"
                    type="number"
                    min="0"
                    step="0.01"
                    value={line.unitPrice}
                    onChange={(e) => updateLine(idx, "unitPrice", e.target.value)}
                    required
                  />
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("commerce.condition", "Condition")}</label>
                  <select
                    className="op-select"
                    value={line.condition}
                    onChange={(e) => updateLine(idx, "condition", e.target.value)}
                  >
                    <option value="resalable">{t("commerce.resalable", "Resalable")}</option>
                    <option value="damaged">{t("commerce.damaged", "Damaged")}</option>
                    <option value="destroyed">{t("commerce.destroyed", "Destroyed")}</option>
                  </select>
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("commerce.restockLocation", "Restock Location")}</label>
                  <input
                    className="op-input"
                    value={line.restockLocation}
                    onChange={(e) => updateLine(idx, "restockLocation", e.target.value)}
                    placeholder="Bin / Warehouse"
                  />
                </div>
                {lines.length > 1 && (
                  <button
                    type="button"
                    className="op-btn op-btn--ghost op-btn--sm"
                    style={{ marginBottom: "var(--op-space-1)" }}
                    onClick={() => removeLine(idx)}
                    aria-label={t("actions.removeLine", "Remove line")}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="op-form-actions op-form-actions--right">
            <button
              type="submit"
              className="op-btn op-btn--primary op-btn--sm"
              disabled={createReturn.isPending}
            >
              {createReturn.isPending
                ? t("actions.saving", "Creating…")
                : t("commerce.createReturn", "Create Return")}
            </button>
            <button
              type="button"
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={() => {
                setShowForm(false);
                setLines([emptyLine()]);
              }}
            >
              {t("actions.cancel", "Cancel")}
            </button>
          </div>

          {createReturn.isError && (
            <p className="op-form-error" style={{ marginTop: "var(--op-space-2)" }}>
              {t("commerce.createReturnError", "Failed to create return order. Please try again.")}
            </p>
          )}
        </form>
      )}

      <div className="op-section__header">
        <h2 className="op-section__title">{t("commerce.allReturnOrders", "All Return Orders")}</h2>
        <span className="op-badge op-badge--neutral">{filtered.length}</span>
      </div>

      <DataTable<ReturnOrder>
        columns={columns}
        data={filtered}
        loading={isLoading}
        emptyMessage={t("commerce.noReturnOrders", "No return orders found.")}
      />
    </div>
  );
}


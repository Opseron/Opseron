import { customFetch } from "@workspace/api-client-react";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import api from "@shared/lib/apiClient";

interface LandedCost {
  id: string;
  goodsReceiptId: string;
  name: string;
  vendorId?: string;
  totalAmount: string;
  currency: string;
  allocationMethod: "quantity" | "value" | "weight";
  status: "draft" | "validated";
  validatedAt?: string;
  createdAt: string;
  lines?: LandedCostLine[];
}

interface LandedCostLine {
  id: string;
  skuId: string;
  goodsReceiptLineId: string;
  allocatedAmount: string;
  currency: string;
  quantity?: string;
  lineValue?: string;
  weight?: string;
}

interface _GoodsReceipt {
  id: string;
  purchaseOrderId: string;
  receivedAt: string;
  notes?: string;
}

const STATUS_BADGE: Record<string, string> = {
  draft:     "op-badge--warning",
  validated: "op-badge--success",
};

const EMPTY_FORM = {
  goodsReceiptId: "",
  name: "",
  vendorId: "",
  totalAmount: "",
  currency: "USD",
  allocationMethod: "quantity" as "quantity" | "value" | "weight",
};

function getTenantId(): string {
  return (document.cookie.match(/tenantId=([^;]+)/) ?? [])[1] ?? "";
}

function LandedCostDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, isLoading } = useQuery<LandedCost>({
    queryKey: ["/api/procurement/landed-costs", id],
    queryFn: async () => {
      return customFetch(`/api/procurement/landed-costs/${id}`, {
        headers: { "x-tenant-id": getTenantId() },
      });
    },
  });

  return (
    <div
      className="op-overlay"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="op-card" style={{ maxWidth: "44rem", width: "100%", margin: "2rem auto" }}>
        <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "var(--op-space-4)" }}>
          <h2>Landed Cost Detail</h2>
          <button onClick={onClose} className="op-btn op-btn--ghost op-btn--sm" style={{ fontSize: 18 }}>×</button>
        </div>

        <div className="op-card__body" style={{ padding: "0 var(--op-space-4) var(--op-space-4)" }}>
        {isLoading ? (
          <div className="op-spinner" style={{ margin: "2rem auto" }} />
        ) : data ? (
          <>
            <dl className="op-detail-grid" style={{ marginBottom: 16 }}>
              <div className="detail-field"><dt className="op-detail-grid__label">Name</dt><dd className="op-detail-grid__value">{data.name}</dd></div>
              <div className="detail-field"><dt className="op-detail-grid__label">Total Amount</dt><dd className="op-detail-grid__value">{data.currency} {Number(data.totalAmount).toFixed(2)}</dd></div>
              <div className="detail-field"><dt className="op-detail-grid__label">Method</dt><dd className="op-detail-grid__value">{data.allocationMethod}</dd></div>
              <div className="detail-field"><dt className="op-detail-grid__label">Status</dt><dd className="op-detail-grid__value"><span className={`op-badge ${STATUS_BADGE[data.status] ?? "op-badge--neutral"}`}>{data.status}</span></dd></div>
              {data.validatedAt && (
                <div className="detail-field"><dt className="op-detail-grid__label">Validated At</dt><dd className="op-detail-grid__value">{new Date(data.validatedAt).toLocaleString()}</dd></div>
              )}
            </dl>

            {data.lines && data.lines.length > 0 && (
              <>
                <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>Allocation Lines</h3>
                <div className="op-table-wrapper">
                <table className="op-table">
                  <thead>
                    <tr>
                      <th style={{ textAlign: "left" }}>SKU ID</th>
                      <th style={{ textAlign: "right" }}>Allocated Amount</th>
                      <th style={{ textAlign: "right" }}>Basis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.lines.map((line) => (
                      <tr key={line.id}>
                        <td className="op-text-muted op-text-xs" style={{ fontFamily: "monospace" }}>{line.skuId}</td>
                        <td style={{ textAlign: "right" }}>
                          {line.currency} {Number(line.allocatedAmount).toFixed(4)}
                        </td>
                        <td style={{ textAlign: "right", color: "var(--op-muted)" }}>
                          {line.quantity ?? line.lineValue ?? line.weight ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </>
        ) : null}
        </div>
      </div>
    </div>
  );
}

export default function LandedCosts() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filterReceiptId, setFilterReceiptId] = useState("");
  const [appliedFilter, setAppliedFilter] = useState("");

  // Fetch vendors for dropdown
  const { data: vendors = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["vendors-list"],
    queryFn: () => api.get("/api/procurement/vendors").then(r => r.data),
    staleTime: 60_000,
  });

  // Fetch goods receipts for dropdown
  const { data: goodsReceipts = [] } = useQuery<{ id: string; purchaseOrderId?: string; receivedAt?: string }[]>({
    queryKey: ["goods-receipts-list"],
    queryFn: async () => {
      const res = await customFetch<{ id: string; purchaseOrderId?: string; receivedAt?: string }[] | { items?: { id: string; purchaseOrderId?: string; receivedAt?: string }[] }>(
        "/api/procurement/goods-receipts", { headers: { "x-tenant-id": getTenantId() } }
      ).catch(() => [] as { id: string }[]);
      return Array.isArray(res) ? res : ((res as { items?: { id: string }[] }).items ?? []);
    },
    staleTime: 60_000,
  });

  const { data: landedCosts, isLoading } = useQuery<LandedCost[]>({
    queryKey: ["/api/procurement/landed-costs", appliedFilter],
    queryFn: async () => {
      const url = appliedFilter
        ? `/api/procurement/landed-costs?goodsReceiptId=${encodeURIComponent(appliedFilter)}`
        : "/api/procurement/landed-costs";
      const res = await customFetch<LandedCost[] | { items?: LandedCost[] }>(url, {
        headers: { "x-tenant-id": getTenantId() },
      });
      return Array.isArray(res) ? res : ((res as { items?: LandedCost[] }).items ?? []);
    },
  });

  const createMutation = useMutation({
    mutationFn: async (formData: typeof EMPTY_FORM) => {
      return customFetch("/api/procurement/landed-costs", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": getTenantId() },
        body: JSON.stringify({
          ...formData,
          totalAmount: parseFloat(formData.totalAmount),
          vendorId: formData.vendorId || undefined,
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/procurement/landed-costs"] });
      setShowForm(false);
      setForm(EMPTY_FORM);
    },
  });

  const validateMutation = useMutation({
    mutationFn: async (id: string) => {
      return customFetch(`/api/procurement/landed-costs/${id}/validate`, {
        method: "POST",
        headers: { "x-tenant-id": getTenantId() },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/procurement/landed-costs"] });
    },
  });

  const list = landedCosts ?? [];
  const draftCount = list.filter((c) => c.status === "draft").length;
  const validatedCount = list.filter((c) => c.status === "validated").length;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createMutation.mutate(form);
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("procurement.landedCosts", "Landed Costs")}</h1>
          <p className="op-page-subtitle">{t("procurement.landedCostsSubtitle", "Allocate freight, customs, and insurance costs to received inventory")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ {t("procurement.addLandedCost", "Add Landed Cost")}</button>
        </div>
      </div>

      <div className="op-stats-grid op-grid op-grid--3">
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">{t("common.total_count", "Total")}</div><div className="op-stat-card__value">{list.length}</div></div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">{t("status.draft", "Draft")}</div><div className="op-stat-card__value">{draftCount}</div></div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">{t("procurement.validated", "Validated")}</div><div className="op-stat-card__value">{validatedCount}</div></div></div>
      </div>

      {/* Filter by Goods Receipt */}
      <div className="op-filter-bar" style={{ padding: "0.75rem 1rem", marginBottom: "1rem" }}>
        <div className="op-form-field" style={{ flex: 1, marginBottom: 0 }}>
          <label className="op-form-field__label">{t("procurement.filterByReceipt", "Filter by Goods Receipt")}</label>
          <select className="op-select" value={filterReceiptId} onChange={e => setFilterReceiptId(e.target.value)}>
            <option value="">{t("common.all", "All receipts")}</option>
            {goodsReceipts.map(gr => (
              <option key={gr.id} value={gr.id}>
                {gr.purchaseOrderId ? `PO: ${gr.purchaseOrderId}` : `Receipt ${gr.receivedAt ? new Date(gr.receivedAt).toLocaleDateString() : "—"}`}
              </option>
            ))}
          </select>
        </div>
        <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => setAppliedFilter(filterReceiptId.trim())}>{t("actions.filter", "Filter")}</button>
        {appliedFilter && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setAppliedFilter(""); setFilterReceiptId(""); }}>{t("actions.clear", "Clear")}</button>
        )}
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit} style={{ marginBottom: "1.5rem" }}>
          <div className="op-form-grid op-grid--3">
            <div className="op-form-field">
              <label className="op-form-field__label">{t("procurement.goodsReceipt", "Goods Receipt")} *</label>
              <select className="op-select" value={form.goodsReceiptId} onChange={e => setForm(f => ({ ...f, goodsReceiptId: e.target.value }))} required>
                <option value="">{t("form.selectPlaceholder", "Select receipt…")}</option>
                {goodsReceipts.map(gr => (
                  <option key={gr.id} value={gr.id}>
                    {gr.purchaseOrderId ? `PO: ${gr.purchaseOrderId}` : `Receipt ${gr.receivedAt ? new Date(gr.receivedAt).toLocaleDateString() : "—"}`}
                  </option>
                ))}
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.name", "Name")} *</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required placeholder={t("procurement.landedCostNamePlaceholder", "e.g. Freight, Customs Duty")} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.amount", "Total Amount")} *</label>
              <input className="op-input" type="number" step="0.01" min="0.01" value={form.totalAmount} onChange={e => setForm(f => ({ ...f, totalAmount: e.target.value }))} required />
            </div>
          </div>
          <div className="op-form-grid op-grid--3">
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.currency", "Currency")}</label>
              <select className="op-select" value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("procurement.allocationMethod", "Allocation Method")}</label>
              <select className="op-select" value={form.allocationMethod} onChange={e => setForm(f => ({ ...f, allocationMethod: e.target.value as "quantity" | "value" | "weight" }))}>
                <option value="quantity">{t("common.quantity", "Quantity")}</option>
                <option value="value">{t("common.value", "Value")}</option>
                <option value="weight">{t("procurement.weight", "Weight")}</option>
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("vendors.title", "Vendor")} ({t("form.optional", "optional")})</label>
              <select className="op-select" value={form.vendorId} onChange={e => setForm(f => ({ ...f, vendorId: e.target.value }))}>
                <option value="">{t("common.none", "None")}</option>
                {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
          </div>
          {createMutation.isError && (
            <p style={{ color: "var(--op-danger)", fontSize: "0.875rem" }}>{(createMutation.error as Error).message}</p>
          )}
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createMutation.isPending}>
              {createMutation.isPending ? t("actions.saving", "Creating…") : t("actions.create", "Create")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}

      <div className="op-section__header">
        <h2 className="op-section__title">{t("procurement.landedCosts", "Landed Costs")}</h2>
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : list.length === 0 ? (
        <div className="op-empty-state">{t("procurement.noLandedCosts", "No landed costs found.")}</div>
      ) : (
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>{t("common.name", "Name")}</th>
                <th style={{ textAlign: "left" }}>{t("procurement.goodsReceipt", "Goods Receipt")}</th>
                <th style={{ textAlign: "right" }}>{t("common.amount", "Amount")}</th>
                <th style={{ textAlign: "center" }}>{t("procurement.allocationMethod", "Method")}</th>
                <th style={{ textAlign: "center" }}>{t("common.status", "Status")}</th>
                <th style={{ textAlign: "center" }}>{t("table.actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((lc) => (
                <tr key={lc.id}>
                  <td style={{ fontWeight: 500 }}>{lc.name}</td>
                  <td className="op-text-muted op-text-xs">
                    {lc.goodsReceiptId.slice(0, 8)}…
                  </td>
                  <td style={{ textAlign: "right" }}>
                    {lc.currency} {Number(lc.totalAmount).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: "center", color: "var(--op-muted)" }}>{lc.allocationMethod}</td>
                  <td style={{ textAlign: "center" }}>
                    <span className={`op-badge ${STATUS_BADGE[lc.status] ?? "op-badge--neutral"}`}>{lc.status}</span>
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <div className="op-header-actions" style={{ justifyContent: "center" }}>
                    <button className="op-btn op-btn--sm op-btn--secondary" onClick={() => setSelectedId(lc.id)}>
                      {t("actions.viewDetails", "View")}
                    </button>
                    {lc.status === "draft" && (
                      <button
                        className="op-btn op-btn--sm op-btn--primary"
                        disabled={validateMutation.isPending}
                        onClick={() => validateMutation.mutate(lc.id)}
                      >
                        {validateMutation.isPending ? "…" : t("procurement.validate", "Validate")}
                      </button>
                    )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedId && (
        <LandedCostDetail id={selectedId} onClose={() => setSelectedId(null)} />
      )}
    </div>
  );
}

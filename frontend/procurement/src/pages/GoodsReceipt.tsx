import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

interface PoLineItem {
  id: string;
  skuId: string;
  description: string | null;
  quantity: number;
  unitCost: string;
  currency: string;
}

interface PurchaseOrder {
  id: string;
  poNumber: string;
  vendorId: string;
  status: string;
  currency: string;
  lineItems?: PoLineItem[];
}

interface ReceiptLine {
  poLineItemId: string;
  receivedQuantity: number;
  warehouseLocation: string;
  lotNumber?: string;
}

const _tenantId = () => (document.cookie.match(/tenantId=([^;]+)/) ?? [])[1] ?? "";

const RECEIVABLE_STATUSES = ["sent", "acknowledged", "partially_received"];

function ReceiptForm({ po, onClose }: { po: PurchaseOrder; onClose: () => void }) {
  const qc = useQueryClient();
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<ReceiptLine[]>(
    (po.lineItems ?? []).map(l => ({
      poLineItemId: l.id,
      receivedQuantity: 0,
      warehouseLocation: "",
      lotNumber: "",
    }))
  );
  const [error, setError] = useState<string | null>(null);

  const submitReceipt = useMutation({
    mutationFn: async () => {
      const validLines = lines.filter(l => l.receivedQuantity > 0 && l.warehouseLocation.trim());
      if (validLines.length === 0) throw new Error("Enter at least one line with quantity > 0 and a warehouse location.");
      const body = {
        notes: notes || undefined,
        lines: validLines.map(l => ({
          poLineItemId: l.poLineItemId,
          receivedQuantity: l.receivedQuantity,
          warehouseLocation: l.warehouseLocation,
          lotNumber: l.lotNumber || undefined,
        })),
      };
      const res = await customFetch<unknown>(`/api/procurement/purchase-orders/${po.id}/goods-receipts`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      return res;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/procurement/purchase-orders"] });
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  function updateLine(idx: number, field: keyof ReceiptLine, value: string | number) {
    setLines(prev => prev.map((l, i) => i === idx ? { ...l, [field]: value } : l));
  }

  const lineItems = po.lineItems ?? [];

  return (
    <div
      className="op-overlay"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="op-card" style={{ maxWidth: "50rem", width: "100%", margin: "2rem auto" }}>
        <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "var(--op-space-4)" }}>
          <div>
            <h2>Goods Receipt — {po.poNumber}</h2>
            <p style={{ margin: "4px 0 0", color: "var(--op-muted)", fontSize: 13 }}>Enter received quantities per line item</p>
          </div>
          <button onClick={onClose} className="op-btn op-btn--ghost op-btn--sm" style={{ fontSize: 18 }}>×</button>
        </div>

        {error && (
          <div className="op-alert op-alert--danger" style={{ margin: "0 var(--op-space-4) var(--op-space-3)" }}>
            {error}
          </div>
        )}

        <div className="op-card__body" style={{ padding: "0 var(--op-space-4) var(--op-space-4)" }}>
        <div className="op-table-wrapper" style={{ marginBottom: 16 }}>
        <table className="op-table">
          <thead>
            <tr>
              <th style={{ textAlign: "left" }}>SKU / Description</th>
              <th style={{ textAlign: "right" }}>Ordered</th>
              <th style={{ textAlign: "right" }}>Received Qty *</th>
              <th style={{ textAlign: "left" }}>Warehouse Location *</th>
              <th style={{ textAlign: "left" }}>Lot #</th>
            </tr>
          </thead>
          <tbody>
            {lineItems.map((item, idx) => (
              <tr key={item.id}>
                <td>
                  <div className="op-text-muted op-text-xs" style={{ fontFamily: "monospace" }}>{item.skuId.slice(0, 8)}…</div>
                  {item.description && <div style={{ fontSize: 13 }}>{item.description}</div>}
                </td>
                <td style={{ textAlign: "right", fontWeight: 500 }}>{item.quantity}</td>
                <td>
                  <input
                    type="number"
                    min="0"
                    max={item.quantity}
                    className="op-input"
                    style={{ width: 80, textAlign: "right" }}
                    value={lines[idx]?.receivedQuantity ?? 0}
                    onChange={e => updateLine(idx, "receivedQuantity", Math.max(0, parseInt(e.target.value) || 0))}
                  />
                </td>
                <td>
                  <input
                    type="text"
                    className="op-input"
                    style={{ width: 140 }}
                    placeholder="e.g. WH-A-01"
                    value={lines[idx]?.warehouseLocation ?? ""}
                    onChange={e => updateLine(idx, "warehouseLocation", e.target.value)}
                  />
                </td>
                <td>
                  <input
                    type="text"
                    className="op-input"
                    style={{ width: 110 }}
                    placeholder="Optional"
                    value={lines[idx]?.lotNumber ?? ""}
                    onChange={e => updateLine(idx, "lotNumber", e.target.value)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>

        <div className="op-form-field" style={{ marginBottom: 16 }}>
          <label className="op-form-field__label">Notes</label>
          <textarea
            className="op-input"
            rows={2}
            placeholder="Optional notes about this receipt…"
            value={notes}
            onChange={e => setNotes(e.target.value)}
          />
        </div>

        <div className="op-form-actions">
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => submitReceipt.mutate()}
            disabled={submitReceipt.isPending}
          >
            {submitReceipt.isPending ? "Submitting…" : "Submit Receipt"}
          </button>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>Cancel</button>
        </div>
        </div>
      </div>
    </div>
  );
}

export default function GoodsReceipt() {
  const { t: _t } = useTranslation();
  const [selectedPo, setSelectedPo] = useState<PurchaseOrder | null>(null);

  const { data: ordersData, isLoading } = useQuery<PurchaseOrder[]>({
    queryKey: ["procurement-pos"],
    queryFn: () => customFetch<PurchaseOrder[]>("/api/procurement/purchase-orders"),
  });
  const orders = Array.isArray(ordersData) ? ordersData : [];

  const receivable = orders.filter(o => RECEIVABLE_STATUSES.includes(o.status ?? ""));

  const STATUS_BADGE: Record<string, string> = {
    draft:              "op-badge--neutral",
    sent:               "op-badge--info",
    acknowledged:       "op-badge--info",
    partially_received: "op-badge--warning",
    received:           "op-badge--success",
    cancelled:          "op-badge--danger",
  };

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Goods Receipt</h1>
          <p className="op-page-subtitle">Record received goods against open purchase orders</p>
        </div>
      </div>

      <div className="op-stats-grid op-grid op-grid--3">
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Open POs</div><div className="op-stat-card__value">{receivable.length}</div></div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Partially Received</div><div className="op-stat-card__value">{orders.filter(o => o.status === "partially_received").length}</div></div></div>
        <div className="op-stat-card op-card op-card--pad-md"><div><div className="op-stat-card__label">Fully Received</div><div className="op-stat-card__value">{orders.filter(o => o.status === "received").length}</div></div></div>
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title">Purchase Orders Awaiting Receipt</h2>
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : receivable.length === 0 ? (
        <div className="op-empty-state">No purchase orders awaiting goods receipt.</div>
      ) : (
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>PO #</th>
                <th style={{ textAlign: "left" }}>Vendor</th>
                <th style={{ textAlign: "center" }}>Status</th>
                <th style={{ textAlign: "center" }}>Line Items</th>
                <th style={{ textAlign: "center" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {receivable.map(po => (
                <tr key={po.id}>
                  <td style={{ fontWeight: 500 }}>{po.poNumber}</td>
                  <td className="op-text-muted op-text-xs" style={{ fontFamily: "monospace" }}>{po.vendorId.slice(0, 8)}…</td>
                  <td style={{ textAlign: "center" }}>
                    <span className={`op-badge ${STATUS_BADGE[po.status ?? "draft"] ?? "op-badge--neutral"}`}>
                      {(po.status ?? "draft").replace(/_/g, " ")}
                    </span>
                  </td>
                  <td style={{ textAlign: "center" }}>
                    {po.lineItems?.length ?? "—"}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <button
                      className="op-btn op-btn--sm op-btn--primary"
                      onClick={() => setSelectedPo(po)}
                    >
                      Receive Goods
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedPo && (
        <ReceiptForm po={selectedPo} onClose={() => setSelectedPo(null)} />
      )}
    </div>
  );
}

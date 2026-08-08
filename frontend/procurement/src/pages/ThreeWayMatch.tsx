import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import type { PurchaseOrder } from "@workspace/api-client-react";
import { Check, X } from "lucide-react";

interface MatchResult {
  status: "matched" | "quantity_mismatch" | "price_mismatch" | "partial_match";
  details: {
    poQuantity: number;
    receivedQuantity: number;
    invoicedQuantity: number;
    poUnitCost: number;
    invoicedUnitCost: number;
    quantityMatch: boolean;
    priceMatch: boolean;
  };
}

const STATUS_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  matched:           { bg: "var(--op-success-bg)", text: "var(--op-success)", label: "Matched" },
  quantity_mismatch: { bg: "var(--op-badge-red-bg)", text: "var(--op-danger)", label: "Quantity Mismatch" },
  price_mismatch:    { bg: "var(--op-badge-red-bg)", text: "var(--op-danger)", label: "Price Mismatch" },
  partial_match:     { bg: "var(--op-warning-bg)", text: "var(--op-warning)", label: "Partial Match" },
};

function MatchDialog({
  po,
  onClose,
}: {
  po: PurchaseOrder;
  onClose: () => void;
}) {
  const [invoiceId, setInvoiceId] = useState("");
  const [result, setResult] = useState<MatchResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const matchMutation = useMutation({
    mutationFn: async (invId: string) => {
      return customFetch<MatchResult>(`/api/procurement/purchase-orders/${po.id}/match-invoice`, {
        method: "POST",
        body: JSON.stringify({ invoiceId: invId }),
      });
    },
    onSuccess: (data) => {
      setResult(data);
      setError(null);
    },
    onError: (err: Error) => {
      setError(err.message);
      setResult(null);
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!invoiceId.trim()) return;
    matchMutation.mutate(invoiceId.trim());
  }

  const statusInfo = result ? STATUS_COLORS[result.status] : null;

  return (
    <div
      className="op-overlay"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="op-card" style={{ maxWidth: "36rem", width: "100%", margin: "2rem auto" }}>
        <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "var(--op-space-4)" }}>
          <h2>
            3-Way Match — {po.poNumber}
          </h2>
          <button
            onClick={onClose}
            className="op-btn op-btn--ghost op-btn--sm"
            style={{ fontSize: 18 }}
          >
            ×
          </button>
        </div>

        <div className="op-card__body" style={{ padding: "0 var(--op-space-4) var(--op-space-4)" }}>
        <form onSubmit={handleSubmit} className="op-filter-bar" style={{ marginBottom: 16, flexWrap: "nowrap" }}>
          <input
            className="op-input"
            style={{ flex: 1 }}
            placeholder="Vendor Invoice ID (UUID)"
            value={invoiceId}
            onChange={(e) => setInvoiceId(e.target.value)}
            required
          />
          <button
            type="submit"
            className="op-btn op-btn--primary op-btn--sm"
            disabled={matchMutation.isPending}
          >
            {matchMutation.isPending ? "Matching…" : "Match"}
          </button>
        </form>

        {error && (
          <div className="op-alert op-alert--danger" style={{ marginBottom: 12 }}>
            {error}
          </div>
        )}

        {result && statusInfo && (
          <div>
            <div
              className="op-section-card"
              style={{
                background: statusInfo.bg, color: statusInfo.text,
                padding: "10px 14px", fontWeight: 600,
                fontSize: 15, marginBottom: 16, textAlign: "center",
              }}
            >
              {statusInfo.label}
            </div>

            <div className="op-table-wrapper">
            <table className="op-table">
              <thead>
                <tr>
                  <th style={{ textAlign: "left" }}>Field</th>
                  <th style={{ textAlign: "right" }}>PO</th>
                  <th style={{ textAlign: "right" }}>Received</th>
                  <th style={{ textAlign: "right" }}>Invoiced</th>
                  <th style={{ textAlign: "center" }}>Match</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Quantity</td>
                  <td style={{ textAlign: "right" }}>{result.details.poQuantity}</td>
                  <td style={{ textAlign: "right" }}>{result.details.receivedQuantity}</td>
                  <td style={{ textAlign: "right" }}>{result.details.invoicedQuantity}</td>
                  <td style={{ textAlign: "center" }}>
                    {result.details.quantityMatch
                      ? <span className="op-badge op-badge--success" style={{ background: "none" }}><Check size={14} /></span>
                      : <span className="op-badge op-badge--danger" style={{ background: "none" }}><X size={14} /></span>}
                  </td>
                </tr>
                <tr>
                  <td>Unit Cost</td>
                  <td style={{ textAlign: "right" }}>
                    {Number(result.details.poUnitCost).toFixed(4)}
                  </td>
                  <td style={{ textAlign: "right" }}>—</td>
                  <td style={{ textAlign: "right" }}>
                    {Number(result.details.invoicedUnitCost).toFixed(4)}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    {result.details.priceMatch
                      ? <span className="op-badge op-badge--success" style={{ background: "none" }}><Check size={14} /></span>
                      : <span className="op-badge op-badge--danger" style={{ background: "none" }}><X size={14} /></span>}
                  </td>
                </tr>
              </tbody>
            </table>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

export default function ThreeWayMatch() {
  const { t: _t } = useTranslation();
  const { data: orders, isLoading } = useQuery<PurchaseOrder[]>({
    queryKey: ["procurement-pos"],
    queryFn: () => customFetch<PurchaseOrder[]>("/api/procurement/purchase-orders"),
  });

  const [selectedPo, setSelectedPo] = useState<PurchaseOrder | null>(null);

  const list = Array.isArray(orders) ? orders : [];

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
          <h1 className="op-page-title">3-Way Match</h1>
          <p className="op-page-subtitle">Match purchase orders, goods receipts, and vendor invoices before approving payment</p>
        </div>
      </div>

      <div className="op-stats-grid op-grid op-grid--3">
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">Total POs</div>
            <div className="op-stat-card__value">{list.length}</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">Received</div>
            <div className="op-stat-card__value">{list.filter(o => o.status === "received").length}</div>
          </div>
        </div>
        <div className="op-stat-card op-card op-card--pad-md">
          <div>
            <div className="op-stat-card__label">Partially Received</div>
            <div className="op-stat-card__value">{list.filter(o => o.status === "partially_received").length}</div>
          </div>
        </div>
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title">Purchase Orders</h2>
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : list.length === 0 ? (
        <div className="op-empty-state">No purchase orders found.</div>
      ) : (
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>PO #</th>
                <th style={{ textAlign: "left" }}>Vendor</th>
                <th style={{ textAlign: "right" }}>Total</th>
                <th style={{ textAlign: "center" }}>Status</th>
                <th style={{ textAlign: "center" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.map((po) => (
                <tr key={po.id}>
                  <td style={{ fontWeight: 500 }}>{po.poNumber}</td>
                  <td style={{ color: "var(--op-muted)" }}>{po.vendorId}</td>
                  <td style={{ textAlign: "right" }}>
                    {po.currency} {Number(po.total ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <span className={`op-badge ${STATUS_BADGE[po.status ?? "draft"] ?? "op-badge--neutral"}`}>
                      {(po.status ?? "draft").replace(/_/g, " ")}
                    </span>
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <button
                      className="op-btn op-btn--sm op-btn--secondary"
                      onClick={() => setSelectedPo(po)}
                    >
                      Match Invoice
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedPo && (
        <MatchDialog po={selectedPo} onClose={() => setSelectedPo(null)} />
      )}
    </div>
  );
}

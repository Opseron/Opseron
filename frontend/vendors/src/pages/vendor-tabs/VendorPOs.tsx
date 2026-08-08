import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { format } from "date-fns";

const STATUS_MAP: Record<string, { badge: string }> = {
  draft:     { badge: "op-badge--gray" },
  approved:  { badge: "op-badge--success" },
  sent:      { badge: "op-badge--info" },
  received:  { badge: "op-badge--success" },
  cancelled: { badge: "op-badge--danger" },
};

interface PurchaseOrder {
  id: string;
  poNumber?: string;
  status: string;
  totalAmount?: number;
  currency?: string;
  createdAt?: string;
  expectedDelivery?: string;
}

export default function VendorPOs() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data = [], isLoading } = useQuery<PurchaseOrder[]>({
    queryKey: ["vendor-purchase-orders", id],
    queryFn: () =>
      api.get(`/api/procurement/purchase-orders`, { params: { vendorId: id } }).then(r => {
        const d = r.data;
        return Array.isArray(d) ? d : (d?.items ?? d?.purchaseOrders ?? d?.data ?? []);
      }),
    enabled: !!id,
  });

  if (isLoading) return <div className="op-spinner op-spinner--md" style={{ margin: "2rem auto", display: "block" }} />;

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <h3 className="op-section-card__title">{t("vendors.purchaseOrders", "Purchase Orders")}</h3>
        <span className="op-text-sm op-text-muted">
          {data.length} {t("vendors.poAbbr", "PO")}{data.length !== 1 ? "s" : ""}
        </span>
      </div>
      {data.length === 0 ? (
        <div className="op-section-card__body op-text-center op-text-muted op-py-xl">
          {t("vendors.poNoLinked", "No purchase orders linked to this vendor")}
        </div>
      ) : (
        <div className="op-section-card__body" style={{ padding: 0 }}>
          <div className="op-table-wrapper">
            <table className="op-table">
              <thead>
                <tr>
                  {[t("vendors.poNumber", "PO Number"), t("common.status", "Status"), t("common.amount", "Amount"), t("vendors.expectedDelivery", "Expected Delivery"), t("common.createdAt", "Created")].map(col => (
                    <th key={col}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map(po => (
                  <tr key={po.id} className="op-table-tr--clickable"
                    onClick={() => navigate(`/procurement/purchase-orders`)}
                  >
                    <td className="op-font-semibold op-text-sm op-font-mono">
                      {po.poNumber ?? po.id.slice(0, 8)}
                    </td>
                    <td>
                      <span className={`op-badge ${STATUS_MAP[po.status]?.badge ?? "op-badge--gray"}`}>
                        {po.status}
                      </span>
                    </td>
                    <td className="op-font-semibold op-text-sm">
                      {po.currency ?? "USD"} {Number(po.totalAmount ?? 0).toLocaleString()}
                    </td>
                    <td className="op-text-sm op-text-muted">
                      {po.expectedDelivery ? format(new Date(po.expectedDelivery), "MMM d, yyyy") : "—"}
                    </td>
                    <td className="op-text-sm op-text-muted">
                      {po.createdAt ? format(new Date(po.createdAt), "MMM d, yyyy") : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
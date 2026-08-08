import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { format } from "date-fns";

const STATUS_MAP: Record<string, { badge: string }> = {
  draft:    { badge: "op-badge--gray" },
  sent:     { badge: "op-badge--info" },
  received: { badge: "op-badge--success" },
  expired:  { badge: "op-badge--danger" },
  cancelled: { badge: "op-badge--danger" },
};

interface RFQ {
  id: string;
  rfqNumber?: string;
  status: string;
  totalAmount?: number;
  currency?: string;
  createdAt?: string;
  dueDate?: string;
}

export default function VendorRFQs() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data = [], isLoading } = useQuery<RFQ[]>({
    queryKey: ["vendor-rfqs", id],
    queryFn: () =>
      api.get(`/api/procurement/rfq`, { params: { vendorId: id } }).then(r => {
        const d = r.data;
        return Array.isArray(d) ? d : (d?.items ?? d?.rfqs ?? d?.data ?? []);
      }),
    enabled: !!id,
  });

  if (isLoading) return <div className="op-spinner op-spinner--md" style={{ margin: "2rem auto", display: "block" }} />;

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <h3 className="op-section-card__title">{t("vendors.rfqHistory", "RFQ History")}</h3>
        <span className="op-text-sm op-text-muted">
          {data.length} {t("vendors.rfqCount", "RFQ")}{data.length !== 1 ? "s" : ""}
        </span>
      </div>
      {data.length === 0 ? (
        <div className="op-section-card__body op-text-center op-text-muted op-py-xl">
          {t("vendors.rfqNoLinked", "No RFQs linked to this vendor")}
        </div>
      ) : (
        <div className="op-section-card__body" style={{ padding: 0 }}>
          <div className="op-table-wrapper">
            <table className="op-table">
              <thead>
                <tr>
                  {[t("vendors.rfqNumber", "RFQ Number"), t("common.status", "Status"), t("common.amount", "Amount"), t("vendors.rfqDueDate", "Due Date"), t("common.createdAt", "Created")].map(col => (
                    <th key={col}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map(rfq => (
                  <tr key={rfq.id} className="op-table-tr--clickable"
                    onClick={() => navigate(`/procurement/rfq`)}
                  >
                    <td className="op-font-semibold op-text-sm op-font-mono">
                      {rfq.rfqNumber ?? rfq.id.slice(0, 8)}
                    </td>
                    <td>
                      <span className={`op-badge ${STATUS_MAP[rfq.status]?.badge ?? "op-badge--gray"}`}>
                        {rfq.status}
                      </span>
                    </td>
                    <td className="op-font-semibold op-text-sm">
                      {rfq.currency ?? "USD"} {Number(rfq.totalAmount ?? 0).toLocaleString()}
                    </td>
                    <td className="op-text-sm op-text-muted">
                      {rfq.dueDate ? format(new Date(rfq.dueDate), "MMM d, yyyy") : "—"}
                    </td>
                    <td className="op-text-sm op-text-muted">
                      {rfq.createdAt ? format(new Date(rfq.createdAt), "MMM d, yyyy") : "—"}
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
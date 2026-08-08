import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { equipmentApi } from "../../api";
import { format } from "date-fns";

const STATUS_BADGE_VARIANTS: Record<string, string> = {
  draft:       "gray",
  scheduled:   "blue",
  in_progress: "yellow",
  on_hold:     "yellow",
  completed:   "green",
  cancelled:   "red",
};

export default function EquipmentServiceOrders() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: history = [], isLoading } = useQuery({
    queryKey: ["equipment-history", id],
    queryFn: () => equipmentApi.serviceHistory(id!),
    enabled: !!id,
  });

  const orders: Record<string, unknown>[] = Array.isArray(history) ? history : [];

  if (isLoading) return <div className="op-spinner op-spinner--md op-mx-auto op-my-xl" />;

  return (
    <div>
      <div className="op-section-card">
        <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
          <h3 className="op-section-card__title">Service History</h3>
          <span className="op-text-sm op-text-muted">
            {orders.length} order{orders.length !== 1 ? "s" : ""}
          </span>
        </div>
        {orders.length === 0 ? (
          <div className="op-section-card__body op-text-center op-text-muted op-py-xl">
            No service history for this equipment
          </div>
        ) : (
          <div className="op-section-card__body op-p-0">
            <div className="op-table-wrapper">
              <table className="op-table">
                <thead>
                  <tr>
                    {["Title", "Type", "Status", "Date"].map(col => (
                      <th key={col}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {orders.map(order => (
                    <tr
                      key={String(order["id"])}
                      className="op-table-tr--clickable"
                      onClick={() => navigate(`/service/list/${order["id"]}`)}
                    >
                      <td className="op-font-semibold op-text-sm">{String(order["title"] ?? "—")}</td>
                      <td className="op-text-sm op-text-muted">{String(order["type"] ?? "—").replace(/_/g, " ")}</td>
                      <td>
                        <span className={`op-badge op-badge--${STATUS_BADGE_VARIANTS[String(order["status"])] ?? "gray"}`}>
                          {String(order["status"] ?? "").replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="op-text-sm op-text-muted">
                        {order["createdAt"] ? format(new Date(String(order["createdAt"])), "MMM d, yyyy") : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
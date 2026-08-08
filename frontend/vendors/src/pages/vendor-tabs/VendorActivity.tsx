import React from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { format } from "date-fns";

interface ActivityEvent {
  id: string;
  type: string;
  description: string;
  createdAt: string;
  userId?: string;
  userName?: string;
}

const EVENT_LABEL: Record<string, string> = {
  created: "New",
  updated: "Upd",
  evaluated: "Eval",
  rfq_sent: "RFQ",
  po_created: "PO",
};

export default function VendorActivity() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data = [], isLoading } = useQuery<ActivityEvent[]>({
    queryKey: ["vendor-activity", id],
    queryFn: () =>
      api.get(`/api/vendors/${id}/activity`).then(r => {
        const d = r.data;
        return Array.isArray(d) ? d : (d?.items ?? d?.activities ?? d?.data ?? []);
      }),
    enabled: !!id,
  });

  if (isLoading) return <div className="op-spinner op-spinner--md" style={{ margin: "2rem auto", display: "block" }} />;

  return (
    <div className="op-section-card">
      <div className="op-section-card__header"><h3 className="op-section-card__title">{t("common.activity", "Activity Timeline")}</h3></div>
      {data.length === 0 ? (
        <div className="op-section-card__body op-text-center op-text-muted op-py-xl">
          {t("vendors.noActivity", "No activity recorded yet")}
        </div>
      ) : (
        <div className="op-section-card__body op-stack op-stack--gap-md">
          {data.map(event => (
            <div key={event.id} className="op-inline op-inline--gap-md">
              <div className="op-w-8 op-h-8 op-rounded-full op-bg op-inline op-inline--align-center op-inline--justify-center op-text-sm op-flex-shrink-0">
                {EVENT_LABEL[event.type] ?? event.type.slice(0, 3).toUpperCase()}
              </div>
              <div className="op-flex-1 op-min-w-0">
                <div className="op-font-medium op-text-sm">{event.description}</div>
                <div className="op-text-xs op-text-muted op-mt-xs">
                  {event.userName && <span>{event.userName} · </span>}
                  {format(new Date(event.createdAt), "MMM d, yyyy 'at' h:mm a")}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
import React from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ActivityTimeline } from "@shared/components/ActivityTimeline";
import type { TimelineEvent } from "@shared/components/ActivityTimeline";
import { customFetch } from "@workspace/api-client-react";

export default function TicketActivityTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data, isLoading } = useQuery<{ events: TimelineEvent[] }>({
    queryKey: ["ticket-timeline", id],
    queryFn: () =>
      customFetch<{ events: TimelineEvent[] }>(`/api/collab/graph/timeline/ticket/${id}`).catch(() => ({ events: [] })),
    enabled: !!id,
    retry: false,
  });

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("tickets.activityTimeline", "Activity Timeline")}</span>
      </div>
      <div className="op-section-card__body">
      <ActivityTimeline
        events={data?.events ?? []}
        isLoading={isLoading}
        emptyMessage={t("tickets.noActivity", "No activity recorded for this ticket yet")}
      />
      </div>
    </div>
  );
}

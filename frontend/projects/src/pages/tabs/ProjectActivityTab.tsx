import React from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ActivityTimeline } from "@shared/components/ActivityTimeline";
import type { TimelineEvent } from "@shared/components/ActivityTimeline";
import { customFetch } from "@workspace/api-client-react";

export default function ProjectActivityTab() {
  const { id } = useParams<{ id: string }>();

  const { data, isLoading } = useQuery<{ events: TimelineEvent[] }>({
    queryKey: ["project-timeline", id],
    queryFn: () =>
      customFetch<{ events: TimelineEvent[] }>(`/api/collab/graph/timeline/project/${id}`).catch(() => ({ events: [] })),
    enabled: !!id,
    retry: false,
  });

  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 16 }}>Activity Timeline</div>
      <ActivityTimeline
        events={data?.events ?? []}
        isLoading={isLoading}
        emptyMessage="No activity recorded for this project yet"
      />
    </div>
  );
}

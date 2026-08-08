import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import api from "../lib/apiClient";

interface ActivityEntry {
  id: string;
  userId: string;
  activityType: string;
  description: string;
  createdAt: string;
  authorName?: string;
}

export function ActivityFeed({ resourceType, resourceId }: { resourceType: string; resourceId: string }) {
  const { t } = useTranslation();
  const { data = [], isLoading } = useQuery<ActivityEntry[]>({
    queryKey: ["activity", resourceType, resourceId],
    queryFn: () =>
      api.get(`/api/collab/activity?resourceType=${resourceType}&resourceId=${resourceId}`)
        .then(r => Array.isArray(r.data) ? r.data : r.data?.entries ?? [])
        .catch(() => []),
    staleTime: 30_000 });

  if (isLoading) return <div className="op-spinner" style={{ margin: "1rem auto" }} />;

  if (!data.length) return (
    <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--op-text-muted)", fontSize: "0.875rem" }}>
      {t("activityFeed.empty", "No activity yet.")}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
      {data.map((entry: ActivityEntry) => (
        <div key={entry.id} style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start" }}>
          <div style={{
            width: 28, height: 28, borderRadius: "50%", background: "var(--op-accent-500)",
            color: "#fff", display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "0.6875rem", fontWeight: 700, flexShrink: 0 }}>
            {(entry.authorName ?? "?").slice(0, 2).toUpperCase()}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: "0.8125rem", color: "var(--op-text)" }}>{entry.description}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--op-text-muted)", marginTop: 2 }}>
              {new Date(entry.createdAt).toLocaleString()}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

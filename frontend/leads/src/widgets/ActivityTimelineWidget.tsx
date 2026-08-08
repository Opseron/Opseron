import React from "react";
import { useTranslation } from "react-i18next";
import { ActivityTimeline } from "../components/ActivityTimeline";
import type { ActivityItem } from "../components/ActivityTimeline";

interface ActivityTimelineData {
  items?: ActivityItem[];
}

export function ActivityTimelineWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const d = data as ActivityTimelineData | null;
  const items = d?.items ?? (Array.isArray(data) ? (data as ActivityItem[]) : []);

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>{t("leads.failedToLoadActivity", "Failed to load activity timeline")}</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8, overflowY: "auto" }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>{t("leads.recentActivity", "Recent Activity")}</div>
      <ActivityTimeline items={items} isLoading={isLoading} />
    </div>
  );
}

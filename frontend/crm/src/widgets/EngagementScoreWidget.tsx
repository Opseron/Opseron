import React from "react";
import { useTranslation } from "react-i18next";

interface EngagementData {
  score?: number;
  lastContacted?: string;
  emailOpens?: number;
  emailClicks?: number;
  meetingsAttended?: number;
}

function scoreColor(score: number, t: (key: string, defaultValue: string) => string): { color: string; label: string } {
  if (score >= 70) return { color: "var(--op-success)", label: t("crm.engagement.high", "High") };
  if (score >= 40) return { color: "var(--op-badge-amber)", label: t("crm.engagement.medium", "Medium") };
  return { color: "var(--op-badge-red)", label: t("crm.engagement.low", "Low") };
}

export function EngagementScoreWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("crm");
  const d = data as EngagementData | null;

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>{t("widgets.failedToLoadData", "Failed to load engagement data")}</div>
      </div>
    );
  }

  const score = d?.score ?? 0;
  const { color, label } = scoreColor(score, t);

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>{t("widgets.engagementScore", "Engagement Score")}</div>
      {isLoading ? (
        <div style={{ height: 48, background: "var(--op-bg)", borderRadius: 6 }} />
      ) : !d ? (
        <div style={{ color: "var(--op-muted)", fontSize: 12 }}>{t("crm.noEngagementData", "No engagement data")}</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <span style={{ fontSize: 28, fontWeight: 700, color, lineHeight: 1 }}>{score}</span>
            <span style={{ fontSize: 12, fontWeight: 600, color }}>{label}</span>
          </div>
          <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
            <div style={{ textAlign: "center", padding: "4px 2px", background: "var(--op-bg)", borderRadius: 4 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--op-text)" }}>{d.emailOpens ?? 0}</div>
              <div style={{ fontSize: 9, color: "var(--op-muted)" }}>{t("crm.opens", "Opens")}</div>
            </div>
            <div style={{ textAlign: "center", padding: "4px 2px", background: "var(--op-bg)", borderRadius: 4 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--op-text)" }}>{d.emailClicks ?? 0}</div>
              <div style={{ fontSize: 9, color: "var(--op-muted)" }}>{t("crm.clicks", "Clicks")}</div>
            </div>
            <div style={{ textAlign: "center", padding: "4px 2px", background: "var(--op-bg)", borderRadius: 4 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--op-text)" }}>{d.meetingsAttended ?? 0}</div>
              <div style={{ fontSize: 9, color: "var(--op-muted)" }}>{t("crm.meetings", "Meetings")}</div>
            </div>
          </div>
          {d.lastContacted && (
            <div style={{ fontSize: 10, color: "var(--op-muted)" }}>
              {t("crm.lastContacted", "Last contacted: {{date}}", { date: new Date(d.lastContacted).toLocaleDateString() })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

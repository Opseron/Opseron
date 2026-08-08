import React from "react";
import { useTranslation } from "react-i18next";
import { LeadScoreBadge } from "../components/LeadScoreBadge";
import type { ScoreBreakdownItem } from "../components/LeadScoreBadge";

interface LeadScoreData {
  score?: number;
  breakdown?: ScoreBreakdownItem[];
  avgScore?: number;
  hotCount?: number;
  warmCount?: number;
  coldCount?: number;
}

export function LeadScoreBadgeWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const d = data as LeadScoreData | null;

  if (isLoading) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ height: 12, width: "50%", background: "var(--op-bg)", borderRadius: 4 }} />
        <div style={{ height: 24, width: "30%", background: "var(--op-bg)", borderRadius: 4 }} />
        <div style={{ height: 12, width: "70%", background: "var(--op-bg)", borderRadius: 4 }} />
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>{t("leads.failedToLoadScore", "Failed to load score data")}</div>
      </div>
    );
  }

  const avgScore = d?.avgScore ?? 0;
  const hot = d?.hotCount ?? 0;
  const warm = d?.warmCount ?? 0;
  const cold = d?.coldCount ?? 0;

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>{t("leads.leadScoreOverview", "Lead Score Overview")}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 11, color: "var(--op-muted)" }}>{t("leads.avgScore", "Avg Score")}</span>
        <LeadScoreBadge score={avgScore} breakdown={d?.breakdown ?? []} size="md" />
      </div>
      <div style={{ display: "flex", gap: 12, fontSize: 11 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <span style={{ fontWeight: 700, color: "var(--op-success)", fontSize: 16 }}>{hot}</span>
          <span style={{ color: "var(--op-muted)" }}>{t("leads.hot", "Hot")}</span>
        </div>
        <div style={{ width: 1, background: "var(--op-border-light)" }} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <span style={{ fontWeight: 700, color: "var(--op-warning)", fontSize: 16 }}>{warm}</span>
          <span style={{ color: "var(--op-muted)" }}>{t("leads.warm", "Warm")}</span>
        </div>
        <div style={{ width: 1, background: "var(--op-border-light)" }} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <span style={{ fontWeight: 700, color: "var(--op-danger)", fontSize: 16 }}>{cold}</span>
          <span style={{ color: "var(--op-muted)" }}>{t("leads.cold", "Cold")}</span>
        </div>
      </div>
    </div>
  );
}

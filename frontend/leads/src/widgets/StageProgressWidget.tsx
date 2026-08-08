import React from "react";
import { useTranslation } from "react-i18next";
import { StageProgressBar } from "../components/StageProgressBar";
import type { StageEntry } from "../components/StageProgressBar";

interface StageProgressData {
  stages?: StageEntry[];
  currentStage?: string;
  allStages?: string[];
  opportunityName?: string;
}

export function StageProgressWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const d = data as StageProgressData | null;

  if (isLoading) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ height: 12, width: "40%", background: "var(--op-bg)", borderRadius: 4 }} />
        <div style={{ height: 24, background: "var(--op-bg)", borderRadius: 4 }} />
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>{t("leads.failedToLoadStage", "Failed to load stage data")}</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>{t("leads.dealStageProgress", "Deal Stage Progress")}</div>
      {d?.opportunityName && (
        <div style={{ fontSize: 11, color: "var(--op-muted)" }}>{d.opportunityName}</div>
      )}
      <StageProgressBar
        stages={d?.stages ?? []}
        currentStage={d?.currentStage ?? ""}
        allStages={d?.allStages}
      />
    </div>
  );
}

import React from "react";
import { useTranslation } from "react-i18next";
import { DealRiskBadge } from "../components/DealRiskBadge";
import type { RiskFactor } from "../components/DealRiskBadge";

interface RiskData {
  score?: number;
  factors?: RiskFactor[];
  atRiskCount?: number;
  avgRiskScore?: number;
}

export function OpportunityRiskWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const d = data as RiskData | null;

  if (isLoading) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ height: 12, width: "50%", background: "var(--op-bg)", borderRadius: 4 }} />
        <div style={{ height: 24, width: "30%", background: "var(--op-bg)", borderRadius: 4 }} />
      </div>
    );
  }

  const atRisk = d?.atRiskCount ?? 0;
  const avgScore = d?.avgRiskScore ?? 0;

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)", marginBottom: 8 }}>{t("leads.dealRiskOverview", "Deal Risk Overview")}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1 }}>
        <div>
          <div style={{ fontSize: 28, fontWeight: 700, color: atRisk > 0 ? "var(--op-danger)" : "var(--op-success)", lineHeight: 1 }}>{atRisk}</div>
          <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 2 }}>{t("leads.atRiskDeals", "At-risk deals")}</div>
        </div>
        <div style={{ width: 1, height: 40, background: "var(--op-border-light)" }} />
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <DealRiskBadge score={avgScore} size="sm" />
          </div>
          <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 2 }}>{t("leads.avgRiskScore", "Avg risk score")}</div>
        </div>
      </div>
    </div>
  );
}

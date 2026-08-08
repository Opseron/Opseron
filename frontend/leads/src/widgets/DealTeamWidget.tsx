import React from "react";
import { useTranslation } from "react-i18next";
import { DealTeamPanel } from "../components/DealTeamPanel";
import type { DealTeamMember } from "../components/DealTeamPanel";

interface DealTeamData {
  members?: DealTeamMember[];
}

export function DealTeamWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const d = data as DealTeamData | null;
  const members = d?.members ?? (Array.isArray(data) ? (data as DealTeamMember[]) : []);

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>{t("leads.failedToLoadDealTeam", "Failed to load deal team")}</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8, overflowY: "auto" }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>{t("leads.dealTeam", "Deal Team")}</div>
      <DealTeamPanel members={members} isLoading={isLoading} />
    </div>
  );
}

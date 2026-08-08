import React from "react";
import { useTranslation } from "react-i18next";
import { NextActionCard } from "../components/NextActionCard";

interface NextActionData {
  action?: string;
  reason?: string;
  dueDate?: string;
  opportunityName?: string;
}

export function NextActionWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const d = data as NextActionData | null;

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>{t("leads.failedToLoadNextAction", "Failed to load next action")}</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>{t("leads.nextBestAction", "Next Best Action")}</div>
      {d?.opportunityName && (
        <div style={{ fontSize: 11, color: "var(--op-muted)", marginBottom: 2 }}>{d.opportunityName}</div>
      )}
      <NextActionCard
        action={d?.action}
        reason={d?.reason}
        dueDate={d?.dueDate}
        isLoading={isLoading}
      />
    </div>
  );
}

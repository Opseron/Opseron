import React from "react";
import { useTranslation } from "react-i18next";
import { FieldHistoryTable } from "../components/FieldHistoryTable";
import type { FieldHistoryEntry } from "../components/FieldHistoryTable";

interface FieldHistoryData {
  history?: FieldHistoryEntry[];
}

export function FieldHistoryWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const d = data as FieldHistoryData | null;
  const history = d?.history ?? (Array.isArray(data) ? (data as FieldHistoryEntry[]) : []);

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>{t("leads.failedToLoadFieldHistory", "Failed to load field history")}</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8, overflowY: "auto" }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>{t("leads.fieldChangeHistory", "Field Change History")}</div>
      <FieldHistoryTable history={history} isLoading={isLoading} />
    </div>
  );
}

import React from "react";
import { useTranslation } from "react-i18next";

interface ForecastTotals {
  pipeline: number;
  bestCase: number;
  commit: number;
  closedWon: number;
  quota: number;
}

function fmt(v: number) {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
  return `$${v.toLocaleString()}`;
}

export function ForecastQuotaWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const totals = (data as { totals?: ForecastTotals })?.totals ?? {
    pipeline: 0, bestCase: 0, commit: 0, closedWon: 0, quota: 0 };

  const attainment = totals.quota > 0 ? Math.round((totals.closedWon / totals.quota) * 100) : 0;
  const color = attainment >= 100 ? "var(--op-success)" : attainment >= 75 ? "var(--op-warning)" : "var(--op-danger)";

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>{t("leads.forecastVsQuota", "Forecast vs. Quota")}</div>
      {isLoading ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div className="op-spinner" />
        </div>
      ) : error ? (
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>{t("widgets.failedToLoadData", "Failed to load")}</div>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 11, color: "var(--op-muted)" }}>{t("leads.closedWon", "Closed Won")}</span>
            <span style={{ fontSize: 18, fontWeight: 700, color: "var(--op-success)" }}>{fmt(totals.closedWon)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 11, color: "var(--op-muted)" }}>{t("leads.quota", "Quota")}</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: "var(--op-text)" }}>{totals.quota > 0 ? fmt(totals.quota) : "—"}</span>
          </div>
          {totals.quota > 0 && (
            <>
              <div style={{ height: 6, borderRadius: 3, background: "var(--op-bg)", overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${Math.min(attainment, 100)}%`, background: color, transition: "width 0.3s" }} />
              </div>
              <div style={{ fontSize: 11, color, fontWeight: 700, textAlign: "right" }}>{t("leads.attainment", "{{attainment}}% attainment", { attainment })}</div>
            </>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--op-muted)", borderTop: "1px solid var(--op-bg)", paddingTop: 8 }}>
            <span>{t("leads.commit", "Commit")}: <strong style={{ color: "var(--op-warning)" }}>{fmt(totals.commit)}</strong></span>
            <span>{t("leads.pipeline", "Pipeline")}: <strong style={{ color: "var(--op-info)" }}>{fmt(totals.pipeline)}</strong></span>
          </div>
        </>
      )}
    </div>
  );
}

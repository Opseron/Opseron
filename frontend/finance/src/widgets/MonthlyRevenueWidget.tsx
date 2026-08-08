import React from "react";
import { useTranslation } from "react-i18next";

interface RevenuePoint {
  month: string;
  revenue: number;
}

export function MonthlyRevenueWidget({ data, isLoading: _isLoading, error: _error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const items = (data as RevenuePoint[]) ?? [];
  const max = items.length > 0 ? Math.max(...items.map((d) => d.revenue)) : 1;

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)", marginBottom: 12 }}>{t("finance.monthlyRevenue", "Monthly Revenue")}</div>
      {items.length === 0 ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--op-muted)", fontSize: 12 }}>{t("noData", "No data")}</div>
      ) : (
        <div style={{ flex: 1, display: "flex", alignItems: "flex-end", gap: 4 }}>
          {items.map((d, i) => (
            <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
              <div
                style={{
                  width: "100%",
                  background: "var(--op-chart-1)",
                  borderRadius: "3px 3px 0 0",
                  height: `${Math.max(4, (d.revenue / max) * 80)}px`,
                  opacity: 0.85 }}
              />
              <span style={{ fontSize: 9, color: "var(--op-muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>{d.month}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

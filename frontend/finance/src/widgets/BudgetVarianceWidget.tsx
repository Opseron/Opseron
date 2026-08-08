import React from "react";
import { useTranslation } from "react-i18next";

interface VarianceItem {
  category: string;
  budget: number;
  actual: number;
}

export function BudgetVarianceWidget({ data }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const raw = data as { budgets?: Array<{ id: string; name: string }>; lines?: number; summary?: { totalPlanned: string; totalActual: string; totalVariance: string; overrunCount: number } } | VarianceItem[] | null | undefined;

  // Handle both array shape (legacy) and object shape from /budgets/variance
  let items: VarianceItem[] = [];
  if (Array.isArray(raw)) {
    items = raw;
  } else if (raw && typeof raw === "object" && "summary" in raw && raw.summary) {
    const s = raw.summary;
    items = [{
      category: t("finance.total", "Total"),
      budget: parseFloat(s.totalPlanned ?? "0"),
      actual: parseFloat(s.totalActual ?? "0") }];
  }
  const max = items.length > 0 ? Math.max(...items.flatMap((d) => [d.budget, d.actual])) : 1;

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)", marginBottom: 12 }}>{t("finance.budgetVariance", "Budget Variance")}</div>
      {items.length === 0 ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--op-muted)", fontSize: 12 }}>{t("widgets.noData", "No data")}</div>
      ) : (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8, overflowY: "auto" }}>
          {items.map((d, i) => (
            <div key={i}>
              <div style={{ fontSize: 11, color: "var(--op-muted)", marginBottom: 3 }}>{d.category}</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span style={{ fontSize: 9, color: "var(--op-chart-1)", width: 36 }}>{t("finance.budget", "Budget")}</span>
                  <div style={{ flex: 1, background: "var(--op-bg)", borderRadius: 2, height: 6 }}>
                    <div style={{ width: `${(d.budget / max) * 100}%`, background: "var(--op-chart-1)", height: "100%", borderRadius: 2 }} />
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span style={{ fontSize: 9, color: "var(--op-warning)", width: 36 }}>{t("finance.actual", "Actual")}</span>
                  <div style={{ flex: 1, background: "var(--op-bg)", borderRadius: 2, height: 6 }}>
                    <div style={{ width: `${(d.actual / max) * 100}%`, background: d.actual > d.budget ? "var(--op-danger)" : "var(--op-success)", height: "100%", borderRadius: 2 }} />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

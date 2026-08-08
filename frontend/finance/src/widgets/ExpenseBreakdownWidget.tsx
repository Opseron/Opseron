import React from "react";
import { useTranslation } from "react-i18next";

interface ExpenseRow { category?: string; title?: string; totalAmount?: string | number; amount?: string | number; }

const COLORS = ["var(--op-chart-1)", "var(--op-warning)", "var(--op-success)", "var(--op-danger)", "var(--op-info)", "var(--op-chart-3)", "var(--op-chart-6)"];

export function ExpenseBreakdownWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const rows = (Array.isArray(data) ? data : []) as ExpenseRow[];

  const items = rows.map(r => ({
    label: r.category ?? r.title ?? t("finance.other", "Other"),
    value: parseFloat(String(r.totalAmount ?? r.amount ?? "0")) })).filter(i => i.value > 0).sort((a, b) => b.value - a.value).slice(0, 6);

  const total = items.reduce((s, i) => s + i.value, 0);
  const fmt = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ fontSize: 11, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 10 }}>{t("finance.expenseBreakdown", "Expense Breakdown")}</div>
      {isLoading ? (
        <div style={{ flex: 1, background: "var(--op-bg)", borderRadius: 6 }} />
      ) : items.length === 0 ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--op-muted)", fontSize: 12 }}>{t("widgets.noData", "No data")}</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {items.map((item, i) => (
            <div key={item.label} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: COLORS[i % COLORS.length], flexShrink: 0 }} />
              <div style={{ flex: 1, fontSize: 12, color: "var(--op-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.label}</div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>{fmt(item.value)}</div>
              <div style={{ fontSize: 10, color: "var(--op-muted)", width: 32, textAlign: "right" }}>{total > 0 ? `${Math.round(item.value / total * 100)}%` : ""}</div>
            </div>
          ))}
          <div style={{ borderTop: "1px solid var(--op-border)", paddingTop: 6, display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}>
            <span>{t("finance.total", "Total")}</span><span>{fmt(total)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

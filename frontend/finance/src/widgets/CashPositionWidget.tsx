import React from "react";
import { useTranslation } from "react-i18next";

interface CashPoint { month: string; inflow: number; outflow: number; }
interface CashFlowData { inflows?: number; outflows?: number; netCashFlow?: number; points?: CashPoint[]; }

export function CashPositionWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const d = data as CashFlowData | null;
  const net = d?.netCashFlow ?? 0;
  const inflows = d?.inflows ?? 0;
  const outflows = d?.outflows ?? 0;
  const isPositive = net >= 0;

  const fmt = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
      <div style={{ fontSize: 11, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>{t("finance.cashPosition", "Cash Position")}</div>
      {isLoading ? (
        <div style={{ height: 40, background: "var(--op-bg)", borderRadius: 6, animation: "pulse 1.5s infinite" }} />
      ) : (
        <>
          <div style={{ fontSize: 26, fontWeight: 700, color: isPositive ? "var(--op-success)" : "var(--op-danger)" }}>{fmt(net)}</div>
          <div style={{ display: "flex", gap: 16, marginTop: 8 }}>
            <div>
              <div style={{ fontSize: 10, color: "var(--op-muted)" }}>{t("finance.inflows", "Inflows")}</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--op-success)" }}>{fmt(inflows)}</div>
            </div>
            <div>
              <div style={{ fontSize: 10, color: "var(--op-muted)" }}>{t("finance.outflows", "Outflows")}</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--op-danger)" }}>{fmt(outflows)}</div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

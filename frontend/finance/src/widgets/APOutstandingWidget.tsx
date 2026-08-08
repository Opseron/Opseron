import React from "react";

export function APOutstandingWidget({ data }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const d = data as
    | { total?: number; count?: number }
    | Array<{ outstandingBalance?: number | string; outstanding_balance?: number | string; total?: number | string; amount?: number | string }>
    | null;

  const count =
    Array.isArray(d) ? d.length : typeof d === "object" && d !== null && typeof (d as { count?: unknown }).count === "number"
      ? (d as { count: number }).count
      : 0;

  const total =
    Array.isArray(d)
      ? d.reduce((sum, row) => {
          const v =
            row.outstandingBalance ??
            row.outstanding_balance ??
            row.total ??
            row.amount;
          const n = typeof v === "number" ? v : parseFloat(String(v ?? "0"));
          return sum + (Number.isFinite(n) ? n : 0);
        }, 0)
      : typeof d === "object" && d !== null && typeof (d as { total?: unknown }).total !== "undefined"
        ? (() => {
            const v = (d as { total?: unknown }).total;
            const n = typeof v === "number" ? v : parseFloat(String(v ?? "0"));
            return Number.isFinite(n) ? n : 0;
          })()
        : 0;
  const formatted = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(total);

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div style={{ fontSize: 11, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>AP Outstanding</div>
      <div style={{ fontSize: 26, fontWeight: 700, color: "var(--op-text)" }}>{formatted}</div>
      <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 4 }}>{count} invoice{count !== 1 ? "s" : ""} pending</div>
    </div>
  );
}

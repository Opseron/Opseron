import React from "react";

interface ARRow { id?: string; name?: string; clientName?: string; client_name?: string; invoiceNumber?: string; amount?: number | string; totalAmount?: number | string; agingPercent?: number | string; aging?: number | string; daysOverdue?: number; }

const fmt = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n);
const fmtCur = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

export function AccountsReceivableAgingWidget({ data, isLoading }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const rows = (Array.isArray(data) ? data : []) as ARRow[];
  const items = rows.slice(0, 6).map((r, i) => ({
    id: r.id ?? `ar-row-${i}`,
    name: r.invoiceNumber ?? r.name ?? r.clientName ?? r.client_name ?? "Unknown",
    amount: parseFloat(String(r.amount ?? r.totalAmount ?? "0")),
    agingPct: parseFloat(String(r.agingPercent ?? r.aging ?? "0")),
    daysOverdue: r.daysOverdue ?? 0 }));
  const total = items.reduce((s, i) => s + i.amount, 0);

  if (isLoading) return <div className="op-skeleton" style={{ width: "100%", height: 200, borderRadius: 4 }} />;

  if (items.length === 0) {
    return (
      <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 8, color: "var(--op-muted)" }}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
        <span style={{ fontSize: 13 }}>No outstanding receivables</span>
        <span style={{ fontSize: 11, color: "var(--op-gray-400)" }}>All invoices are paid or no invoices exist</span>
      </div>
    );
  }

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ flex: 1, overflowY: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--op-border)" }}>
              <th style={{ textAlign: "left",  padding: "3px 8px 5px", fontSize: 10, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Invoice</th>
              <th style={{ textAlign: "right", padding: "3px 8px 5px", fontSize: 10, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Amount</th>
              <th style={{ textAlign: "right", padding: "3px 8px 5px", fontSize: 10, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Days Overdue</th>
            </tr>
          </thead>
          <tbody>
            {items.map(item => (
              <tr key={item.id} style={{ borderBottom: "1px solid var(--op-bg)" }}
                onMouseEnter={e => (e.currentTarget.style.background = "var(--op-accent-lt)")}
                onMouseLeave={e => (e.currentTarget.style.background = "")}>
                <td style={{ padding: "5px 8px", color: "var(--op-accent)", fontWeight: 600, cursor: "pointer" }}>{item.name}</td>
                <td style={{ padding: "5px 8px", textAlign: "right", fontWeight: 600, color: "var(--op-text)" }}>{fmt(item.amount)}</td>
                <td style={{ padding: "5px 8px", textAlign: "right", color: item.daysOverdue > 60 ? "var(--op-danger)" : item.daysOverdue > 30 ? "var(--op-warning)" : "var(--op-secondary)", fontWeight: item.daysOverdue > 0 ? 600 : 400 }}>
                  {item.daysOverdue > 0 ? `${item.daysOverdue}d` : "Current"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--op-border)", display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700, color: "var(--op-text)" }}>
        <span>Total Outstanding</span>
        <span style={{ color: "var(--op-accent)" }}>{fmtCur(total)}</span>
      </div>
    </div>
  );
}


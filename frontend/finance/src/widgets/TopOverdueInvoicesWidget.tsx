import React from "react";

interface OverdueInvoice {
  id?: string; clientName?: string; client_name?: string; vendor?: string; name?: string; invoiceNumber?: string;
  amount?: number | string; totalAmount?: number | string; outstanding?: number | string;
  dueDate?: string; due_date?: string;
  daysOverdue?: number; days_overdue?: number;
  currency?: string;
}

const fmt = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

function DaysBadge({ days }: { days: number }) {
  const bg = days >= 20 ? "var(--op-danger)" : days >= 10 ? "var(--op-warning)" : "var(--op-success)";
  return (
    <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 26, height: 18, borderRadius: 3, background: bg, color: "#fff", fontSize: 11, fontWeight: 700, padding: "0 5px" }}>
      {days}
    </span>
  );
}

export function TopOverdueInvoicesWidget({ data, isLoading, onCreateInvoice, onViewAll }: { data: unknown; isLoading: boolean; error: Error | null; onCreateInvoice?: () => void; onViewAll?: () => void }) {
  const rows = (Array.isArray(data) ? data : []) as OverdueInvoice[];
  const items = rows.slice(0, 5).map((r, i) => ({
    id: r.id ?? `overdue-${i}`,
    client: r.invoiceNumber ?? r.clientName ?? r.client_name ?? r.vendor ?? r.name ?? "Unknown",
    amount: parseFloat(String(r.outstanding ?? r.amount ?? r.totalAmount ?? "0")),
    dueDate: r.dueDate ?? r.due_date ?? "—",
    days: r.daysOverdue ?? r.days_overdue ?? 0 }));

  if (isLoading) return <div className="op-skeleton" style={{ width: "100%", height: 200, borderRadius: 4 }} />;

  if (items.length === 0) {
    return (
      <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 8, color: "var(--op-muted)" }}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          <span style={{ fontSize: 13 }}>No overdue invoices</span>
          <span style={{ fontSize: 11, color: "var(--op-gray-400)" }}>All receivables are current</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--op-border)" }}>
          <button type="button" onClick={onCreateInvoice}
            style={{ height: 26, padding: "0 12px", borderRadius: 4, border: "1px solid var(--op-accent)", background: "#fff", color: "var(--op-accent)", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
            Create Invoice
          </button>
          <button type="button" onClick={onViewAll}
            style={{ background: "none", border: "none", color: "var(--op-accent)", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", padding: 0 }}>
            View All →
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ flex: 1, overflowY: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--op-border)" }}>
              {["Invoice", "Amount", "Due Date", "Days Overdue"].map(h => (
                <th key={h} style={{ textAlign: "left", padding: "3px 8px 5px", fontSize: 10, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", whiteSpace: "nowrap" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map(item => (
              <tr key={item.id} style={{ borderBottom: "1px solid var(--op-bg)" }}
                onMouseEnter={e => (e.currentTarget.style.background = "var(--op-accent-lt)")}
                onMouseLeave={e => (e.currentTarget.style.background = "")}>
                <td style={{ padding: "5px 8px", color: "var(--op-accent)", fontWeight: 600, cursor: "pointer" }}>{item.client}</td>
                <td style={{ padding: "5px 8px", fontWeight: 600, color: "var(--op-text)" }}>{fmt(item.amount)}</td>
                <td style={{ padding: "5px 8px", color: "var(--op-secondary)" }}>
                  {item.dueDate !== "—" ? new Date(item.dueDate).toLocaleDateString() : "—"}
                </td>
                <td style={{ padding: "5px 8px" }}><DaysBadge days={item.days} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--op-border)" }}>
        <button type="button" onClick={onCreateInvoice}
          style={{ height: 26, padding: "0 12px", borderRadius: 4, border: "1px solid var(--op-accent)", background: "#fff", color: "var(--op-accent)", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
          onMouseEnter={e => (e.currentTarget.style.background = "var(--op-accent-lt)")}
          onMouseLeave={e => (e.currentTarget.style.background = "#fff")}>
          Create Invoice
        </button>
        <button type="button" onClick={onViewAll}
          style={{ background: "none", border: "none", color: "var(--op-accent)", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", padding: 0 }}>
          View All →
        </button>
      </div>
    </div>
  );
}
import React from "react";

interface BudgetRow { department?: string; region?: string; name?: string; budget?: number | string; budgeted?: number | string; actual?: number | string; actuals?: number | string; variance?: number | string; status?: string; fiscalYear?: number; }

type Level = "High" | "Medium" | "Low";

function getLevel(budget: number, actual: number): Level {
  if (budget === 0) return "Low";
  const r = actual / budget;
  if (r >= 0.85) return "High";
  if (r >= 0.45) return "Medium";
  return "Low";
}

const LEVEL_STYLE: Record<Level, { bg: string; color: string }> = {
  High:   { bg: "var(--op-danger-bg)", color: "var(--op-danger)" },
  Medium: { bg: "var(--op-warning-bg)", color: "var(--op-warning)" },
  Low:    { bg: "var(--op-success-bg)", color: "var(--op-success)" } };

const fmt = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

function LevelBadge({ level }: { level: Level }) {
  const s = LEVEL_STYLE[level];
  return <span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 3, background: s.bg, color: s.color, fontSize: 11, fontWeight: 700 }}>{level}</span>;
}

export function BudgetVsActualsWidget({ data, isLoading, onRunReport }: { data: unknown; isLoading: boolean; error: Error | null; onRunReport?: () => void }) {
  const rows = (Array.isArray(data) ? data : []) as BudgetRow[];
  const items = rows.slice(0, 5).map(r => {
    const budget = parseFloat(String(r.budget ?? r.budgeted ?? "0"));
    const actual = parseFloat(String(r.actual ?? r.actuals ?? "0"));
    return { dept: r.name ?? r.department ?? r.region ?? "—", budget, actual, budgetLvl: getLevel(budget, budget) as Level, actualLvl: getLevel(budget, actual) as Level };
  });

  if (isLoading) return <div className="op-skeleton" style={{ width: "100%", height: 200, borderRadius: 4 }} />;

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      {items.length === 0 ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 8, color: "var(--op-muted)" }}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>
          <span style={{ fontSize: 13 }}>No confirmed budgets yet</span>
          <span style={{ fontSize: 11, color: "var(--op-gray-400)" }}>Create and confirm a budget to track actuals</span>
        </div>
      ) : (
        <div style={{ flex: 1, overflowY: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--op-border)" }}>
                {["Budget", "Planned", "Actuals", "Status"].map((h, i) => (
                  <th key={i} style={{ textAlign: "left", padding: "3px 8px 5px", fontSize: 10, fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((item, i) => (
                <tr key={i} style={{ borderBottom: "1px solid var(--op-bg)" }}
                  onMouseEnter={e => (e.currentTarget.style.background = "var(--op-accent-lt)")}
                  onMouseLeave={e => (e.currentTarget.style.background = "")}>
                  <td style={{ padding: "5px 8px", fontWeight: 600, color: "var(--op-text)" }}>{item.dept}</td>
                  <td style={{ padding: "5px 8px", color: "var(--op-secondary)" }}>{fmt(item.budget)}</td>
                  <td style={{ padding: "5px 8px", fontWeight: 600, color: "var(--op-text)" }}>{fmt(item.actual)}</td>
                  <td style={{ padding: "5px 8px" }}><LevelBadge level={item.actualLvl} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--op-border)" }}>
        <button type="button" onClick={onRunReport}
          style={{ height: 26, padding: "0 14px", borderRadius: 4, border: "none", background: "var(--op-accent)", color: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
          onMouseEnter={e => (e.currentTarget.style.background = "var(--op-info)")}
          onMouseLeave={e => (e.currentTarget.style.background = "var(--op-accent)")}>
          Run Financial Report
        </button>
      </div>
    </div>
  );
}


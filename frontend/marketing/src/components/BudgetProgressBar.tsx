import React from "react";

interface BudgetProgressBarProps {
  budget: number;
  spent: number;
  /** If true, shows a compact single-line version suitable for table cells */
  compact?: boolean;
}

function fmt$(n: number) {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function BudgetProgressBar({ budget, spent, compact = false }: BudgetProgressBarProps) {
  const pct = budget > 0 ? Math.min(Math.round((spent / budget) * 100), 100) : 0;
  const color =
    pct >= 100 ? "var(--op-danger, #d32f2f)" :
    pct >= 80  ? "var(--op-warning, var(--op-warning))" :
                 "var(--op-success, var(--op-badge-green))";

  if (compact) {
    return (
      <div style={{ minWidth: 120 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 3, color: "var(--op-muted)" }}>
          <span>{fmt$(spent)}</span>
          <span style={{ fontWeight: 600, color: pct >= 80 ? color : "var(--op-muted)" }}>{pct}%</span>
        </div>
        <div style={{ height: 5, background: "var(--op-border, var(--op-gray-200))", borderRadius: 99, overflow: "hidden" }}>
          <div
            style={{
              height: "100%",
              width: `${pct}%`,
              background: color,
              borderRadius: 99,
              transition: "width 0.4s ease",
            }}
          />
        </div>
        <div style={{ fontSize: 10, color: "var(--op-muted)", marginTop: 2 }}>
          of {fmt$(budget)}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontSize: 12 }}>
        <span style={{ color: "var(--op-muted)" }}>
          Spent: <strong style={{ color: "var(--op-text)" }}>{fmt$(spent)}</strong>
        </span>
        <span style={{ color: "var(--op-muted)" }}>
          Budget: <strong style={{ color: "var(--op-text)" }}>{fmt$(budget)}</strong>
        </span>
      </div>
      <div style={{ height: 8, background: "var(--op-border, var(--op-gray-200))", borderRadius: 99, overflow: "hidden" }}>
        <div
          style={{
            height: "100%",
            width: `${pct}%`,
            background: color,
            borderRadius: 99,
            transition: "width 0.5s ease",
          }}
        />
      </div>
      <div style={{ marginTop: 4, fontSize: 11, color: "var(--op-muted)", textAlign: "right" }}>
        {pct}% used · {fmt$(budget - spent)} remaining
      </div>
    </div>
  );
}

export default BudgetProgressBar;
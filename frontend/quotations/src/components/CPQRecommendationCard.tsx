import React from "react";

export interface CPQRecommendation {
  ruleId?: string;
  ruleName?: string;
  productId?: string;
  productName?: string;
  description?: string;
  priceImpact?: number;
  currency?: string;
}

interface Props {
  rec: CPQRecommendation;
  onApply?: (rec: CPQRecommendation) => void;
}

export function CPQRecommendationCard({ rec, onApply }: Props) {
  const hasPrice = rec.priceImpact !== undefined && rec.priceImpact !== null;
  const currency = rec.currency ?? "USD";

  return (
    <div
      style={{
        background: "var(--op-bg)",
        border: "1px solid var(--op-border, var(--op-gray-200))",
        borderLeft: "3px solid var(--op-accent, var(--op-chart-1))",
        borderRadius: 8,
        padding: "0.75rem 1rem",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "1rem",
        flexWrap: "wrap",
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem", flex: 1 }}>
        <span style={{ fontSize: "1rem", flexShrink: 0 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" stroke="var(--op-badge-blue)" strokeWidth="1.5"/><path d="M12 7v5l3 3" stroke="var(--op-badge-blue)" strokeWidth="1.5" strokeLinecap="round"/></svg>
        </span>
        <div>
          <div style={{ fontWeight: 600, fontSize: "0.875rem", color: "var(--op-text)" }}>
            {rec.productName ?? rec.ruleName ?? "Recommendation"}
          </div>
          {rec.description && (
            <div style={{ fontSize: "0.8rem", color: "var(--op-muted)", marginTop: "0.125rem" }}>
              {rec.description}
            </div>
          )}
          {hasPrice && (
            <div style={{ fontSize: "0.75rem", color: rec.priceImpact! > 0 ? "var(--op-danger-600, var(--op-badge-red))" : "var(--op-success-600, var(--op-badge-green))", marginTop: "0.25rem", fontWeight: 500 }}>
              {rec.priceImpact! > 0 ? "+" : ""}
              {new Intl.NumberFormat("en-US", { style: "currency", currency }).format(rec.priceImpact!)} price impact
            </div>
          )}
        </div>
      </div>
      {onApply && (
        <button
          className="op-btn op-btn--sm op-btn--secondary"
          onClick={() => onApply(rec)}
          style={{ flexShrink: 0, fontSize: "0.8rem", padding: "0.25rem 0.75rem" }}
        >
          Apply
        </button>
      )}
    </div>
  );
}

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface DiscountAnalyticsData {
  avgDiscount?: number;
  byProduct?: Array<{ product: string; avgDiscount: number; quoteCount?: number }>;
  byRep?: Array<{ rep: string; avgDiscount: number; quoteCount?: number }>;
  bySegment?: Array<{ segment: string; avgDiscount: number; quoteCount?: number }>;
}

type DiscountBreakdown = "product" | "rep" | "segment";

export interface DiscountAnalysisTableProps {
  /** Pre-loaded data. If omitted, the component fetches from the API. */
  data?: DiscountAnalyticsData;
  /** Default breakdown tab */
  defaultBreakdown?: DiscountBreakdown;
  /** Show the overall average discount KPI header */
  showHeader?: boolean;
}

// ─── API ──────────────────────────────────────────────────────────────────────

function fetchDiscountAnalytics(): Promise<DiscountAnalyticsData> {
  return api.get("/api/quotations/analytics/discount").then(r => r.data);
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function TableSkeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      {[1, 2, 3, 4].map(i => (
        <div key={i} className="op-skeleton" style={{ height: "2.25rem", borderRadius: 6 }} />
      ))}
    </div>
  );
}

// ─── Discount color helper ────────────────────────────────────────────────────

function discountColor(pct: number): string {
  if (pct > 20) return "var(--op-danger-500, var(--op-danger))";
  if (pct > 10) return "var(--op-warning-500, var(--op-warning))";
  return "var(--op-success-500, var(--op-chart-5))";
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function DiscountAnalysisTable({
  data: propData,
  defaultBreakdown = "product",
  showHeader = true,
}: DiscountAnalysisTableProps) {
  const [breakdown, setBreakdown] = useState<DiscountBreakdown>(defaultBreakdown);

  // Only fetch if no data was passed in
  const { data: fetchedData, isLoading } = useQuery<DiscountAnalyticsData>({
    queryKey: ["quotes-analytics-discount"],
    queryFn: fetchDiscountAnalytics,
    enabled: propData === undefined,
    staleTime: 2 * 60 * 1000,
  });

  const data = propData ?? fetchedData;
  const avgDiscount = data?.avgDiscount ?? 0;

  const rows: Array<{ label: string; avgDiscount: number; quoteCount?: number }> = (() => {
    if (!data) return [];
    if (breakdown === "product") {
      return (data.byProduct ?? []).map(r => ({ label: r.product, avgDiscount: r.avgDiscount, quoteCount: r.quoteCount }));
    }
    if (breakdown === "rep") {
      return (data.byRep ?? []).map(r => ({ label: r.rep, avgDiscount: r.avgDiscount, quoteCount: r.quoteCount }));
    }
    return (data.bySegment ?? []).map(r => ({ label: r.segment, avgDiscount: r.avgDiscount, quoteCount: r.quoteCount }));
  })();

  const maxDiscount = Math.max(...rows.map(r => r.avgDiscount), 1);

  const columnLabel = breakdown === "product" ? "Product" : breakdown === "rep" ? "Rep" : "Segment";

  return (
    <div>
      {/* Header */}
      {showHeader && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "1rem",
            flexWrap: "wrap",
            gap: "0.5rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <span style={{ fontWeight: 600, fontSize: "0.875rem" }}>Discount Analysis</span>
            {!isLoading && data && (
              <span
                style={{
                  fontSize: "0.8rem",
                  color: "var(--op-muted)",
                  background: "var(--op-bg, var(--op-bg))",
                  border: "1px solid var(--op-border, var(--op-gray-200))",
                  borderRadius: 6,
                  padding: "0.15rem 0.5rem",
                }}
              >
                Avg: <strong style={{ color: discountColor(avgDiscount) }}>{avgDiscount.toFixed(1)}%</strong>
              </span>
            )}
          </div>

          {/* Breakdown tabs */}
          <div style={{ display: "flex", gap: "0.25rem" }}>
            {(["product", "rep", "segment"] as DiscountBreakdown[]).map(b => (
              <button
                key={b}
                onClick={() => setBreakdown(b)}
                style={{
                  padding: "0.25rem 0.625rem",
                  border: "1px solid var(--op-border, var(--op-gray-200))",
                  borderRadius: 6,
                  background: breakdown === b ? "var(--op-accent, var(--op-chart-1))" : "transparent",
                  color: breakdown === b ? "#fff" : "var(--op-muted)",
                  fontSize: "0.75rem",
                  cursor: "pointer",
                  fontWeight: breakdown === b ? 600 : 400,
                  transition: "background 0.15s, color 0.15s",
                  textTransform: "capitalize",
                }}
              >
                {b}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Table */}
      {isLoading && !data ? (
        <TableSkeleton />
      ) : rows.length === 0 ? (
        <div
          style={{
            textAlign: "center",
            color: "var(--op-muted)",
            padding: "2.5rem 1rem",
            fontSize: "0.875rem",
            background: "var(--op-bg, var(--op-bg))",
            borderRadius: 8,
            border: "1px dashed var(--op-border, var(--op-gray-200))",
          }}
        >
          No discount data available yet
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
            <thead>
              <tr style={{ borderBottom: "2px solid var(--op-border, var(--op-gray-200))" }}>
                <th
                  style={{
                    textAlign: "left",
                    padding: "0.5rem 0.75rem",
                    fontWeight: 600,
                    color: "var(--op-muted)",
                    fontSize: "0.75rem",
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                  }}
                >
                  {columnLabel}
                </th>
                <th
                  style={{
                    textAlign: "right",
                    padding: "0.5rem 0.75rem",
                    fontWeight: 600,
                    color: "var(--op-muted)",
                    fontSize: "0.75rem",
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                  }}
                >
                  Avg Discount
                </th>
                {rows.some(r => r.quoteCount !== undefined) && (
                  <th
                    style={{
                      textAlign: "right",
                      padding: "0.5rem 0.75rem",
                      fontWeight: 600,
                      color: "var(--op-muted)",
                      fontSize: "0.75rem",
                      textTransform: "uppercase",
                      letterSpacing: "0.05em",
                    }}
                  >
                    Quotes
                  </th>
                )}
                <th
                  style={{
                    textAlign: "left",
                    padding: "0.5rem 0.75rem",
                    fontWeight: 600,
                    color: "var(--op-muted)",
                    fontSize: "0.75rem",
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    width: "40%",
                  }}
                >
                  Distribution
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const pct = (row.avgDiscount / maxDiscount) * 100;
                const color = discountColor(row.avgDiscount);
                const isLast = i === rows.length - 1;

                return (
                  <tr
                    key={i}
                    style={{
                      borderBottom: isLast ? "none" : "1px solid var(--op-border, var(--op-gray-200))",
                      transition: "background 0.1s",
                    }}
                    onMouseEnter={e => (e.currentTarget.style.background = "var(--op-bg, var(--op-bg))")}
                    onMouseLeave={e => (e.currentTarget.style.background = "")}
                  >
                    <td style={{ padding: "0.625rem 0.75rem", color: "var(--op-text)", fontWeight: 500 }}>
                      {row.label}
                    </td>
                    <td style={{ padding: "0.625rem 0.75rem", textAlign: "right", fontWeight: 700, color }}>
                      {row.avgDiscount.toFixed(1)}%
                    </td>
                    {rows.some(r => r.quoteCount !== undefined) && (
                      <td style={{ padding: "0.625rem 0.75rem", textAlign: "right", color: "var(--op-muted)", fontSize: "0.8rem" }}>
                        {row.quoteCount ?? "—"}
                      </td>
                    )}
                    <td style={{ padding: "0.625rem 0.75rem" }}>
                      <div
                        style={{
                          background: "var(--op-bg, var(--op-gray-100))",
                          borderRadius: 4,
                          height: "0.5rem",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: "100%",
                            background: color,
                            borderRadius: 4,
                            transition: "width 0.4s ease",
                          }}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Legend */}
      {rows.length > 0 && (
        <div
          style={{
            display: "flex",
            gap: "1rem",
            marginTop: "0.75rem",
            fontSize: "0.7rem",
            color: "var(--op-muted)",
            flexWrap: "wrap",
          }}
        >
          <span style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
            <span style={{ width: "0.75rem", height: "0.5rem", background: "var(--op-success-500, var(--op-chart-5))", borderRadius: 2, display: "inline-block" }} />
            ≤10% (healthy)
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
            <span style={{ width: "0.75rem", height: "0.5rem", background: "var(--op-warning-500, var(--op-warning))", borderRadius: 2, display: "inline-block" }} />
            10–20% (moderate)
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
            <span style={{ width: "0.75rem", height: "0.5rem", background: "var(--op-danger-500, var(--op-danger))", borderRadius: 2, display: "inline-block" }} />
            &gt;20% (high)
          </span>
        </div>
      )}
    </div>
  );
}
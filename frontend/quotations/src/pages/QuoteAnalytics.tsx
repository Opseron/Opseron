import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  useWinLossAnalytics,
  useCycleTimeAnalytics,
  useDiscountAnalytics,
  useConversionRateAnalytics,
} from "../hooks";

// ─── Types ────────────────────────────────────────────────────────────────────

interface WinLossData {
  won?: number;
  lost?: number;
  byReason?: Array<{ reason: string; count: number }>;
  byRep?: Array<{ rep: string; won: number; lost: number }>;
  byProduct?: Array<{ product: string; won: number; lost: number }>;
  byDiscountLevel?: Array<{ level: string; won: number; lost: number }>;
}

interface CycleTimeData {
  avgDays?: number;
  byStage?: Array<{ stage: string; avgDays: number }>;
}

interface DiscountData {
  avgDiscount?: number;
  byProduct?: Array<{ product: string; avgDiscount: number }>;
  byRep?: Array<{ rep: string; avgDiscount: number }>;
  bySegment?: Array<{ segment: string; avgDiscount: number }>;
}

interface ConversionData {
  quoteToOrder?: number;
  byPeriod?: Array<{ period: string; rate: number; quotes: number; orders: number }>;
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function SkeletonCard({ height = 200 }: { height?: number }) {
  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <div className="op-skeleton" style={{ height: "1rem", width: "40%", borderRadius: 4, marginBottom: "1rem" }} />
      <div className="op-skeleton" style={{ height, borderRadius: 8 }} />
    </div>
  );
}

// ─── Bar Chart ────────────────────────────────────────────────────────────────

interface BarItem { label: string; value: number; color?: string }

function HorizontalBarChart({ items, maxValue, formatValue }: {
  items: BarItem[];
  maxValue?: number;
  formatValue?: (v: number) => string;
}) {
  const max = maxValue ?? Math.max(...items.map(i => i.value), 1);
  const fmt = formatValue ?? ((v: number) => String(v));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      {items.map((item, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div style={{ width: "8rem", fontSize: "0.8rem", color: "var(--op-muted)", textAlign: "right", flexShrink: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={item.label}>
            {item.label}
          </div>
          <div style={{ flex: 1, background: "var(--op-bg, var(--op-gray-100))", borderRadius: 4, height: "1.25rem", overflow: "hidden" }}>
            <div
              style={{
                width: `${(item.value / max) * 100}%`,
                height: "100%",
                background: item.color ?? "var(--op-accent, var(--op-chart-1))",
                borderRadius: 4,
                transition: "width 0.4s ease",
                minWidth: item.value > 0 ? 4 : 0,
              }}
            />
          </div>
          <div style={{ width: "3.5rem", fontSize: "0.8rem", color: "var(--op-muted)", flexShrink: 0 }}>
            {fmt(item.value)}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Win/Loss Section ─────────────────────────────────────────────────────────

type WinLossBreakdown = "reason" | "rep" | "product" | "discountLevel";

function WinLossSection({ data, isLoading }: { data: WinLossData | undefined; isLoading: boolean }) {
  const [breakdown, setBreakdown] = useState<WinLossBreakdown>("reason");

  if (isLoading) return <SkeletonCard height={220} />;

  const won = data?.won ?? 0;
  const lost = data?.lost ?? 0;
  const total = won + lost || 1;
  const winRate = ((won / total) * 100).toFixed(1);

  const breakdownItems: BarItem[] = (() => {
    if (breakdown === "reason") {
      return (data?.byReason ?? []).map(r => ({ label: r.reason || "Unknown", value: r.count }));
    }
    if (breakdown === "rep") {
      return (data?.byRep ?? []).map(r => ({ label: r.rep || "Unknown", value: r.won + r.lost }));
    }
    if (breakdown === "product") {
      return (data?.byProduct ?? []).map(r => ({ label: r.product || "Unknown", value: r.won + r.lost }));
    }
    return (data?.byDiscountLevel ?? []).map(r => ({ label: r.level || "Unknown", value: r.won + r.lost }));
  })();

  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem", flexWrap: "wrap", gap: "0.5rem" }}>
        <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 600 }}>Win / Loss Analysis</h3>
        <select
          className="op-input"
          style={{ width: "auto", fontSize: "0.8rem", padding: "0.25rem 0.5rem" }}
          value={breakdown}
          onChange={e => setBreakdown(e.target.value as WinLossBreakdown)}
        >
          <option value="reason">By Reason</option>
          <option value="rep">By Rep</option>
          <option value="product">By Product</option>
          <option value="discountLevel">By Discount Level</option>
        </select>
      </div>

      {/* Won vs Lost summary */}
      <div style={{ display: "flex", gap: "1rem", marginBottom: "1.25rem", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: "8rem", background: "var(--op-success-bg)", borderRadius: 8, padding: "0.75rem 1rem" }}>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--op-success)" }}>{won}</div>
          <div style={{ fontSize: "0.8rem", color: "var(--op-success)" }}>Won</div>
        </div>
        <div style={{ flex: 1, minWidth: "8rem", background: "var(--op-danger-bg)", borderRadius: 8, padding: "0.75rem 1rem" }}>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--op-danger)" }}>{lost}</div>
          <div style={{ fontSize: "0.8rem", color: "var(--op-danger)" }}>Lost</div>
        </div>
        <div style={{ flex: 1, minWidth: "8rem", background: "var(--op-bg, var(--op-bg))", borderRadius: 8, padding: "0.75rem 1rem" }}>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--op-accent, var(--op-chart-1))" }}>{winRate}%</div>
          <div style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>Win Rate</div>
        </div>
      </div>

      {/* Progress bar */}
      <div style={{ height: "0.5rem", borderRadius: 4, overflow: "hidden", background: "var(--op-danger-bg)", marginBottom: "1.25rem" }}>
        <div style={{ width: `${(won / total) * 100}%`, height: "100%", background: "var(--op-success)", borderRadius: 4 }} />
      </div>

      {/* Breakdown */}
      {breakdownItems.length === 0 ? (
        <div style={{ textAlign: "center", color: "var(--op-muted)", padding: "1.5rem 0", fontSize: "0.875rem" }}>
          No breakdown data available
        </div>
      ) : (
        <HorizontalBarChart items={breakdownItems} />
      )}
    </div>
  );
}

// ─── Cycle Time Section ───────────────────────────────────────────────────────

function CycleTimeSection({ data, isLoading }: { data: CycleTimeData | undefined; isLoading: boolean }) {
  if (isLoading) return <SkeletonCard height={180} />;

  const avgDays = data?.avgDays ?? 0;
  const stages = data?.byStage ?? [];

  const maxDays = Math.max(...stages.map(s => s.avgDays), 1);

  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem" }}>
        <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 600 }}>Cycle Time</h3>
        <div style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>
          Avg: <strong style={{ color: "var(--op-text)" }}>{avgDays.toFixed(1)} days</strong>
        </div>
      </div>

      {stages.length === 0 ? (
        <div style={{ textAlign: "center", color: "var(--op-muted)", padding: "2rem 0", fontSize: "0.875rem" }}>
          No cycle time data available yet
        </div>
      ) : (
        <>
          {/* Visual bar chart */}
          <div style={{ display: "flex", alignItems: "flex-end", gap: "0.5rem", height: "8rem", marginBottom: "0.5rem" }}>
            {stages.map((s, i) => {
              const pct = (s.avgDays / maxDays) * 100;
              return (
                <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: "0.25rem", height: "100%" }}>
                  <div style={{ fontSize: "0.7rem", color: "var(--op-muted)" }}>{s.avgDays.toFixed(1)}d</div>
                  <div style={{ flex: 1, width: "100%", display: "flex", alignItems: "flex-end" }}>
                    <div
                      style={{
                        width: "100%",
                        height: `${pct}%`,
                        background: `hsl(${220 + i * 20}, 70%, 55%)`,
                        borderRadius: "4px 4px 0 0",
                        minHeight: 4,
                        transition: "height 0.4s ease",
                      }}
                      title={`${s.stage}: ${s.avgDays.toFixed(1)} days`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            {stages.map((s, i) => (
              <div key={i} style={{ flex: 1, textAlign: "center", fontSize: "0.7rem", color: "var(--op-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={s.stage}>
                {s.stage}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Discount Analysis Section ────────────────────────────────────────────────

type DiscountBreakdown = "product" | "rep" | "segment";

function DiscountSection({ data, isLoading }: { data: DiscountData | undefined; isLoading: boolean }) {
  const [breakdown, setBreakdown] = useState<DiscountBreakdown>("product");

  if (isLoading) return <SkeletonCard height={200} />;

  const avgDiscount = data?.avgDiscount ?? 0;

  const tableRows: Array<{ label: string; avgDiscount: number }> = (() => {
    if (breakdown === "product") return (data?.byProduct ?? []).map(r => ({ label: r.product, avgDiscount: r.avgDiscount }));
    if (breakdown === "rep") return (data?.byRep ?? []).map(r => ({ label: r.rep, avgDiscount: r.avgDiscount }));
    return (data?.bySegment ?? []).map(r => ({ label: r.segment, avgDiscount: r.avgDiscount }));
  })();

  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem", flexWrap: "wrap", gap: "0.5rem" }}>
        <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 600 }}>Discount Analysis</h3>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <span style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>
            Avg: <strong style={{ color: "var(--op-text)" }}>{avgDiscount.toFixed(1)}%</strong>
          </span>
          <select
            className="op-input"
            style={{ width: "auto", fontSize: "0.8rem", padding: "0.25rem 0.5rem" }}
            value={breakdown}
            onChange={e => setBreakdown(e.target.value as DiscountBreakdown)}
          >
            <option value="product">By Product</option>
            <option value="rep">By Rep</option>
            <option value="segment">By Segment</option>
          </select>
        </div>
      </div>

      {tableRows.length === 0 ? (
        <div style={{ textAlign: "center", color: "var(--op-muted)", padding: "2rem 0", fontSize: "0.875rem" }}>
          No discount data available yet
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
                <th style={{ textAlign: "left", padding: "0.5rem 0.75rem", fontWeight: 600, color: "var(--op-muted)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  {breakdown === "product" ? "Product" : breakdown === "rep" ? "Rep" : "Segment"}
                </th>
                <th style={{ textAlign: "right", padding: "0.5rem 0.75rem", fontWeight: 600, color: "var(--op-muted)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Avg Discount
                </th>
                <th style={{ textAlign: "left", padding: "0.5rem 0.75rem", fontWeight: 600, color: "var(--op-muted)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Distribution
                </th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map((row, i) => {
                const maxDiscount = Math.max(...tableRows.map(r => r.avgDiscount), 1);
                const pct = (row.avgDiscount / maxDiscount) * 100;
                const color = row.avgDiscount > 20 ? "var(--op-danger)" : row.avgDiscount > 10 ? "var(--op-warning)" : "var(--op-success)";
                return (
                  <tr key={i} style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
                    <td style={{ padding: "0.5rem 0.75rem", color: "var(--op-text)" }}>{row.label}</td>
                    <td style={{ padding: "0.5rem 0.75rem", textAlign: "right", fontWeight: 600, color }}>{row.avgDiscount.toFixed(1)}%</td>
                    <td style={{ padding: "0.5rem 0.75rem" }}>
                      <div style={{ background: "var(--op-bg, var(--op-gray-100))", borderRadius: 4, height: "0.5rem", overflow: "hidden" }}>
                        <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 4 }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Conversion Rate Section ──────────────────────────────────────────────────

function ConversionSection({ data, isLoading }: { data: ConversionData | undefined; isLoading: boolean }) {
  if (isLoading) return <SkeletonCard height={180} />;

  const rate = data?.quoteToOrder ?? 0;
  const periods = data?.byPeriod ?? [];
  const maxRate = Math.max(...periods.map(p => p.rate), 1);

  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem" }}>
        <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 600 }}>Conversion Rate</h3>
        <div style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>
          Overall: <strong style={{ color: "var(--op-accent, var(--op-chart-1))" }}>{(rate * 100).toFixed(1)}%</strong>
        </div>
      </div>

      {/* Overall rate gauge */}
      <div style={{ marginBottom: "1.25rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", color: "var(--op-muted)", marginBottom: "0.25rem" }}>
          <span>Quote → Order</span>
          <span>{(rate * 100).toFixed(1)}%</span>
        </div>
        <div style={{ height: "0.75rem", background: "var(--op-bg, var(--op-gray-100))", borderRadius: 4, overflow: "hidden" }}>
          <div style={{ width: `${Math.min(rate * 100, 100)}%`, height: "100%", background: "var(--op-accent, var(--op-chart-1))", borderRadius: 4, transition: "width 0.4s ease" }} />
        </div>
      </div>

      {periods.length === 0 ? (
        <div style={{ textAlign: "center", color: "var(--op-muted)", padding: "1.5rem 0", fontSize: "0.875rem" }}>
          No period data available yet
        </div>
      ) : (
        <>
          {/* Period trend bars */}
          <div style={{ display: "flex", alignItems: "flex-end", gap: "0.5rem", height: "7rem", marginBottom: "0.5rem" }}>
            {periods.map((p, i) => {
              const pct = (p.rate / maxRate) * 100;
              return (
                <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: "0.25rem", height: "100%" }}>
                  <div style={{ fontSize: "0.65rem", color: "var(--op-muted)" }}>{(p.rate * 100).toFixed(0)}%</div>
                  <div style={{ flex: 1, width: "100%", display: "flex", alignItems: "flex-end" }}>
                    <div
                      style={{
                        width: "100%",
                        height: `${pct}%`,
                        background: "var(--op-accent, var(--op-chart-1))",
                        borderRadius: "4px 4px 0 0",
                        minHeight: 4,
                        opacity: 0.7 + (i / periods.length) * 0.3,
                        transition: "height 0.4s ease",
                      }}
                      title={`${p.period}: ${(p.rate * 100).toFixed(1)}% (${p.quotes} quotes, ${p.orders} orders)`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            {periods.map((p, i) => (
              <div key={i} style={{ flex: 1, textAlign: "center", fontSize: "0.65rem", color: "var(--op-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={p.period}>
                {p.period}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type Tab = "win-loss" | "cycle-time" | "discount" | "conversion";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "win-loss", label: "Win / Loss" },
  { id: "cycle-time", label: "Cycle Time" },
  { id: "discount", label: "Discount Analysis" },
  { id: "conversion", label: "Conversion Rate" },
];

export default function QuoteAnalytics() {
  const { t: _t } = useTranslation();
  const [activeTab, setActiveTab] = useState<Tab>("win-loss");

  const winLoss = useWinLossAnalytics();
  const cycleTime = useCycleTimeAnalytics();
  const discount = useDiscountAnalytics();
  const conversion = useConversionRateAnalytics();

  // Show error toasts
  React.useEffect(() => {
    if (winLoss.isError) toast.error("Failed to load win/loss data");
  }, [winLoss.isError]);
  React.useEffect(() => {
    if (cycleTime.isError) toast.error("Failed to load cycle time data");
  }, [cycleTime.isError]);
  React.useEffect(() => {
    if (discount.isError) toast.error("Failed to load discount data");
  }, [discount.isError]);
  React.useEffect(() => {
    if (conversion.isError) toast.error("Failed to load conversion data");
  }, [conversion.isError]);

  return (
    <div className="op-page-container">
      {/* Breadcrumb */}
      <nav style={{ fontSize: "0.8rem", color: "var(--op-muted)", marginBottom: "0.5rem", display: "flex", alignItems: "center", gap: "0.25rem" }}>
        <a href="/quotations" style={{ color: "var(--op-muted)", textDecoration: "none" }}>Quotations</a>
        <span>/</span>
        <span style={{ color: "var(--op-text)" }}>Analytics</span>
      </nav>

      {/* Header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Quote Analytics</h1>
          <p className="op-page-subtitle">Win/loss, cycle time, discount patterns, and conversion metrics</p>
        </div>
      </div>

      {/* Summary KPI row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "1rem", marginBottom: "1.5rem" }}>
        <KpiCard
          label="Win Rate"
          value={winLoss.isLoading ? null : (() => {
            const w = winLoss.data?.won ?? 0;
            const l = winLoss.data?.lost ?? 0;
            const t = w + l || 1;
            return `${((w / t) * 100).toFixed(1)}%`;
          })()}
          color="var(--op-success)"
          isLoading={winLoss.isLoading}
        />
        <KpiCard
          label="Avg Cycle Time"
          value={cycleTime.isLoading ? null : `${(cycleTime.data?.avgDays ?? 0).toFixed(1)} days`}
          color="var(--op-accent, var(--op-chart-1))"
          isLoading={cycleTime.isLoading}
        />
        <KpiCard
          label="Avg Discount"
          value={discount.isLoading ? null : `${(discount.data?.avgDiscount ?? 0).toFixed(1)}%`}
          color="var(--op-warning)"
          isLoading={discount.isLoading}
        />
        <KpiCard
          label="Conversion Rate"
          value={conversion.isLoading ? null : `${((conversion.data?.quoteToOrder ?? 0) * 100).toFixed(1)}%`}
          color="var(--op-accent, var(--op-chart-1))"
          isLoading={conversion.isLoading}
        />
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: "0.25rem", borderBottom: "1px solid var(--op-border, var(--op-gray-200))", marginBottom: "1.5rem", overflowX: "auto" }}>
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              padding: "0.5rem 1rem",
              border: "none",
              background: "none",
              cursor: "pointer",
              fontSize: "0.875rem",
              fontWeight: activeTab === tab.id ? 600 : 400,
              color: activeTab === tab.id ? "var(--op-accent, var(--op-chart-1))" : "var(--op-muted)",
              borderBottom: activeTab === tab.id ? "2px solid var(--op-accent, var(--op-chart-1))" : "2px solid transparent",
              marginBottom: "-1px",
              whiteSpace: "nowrap",
              transition: "color 0.15s",
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "win-loss" && (
        <WinLossSection data={winLoss.data} isLoading={winLoss.isLoading} />
      )}
      {activeTab === "cycle-time" && (
        <CycleTimeSection data={cycleTime.data} isLoading={cycleTime.isLoading} />
      )}
      {activeTab === "discount" && (
        <DiscountSection data={discount.data} isLoading={discount.isLoading} />
      )}
      {activeTab === "conversion" && (
        <ConversionSection data={conversion.data} isLoading={conversion.isLoading} />
      )}
    </div>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KpiCard({ label, value, color, isLoading }: { label: string; value: string | null; color: string; isLoading: boolean }) {
  return (
    <div className="op-section-card" style={{ padding: "1rem 1.25rem" }}>
      {isLoading ? (
        <>
          <div className="op-skeleton" style={{ height: "1.75rem", width: "60%", borderRadius: 4, marginBottom: "0.5rem" }} />
          <div className="op-skeleton" style={{ height: "0.75rem", width: "80%", borderRadius: 4 }} />
        </>
      ) : (
        <>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color }}>{value ?? "—"}</div>
          <div style={{ fontSize: "0.8rem", color: "var(--op-muted)", marginTop: "0.25rem" }}>{label}</div>
        </>
      )}
    </div>
  );
}
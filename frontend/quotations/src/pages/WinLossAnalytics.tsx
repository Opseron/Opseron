import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

// ── Types ─────────────────────────────────────────────────────────────────────

interface WinLossSummary {
  won: number;
  lost: number;
  winRate: number;
  avgDealSize: number;
  avgTimeToClose: number; // days
  currency: string;
}

interface PeriodData {
  period: string;
  won: number;
  lost: number;
  avgDealSize: number;
  avgDays: number;
}

interface WinLossData {
  summary: WinLossSummary;
  byPeriod: PeriodData[];
  byReason: Array<{ reason: string; count: number }>;
  byRep: Array<{ rep: string; won: number; lost: number; avgDealSize: number }>;
}

// ── Hooks ─────────────────────────────────────────────────────────────────────

function useWinLossData() {
  return useQuery<WinLossData>({
    queryKey: ["win-loss-analytics"],
    queryFn: async () => {
      // Compose from existing analytics endpoints
      const [winLoss, cycleTime, avgValue] = await Promise.all([
        api.get("/api/quotations/analytics/win-loss").then(r => r.data as Record<string, unknown>),
        api.get("/api/quotations/analytics/cycle-time").then(r => r.data as Record<string, unknown>),
        api.get("/api/quotations/metrics/average-value").then(r => r.data as Record<string, unknown>),
      ]);

      const won = Number(winLoss.won ?? 0);
      const lost = Number(winLoss.lost ?? 0);
      const total = won + lost || 1;
      const winRate = (won / total) * 100;
      const avgDealSize = Number(avgValue.average ?? 0);
      const avgTimeToClose = Number((cycleTime.avgDays as number | undefined) ?? 0);

      const byStageRaw = Array.isArray(cycleTime.byStage)
        ? (cycleTime.byStage as Array<{ stage?: string; avgDays?: number }>)
        : [];
      const byPeriod: PeriodData[] = byStageRaw.map(s => ({
        period: String(s.stage ?? ""),
        won: 0,
        lost: 0,
        avgDealSize: 0,
        avgDays: Number(s.avgDays ?? 0),
      }));

      const byReason = Array.isArray(winLoss.byReason)
        ? (winLoss.byReason as WinLossData["byReason"])
        : [];
      const byRepRaw = Array.isArray(winLoss.byRep)
        ? (winLoss.byRep as Array<{ rep: string; won: number; lost: number; avgDealSize?: number }>)
        : [];
      const byRep = byRepRaw.map(r => ({
        rep: r.rep,
        won: r.won,
        lost: r.lost,
        avgDealSize: r.avgDealSize ?? 0,
      }));

      return {
        summary: { won, lost, winRate, avgDealSize, avgTimeToClose, currency: "USD" },
        byPeriod,
        byReason,
        byRep,
      };
    },
    staleTime: 5 * 60 * 1000,
  });
}

// ── Components ────────────────────────────────────────────────────────────────

function KpiCard({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <div style={{ fontSize: "1.75rem", fontWeight: 700, color: color ?? "var(--op-text)" }}>{value}</div>
      <div style={{ fontSize: "0.8rem", color: "var(--op-muted)", marginTop: "0.25rem" }}>{label}</div>
      {sub && <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: "0.125rem" }}>{sub}</div>}
    </div>
  );
}

function SkeletonCard({ height = 200 }: { height?: number }) {
  return (
    <div className="op-section-card" style={{ padding: "1.25rem" }}>
      <div className="op-skeleton" style={{ height: "1rem", width: "40%", borderRadius: 4, marginBottom: "1rem" }} />
      <div className="op-skeleton" style={{ height, borderRadius: 8 }} />
    </div>
  );
}

function HBar({ label, value, max, color }: { label: string; value: number; max: number; color?: string }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
      <div style={{ width: "9rem", fontSize: "0.8rem", color: "var(--op-muted)", textAlign: "right", flexShrink: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={label}>{label}</div>
      <div style={{ flex: 1, background: "var(--op-bg, var(--op-gray-100))", borderRadius: 4, height: "1.25rem", overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: color ?? "var(--op-accent, var(--op-chart-1))", borderRadius: 4, transition: "width 0.4s ease", minWidth: value > 0 ? 4 : 0 }} />
      </div>
      <div style={{ width: "3rem", fontSize: "0.8rem", color: "var(--op-muted)", flexShrink: 0, textAlign: "right" }}>{value}</div>
    </div>
  );
}

type Tab = "overview" | "trend" | "reasons" | "reps";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "trend", label: "Trend" },
  { id: "reasons", label: "Loss Reasons" },
  { id: "reps", label: "By Rep" },
];

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function WinLossAnalytics() {
  const { t: _t } = useTranslation();
  const [tab, setTab] = useState<Tab>("overview");
  const { data, isLoading, isError } = useWinLossData();

  React.useEffect(() => {
    if (isError) toast.error("Failed to load win/loss analytics");
  }, [isError]);

  const summary = data?.summary;
  const currency = summary?.currency ?? "USD";

  function fmtAmt(n: number) {
    try { return new Intl.NumberFormat("en-US", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(n); }
    catch { return `${currency} ${n.toFixed(0)}`; }
  }

  return (
    <div className="op-page-container">
      {/* Breadcrumb */}
      <nav style={{ fontSize: "0.8rem", color: "var(--op-muted)", marginBottom: "0.5rem", display: "flex", alignItems: "center", gap: "0.25rem" }}>
        <a href="/quotations" style={{ color: "var(--op-muted)", textDecoration: "none" }}>Quotations</a>
        <span>/</span>
        <span style={{ color: "var(--op-text)" }}>Win/Loss Analytics</span>
      </nav>

      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Win / Loss Analytics</h1>
          <p className="op-page-subtitle">Win rate, average deal size, and time-to-close metrics</p>
        </div>
      </div>

      {/* KPI row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "1rem", marginBottom: "1.5rem" }}>
        {isLoading ? (
          [1, 2, 3, 4].map(i => (
            <div key={i} className="op-section-card" style={{ padding: "1.25rem" }}>
              <div className="op-skeleton" style={{ height: "1.75rem", width: "60%", borderRadius: 4, marginBottom: "0.5rem" }} />
              <div className="op-skeleton" style={{ height: "0.75rem", width: "80%", borderRadius: 4 }} />
            </div>
          ))
        ) : (
          <>
            <KpiCard
              label="Win Rate"
              value={`${(summary?.winRate ?? 0).toFixed(1)}%`}
              sub={`${summary?.won ?? 0} won / ${summary?.lost ?? 0} lost`}
              color="var(--op-success)"
            />
            <KpiCard
              label="Avg Deal Size"
              value={fmtAmt(summary?.avgDealSize ?? 0)}
              color="var(--op-accent, var(--op-chart-1))"
            />
            <KpiCard
              label="Avg Time to Close"
              value={`${(summary?.avgTimeToClose ?? 0).toFixed(1)} days`}
              color="var(--op-warning)"
            />
            <KpiCard
              label="Total Closed"
              value={String((summary?.won ?? 0) + (summary?.lost ?? 0))}
              sub="won + lost"
            />
          </>
        )}
      </div>

      {/* Win vs Lost visual */}
      {!isLoading && summary && (
        <div className="op-section-card" style={{ padding: "1.25rem", marginBottom: "1.5rem" }}>
          <div style={{ display: "flex", gap: "1rem", marginBottom: "0.75rem", flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: "8rem", background: "var(--op-success-bg)", borderRadius: 8, padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--op-success)" }}>{summary.won}</div>
              <div style={{ fontSize: "0.8rem", color: "var(--op-success)" }}>Won</div>
            </div>
            <div style={{ flex: 1, minWidth: "8rem", background: "var(--op-danger-bg)", borderRadius: 8, padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--op-danger)" }}>{summary.lost}</div>
              <div style={{ fontSize: "0.8rem", color: "var(--op-danger)" }}>Lost</div>
            </div>
          </div>
          <div style={{ height: "0.625rem", borderRadius: 4, overflow: "hidden", background: "var(--op-danger-bg)" }}>
            <div style={{ width: `${summary.winRate}%`, height: "100%", background: "var(--op-success)", borderRadius: 4, transition: "width 0.5s ease" }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", color: "var(--op-muted)", marginTop: "0.375rem" }}>
            <span>0%</span>
            <span style={{ fontWeight: 600, color: "var(--op-success)" }}>{summary.winRate.toFixed(1)}% win rate</span>
            <span>100%</span>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: "flex", gap: "0.25rem", borderBottom: "1px solid var(--op-border, var(--op-gray-200))", marginBottom: "1.5rem", overflowX: "auto" }}>
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: "0.5rem 1rem", border: "none", background: "none", cursor: "pointer",
              fontSize: "0.875rem", fontWeight: tab === t.id ? 600 : 400,
              color: tab === t.id ? "var(--op-accent, var(--op-chart-1))" : "var(--op-muted)",
              borderBottom: tab === t.id ? "2px solid var(--op-accent, var(--op-chart-1))" : "2px solid transparent",
              marginBottom: "-1px", whiteSpace: "nowrap",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {isLoading ? (
        <SkeletonCard height={220} />
      ) : (
        <>
          {tab === "overview" && (
            <div className="op-section-card" style={{ padding: "1.25rem" }}>
              <h3 style={{ margin: "0 0 1rem", fontSize: "1rem", fontWeight: 600 }}>Performance Summary</h3>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "1rem" }}>
                {[
                  { label: "Win Rate", value: `${(summary?.winRate ?? 0).toFixed(1)}%`, color: "var(--op-success)" },
                  { label: "Avg Deal Size", value: fmtAmt(summary?.avgDealSize ?? 0), color: "var(--op-accent, var(--op-chart-1))" },
                  { label: "Avg Days to Close", value: `${(summary?.avgTimeToClose ?? 0).toFixed(1)}`, color: "var(--op-warning)" },
                  { label: "Total Won", value: String(summary?.won ?? 0), color: "var(--op-success)" },
                  { label: "Total Lost", value: String(summary?.lost ?? 0), color: "var(--op-danger)" },
                ].map(item => (
                  <div key={item.label} style={{ padding: "0.75rem", background: "var(--op-bg, var(--op-bg))", borderRadius: 8 }}>
                    <div style={{ fontSize: "1.25rem", fontWeight: 700, color: item.color }}>{item.value}</div>
                    <div style={{ fontSize: "0.8rem", color: "var(--op-muted)", marginTop: "0.125rem" }}>{item.label}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "trend" && (
            <div className="op-section-card" style={{ padding: "1.25rem" }}>
              <h3 style={{ margin: "0 0 1rem", fontSize: "1rem", fontWeight: 600 }}>Trend by Stage / Period</h3>
              {(data?.byPeriod ?? []).length === 0 ? (
                <div style={{ textAlign: "center", color: "var(--op-muted)", padding: "2rem 0", fontSize: "0.875rem" }}>
                  No trend data available yet.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  {(data?.byPeriod ?? []).map((p, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "center", gap: "1rem", fontSize: "0.875rem" }}>
                      <div style={{ width: "8rem", flexShrink: 0, fontWeight: 500 }}>{p.period}</div>
                      <div style={{ flex: 1, background: "var(--op-bg, var(--op-gray-100))", borderRadius: 4, height: "1.5rem", overflow: "hidden", position: "relative" }}>
                        <div style={{ width: `${Math.min(p.avgDays / 60 * 100, 100)}%`, height: "100%", background: `hsl(${220 + i * 25}, 65%, 55%)`, borderRadius: 4, transition: "width 0.4s ease" }} />
                      </div>
                      <div style={{ width: "4rem", textAlign: "right", color: "var(--op-muted)" }}>{p.avgDays.toFixed(1)}d</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "reasons" && (
            <div className="op-section-card" style={{ padding: "1.25rem" }}>
              <h3 style={{ margin: "0 0 1rem", fontSize: "1rem", fontWeight: 600 }}>Loss Reasons</h3>
              {(data?.byReason ?? []).length === 0 ? (
                <div style={{ textAlign: "center", color: "var(--op-muted)", padding: "2rem 0", fontSize: "0.875rem" }}>
                  No loss reason data available yet.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.625rem" }}>
                  {(data?.byReason ?? []).map((r, i) => (
                    <HBar
                      key={i}
                      label={r.reason || "Unknown"}
                      value={r.count}
                      max={Math.max(...(data?.byReason ?? []).map(x => x.count), 1)}
                      color="var(--op-danger)"
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "reps" && (
            <div className="op-section-card" style={{ padding: "1.25rem" }}>
              <h3 style={{ margin: "0 0 1rem", fontSize: "1rem", fontWeight: 600 }}>Performance by Rep</h3>
              {(data?.byRep ?? []).length === 0 ? (
                <div style={{ textAlign: "center", color: "var(--op-muted)", padding: "2rem 0", fontSize: "0.875rem" }}>
                  No rep data available yet.
                </div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
                        {["Rep", "Won", "Lost", "Win Rate", "Avg Deal"].map(h => (
                          <th key={h} style={{ padding: "0.5rem 0.75rem", textAlign: h === "Rep" ? "left" : "right", fontWeight: 600, fontSize: "0.75rem", color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(data?.byRep ?? []).map((r, i) => {
                        const total = r.won + r.lost || 1;
                        const rate = ((r.won / total) * 100).toFixed(1);
                        return (
                          <tr key={i} style={{ borderBottom: "1px solid var(--op-border, var(--op-gray-200))" }}>
                            <td style={{ padding: "0.5rem 0.75rem", fontWeight: 500 }}>{r.rep || "Unknown"}</td>
                            <td style={{ padding: "0.5rem 0.75rem", textAlign: "right", color: "var(--op-success)", fontWeight: 600 }}>{r.won}</td>
                            <td style={{ padding: "0.5rem 0.75rem", textAlign: "right", color: "var(--op-danger)" }}>{r.lost}</td>
                            <td style={{ padding: "0.5rem 0.75rem", textAlign: "right", fontWeight: 600 }}>{rate}%</td>
                            <td style={{ padding: "0.5rem 0.75rem", textAlign: "right", color: "var(--op-muted)" }}>{fmtAmt(r.avgDealSize)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
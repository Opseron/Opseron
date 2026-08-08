import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

interface Campaign {
  id: string;
  name: string;
  type: string;
  status: string;
}

interface CampaignComparisonData {
  id: string;
  name: string;
  type: string;
  status: string;
  startDate?: string;
  endDate?: string;
  budget: number;
  spent: number;
  metrics: {
    delivered: number;
    opened: number;
    clicked: number;
    bounced: number;
    unsubscribed: number;
    openRate: number;
    clickRate: number;
  };
}

const STATUS_BADGE: Record<string, string> = {
  active: "op-badge--success",
  draft: "op-badge--neutral",
  paused: "op-badge--warning",
  completed: "op-badge--info",
  cancelled: "op-badge--danger",
};

function MetricBar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div
        style={{
          flex: 1,
          height: 8,
          background: "var(--op-bg)",
          borderRadius: 4,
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
      <span style={{ fontSize: 12, fontWeight: 600, minWidth: 40, textAlign: "right" }}>
        {value.toLocaleString()}
      </span>
    </div>
  );
}

export default function CampaignComparison() {
  const { t } = useTranslation();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const { data: campaignsData, isLoading: campaignsLoading } = useQuery({
    queryKey: ["campaigns-list"],
    queryFn: () => customFetch<Campaign[]>("/api/marketing/campaigns"),
  });

  const campaigns = Array.isArray(campaignsData) ? campaignsData as Campaign[] : [];

  const { data: comparisonData, isLoading: compLoading } = useQuery({
    queryKey: ["campaigns-comparison", selectedIds.join(",")],
    queryFn: () =>
      customFetch<CampaignComparisonData[]>(
        `/api/marketing/campaigns/comparison?ids=${selectedIds.join(",")}`
      ),
    enabled: selectedIds.length >= 2,
  });

  const comparison = Array.isArray(comparisonData) ? comparisonData as CampaignComparisonData[] : [];

  function toggleCampaign(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  // Compute max values for bar charts
  const maxDelivered = Math.max(...comparison.map((c) => c.metrics.delivered), 1);
  const maxOpened = Math.max(...comparison.map((c) => c.metrics.opened), 1);
  const maxClicked = Math.max(...comparison.map((c) => c.metrics.clicked), 1);
  const maxBudget = Math.max(...comparison.map((c) => c.budget), 1);

  const METRIC_COLORS = ["var(--op-accent)", "var(--op-success)", "var(--op-warning)", "var(--op-danger)", "var(--op-badge-purple)", "var(--op-accent)"];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("marketing.campaignComparison", "Campaign Comparison")}</h1>
          <p className="op-page-subtitle">
            Select 2 or more campaigns to compare their performance side-by-side
          </p>
        </div>
      </div>

      {/* Campaign selector */}
      <div className="op-section-card" style={{ padding: "20px 24px", marginBottom: 20 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 600 }}>
          Select Campaigns to Compare
        </h2>
        {campaignsLoading ? (
          <div className="op-spinner" style={{ margin: "2rem auto" }} />
        ) : campaigns.length === 0 ? (
          <p style={{ color: "var(--op-muted)", fontSize: 14 }}>
            No campaigns found. Create campaigns first.
          </p>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {campaigns.map((c) => {
              const selected = selectedIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  onClick={() => toggleCampaign(c.id)}
                  style={{
                    padding: "6px 14px",
                    borderRadius: 20,
                    border: `2px solid ${selected ? "var(--op-accent-dk)" : "var(--op-border)"}`,
                    background: selected ? "var(--op-accent-dk)" : "transparent",
                    color: selected ? "#fff" : "var(--op-text)",
                    fontSize: 13,
                    fontWeight: selected ? 600 : 400,
                    cursor: "pointer",
                    transition: "all 0.15s",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <span className={`op-badge ${STATUS_BADGE[c.status] ?? "op-badge--neutral"}`} style={{ fontSize: 10 }}>
                    {c.status}
                  </span>
                  {c.name}
                </button>
              );
            })}
          </div>
        )}
        {selectedIds.length === 1 && (
          <p style={{ marginTop: 10, fontSize: 13, color: "var(--op-muted)" }}>
            Select at least one more campaign to compare.
          </p>
        )}
      </div>

      {/* Comparison table */}
      {selectedIds.length >= 2 && (
        <>
          {compLoading ? (
            <div className="op-spinner" style={{ margin: "4rem auto" }} />
          ) : comparison.length === 0 ? (
            <p style={{ color: "var(--op-muted)" }}>No data available for selected campaigns.</p>
          ) : (
            <>
              {/* Summary cards */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${comparison.length}, 1fr)`,
                  gap: 12,
                  marginBottom: 20,
                }}
              >
                {comparison.map((c, i) => (
                  <div
                    key={c.id}
                    className="op-section-card"
                    style={{
                      padding: "16px 20px",
                      borderTop: `4px solid ${METRIC_COLORS[i % METRIC_COLORS.length]}`,
                      borderRadius: 8,
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{c.name}</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                      <span className={`op-badge ${STATUS_BADGE[c.status] ?? "op-badge--neutral"}`} style={{ fontSize: 11 }}>
                        {c.status}
                      </span>
                      <span className="op-badge op-badge--neutral" style={{ fontSize: 11 }}>{c.type}</span>
                    </div>
                    {c.startDate && (
                      <div style={{ fontSize: 12, color: "var(--op-muted)" }}>
                        {new Date(c.startDate).toLocaleDateString()}
                        {c.endDate && ` → ${new Date(c.endDate).toLocaleDateString()}`}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Metrics comparison */}
              <div className="op-section-card" style={{ padding: "20px 24px", marginBottom: 20 }}>
                <h2 style={{ margin: "0 0 16px", fontSize: 15, fontWeight: 600 }}>Email Metrics</h2>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: "2px solid var(--op-border)" }}>
                      <th style={{ textAlign: "left", padding: "8px 12px", fontWeight: 600, width: 140 }}>Metric</th>
                      {comparison.map((c, i) => (
                        <th
                          key={c.id}
                          style={{
                            textAlign: "left",
                            padding: "8px 12px",
                            fontWeight: 600,
                            color: METRIC_COLORS[i % METRIC_COLORS.length],
                          }}
                        >
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { label: "Delivered", key: "delivered" as const, max: maxDelivered, color: "var(--op-accent)" },
                      { label: "Opened", key: "opened" as const, max: maxOpened, color: "var(--op-success)" },
                      { label: "Clicked", key: "clicked" as const, max: maxClicked, color: "var(--op-warning)" },
                      { label: "Open Rate", key: "openRate" as const, isRate: true },
                      { label: "Click Rate", key: "clickRate" as const, isRate: true },
                      { label: "Bounced", key: "bounced" as const, max: 1, color: "var(--op-danger)" },
                      { label: "Unsubscribed", key: "unsubscribed" as const, max: 1, color: "var(--op-badge-purple)" },
                    ].map(({ label, key, max, color, isRate }) => (
                      <tr
                        key={key}
                        style={{ borderBottom: "1px solid var(--op-border)" }}
                      >
                        <td style={{ padding: "10px 12px", fontWeight: 500, color: "var(--op-muted)" }}>
                          {label}
                        </td>
                        {comparison.map((c, i) => (
                          <td key={c.id} style={{ padding: "10px 12px" }}>
                            {isRate ? (
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <div
                                  style={{
                                    flex: 1,
                                    height: 8,
                                    background: "var(--op-bg)",
                                    borderRadius: 4,
                                    overflow: "hidden",
                                  }}
                                >
                                  <div
                                    style={{
                                      width: `${Math.min(c.metrics[key] as number, 100)}%`,
                                      height: "100%",
                                      background: METRIC_COLORS[i % METRIC_COLORS.length],
                                      borderRadius: 4,
                                    }}
                                  />
                                </div>
                                <span style={{ fontSize: 12, fontWeight: 600, minWidth: 40 }}>
                                  {(c.metrics[key] as number).toFixed(1)}%
                                </span>
                              </div>
                            ) : (
                              <MetricBar
                                value={c.metrics[key] as number}
                                max={max ?? 1}
                                color={color ?? METRIC_COLORS[i % METRIC_COLORS.length]!}
                              />
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Budget comparison */}
              <div className="op-section-card" style={{ padding: "20px 24px" }}>
                <h2 style={{ margin: "0 0 16px", fontSize: 15, fontWeight: 600 }}>Budget & Spend</h2>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: "2px solid var(--op-border)" }}>
                      <th style={{ textAlign: "left", padding: "8px 12px", fontWeight: 600, width: 140 }}>Metric</th>
                      {comparison.map((c, i) => (
                        <th
                          key={c.id}
                          style={{
                            textAlign: "left",
                            padding: "8px 12px",
                            fontWeight: 600,
                            color: METRIC_COLORS[i % METRIC_COLORS.length],
                          }}
                        >
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { label: "Budget", key: "budget" as const },
                      { label: "Spent", key: "spent" as const },
                    ].map(({ label, key }) => (
                      <tr key={key} style={{ borderBottom: "1px solid var(--op-border)" }}>
                        <td style={{ padding: "10px 12px", fontWeight: 500, color: "var(--op-muted)" }}>
                          {label}
                        </td>
                        {comparison.map((c, i) => (
                          <td key={c.id} style={{ padding: "10px 12px" }}>
                            <MetricBar
                              value={c[key]}
                              max={maxBudget}
                              color={METRIC_COLORS[i % METRIC_COLORS.length]!}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr>
                      <td style={{ padding: "10px 12px", fontWeight: 500, color: "var(--op-muted)" }}>
                        Budget Used
                      </td>
                      {comparison.map((c) => (
                        <td key={c.id} style={{ padding: "10px 12px" }}>
                          <span
                            style={{
                              fontWeight: 600,
                              color:
                                c.budget > 0 && c.spent / c.budget > 0.9
                                  ? "var(--op-danger)"
                                  : "var(--op-text)",
                            }}
                          >
                            {c.budget > 0 ? `${((c.spent / c.budget) * 100).toFixed(1)}%` : "—"}
                          </span>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {selectedIds.length === 0 && !campaignsLoading && campaigns.length > 0 && (
        <div
          style={{
            padding: "3rem",
            textAlign: "center",
            color: "var(--op-muted)",
            background: "var(--op-bg)",
            borderRadius: 10,
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>Select campaigns to compare</div>
          <div style={{ fontSize: 14 }}>Choose 2 or more campaigns from the list above</div>
        </div>
      )}
    </div>
  );
}
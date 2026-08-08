import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CRM_HERO_CONFIG } from "../config/crmHeroConfig";

interface Deal {
  id: string;
  name: string;
  value: number;
  stage: string;
  probability: number;
  aiScore?: number;
  riskFlags?: string[];
}

interface PipelineStats {
  totalDeals: number;
  totalValue: number;
  winRate: number;
  avgDealSize: number;
  aiPredictedWins: number;
}

const C = {
  brand: "var(--op-accent)",
  brandDk: "var(--op-info)",
  brandLt: "var(--op-accent-lt)",
  navy: "var(--op-text)",
  success: "var(--op-success)",
  successBg: "var(--op-success-bg)",
  warning: "var(--op-warning)",
  warningBg: "var(--op-warning-bg)",
  danger: "var(--op-danger)",
  dangerBg: "var(--op-danger-bg)",
  surface: "var(--op-white)",
  bg: "var(--op-bg)",
  border: "var(--op-border)",
  text: "var(--op-brand-dk)",
  muted: "var(--op-muted)",
};

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function getStageColor(stage: string): string {
  const map: Record<string, string> = {
    lead: "var(--op-warning)",
    qualified: "var(--op-accent)",
    proposal: "var(--op-text)",
    negotiation: "var(--op-success)",
    closed_won: "var(--op-success)",
    closed_lost: "var(--op-danger)",
  };
  return map[stage] || C.muted;
}

export function CRMHeroSection() {
  const navigate = useNavigate();
  const [_selectedDeal, setSelectedDeal] = useState<string | null>(null);

  const { data: pipelineStats } = useQuery<PipelineStats>({
    queryKey: ["crm", "pipeline-stats"],
    queryFn: async () => {
      const res = await fetch("/api/crm/pipeline/stats");
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    enabled: CRM_HERO_CONFIG.features.aiPipelineInsights.enabled,
  });

  const { data: deals } = useQuery<Deal[]>({
    queryKey: ["crm", "deals"],
    queryFn: async () => {
      const res = await fetch("/api/leads/opportunities?limit=10");
      if (!res.ok) throw new Error("Failed");
      const json = await res.json();
      return (json?.items ?? []) as Deal[];
    },
    enabled: CRM_HERO_CONFIG.features.aiFirstSelling.enabled,
  });

  const aiFeatures = CRM_HERO_CONFIG.features;

  return (
    <div style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <div style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: "1rem",
      }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 600, color: C.navy }}>
            CRM Dashboard
          </h1>
          <p style={{ margin: "0.25rem 0 0", color: C.muted, fontSize: "0.875rem" }}>
            Accounts, pipeline, and activities
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          {aiFeatures.aiFirstSelling.enabled && (
            <button
              onClick={() => navigate("/crm/ai-intelligence")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
                padding: "0.5rem 1rem",
                background: C.brand,
                color: "#fff",
                border: "none",
                borderRadius: "6px",
                fontSize: "0.875rem",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2a2 2 0 012 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 017 7h1a1 1 0 011 1v3a1 1 0 01-1 1h-1v1a2 2 0 01-2 2H5a2 2 0 01-2-2v-1H2a1 1 0 01-1-1v-3a1 1 0 011-1h1a7 7 0 017-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 012-2z" />
                <circle cx="7" cy="17" r="2" fill="currentColor" />
                <circle cx="17" cy="17" r="2" fill="currentColor" />
              </svg>
              AI Intelligence
            </button>
          )}
        </div>
      </div>

      {aiFeatures.aiPipelineInsights.enabled && pipelineStats && (
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "1rem",
        }}>
          <div style={{
            background: C.surface,
            borderRadius: "8px",
            padding: "1rem",
            border: `1px solid ${C.border}`,
          }}>
            <div style={{ fontSize: "0.75rem", color: C.muted, textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Total Pipeline
            </div>
            <div style={{ fontSize: "1.5rem", fontWeight: 600, color: C.navy, marginTop: "0.25rem" }}>
              {formatCurrency(pipelineStats.totalValue)}
            </div>
            <div style={{ fontSize: "0.8125rem", color: C.muted, marginTop: "0.25rem" }}>
              {pipelineStats.totalDeals} deals
            </div>
          </div>

          <div style={{
            background: C.surface,
            borderRadius: "8px",
            padding: "1rem",
            border: `1px solid ${C.border}`,
          }}>
            <div style={{ fontSize: "0.75rem", color: C.muted, textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Avg. pipeline probability
            </div>
            <div style={{ fontSize: "1.5rem", fontWeight: 600, color: C.success, marginTop: "0.25rem" }}>
              {pipelineStats.aiPredictedWins}%
            </div>
            <div style={{ fontSize: "0.8125rem", color: C.muted, marginTop: "0.25rem" }}>
              vs {pipelineStats.winRate}% actual
            </div>
          </div>

          <div style={{
            background: C.surface,
            borderRadius: "8px",
            padding: "1rem",
            border: `1px solid ${C.border}`,
          }}>
            <div style={{ fontSize: "0.75rem", color: C.muted, textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Avg Deal Size
            </div>
            <div style={{ fontSize: "1.5rem", fontWeight: 600, color: C.navy, marginTop: "0.25rem" }}>
              {formatCurrency(pipelineStats.avgDealSize)}
            </div>
          </div>
        </div>
      )}

      {aiFeatures.realTimeCollaboration.enabled && (
        <div style={{
          background: C.surface,
          borderRadius: "8px",
          border: `1px solid ${C.border}`,
          overflow: "hidden",
        }}>
          <div style={{
            padding: "1rem",
            borderBottom: `1px solid ${C.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}>
            <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 600, color: C.navy }}>
              Active Deals
            </h3>
            <div style={{ fontSize: "0.75rem", color: C.muted }}>Real-time collaboration</div>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
              <thead>
                <tr style={{ background: C.bg }}>
                  <th style={{ padding: "0.75rem 1rem", textAlign: "left", fontWeight: 500, color: C.muted }}>Deal</th>
                  <th style={{ padding: "0.75rem 1rem", textAlign: "right", fontWeight: 500, color: C.muted }}>Value</th>
                  <th style={{ padding: "0.75rem 1rem", textAlign: "center", fontWeight: 500, color: C.muted }}>Stage</th>
                  <th style={{ padding: "0.75rem 1rem", textAlign: "center", fontWeight: 500, color: C.muted }}>AI Score</th>
                  <th style={{ padding: "0.75rem 1rem", textAlign: "center", fontWeight: 500, color: C.muted }}>Risk</th>
                </tr>
              </thead>
              <tbody>
                {deals?.slice(0, 5).map((deal) => (
                  <tr
                    key={deal.id}
                    onClick={() => setSelectedDeal(deal.id)}
                    style={{ cursor: "pointer", borderTop: `1px solid ${C.border}` }}
                  >
                    <td style={{ padding: "0.75rem 1rem" }}>
                      <div style={{ fontWeight: 500, color: C.text }}>{deal.name}</div>
                    </td>
                    <td style={{ padding: "0.75rem 1rem", textAlign: "right", fontWeight: 500 }}>
                      {formatCurrency(deal.value)}
                    </td>
                    <td style={{ padding: "0.75rem 1rem", textAlign: "center" }}>
                      <span style={{
                        display: "inline-block",
                        padding: "0.25rem 0.5rem",
                        borderRadius: "4px",
                        fontSize: "0.75rem",
                        fontWeight: 500,
                        background: `${getStageColor(deal.stage)}15`,
                        color: getStageColor(deal.stage),
                        textTransform: "capitalize",
                      }}>
                        {deal.stage.replace("_", " ")}
                      </span>
                    </td>
                    <td style={{ padding: "0.75rem 1rem", textAlign: "center" }}>
                      {deal.aiScore !== undefined && (
                        <span style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.25rem",
                          color: deal.aiScore >= 70 ? C.success : deal.aiScore >= 40 ? C.warning : C.danger,
                          fontWeight: 500,
                        }}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                          </svg>
                          {deal.aiScore}%
                        </span>
                      )}
                    </td>
                    <td style={{ padding: "0.75rem 1rem", textAlign: "center" }}>
                      {deal.riskFlags && deal.riskFlags.length > 0 && (
                        <span style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.25rem",
                          color: C.danger,
                          fontSize: "0.75rem",
                        }}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                            <line x1="12" y1="9" x2="12" y2="13" />
                            <line x1="12" y1="17" x2="12.01" y2="17" />
                          </svg>
                          {deal.riskFlags.length}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {aiFeatures.advancedAnalytics.enabled && (
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: "1rem",
        }}>
          <div style={{
            background: C.surface,
            borderRadius: "8px",
            padding: "1rem",
            border: `1px solid ${C.border}`,
          }}>
            <h4 style={{ margin: "0 0 1rem", fontSize: "0.875rem", fontWeight: 600, color: C.navy }}>
              AI Insights
            </h4>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <div style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "0.75rem",
                padding: "0.75rem",
                background: C.brandLt,
                borderRadius: "6px",
              }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.brand} strokeWidth="2" style={{ flexShrink: 0, marginTop: "2px" }}>
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="16" x2="12" y2="12" />
                  <line x1="12" y1="8" x2="12.01" y2="8" />
                </svg>
                <div style={{ fontSize: "0.8125rem", color: C.text }}>
                  <strong>3 deals</strong> at risk of stagnation. Consider scheduling follow-ups.
                </div>
              </div>
              <div style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "0.75rem",
                padding: "0.75rem",
                background: C.successBg,
                borderRadius: "6px",
              }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.success} strokeWidth="2" style={{ flexShrink: 0, marginTop: "2px" }}>
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <div style={{ fontSize: "0.8125rem", color: C.text }}>
                  <strong>Top performer:</strong> Sarah closed 5 deals this month (+40% vs avg)
                </div>
              </div>
            </div>
          </div>

          <div style={{
            background: C.surface,
            borderRadius: "8px",
            padding: "1rem",
            border: `1px solid ${C.border}`,
          }}>
            <h4 style={{ margin: "0 0 1rem", fontSize: "0.875rem", fontWeight: 600, color: C.navy }}>
              Quick Actions
            </h4>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              <button style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                padding: "0.625rem",
                background: "transparent",
                border: `1px solid ${C.border}`,
                borderRadius: "6px",
                fontSize: "0.8125rem",
                color: C.text,
                cursor: "pointer",
                textAlign: "left",
              }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={C.brand} strokeWidth="2">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                  <polyline points="22,6 12,13 2,6" />
                </svg>
                Generate AI email draft
              </button>
              <button style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                padding: "0.625rem",
                background: "transparent",
                border: `1px solid ${C.border}`,
                borderRadius: "6px",
                fontSize: "0.8125rem",
                color: C.text,
                cursor: "pointer",
                textAlign: "left",
              }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={C.brand} strokeWidth="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                Schedule AI-optimized follow-up
              </button>
              <button style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                padding: "0.625rem",
                background: "transparent",
                border: `1px solid ${C.border}`,
                borderRadius: "6px",
                fontSize: "0.8125rem",
                color: C.text,
                cursor: "pointer",
                textAlign: "left",
              }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={C.brand} strokeWidth="2">
                  <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                </svg>
                Create follow-up task
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
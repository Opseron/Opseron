import React from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

// ── Types ────────────────────────────────────────────────────────────────────

interface CampaignAnalyticsData {
  campaignId: string;
  campaignName: string;
  totalSent: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  unsubscribed: number;
  openRate: string;
  clickRate: string;
  unsubscribeRate: string;
  attributedRevenue: number;
}

// ── Funnel Bar ────────────────────────────────────────────────────────────────

function FunnelBar({ label, value, total, color }: {
  label: string;
  value: number;
  total: number;
  color: string;
}) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontSize: 13 }}>
        <span style={{ fontWeight: 500 }}>{label}</span>
        <span style={{ color: "#666" }}>{value.toLocaleString()} <span style={{ color: "#aaa" }}>({pct}%)</span></span>
      </div>
      <div style={{ height: 10, background: "var(--op-bg)", borderRadius: 5, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 5, transition: "width 0.4s ease" }} />
      </div>
    </div>
  );
}

// ── KPI Card ──────────────────────────────────────────────────────────────────

function KpiCard({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <div className="op-stat-card">
      <div>
        <div className="op-stat-card__label">{label}</div>
        <div className="op-stat-card__value" style={{ color: color ?? "inherit" }}>{value}</div>
        {sub && <div style={{ fontSize: 11, color: "#888", marginTop: 2 }}>{sub}</div>}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function CampaignAnalytics() {
  const { t } = useTranslation();
  const { id: campaignId } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data, isLoading, error } = useQuery<CampaignAnalyticsData>({
    queryKey: ["campaign-analytics", campaignId],
    queryFn: () => api.get(`/api/marketing/campaigns/${campaignId}/analytics`).then(r => r.data),
    enabled: !!campaignId,
    staleTime: 60_000,
  });

  if (!campaignId) {
    return (
      <div className="op-page">
        <div className="op-page-header">
          <div>
            <h1 className="op-page-title">{t("marketing.analytics", "Analytics")}</h1>
            <p className="op-page-subtitle">{t("marketing.analyticsDesc", "Select a campaign to view delivery, engagement, and revenue metrics.")}</p>
          </div>
        </div>
        <div className="op-section-card" style={{ padding: "64px 32px", textAlign: "center" }}>
          <div className="op-empty-state">
            <div className="op-empty-state__icon">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="1.5">
                <path d="M18 20V10M12 20V4M6 20v-6" />
              </svg>
            </div>
            <div className="op-empty-state__title">{t("marketing.selectCampaign", "Select a Campaign")}</div>
            <div className="op-empty-state__description">
              {t("marketing.selectCampaignDesc", "Navigate to a specific campaign and open its Analytics tab to view metrics.")}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">
            {isLoading ? "Loading…" : (data?.campaignName ?? "Campaign Analytics")}
          </h1>
          <p className="op-page-subtitle">Delivery, engagement, and revenue metrics</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(-1)}>{t("actions.back", "Back")}</button>
        </div>
      </div>

      {isLoading && <div className="op-spinner" style={{ margin: "4rem auto" }} />}

      {error && (
        <div className="op-section-card" style={{ padding: 24, color: "var(--op-danger)", textAlign: "center" }}>
          Failed to load analytics. Please try again.
        </div>
      )}

      {data && (
        <>
          {/* KPI strip */}
          <div className="op-stats-grid" style={{ marginBottom: 24 }}>
            <KpiCard label="Total Sent"     value={(data.totalSent ?? 0).toLocaleString()} />
            <KpiCard label="Open Rate"      value={data.openRate ?? "0%"}      color="var(--op-success)" sub={`${(data.opened ?? 0).toLocaleString()} opens`} />
            <KpiCard label="Click Rate"     value={data.clickRate ?? "0%"}     color="var(--op-accent)" sub={`${(data.clicked ?? 0).toLocaleString()} clicks`} />
            <KpiCard label="Unsubscribes"   value={data.unsubscribeRate ?? "0%"} color="var(--op-danger)" sub={`${(data.unsubscribed ?? 0).toLocaleString()} unsubs`} />
            <KpiCard
              label="Attributed Revenue"
              value={(data.attributedRevenue ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0 })}
              color="var(--op-chart-3)"
            />
          </div>

          {/* Funnel chart */}
          <div className="op-section-card" style={{ padding: 24, marginBottom: 24 }}>
            <h2 className="op-section__title" style={{ marginBottom: 20 }}>Engagement Funnel</h2>
            <FunnelBar label="Sent"          value={data.totalSent}      total={data.totalSent}  color="var(--op-gray-400)" />
            <FunnelBar label="Delivered"     value={data.delivered}      total={data.totalSent}  color="var(--op-info)" />
            <FunnelBar label="Opened"        value={data.opened}         total={data.totalSent}  color="var(--op-success)" />
            <FunnelBar label="Clicked"       value={data.clicked}        total={data.totalSent}  color="var(--op-accent)" />
            <FunnelBar label="Unsubscribed"  value={data.unsubscribed}   total={data.totalSent}  color="var(--op-danger)" />
            <FunnelBar label="Bounced"       value={data.bounced}        total={data.totalSent}  color="var(--op-chart-4)" />
          </div>

          {/* Revenue attribution */}
          <div className="op-section-card" style={{ padding: 24 }}>
            <h2 className="op-section__title" style={{ marginBottom: 12 }}>Revenue Attribution</h2>
            {data.attributedRevenue > 0 ? (
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <div style={{ fontSize: 32, fontWeight: 700, color: "var(--op-chart-3)" }}>
                  {data.attributedRevenue.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0 })}
                </div>
                <div style={{ color: "#666", fontSize: 13 }}>
                  Revenue attributed to leads converted from this campaign
                </div>
              </div>
            ) : (
              <p style={{ color: "#888", margin: 0 }}>
                No revenue attributed yet. Revenue is attributed when a campaign member converts to a paying customer.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
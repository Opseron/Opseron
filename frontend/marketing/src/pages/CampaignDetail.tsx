import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";

// ── Types ────────────────────────────────────────────────────────────────────

interface Campaign {
  id: string;
  name: string;
  type: string;
  status: string;
  startDate?: string;
  endDate?: string;
  budget?: number;
  description?: string;
  ownerName?: string;
  audienceSize?: number;
  segmentName?: string;
  listName?: string;
}

interface CampaignBudget {
  budget: number;
  spent: number;
  remaining: number;
  pct: number;
}

interface CampaignAnalytics {
  totalSent: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  unsubscribed: number;
  converted: number;
  openRate: string;
  clickRate: string;
  bounceRate: string;
  deliveryRate: string;
  spamRate: string;
  unsubscribeRate: string;
  attributedRevenue: number;
}

interface ABTestVariant {
  name: string;
  subjectLine?: string;
  sentCount: number;
  openRate: number;
  clickRate: number;
}

interface ABTest {
  id: string;
  status: "running" | "completed" | "cancelled";
  variants: ABTestVariant[];
  splitPct: number;
  winnerMetric: "open_rate" | "click_rate";
  winnerAfterHours: number;
  winnerVariant?: string;
  startedAt?: string;
  completedAt?: string;
  significanceReached?: boolean;
}

interface AttributionData {
  model: string;
  revenue: number;
  touchpoints: number;
  conversions: number;
  breakdown: Array<{ label: string; value: number; pct: number }>;
}

interface CampaignRoi {
  attributedRevenue: number;
  spent: number;
  roi: number;
  roas: number;
  currency: string;
}

type TabId = "overview" | "audience" | "email" | "abtest" | "attribution";

// ── Skeleton ─────────────────────────────────────────────────────────────────

function Skeleton({ width = "100%", height = 16 }: { width?: string | number; height?: number }) {
  return (
    <div
      className="op-skeleton"
      style={{ width, height, borderRadius: 6, display: "inline-block" }}
    />
  );
}

// ── Budget Progress Bar ───────────────────────────────────────────────────────

function BudgetProgressBar({ budget, spent }: { budget: number; spent: number }) {
  const pct = budget > 0 ? Math.min(Math.round((spent / budget) * 100), 100) : 0;
  const color = pct >= 100 ? "var(--op-danger)" : pct >= 80 ? "var(--op-warning)" : "var(--op-success)";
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
      <div style={{ height: 8, background: "var(--op-border)", borderRadius: 99, overflow: "hidden" }}>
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

// ── Campaign Funnel Chart ─────────────────────────────────────────────────────

function CampaignFunnelChart({ data }: { data: CampaignAnalytics }) {
  const { t } = useTranslation();
  const n = (v: number | undefined | null) => v ?? 0;
  const steps = [
    { label: t("marketing.kpi.sent", "Sent"),          value: n(data.totalSent),     color: "var(--op-gray-400)" },
    { label: t("marketing.kpi.delivered", "Delivered"),     value: n(data.delivered),     color: "var(--op-info)" },
    { label: t("marketing.kpi.opened", "Opened"),        value: n(data.opened),        color: "var(--op-success)" },
    { label: t("marketing.kpi.clicked", "Clicked"),       value: n(data.clicked),       color: "var(--op-accent)" },
    { label: t("marketing.kpi.converted", "Converted"),     value: n(data.converted),     color: "var(--op-chart-3)" },
  ];
  const max = n(data.totalSent) || 1;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {steps.map((step) => {
        const pct = Math.round((step.value / max) * 100);
        return (
          <div key={step.label}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600, color: "var(--op-text)" }}>{step.label}</span>
              <span style={{ color: "var(--op-muted)" }}>
                {step.value.toLocaleString()} <span style={{ color: "#aaa" }}>({pct}%)</span>
              </span>
            </div>
            <div style={{ height: 10, background: "var(--op-border)", borderRadius: 5, overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  width: `${pct}%`,
                  background: step.color,
                  borderRadius: 5,
                  transition: "width 0.4s ease",
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── AB Test Results Card ──────────────────────────────────────────────────────

function ABTestResultsCard({
  test,
  onPickWinner,
  isPicking,
}: {
  test: ABTest;
  onPickWinner: (variantName: string) => void;
  isPicking: boolean;
}) {
  const { t } = useTranslation();
  const metricLabel = test.winnerMetric === "open_rate" ? t("marketing.openRate", "Open Rate") : t("marketing.clickRate", "Click Rate");
  const getMetric = (v: ABTestVariant) =>
    test.winnerMetric === "open_rate" ? v.openRate : v.clickRate;

  const sorted = [...test.variants].sort((a, b) => getMetric(b) - getMetric(a));
  const leader = sorted[0];

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
        <span
          className={`op-badge ${
            test.status === "running"
              ? "op-badge--info"
              : test.status === "completed"
              ? "op-badge--success"
              : "op-badge--neutral"
          }`}
        >
          {test.status}
        </span>
        <span style={{ fontSize: 12, color: "var(--op-muted)" }}>
          {t("marketing.winnerMetric", "Winner metric")}: <strong>{metricLabel}</strong>
        </span>
        {test.significanceReached && (
          <span className="op-badge op-badge--success">{t("marketing.statisticallySignificant", "Statistically significant")}</span>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: `repeat(${test.variants.length}, 1fr)`, gap: 12 }}>
        {test.variants.map((v) => {
          const isLeader = v.name === leader?.name;
          const isWinner = v.name === test.winnerVariant;
          return (
            <div
              key={v.name}
              className="op-section-card"
              style={{
                padding: 16,
                border: isWinner
                  ? "2px solid var(--op-success)"
                  : isLeader && test.status === "running"
                  ? "2px solid var(--op-accent)"
                  : undefined,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={{ fontWeight: 700, fontSize: 13 }}>{v.name}</span>
                {isWinner && <span className="op-badge op-badge--success">{t("marketing.winner", "Winner")}</span>}
                {isLeader && !isWinner && test.status === "running" && (
                  <span className="op-badge op-badge--info">{t("marketing.leading", "Leading")}</span>
                )}
              </div>
              {v.subjectLine && (
                <div style={{ fontSize: 11, color: "var(--op-muted)", marginBottom: 8 }}>
                  &quot;{v.subjectLine}&quot;
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span style={{ color: "var(--op-muted)" }}>{t("marketing.kpi.sent", "Sent")}</span>
                  <strong>{v.sentCount.toLocaleString()}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span style={{ color: "var(--op-muted)" }}>{t("marketing.openRate", "Open Rate")}</span>
                  <strong style={{ color: "var(--op-success)" }}>{(v.openRate * 100).toFixed(1)}%</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span style={{ color: "var(--op-muted)" }}>{t("marketing.clickRate", "Click Rate")}</span>
                  <strong style={{ color: "var(--op-accent)" }}>{(v.clickRate * 100).toFixed(1)}%</strong>
                </div>
              </div>
              {test.status === "running" && !test.winnerVariant && (
                <button
                  className="op-btn op-btn--secondary op-btn--sm"
                  style={{ width: "100%", marginTop: 12 }}
                  onClick={() => onPickWinner(v.name)}
                  disabled={isPicking}
                >
                  {isPicking ? t("actions.picking", "Picking…") : t("marketing.pickWinner", "Pick as Winner")}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Attribution Model Picker ──────────────────────────────────────────────────

function AttributionModelPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const { t } = useTranslation();
  const models = [
    { id: "first_touch", label: t("marketing.firstTouch", "First Touch"), desc: t("marketing.firstTouchDesc", "100% credit to first interaction") },
    { id: "last_touch",  label: t("marketing.lastTouch", "Last Touch"),  desc: t("marketing.lastTouchDesc", "100% credit to last interaction") },
    { id: "linear",      label: t("marketing.linear", "Linear"),      desc: t("marketing.linearDesc", "Equal credit across all touches") },
    { id: "time_decay",  label: t("marketing.timeDecay", "Time Decay"),  desc: t("marketing.timeDecayDesc", "More credit to recent touches") },
  ];
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {models.map((m) => (
        <button
          key={m.id}
          onClick={() => onChange(m.id)}
          style={{
            padding: "6px 14px",
            borderRadius: 6,
            border: `1px solid ${value === m.id ? "var(--op-accent)" : "var(--op-border)"}`,
            background: value === m.id ? "var(--op-accent-lt)" : "var(--op-surface)",
            color: value === m.id ? "var(--op-accent)" : "var(--op-text)",
            fontWeight: value === m.id ? 700 : 500,
            fontSize: 12,
            cursor: "pointer",
            transition: "all 140ms",
          }}
          title={m.desc}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt$(n: number) {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0 });
}

function fmtPct(n: string | number) {
  const v = typeof n === "string" ? parseFloat(n) : n;
  return isNaN(v) ? "—" : `${v.toFixed(1)}%`;
}

function statusBadge(status: string) {
  const cls =
    status === "active"    ? "op-badge--success" :
    status === "completed" ? "op-badge--info"    :
    status === "draft"     ? "op-badge--neutral" :
    status === "paused"    ? "op-badge--warning" :
    "op-badge--neutral";
  return <span className={`op-badge ${cls}`}>{status}</span>;
}

// ── KPI Card ──────────────────────────────────────────────────────────────────

function KpiCard({
  label,
  value,
  sub,
  color,
}: {
  label: string;
  value: string | number;
  sub?: string;
  color?: string;
}) {
  return (
    <div className="op-stat-card">
      <div>
        <div className="op-stat-card__label">{label}</div>
        <div className="op-stat-card__value" style={{ color: color ?? "inherit", fontSize: "1.25rem" }}>
          {value}
        </div>
        {sub && <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 2 }}>{sub}</div>}
      </div>
    </div>
  );
}

// ── Tab: Overview ─────────────────────────────────────────────────────────────

function OverviewTab({
  campaign,
  analytics,
  budget,
  analyticsLoading,
  budgetLoading,
  roi,
  roiLoading,
}: {
  campaign: Campaign;
  analytics?: CampaignAnalytics;
  budget?: CampaignBudget;
  analyticsLoading: boolean;
  budgetLoading: boolean;
  roi?: CampaignRoi;
  roiLoading: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Key metrics */}
      <div className="op-stats-grid">
        {analyticsLoading ? (
          Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="op-stat-card">
              <div style={{ width: "100%" }}>
                <Skeleton width="60%" height={10} />
                <div style={{ marginTop: 8 }}>
                  <Skeleton width="40%" height={24} />
                </div>
              </div>
            </div>
          ))
        ) : analytics ? (
          <>
            <KpiCard label={t("marketing.kpi.sent",         "Sent")}         value={(analytics.totalSent ?? 0).toLocaleString()} />
            <KpiCard label={t("marketing.kpi.delivered",    "Delivered")}    value={(analytics.delivered ?? 0).toLocaleString()} sub={fmtPct(analytics.deliveryRate)} color="var(--op-success)" />
            <KpiCard label={t("marketing.kpi.opened",       "Opened")}       value={(analytics.opened ?? 0).toLocaleString()}    sub={fmtPct(analytics.openRate)}     color="var(--op-accent)" />
            <KpiCard label={t("marketing.kpi.clicked",      "Clicked")}      value={(analytics.clicked ?? 0).toLocaleString()}   sub={fmtPct(analytics.clickRate)}    color="var(--op-accent)" />
            <KpiCard label={t("marketing.kpi.bounced",      "Bounced")}      value={(analytics.bounced ?? 0).toLocaleString()}   sub={fmtPct(analytics.bounceRate)}   color="var(--op-warning)" />
            <KpiCard label={t("marketing.kpi.unsubscribed", "Unsubscribed")} value={(analytics.unsubscribed ?? 0).toLocaleString()} sub={fmtPct(analytics.unsubscribeRate)} color="var(--op-danger)" />
            <KpiCard label={t("marketing.kpi.converted",    "Converted")}    value={(analytics.converted ?? 0).toLocaleString()} color="var(--op-chart-3)" />
            {roiLoading ? (
              <>
                <div className="op-stat-card">
                  <div style={{ width: "100%" }}>
                    <Skeleton width="45%" height={10} />
                    <div style={{ marginTop: 8 }}>
                      <Skeleton width="35%" height={24} />
                    </div>
                  </div>
                </div>
                <div className="op-stat-card">
                  <div style={{ width: "100%" }}>
                    <Skeleton width="45%" height={10} />
                    <div style={{ marginTop: 8 }}>
                      <Skeleton width="35%" height={24} />
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                <KpiCard label={t("marketing.kpi.roi",  "ROI")}  value={`${roi?.roi ?? 0}%`} color={(roi?.roi ?? 0) >= 0 ? "var(--op-success)" : "var(--op-danger)"} />
                <KpiCard label={t("marketing.kpi.roas", "ROAS")} value={(roi?.roas ?? 0).toFixed(2)} color="var(--op-accent)" />
              </>
            )}
          </>
        ) : (
          <div className="op-section-card" style={{ padding: 24, gridColumn: "1/-1", textAlign: "center", color: "var(--op-muted)" }}>
            {t("marketing.noAnalytics", "No analytics data available yet.")}
          </div>
        )}
      </div>

      {/* Funnel + Budget row */}
      <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div className="op-section-card" style={{ padding: 20 }}>
          <div className="op-section-card__title" style={{ marginBottom: 16 }}>{t("marketing.engagementFunnel", "Engagement Funnel")}</div>
          {analyticsLoading ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} height={10} />)}
            </div>
          ) : analytics ? (
            <CampaignFunnelChart data={analytics} />
          ) : (
            <p style={{ color: "var(--op-muted)", fontSize: 13 }}>{t("marketing.noDataYet", "No data yet.")}</p>
          )}
        </div>

        <div className="op-section-card" style={{ padding: 20 }}>
          <div className="op-section-card__title" style={{ marginBottom: 16 }}>{t("marketing.budgetUtilization", "Budget Utilization")}</div>
          {budgetLoading ? (
            <Skeleton height={40} />
          ) : budget ? (
            <BudgetProgressBar budget={budget.budget} spent={budget.spent} />
          ) : campaign.budget ? (
            <BudgetProgressBar budget={campaign.budget} spent={0} />
          ) : (
            <p style={{ color: "var(--op-muted)", fontSize: 13 }}>{t("marketing.noBudgetSet", "No budget set for this campaign.")}</p>
          )}

          {analytics && analytics.attributedRevenue > 0 && (
            <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--op-border)" }}>
              <div className="op-detail-grid__label" style={{ marginBottom: 4 }}>{t("marketing.attributedRevenue", "Attributed Revenue")}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: "var(--op-chart-3)" }}>
                {fmt$(analytics.attributedRevenue)}
              </div>
              {budget && budget.spent > 0 && (
                <div style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 4 }}>
                  ROI: {(((analytics.attributedRevenue - budget.spent) / budget.spent) * 100).toFixed(0)}%
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Campaign details */}
      <div className="op-section-card" style={{ padding: 20 }}>
        <div className="op-section-card__title" style={{ marginBottom: 16 }}>{t("marketing.campaignDetails", "Campaign Details")}</div>
        <div className="op-detail-grid">
          <div className="detail-field">
            <div className="op-detail-grid__label">{t("common.type", "Type")}</div>
            <div className="op-detail-grid__value">
              <span className="op-badge op-badge--neutral">{campaign.type}</span>
            </div>
          </div>
          <div className="detail-field">
            <div className="op-detail-grid__label">{t("common.status", "Status")}</div>
            <div className="op-detail-grid__value">{statusBadge(campaign.status)}</div>
          </div>
          <div className="detail-field">
            <div className="op-detail-grid__label">{t("common.startDate", "Start Date")}</div>
            <div className="op-detail-grid__value">
              {campaign.startDate ? new Date(campaign.startDate).toLocaleDateString() : <span className="detail-value-empty">—</span>}
            </div>
          </div>
          <div className="detail-field">
            <div className="op-detail-grid__label">{t("common.endDate", "End Date")}</div>
            <div className="op-detail-grid__value">
              {campaign.endDate ? new Date(campaign.endDate).toLocaleDateString() : <span className="detail-value-empty">—</span>}
            </div>
          </div>
          <div className="detail-field">
            <div className="op-detail-grid__label">{t("common.owner", "Owner")}</div>
            <div className="op-detail-grid__value">{campaign.ownerName ?? <span className="detail-value-empty">—</span>}</div>
          </div>
          <div className="detail-field">
            <div className="op-detail-grid__label">{t("marketing.budget", "Budget")}</div>
            <div className="op-detail-grid__value">{campaign.budget ? fmt$(campaign.budget) : <span className="detail-value-empty">—</span>}</div>
          </div>
        </div>
        {campaign.description && (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--op-border)" }}>
            <div className="op-detail-grid__label" style={{ marginBottom: 6 }}>{t("common.description", "Description")}</div>
            <p style={{ fontSize: 13, color: "var(--op-text)", lineHeight: 1.6 }}>{campaign.description}</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Tab: Audience ─────────────────────────────────────────────────────────────

function AudienceTab({ campaign }: { campaign: Campaign }) {
  const { t } = useTranslation();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="op-section-card" style={{ padding: 20 }}>
        <div className="op-section-card__title" style={{ marginBottom: 16 }}>{t("marketing.audienceOverview", "Audience Overview")}</div>
        <div className="op-detail-grid">
          <div className="detail-field">
            <div className="op-detail-grid__label">{t("marketing.audienceSize", "Audience Size")}</div>
            <div className="op-detail-grid__value" style={{ fontSize: 22, fontWeight: 700 }}>
              {campaign.audienceSize != null
                ? campaign.audienceSize.toLocaleString()
                : <span className="detail-value-empty">—</span>}
            </div>
          </div>
          <div className="detail-field">
            <div className="op-detail-grid__label">{t("marketing.segmentList", "Segment / List")}</div>
            <div className="op-detail-grid__value">
              {campaign.segmentName ?? campaign.listName ?? <span className="detail-value-empty">{t("common.notSpecified", "Not specified")}</span>}
            </div>
          </div>
        </div>
      </div>

      {campaign.audienceSize == null ? (
        <div className="op-section-card" style={{ padding: "48px 24px", textAlign: "center" }}>
          <div className="op-empty-state">
            <div className="op-empty-state__icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
            </div>
            <div className="op-empty-state__title">{t("marketing.noAudienceData", "No audience data")}</div>
            <div className="op-empty-state__description">
              {t("marketing.noAudienceDataDesc", "Audience details will appear here once the campaign is configured with a segment or contact list.")}
            </div>
          </div>
        </div>
      ) : (
        <div className="op-section-card" style={{ padding: 20 }}>
          <div className="op-section-card__title" style={{ marginBottom: 16 }}>{t("marketing.memberBreakdown", "Member Breakdown")}</div>
          <div className="op-stats-grid">
            <KpiCard label={t("marketing.totalMembers", "Total Members")}    value={(campaign.audienceSize ?? 0).toLocaleString()} />
            <KpiCard label={t("marketing.activeMembers", "Active Members")}   value="—" sub={t("marketing.subscribedContacts", "Subscribed contacts")} />
            <KpiCard label={t("marketing.suppressed", "Suppressed")}       value="—" sub={t("marketing.bouncedUnsubscribed", "Bounced or unsubscribed")} />
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tab: Email ────────────────────────────────────────────────────────────────

function EmailTab({
  analytics,
  loading,
  campaignId,
}: {
  analytics?: CampaignAnalytics;
  loading: boolean;
  campaignId: string;
}) {
  const { t } = useTranslation();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Deliverability stats */}
      <div className="op-section-card" style={{ padding: 20 }}>
        <div className="op-section-card__title" style={{ marginBottom: 16 }}>{t("marketing.deliverabilityStats", "Deliverability Stats")}</div>
        {loading ? (
          <div className="op-stats-grid">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="op-stat-card">
                <div style={{ width: "100%" }}>
                  <Skeleton width="60%" height={10} />
                  <div style={{ marginTop: 8 }}><Skeleton width="40%" height={24} /></div>
                </div>
              </div>
            ))}
          </div>
        ) : analytics ? (
          <div className="op-stats-grid">
            <KpiCard
              label={t("marketing.deliveryRate", "Delivery Rate")}
              value={fmtPct(analytics.deliveryRate)}
              sub={`${(analytics.delivered ?? 0).toLocaleString()} ${t("marketing.delivered", "delivered")}`}
              color="var(--op-success)"
            />
            <KpiCard
              label={t("marketing.bounceRate", "Bounce Rate")}
              value={fmtPct(analytics.bounceRate)}
              sub={`${(analytics.bounced ?? 0).toLocaleString()} ${t("marketing.bounced", "bounced")}`}
              color={parseFloat(analytics.bounceRate) > 5 ? "var(--op-danger)" : "var(--op-warning)"}
            />
            <KpiCard
              label={t("marketing.spamRate", "Spam Rate")}
              value={fmtPct(analytics.spamRate)}
              color={parseFloat(analytics.spamRate) > 0.1 ? "var(--op-danger)" : "var(--op-success)"}
            />
            <KpiCard
              label={t("marketing.unsubscribeRate", "Unsubscribe Rate")}
              value={fmtPct(analytics.unsubscribeRate)}
              sub={`${(analytics.unsubscribed ?? 0).toLocaleString()} ${t("marketing.unsubscribed", "unsubscribed")}`}
              color={parseFloat(analytics.unsubscribeRate) > 1 ? "var(--op-warning)" : "inherit"}
            />
          </div>
        ) : (
          <div className="op-empty-state">
            <div className="op-empty-state__title">{t("marketing.noEmailData", "No email data yet")}</div>
            <div className="op-empty-state__description">
              {t("marketing.noEmailDataDesc", "Deliverability stats will appear once the campaign has been sent.")}
            </div>
          </div>
        )}
      </div>

      {/* Email content preview link */}
      <div className="op-section-card" style={{ padding: 20 }}>
        <div className="op-section-card__title" style={{ marginBottom: 12 }}>{t("marketing.emailContent", "Email Content")}</div>
        <p style={{ fontSize: 13, color: "var(--op-muted)", marginBottom: 16 }}>
          {t("marketing.emailContentDesc", "View and edit the email content for this campaign.")}
        </p>
        <Link
          to={`/marketing/campaigns/${campaignId}/email`}
          className="op-btn op-btn--secondary op-btn--sm"
        >
          {t("marketing.openEmailBuilder", "Open Email Builder")} →
        </Link>
      </div>
    </div>
  );
}

// ── Tab: A/B Test ─────────────────────────────────────────────────────────────

function ABTestTab({
  campaignId,
}: {
  campaignId: string;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: abTest, isLoading } = useQuery<ABTest>({
    queryKey: ["campaign-ab-test", campaignId],
    queryFn: () => api.get(`/api/marketing/campaigns/${campaignId}/ab-test`).then((r) => r.data),
    enabled: !!campaignId,
    staleTime: 30_000,
    retry: false,
  });

  const pickWinner = useMutation({
    mutationFn: (variantName: string) =>
      api.post(`/api/marketing/campaigns/${campaignId}/ab-test/pick-winner`, { variantName }).then((r) => r.data),
    onSuccess: () => {
      toast.success(t("marketing.winnerSelected", "Winner selected successfully"));
      qc.invalidateQueries({ queryKey: ["campaign-ab-test", campaignId] });
    },
    onError: () => toast.error(t("marketing.failedPickWinner", "Failed to pick winner. Please try again.")),
  });

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Skeleton height={40} />
        <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Skeleton height={160} />
          <Skeleton height={160} />
        </div>
      </div>
    );
  }

  if (!abTest) {
    return (
      <div className="op-section-card" style={{ padding: "48px 24px" }}>
        <div className="op-empty-state">
          <div className="op-empty-state__icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
              <path d="M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18"/>
            </svg>
          </div>
          <div className="op-empty-state__title">{t("marketing.noABTest", "No A/B test configured")}</div>
          <div className="op-empty-state__description">
            {t("marketing.noABTestDesc", "Set up an A/B test to compare subject lines, sender names, or email content to find what resonates best with your audience.")}
          </div>
          <Link
            to={`/marketing/campaigns/${campaignId}/ab-test`}
            className="op-btn op-btn--primary op-btn--sm"
            style={{ marginTop: 16 }}
          >
            {t("marketing.setUpABTest", "Set Up A/B Test")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="op-section-card" style={{ padding: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <div className="op-section-card__title">{t("marketing.abTestResults", "A/B Test Results")}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ fontSize: 12, color: "var(--op-muted)" }}>
              {t("marketing.split", "Split")}: {abTest.splitPct}% {t("marketing.test", "test")} · {100 - abTest.splitPct}% {t("marketing.control", "control")}
            </div>
            <Link
              to={`/marketing/campaigns/${campaignId}/ab-test`}
              className="op-btn op-btn--ghost op-btn--sm"
            >
              {t("marketing.fullView", "Full View")} →
            </Link>
          </div>
        </div>
        <ABTestResultsCard
          test={abTest}
          onPickWinner={(name) => pickWinner.mutate(name)}
          isPicking={pickWinner.isPending}
        />
      </div>

      <div className="op-section-card" style={{ padding: 20 }}>
        <div className="op-section-card__title" style={{ marginBottom: 12 }}>{t("marketing.testConfiguration", "Test Configuration")}</div>
        <div className="op-detail-grid">
          <div className="detail-field">
            <div className="op-detail-grid__label">{t("marketing.winnerMetric", "Winner Metric")}</div>
            <div className="op-detail-grid__value">
              {abTest.winnerMetric === "open_rate" ? "Open Rate" : "Click Rate"}
            </div>
          </div>
          <div className="detail-field">
            <div className="op-detail-grid__label">{t("marketing.autoPickAfter", "Auto-pick After")}</div>
            <div className="op-detail-grid__value">{abTest.winnerAfterHours}h</div>
          </div>
          <div className="detail-field">
            <div className="op-detail-grid__label">{t("common.started", "Started")}</div>
            <div className="op-detail-grid__value">
              {abTest.startedAt ? new Date(abTest.startedAt).toLocaleString() : "—"}
            </div>
          </div>
          <div className="detail-field">
            <div className="op-detail-grid__label">{t("status.completed", "Completed")}</div>
            <div className="op-detail-grid__value">
              {abTest.completedAt ? new Date(abTest.completedAt).toLocaleString() : "—"}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Tab: Attribution ──────────────────────────────────────────────────────────

function AttributionTab({ campaignId }: { campaignId: string }) {
  const { t } = useTranslation();
  const [model, setModel] = useState("last_touch");

  useQuery({
    queryKey: ["marketing-preferences", campaignId],
    queryFn: async () => {
      const res = await api.get("/api/users/me/preferences");
      const stored = res.data?.["marketing.defaultAttributionModel"];
      if (typeof stored === "string" && stored.length > 0) {
        setModel(stored);
      }
      return res.data;
    },
    enabled: !!campaignId,
    staleTime: 120_000,
    retry: false,
  });

  const savePreference = useMutation({
    mutationFn: (selectedModel: string) =>
      api.patch("/api/users/me/preferences", { "marketing.defaultAttributionModel": selectedModel }),
    retry: false,
  });

  const { data, isLoading } = useQuery<AttributionData>({
    queryKey: ["campaign-attribution", campaignId, model],
    queryFn: () =>
      api
        .get(`/api/marketing/attribution/campaign/${campaignId}`, { params: { model } })
        .then((r) => r.data),
    enabled: !!campaignId,
    staleTime: 60_000,
    retry: false,
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="op-section-card" style={{ padding: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
          <div className="op-section-card__title">{t("marketing.revenueAttribution", "Revenue Attribution")}</div>
          <AttributionModelPicker
            value={model}
            onChange={(next) => {
              setModel(next);
              savePreference.mutate(next);
            }}
          />
        </div>

        {isLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Skeleton height={60} />
            <Skeleton height={120} />
          </div>
        ) : data ? (
          <>
            <div className="op-stats-grid" style={{ marginBottom: 20 }}>
              <KpiCard
                label={t("marketing.attributedRevenue", "Attributed Revenue")}
                value={fmt$(data.revenue)}
                color="var(--op-chart-3)"
              />
              <KpiCard label={t("marketing.touchpoints", "Touchpoints")}  value={data.touchpoints.toLocaleString()} />
              <KpiCard label={t("marketing.conversions", "Conversions")}  value={data.conversions.toLocaleString()} color="var(--op-success)" />
            </div>

            {data.breakdown && data.breakdown.length > 0 && (
              <div>
                <div className="op-section-card__title" style={{ marginBottom: 12 }}>{t("marketing.revenueBreakdown", "Revenue Breakdown")}</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {data.breakdown.map((item) => (
                    <div key={item.label}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontSize: 12 }}>
                        <span style={{ fontWeight: 600 }}>{item.label}</span>
                        <span style={{ color: "var(--op-muted)" }}>
                          {fmt$(item.value)} ({item.pct.toFixed(1)}%)
                        </span>
                      </div>
                      <div style={{ height: 8, background: "var(--op-border)", borderRadius: 5, overflow: "hidden" }}>
                        <div
                          style={{
                            height: "100%",
                            width: `${item.pct}%`,
                            background: "var(--op-chart-3)",
                            borderRadius: 5,
                            transition: "width 0.4s ease",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="op-empty-state">
          <div className="op-empty-state__title">{t("marketing.noAttribution", "No attribution data")}</div>
          <div className="op-empty-state__description">
              {t("marketing.noAttributionDesc", "Attribution data will appear once campaign members have converted to customers.")}
            </div>
          </div>
        )}
      </div>

      <div className="op-section-card" style={{ padding: 16 }}>
        <div style={{ fontSize: 12, color: "var(--op-muted)", lineHeight: 1.6 }}>
          <strong>{t("marketing.attributionModels", "Attribution models")}:</strong> {t("marketing.attributionHelp", "First Touch gives 100% credit to the first campaign interaction. Last Touch gives 100% to the final interaction before conversion. Linear distributes credit equally. Time Decay gives more credit to recent interactions.")}
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "overview",     label: "Overview" },
  { id: "audience",     label: "Audience" },
  { id: "email",        label: "Email" },
  { id: "abtest",       label: "A/B Test" },
  { id: "attribution",  label: "Attribution" },
]; // These tab labels are passed to the main component which has t()

export default function CampaignDetail() {
  const { t } = useTranslation();
  const { id: campaignId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TabId>("overview");

  // Campaign detail
  const {
    data: campaign,
    isLoading: campaignLoading,
    error: campaignError,
  } = useQuery<Campaign>({
    queryKey: ["campaign", campaignId],
    queryFn: () =>
      api.get(`/api/marketing/campaigns/${campaignId}`).then((r) => r.data),
    enabled: !!campaignId,
    staleTime: 30_000,
  });

  // Analytics
  const { data: analytics, isLoading: analyticsLoading } = useQuery<CampaignAnalytics>({
    queryKey: ["campaign-analytics", campaignId],
    queryFn: () =>
      api.get(`/api/marketing/campaigns/${campaignId}/analytics`).then((r) => r.data),
    enabled: !!campaignId && activeTab === "overview",
    staleTime: 60_000,
    retry: false,
  });

  // Budget
  const { data: budget, isLoading: budgetLoading } = useQuery<CampaignBudget>({
    queryKey: ["campaign-budget", campaignId],
    queryFn: () =>
      api.get(`/api/marketing/campaigns/${campaignId}/budget`).then((r) => r.data),
    enabled: !!campaignId && activeTab === "overview",
    staleTime: 60_000,
    retry: false,
  });

  const { data: roi, isLoading: roiLoading } = useQuery<CampaignRoi>({
    queryKey: ["campaign-roi", campaignId],
    queryFn: () =>
      api.get(`/api/marketing/campaigns/${campaignId}/roi`).then((r) => r.data),
    enabled: !!campaignId && activeTab === "overview",
    staleTime: 60_000,
    retry: false,
  });

  // ── Render ──────────────────────────────────────────────────────────────────

  if (campaignLoading) {
    return (
      <div className="op-page">
        {/* Breadcrumb op-skeleton */}
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
          <Skeleton width={80} height={12} />
          <span style={{ color: "var(--op-muted)" }}>/</span>
          <Skeleton width={120} height={12} />
        </div>
        {/* Header op-skeleton */}
        <div className="op-section-card" style={{ padding: 24 }}>
          <Skeleton width="40%" height={28} />
          <div style={{ marginTop: 12 }}>
            <Skeleton width="20%" height={14} />
          </div>
        </div>
        {/* Tabs op-skeleton */}
        <div style={{ display: "flex", gap: 8 }}>
          {TABS.map((t) => <Skeleton key={t.id} width={80} height={32} />)}
        </div>
        {/* Content op-skeleton */}
        <div className="op-stats-grid">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="op-stat-card">
              <div style={{ width: "100%" }}>
                <Skeleton width="60%" height={10} />
                <div style={{ marginTop: 8 }}><Skeleton width="40%" height={24} /></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (campaignError || !campaign) {
    return (
      <div className="op-page">
        <div className="op-section-card" style={{ padding: 48, textAlign: "center" }}>
          <div className="op-empty-state">
          <div className="op-empty-state__title">{t("marketing.campaignNotFound", "Campaign not found")}</div>
          <div className="op-empty-state__description">
              {t("marketing.campaignNotFoundDesc", "This campaign may have been deleted or you may not have access to it.")}
            </div>
            <button className="op-btn op-btn--primary" style={{ marginTop: 16 }} onClick={() => navigate("/marketing/campaigns")}>
              {t("marketing.backToCampaigns", "Back to Campaigns")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="op-page">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--op-muted)" }}>
        <Link to="/marketing/campaigns" style={{ color: "var(--op-accent)", fontWeight: 500 }}>
          {t("marketing.campaigns", "Campaigns")}
        </Link>
        <span>/</span>
        <span style={{ color: "var(--op-text)", fontWeight: 500 }}>{campaign.name}</span>
      </nav>

      {/* Record header */}
      <div className="op-record-header" style={{ borderRadius: "var(--radius-md)" }}>
        <div className="op-record-header__eyebrow">{t("marketing.campaignDetail", "Campaign Detail")}</div>
        <div className="op-record-header__title">{campaign.name}</div>
        <div className="op-record-header__meta">
          {statusBadge(campaign.status)}
          <span style={{ fontSize: 12, color: "rgba(255,255,255,0.7)" }}>
            {campaign.type}
          </span>
          {campaign.startDate && (
            <span style={{ fontSize: 12, color: "rgba(255,255,255,0.7)" }}>
              {new Date(campaign.startDate).toLocaleDateString()}
              {campaign.endDate && ` → ${new Date(campaign.endDate).toLocaleDateString()}`}
            </span>
          )}
        </div>
        <div className="op-record-header__actions">
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => navigate("/marketing/campaigns")}>
            ← {t("actions.back", "Back")}
          </button>
          <Link
            to={`/marketing/campaigns/${campaignId}/email`}
            className="op-btn op-btn--secondary op-btn--sm"
          >
            {t("marketing.editEmail", "Edit Email")}
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="op-tabs" style={{ borderRadius: "var(--radius-md) var(--radius-md) 0 0", marginBottom: 0 }}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            className={`op-tab ${activeTab === tab.id ? "op-tab--active" : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div>
        {activeTab === "overview" && (
          <OverviewTab
            campaign={campaign}
            analytics={analytics}
            budget={budget}
            analyticsLoading={analyticsLoading}
            budgetLoading={budgetLoading}
            roi={roi}
            roiLoading={roiLoading}
          />
        )}
        {activeTab === "audience" && <AudienceTab campaign={campaign} />}
        {activeTab === "email" && (
          <EmailTab
            analytics={analytics}
            loading={analyticsLoading}
            campaignId={campaignId!}
          />
        )}
        {activeTab === "abtest" && <ABTestTab campaignId={campaignId!} />}
        {activeTab === "attribution" && <AttributionTab campaignId={campaignId!} />}
      </div>
    </div>
  );
}
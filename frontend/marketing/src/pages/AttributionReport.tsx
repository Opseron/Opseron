import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import AttributionModelPicker, { type AttributionModel, MODELS } from "../components/AttributionModelPicker";

// ── Types ─────────────────────────────────────────────────────────────────────

interface CampaignAttribution {
  campaignId: string;
  campaignName: string;
  attributedRevenue: number;
  conversions: number;
  touchpoints: number;
  pct: number;
}

interface AttributionReportData {
  model: AttributionModel;
  // backend returns totalAttributedRevenue; support both shapes
  totalRevenue?: number;
  totalAttributedRevenue?: number;
  totalConversions?: number;
  topCampaign?: string;
  campaigns: CampaignAttribution[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt$(n: number) {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0 });
}

function fmtDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

function Skeleton({ width = "100%", height = 16 }: { width?: string | number; height?: number }) {
  return (
    <div
      className="op-skeleton"
      style={{ width, height, borderRadius: 6, display: "inline-block" }}
    />
  );
}

function RowSkeleton() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: "1px solid var(--op-border)" }}>
      <Skeleton width="30%" height={14} />
      <Skeleton width="15%" height={14} />
      <Skeleton width="40%" height={10} />
      <Skeleton width="10%" height={14} />
    </div>
  );
}

// ── Summary Card ──────────────────────────────────────────────────────────────

function SummaryCard({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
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

// ── Revenue Bar Chart ─────────────────────────────────────────────────────────

function RevenueBarChart({ campaigns }: { campaigns: CampaignAttribution[] }) {
  const max = campaigns[0]?.attributedRevenue ?? 1;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {campaigns.map((c) => {
        const pct = max > 0 ? Math.round((c.attributedRevenue / max) * 100) : 0;
        return (
          <div key={c.campaignId}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5, fontSize: 13 }}>
              <span style={{ fontWeight: 600, color: "var(--op-text)", maxWidth: "55%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {c.campaignName}
              </span>
              <span style={{ color: "var(--op-muted)", fontSize: 12 }}>
                {fmt$(c.attributedRevenue)}
                <span style={{ marginLeft: 6, color: "#aaa" }}>({c.pct.toFixed(1)}%)</span>
              </span>
            </div>
            <div style={{ height: 10, background: "var(--op-border)", borderRadius: 5, overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  width: `${pct}%`,
                  background: "var(--op-accent, var(--op-accent))",
                  borderRadius: 5,
                  transition: "width 0.4s ease",
                }}
              />
            </div>
            <div style={{ display: "flex", gap: 16, marginTop: 4, fontSize: 11, color: "var(--op-muted)" }}>
              <span>{c.conversions} conversions</span>
              <span>{c.touchpoints} touchpoints</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Attribution Table ─────────────────────────────────────────────────────────

function AttributionTable({ campaigns }: { campaigns: CampaignAttribution[] }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
      <thead>
        <tr style={{ borderBottom: "2px solid var(--op-border)" }}>
          <th style={{ textAlign: "left", padding: "8px 12px", color: "var(--op-muted)", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em" }}>Campaign</th>
          <th style={{ textAlign: "right", padding: "8px 12px", color: "var(--op-muted)", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em" }}>Revenue</th>
          <th style={{ textAlign: "right", padding: "8px 12px", color: "var(--op-muted)", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em" }}>Share</th>
          <th style={{ textAlign: "right", padding: "8px 12px", color: "var(--op-muted)", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em" }}>Conversions</th>
          <th style={{ textAlign: "right", padding: "8px 12px", color: "var(--op-muted)", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em" }}>Touchpoints</th>
        </tr>
      </thead>
      <tbody>
        {campaigns.map((c, i) => (
          <tr
            key={c.campaignId}
            style={{
              borderBottom: "1px solid var(--op-border)",
              background: i % 2 === 0 ? "transparent" : "var(--op-bg, var(--op-bg))",
            }}
          >
            <td style={{ padding: "10px 12px", fontWeight: 500, color: "var(--op-text)" }}>{c.campaignName}</td>
            <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 700, color: "var(--op-accent)" }}>{fmt$(c.attributedRevenue)}</td>
            <td style={{ padding: "10px 12px", textAlign: "right", color: "var(--op-muted)" }}>{c.pct.toFixed(1)}%</td>
            <td style={{ padding: "10px 12px", textAlign: "right" }}>{c.conversions.toLocaleString()}</td>
            <td style={{ padding: "10px 12px", textAlign: "right" }}>{c.touchpoints.toLocaleString()}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ── Model Description ─────────────────────────────────────────────────────────

function ModelDescription({ model }: { model: AttributionModel }) {
  const info = MODELS.find((m) => m.id === model);
  if (!info) return null;
  return (
    <div
      style={{
        padding: "10px 14px",
        background: "var(--op-accent-lt, #e8f0fe)",
        borderRadius: 8,
        border: "1px solid var(--op-accent)",
        fontSize: 12,
        color: "var(--op-accent)",
        display: "flex",
        alignItems: "center",
        gap: 8,
      }}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
      <span><strong>{info.label}:</strong> {info.desc}</span>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AttributionReport() {
  const { t } = useTranslation();
  const today = new Date();
  const thirtyDaysAgo = new Date(today);
  thirtyDaysAgo.setDate(today.getDate() - 30);

  const [model, setModel] = useState<AttributionModel>("last_touch");
  const [dateFrom, setDateFrom] = useState(fmtDate(thirtyDaysAgo));
  const [dateTo, setDateTo] = useState(fmtDate(today));

  const { data: rawData, isLoading, isError, refetch } = useQuery<AttributionReportData, Error>({
    queryKey: ["attribution-report", model, dateFrom, dateTo],
    queryFn: (): Promise<AttributionReportData> =>
      api
        .get("/api/marketing/attribution/report", {
          params: { model, dateFrom, dateTo },
        })
        .then((r) => r.data),
    staleTime: 60_000,
    retry: 1,
    throwOnError: false,
  });

  // Normalize backend response — backend returns `totalAttributedRevenue` and
  // derives campaigns without `conversions`/`touchpoints` fields yet.
  const data: AttributionReportData | undefined = rawData
    ? {
        ...rawData,
        totalRevenue: rawData.totalRevenue ?? rawData.totalAttributedRevenue ?? 0,
        totalConversions: rawData.totalConversions ?? 0,
        campaigns: (rawData.campaigns ?? []).map((c) => {
          const raw = c as unknown as Record<string, unknown>;
          const metrics = raw["metrics"] as Record<string, number> | undefined;
          return {
            campaignId: c.campaignId,
            campaignName: c.campaignName,
            attributedRevenue: c.attributedRevenue ?? 0,
            conversions: c.conversions ?? metrics?.["clicked"] ?? 0,
            touchpoints: c.touchpoints ?? 0,
            pct: c.pct ?? (rawData.totalAttributedRevenue && rawData.totalAttributedRevenue > 0
              ? Math.round((c.attributedRevenue / rawData.totalAttributedRevenue) * 1000) / 10
              : 0),
          };
        }),
      }
    : undefined;

  const campaigns = data?.campaigns ?? [];
  const hasCampaigns = campaigns.length > 0;

  return (
    <div className="op-page">
      {/* Header */}
      <div className="op-page-header" style={{ marginBottom: 20 }}>
        <div>
          <h1 className="op-page-title">{t("marketing.attributionReport", "Attribution Report")}</h1>
          <p className="op-page-subtitle">
            Understand which campaigns drive revenue using multi-touch attribution models.
          </p>
        </div>
      </div>

      {/* Controls */}
      <div
        className="op-section-card"
        style={{
          padding: "16px 20px",
          marginBottom: 20,
          display: "flex",
          alignItems: "center",
          gap: 20,
          flexWrap: "wrap",
        }}
      >
        {/* Model picker */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label style={{ fontSize: 11, fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Attribution Model
          </label>
          <AttributionModelPicker value={model} onChange={setModel} />
        </div>

        {/* Date range */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginLeft: "auto" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label style={{ fontSize: 11, fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              From
            </label>
            <input
              type="date"
              className="op-input"
              style={{ fontSize: 13, padding: "5px 10px" }}
              value={dateFrom}
              max={dateTo}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label style={{ fontSize: 11, fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              To
            </label>
            <input
              type="date"
              className="op-input"
              style={{ fontSize: 13, padding: "5px 10px" }}
              value={dateTo}
              min={dateFrom}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Model description */}
      <div style={{ marginBottom: 20 }}>
        <ModelDescription model={model} />
      </div>

      {/* Summary cards */}
      <div className="op-stats-grid" style={{ marginBottom: 20 }}>
        {isLoading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="op-stat-card">
              <div style={{ width: "100%" }}>
                <Skeleton width="60%" height={10} />
                <div style={{ marginTop: 8 }}><Skeleton width="50%" height={24} /></div>
              </div>
            </div>
          ))
        ) : (
          <>
            <SummaryCard
              label="Total Attributed Revenue"
              value={data ? fmt$(data.totalRevenue ?? 0) : "—"}
              color="var(--op-accent)"
            />
            <SummaryCard
              label="Total Conversions"
              value={data ? (data.totalConversions ?? 0).toLocaleString() : "—"}
              color="var(--op-success))"
            />
            <SummaryCard
              label="Top Campaign"
              value={data?.topCampaign ?? (hasCampaigns ? campaigns[0].campaignName : "—")}
              sub={hasCampaigns ? fmt$(campaigns[0].attributedRevenue) : undefined}
            />
          </>
        )}
      </div>

      {/* Chart + Table */}
      {isLoading ? (
        <div className="op-section-card" style={{ padding: 24 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Skeleton width="30%" height={18} />
            {Array.from({ length: 5 }).map((_, i) => <RowSkeleton key={i} />)}
          </div>
        </div>
      ) : isError ? (
        <div className="op-section-card" style={{ padding: "48px 24px", textAlign: "center" }}>
          <div className="op-empty-state">
            <div className="op-empty-state__icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--op-danger)" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <div className="op-empty-state__title">Failed to load attribution data</div>
            <div className="op-empty-state__description">
              There was an error fetching the report. Please try again.
            </div>
            <button className="op-btn op-btn--primary op-btn--sm" style={{ marginTop: 16 }} onClick={() => refetch()}>
              Retry
            </button>
          </div>
        </div>
      ) : !hasCampaigns ? (
        <div className="op-section-card" style={{ padding: "64px 24px", textAlign: "center" }}>
          <div className="op-empty-state">
            <div className="op-empty-state__icon">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="1.5">
                <path d="M3 3v18h18" />
                <path d="M7 16l4-4 4 4 4-4" />
              </svg>
            </div>
            <div className="op-empty-state__title">No attribution data</div>
            <div className="op-empty-state__description">
              No revenue has been attributed to campaigns in the selected date range. Try adjusting the date range or running some campaigns.
            </div>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Bar chart */}
          <div className="op-section-card" style={{ padding: 24 }}>
            <div className="op-section-card__title" style={{ marginBottom: 20 }}>Revenue by Campaign</div>
            <RevenueBarChart campaigns={campaigns} />
          </div>

          {/* Table */}
          <div className="op-section-card" style={{ padding: 24, overflowX: "auto" }}>
            <div className="op-section-card__title" style={{ marginBottom: 16 }}>Attribution Breakdown</div>
            <AttributionTable campaigns={campaigns} />
          </div>
        </div>
      )}
    </div>
  );
}
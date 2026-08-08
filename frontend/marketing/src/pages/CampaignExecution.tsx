import React from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

// ── Types ─────────────────────────────────────────────────────────────────────

interface SendProgress {
  campaignId: string;
  total: number;
  pending: number;
  sending: number;
  sent: number;
  failed: number;
  skipped: number;
  progressPct: number;
}

interface DeliveryStats {
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  unsubscribed: number;
  openRate: number;
  clickRate: number;
}

interface Campaign {
  id: string;
  name: string;
  status: string;
  type: string;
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

// ── Progress Bar ──────────────────────────────────────────────────────────────

function ProgressBar({ pct, color = "var(--op-accent)" }: { pct: number; color?: string }) {
  return (
    <div
      style={{
        width: "100%",
        height: 10,
        borderRadius: 5,
        background: "var(--op-border)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: `${Math.min(100, Math.max(0, pct))}%`,
          height: "100%",
          background: color,
          borderRadius: 5,
          transition: "width 0.4s ease",
        }}
      />
    </div>
  );
}

// ── Stat Card ─────────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  sub,
  color,
  loading,
}: {
  label: string;
  value: string | number;
  sub?: string;
  color?: string;
  loading: boolean;
}) {
  return (
    <div className="op-stat-card" style={{ flexDirection: "column", gap: 4, padding: "16px 20px" }}>
      <div className="op-stat-card__label">{label}</div>
      {loading ? (
        <Skeleton width={60} height={28} />
      ) : (
        <div style={{ fontSize: "1.75rem", fontWeight: 700, color: color ?? "var(--op-text)", lineHeight: 1 }}>
          {value}
        </div>
      )}
      {sub && !loading && (
        <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 2 }}>{sub}</div>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CampaignExecution() {
  const { id: campaignId } = useParams<{ id: string }>();

  const { data: campaign, isLoading: campaignLoading } = useQuery<Campaign>({
    queryKey: ["campaign", campaignId],
    queryFn: () => api.get(`/api/marketing/campaigns/${campaignId}`).then((r) => r.data),
    enabled: !!campaignId,
    staleTime: 30_000,
  });

  const {
    data: progress,
    isLoading: progressLoading,
    refetch: refetchProgress,
  } = useQuery<SendProgress>({
    queryKey: ["campaign-send-progress", campaignId],
    queryFn: () =>
      api
        .get(`/api/marketing/internal/campaigns/${campaignId}/send-progress`)
        .then((r) => r.data),
    enabled: !!campaignId,
    refetchInterval: campaign?.status === "active" ? 5_000 : false,
    staleTime: 5_000,
  });

  const { data: analytics, isLoading: analyticsLoading } = useQuery<DeliveryStats>({
    queryKey: ["campaign-delivery-stats", campaignId],
    queryFn: () =>
      api.get(`/api/marketing/campaigns/${campaignId}/analytics`).then((r) => r.data),
    enabled: !!campaignId,
    staleTime: 30_000,
  });

  const isActive = campaign?.status === "active";
  const progressPct = progress?.progressPct ?? 0;

  return (
    <div className="op-page">
      {/* Header */}
      <div className="op-page-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <Link
              to={`/marketing/campaigns/${campaignId}`}
              style={{ color: "var(--op-muted)", fontSize: 13, textDecoration: "none" }}
            >
              ← Back to Campaign
            </Link>
          </div>
          <h1 className="op-page-title">
            {campaignLoading ? <Skeleton width={200} height={24} /> : (campaign?.name ?? "Campaign Execution")}
          </h1>
          <p className="op-page-subtitle">Send progress and delivery statistics</p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {isActive && (
            <span className="op-badge op-badge--success" style={{ fontSize: 12 }}>
              <span
                style={{
                  display: "inline-block",
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: "currentColor",
                  marginRight: 5,
                  animation: "pulse 1.5s infinite",
                }}
              />
              Live
            </span>
          )}
          <button
            className="op-btn op-btn--secondary op-btn--sm"
            onClick={() => refetchProgress()}
            title="Refresh progress"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="23 4 23 10 17 10" />
              <polyline points="1 20 1 14 7 14" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </svg>
            Refresh
          </button>
        </div>
      </div>

      {/* Send Progress Card */}
      <div className="op-section-card" style={{ padding: 24 }}>
        <div className="op-section-card__title" style={{ marginBottom: 16 }}>Send Progress</div>

        {progressLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Skeleton height={10} />
            <div style={{ display: "flex", gap: 24 }}>
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} width={80} height={14} />
              ))}
            </div>
          </div>
        ) : progress ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 13, color: "var(--op-muted)" }}>
                {progress.sent.toLocaleString()} of {progress.total.toLocaleString()} sent
              </span>
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--op-accent)" }}>
                {progressPct}%
              </span>
            </div>
            <ProgressBar
              pct={progressPct}
              color={progress.failed > 0 && progress.sent === 0 ? "var(--op-danger)" : "var(--op-accent)"}
            />
            <div
              style={{
                display: "flex",
                gap: 24,
                marginTop: 16,
                flexWrap: "wrap",
              }}
            >
              <div>
                <div className="op-stat-card__label">Pending</div>
                <div style={{ fontSize: "1.1rem", fontWeight: 600 }}>
                  {progress.pending.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="op-stat-card__label">Sending</div>
                <div style={{ fontSize: "1.1rem", fontWeight: 600, color: "var(--op-accent)" }}>
                  {progress.sending.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="op-stat-card__label">Sent</div>
                <div style={{ fontSize: "1.1rem", fontWeight: 600, color: "var(--op-success)" }}>
                  {progress.sent.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="op-stat-card__label">Failed</div>
                <div
                  style={{
                    fontSize: "1.1rem",
                    fontWeight: 600,
                    color: progress.failed > 0 ? "var(--op-danger)" : "var(--op-muted)",
                  }}
                >
                  {progress.failed.toLocaleString()}
                </div>
              </div>
              {progress.skipped > 0 && (
                <div>
                  <div className="op-stat-card__label">Skipped</div>
                  <div style={{ fontSize: "1.1rem", fontWeight: 600, color: "var(--op-muted)" }}>
                    {progress.skipped.toLocaleString()}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div style={{ color: "var(--op-muted)", fontSize: 13 }}>
            No send queue data available. Launch the campaign to start sending.
          </div>
        )}
      </div>

      {/* Delivery Stats */}
      <div>
        <div className="op-section-card__title" style={{ marginBottom: 12 }}>Delivery Statistics</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: 12,
          }}
        >
          <StatCard
            label="Delivered"
            value={analytics?.delivered?.toLocaleString() ?? "—"}
            loading={analyticsLoading}
            color="var(--op-success)"
          />
          <StatCard
            label="Opened"
            value={analytics?.opened?.toLocaleString() ?? "—"}
            sub={analytics ? `${analytics.openRate}% open rate` : undefined}
            loading={analyticsLoading}
            color="var(--op-accent)"
          />
          <StatCard
            label="Clicked"
            value={analytics?.clicked?.toLocaleString() ?? "—"}
            sub={analytics ? `${analytics.clickRate}% click rate` : undefined}
            loading={analyticsLoading}
            color="var(--op-info)"
          />
          <StatCard
            label="Bounced"
            value={analytics?.bounced?.toLocaleString() ?? "—"}
            loading={analyticsLoading}
            color={analytics && analytics.bounced > 0 ? "var(--op-warning)" : undefined}
          />
          <StatCard
            label="Unsubscribed"
            value={analytics?.unsubscribed?.toLocaleString() ?? "—"}
            loading={analyticsLoading}
            color={analytics && analytics.unsubscribed > 0 ? "var(--op-danger)" : undefined}
          />
        </div>
      </div>

      {/* Actions */}
      <div style={{ display: "flex", gap: 8, paddingTop: 8 }}>
        <Link to={`/marketing/campaigns/${campaignId}/analytics`} className="op-btn op-btn--secondary op-btn--sm">
          View Full Analytics
        </Link>
        <Link to={`/marketing/campaigns/${campaignId}`} className="op-btn op-btn--ghost op-btn--sm">
          Campaign Detail
        </Link>
      </div>
    </div>
  );
}

import React from "react";
import { customFetch } from "@workspace/api-client-react";
import { useQueries } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ModuleDashboard } from "@shared/components/ModuleDashboard";

interface CampaignsResult {
  total?: number;
  count?: number;
  data?: unknown[];
}

interface EmailMetrics {
  emailsSent?: number;
  sent?: number;
  total?: number;
  avgOpenRate?: number;
  openRate?: number;
  rate?: number;
}

interface CampaignRoi {
  id: string;
  name?: string;
  campaignName?: string;
  roi?: number;
  roiPercent?: number;
  spend?: number;
  revenue?: number;
}

interface CampaignEvent {
  id: string;
  campaignName?: string;
  name?: string;
  eventType?: string;
  action?: string;
  summary?: string;
  createdAt?: string;
  timestamp?: string;
}

async function fetchActiveCampaigns(): Promise<CampaignsResult> {
  return customFetch("/api/marketing/campaigns?status=active");
}

async function fetchEmailMetrics(): Promise<EmailMetrics> {
  return customFetch("/api/marketing/metrics/email");
}

async function fetchCampaignRoi(): Promise<CampaignRoi[]> {
  const data = await customFetch("/api/marketing/campaigns/roi");
  const payload = data as CampaignRoi[] | { items?: CampaignRoi[]; data?: CampaignRoi[] } | undefined;
  return Array.isArray(payload) ? payload : (payload?.items ?? payload?.data ?? []);
}

async function fetchRecentCampaignEvents(): Promise<CampaignEvent[]> {
  const data = await customFetch("/api/marketing/campaigns/activity?limit=10");
  const payload = data as CampaignEvent[] | { items?: CampaignEvent[]; events?: CampaignEvent[] } | undefined;
  return Array.isArray(payload) ? payload : (payload?.items ?? payload?.events ?? []);
}

function CampaignRoiBar({ items }: { items: CampaignRoi[] }) {
  if (items.length === 0) {
    return (
      <div style={{ textAlign: "center", color: "var(--op-muted)", padding: "2rem 0" }}>
        No campaign ROI data available
      </div>
    );
  }

  const top = items.slice(0, 6);
  const maxRoi = Math.max(...top.map((c) => Math.abs(c.roi ?? c.roiPercent ?? 0)), 1);

  return (
    <div>
      <div style={{ fontWeight: 600, marginBottom: "0.75rem" }}>Campaign ROI</div>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        {top.map((c) => {
          const label = c.campaignName ?? c.name ?? "Campaign";
          const roi = c.roi ?? c.roiPercent ?? 0;
          const widthPct = Math.round((Math.abs(roi) / maxRoi) * 100);
          const isPositive = roi >= 0;
          return (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.8rem" }}>
              <div
                style={{
                  width: "120px",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  color: "var(--op-muted)",
                  flexShrink: 0,
                }}
                title={label}
              >
                {label}
              </div>
              <div style={{ flex: 1, background: "var(--op-border)", borderRadius: "3px", height: "10px" }}>
                <div
                  style={{
                    width: `${widthPct}%`,
                    height: "100%",
                    background: isPositive ? "var(--op-success)" : "var(--op-danger)",
                    borderRadius: "3px",
                    transition: "width 0.3s ease",
                  }}
                />
              </div>
              <div
                style={{
                  width: "48px",
                  textAlign: "right",
                  color: isPositive ? "var(--op-success)" : "var(--op-danger)",
                  fontWeight: 600,
                  flexShrink: 0,
                }}
              >
                {isPositive ? "+" : ""}{roi.toFixed(0)}%
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CampaignEventFeed({ items, isError }: { items: CampaignEvent[]; isError: boolean }) {
  if (isError) {
    return <div style={{ color: "var(--op-danger)", fontSize: "0.875rem" }}>Failed to load campaign activity</div>;
  }
  if (items.length === 0) {
    return <div style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>No recent campaign events</div>;
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      {items.map((item) => {
        const campaign = item.campaignName ?? item.name ?? "Campaign";
        const event = item.summary ?? item.eventType ?? item.action ?? "updated";
        const when = item.createdAt ?? item.timestamp;
        return (
          <div
            key={item.id}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "0.5rem 0",
              borderBottom: "1px solid var(--op-border)",
              fontSize: "0.875rem",
            }}
          >
            <div>
              <span style={{ fontWeight: 500 }}>{campaign}</span>
              <span style={{ color: "var(--op-muted)", marginLeft: "0.5rem" }}>{event}</span>
            </div>
            {when && (
              <div style={{ color: "var(--op-muted)", fontSize: "0.75rem" }}>
                {new Date(when).toLocaleDateString()}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function MarketingDashboard() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  React.useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    navigate("/marketing/campaigns?new=1", { replace: true });
  }, [searchParams, navigate]);

  const [campaignsQ, emailQ, roiQ, activityQ] = useQueries({
    queries: [
      { queryKey: ["marketing", "active-campaigns"], queryFn: fetchActiveCampaigns, staleTime: 60_000 },
      { queryKey: ["marketing", "email-metrics"], queryFn: fetchEmailMetrics, staleTime: 60_000 },
      { queryKey: ["marketing", "campaign-roi"], queryFn: fetchCampaignRoi, staleTime: 120_000 },
      { queryKey: ["marketing", "activity"], queryFn: fetchRecentCampaignEvents, staleTime: 30_000 },
    ],
  });

  const isLoading = campaignsQ.isLoading || emailQ.isLoading;

  const activeCampaigns =
    campaignsQ.data?.total ??
    campaignsQ.data?.count ??
    (Array.isArray(campaignsQ.data?.data) ? campaignsQ.data!.data!.length : 0);

  const emailsSent =
    emailQ.data?.emailsSent ?? emailQ.data?.sent ?? emailQ.data?.total ?? 0;
  const emailsSentDisplay =
    emailsSent >= 1_000_000
      ? `${(emailsSent / 1_000_000).toFixed(1)}M`
      : emailsSent >= 1_000
      ? `${(emailsSent / 1_000).toFixed(0)}K`
      : String(emailsSent);

  const openRate = emailQ.data?.avgOpenRate ?? emailQ.data?.openRate ?? emailQ.data?.rate;
  const openRateDisplay = openRate != null ? `${Number(openRate).toFixed(1)}%` : "—";

  const kpis = [
    {
      label: "Active Campaigns",
      value: campaignsQ.isError ? "—" : activeCampaigns,
      href: "/marketing",
      color: "var(--op-accent)",
    },
    {
      label: "Emails Sent",
      value: emailQ.isError ? "—" : emailsSentDisplay,
      color: "var(--op-success)",
    },
    {
      label: "Avg Open Rate",
      value: emailQ.isError ? "—" : openRateDisplay,
      color: "var(--op-warning)",
    },
  ];

  const quickActions = [
    {
      label: "New Campaign",
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      ),
      onClick: () => navigate("/marketing/campaigns/new"),
    },
    {
      label: "Lead Scores",
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      ),
      onClick: () => navigate("/marketing/lead-scores"),
    },
    {
      label: "Scoring Rules",
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="14" y2="12" />
          <line x1="4" y1="18" x2="18" y2="18" />
        </svg>
      ),
      onClick: () => navigate("/marketing/scoring-rules"),
    },
  ];

  return (
    <ModuleDashboard
      title="Marketing"
      breadcrumbs={[{ label: "Marketing", to: "/marketing" }, { label: "Dashboard" }]}
      kpis={kpis}
      isLoading={isLoading}
      quickActions={quickActions}
      chart={<CampaignRoiBar items={roiQ.data ?? []} />}
      activityFeed={
        <CampaignEventFeed items={activityQ.data ?? []} isError={activityQ.isError} />
      }
    />
  );
}

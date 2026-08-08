import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import { useQueries } from "@tanstack/react-query";
import { BarChartRenderer } from "@shared/components/widgets/BarChartWidget";
import { AreaChartRenderer } from "@shared/components/widgets/AreaChartWidget";
import { DonutRenderer } from "@shared/components/widgets/DonutWidget";

interface PriorityBar {
  label: string;
  value: number;
  color: string;
}

interface ByPriorityResponse {
  bars: PriorityBar[];
}

interface TrendPoint {
  date: string;
  opened: number;
  resolved: number;
}

interface SlaComplianceResponse {
  rate: number;
  compliant: number;
  total: number;
}

interface AgentWorkload {
  agentId: string;
  agentName?: string;
  name?: string;
  openCount?: number;
  ticketCount?: number;
  count?: number;
}

interface ResolutionResult {
  avgMinutes?: number;
  avgHours?: number;
  averageMinutes?: number;
  value?: number;
}

interface ActivityItem {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  timestamp: string;
  icon?: React.ReactNode;
}

const PRIORITY_BADGE: Record<string, string> = {
  critical: "op-badge--critical",
  high: "op-badge--warning",
  medium: "op-badge--blue",
  low: "op-badge--green",
};

function formatTime(minutes: number): string {
  if (minutes >= 60) return `${(minutes / 60).toFixed(1)}h`;
  return `${Math.round(minutes)}m`;
}

function SlaColor({ rate }: { rate: number }) {
  const color = rate >= 95 ? "var(--op-success)" : rate >= 80 ? "var(--op-warning)" : "var(--op-danger)";
  const bg = rate >= 95 ? "var(--op-success-bg)" : rate >= 80 ? "var(--op-warning-bg)" : "var(--op-danger-bg)";
  return { color, bg };
}

function StatSkeleton() {
  return (
    <div className="op-stat-card" style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      <div className="op-skeleton op-skeleton-bar--h4" style={{ width: "60%" }} />
      <div className="op-skeleton op-skeleton-bar--h8" style={{ width: "40%" }} />
      <div className="op-skeleton op-skeleton-bar--h4" style={{ width: "30%" }} />
    </div>
  );
}

function ChartSkeleton({ height = 260 }: { height?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height, color: "var(--op-muted)", fontSize: "0.8125rem" }}>
      <div className="op-spinner op-spinner--md" />
    </div>
  );
}

function StatCard({ label, value, icon, trend, color, isError }: { label: string; value: string | number; icon?: React.ReactNode; trend?: { direction: "up" | "down"; value: string }; color?: string; isError?: boolean }) {
  return (
    <div className="op-stat-card" style={{ position: "relative" }}>
      <div className="op-stat-card__label">{label}</div>
      <div style={{ display: "flex", alignItems: "baseline", gap: "0.5rem" }}>
        <span className="op-stat-card__value" style={color ? { color } : undefined}>
          {isError ? "—" : value}
        </span>
        {icon && <span style={{ color: "var(--op-muted)", flexShrink: 0 }}>{icon}</span>}
      </div>
      {trend && !isError && (
        <span className={`op-kpi__trend op-kpi__trend--${trend.direction}`}>
          {trend.direction === "up" ? "↑" : "↓"} {trend.value}
        </span>
      )}
    </div>
  );
}

function AgentWorkloadList({ data, isError }: { data: AgentWorkload[]; isError: boolean }) {
  const { t } = useTranslation();
  if (isError) {
    return <div className="op-alert op-alert--danger" style={{ padding: "0.5rem 0.75rem", fontSize: "0.8125rem" }}>{t("tickets.dashboard.failedLoadWorkload", "Failed to load")}</div>;
  }
  if (!data.length) {
    return <div className="op-empty-state" style={{ padding: "1rem" }}>{t("tickets.dashboard.noWorkloadData", "No agent workload data")}</div>;
  }
  const max = Math.max(...data.map((a) => a.openCount ?? a.ticketCount ?? a.count ?? 0), 1);
  const sorted = [...data].sort((a, b) => (b.openCount ?? b.ticketCount ?? b.count ?? 0) - (a.openCount ?? a.ticketCount ?? a.count ?? 0)).slice(0, 8);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      {sorted.map((agent, idx) => {
        const name = agent.agentName ?? agent.name ?? `Agent ${idx + 1}`;
        const count = agent.openCount ?? agent.ticketCount ?? agent.count ?? 0;
        const pct = max > 0 ? (count / max) * 100 : 0;
        return (
          <div key={agent.agentId ?? idx} className="op-flex-between" style={{ padding: "0.375rem 0", borderBottom: "1px solid var(--op-border)", fontSize: "0.875rem" }}>
            <div className="op-inline op-inline--align-center op-inline--gap-sm">
              <span style={{ width: 20, height: 20, borderRadius: "50%", background: "var(--op-accent)", color: "#fff", fontSize: "0.65rem", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, flexShrink: 0 }}>{idx + 1}</span>
              <span className="op-text-sm op-font-medium">{name}</span>
            </div>
            <div className="op-inline op-inline--align-center op-inline--gap-sm">
              <div style={{ width: 80, height: 6, background: "var(--op-bg)", borderRadius: 9999, overflow: "hidden" }}>
                <div style={{ width: `${pct}%`, height: "100%", background: "var(--op-accent)", borderRadius: 9999, transition: "width 0.3s ease" }} />
              </div>
              <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--op-muted)", minWidth: 24, textAlign: "right" }}>{count}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ActivityFeedSection({ data, isError }: { data: ActivityItem[]; isError: boolean }) {
  const { t } = useTranslation();
  if (isError) {
    return <div className="op-alert op-alert--danger" style={{ padding: "0.5rem 0.75rem", fontSize: "0.8125rem" }}>{t("tickets.dashboard.failedLoadActivity", "Failed to load activity")}</div>;
  }
  if (!data.length) {
    return <div className="op-empty-state" style={{ padding: "1.5rem" }}>
      <div className="op-empty-state__title">{t("tickets.dashboard.noRecentActivity", "No recent activity")}</div>
    </div>;
  }
  return (
    <div className="op-activity-timeline">
      {data.map((item) => (
        <div key={item.id} className="op-activity-item">
          <div className="op-activity-item__title">{item.title}</div>
          {item.subtitle && <div className="op-activity-item__desc">{item.subtitle}</div>}
          <div className="op-activity-item__meta">
            {item.badge && <span className={`op-badge op-badge--sm ${PRIORITY_BADGE[item.badge] ?? "op-badge--gray"}`}>{item.badge}</span>}
            <span>{formatRelativeTime(item.timestamp)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function formatRelativeTime(timestamp: string): string {
  const now = Date.now();
  const then = new Date(timestamp).getTime();
  const diff = now - then;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

async function fetchByPriority(): Promise<ByPriorityResponse> {
  const data = await customFetch<ByPriorityResponse | { bars?: PriorityBar[] }>("/api/tickets/stats/by-priority");
  if (data && "bars" in data) return data as ByPriorityResponse;
  return { bars: [] };
}

async function fetchTrend(): Promise<TrendPoint[]> {
  const data = await customFetch<TrendPoint[] | { items?: TrendPoint[]; data?: TrendPoint[] }>("/api/tickets/stats/trend");
  if (Array.isArray(data)) return data;
  return (data as { items?: TrendPoint[]; data?: TrendPoint[] })?.items ?? (data as { items?: TrendPoint[]; data?: TrendPoint[] })?.data ?? [];
}

async function fetchSlaCompliance(): Promise<SlaComplianceResponse> {
  const data = await customFetch<SlaComplianceResponse | { rate?: number; complianceRate?: number; percentage?: number }>("/api/tickets/stats/sla-compliance");
  if (data && "rate" in data && typeof (data as SlaComplianceResponse).rate === "number") return data as SlaComplianceResponse;
  const r = (data as { rate?: number; complianceRate?: number; percentage?: number }).rate ?? (data as { rate?: number; complianceRate?: number; percentage?: number }).complianceRate ?? (data as { rate?: number; complianceRate?: number; percentage?: number }).percentage ?? 0;
  return { rate: r, compliant: 0, total: 0 };
}

async function fetchAvgResponse(): Promise<ResolutionResult> {
  const data = await customFetch<ResolutionResult>("/api/tickets/metrics/resolution-time");
  return data ?? {};
}

async function fetchAgentWorkload(): Promise<AgentWorkload[]> {
  const data = await customFetch<AgentWorkload[] | { items?: AgentWorkload[]; data?: AgentWorkload[] }>("/api/tickets/agent-workload");
  if (Array.isArray(data)) return data;
  return (data as { items?: AgentWorkload[]; data?: AgentWorkload[] })?.items ?? (data as { items?: AgentWorkload[]; data?: AgentWorkload[] })?.data ?? [];
}

async function fetchRecentActivity(): Promise<ActivityItem[]> {
  const data = await customFetch<ActivityItem[] | { items?: ActivityItem[]; data?: ActivityItem[] }>("/api/tickets/recent");
  if (Array.isArray(data)) return data;
  return (data as { items?: ActivityItem[]; data?: ActivityItem[] })?.items ?? (data as { items?: ActivityItem[]; data?: ActivityItem[] })?.data ?? [];
}

const POLL = 60_000;

export default function TicketsDashboard() {
  const { t } = useTranslation();

  const [priorityQ, trendQ, slaQ, responseQ, workloadQ, recentQ] = useQueries({
    queries: [
      { queryKey: ["tickets", "stats", "by-priority"], queryFn: fetchByPriority, staleTime: POLL, refetchInterval: POLL },
      { queryKey: ["tickets", "stats", "trend"], queryFn: fetchTrend, staleTime: POLL, refetchInterval: POLL },
      { queryKey: ["tickets", "stats", "sla-compliance"], queryFn: fetchSlaCompliance, staleTime: POLL, refetchInterval: POLL },
      { queryKey: ["tickets", "stats", "avg-response"], queryFn: fetchAvgResponse, staleTime: POLL, refetchInterval: POLL },
      { queryKey: ["tickets", "stats", "agent-workload"], queryFn: fetchAgentWorkload, staleTime: POLL, refetchInterval: POLL },
      { queryKey: ["tickets", "stats", "recent"], queryFn: fetchRecentActivity, staleTime: POLL, refetchInterval: POLL },
    ],
  });

  const isLoading = priorityQ.isLoading || trendQ.isLoading || slaQ.isLoading || responseQ.isLoading;

  const bars = priorityQ.data?.bars ?? [];
  const totalOpen = bars.reduce((s, b) => s + b.value, 0);
  const critical = bars.find((b) => b.label?.toLowerCase() === "critical")?.value ?? 0;

  const slaRate = slaQ.data?.rate ?? 0;
  const slaColors = SlaColor({ rate: slaRate });

  const avgMin = responseQ.data?.avgMinutes ?? responseQ.data?.averageMinutes ?? (responseQ.data?.avgHours != null ? responseQ.data.avgHours * 60 : responseQ.data?.value);

  const agents = workloadQ.data ?? [];
  const activeAgents = agents.filter((a) => (a.openCount ?? a.ticketCount ?? a.count ?? 0) > 0).length;

  const trendItems = trendQ.data?.length
    ? trendQ.data.map((p) => ({ date: p.date, opened: p.opened, resolved: p.resolved }))
    : [];

  const slaSegments = slaQ.data && !slaQ.isError
    ? [
        { label: "Compliant", value: slaQ.data.compliant, color: "var(--op-success)" },
        { label: "Breached", value: slaQ.data.total - slaQ.data.compliant, color: "var(--op-danger)" },
      ]
    : [];

  const slaDonutData = slaSegments.length
    ? { segments: slaSegments, centerValue: `${Math.round(slaRate)}%`, centerLabel: "SLA" }
    : undefined;

  const barChartData = { bars, orientation: "horizontal" as const };
  const areaChartData = trendItems.length
    ? { items: trendItems, labelKey: "date", series: [{ key: "opened", label: "Opened", color: "var(--op-accent)" }, { key: "resolved", label: "Resolved", color: "var(--op-success)" }] }
    : undefined;

  return (
    <div className="op-page" style={{ padding: "1.25rem" }}>
      <div className="op-page-header">
        <div className="op-page-header-left">
          <h1 className="op-page-title">{t("nav.tickets", "Tickets")}</h1>
          <p className="op-page-subtitle">{t("tickets.dashboard.subtitle", "Help desk overview")}</p>
        </div>
        <div className="op-page-actions">
          <button type="button" className="op-btn op-btn--primary op-btn--sm" onClick={() => window.location.href = "/tickets/new"}>
            {t("tickets.dashboard.newTicket", "New Ticket")}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="op-stats-grid">
          {Array.from({ length: 5 }).map((_, i) => <StatSkeleton key={i} />)}
        </div>
      ) : (
        <div className="op-stats-grid">
          <StatCard
            label={t("tickets.dashboard.openTickets", "Open Tickets")}
            value={totalOpen}
            icon={
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
              </svg>
            }
            isError={priorityQ.isError}
          />
          <StatCard
            label={t("tickets.dashboard.slaCompliance", "SLA Compliance")}
            value={slaQ.isError ? "—" : `${Math.round(slaRate)}%`}
            color={slaColors.color}
            isError={slaQ.isError}
          />
          <StatCard
            label={t("tickets.dashboard.avgResponse", "Avg Response Time")}
            value={responseQ.isError ? "—" : avgMin != null ? formatTime(avgMin) : "—"}
            isError={responseQ.isError}
          />
          <StatCard
            label={t("tickets.dashboard.activeAgents", "Active Agents")}
            value={workloadQ.isError ? "—" : activeAgents}
            isError={workloadQ.isError}
          />
          <StatCard
            label={t("tickets.dashboard.critical", "Critical")}
            value={critical}
            color={critical > 0 ? "var(--op-danger)" : undefined}
            isError={priorityQ.isError}
          />
        </div>
      )}

      <div className="op-grid--2">
        <div className="op-stack op-stack--gap-md">
          <div className="op-section-card">
            <div className="op-section-card__header">
              <h3 className="op-section-card__title">{t("tickets.dashboard.ticketsByPriority", "Tickets by Priority")}</h3>
            </div>
            <div className="op-section-card__body" style={{ height: 260, padding: "0.75rem" }}>
              {priorityQ.isLoading ? <ChartSkeleton /> : (
                <BarChartRenderer data={barChartData} isLoading={false} error={priorityQ.error} />
              )}
            </div>
          </div>

          <div className="op-section-card">
            <div className="op-section-card__header">
              <h3 className="op-section-card__title">{t("tickets.dashboard.volumeTrend", "Volume Trend (14 days)")}</h3>
            </div>
            <div className="op-section-card__body" style={{ height: 260, padding: "0.75rem" }}>
              {trendQ.isLoading ? <ChartSkeleton /> : (
                areaChartData ? (
                  <AreaChartRenderer data={areaChartData} isLoading={false} error={trendQ.error} />
                ) : (
                  <div className="op-empty-state" style={{ padding: "1rem" }}>{t("tickets.dashboard.noTrendData", "No trend data")}</div>
                )
              )}
            </div>
          </div>
        </div>

        <div className="op-stack op-stack--gap-md">
          <div className="op-section-card">
            <div className="op-section-card__header">
              <h3 className="op-section-card__title">{t("tickets.dashboard.slaComplianceChart", "SLA Compliance")}</h3>
            </div>
            <div className="op-section-card__body" style={{ height: 260, padding: "0.5rem" }}>
              {slaQ.isLoading ? <ChartSkeleton /> : (
                slaDonutData ? (
                  <DonutRenderer data={slaDonutData} isLoading={false} error={slaQ.error} />
                ) : (
                  <div className="op-empty-state" style={{ padding: "1rem" }}>{t("tickets.dashboard.noSlaData", "No SLA data")}</div>
                )
              )}
            </div>
          </div>

          <div className="op-section-card">
            <div className="op-section-card__header">
              <h3 className="op-section-card__title">{t("tickets.dashboard.agentWorkload", "Agent Workload")}</h3>
            </div>
            <div className="op-section-card__body" style={{ padding: "0.75rem" }}>
              {workloadQ.isLoading ? <ChartSkeleton height={200} /> : (
                <AgentWorkloadList data={agents} isError={workloadQ.isError} />
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="op-section-card">
        <div className="op-section-card__header">
          <h3 className="op-section-card__title">{t("tickets.dashboard.recentActivity", "Recent Activity")}</h3>
          {recentQ.isFetching && !recentQ.isLoading && (
            <div className="op-spinner op-spinner--sm" />
          )}
        </div>
        <div className="op-section-card__body">
          {recentQ.isLoading ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", padding: "0.5rem 0" }}>
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="op-inline op-inline--align-center op-inline--gap-sm">
                  <div className="op-skeleton" style={{ width: 28, height: 28, borderRadius: "50%", flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div className="op-skeleton op-skeleton-bar--h4" style={{ width: "60%" }} />
                    <div className="op-skeleton op-skeleton-bar--h4" style={{ width: "30%", marginTop: 4 }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <ActivityFeedSection data={recentQ.data ?? []} isError={recentQ.isError} />
          )}
        </div>
      </div>
    </div>
  );
}

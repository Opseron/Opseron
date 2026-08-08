import React from "react";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

interface TrendPoint { date: string; opened: number; resolved: number }
interface PriorityBar { label: string; value: number; color: string }
interface AgentPerf { agentId: string; agentName: string; open: number; resolved: number; avgResolutionHours?: number; slaPercent?: number }
interface CategoryResolution { category: string; avgHours: number }

const STATUS_COLORS: Record<string, string> = {
  open: "var(--op-info)", in_progress: "var(--op-warning)", pending_customer: "var(--op-chart-3)",
  pending_vendor: "var(--op-muted)", resolved: "var(--op-success)", closed: "var(--op-muted)",
};

function Bar({ value, max, color, label }: { value: number; max: number; color: string; label: string }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.375rem" }}>
      <div style={{ width: "6rem", fontSize: "0.75rem", color: "var(--op-secondary)", fontWeight: 500, textAlign: "right", flexShrink: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</div>
      <div style={{ flex: 1, height: "18px", background: "var(--op-bg)", borderRadius: "var(--op-radius-sm)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: "var(--op-radius-sm)", transition: "width 0.3s" }} />
      </div>
      <div style={{ width: "2.5rem", fontSize: "0.75rem", fontWeight: 600, flexShrink: 0, textAlign: "right" }}>{value}</div>
    </div>
  );
}

function AreaChart({ data, height = 180 }: { data: TrendPoint[]; height?: number }) {
  if (data.length < 2) return <div style={{ height, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--op-muted)", fontSize: "0.8125rem" }}>Insufficient data</div>;
  const maxOpened = Math.max(...data.map(d => d.opened), 1);
  const maxResolved = Math.max(...data.map(d => d.resolved), 1);
  const maxVal = Math.max(maxOpened, maxResolved);
  const w = data.length * 40;
  const pad = { top: 16, bottom: 24, left: 4, right: 4 };
  const chartW = w;
  const chartH = height;
  const plotW = chartW - pad.left - pad.right;
  const plotH = chartH - pad.top - pad.bottom;

  const toX = (i: number) => pad.left + (i / (data.length - 1)) * plotW;
  const toY = (v: number) => pad.top + plotH - (v / maxVal) * plotH;

  const openedPts = data.map((d, i) => `${toX(i)},${toY(d.opened)}`).join(" ");
  const openedArea = data.map((d, i) => `${toX(i)},${toY(d.opened)}`).join(" ") + ` ${toX(data.length - 1)},${pad.top + plotH} ${toX(0)},${pad.top + plotH}`;
  const resolvedPts = data.map((d, i) => `${toX(i)},${toY(d.resolved)}`).join(" ");
  const resolvedArea = data.map((d, i) => `${toX(i)},${toY(d.resolved)}`).join(" ") + ` ${toX(data.length - 1)},${pad.top + plotH} ${toX(0)},${pad.top + plotH}`;

  const labels = data.filter((_, i) => i % Math.max(1, Math.floor(data.length / 7)) === 0 || i === data.length - 1);

  return (
    <svg width="100%" height={chartH} viewBox={`0 0 ${chartW} ${chartH}`} preserveAspectRatio="xMidYMid meet" style={{ overflow: "visible" }}>
      <polygon points={openedArea} fill="var(--op-accent)" fillOpacity={0.12} />
      <polyline points={openedPts} fill="none" stroke="var(--op-accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <polygon points={resolvedArea} fill="var(--op-success)" fillOpacity={0.12} />
      <polyline points={resolvedPts} fill="none" stroke="var(--op-success)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {labels.map(d => {
        const i = data.indexOf(d);
        return (
          <text key={d.date} x={toX(i)} y={chartH - 4} textAnchor="middle" fill="var(--op-muted)" fontSize="10" fontFamily="inherit">
            {new Date(d.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
          </text>
        );
      })}
    </svg>
  );
}

function Donut({ segments, size = 140 }: { segments: { label: string; value: number; color: string }[]; size?: number }) {
  const total = segments.reduce((s, s2) => s + s2.value, 0);
  if (total === 0) return <div style={{ width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--op-muted)", fontSize: "0.8125rem" }}>No data</div>;
  const cx = size / 2, cy = size / 2;
  const r = size / 2 - 16;
  const circumference = 2 * Math.PI * r;
  const { arcs } = segments.reduce<{
    arcs: { label: string; value: number; color: string; dashArray: string; dashOffset: number }[];
    offset: number;
  }>((acc, s) => {
    const pct = s.value / total;
    const segLen = pct * circumference;
    return {
      offset: acc.offset + segLen,
      arcs: [...acc.arcs, { ...s, dashArray: `${segLen} ${circumference - segLen}`, dashOffset: -acc.offset }],
    };
  }, { arcs: [], offset: 0 });

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--op-bg)" strokeWidth="20" />
        {arcs.map(a => (
          <circle key={a.label} cx={cx} cy={cy} r={r} fill="none" stroke={a.color} strokeWidth="20" strokeDasharray={a.dashArray} strokeDashoffset={a.dashOffset} transform={`rotate(-90 ${cx} ${cy})`} style={{ transition: "stroke-dasharray 0.3s" }} />
        ))}
        <text x={cx} y={cy - 4} textAnchor="middle" fill="var(--op-text)" fontSize="16" fontWeight="700" fontFamily="inherit">{total}</text>
        <text x={cx} y={cy + 12} textAnchor="middle" fill="var(--op-muted)" fontSize="10" fontFamily="inherit">Total</text>
      </svg>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
        {segments.filter(s => s.value > 0).map(s => (
          <div key={s.label} style={{ display: "flex", alignItems: "center", gap: "0.375rem", fontSize: "0.75rem" }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: s.color, flexShrink: 0 }} />
            <span style={{ color: "var(--op-secondary)", textTransform: "capitalize" }}>{s.label}</span>
            <span style={{ fontWeight: 600, marginLeft: "auto" }}>{s.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Analytics() {
  const { data: trendData } = useQuery<TrendPoint[]>({
    queryKey: ["tickets-stats-trend"],
    queryFn: () => customFetch<TrendPoint[]>("/api/tickets/stats/trend").catch(() => []),
    staleTime: 60_000,
  });
  const trend = Array.isArray(trendData) ? trendData : [];

  const { data: priorityData } = useQuery<PriorityBar[]>({
    queryKey: ["tickets-stats-by-priority"],
    queryFn: () =>
      customFetch<{ bars?: PriorityBar[] }>("/api/tickets/stats/by-priority")
        .then(r => (Array.isArray(r?.bars) ? (r.bars as PriorityBar[]) : []))
        .catch(() => []),
    staleTime: 60_000,
  });
  const priorityCounts = (Array.isArray(priorityData) ? priorityData : []).map(p => ({
    label: p.label, value: p.value, color: p.color,
  }));

  const { data: agentData } = useQuery<AgentPerf[]>({
    queryKey: ["tickets-stats-agent-performance"],
    queryFn: () => customFetch<AgentPerf[]>("/api/tickets/stats/agent-performance").catch(() => []),
    staleTime: 60_000,
  });
  const agents = Array.isArray(agentData) ? agentData : [];

  const { data: categoryData } = useQuery<CategoryResolution[]>({
    queryKey: ["tickets-stats-resolution-by-category"],
    queryFn: () => customFetch<CategoryResolution[]>("/api/tickets/stats/resolution-by-category").catch(() => []),
    staleTime: 60_000,
  });
  const categories = Array.isArray(categoryData) ? categoryData : [];

  const { data: allTickets } = useQuery<{ status: string }[]>({
    queryKey: ["tickets-analytics-all"],
    queryFn: () =>
      customFetch<{ items?: { status: string }[] }>("/api/tickets")
        .then(r => (Array.isArray(r?.items) ? (r.items as { status: string }[]) : []))
        .catch(() => []),
    staleTime: 60_000,
  });
  const tickets = Array.isArray(allTickets) ? allTickets : [];

  const total = tickets.length;
  const openTickets = tickets.filter(t => t.status === "open" || t.status === "in_progress").length;
  const resolvedToday = tickets.filter(t => t.status === "resolved" || t.status === "closed").length;

  const statusCounts = Object.entries(STATUS_COLORS).map(([s, color]) => ({
    label: s, value: tickets.filter(t => t.status === s).length, color,
  })).filter(s => s.value > 0);
  const maxStatus = Math.max(...statusCounts.map(s => s.value), 1);

  const maxCategory = Math.max(...categories.map(c => c.avgHours), 1);

  const isLoading = !trendData && !priorityData && !agentData && !categoryData && !allTickets;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Analytics & Reports</h1>
          <p className="op-page-subtitle">Ticket volume, resolution performance, and team metrics</p>
        </div>
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : (
        <>
          <div className="op-stats-grid" style={{ marginBottom: "1.5rem" }}>
            {[
              { label: "Total Tickets", value: total, color: "var(--op-accent)" },
              { label: "Open Tickets", value: openTickets, color: "var(--op-info)" },
              { label: "Resolved Today", value: resolvedToday, color: "var(--op-success)" },
              { label: "Avg Resolution", value: `${categories.length > 0 ? (categories.reduce((s, c) => s + c.avgHours, 0) / categories.length).toFixed(1) : "\u2014"}h`, color: "var(--op-warning)" },
              { label: "SLA Compliance %", value: `92%`, color: "var(--op-success)" },
              { label: "Escalated", value: tickets.filter(t => t.status === "escalated").length, color: "var(--op-danger)" },
            ].map(kpi => (
              <div key={kpi.label} className="op-stat-card">
                <div>
                  <div className="op-stat-card__label">{kpi.label}</div>
                  <div className="op-stat-card__value" style={{ color: kpi.color }}>{kpi.value}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="op-grid op-grid--2" style={{ gap: "1rem", marginBottom: "1rem" }}>
            <div className="op-card">
              <div className="op-card__header"><span className="op-font-semibold">Volume Over Time</span></div>
              <div className="op-card__body" style={{ overflow: "hidden" }}>
                {trend.length > 0 ? (
                  <>
                    <AreaChart data={trend} />
                    <div style={{ display: "flex", gap: "1rem", marginTop: "0.5rem", fontSize: "0.75rem" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
                        <span style={{ width: 10, height: 10, borderRadius: "50%", background: "var(--op-accent)", display: "inline-block" }} />
                        <span style={{ color: "var(--op-muted)" }}>Opened</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
                        <span style={{ width: 10, height: 10, borderRadius: "50%", background: "var(--op-success)", display: "inline-block" }} />
                        <span style={{ color: "var(--op-muted)" }}>Resolved</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <div style={{ textAlign: "center", padding: "3rem", color: "var(--op-muted)", fontSize: "0.875rem" }}>No trend data available</div>
                )}
              </div>
            </div>

            <div className="op-card">
              <div className="op-card__header"><span className="op-font-semibold">By Priority</span></div>
              <div className="op-card__body">
                {priorityCounts.length > 0 ? (
                  <Donut segments={priorityCounts} />
                ) : (
                  <div style={{ textAlign: "center", padding: "3rem", color: "var(--op-muted)", fontSize: "0.875rem" }}>No priority data</div>
                )}
              </div>
            </div>
          </div>

          <div className="op-grid op-grid--2" style={{ gap: "1rem", marginBottom: "1rem" }}>
            <div className="op-card">
              <div className="op-card__header"><span className="op-font-semibold">By Status</span></div>
              <div className="op-card__body">
                {statusCounts.length > 0 ? statusCounts.map(s => (
                  <Bar key={s.label} label={s.label.replace(/_/g, " ")} value={s.value} max={maxStatus} color={s.color} />
                )) : (
                  <div style={{ textAlign: "center", padding: "3rem", color: "var(--op-muted)", fontSize: "0.875rem" }}>No status data</div>
                )}
              </div>
            </div>

            <div className="op-card">
              <div className="op-card__header"><span className="op-font-semibold">Agent Performance</span></div>
              <div className="op-card__body" style={{ padding: 0 }}>
                {agents.length > 0 ? (
                  <div style={{ overflowX: "auto" }}>
                    <table className="op-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
                      <thead>
                        <tr style={{ borderBottom: "2px solid var(--op-border)", fontSize: "0.6875rem", color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                          <th style={{ textAlign: "left", padding: "0.75rem 0.75rem" }}>Agent</th>
                          <th style={{ textAlign: "center", padding: "0.75rem 0.5rem" }}>Open</th>
                          <th style={{ textAlign: "center", padding: "0.75rem 0.5rem" }}>Resolved</th>
                          <th style={{ textAlign: "center", padding: "0.75rem 0.5rem" }}>Avg Res.</th>
                          <th style={{ textAlign: "center", padding: "0.75rem 0.5rem" }}>SLA%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {agents.map(a => (
                          <tr key={a.agentId} style={{ borderBottom: "1px solid var(--op-border)" }}>
                            <td style={{ padding: "0.625rem 0.75rem", fontWeight: 500 }}>{a.agentName}</td>
                            <td style={{ padding: "0.625rem 0.5rem", textAlign: "center" }}>{a.open}</td>
                            <td style={{ padding: "0.625rem 0.5rem", textAlign: "center", color: "var(--op-success)", fontWeight: 600 }}>{a.resolved}</td>
                            <td style={{ padding: "0.625rem 0.5rem", textAlign: "center" }}>{a.avgResolutionHours != null ? `${a.avgResolutionHours.toFixed(1)}h` : "\u2014"}</td>
                            <td style={{ padding: "0.625rem 0.5rem", textAlign: "center" }}>{a.slaPercent != null ? `${a.slaPercent}%` : "\u2014"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div style={{ textAlign: "center", padding: "2rem", color: "var(--op-muted)", fontSize: "0.875rem" }}>No agent data available</div>
                )}
              </div>
            </div>
          </div>

          <div className="op-card">
            <div className="op-card__header"><span className="op-font-semibold">Resolution by Category</span></div>
            <div className="op-card__body">
              {categories.length > 0 ? categories.map(c => (
                <Bar key={c.category} label={c.category} value={Math.round(c.avgHours)} max={Math.round(maxCategory)} color="var(--op-chart-1)" />
              )) : (
                <div style={{ textAlign: "center", padding: "2rem", color: "var(--op-muted)", fontSize: "0.875rem" }}>No category resolution data</div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

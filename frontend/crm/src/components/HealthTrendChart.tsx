import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { TrendingUp } from "lucide-react";

export interface HealthHistoryPoint {
  score: number;
  computedAt: string;
}

interface HealthTrendChartProps {
  accountId: string;
}

function scoreColor(score: number): string {
  if (score >= 70) return "var(--op-success-600, var(--op-badge-green))";
  if (score >= 40) return "var(--op-badge-amber)";
  return "var(--op-danger-600, var(--op-badge-red))";
}

function Sparkline({ points, width = 200, height = 48 }: { points: HealthHistoryPoint[]; width?: number; height?: number }) {
  if (points.length < 2) return null;

  const scores = points.map(p => p.score);
  const min = Math.max(0, Math.min(...scores) - 5);
  const max = Math.min(100, Math.max(...scores) + 5);
  const range = max - min || 1;

  const toX = (i: number) => (i / (points.length - 1)) * width;
  const toY = (s: number) => height - ((s - min) / range) * height;

  const pathD = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(p.score).toFixed(1)}`)
    .join(" ");

  const areaD = `${pathD} L ${width} ${height} L 0 ${height} Z`;

  const lastScore = scores[scores.length - 1];
  const lineColor = scoreColor(lastScore);

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id="sparkGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={lineColor} stopOpacity="0.2" />
          <stop offset="100%" stopColor={lineColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill="url(#sparkGrad)" />
      <path d={pathD} fill="none" stroke={lineColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {/* Last point dot */}
      <circle
        cx={toX(points.length - 1)}
        cy={toY(lastScore)}
        r="3"
        fill={lineColor}
      />
    </svg>
  );
}

function FullChart({ points }: { points: HealthHistoryPoint[] }) {
  const width = 500;
  const height = 120;
  const padLeft = 32;
  const padBottom = 24;
  const padTop = 8;
  const padRight = 8;
  const chartW = width - padLeft - padRight;
  const chartH = height - padBottom - padTop;

  const scores = points.map(p => p.score);
  const min = 0;
  const max = 100;
  const range = max - min;

  const toX = (i: number) => padLeft + (i / (points.length - 1)) * chartW;
  const toY = (s: number) => padTop + chartH - ((s - min) / range) * chartH;

  const pathD = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(p.score).toFixed(1)}`)
    .join(" ");

  const areaD = `${pathD} L ${toX(points.length - 1)} ${padTop + chartH} L ${padLeft} ${padTop + chartH} Z`;

  const lastScore = scores[scores.length - 1];
  const lineColor = scoreColor(lastScore);

  // Y-axis ticks
  const yTicks = [0, 25, 50, 75, 100];

  // X-axis: show ~5 labels
  const xStep = Math.max(1, Math.floor(points.length / 5));
  const xLabels = points
    .filter((_, i) => i % xStep === 0 || i === points.length - 1)
    .map((p, _) => ({
      label: new Date(p.computedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      x: toX(points.indexOf(p)),
    }));

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id="fullGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={lineColor} stopOpacity="0.15" />
          <stop offset="100%" stopColor={lineColor} stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Grid lines */}
      {yTicks.map(tick => (
        <g key={tick}>
          <line
            x1={padLeft} y1={toY(tick)}
            x2={padLeft + chartW} y2={toY(tick)}
            stroke="var(--op-border, var(--op-gray-200))" strokeWidth="1"
          />
          <text
            x={padLeft - 4} y={toY(tick) + 4}
            textAnchor="end" fontSize="9" fill="var(--op-text-muted, var(--op-gray-400))"
          >
            {tick}
          </text>
        </g>
      ))}

      {/* Area + line */}
      <path d={areaD} fill="url(#fullGrad)" />
      <path d={pathD} fill="none" stroke={lineColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

      {/* X-axis labels */}
      {xLabels.map(({ label, x }) => (
        <text key={x} x={x} y={height - 4} textAnchor="middle" fontSize="9" fill="var(--op-text-muted, var(--op-gray-400))">
          {label}
        </text>
      ))}

      {/* Last point */}
      <circle cx={toX(points.length - 1)} cy={toY(lastScore)} r="4" fill={lineColor} />
    </svg>
  );
}

export function HealthTrendChart({ accountId }: HealthTrendChartProps) {
  const [expanded, setExpanded] = useState(false);
  const tenantId = localStorage.getItem("tenantId") ?? undefined;
  const headers: Record<string, string> = {};
  if (tenantId) headers["x-tenant-id"] = tenantId;

  const { data: history = [], isLoading } = useQuery<HealthHistoryPoint[]>({
    queryKey: ["account-health-history", accountId],
    queryFn: async () => {
      const res = await fetch(`/api/crm/accounts/${accountId}/health-history`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <div style={{ height: 60, background: "var(--op-neutral-100, var(--op-gray-100))", borderRadius: 6 }} />
    );
  }

  if (history.length === 0) {
    return (
      <div style={{
        textAlign: "center", padding: "1.5rem",
        color: "var(--op-text-muted, var(--op-muted))", fontSize: "0.875rem",
      }}>
        <div style={{ marginBottom: 4 }}><TrendingUp size={26} /></div>
        <div style={{ fontWeight: 600, marginBottom: 2 }}>No trend data yet</div>
        <div style={{ fontSize: "0.75rem" }}>Health history will appear after the first score computation.</div>
      </div>
    );
  }

  const latest = history[history.length - 1];
  const earliest = history[0];
  const delta = latest.score - earliest.score;
  const deltaColor = delta >= 0 ? "var(--op-success-600, var(--op-badge-green))" : "var(--op-danger-600, var(--op-badge-red))";

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontSize: "1.5rem", fontWeight: 700, color: scoreColor(latest.score) }}>
            {latest.score}
          </span>
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--op-text-muted, var(--op-muted))" }}>Current score</div>
            <div style={{ fontSize: "0.75rem", fontWeight: 600, color: deltaColor }}>
              {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)} pts (90 days)
            </div>
          </div>
        </div>
        <button
          className="op-btn op-btn--ghost op-btn--sm"
          style={{ fontSize: "0.75rem" }}
          onClick={() => setExpanded(e => !e)}
        >
          {expanded ? "Collapse" : "Expand"}
        </button>
      </div>

      {expanded ? (
        <FullChart points={history} />
      ) : (
        <Sparkline points={history} width={300} height={48} />
      )}

      <div style={{ marginTop: 4, fontSize: "0.7rem", color: "var(--op-text-muted, var(--op-muted))" }}>
        {history.length} data points · Last 90 days
      </div>
    </div>
  );
}


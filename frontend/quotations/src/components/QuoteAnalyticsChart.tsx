import React from "react";

// ─── Types ────────────────────────────────────────────────────────────────────

export type QuoteChartType =
  | "bar"
  | "horizontal-bar"
  | "line"
  | "win-loss"
  | "funnel"
  | "conversion";

export interface ChartDataPoint {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
}

export interface QuoteAnalyticsChartProps {
  type: QuoteChartType;
  data: ChartDataPoint[];
  /** Optional title shown above the chart */
  title?: string;
  /** Format function for value labels */
  formatValue?: (v: number) => string;
  /** Height of the chart area in px (default 160) */
  height?: number;
  /** Show value labels on bars */
  showLabels?: boolean;
  isLoading?: boolean;
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function ChartSkeleton({ height }: { height: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      <div className="op-skeleton" style={{ height: "1rem", width: "40%", borderRadius: 4 }} />
      <div className="op-skeleton" style={{ height, borderRadius: 8 }} />
    </div>
  );
}

// ─── Empty State ──────────────────────────────────────────────────────────────

function EmptyChart({ height }: { height: number }) {
  return (
    <div
      style={{
        height,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--op-muted)",
        fontSize: "0.875rem",
        gap: "0.5rem",
        background: "var(--op-bg, var(--op-bg))",
        borderRadius: 8,
      }}
    >
      <span>No data available</span>
    </div>
  );
}

// ─── Vertical Bar Chart ───────────────────────────────────────────────────────

function VerticalBarChart({ data, height, formatValue, showLabels }: {
  data: ChartDataPoint[];
  height: number;
  formatValue: (v: number) => string;
  showLabels: boolean;
}) {
  const max = Math.max(...data.map(d => d.value), 1);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: "0.5rem", height }}>
        {data.map((d, i) => {
          const pct = (d.value / max) * 100;
          const color = d.color ?? `hsl(${220 + i * 25}, 70%, 55%)`;
          return (
            <div
              key={i}
              style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: "0.25rem", height: "100%" }}
            >
              {showLabels && (
                <div style={{ fontSize: "0.65rem", color: "var(--op-muted)" }}>
                  {formatValue(d.value)}
                </div>
              )}
              <div style={{ flex: 1, width: "100%", display: "flex", alignItems: "flex-end" }}>
                <div
                  style={{
                    width: "100%",
                    height: `${pct}%`,
                    background: color,
                    borderRadius: "4px 4px 0 0",
                    minHeight: d.value > 0 ? 4 : 0,
                    transition: "height 0.4s ease",
                  }}
                  title={`${d.label}: ${formatValue(d.value)}`}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.375rem" }}>
        {data.map((d, i) => (
          <div
            key={i}
            style={{
              flex: 1,
              textAlign: "center",
              fontSize: "0.7rem",
              color: "var(--op-muted)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
            title={d.label}
          >
            {d.label}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Horizontal Bar Chart ─────────────────────────────────────────────────────

function HorizontalBarChart({ data, formatValue }: {
  data: ChartDataPoint[];
  formatValue: (v: number) => string;
}) {
  const max = Math.max(...data.map(d => d.value), 1);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      {data.map((d, i) => {
        const pct = (d.value / max) * 100;
        const color = d.color ?? "var(--op-accent, var(--op-chart-1))";
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div
              style={{
                width: "8rem",
                fontSize: "0.8rem",
                color: "var(--op-muted)",
                textAlign: "right",
                flexShrink: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              title={d.label}
            >
              {d.label}
            </div>
            <div
              style={{
                flex: 1,
                background: "var(--op-bg, var(--op-gray-100))",
                borderRadius: 4,
                height: "1.25rem",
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
                  minWidth: d.value > 0 ? 4 : 0,
                }}
              />
            </div>
            <div style={{ width: "4rem", fontSize: "0.8rem", color: "var(--op-muted)", flexShrink: 0, textAlign: "right" }}>
              {formatValue(d.value)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Line Chart ───────────────────────────────────────────────────────────────

function LineChart({ data, height, formatValue }: {
  data: ChartDataPoint[];
  height: number;
  formatValue: (v: number) => string;
}) {
  const max = Math.max(...data.map(d => d.value), 1);
  const min = Math.min(...data.map(d => d.value), 0);
  const range = max - min || 1;
  const w = 100 / (data.length - 1 || 1);

  const points = data.map((d, i) => {
    const x = i * w;
    const y = 100 - ((d.value - min) / range) * 90 - 5;
    return `${x},${y}`;
  });

  return (
    <div>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{ width: "100%", height, display: "block" }}
      >
        {/* Grid lines */}
        {[0, 25, 50, 75, 100].map(y => (
          <line
            key={y}
            x1="0" y1={y} x2="100" y2={y}
            stroke="var(--op-border, var(--op-gray-200))"
            strokeWidth="0.5"
          />
        ))}
        {/* Area fill */}
        <polyline
          points={[`0,100`, ...points, `100,100`].join(" ")}
          fill="var(--op-accent, var(--op-chart-1))"
          fillOpacity="0.1"
          stroke="none"
        />
        {/* Line */}
        <polyline
          points={points.join(" ")}
          fill="none"
          stroke="var(--op-accent, var(--op-chart-1))"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        {/* Dots */}
        {data.map((d, i) => {
          const [x, y] = points[i].split(",").map(Number);
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r="1.5"
              fill="var(--op-accent, var(--op-chart-1))"
              vectorEffect="non-scaling-stroke"
            >
              <title>{`${d.label}: ${formatValue(d.value)}`}</title>
            </circle>
          );
        })}
      </svg>
      <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.375rem" }}>
        {data.map((d, i) => (
          <div
            key={i}
            style={{
              flex: 1,
              textAlign: "center",
              fontSize: "0.7rem",
              color: "var(--op-muted)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
            title={d.label}
          >
            {d.label}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Win/Loss Chart ───────────────────────────────────────────────────────────

function WinLossChart({ data, formatValue }: {
  data: ChartDataPoint[];
  formatValue: (v: number) => string;
}) {
  // Expects data[0] = won, data[1] = lost
  const won = data[0]?.value ?? 0;
  const lost = data[1]?.value ?? 0;
  const total = won + lost || 1;
  const winPct = (won / total) * 100;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
      <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
        <div
          style={{
            flex: 1,
            minWidth: "7rem",
            background: "var(--op-success-50, var(--op-success-bg))",
            borderRadius: 8,
            padding: "0.75rem 1rem",
          }}
        >
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--op-success-600, var(--op-badge-green))" }}>
            {formatValue(won)}
          </div>
          <div style={{ fontSize: "0.8rem", color: "var(--op-success-600, var(--op-badge-green))" }}>Won</div>
        </div>
        <div
          style={{
            flex: 1,
            minWidth: "7rem",
            background: "var(--op-danger-50, var(--op-danger-bg))",
            borderRadius: 8,
            padding: "0.75rem 1rem",
          }}
        >
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--op-danger-600, var(--op-badge-red))" }}>
            {formatValue(lost)}
          </div>
          <div style={{ fontSize: "0.8rem", color: "var(--op-danger-600, var(--op-badge-red))" }}>Lost</div>
        </div>
        <div
          style={{
            flex: 1,
            minWidth: "7rem",
            background: "var(--op-bg, var(--op-bg))",
            borderRadius: 8,
            padding: "0.75rem 1rem",
          }}
        >
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--op-accent, var(--op-chart-1))" }}>
            {winPct.toFixed(1)}%
          </div>
          <div style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>Win Rate</div>
        </div>
      </div>
      <div
        style={{
          height: "0.5rem",
          borderRadius: 4,
          overflow: "hidden",
          background: "var(--op-danger-200, var(--op-danger-bg))",
        }}
      >
        <div
          style={{
            width: `${winPct}%`,
            height: "100%",
            background: "var(--op-success-500, var(--op-chart-5))",
            borderRadius: 4,
            transition: "width 0.4s ease",
          }}
        />
      </div>
    </div>
  );
}

// ─── Funnel Chart ─────────────────────────────────────────────────────────────

function FunnelChart({ data, formatValue }: {
  data: ChartDataPoint[];
  formatValue: (v: number) => string;
}) {
  const max = data[0]?.value || 1;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.375rem" }}>
      {data.map((d, i) => {
        const pct = (d.value / max) * 100;
        const dropOff = i > 0 ? ((data[i - 1].value - d.value) / (data[i - 1].value || 1)) * 100 : 0;
        const color = d.color ?? `hsl(${220 + i * 20}, 70%, 55%)`;

        return (
          <div key={i}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
              <span style={{ fontSize: "0.8rem", color: "var(--op-muted)", width: "7rem", flexShrink: 0 }}>
                {d.label}
              </span>
              <div
                style={{
                  flex: 1,
                  height: "1.5rem",
                  background: "var(--op-bg, var(--op-gray-100))",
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
                    display: "flex",
                    alignItems: "center",
                    paddingLeft: "0.5rem",
                  }}
                >
                  <span style={{ fontSize: "0.7rem", color: "#fff", fontWeight: 600, whiteSpace: "nowrap" }}>
                    {formatValue(d.value)}
                  </span>
                </div>
              </div>
              {i > 0 && dropOff > 0 && (
                <span style={{ fontSize: "0.7rem", color: "var(--op-danger-500, var(--op-danger))", width: "3.5rem", flexShrink: 0, textAlign: "right" }}>
                  −{dropOff.toFixed(0)}%
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Conversion Chart ─────────────────────────────────────────────────────────

function ConversionChart({ data, height, formatValue }: {
  data: ChartDataPoint[];
  height: number;
  formatValue: (v: number) => string;
}) {
  const max = Math.max(...data.map(d => d.value), 1);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: "0.5rem", height }}>
        {data.map((d, i) => {
          const pct = (d.value / max) * 100;
          return (
            <div
              key={i}
              style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: "0.25rem", height: "100%" }}
            >
              <div style={{ fontSize: "0.65rem", color: "var(--op-muted)" }}>
                {formatValue(d.value)}
              </div>
              <div style={{ flex: 1, width: "100%", display: "flex", alignItems: "flex-end" }}>
                <div
                  style={{
                    width: "100%",
                    height: `${pct}%`,
                    background: "var(--op-accent, var(--op-chart-1))",
                    borderRadius: "4px 4px 0 0",
                    minHeight: d.value > 0 ? 4 : 0,
                    opacity: 0.6 + (i / (data.length || 1)) * 0.4,
                    transition: "height 0.4s ease",
                  }}
                  title={`${d.label}: ${formatValue(d.value)}`}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.375rem" }}>
        {data.map((d, i) => (
          <div
            key={i}
            style={{
              flex: 1,
              textAlign: "center",
              fontSize: "0.65rem",
              color: "var(--op-muted)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
            title={d.label}
          >
            {d.label}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function QuoteAnalyticsChart({
  type,
  data,
  title,
  formatValue = (v) => String(v),
  height = 160,
  showLabels = true,
  isLoading = false,
}: QuoteAnalyticsChartProps) {
  if (isLoading) return <ChartSkeleton height={height} />;

  return (
    <div>
      {title && (
        <div style={{ fontWeight: 600, fontSize: "0.875rem", marginBottom: "0.75rem", color: "var(--op-text)" }}>
          {title}
        </div>
      )}

      {data.length === 0 ? (
        <EmptyChart height={height} />
      ) : (
        <>
          {type === "bar" && (
            <VerticalBarChart data={data} height={height} formatValue={formatValue} showLabels={showLabels} />
          )}
          {type === "horizontal-bar" && (
            <HorizontalBarChart data={data} formatValue={formatValue} />
          )}
          {type === "line" && (
            <LineChart data={data} height={height} formatValue={formatValue} />
          )}
          {type === "win-loss" && (
            <WinLossChart data={data} formatValue={formatValue} />
          )}
          {type === "funnel" && (
            <FunnelChart data={data} formatValue={formatValue} />
          )}
          {type === "conversion" && (
            <ConversionChart data={data} height={height} formatValue={formatValue} />
          )}
        </>
      )}
    </div>
  );
}
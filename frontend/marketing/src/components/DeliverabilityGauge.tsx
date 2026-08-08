import React from "react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface DeliverabilityGaugeProps {
  rate: number;          // 0–100
  label: string;
  color?: string;        // override arc color
  size?: "sm" | "md" | "lg";
  /** If true, lower is better (bounce/spam). Affects auto-color logic. */
  invertColors?: boolean;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function autoColor(rate: number, invert: boolean): string {
  if (invert) {
    // lower is better: green < 2%, yellow < 5%, red >= 5%
    if (rate < 2)  return "var(--op-success)";
    if (rate < 5)  return "var(--op-warning)";
    return "var(--op-danger)";
  }
  // higher is better: green > 95%, yellow > 85%, red <= 85%
  if (rate > 95) return "var(--op-success)";
  if (rate > 85) return "var(--op-warning)";
  return "var(--op-danger)";
}

// ── Component ─────────────────────────────────────────────────────────────────

const SIZES = {
  sm: { svgSize: 80,  strokeWidth: 7,  fontSize: 14, labelSize: 9  },
  md: { svgSize: 110, strokeWidth: 9,  fontSize: 20, labelSize: 10 },
  lg: { svgSize: 140, strokeWidth: 11, fontSize: 26, labelSize: 11 },
};

export default function DeliverabilityGauge({
  rate,
  label,
  color,
  size = "md",
  invertColors = false,
}: DeliverabilityGaugeProps) {
  const { svgSize, strokeWidth, fontSize, labelSize } = SIZES[size];

  const cx = svgSize / 2;
  const cy = svgSize / 2;
  // Arc spans 240° (from 150° to 390°/30°), leaving a 120° gap at the bottom
  const radius = (svgSize - strokeWidth * 2) / 2;
  const arcAngle = 240; // degrees
  const startAngle = 150; // degrees from 3 o'clock (right)

  // Convert polar to cartesian
  function polarToCartesian(angleDeg: number) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy + radius * Math.sin(rad),
    };
  }

  function describeArc(startDeg: number, endDeg: number) {
    const start = polarToCartesian(startDeg);
    const end = polarToCartesian(endDeg);
    const largeArc = endDeg - startDeg > 180 ? 1 : 0;
    return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
  }

  const clampedRate = Math.max(0, Math.min(100, rate));
  const fillAngle = (clampedRate / 100) * arcAngle;
  const endAngle = startAngle + fillAngle;

  const trackPath = describeArc(startAngle, startAngle + arcAngle);
  const fillPath = fillAngle > 0 ? describeArc(startAngle, endAngle) : null;

  const arcColor = color ?? autoColor(clampedRate, invertColors);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 4,
      }}
    >
      <svg
        width={svgSize}
        height={svgSize}
        viewBox={`0 0 ${svgSize} ${svgSize}`}
        aria-label={`${label}: ${clampedRate.toFixed(1)}%`}
        role="img"
      >
        {/* Track (background arc) */}
        <path
          d={trackPath}
          fill="none"
          stroke="var(--op-border)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />

        {/* Fill arc */}
        {fillPath && (
          <path
            d={fillPath}
            fill="none"
            stroke={arcColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            style={{ transition: "stroke-dashoffset 0.6s ease, stroke 0.3s ease" }}
          />
        )}

        {/* Center value */}
        <text
          x={cx}
          y={cy - 2}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={fontSize}
          fontWeight={700}
          fill={arcColor}
          fontFamily="inherit"
        >
          {clampedRate.toFixed(1)}%
        </text>
      </svg>

      {/* Label below gauge */}
      <span
        style={{
          fontSize: labelSize,
          fontWeight: 700,
          color: "var(--op-muted)",
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          textAlign: "center",
          lineHeight: 1.3,
        }}
      >
        {label}
      </span>
    </div>
  );
}

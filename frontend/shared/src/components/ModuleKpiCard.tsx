import React from "react";

export interface KpiCard {
  label: string;
  value: string | number;
  trend?: { value: number; direction: "up" | "down" };
  trendDirection?: "up" | "down";
  alertState?: "critical" | "warning" | "normal";
  href?: string;
  color?: string;
  isLoading?: boolean;
  icon?: React.ReactNode;
  iconBg?: string;
  iconColor?: string;
  subtitle?: string;
}

/** Soft bento palette — one accent color per card */
const BENTO_ACCENTS: Record<string, { stripe: string; pill: string; text: string }> = {
  green:  { stripe: "var(--op-chart-5)", pill: "var(--op-badge-green-bg)", text: "var(--op-badge-green)" },
  blue:   { stripe: "var(--op-info)", pill: "var(--op-badge-blue-bg)", text: "var(--op-info)" },
  purple: { stripe: "var(--op-chart-3)", pill: "var(--op-badge-purple-bg)", text: "var(--op-chart-3)" },
  orange: { stripe: "var(--op-chart-2)", pill: "var(--op-badge-amber-bg)", text: "var(--op-chart-2)" },
  red:    { stripe: "var(--op-danger)", pill: "var(--op-badge-red-bg)", text: "var(--op-danger)" },
  amber:  { stripe: "var(--op-warning)", pill: "var(--op-badge-amber-bg)", text: "var(--op-warning)" },
  teal:   { stripe: "var(--op-chart-7)", pill: "var(--op-badge-green-bg)", text: "var(--op-chart-7)" } };

function resolveAccent(alertState?: string, color?: string) {
  if (alertState === "critical") return BENTO_ACCENTS.red;
  if (alertState === "warning")  return BENTO_ACCENTS.amber;
  if (color) {
    // map hex brand color to nearest named accent
    if (color.includes("22c55e") || color.includes("16a34a")) return BENTO_ACCENTS.green;
    if (color.includes("3b82f6") || color.includes("0176D3")) return BENTO_ACCENTS.blue;
    if (color.includes("8b5cf6") || color.includes("9050E9")) return BENTO_ACCENTS.purple;
    if (color.includes("f97316") || color.includes("DD7A01")) return BENTO_ACCENTS.orange;
    if (color.includes("ef4444") || color.includes("C23934")) return BENTO_ACCENTS.red;
    if (color.includes("f59e0b")) return BENTO_ACCENTS.amber;
    if (color.includes("14b8a6")) return BENTO_ACCENTS.teal;
  }
  return BENTO_ACCENTS.green;
}

export function ModuleKpiCard({
  label, value, trend, trendDirection, alertState, href,
  color, isLoading, subtitle }: KpiCard) {
  const effectiveDir = trend?.direction ?? trendDirection;
  const trendVal     = trend?.value;
  const isUp         = effectiveDir === "up";
  const accent       = resolveAccent(alertState, color);

  const inner = (
    <div
      className="op-module-kpi-card"
      style={{
        background: "var(--op-white)",
        border: "1px solid rgba(0,0,0,0.07)",
        borderRadius: 24,
        padding: "20px 22px 18px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        cursor: href ? "pointer" : "default",
        transition: "box-shadow 0.16s",
        position: "relative",
        overflow: "hidden",
        minHeight: 110,
        boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
        height: "100%",
        boxSizing: "border-box" }}
      onMouseEnter={e => { e.currentTarget.style.boxShadow = "0 2px 14px rgba(0,0,0,0.07)"; }}
      onMouseLeave={e => { e.currentTarget.style.boxShadow = "0 1px 2px rgba(0,0,0,0.04)"; }}
    >
      {/* Accent stripe — top-left corner dot, bento style */}
      <div className="op-module-kpi-card__stripe" style={{
        position: "absolute",
        top: 0, left: 0, right: 0,
        height: 3,
        background: accent.stripe,
        borderRadius: "24px 24px 0 0",
        opacity: 0.7 }} />

      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 4 }}>
          <div className="op-skeleton" style={{ width: "55%", height: 10, borderRadius: 6 }} />
          <div className="op-skeleton" style={{ width: "40%", height: 30, borderRadius: 6 }} />
          <div className="op-skeleton" style={{ width: "30%", height: 8, borderRadius: 6 }} />
        </div>
      ) : (
        <>
          {/* Label — small, muted, above the number */}
          <div className="op-module-kpi-card__label" style={{
            fontSize: 11,
            fontWeight: 600,
            color: "var(--op-muted)",
            letterSpacing: "0.04em",
            textTransform: "uppercase",
            marginBottom: 6,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis" }}>
            {label}
          </div>

          {/* Value — dominant, bento-style large number */}
          <div className="op-module-kpi-card__value" style={{
            fontSize: 30,
            fontWeight: 800,
            color: alertState === "critical" ? "var(--op-danger)"
                 : alertState === "warning"  ? "var(--op-warning)"
                 : "var(--op-text)",
            lineHeight: 1,
            letterSpacing: "-0.04em",
            marginBottom: subtitle ? 4 : 0 }}>
            {value}
          </div>

          {subtitle && (
            <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 2 }}>{subtitle}</div>
          )}

          {/* Trend pill — soft pastel, no harsh colors */}
          {(trend || trendDirection) && (
            <div style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 3,
              marginTop: 10,
              fontSize: 11,
              fontWeight: 700,
              color: isUp ? "var(--op-badge-green)" : "var(--op-danger)",
              background: isUp ? "var(--op-badge-green-bg)" : "var(--op-badge-red-bg)",
              padding: "3px 8px",
              borderRadius: 999,
              width: "fit-content" }}>
              <svg width="7" height="7" viewBox="0 0 10 10" fill="currentColor" aria-hidden>
                {isUp ? <path d="M5 1l4 8H1z"/> : <path d="M5 9L1 1h8z"/>}
              </svg>
              {trendVal !== undefined ? `${trendVal}%` : (isUp ? "Up" : "Down")}
            </div>
          )}
        </>
      )}
    </div>
  );

  if (href) {
    return (
      <a href={href} style={{ textDecoration: "none", display: "block", height: "100%" }} aria-label={`${label}: ${value}`}>
        {inner}
      </a>
    );
  }
  return inner;
}

export default ModuleKpiCard;
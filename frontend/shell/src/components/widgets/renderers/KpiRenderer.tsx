/**
 * KpiRenderer — Salesforce Lightning / SAP Fiori-inspired KPI card.
 *
 * Features:
 * - Animated number counter on mount
 * - Trend sparkline (mini 7-point area chart)
 * - Alert state: normal / warning / critical with color coding
 * - Comparison period label
 * - Impact badge
 * - Accessible: role="figure", aria-label
 */
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

interface TrendPoint { value: number; label?: string }

interface KpiData {
  value?: string | number;
  rawValue?: number;
  trend?: { value: number; direction: "up" | "down"; label?: string };
  trendDirection?: "up" | "down";
  trendPoints?: TrendPoint[];
  subtitle?: string;
  alertState?: "normal" | "warning" | "critical";
  label?: string;
  color?: string;
  impact?: "high" | "medium" | "low";
  comparisonLabel?: string;
  unit?: string;
  prefix?: string;
}

const ALERT_COLORS = {
  normal:   { text: "var(--op-brand)", badge: "var(--op-success-bg)", badgeText: "var(--op-badge-green)" },
  warning:  { text: "var(--op-warning)", badge: "var(--op-warning-bg)", badgeText: "var(--op-badge-amber)" },
  critical: { text: "var(--op-badge-red)", badge: "var(--op-danger-bg)", badgeText: "var(--op-badge-red)" } };

const IMPACT_STYLES = {
  high:   { bg: "var(--op-success-bg)", color: "var(--op-badge-green)" },
  medium: { bg: "var(--op-warning-bg)", color: "var(--op-warning)" },
  low:    { bg: "var(--op-danger-bg)", color: "var(--op-badge-red)" } };

// Mini sparkline — 7 points, pure SVG
function Sparkline({ points, isUp }: { points: number[]; isUp: boolean }) {
  if (!points.length) return null;
  const W = 64, H = 24;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const xs = points.map((_, i) => (i / (points.length - 1)) * W);
  const ys = points.map((v) => H - ((v - min) / range) * (H - 4) - 2);
  const d = xs.map((x, i) => `${i === 0 ? "M" : "L"} ${x} ${ys[i]}`).join(" ");
  const fill = `${d} L ${W} ${H} L 0 ${H} Z`;
  const color = isUp ? "var(--op-success)" : "var(--op-danger)";
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id={`sg-${isUp ? "up" : "dn"}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={fill} fill={`url(#sg-${isUp ? "up" : "dn"})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Animated counter hook
function useCounter(target: number, duration = 800) {
  const [current, setCurrent] = useState(0);
  const raf = useRef<number>(0);
  useEffect(() => {
    const start = performance.now();
    const animate = (now: number) => {
      const t = Math.min((now - start) / duration, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      setCurrent(Math.round(ease * target));
      if (t < 1) raf.current = requestAnimationFrame(animate);
    };
    raf.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf.current);
  }, [target, duration]);
  return current;
}

export function KpiRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const d = (data as KpiData) ?? {};
  const trendDir = d.trend?.direction ?? d.trendDirection;
  const trendVal = d.trend?.value;
  const isUp = trendDir === "up";
  const alertState = d.alertState ?? "normal";
  const colors = ALERT_COLORS[alertState];
  const impact = d.impact;

  // Animated counter for numeric values
  const rawNum = d.rawValue ?? (typeof d.value === "number" ? d.value : NaN);
  const animated = useCounter(isNaN(rawNum) ? 0 : rawNum, 700);

  // Display value: use animated if rawValue provided, else use string value
  const displayValue = !isNaN(rawNum)
    ? `${d.prefix ?? ""}${animated.toLocaleString()}${d.unit ?? ""}`
    : (d.value ?? "—");

  if (isLoading) {
    return (
      <div
        style={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "4px 0",
          gap: 8 }}
      >
        <div style={{ width: "55%", height: 10, borderRadius: 6, background: "var(--op-gray-100)" }} />
        <div style={{ width: "65%", height: 40, borderRadius: 8, background: "var(--op-gray-100)" }} />
        <div style={{ width: "45%", height: 20, borderRadius: 999, background: "var(--op-gray-100)" }} />
      </div>
    );
  }

  return (
    <div
      role="figure"
      aria-label={`${d.label ?? t("kpi", "KPI")}: ${displayValue}`}
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        position: "relative",
        gap: 4 }}
    >
      {/* Header: label + alert indicator */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 4 }}>
        <span
          style={{
            fontSize: 12,
            fontWeight: 500,
            color: "var(--op-muted, var(--op-muted))",
            letterSpacing: "-0.01em",
            lineHeight: 1.3,
            flex: 1 }}
        >
          {d.label ?? ""}
        </span>
        {/* Alert dot */}
        {alertState !== "normal" && (
          <span
            style={{
              width: 8, height: 8, borderRadius: "50%", flexShrink: 0, marginTop: 3,
              background: alertState === "critical" ? "var(--op-danger)" : "var(--op-warning)",
              boxShadow: `0 0 0 3px ${alertState === "critical" ? "var(--op-danger-bg)" : "var(--op-warning-bg)"}` }}
            aria-label={alertState}
          />
        )}
        {/* Arrow icon */}
        {alertState === "normal" && (
          <svg
            width="13" height="13" viewBox="0 0 24 24" fill="none"
            stroke="var(--op-muted, var(--op-gray-300))" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round"
            style={{ flexShrink: 0, marginTop: 2 }}
            aria-hidden
          >
            <path d="M7 17L17 7M7 7h10v10" />
          </svg>
        )}
      </div>

      {/* Value — hero number */}
      <div
        style={{
          fontSize: "clamp(28px, 3.5vw, 44px)",
          fontWeight: 800,
          letterSpacing: "-0.04em",
          lineHeight: 1,
          color: colors.text,
          fontVariantNumeric: "tabular-nums",
          wordBreak: "break-all" }}
      >
        {displayValue}
      </div>

      {/* Sparkline */}
      {d.trendPoints && d.trendPoints.length > 1 && (
        <div style={{ marginTop: 2, marginBottom: 2 }}>
          <Sparkline points={d.trendPoints.map((p) => p.value)} isUp={isUp} />
        </div>
      )}

      {/* Footer: trend + impact + subtitle */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minHeight: 20 }}>
        {/* Trend badge */}
        {trendVal != null && (
          <span
            style={{
              display: "inline-flex", alignItems: "center", gap: 3,
              fontSize: 11, fontWeight: 700,
              color: isUp ? "var(--op-badge-green)" : "var(--op-badge-red)",
              background: isUp ? "var(--op-success-bg)" : "var(--op-danger-bg)",
              padding: "2px 7px", borderRadius: 999 }}
          >
            <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden>
              {isUp
                ? <path d="M5 8V2M2 5l3-3 3 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                : <path d="M5 2v6M2 5l3 3 3-3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              }
            </svg>
            {isUp ? "+" : ""}{trendVal}%
            {d.trend?.label && <span style={{ fontWeight: 400, opacity: 0.8 }}> {d.trend.label}</span>}
          </span>
        )}

        {/* Impact badge */}
        {impact && IMPACT_STYLES[impact] && (
          <span
            style={{
              fontSize: 10, fontWeight: 600,
              color: IMPACT_STYLES[impact].color,
              background: IMPACT_STYLES[impact].bg,
              padding: "2px 7px", borderRadius: 999 }}
          >
            {t("kpi.impact." + impact, impact.charAt(0).toUpperCase() + " impact")}
          </span>
        )}

        {/* Comparison label */}
        {d.comparisonLabel && (
          <span style={{ fontSize: 10, color: "var(--op-muted, var(--op-gray-400))" }}>
            {d.comparisonLabel}
          </span>
        )}

        {/* Subtitle */}
        {d.subtitle && !impact && !d.comparisonLabel && (
          <span style={{ fontSize: 10, color: "var(--op-muted, var(--op-gray-400))" }}>
            {d.subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
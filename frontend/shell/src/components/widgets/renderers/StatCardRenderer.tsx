/**
 * StatCardRenderer — Hero stat card with gradient background.
 *
 * Features:
 * - Gradient background (configurable)
 * - Large animated value
 * - Trend indicator
 * - Icon support (emoji or SVG)
 * - Glassmorphism overlay effect
 * - Accessible: role="figure"
 */
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

interface StatCardData {
  title?: string;
  subtitle?: string;
  value?: string | number;
  rawValue?: number;
  trend?: { value: number; direction: "up" | "down" };
  gradient?: [string, string];
  icon?: string;
  unit?: string;
  prefix?: string;
  description?: string;
}

function useCounter(target: number, duration = 900) {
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

export function StatCardRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const d = data as StatCardData | undefined;
  const rawNum = d?.rawValue ?? (typeof d?.value === "number" ? d.value : NaN);
  const animated = useCounter(isNaN(rawNum) ? 0 : rawNum, 900);
  const displayValue = !isNaN(rawNum)
    ? `${d?.prefix ?? ""}${animated.toLocaleString()}${d?.unit ?? ""}`
    : (d?.value ?? "—");

  const gradient = d?.gradient ?? ["var(--op-accent)", "var(--op-accent)"];
  const isUp = d?.trend?.direction === "up";

  if (isLoading) {
    return (
      <div style={{
        height: "100%", borderRadius: 12,
        background: `linear-gradient(135deg, ${gradient[0]}40, ${gradient[1]}40)`,
        display: "flex", flexDirection: "column", justifyContent: "space-between",
        padding: 16 }}>
        <div style={{ width: "50%", height: 12, borderRadius: 6, background: "rgba(255,255,255,0.3)" }} />
        <div style={{ width: "70%", height: 40, borderRadius: 8, background: "rgba(255,255,255,0.3)" }} />
        <div style={{ width: "40%", height: 10, borderRadius: 4, background: "rgba(255,255,255,0.3)" }} />
      </div>
    );
  }

  return (
    <div
      role="figure"
      aria-label={`${d?.title ?? t("statCard", "Stat")}: ${displayValue}`}
      style={{
        height: "100%",
        borderRadius: 12,
        background: `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})`,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "14px 16px",
        position: "relative",
        overflow: "hidden",
        color: "white" }}
    >
      {/* Glassmorphism orb */}
      <div style={{
        position: "absolute", top: -20, right: -20,
        width: 100, height: 100, borderRadius: "50%",
        background: "rgba(255,255,255,0.12)",
        pointerEvents: "none" }} />
      <div style={{
        position: "absolute", bottom: -30, left: -10,
        width: 80, height: 80, borderRadius: "50%",
        background: "rgba(255,255,255,0.08)",
        pointerEvents: "none" }} />

      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", position: "relative" }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.85, letterSpacing: "0.02em" }}>
            {d?.title ?? ""}
          </div>
          {d?.subtitle && (
            <div style={{ fontSize: 10, opacity: 0.65, marginTop: 1 }}>
              {d.subtitle}
            </div>
          )}
        </div>
        {d?.icon && (
          <div style={{
            fontSize: 22, lineHeight: 1,
            background: "rgba(255,255,255,0.2)",
            borderRadius: 8, padding: "4px 6px" }}>
            {d.icon}
          </div>
        )}
      </div>

      {/* Value */}
      <div style={{
        fontSize: "clamp(28px, 3.5vw, 42px)",
        fontWeight: 800,
        letterSpacing: "-0.04em",
        lineHeight: 1,
        position: "relative",
        fontVariantNumeric: "tabular-nums" }}>
        {displayValue}
      </div>

      {/* Footer */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, position: "relative" }}>
        {d?.trend && (
          <span style={{
            display: "inline-flex", alignItems: "center", gap: 3,
            fontSize: 11, fontWeight: 700,
            background: "rgba(255,255,255,0.2)",
            padding: "2px 8px", borderRadius: 999 }}>
            <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden>
              {isUp
                ? <path d="M5 8V2M2 5l3-3 3 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                : <path d="M5 2v6M2 5l3 3 3-3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              }
            </svg>
            {isUp ? "+" : ""}{d.trend.value}%
          </span>
        )}
        {d?.description && (
          <span style={{ fontSize: 10, opacity: 0.7 }}>{d.description}</span>
        )}
      </div>
    </div>
  );
}

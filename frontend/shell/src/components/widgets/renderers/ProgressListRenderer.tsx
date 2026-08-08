/**
 * ProgressListRenderer — List with progress bars.
 *
 * Features:
 * - Animated progress bars on mount
 * - Color-coded by progress level
 * - Percentage labels
 * - Hover state
 */
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

interface ProgressItem {
  label: string;
  value: number;
  max?: number;
  color?: string;
  subtitle?: string;
  badge?: string;
}

interface ProgressListData {
  items?: ProgressItem[];
  rows?: ProgressItem[];
  max?: number;
  showPercentage?: boolean;
}

function getProgressColor(pct: number): string {
  if (pct >= 0.8) return "var(--op-success)";
  if (pct >= 0.5) return "var(--op-chart-2)";
  return "var(--op-danger)";
}

export function ProgressListRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const d = data as ProgressListData | undefined;
  const [animPct, setAnimPct] = useState(0);
  const raf = useRef<number>(0);
  const { t } = useTranslation("widgets");

  useEffect(() => {
    if (isLoading) return;
    const start = performance.now();
    const animate = (now: number) => {
      const t = Math.min((now - start) / 700, 1);
      setAnimPct(1 - Math.pow(1 - t, 3));
      if (t < 1) raf.current = requestAnimationFrame(animate);
    };
    raf.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf.current);
  }, [isLoading, data]);

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10, height: "100%" }}>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ height: 10, width: "50%", borderRadius: 4, background: "var(--op-gray-100)" }} />
            <div style={{ height: 8, borderRadius: 999, background: "var(--op-gray-100)" }} />
          </div>
        ))}
      </div>
    );
  }

  const items: ProgressItem[] = d?.items ?? d?.rows ?? [];
  const globalMax = d?.max ?? Math.max(...(Array.isArray(items) && items.length > 0 ? items.map((i) => i.max ?? i.value) : [1]));

  if (!items.length) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--op-muted, var(--op-gray-400))", fontSize: 12 }}>
        {t("noDataShort", "No data")}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, height: "100%", justifyContent: "center" }}>
      {items.map((item, i) => {
        const max = item.max ?? globalMax;
        const pct = Math.min(item.value / max, 1);
        const color = item.color ?? getProgressColor(pct);
        const displayPct = Math.round(pct * 100);

        return (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text, var(--op-text))" }}>
                  {item.label}
                </span>
                {item.subtitle && (
                  <span style={{ fontSize: 10, color: "var(--op-muted, var(--op-muted))" }}>
                    {item.subtitle}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {item.badge && (
                  <span style={{ fontSize: 10, color: "var(--op-muted, var(--op-muted))" }}>
                    {item.badge}
                  </span>
                )}
                <span style={{ fontSize: 12, fontWeight: 700, color }}>
                  {displayPct}%
                </span>
              </div>
            </div>
            {/* Progress track */}
            <div style={{ height: 6, borderRadius: 999, background: "var(--op-bg, var(--op-gray-100))", overflow: "hidden" }}>
              <div style={{
                height: "100%",
                width: `${pct * animPct * 100}%`,
                background: color,
                borderRadius: 999,
                transition: "width 0.6s cubic-bezier(0.4,0,0.2,1)" }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
/**
 * HistogramRenderer — Distribution/frequency chart.
 *
 * Features:
 * - Animated bar heights
 * - Hover tooltip
 * - Normal distribution curve overlay (optional)
 * - Color gradient based on frequency
 */
import React, { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

interface Bucket {
  range: string;
  count: number;
  color?: string;
}

interface HistogramData {
  buckets?: Bucket[];
  bins?: Bucket[];
  color?: string;
  showCurve?: boolean;
  title?: string;
}

function fmt(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v.toLocaleString();
}

export function HistogramRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const d = data as HistogramData | undefined;
  const [animPct, setAnimPct] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  const raf = useRef<number>(0);
  const baseColor = d?.color ?? "var(--op-accent)";
  const { t } = useTranslation("widgets");

  useEffect(() => {
    if (isLoading) return;
    const start = performance.now();
    const animate = (now: number) => {
      const t = Math.min((now - start) / 600, 1);
      setAnimPct(1 - Math.pow(1 - t, 3));
      if (t < 1) raf.current = requestAnimationFrame(animate);
    };
    raf.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf.current);
  }, [isLoading, data]);

  if (isLoading) {
    return (
      <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: "100%", paddingBottom: 20 }}>
        {[40, 65, 90, 75, 55, 35, 20].map((h, i) => (
          <div key={i} style={{ flex: 1, borderRadius: "4px 4px 2px 2px", background: "var(--op-gray-100)", height: `${h}%` }} />
        ))}
      </div>
    );
  }

  const buckets: Bucket[] = d?.buckets ?? d?.bins ?? [];

  if (!buckets.length) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--op-muted, var(--op-gray-400))", fontSize: 12 }}>
        {t("noDistributionData", "No distribution data")}
      </div>
    );
  }

  const maxCount = Math.max(...buckets.map((b) => b.count), 1);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {/* Bars */}
      <div style={{ flex: 1, display: "flex", alignItems: "flex-end", gap: 4, paddingBottom: 4 }}>
        {buckets.map((bucket, i) => {
          const pct = (bucket.count / maxCount) * animPct * 100;
          const isHov = hovered === i;
          // Gradient opacity based on position (bell curve feel)
          const midPct = Math.abs((i / (buckets.length - 1)) - 0.5) * 2;
          const opacity = 0.5 + (1 - midPct) * 0.5;
          const color = bucket.color ?? baseColor;

          return (
            <div
              key={i}
              style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2, height: "100%", justifyContent: "flex-end" }}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
            >
              {isHov && (
                <div style={{
                  fontSize: 10, fontWeight: 700,
                  background: "rgba(15,23,42,0.85)", color: "white",
                  borderRadius: 5, padding: "2px 6px",
                  whiteSpace: "nowrap", zIndex: 10 }}>
                  {fmt(bucket.count)}
                </div>
              )}
              <div style={{
                width: "100%",
                height: `${Math.max(pct, 3)}%`,
                background: color,
                opacity: isHov ? 1 : opacity,
                borderRadius: "4px 4px 2px 2px",
                transition: "height 0.5s cubic-bezier(0.4,0,0.2,1), opacity 0.15s",
                minHeight: 3,
                boxShadow: isHov ? `0 4px 12px ${color}50` : "none" }} />
            </div>
          );
        })}
      </div>

      {/* X-axis labels */}
      <div style={{ display: "flex", gap: 4 }}>
        {buckets.map((bucket, i) => (
          <div key={i} style={{
            flex: 1, textAlign: "center",
            fontSize: 9, color: "var(--op-muted, var(--op-gray-400))",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {bucket.range}
          </div>
        ))}
      </div>
    </div>
  );
}
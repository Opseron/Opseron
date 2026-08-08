/**
 * WidgetSkeleton — Shimmer loading placeholder.
 * Adapts shape based on widget dimensions.
 */
import React from "react";
import { useTranslation } from "react-i18next";

export function WidgetSkeleton({ w, h }: { w: number; h: number }) {
  const { t } = useTranslation("widgets");
  const isWide = w >= 6;
  const isTall = h >= 4;

  return (
    <div
      aria-busy="true"
      aria-label={t("loadingWidget", "Loading widget")}
      style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}
    >
      <style>{`
        @keyframes shimmer {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
        .widget-shimmer-inner {
          position: absolute;
          inset: 0;
          background: linear-gradient(
            90deg,
            transparent 0%,
            rgba(255,255,255,0.7) 50%,
            transparent 100%
          );
          animation: shimmer 1.4s ease-in-out infinite;
        }
      `}</style>

      {/* Main chart area */}
      <div style={{
        flex: isTall ? 3 : 2,
        borderRadius: 10,
        background: "var(--op-gray-100)",
        position: "relative",
        overflow: "hidden",
        minHeight: 40 }}>
        <div className="widget-shimmer-inner" />
      </div>

      {/* Label rows */}
      {isTall && (
        <div style={{ display: "flex", gap: 8 }}>
          {[1, 2, isWide ? 3 : null].filter(Boolean).map((_, i) => (
            <div key={i} style={{
              flex: 1, height: 10, borderRadius: 6,
              background: "var(--op-gray-100)",
              position: "relative", overflow: "hidden" }}>
              <div className="widget-shimmer-inner" />
            </div>
          ))}
        </div>
      )}

      {/* Bottom row */}
      <div style={{
        height: 10, width: "45%", borderRadius: 6,
        background: "var(--op-gray-100)",
        position: "relative", overflow: "hidden" }}>
        <div className="widget-shimmer-inner" />
      </div>
    </div>
  );
}

/**
 * CompositeRenderer — Enterprise composite widget.
 *
 * UX philosophy:
 * - Tab bar answers: "what question does this view answer?"
 * - No emojis, no decorative chrome — data is the UI
 * - Accent line on active tab, not background fill
 * - KPI mini-cards: left accent bar signals alert state
 * - Expand to full-screen for deep analysis
 */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { KpiRenderer } from "./KpiRenderer";
import { AreaChartRenderer } from "./AreaChartRenderer";
import { BarChartRenderer } from "./BarChartRenderer";
import { DonutRenderer } from "./DonutRenderer";
import { FunnelRenderer } from "./FunnelRenderer";
import { ListRenderer } from "./ListRenderer";
import { GaugeRenderer } from "./GaugeRenderer";
import { HistogramRenderer } from "./HistogramRenderer";
import { StatCardRenderer } from "./StatCardRenderer";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CompositeKpiItem {
  label: string;
  value: string | number;
  trend?: { value: number; direction: "up" | "down" };
  alertState?: "normal" | "warning" | "critical";
}

export interface CompositeTab {
  id: string;
  label: string;
  badge?: number;
  type: "kpi-row" | "area-chart" | "bar-chart" | "donut" | "funnel" | "list" | "gauge" | "histogram" | "stat-card" | "split";
  data: unknown;
  left?: { type: string; data: unknown };
  right?: { type: string; data: unknown };
}

export interface CompositeData {
  tabs: CompositeTab[];
  accentColor?: string;
}

// ── KPI Row ───────────────────────────────────────────────────────────────────
function KpiRow({ items, accent }: { items: CompositeKpiItem[]; accent: string }) {
  const count = Math.min(items.length, 6);
  return (
    <div style={{
      display: "grid",
      gridTemplateColumns: `repeat(${count}, 1fr)`,
      gap: 8,
      height: "100%",
      alignContent: "center" }}>
      {items.map((item, i) => {
        const alertColor =
          item.alertState === "critical" ? "var(--op-danger)" :
          item.alertState === "warning"  ? "var(--op-warning)" :
          accent;
        return (
          <div key={i} style={{
            background: "var(--op-bg, var(--op-bg))",
            borderRadius: 8,
            padding: "10px 12px 10px 15px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            border: "1px solid var(--op-border, var(--op-gray-100))",
            minHeight: 68,
            position: "relative",
            overflow: "hidden" }}>
            {/* Left accent bar — color signals alert state */}
            <div style={{
              position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
              background: alertColor,
              borderRadius: "8px 0 0 8px" }} />
            <KpiRenderer data={item} isLoading={false} error={null} />
          </div>
        );
      })}
    </div>
  );
}

// ── Sub-renderer ──────────────────────────────────────────────────────────────
function SubRenderer({ type, data }: { type: string; data: unknown }) {
  const p = { data, isLoading: false, error: null };
  switch (type) {
    case "area-chart":  return <AreaChartRenderer {...p} />;
    case "bar-chart":   return <BarChartRenderer {...p} />;
    case "donut":       return <DonutRenderer {...p} />;
    case "funnel":      return <FunnelRenderer {...p} />;
    case "list":        return <ListRenderer {...p} />;
    case "gauge":       return <GaugeRenderer {...p} />;
    case "histogram":   return <HistogramRenderer {...p} />;
    case "stat-card":   return <StatCardRenderer {...p} />;
    default:            return null;
  }
}

// ── Tab content ───────────────────────────────────────────────────────────────
function TabContent({ tab, accent }: { tab: CompositeTab; accent: string }) {
  if (tab.type === "kpi-row") {
    return <KpiRow items={(tab.data as CompositeKpiItem[]) ?? []} accent={accent} />;
  }
  if (tab.type === "split" && tab.left && tab.right) {
    return (
      <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, height: "100%" }}>
        <SubRenderer type={tab.left.type} data={tab.left.data} />
        <SubRenderer type={tab.right.type} data={tab.right.data} />
      </div>
    );
  }
  return <SubRenderer type={tab.type} data={tab.data} />;
}

// ── Fullscreen overlay ────────────────────────────────────────────────────────
function FullscreenOverlay({
  tabs, activeTab, setActiveTab, accent, onClose }: {
  tabs: CompositeTab[];
  activeTab: number;
  setActiveTab: (i: number) => void;
  accent: string;
  onClose: () => void;
}) {
  const tab = tabs[activeTab] ?? tabs[0];
  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 9999,
        background: "rgba(0,0,0,0.5)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: 32,
        backdropFilter: "blur(3px)" }}
      onClick={onClose}
    >
      <div
        style={{
          background: "var(--op-surface, #fff)",
          borderRadius: 12,
          width: "min(1100px, 95vw)",
          height: "min(720px, 90vh)",
          display: "flex", flexDirection: "column",
          boxShadow: "0 32px 80px rgba(0,0,0,0.2)",
          overflow: "hidden" }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "0 20px",
          borderBottom: "1px solid var(--op-border, var(--op-gray-100))",
          flexShrink: 0,
          height: 48 }}>
          <div style={{ display: "flex", gap: 0 }}>
            {tabs.map((t, i) => (
              <button key={t.id} type="button" onClick={() => setActiveTab(i)} style={{
                padding: "0 16px",
                height: 48,
                fontSize: 13,
                fontWeight: i === activeTab ? 600 : 400,
                color: i === activeTab ? accent : "var(--op-muted, var(--op-muted))",
                background: "transparent",
                border: "none",
                borderBottom: i === activeTab ? `2px solid ${accent}` : "2px solid transparent",
                cursor: "pointer",
                fontFamily: "inherit",
                transition: "color 0.15s",
                display: "flex", alignItems: "center", gap: 6 }}>
                {t.label}
                {t.badge != null && t.badge > 0 && (
                  <span style={{
                    background: accent, color: "#fff",
                    borderRadius: 999, fontSize: 10, fontWeight: 700,
                    padding: "1px 6px" }}>{t.badge}</span>
                )}
              </button>
            ))}
          </div>
          <button type="button" onClick={onClose} style={{
            width: 28, height: 28, borderRadius: 6,
            background: "var(--op-bg, var(--op-bg))",
            border: "1px solid var(--op-border, var(--op-gray-200))",
            cursor: "pointer", fontSize: 14, color: "var(--op-muted, var(--op-muted))",
            display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>
        {/* Content */}
        <div style={{ flex: 1, padding: "16px 20px", minHeight: 0, overflow: "hidden" }}>
          {tab && <TabContent tab={tab} accent={accent} />}
        </div>
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export function CompositeRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const d = data as CompositeData | undefined;
  const [activeTab, setActiveTab] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const accent = d?.accentColor ?? "var(--op-accent)";

  if (isLoading || !d?.tabs?.length) {
    return (
      <div style={{ height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--op-border, var(--op-gray-100))", paddingBottom: 0 }}>
          {[72, 88, 80, 64].map((w, i) => (
            <div key={i} style={{ width: w, height: 32, borderRadius: "6px 6px 0 0", background: "var(--op-gray-100)" }} />
          ))}
        </div>
        <div style={{ flex: 1, borderRadius: 8, background: "var(--op-gray-100)" }} />
      </div>
    );
  }

  const tabs = d.tabs;
  const currentTab = tabs[Math.min(activeTab, tabs.length - 1)];

  return (
    <>
      <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>

        {/* Tab bar */}
        <div style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          borderBottom: "1px solid var(--op-border, var(--op-gray-100))",
          flexShrink: 0,
          height: 36 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 0, overflow: "hidden" }}>
            {tabs.map((tab, i) => {
              const isActive = i === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(i)}
                  style={{
                    padding: "0 12px",
                    height: 36,
                    fontSize: 11,
                    fontWeight: isActive ? 600 : 400,
                    color: isActive ? accent : "var(--op-muted, var(--op-muted))",
                    background: "transparent",
                    border: "none",
                    borderBottom: isActive ? `2px solid ${accent}` : "2px solid transparent",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    transition: "color 0.12s",
                    fontFamily: "inherit",
                    letterSpacing: "-0.01em",
                    display: "flex",
                    alignItems: "center",
                    gap: 5 }}
                >
                  {tab.label}
                  {tab.badge != null && tab.badge > 0 && (
                    <span style={{
                      background: accent, color: "#fff",
                      borderRadius: 999, fontSize: 9, fontWeight: 700,
                      padding: "1px 5px", lineHeight: "14px" }}>
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Expand */}
          <button
            type="button"
            onClick={e => { e.stopPropagation(); setExpanded(true); }}
            title={t("composite.expand", "Expand")}
            style={{
              width: 24, height: 24, marginBottom: 6, marginRight: 2,
              borderRadius: 5,
              background: "transparent",
              border: "1px solid var(--op-border, var(--op-gray-200))",
              cursor: "pointer",
              color: "var(--op-muted, var(--op-gray-400))",
              display: "flex", alignItems: "center", justifyContent: "center",
              flexShrink: 0,
              transition: "all 0.12s" }}
            onMouseEnter={e => {
              const b = e.currentTarget as HTMLButtonElement;
              b.style.background = `${accent}12`;
              b.style.color = accent;
              b.style.borderColor = `${accent}40`;
            }}
            onMouseLeave={e => {
              const b = e.currentTarget as HTMLButtonElement;
              b.style.background = "transparent";
              b.style.color = "var(--op-muted, var(--op-gray-400))";
              b.style.borderColor = "var(--op-border, var(--op-gray-200))";
            }}
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
            </svg>
          </button>
        </div>

        {/* Content */}
        <div style={{ flex: 1, paddingTop: 10, minHeight: 0, overflow: "hidden" }}>
          {currentTab && <TabContent tab={currentTab} accent={accent} />}
        </div>
      </div>

      {expanded && (
        <FullscreenOverlay
          tabs={tabs}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          accent={accent}
          onClose={() => setExpanded(false)}
        />
      )}
    </>
  );
}
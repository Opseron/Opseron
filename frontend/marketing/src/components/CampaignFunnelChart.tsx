import React from "react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CampaignFunnelData {
  totalSent: number;
  delivered?: number;
  opened: number;
  clicked: number;
  converted: number;
}

interface CampaignFunnelChartProps {
  data: CampaignFunnelData;
}

// ── Component ─────────────────────────────────────────────────────────────────

const STEPS = [
  { key: "totalSent",  label: "Sent",      color: "var(--op-gray-400)" },
  { key: "delivered",  label: "Delivered", color: "var(--op-info)" },
  { key: "opened",     label: "Opened",    color: "var(--op-success)" },
  { key: "clicked",    label: "Clicked",   color: "var(--op-accent)" },
  { key: "converted",  label: "Converted", color: "var(--op-chart-3)" },
] as const;

export default function CampaignFunnelChart({ data }: CampaignFunnelChartProps) {
  const max = data.totalSent || 1;

  const steps = STEPS.map((s) => ({
    ...s,
    value: (data as unknown as Record<string, number>)[s.key] ?? 0,
  })).filter((s) => s.value > 0 || s.key === "totalSent");

  if (data.totalSent === 0) {
    return (
      <div className="op-empty-state" style={{ padding: "24px 0" }}>
        <div className="op-empty-state__icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="1.5">
            <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />
          </svg>
        </div>
        <div className="op-empty-state__title">No funnel data yet</div>
        <div className="op-empty-state__description">Campaign metrics will appear here once emails are sent.</div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {steps.map((step, i) => {
        const pct = Math.round((step.value / max) * 100);
        const prevValue = i > 0 ? steps[i - 1].value : null;
        const dropOff =
          prevValue != null && prevValue > 0
            ? Math.round(((prevValue - step.value) / prevValue) * 100)
            : null;

        return (
          <div key={step.key}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 4,
                fontSize: 12,
              }}
            >
              <span style={{ fontWeight: 600, color: "var(--op-text)" }}>{step.label}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {dropOff !== null && dropOff > 0 && (
                  <span style={{ fontSize: 11, color: "var(--op-danger, var(--op-danger))" }}>
                    ↓ {dropOff}% drop-off
                  </span>
                )}
                <span style={{ color: "var(--op-muted)" }}>
                  {step.value.toLocaleString()}{" "}
                  <span style={{ color: "#aaa" }}>({pct}%)</span>
                </span>
              </span>
            </div>
            <div
              style={{
                height: 10,
                background: "var(--op-border)",
                borderRadius: 5,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${pct}%`,
                  background: step.color,
                  borderRadius: 5,
                  transition: "width 0.4s ease",
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
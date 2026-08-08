import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";
import { Check } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ABTestVariant {
  name: string;
  subjectLine?: string;
  contentHtml?: string;
  sentCount: number;
  openRate: number;
  clickRate: number;
}

export interface ABTest {
  id: string;
  status: "running" | "completed" | "cancelled";
  variants: ABTestVariant[];
  splitPct: number;
  winnerMetric: "open_rate" | "click_rate";
  winnerAfterHours: number;
  winnerVariant?: string;
  startedAt?: string;
  completedAt?: string;
}

// ── Statistical significance (two-proportion z-test) ─────────────────────────

function isSignificant(
  countA: number,
  successA: number,
  countB: number,
  successB: number
): boolean {
  if (countA === 0 || countB === 0) return false;
  const p1 = successA / countA;
  const p2 = successB / countB;
  const p = (successA + successB) / (countA + countB);
  const se = Math.sqrt(p * (1 - p) * (1 / countA + 1 / countB));
  if (se === 0) return false;
  const z = Math.abs(p1 - p2) / se;
  return z > 1.96; // 95% confidence
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function getMetricValue(v: ABTestVariant, metric: "open_rate" | "click_rate"): number {
  return metric === "open_rate" ? v.openRate : v.clickRate;
}

function getSuccessCount(v: ABTestVariant, metric: "open_rate" | "click_rate"): number {
  const rate = getMetricValue(v, metric);
  return Math.round(v.sentCount * rate);
}

// ── Progress bar ──────────────────────────────────────────────────────────────

function StatBar({
  label,
  value,
  max,
  color,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
}) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div style={{ marginBottom: 8 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 12,
          marginBottom: 3,
        }}
      >
        <span style={{ color: "var(--op-muted)" }}>{label}</span>
        <strong style={{ color }}>{(value * 100).toFixed(1)}%</strong>
      </div>
      <div
        style={{
          height: 6,
          background: "var(--op-border)",
          borderRadius: 99,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${pct}%`,
            background: color,
            borderRadius: 99,
            transition: "width 0.4s ease",
          }}
        />
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

interface ABTestResultsCardProps {
  test: ABTest;
  campaignId: string;
}

export default function ABTestResultsCard({ test, campaignId }: ABTestResultsCardProps) {
  const qc = useQueryClient();

  const pickWinner = useMutation({
    mutationFn: (variantName: string) =>
      api
        .post(`/api/marketing/campaigns/${campaignId}/ab-test/pick-winner`, { variantName })
        .then((r) => r.data),
    onSuccess: () => {
      toast.success("Winner selected successfully");
      qc.invalidateQueries({ queryKey: ["campaign-ab-test", campaignId] });
    },
    onError: () => toast.error("Failed to pick winner. Please try again."),
  });

  const { variants, winnerMetric, winnerVariant, status } = test;
  const metricLabel = winnerMetric === "open_rate" ? "Open Rate" : "Click Rate";

  // Sort by winner metric descending to find leader
  const sorted = [...variants].sort(
    (a, b) => getMetricValue(b, winnerMetric) - getMetricValue(a, winnerMetric)
  );
  const leader = sorted[0];

  // Max rates for progress bar scaling
  const maxOpenRate = Math.max(...variants.map((v) => v.openRate), 0.001);
  const maxClickRate = Math.max(...variants.map((v) => v.clickRate), 0.001);

  // Check significance between top two variants
  const significant =
    variants.length >= 2 && leader
      ? isSignificant(
          leader.sentCount,
          getSuccessCount(leader, winnerMetric),
          sorted[1]!.sentCount,
          getSuccessCount(sorted[1]!, winnerMetric)
        )
      : false;

  const statusCls =
    status === "running"
      ? "op-badge--info"
      : status === "completed"
      ? "op-badge--success"
      : "op-badge--neutral";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span className={`op-badge ${statusCls}`}>{status}</span>
        <span style={{ fontSize: 12, color: "var(--op-muted)" }}>
          Winner metric: <strong>{metricLabel}</strong>
        </span>
        <span style={{ fontSize: 12, color: "var(--op-muted)" }}>
          Split: <strong>{test.splitPct}%</strong> test
        </span>
        {significant ? (
          <span
            className="op-badge op-badge--success"
            title="The difference between variants is statistically significant (p < 0.05)"
          >
            <Check size={14} /> Significant
          </span>
        ) : (
          <span
            className="op-badge op-badge--neutral"
            title="Not enough data to determine statistical significance"
          >
            Not significant yet
          </span>
        )}
      </div>

      {/* Variant cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${Math.min(variants.length, 3)}, 1fr)`,
          gap: 12,
        }}
      >
        {variants.map((v) => {
          const isWinner = v.name === winnerVariant;
          const isLeader = v.name === leader?.name && !winnerVariant;
          const borderColor = isWinner
            ? "var(--op-success-500, var(--op-badge-green))"
            : isLeader && status === "running"
            ? "var(--op-accent)"
            : "var(--op-border)";

          return (
            <div
              key={v.name}
              className="op-section-card"
              style={{
                padding: 16,
                border: `2px solid ${borderColor}`,
                position: "relative",
              }}
            >
              {/* Variant header */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 10,
                }}
              >
                <span style={{ fontWeight: 700, fontSize: 14 }}>{v.name}</span>
                <div style={{ display: "flex", gap: 6 }}>
                  {isWinner && <span className="op-badge op-badge--success">Winner</span>}
                  {isLeader && status === "running" && (
                    <span className="op-badge op-badge--info">Leading</span>
                  )}
                </div>
              </div>

              {/* Subject line */}
              {v.subjectLine && (
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--op-muted)",
                    fontStyle: "italic",
                    marginBottom: 12,
                    padding: "6px 8px",
                    background: "var(--op-bg)",
                    borderRadius: 4,
                    borderLeft: "3px solid var(--op-border)",
                  }}
                >
                  &quot;{v.subjectLine}&quot;
                </div>
              )}

              {/* Sent count */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 12,
                  marginBottom: 12,
                  paddingBottom: 10,
                  borderBottom: "1px solid var(--op-border)",
                }}
              >
                <span style={{ color: "var(--op-muted)" }}>Sent</span>
                <strong>{v.sentCount.toLocaleString()}</strong>
              </div>

              {/* Stat bars */}
              <StatBar
                label="Open Rate"
                value={v.openRate}
                max={maxOpenRate}
                color="var(--op-success-500, var(--op-badge-green))"
              />
              <StatBar
                label="Click Rate"
                value={v.clickRate}
                max={maxClickRate}
                color="var(--op-accent)"
              />

              {/* Pick winner button */}
              {status === "running" && !winnerVariant && (
                <button
                  className="op-btn op-btn--secondary op-btn--sm"
                  style={{ width: "100%", marginTop: 12 }}
                  onClick={() => pickWinner.mutate(v.name)}
                  disabled={pickWinner.isPending}
                >
                  {pickWinner.isPending ? "Picking…" : "Pick as Winner"}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Test config summary */}
      <div className="op-detail-grid" style={{ fontSize: 13 }}>
        <div className="detail-field">
          <div className="op-detail-grid__label">Auto-pick After</div>
          <div className="op-detail-grid__value">{test.winnerAfterHours}h</div>
        </div>
        <div className="detail-field">
          <div className="op-detail-grid__label">Started</div>
          <div className="op-detail-grid__value">
            {test.startedAt ? new Date(test.startedAt).toLocaleString() : "—"}
          </div>
        </div>
        {test.completedAt && (
          <div className="detail-field">
            <div className="op-detail-grid__label">Completed</div>
            <div className="op-detail-grid__value">{new Date(test.completedAt).toLocaleString()}</div>
          </div>
        )}
        {winnerVariant && (
          <div className="detail-field">
            <div className="op-detail-grid__label">Winner</div>
            <div className="op-detail-grid__value" style={{ color: "var(--op-success-600, var(--op-badge-green))", fontWeight: 700 }}>
              {winnerVariant}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


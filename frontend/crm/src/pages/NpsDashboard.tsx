import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCrmNpsSummary, useSendCrmNpsSurvey } from "../hooks";

// ── Types ──────────────────────────────────────────────────────────────────────

interface NpsTrend {
  month: string;
  npsScore: number;
}

interface NpsSummary {
  totalSent: number;
  totalResponded: number;
  promoters: number;
  passives: number;
  detractors: number;
  npsScore: number;
  responseRate: number;
  trend: NpsTrend[];
}

interface SendSurveyPayload {
  accountId: string;
  contactId?: string;
  triggerEvent?: string;
}

// ── NPS Score color helper ─────────────────────────────────────────────────────

function npsColor(score: number): string {
  if (score >= 50) return "var(--op-success)";   // green
  if (score >= 0)  return "var(--op-badge-amber)";   // yellow/amber
  return "var(--op-danger)";                        // red
}

function npsBgColor(score: number): string {
  if (score >= 50) return "var(--op-success-bg)";
  if (score >= 0)  return "var(--op-warning-bg)";
  return "var(--op-danger-bg)";
}

// ── SVG Trend Chart ────────────────────────────────────────────────────────────

function NpsTrendChart({ trend }: { trend: NpsTrend[] }) {
  const WIDTH = 400;
  const HEIGHT = 150;
  const PADDING = { top: 16, right: 16, bottom: 32, left: 40 };

  const chartW = WIDTH - PADDING.left - PADDING.right;
  const chartH = HEIGHT - PADDING.top - PADDING.bottom;

  if (!trend || trend.length === 0) {
    return (
      <div style={{ width: WIDTH, height: HEIGHT, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--op-muted)", fontSize: "0.875rem" }}>
        No trend data available
      </div>
    );
  }

  const minScore = Math.min(-10, ...trend.map(t => t.npsScore));
  const maxScore = Math.max(10, ...trend.map(t => t.npsScore));
  const range = maxScore - minScore || 1;

  const barWidth = Math.floor(chartW / trend.length) - 4;

  function yPos(score: number): number {
    return PADDING.top + chartH - ((score - minScore) / range) * chartH;
  }

  const zeroY = yPos(0);

  return (
    <svg width={WIDTH} height={HEIGHT} style={{ overflow: "visible" }}>
      {/* Zero line */}
      <line
        x1={PADDING.left}
        y1={zeroY}
        x2={PADDING.left + chartW}
        y2={zeroY}
        stroke="var(--op-border-light)"
        strokeWidth={1}
        strokeDasharray="4 2"
      />

      {/* Y-axis labels */}
      {[minScore, 0, maxScore].map((val, i) => (
        <text
          key={i}
          x={PADDING.left - 6}
          y={yPos(val) + 4}
          textAnchor="end"
          fontSize={10}
          fill="var(--op-muted)"
        >
          {val}
        </text>
      ))}

      {/* Bars */}
      {trend.map((t, i) => {
        const x = PADDING.left + i * (chartW / trend.length) + 2;
        const barY = t.npsScore >= 0 ? yPos(t.npsScore) : zeroY;
        const barH = Math.abs(yPos(t.npsScore) - zeroY);
        const color = npsColor(t.npsScore);

        return (
          <g key={i}>
            <rect
              x={x}
              y={barY}
              width={barWidth}
              height={Math.max(barH, 2)}
              fill={color}
              rx={2}
              opacity={0.85}
            />
            {/* Score label on bar */}
            <text
              x={x + barWidth / 2}
              y={barY - 4}
              textAnchor="middle"
              fontSize={9}
              fill={color}
              fontWeight="600"
            >
              {t.npsScore}
            </text>
            {/* Month label */}
            <text
              x={x + barWidth / 2}
              y={HEIGHT - 4}
              textAnchor="middle"
              fontSize={9}
              fill="var(--op-muted)"
            >
              {t.month}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ── Send Survey Modal ──────────────────────────────────────────────────────────

interface SendSurveyModalProps {
  onClose: () => void;
  onSend: (payload: SendSurveyPayload) => void;
  isPending: boolean;
}

function SendSurveyModal({ onClose, onSend, isPending }: SendSurveyModalProps) {
  const { t } = useTranslation();
  const [accountId, setAccountId] = useState("");
  const [contactId, setContactId] = useState("");
  const [triggerEvent, setTriggerEvent] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!accountId.trim()) return;
    onSend({
      accountId: accountId.trim(),
      contactId: contactId.trim() || undefined,
      triggerEvent: triggerEvent.trim() || undefined,
    });
  }

  return (
    <div className="op-overlay" onClick={onClose}>
      <div
        className="op-section-card"
        style={{ maxWidth: 480, width: "100%" }}
        onClick={e => e.stopPropagation()}
      >
        <div className="op-section-card__header">
          <h2>Send NPS Survey</h2>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>{t("actions.close", "Close")}</button>
        </div>

        <form onSubmit={handleSubmit} className="op-section-card__body">
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem", marginBottom: "1.5rem" }}>
            <div className="op-form-field" style={{ margin: 0 }}>
              <label className="op-form-field__label">Account ID *</label>
              <input
                className="op-input"
                value={accountId}
                onChange={e => setAccountId(e.target.value)}
                placeholder="e.g. acc_123"
                required
              />
            </div>
            <div className="op-form-field" style={{ margin: 0 }}>
              <label className="op-form-field__label">Contact ID (optional)</label>
              <input
                className="op-input"
                value={contactId}
                onChange={e => setContactId(e.target.value)}
                placeholder="e.g. con_456"
              />
            </div>
            <div className="op-form-field" style={{ margin: 0 }}>
              <label className="op-form-field__label">Trigger Event (optional)</label>
              <input
                className="op-input"
                value={triggerEvent}
                onChange={e => setTriggerEvent(e.target.value)}
                placeholder="e.g. post_onboarding"
              />
            </div>
          </div>

          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
              {isPending ? "Sending…" : "Send Survey"}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function NpsDashboard() {
  const { t } = useTranslation();
  const [showSendModal, setShowSendModal] = useState(false);

  const { data: summary, isLoading, isError } = useCrmNpsSummary();
  const sendMutation = useSendCrmNpsSurvey();
  const summaryData = summary as NpsSummary | undefined;

  const scoreColor = summaryData ? npsColor(summaryData.npsScore) : "var(--op-muted)";
  const scoreBg = summaryData ? npsBgColor(summaryData.npsScore) : "var(--op-bg)";

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("crm.npsDashboard")}</h1>
          <p className="op-page-subtitle">
            Track customer satisfaction and Net Promoter Score trends
          </p>
        </div>
        <div className="op-header-actions">
          <button
            className="op-btn op-btn--primary"
            onClick={() => setShowSendModal(true)}
          >
            {t("actions.send")}
          </button>
        </div>
      </div>

      {isLoading && (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      )}

      {isError && (
        <div className="op-empty-state">
          <p>Failed to load NPS data. Please try again.</p>
        </div>
      )}

      {summaryData && (
        <>
          {/* Stat cards */}
          <div className="op-stats-grid">
            {/* NPS Score — prominent */}
            <div className="op-stat-card" style={{ background: scoreBg, border: `1px solid ${scoreColor}30` }}>
              <div className="stat-icon" style={{ background: `${scoreColor}20` }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={scoreColor} strokeWidth="2">
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                </svg>
              </div>
              <div>
                <div className="op-stat-card__label">NPS Score</div>
                <div
                  className="op-stat-card__value"
                  style={{ color: scoreColor, fontSize: "2rem", fontWeight: 700, lineHeight: 1 }}
                >
                  {summaryData.npsScore > 0 ? `+${summaryData.npsScore}` : summaryData.npsScore}
                </div>
              </div>
            </div>

            {/* Total Sent */}
            <div className="op-stat-card">
              <div className="stat-icon" style={{ background: "var(--op-accent-lt)" }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
                  <line x1="22" y1="2" x2="11" y2="13"/>
                  <polygon points="22 2 15 22 11 13 2 9 22 2"/>
                </svg>
              </div>
              <div>
                <div className="op-stat-card__label">Total Sent</div>
                <div className="op-stat-card__value">{(summaryData.totalSent ?? 0).toLocaleString()}</div>
              </div>
            </div>

            {/* Response Rate */}
            <div className="op-stat-card">
              <div className="stat-icon" style={{ background: "var(--op-success-bg)" }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
                </svg>
              </div>
              <div>
                <div className="op-stat-card__label">Response Rate</div>
                <div className="op-stat-card__value">{(summaryData.responseRate ?? 0).toFixed(1)}%</div>
              </div>
            </div>

            {/* Promoters */}
            <div className="op-stat-card">
              <div className="stat-icon" style={{ background: "var(--op-success-bg)" }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2">
                  <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z"/>
                  <path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/>
                </svg>
              </div>
              <div>
                <div className="op-stat-card__label">Promoters</div>
                <div className="op-stat-card__value" style={{ color: "var(--op-success)" }}>{summaryData.promoters}</div>
              </div>
            </div>

            {/* Passives */}
            <div className="op-stat-card">
              <div className="stat-icon" style={{ background: "var(--op-warning-bg)" }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-badge-amber)" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/>
                  <line x1="8" y1="15" x2="16" y2="15"/>
                  <line x1="9" y1="9" x2="9.01" y2="9"/>
                  <line x1="15" y1="9" x2="15.01" y2="9"/>
                </svg>
              </div>
              <div>
                <div className="op-stat-card__label">Passives</div>
                <div className="op-stat-card__value" style={{ color: "var(--op-badge-amber)" }}>{summaryData.passives}</div>
              </div>
            </div>

            {/* Detractors */}
            <div className="op-stat-card">
              <div className="stat-icon" style={{ background: "var(--op-danger-bg)" }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-danger)" strokeWidth="2">
                  <path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3H10z"/>
                  <path d="M17 2h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"/>
                </svg>
              </div>
              <div>
                <div className="op-stat-card__label">Detractors</div>
                <div className="op-stat-card__value" style={{ color: "var(--op-danger)" }}>{summaryData.detractors}</div>
              </div>
            </div>
          </div>

          {/* Trend chart */}
          {summaryData.trend && summaryData.trend.length > 0 && (
            <div className="op-stat-card" style={{ marginTop: "var(--space-6)", flexDirection: "column", alignItems: "flex-start", gap: "var(--space-4)" }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: "var(--text-sm)", marginBottom: "var(--space-1)" }}>
                  NPS Score Trend
                </div>
                <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
                  Last {summaryData.trend.length} months
                </div>
              </div>
              <NpsTrendChart trend={summaryData.trend} />
            </div>
          )}

          {/* Breakdown bar */}
          {summaryData.totalResponded > 0 && (
            <div className="op-stat-card" style={{ marginTop: "var(--space-4)", flexDirection: "column", alignItems: "flex-start", gap: "var(--space-3)" }}>
              <div style={{ fontWeight: 600, fontSize: "var(--text-sm)" }}>Response Breakdown</div>
              <div style={{ width: "100%", display: "flex", height: "1.25rem", borderRadius: "var(--radius-md)", overflow: "hidden" }}>
                <div
                  style={{
                    width: `${(summaryData.promoters / summaryData.totalResponded) * 100}%`,
                    background: "var(--op-success)",
                    transition: "width 0.3s",
                  }}
                  title={`Promoters: ${summaryData.promoters}`}
                />
                <div
                  style={{
                    width: `${(summaryData.passives / summaryData.totalResponded) * 100}%`,
                    background: "var(--op-warning)",
                    transition: "width 0.3s",
                  }}
                  title={`Passives: ${summaryData.passives}`}
                />
                <div
                  style={{
                    width: `${(summaryData.detractors / summaryData.totalResponded) * 100}%`,
                    background: "var(--op-danger)",
                    transition: "width 0.3s",
                  }}
                  title={`Detractors: ${summaryData.detractors}`}
                />
              </div>
              <div style={{ display: "flex", gap: "var(--space-6)", fontSize: "var(--text-xs)", flexWrap: "wrap" }}>
                <span style={{ color: "var(--op-success)" }}>● Promoters ({((summaryData.promoters / summaryData.totalResponded) * 100).toFixed(0)}%)</span>
                <span style={{ color: "var(--op-badge-amber)" }}>● Passives ({((summaryData.passives / summaryData.totalResponded) * 100).toFixed(0)}%)</span>
                <span style={{ color: "var(--op-danger)" }}>● Detractors ({((summaryData.detractors / summaryData.totalResponded) * 100).toFixed(0)}%)</span>
              </div>
            </div>
          )}
        </>
      )}

      {showSendModal && (
        <SendSurveyModal
          onClose={() => setShowSendModal(false)}
          onSend={payload => sendMutation.mutate(payload as unknown as Record<string, unknown>)}
          isPending={sendMutation.isPending}
        />
      )}
    </div>
  );
}


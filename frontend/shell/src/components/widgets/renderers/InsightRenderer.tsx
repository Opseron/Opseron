/**
 * InsightRenderer — Elite decision engine widget.
 *
 * Visual hierarchy (strict — no equal weight):
 *
 * ┌─────────────────────────────────────────────────────┐
 * │  [STATUS PILL]                    [confidence · age] │  ← trust signal
 * │  ─────────────────────────────────────────────────  │
 * │  BIG NUMBER  ↑+8.2%    [sparkline w/ anomaly]       │  ← headline
 * │  "Conversion dropped 3.1% and is below target (15%)"│  ← narrative sentence
 * │  ─────────────────────────────────────────────────  │
 * │  WHY (top 2 drivers, impact on KPI)                 │  ← causal
 * │  Ads traffic    ████░░  −2.1% impact                │
 * │  Response time  ██░░░░  −0.8% impact                │
 * │  ─────────────────────────────────────────────────  │
 * │  • John Doe  "No contact in 48h"  [Assign now]      │  ← intelligent items
 * │  • ACME Corp "Score 82, unrouted" [Route]           │
 * │  + 5 more                                           │
 * │  ─────────────────────────────────────────────────  │
 * │  [Assign 8 uncontacted leads]  [Fix routing rules]  │  ← contextual actions
 * └─────────────────────────────────────────────────────┘
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";

// ── Types ─────────────────────────────────────────────────────────────────────

export type InsightStatus = "good" | "warning" | "critical" | "neutral";
export type InsightConfidence = "high" | "medium" | "low";

export interface InsightMetric {
  value: string | number;
  unit?: string;
  trend?: number;           // % change vs last period
  targetLabel?: string;
  previousLabel?: string;
  status: InsightStatus;
  statusLabel?: string;
}

export interface InsightDriver {
  label: string;
  impact: number;           // contribution to KPI delta (e.g. −2.1 means −2.1% on the metric)
  confidence?: InsightConfidence;
  detail?: string;
}

export interface InsightAction {
  label: string;            // data-driven: "Assign 8 uncontacted leads"
  href?: string;
  variant?: "primary" | "secondary" | "danger";
}

export interface InsightItem {
  id?: string;
  title: string;
  subtitle?: string;
  reason?: string;          // why this item is shown: "No contact in 48h"
  badge?: string;
  badgeStatus?: InsightStatus;
  href?: string;
  action?: InsightAction;
}

export interface InsightTrendPoint {
  label: string;
  value: number;
}

export interface InsightTrendMeta {
  anomaly?: boolean;        // flag an anomalous point
  anomalyLabel?: string;    // "Spike on Apr 12"
  changePoint?: string;     // "Drop started here"
  changePointIndex?: number;// index in trend array where change started
}

export interface InsightData {
  // The question drives data selection — NOT shown on screen
  question: string;

  // Narrative sentence — shown directly under the value
  insightSummary?: string;

  metric: InsightMetric;

  // Trust signal
  confidence?: InsightConfidence;
  dataFreshness?: string;   // "Updated 2 min ago"

  // Causal drivers — impact on KPI, ranked by magnitude
  drivers?: InsightDriver[];
  driversLabel?: string;

  // Trend with anomaly detection
  trend?: InsightTrendPoint[];
  trendMeta?: InsightTrendMeta;

  // Intelligent items — each has a reason
  items?: InsightItem[];
  itemsLabel?: string;
  itemsLimit?: number;

  // Contextual actions — data-driven labels
  actions?: InsightAction[];

  // Secondary metric
  secondary?: {
    label: string;
    value: string | number;
    status?: InsightStatus;
  };

  accentColor?: string;
}

// ── Sparkline stroke & secondary accents (text/bgs use semantic CSS classes) ─
const STATUS_DOT: Record<InsightStatus, string> = {
  good: "var(--op-success)",
  warning: "var(--op-warning)",
  critical: "var(--op-danger)",
  neutral: "var(--op-gray-400)" };

/** Row/badge chrome that still relies on tonal fills (readable in dark mode). */
const S: Record<InsightStatus, { text: string; bg: string; border: string; dot: string }> = {
  good:     { text: "var(--op-badge-green)", bg: "rgba(34,197,94,0.09)", border: "rgba(34,197,94,0.25)", dot: STATUS_DOT.good },
  warning:  { text: "var(--op-badge-amber)", bg: "rgba(245,158,11,0.1)", border: "rgba(245,158,11,0.28)", dot: STATUS_DOT.warning },
  critical: { text: "var(--op-badge-red)", bg: "rgba(239,68,68,0.09)", border: "rgba(239,68,68,0.28)", dot: STATUS_DOT.critical },
  neutral:  { text: "var(--op-gray-700)", bg: "var(--op-bg, var(--op-gray-50))", border: "var(--op-border, var(--op-gray-200))", dot: STATUS_DOT.neutral } };

const CONF_COLOR: Record<InsightConfidence, string> = {
  high:   "var(--op-success)",
  medium: "var(--op-warning)",
  low:    "var(--op-danger)" };

// ── Sparkline with anomaly annotation ────────────────────────────────────────
function Sparkline({
  points, color, meta }: {
  points: InsightTrendPoint[];
  color: string;
  meta?: InsightTrendMeta;
}) {
  if (points.length < 2) return null;
  const W = 80, H = 30;
  const vals = points.map(p => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const range = max - min || 1;
  const xs = points.map((_, i) => (i / (points.length - 1)) * W);
  const ys = points.map(v => H - ((v.value - min) / range) * (H - 6) - 3);
  const line = xs.map((x, i) => `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${ys[i]!.toFixed(1)}`).join(" ");
  const fill = `${line} L ${W} ${H} L 0 ${H} Z`;

  // Anomaly: find the max deviation point
  const anomalyIdx = meta?.anomaly
    ? vals.reduce((maxI, v, i, arr) => Math.abs(v - arr[maxI]!) < Math.abs(v - arr[i - 1 < 0 ? 0 : i - 1]!) ? i : maxI, 0)
    : -1;

  // Change point
  const cpIdx = meta?.changePointIndex ?? -1;

  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ overflow: "visible", flexShrink: 0 }}>
      <defs>
        <linearGradient id={`sg-${color.replace(/[^a-z0-9]/gi, "")}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.2" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={fill} fill={`url(#sg-${color.replace(/[^a-z0-9]/gi, "")})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* Change point vertical line */}
      {cpIdx >= 0 && cpIdx < points.length && (
        <line
          x1={xs[cpIdx]!} y1={0} x2={xs[cpIdx]!} y2={H}
          stroke="var(--op-warning)" strokeWidth="1" strokeDasharray="2,2" opacity="0.7"
        />
      )}

      {/* Anomaly spike dot */}
      {anomalyIdx >= 0 && anomalyIdx < points.length && (
        <circle
          cx={xs[anomalyIdx]!} cy={ys[anomalyIdx]!} r="3.5"
          fill="var(--op-danger)" stroke="white" strokeWidth="1.5"
        />
      )}

      {/* Last point */}
      <circle cx={xs[xs.length - 1]!} cy={ys[ys.length - 1]!} r="2.5" fill={color} />
    </svg>
  );
}

// ── Driver impact bar ─────────────────────────────────────────────────────────
function DriverBar({ driver, maxAbs }: { driver: InsightDriver; maxAbs: number }) {
  const { t } = useTranslation("widgets");
  const isNeg = driver.impact < 0;
  const pct = Math.min(Math.abs(driver.impact) / maxAbs, 1) * 100;
  const barColor = isNeg ? "var(--op-danger)" : "var(--op-success)";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
      <span style={{
        fontSize: 10, color: "var(--op-muted, var(--op-muted))",
        width: 88, flexShrink: 0,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {driver.label}
      </span>
      <div style={{ flex: 1, height: 4, borderRadius: 999, background: "var(--op-bg, var(--op-gray-100))", overflow: "hidden" }}>
        <div style={{
          height: "100%", width: `${pct}%`,
          background: barColor, borderRadius: 999,
          transition: "width 0.5s ease" }} />
      </div>
      <span style={{
        fontSize: 10, fontWeight: 700, flexShrink: 0, width: 40, textAlign: "right",
        color: barColor }}>
        {isNeg ? "" : "+"}{driver.impact.toFixed(1)}%
      </span>
      {driver.confidence && driver.confidence !== "high" && (
        <span
          title={t("insight.confidence." + driver.confidence, driver.confidence.charAt(0).toUpperCase() + " confidence")}
          style={{
            width: 6, height: 6, borderRadius: "50%", flexShrink: 0,
            background: CONF_COLOR[driver.confidence] }}
        />
      )}
    </div>
  );
}

// ── Action button ─────────────────────────────────────────────────────────────
function ActionBtn({ action, small }: { action: InsightAction; small?: boolean }) {
  const isPrimary = action.variant === "primary";
  const isDanger  = action.variant === "danger";
  const bg    = isPrimary ? "var(--op-accent, var(--op-accent))" : isDanger ? "rgba(239,68,68,0.1)" : "transparent";
  const color = isPrimary ? "#fff"    : isDanger ? "var(--op-badge-red)" : "var(--op-text, var(--op-secondary))";
  const border = isPrimary ? "var(--op-accent, var(--op-accent))" : isDanger ? "rgba(239,68,68,0.35)" : "var(--op-border, var(--op-gray-200))";
  return (
    <a
      href={action.href ?? "#"}
      onClick={e => { if (!action.href) e.preventDefault(); }}
      style={{
        display: "inline-flex", alignItems: "center",
        padding: small ? "3px 8px" : "5px 12px",
        borderRadius: 6,
        fontSize: small ? 10 : 11, fontWeight: 600,
        background: bg, color, border: `1px solid ${border}`,
        textDecoration: "none", cursor: "pointer",
        transition: "opacity 0.1s",
        whiteSpace: "nowrap" }}
      onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.opacity = "0.8"; }}
      onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.opacity = "1"; }}
    >
      {action.label}
    </a>
  );
}

// ── Divider ───────────────────────────────────────────────────────────────────
function Divider() {
  return <div style={{ height: 1, background: "var(--op-border, var(--op-gray-100))", flexShrink: 0, margin: "5px 0" }} />;
}

// ── Main ──────────────────────────────────────────────────────────────────────
export function InsightRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t } = useTranslation("widgets");
  const d = data as InsightData | undefined;
  const [itemsExpanded, setItemsExpanded] = useState(false);

  if (isLoading || !d) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%" }}>
        <div style={{ height: 12, width: "35%", borderRadius: 4, background: "var(--op-gray-100)" }} />
        <div style={{ height: 38, width: "60%", borderRadius: 6, background: "var(--op-gray-100)" }} />
        <div style={{ height: 10, width: "85%", borderRadius: 4, background: "var(--op-gray-100)" }} />
        <div style={{ flex: 1, borderRadius: 8, background: "var(--op-gray-100)" }} />
      </div>
    );
  }

  const { metric, drivers, trend, trendMeta, items, actions, secondary, accentColor, confidence, dataFreshness, insightSummary } = d;
  const accent = accentColor ?? "var(--op-accent)";
  const st = S[metric.status];
  const trendUp = (metric.trend ?? 0) >= 0;
  const itemsLimit = d.itemsLimit ?? 3;
  const visibleItems = itemsExpanded ? (items ?? []) : (items ?? []).slice(0, itemsLimit);
  const hasMore = (items?.length ?? 0) > itemsLimit;

  // Top 2 drivers only, sorted by absolute impact
  const topDrivers = (drivers ?? [])
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
    .slice(0, 2);
  const maxDriverAbs = Math.max(...topDrivers.map(d => Math.abs(d.impact)), 1);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 0, overflow: "hidden" }}>

          {/* ── ZONE 1: Trust signal (top-right, subtle) ────────────────────── */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0, marginBottom: 4, borderLeft: `3px solid ${st.dot}`, paddingLeft: 6 }}>
        {/* Status pill */}
        <span className={`insight-pill insight-pill--${metric.status}`}>
          <span style={{ width: 5, height: 5, borderRadius: "50%", background: STATUS_DOT[metric.status] }} />
          {t(`insight.status.${metric.status}`, metric.statusLabel ?? metric.status)}
        </span>

        {/* Confidence + freshness */}
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {confidence && (
            <span style={{
              fontSize: 9, color: CONF_COLOR[confidence],
              display: "flex", alignItems: "center", gap: 3 }}>
              <span style={{ width: 5, height: 5, borderRadius: "50%", background: CONF_COLOR[confidence] }} />
              {t(`insight.confidence.${confidence}`, `${confidence} confidence`)}
            </span>
          )}
          {dataFreshness && (
            <span style={{ fontSize: 9, color: "var(--op-muted, var(--op-gray-400))" }}>{t("insight.dataFreshness", dataFreshness)}</span>
          )}
        </div>
      </div>

      {/* ── ZONE 2: Headline — value + trend + sparkline ────────────────── */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, flexShrink: 0 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Big number + trend */}
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
            <span
              className={`insight-kpi-num insight-kpi-num--${metric.status}`}
              style={{
              fontSize: "clamp(24px, 3vw, 36px)",
              fontWeight: 800,
              letterSpacing: "-0.04em",
              fontVariantNumeric: "tabular-nums",
              lineHeight: 1 }}
            >
              {metric.value}{metric.unit}
            </span>

            {metric.trend != null && (
              <span className={trendUp ? "insight-trend-pill insight-trend-pill--up" : "insight-trend-pill insight-trend-pill--down"}>
                <svg width="8" height="8" viewBox="0 0 10 10" fill="none" aria-hidden>
                  {trendUp
                    ? <path d="M5 8V2M2 5l3-3 3 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    : <path d="M5 2v6M2 5l3 3 3-3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  }
                </svg>
                {trendUp ? "+" : ""}{metric.trend}%
              </span>
            )}
          </div>

          {/* ── NARRATIVE SENTENCE — eliminates interpretation ── */}
          {insightSummary && (
            <p style={{
              margin: "5px 0 0",
              fontSize: 11,
              color: "var(--op-text, inherit)",
              fontWeight: 500,
              lineHeight: 1.4,
              fontStyle: "italic" }}>
              {insightSummary}
            </p>
          )}

          {/* Context line (target + previous) */}
          {(metric.targetLabel || metric.previousLabel) && (
            <div style={{ display: "flex", gap: 6, marginTop: insightSummary ? 3 : 4, flexWrap: "wrap" }}>
              {metric.targetLabel && (
                <span style={{ fontSize: 10, color: "var(--op-muted, var(--op-gray-400))" }}>{t("insight.targetLabel", metric.targetLabel)}</span>
              )}
              {metric.previousLabel && (
                <span style={{ fontSize: 10, color: "var(--op-muted, var(--op-gray-400))" }}>· {t("insight.previousLabel", metric.previousLabel)}</span>
              )}
            </div>
          )}
        </div>

        {/* Sparkline with anomaly */}
        {trend && trend.length > 1 && (
          <div style={{ flexShrink: 0, paddingTop: 2 }}>
            <Sparkline points={trend} color={STATUS_DOT[metric.status]} meta={trendMeta} />
            {trendMeta?.anomalyLabel && (
              <div style={{ fontSize: 8, color: "var(--op-danger)", textAlign: "right", marginTop: 1 }}>
                {trendMeta.anomalyLabel}
              </div>
            )}
            {trendMeta?.changePoint && (
              <div style={{ fontSize: 8, color: "var(--op-warning)", textAlign: "right", marginTop: 1 }}>
                {trendMeta.changePoint}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Secondary metric */}
      {secondary && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 4, flexShrink: 0 }}>
          <span style={{ fontSize: 10, color: "var(--op-muted, var(--op-muted))" }}>{secondary.label}</span>
          <span style={{
            fontSize: 11, fontWeight: 700,
            color: secondary.status ? S[secondary.status].text : "var(--op-text, var(--op-text))" }}>
            {secondary.value}
          </span>
        </div>
      )}

      {/* ── ZONE 3: Causal drivers (top 2, impact on KPI) ───────────────── */}
      {topDrivers.length > 0 && (
        <>
          <Divider />
          <div style={{ flexShrink: 0 }}>
            <div style={{ fontSize: 9, fontWeight: 700, color: "var(--op-muted, var(--op-gray-400))", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 5 }}>
              {d.driversLabel ?? t("insight.impactDrivers", "Impact drivers")}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {topDrivers.map((driver, i) => (
                <DriverBar key={i} driver={driver} maxAbs={maxDriverAbs} />
              ))}
            </div>
          </div>
        </>
      )}

      {/* ── ZONE 4: Intelligent items (with reason) ─────────────────────── */}
      {items && items.length > 0 && (
        <>
          <Divider />
          <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4, flexShrink: 0 }}>
              <span style={{ fontSize: 9, fontWeight: 700, color: "var(--op-muted, var(--op-gray-400))", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                {d.itemsLabel ?? t("insight.needsAttention", "Needs attention")}
              </span>
              <span style={{
                fontSize: 9, fontWeight: 700,
                background: `${accent}18`, color: accent,
                borderRadius: 999, padding: "1px 6px" }}>
                {items.length}
              </span>
            </div>

            <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column", gap: 2 }}>
              {visibleItems.map((item, i) => {
                const itemSt = item.badgeStatus ? S[item.badgeStatus] : null;
                const row = (
                  <div key={i} style={{
                    display: "flex", alignItems: "flex-start", gap: 6,
                    padding: "4px 5px", borderRadius: 6,
                    cursor: item.href ? "pointer" : "default",
                    transition: "background 0.1s" }}
                    onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.background = "var(--op-bg, var(--op-bg))"; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.background = "transparent"; }}
                  >
                    {/* Status dot */}
                    {item.badgeStatus && (
                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: itemSt?.dot ?? "var(--op-gray-400)", flexShrink: 0, marginTop: 3 }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "var(--op-text, var(--op-text))", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {item.title}
                      </div>
                      {/* Reason — why this item is shown */}
                      {item.reason && (
                        <div style={{ fontSize: 9, color: itemSt?.text ?? "var(--op-muted, var(--op-gray-400))", fontWeight: 600, marginTop: 1 }}>
                          {item.reason}
                        </div>
                      )}
                      {item.subtitle && !item.reason && (
                        <div style={{ fontSize: 9, color: "var(--op-muted, var(--op-muted))", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                      {item.badge && !item.action && (
                        <span style={{
                          fontSize: 9, fontWeight: 700,
                          color: itemSt?.text ?? "var(--op-gray-500)",
                          background: itemSt?.bg ?? "var(--op-gray-100)",
                          padding: "1px 5px", borderRadius: 999 }}>
                          {item.badge}
                        </span>
                      )}
                      {item.action && <ActionBtn action={item.action} small />}
                    </div>
                  </div>
                );
                return item.href && !item.action ? (
                  <a key={i} href={item.href} style={{ textDecoration: "none", display: "block" }}>{row}</a>
                ) : row;
              })}

              {hasMore && !itemsExpanded && (
                <button type="button" onClick={() => setItemsExpanded(true)} style={{
                  fontSize: 10, fontWeight: 600, color: accent,
                  background: "transparent", border: "none", cursor: "pointer",
                  padding: "2px 5px", textAlign: "left", fontFamily: "inherit" }}>
                  {t("insight.more", "+{{count}} more", { count: (items?.length ?? 0) - itemsLimit })}
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* ── ZONE 5: Contextual actions (data-driven labels) ──────────────── */}
      {actions && actions.length > 0 && (
        <>
          <Divider />
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", flexShrink: 0 }}>
            {actions.map((action, i) => <ActionBtn key={i} action={action} />)}
          </div>
        </>
      )}
    </div>
  );
}
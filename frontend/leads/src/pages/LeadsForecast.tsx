import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { customFetch } from "@workspace/api-client-react";

// ── Types ─────────────────────────────────────────────────────────────────────
type ForecastCategory = "pipeline" | "best_case" | "commit" | "closed_won";
type RollingWindow = "3m" | "6m";

interface ForecastMonth {
  month: string;
  totalValue: number;
  weightedValue: number;
  count: number;
  pipeline: number;
  bestCase: number;
  commit: number;
  closedWon: number;
  quota: number;
}

interface TrendWeek {
  week: string;
  pipeline: number;
  commit: number;
}

interface Opportunity {
  id: string;
  name: string;
  amount: number;
  forecastCategory: ForecastCategory;
  forecastOverride?: ForecastCategory | null;
  forecastOverrideNote?: string | null;
  forecastOverrideBy?: string | null;
  closeDate?: string;
  stage?: string;
  rep?: string;
}

interface RepQuotaRow {
  repId: string;
  rep: string;
  pipeline: number;
  bestCase: number;
  commit: number;
  closedWon: number;
  quota: number;
  opportunities: Opportunity[];
}

interface ForecastData {
  months: ForecastMonth[];
  trendWeeks: TrendWeek[];
  quotaRows: RepQuotaRow[];
  totals: { pipeline: number; bestCase: number; commit: number; closedWon: number; quota: number };
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmt(v: number) {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
  return `$${v.toLocaleString()}`;
}

function formatMonth(month: string) {
  const [year, m] = month.split("-");
  const date = new Date(Number(year), Number(m) - 1, 1);
  return date.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
}

function attainmentColor(pct: number) {
  if (pct >= 100) return "var(--op-success)";
  if (pct >= 75) return "var(--op-warning)";
  return "var(--op-danger)";
}

const CATEGORY_LABELS: Record<ForecastCategory, string> = {
  pipeline: "Pipeline",
  best_case: "Best Case",
  commit: "Commit",
  closed_won: "Closed Won",
};

const CATEGORY_COLORS: Record<ForecastCategory, string> = {
  pipeline: "var(--op-info)",
  best_case: "var(--op-chart-3)",
  commit: "var(--op-warning)",
  closed_won: "var(--op-success)",
};

// ── Trend Chart ───────────────────────────────────────────────────────────────
function TrendChart({ weeks, tPipeline, tCommit, tNoData }: { weeks: TrendWeek[]; tPipeline: string; tCommit: string; tNoData: string }) {
  if (!weeks || weeks.length === 0) {
    return (
      <div style={{ height: 160, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--op-muted)", fontSize: "var(--text-sm)" }}>
        {tNoData}
      </div>
    );
  }

  const maxVal = Math.max(...weeks.map(w => Math.max(w.pipeline, w.commit)), 1);
  const chartH = 140;
  const chartW = Math.max(400, weeks.length * 60);
  const barW = 16;
  const gap = Math.floor((chartW - 40) / weeks.length);

  return (
    <div style={{ overflowX: "auto" }}>
      <div style={{ display: "flex", gap: "var(--space-4)", marginBottom: "var(--space-3)", fontSize: "var(--text-xs)" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--op-info)", display: "inline-block" }} />
          {tPipeline}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--op-warning)", display: "inline-block" }} />
          {tCommit}
        </span>
      </div>
      <svg width={chartW} height={chartH + 36} style={{ display: "block" }}>
        {[0, 0.5, 1].map(p => {
          const y = chartH - p * chartH;
          return (
            <g key={p}>
              <line x1={32} y1={y} x2={chartW} y2={y} stroke="var(--op-border)" strokeDasharray="3 3" />
              <text x={28} y={y + 4} textAnchor="end" fontSize={9} fill="var(--op-muted)">{fmt(maxVal * p)}</text>
            </g>
          );
        })}
        {weeks.map((w, i) => {
          const x = 40 + i * gap;
          const pipeH = Math.max(2, (w.pipeline / maxVal) * chartH);
          const commitH = Math.max(2, (w.commit / maxVal) * chartH);
          const label = w.week.replace(/^\d{4}-/, "");
          return (
            <g key={w.week}>
              <rect x={x} y={chartH - pipeH} width={barW} height={pipeH} fill="var(--op-info)" rx={2} opacity={0.8} />
              <rect x={x + barW + 2} y={chartH - commitH} width={barW} height={commitH} fill="var(--op-warning)" rx={2} opacity={0.8} />
              <text x={x + barW} y={chartH + 16} textAnchor="middle" fontSize={9} fill="var(--op-muted)">{label}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ── Forecast Bar Chart ────────────────────────────────────────────────────────
function ForecastBarChart({ months, tPipelineValue, tWeightedForecast, tQuota, tNoData }: {
  months: ForecastMonth[];
  tPipelineValue: string;
  tWeightedForecast: string;
  tQuota: string;
  tNoData: string;
}) {
  if (months.length === 0) {
    return (
      <div style={{ height: 220, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--op-muted)" }}>
        {tNoData}
      </div>
    );
  }

  const maxVal = Math.max(...months.map(m => m.totalValue), 1);
  const barW = Math.max(18, Math.min(44, Math.floor(520 / months.length / 2) - 4));
  const chartH = 180;
  const chartW = months.length * (barW * 2 + 12) + 40;

  return (
    <div style={{ overflowX: "auto" }}>
      <div style={{ display: "flex", gap: "var(--space-4)", marginBottom: "var(--space-3)", fontSize: "var(--text-xs)" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 12, height: 12, borderRadius: 2, background: "var(--op-info)", display: "inline-block" }} />
          {tPipelineValue}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 12, height: 12, borderRadius: 2, background: "var(--op-success)", display: "inline-block" }} />
          {tWeightedForecast}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 12, height: 12, borderRadius: 2, background: "var(--op-border-light)", border: "1px dashed var(--op-gray-400)", display: "inline-block" }} />
          {tQuota}
        </span>
      </div>
      <svg width={chartW} height={chartH + 40} style={{ display: "block" }}>
        {[0, 0.25, 0.5, 0.75, 1].map(pct => {
          const y = chartH - pct * chartH;
          return (
            <g key={pct}>
              <line x1={32} y1={y} x2={chartW} y2={y} stroke="var(--op-border)" strokeDasharray="3 3" />
              <text x={28} y={y + 4} textAnchor="end" fontSize={10} fill="var(--op-muted)">{fmt(maxVal * pct)}</text>
            </g>
          );
        })}
        {months.map((m, i) => {
          const x = 40 + i * (barW * 2 + 12);
          const pipeH = Math.max(2, (m.totalValue / maxVal) * chartH);
          const wgtH = Math.max(2, (m.weightedValue / maxVal) * chartH);
          const quotaH = m.quota > 0 ? Math.max(2, (m.quota / maxVal) * chartH) : 0;
          return (
            <g key={m.month}>
              <rect x={x} y={chartH - pipeH} width={barW} height={pipeH} fill="var(--op-info)" rx={3} opacity={0.85} />
              <rect x={x + barW + 2} y={chartH - wgtH} width={barW} height={wgtH} fill="var(--op-success)" rx={3} opacity={0.85} />
              {quotaH > 0 && (
                <line x1={x - 2} y1={chartH - quotaH} x2={x + barW * 2 + 6} y2={chartH - quotaH} stroke="var(--op-muted)" strokeWidth={2} strokeDasharray="4 2" />
              )}
              <text x={x + barW} y={chartH + 16} textAnchor="middle" fontSize={10} fill="var(--op-muted)">{formatMonth(m.month)}</text>
              {m.count > 0 && (
                <text x={x + barW} y={chartH - pipeH - 4} textAnchor="middle" fontSize={9} fill="var(--op-muted)">{m.count}</text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ── Override Modal ────────────────────────────────────────────────────────────
interface OverrideModalProps {
  opportunity: Opportunity;
  onClose: () => void;
  onSave: (id: string, category: ForecastCategory, note: string) => void;
  isSaving: boolean;
}

function OverrideModal({ opportunity, onClose, onSave, isSaving }: OverrideModalProps) {
  const { t } = useTranslation();
  const [category, setCategory] = useState<ForecastCategory>(
    opportunity.forecastOverride ?? opportunity.forecastCategory
  );
  const [note, setNote] = useState(opportunity.forecastOverrideNote ?? "");
  const categories: ForecastCategory[] = ["pipeline", "best_case", "commit", "closed_won"];

  return (
    <div
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center" }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="op-section-card" style={{ width: "min(480px, 95vw)", padding: 0 }}>
        <div className="op-section-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="op-section-card__title">{t("leads.forecast_section.overrideCategory", "Override Forecast Category")}</span>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={onClose}>{t("actions.close", "Close")}</button>
        </div>
        <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          <div>
            <div style={{ fontSize: "var(--text-sm)", fontWeight: 600, marginBottom: "var(--space-1)" }}>{opportunity.name}</div>
            <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
              {t("common.amount", "Amount")}: {fmt(opportunity.amount)} · {t("common.owner", "Rep")}: {opportunity.rep ?? "—"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: "var(--text-sm)", fontWeight: 600, marginBottom: "var(--space-2)" }}>
              {t("leads.forecast_section.category", "Forecast Category")}
            </div>
            <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
              {categories.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  style={{
                    padding: "var(--space-1-5) var(--space-3)",
                    borderRadius: "var(--radius-full)",
                    border: `2px solid ${category === cat ? CATEGORY_COLORS[cat] : "var(--op-border)"}`,
                    background: category === cat ? CATEGORY_COLORS[cat] + "22" : "transparent",
                    color: category === cat ? CATEGORY_COLORS[cat] : "var(--op-text)",
                    fontWeight: category === cat ? 700 : 400,
                    fontSize: "var(--text-sm)",
                    cursor: "pointer",
                    transition: "all 0.15s",
                  }}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
            {opportunity.forecastCategory !== category && (
              <div style={{ marginTop: "var(--space-2)", fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
                {t("leads.forecast_section.original", "Original")}: <strong>{CATEGORY_LABELS[opportunity.forecastCategory]}</strong> → {t("leads.forecast_section.override", "Override")}:{" "}
                <strong style={{ color: CATEGORY_COLORS[category] }}>{CATEGORY_LABELS[category]}</strong>
              </div>
            )}
          </div>
          <div>
            <label style={{ fontSize: "var(--text-sm)", fontWeight: 600, display: "block", marginBottom: "var(--space-1)" }}>
              {t("leads.forecast_section.overrideNote", "Override Note")} <span style={{ fontWeight: 400, color: "var(--op-muted)" }}>({t("form.optional", "optional")})</span>
            </label>
            <textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder={t("form.enterValue", "Reason for override…")}
              rows={3}
              style={{
                width: "100%", padding: "var(--space-2) var(--space-3)",
                borderRadius: "var(--radius-md)", border: "1px solid var(--op-border)",
                background: "var(--op-surface)", fontSize: "var(--text-sm)",
                resize: "vertical", boxSizing: "border-box",
              }}
            />
          </div>
        </div>
        <div style={{ padding: "var(--space-4)", display: "flex", justifyContent: "flex-end", gap: "var(--space-3)", borderTop: "1px solid var(--op-border)" }}>
          <button className="op-btn op-btn--ghost" onClick={onClose} disabled={isSaving}>{t("actions.cancel", "Cancel")}</button>
          <button className="op-btn op-btn--primary" disabled={isSaving} onClick={() => onSave(opportunity.id, category, note)}>
            {isSaving ? t("actions.saving", "Saving…") : t("leads.forecast_section.applyOverride", "Apply Override")}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Quota Comparison Table ────────────────────────────────────────────────────
function QuotaComparisonTable({
  rows,
  totals,
  onOverride,
}: {
  rows: RepQuotaRow[];
  totals: ForecastData["totals"];
  onOverride: (opp: Opportunity) => void;
}) {
  const { t } = useTranslation();
  const [expandedRep, setExpandedRep] = useState<string | null>(null);

  if (rows.length === 0) {
    return (
      <div style={{ padding: "var(--space-12)", textAlign: "center" }}>
        <p style={{ color: "var(--op-muted)", fontSize: "var(--text-sm)" }}>
          {t("leads.forecast_section.noRepData", "No rep forecast data available for this period.")}
        </p>
      </div>
    );
  }

  const teamAttainment = totals.quota > 0 ? Math.round((totals.closedWon / totals.quota) * 100) : 0;

  return (
    <div style={{ overflowX: "auto" }}>
      <table className="op-table">
        <thead>
          <tr>
            <th>{t("common.owner", "Rep")}</th>
            <th style={{ textAlign: "right", color: CATEGORY_COLORS.pipeline }}>{t("leads.forecast_section.pipeline", "Pipeline")}</th>
            <th style={{ textAlign: "right", color: CATEGORY_COLORS.best_case }}>{t("leads.forecast_section.bestCase", "Best Case")}</th>
            <th style={{ textAlign: "right", color: CATEGORY_COLORS.commit }}>{t("leads.forecast_section.commit", "Commit")}</th>
            <th style={{ textAlign: "right", color: CATEGORY_COLORS.closed_won }}>{t("leads.forecast_section.closedWon", "Closed Won")}</th>
            <th style={{ textAlign: "right" }}>{t("leads.forecast_section.quota", "Quota")}</th>
            <th style={{ textAlign: "right" }}>{t("leads.forecast_section.attainment", "Attainment")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const attainment = row.quota > 0 ? Math.round((row.closedWon / row.quota) * 100) : 0;
            const color = attainmentColor(attainment);
            const isExpanded = expandedRep === row.repId;
            return (
              <>
                <tr
                  key={row.repId}
                  style={{ cursor: "pointer" }}
                  onClick={() => setExpandedRep(isExpanded ? null : row.repId)}
                >
                  <td>
                    <span style={{ marginRight: "var(--space-2)", fontSize: "var(--text-xs)", opacity: 0.5 }}>
                      {isExpanded ? "▼" : "▶"}
                    </span>
                    <span style={{ fontWeight: 600 }}>{row.rep}</span>
                  </td>
                  <td style={{ textAlign: "right", color: CATEGORY_COLORS.pipeline }}>{fmt(row.pipeline)}</td>
                  <td style={{ textAlign: "right", color: CATEGORY_COLORS.best_case }}>{fmt(row.bestCase)}</td>
                  <td style={{ textAlign: "right", color: CATEGORY_COLORS.commit }}>{fmt(row.commit)}</td>
                  <td style={{ textAlign: "right", color: CATEGORY_COLORS.closed_won, fontWeight: 600 }}>{fmt(row.closedWon)}</td>
                  <td style={{ textAlign: "right" }}>{fmt(row.quota)}</td>
                  <td style={{ textAlign: "right" }}>
                    <span style={{ fontWeight: 700, color }}>
                      {row.quota > 0 ? `${attainment}%` : "—"}
                    </span>
                    {row.quota > 0 && (
                      <div style={{ marginTop: 2, height: 4, borderRadius: 2, background: "var(--op-gray-100)", overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${Math.min(attainment, 100)}%`, background: color, transition: "width 0.3s" }} />
                      </div>
                    )}
                  </td>
                </tr>
                {isExpanded && row.opportunities.map(opp => {
                  const effectiveCat = opp.forecastOverride ?? opp.forecastCategory;
                  const isOverridden = !!opp.forecastOverride && opp.forecastOverride !== opp.forecastCategory;
                  return (
                    <tr key={opp.id} style={{ background: "var(--op-bg)" }}>
                      <td style={{ paddingLeft: "var(--space-8)", fontSize: "var(--text-sm)" }}>
                        <span style={{ color: "var(--op-muted)" }}>↳</span>{" "}
                        {opp.name}
                        {opp.closeDate && (
                          <span style={{ marginLeft: "var(--space-2)", fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
                            · {new Date(opp.closeDate).toLocaleDateString(undefined, { month: "short", year: "2-digit" })}
                          </span>
                        )}
                      </td>
                      <td colSpan={5} style={{ textAlign: "right", fontSize: "var(--text-sm)" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "var(--space-3)" }}>
                          <span style={{ fontWeight: 600 }}>{fmt(opp.amount)}</span>
                          <span style={{
                            display: "inline-block", padding: "2px 8px",
                            borderRadius: "var(--radius-full)", fontSize: "var(--text-xs)", fontWeight: 600,
                            background: CATEGORY_COLORS[effectiveCat] + "22",
                            color: CATEGORY_COLORS[effectiveCat],
                            border: `1px solid ${CATEGORY_COLORS[effectiveCat]}44`,
                          }}>
                            {CATEGORY_LABELS[effectiveCat]}
                            {isOverridden && ` ${t("leads.forecast_section.edited", "Edited")}`}
                          </span>
                          {isOverridden && opp.forecastOverrideNote && (
                            <span style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", maxWidth: 140, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={opp.forecastOverrideNote}>
                              &quot;{opp.forecastOverrideNote}&quot;
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          className="op-btn op-btn--ghost op-btn--xs"
                          onClick={e => { e.stopPropagation(); onOverride(opp); }}
                          title={t("leads.forecast_section.overrideCategory", "Override forecast category")}
                        >
                          {t("leads.forecast_section.override", "Override")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </>
            );
          })}
          <tr style={{ fontWeight: 700, borderTop: "2px solid var(--op-border)", background: "var(--op-gray-100)" }}>
            <td>{t("leads.forecast_section.teamTotal", "Team Total")}</td>
            <td style={{ textAlign: "right", color: CATEGORY_COLORS.pipeline }}>{fmt(totals.pipeline)}</td>
            <td style={{ textAlign: "right", color: CATEGORY_COLORS.best_case }}>{fmt(totals.bestCase)}</td>
            <td style={{ textAlign: "right", color: CATEGORY_COLORS.commit }}>{fmt(totals.commit)}</td>
            <td style={{ textAlign: "right", color: CATEGORY_COLORS.closed_won }}>{fmt(totals.closedWon)}</td>
            <td style={{ textAlign: "right" }}>{fmt(totals.quota)}</td>
            <td style={{ textAlign: "right", color: attainmentColor(teamAttainment) }}>
              {totals.quota > 0 ? `${teamAttainment}%` : "—"}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function LeadsForecast() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [rollingWindow, setRollingWindow] = useState<RollingWindow>("3m");
  const [overrideOpp, setOverrideOpp] = useState<Opportunity | null>(null);

  const { data: rawData, isLoading, error } = useQuery<ForecastData>({
    queryKey: ["leads-forecast", rollingWindow],
    queryFn: () =>
      customFetch<ForecastData>(`/api/leads/forecast?window=${rollingWindow}`),
    staleTime: 60_000,
    placeholderData: {
      months: [],
      trendWeeks: [],
      quotaRows: [],
      totals: { pipeline: 0, bestCase: 0, commit: 0, closedWon: 0, quota: 0 },
    },
  });

  const data = rawData as ForecastData | undefined;

  const overrideMutation = useMutation({
    mutationFn: ({ id, forecastCategory, overrideNote }: { id: string; forecastCategory: ForecastCategory; overrideNote: string }) =>
      customFetch<unknown>(`/api/leads/opportunities/${id}/forecast-override`, { method: "PATCH", body: JSON.stringify({ forecastCategory, overrideNote }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads-forecast"] });
      toast.success(t("leads.forecast_section.overrideSaved", "Forecast override saved"));
      setOverrideOpp(null);
    },
    onError: () => toast.error(t("errors.saveFailed", "Failed to save override")),
  });

  const months: ForecastMonth[] = data?.months ?? [];
  const trendWeeks: TrendWeek[] = data?.trendWeeks ?? [];
  const quotaRows: RepQuotaRow[] = data?.quotaRows ?? [];

  const totals = useMemo(
    () => data?.totals ?? { pipeline: 0, bestCase: 0, commit: 0, closedWon: 0, quota: 0 },
    [data]
  );

  const kpis = useMemo(() => {
    const attainment = totals.quota > 0 ? Math.round((totals.closedWon / totals.quota) * 100) : 0;
    return [
      { label: t("leads.forecast_section.pipeline", "Pipeline"),         value: fmt(totals.pipeline),   color: CATEGORY_COLORS.pipeline },
      { label: t("leads.forecast_section.bestCase", "Best Case"),        value: fmt(totals.bestCase),   color: CATEGORY_COLORS.best_case },
      { label: t("leads.forecast_section.commit", "Commit"),             value: fmt(totals.commit),     color: CATEGORY_COLORS.commit },
      { label: t("leads.forecast_section.closedWon", "Closed Won"),      value: fmt(totals.closedWon),  color: CATEGORY_COLORS.closed_won },
      {
        label: t("leads.forecast_section.quotaAttainment", "Quota Attainment"),
        value: totals.quota > 0 ? `${attainment}%` : "—",
        color: attainmentColor(attainment),
      },
    ];
  }, [totals, t]);

  function handleOverrideSave(id: string, forecastCategory: ForecastCategory, overrideNote: string) {
    overrideMutation.mutate({ id, forecastCategory, overrideNote });
  }

  return (
    <div className="op-page">
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem", padding: "1rem 1.25rem", background: "var(--op-white)", border: "1px solid var(--op-border)", borderRadius: "4px", boxShadow: "0 1px 2px rgba(0,0,0,0.05)", marginBottom: "1rem" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <h1 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--op-text)", margin: 0 }}>{t("leads.forecast", "Forecast")}</h1>
          </div>
          <p style={{ fontSize: "0.8125rem", color: "var(--op-muted)", margin: "0.125rem 0 0" }}>
            {t("leads.forecast_section.subtitle", "Probability-weighted forecast with quota comparison and manager overrides")}
          </p>
        </div>
        {/* Rolling window toggle */}
        <div style={{ display: "flex", gap: "0.25rem", background: "var(--op-bg)", borderRadius: "9999px", padding: 3 }}>
          {(["3m", "6m"] as RollingWindow[]).map(w => (
            <button
              key={w}
              type="button"
              style={{
                padding: "0.25rem 0.75rem", borderRadius: "9999px", border: "none",
                background: rollingWindow === w ? "var(--op-text)" : "transparent",
                color: rollingWindow === w ? "var(--op-white)" : "var(--op-muted)",
                fontSize: "0.8125rem", fontWeight: rollingWindow === w ? 600 : 400,
                cursor: "pointer", transition: "all 0.15s",
              }}
              onClick={() => setRollingWindow(w)}
            >
              {w === "3m" ? t("leads.forecast_section.3months", "3 Months") : t("leads.forecast_section.6months", "6 Months")}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "var(--space-4)" }}>
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} className="op-section-card" style={{ padding: "var(--space-4)" }}>
                <div className="op-skeleton" style={{ height: "0.75rem", width: "5rem", marginBottom: "var(--space-2)" }} />
                <div className="op-skeleton" style={{ height: "1.75rem", width: "7rem" }} />
              </div>
            ))}
          </div>
          <div className="op-section-card" style={{ padding: "var(--space-4)", height: 200 }}>
            <div className="op-skeleton" style={{ height: "100%" }} />
          </div>
          <div className="op-section-card" style={{ height: 280 }}>
            <div className="op-skeleton" style={{ height: "100%" }} />
          </div>
        </div>
      ) : error ? (
        <div className="op-alert op-alert--danger">{t("errors.loadFailed", "Failed to load forecast data. Please try again.")}</div>
      ) : (
        <>
          {/* KPI Strip */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "0.75rem", marginBottom: "1rem" }}>
            {kpis.map(kpi => (
              <div key={kpi.label} style={{ padding: "0.75rem", background: "var(--op-bg)", borderRadius: "4px", borderLeft: `3px solid ${kpi.color}` }}>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginBottom: "0.25rem" }}>{kpi.label}</div>
                <div style={{ fontSize: "1.25rem", fontWeight: 700, color: kpi.color }}>{kpi.value}</div>
              </div>
            ))}
          </div>

          {/* Trend Chart — week-over-week pipeline changes */}
          <div className="op-section-card" style={{ padding: "var(--space-5)", marginBottom: "var(--space-4)" }}>
            <div style={{ fontWeight: 600, marginBottom: "var(--space-4)" }}>
              {t("leads.forecast_section.weekOverWeekTrend", "Week-over-Week Pipeline Trend")}
              <span style={{ marginLeft: "var(--space-2)", fontSize: "var(--text-xs)", fontWeight: 400, color: "var(--op-muted)" }}>
                {t("common.rolling", "Rolling")} {rollingWindow === "3m" ? "3" : "6"} {t("common.months", "months")}
              </span>
            </div>
            <TrendChart
              weeks={trendWeeks}
              tPipeline={t("leads.forecast_section.pipeline", "Pipeline")}
              tCommit={t("leads.forecast_section.commit", "Commit")}
              tNoData={t("common.noData", "No trend data available")}
            />
          </div>

          {/* Forecast by Close Month chart */}
          <div className="op-section-card" style={{ padding: "var(--space-5)", marginBottom: "var(--space-4)" }}>
            <div style={{ fontWeight: 600, marginBottom: "var(--space-4)" }}>
              {t("leads.forecast_section.byCloseMonth", "Forecast by Close Month")}
              <span style={{ marginLeft: "var(--space-2)", fontSize: "var(--text-xs)", fontWeight: 400, color: "var(--op-muted)" }}>
                {t("leads.forecast_section.pipelineVsWeightedVsQuota", "Pipeline vs. weighted forecast vs. quota")}
              </span>
            </div>
            <ForecastBarChart
              months={months}
              tPipelineValue={t("leads.forecast_section.pipelineValue", "Pipeline Value")}
              tWeightedForecast={t("leads.forecast_section.weightedForecast", "Weighted Forecast")}
              tQuota={t("leads.forecast_section.quota", "Quota")}
              tNoData={t("leads.forecast_section.noOppsWithCloseDates", "No opportunities with close dates found")}
            />
          </div>

          {/* Monthly breakdown table */}
          {months.length > 0 && (
            <div className="op-section-card" style={{ marginBottom: "var(--space-4)" }}>
              <div className="op-section-card__header"><span className="op-section-card__title">{t("leads.forecast_section.monthlyBreakdown", "Monthly Breakdown")}</span></div>
              <div style={{ overflowX: "auto" }}>
                <table className="op-table">
                  <thead>
                    <tr>
                      <th>{t("leads.forecast_section.month", "Month")}</th>
                      <th style={{ textAlign: "right" }}>{t("leads.forecast_section.opps", "Opps")}</th>
                      <th style={{ textAlign: "right", color: CATEGORY_COLORS.pipeline }}>{t("leads.forecast_section.pipeline", "Pipeline")}</th>
                      <th style={{ textAlign: "right", color: CATEGORY_COLORS.best_case }}>{t("leads.forecast_section.bestCase", "Best Case")}</th>
                      <th style={{ textAlign: "right", color: CATEGORY_COLORS.commit }}>{t("leads.forecast_section.commit", "Commit")}</th>
                      <th style={{ textAlign: "right", color: CATEGORY_COLORS.closed_won }}>{t("leads.forecast_section.closedWon", "Closed Won")}</th>
                      <th style={{ textAlign: "right" }}>{t("leads.forecast_section.quota", "Quota")}</th>
                      <th style={{ textAlign: "right" }}>{t("leads.forecast_section.attainment", "Attainment")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {months.map(m => {
                      const attainment = m.quota > 0 ? Math.round((m.closedWon / m.quota) * 100) : 0;
                      return (
                        <tr key={m.month}>
                          <td style={{ fontWeight: 600 }}>{formatMonth(m.month)}</td>
                          <td style={{ textAlign: "right" }}>{m.count}</td>
                          <td style={{ textAlign: "right", color: CATEGORY_COLORS.pipeline }}>{fmt(m.pipeline ?? m.totalValue)}</td>
                          <td style={{ textAlign: "right", color: CATEGORY_COLORS.best_case }}>{fmt(m.bestCase ?? 0)}</td>
                          <td style={{ textAlign: "right", color: CATEGORY_COLORS.commit }}>{fmt(m.commit ?? 0)}</td>
                          <td style={{ textAlign: "right", color: CATEGORY_COLORS.closed_won, fontWeight: 600 }}>{fmt(m.closedWon ?? m.weightedValue)}</td>
                          <td style={{ textAlign: "right" }}>{m.quota > 0 ? fmt(m.quota) : "—"}</td>
                          <td style={{ textAlign: "right" }}>
                            {m.quota > 0 ? (
                              <span style={{ fontWeight: 700, color: attainmentColor(attainment) }}>{attainment}%</span>
                            ) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Quota Comparison per Rep — with manager override column */}
          <div className="op-section-card">
            <div className="op-section-card__header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span className="op-section-card__title">{t("leads.forecast_section.forecastVsQuotaByRep", "Forecast vs. Quota by Rep")}</span>
              <span style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
                {t("leads.forecast_section.expandRepHint", "Expand a rep to see opportunities · Click \"Override\" to change forecast category")}
              </span>
            </div>
            <QuotaComparisonTable
              rows={quotaRows}
              totals={totals}
              onOverride={setOverrideOpp}
            />
          </div>
        </>
      )}

      {/* Override Modal */}
      {overrideOpp && (
        <OverrideModal
          opportunity={overrideOpp}
          onClose={() => setOverrideOpp(null)}
          onSave={handleOverrideSave}
          isSaving={overrideMutation.isPending}
        />
      )}
    </div>
  );
}

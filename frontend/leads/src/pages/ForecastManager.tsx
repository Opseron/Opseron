import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { customFetch } from "@workspace/api-client-react";
import { Pencil, BarChart3 } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────
type ForecastCategory = "pipeline" | "best_case" | "commit" | "closed_won";
type RollingWindow = "3m" | "6m";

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
  repId?: string;
}

interface RepForecastRow {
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
  reps: RepForecastRow[];
  totals: { pipeline: number; bestCase: number; commit: number; closedWon: number; quota: number };
  trendWeeks?: TrendWeek[];
}

interface TrendWeek {
  week: string;   // "2024-W01"
  pipeline: number;
  commit: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmt(v: number) {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000)     return `$${(v / 1_000).toFixed(0)}K`;
  return `$${v.toLocaleString()}`;
}

function attainmentColor(pct: number) {
  if (pct >= 100) return "var(--op-success)";
  if (pct >= 75)  return "var(--op-warning)";
  return "var(--op-danger)";
}

const CATEGORY_LABELS: Record<ForecastCategory, string> = {
  pipeline:   "Pipeline",
  best_case:  "Best Case",
  commit:     "Commit",
  closed_won: "Closed Won",
};

const CATEGORY_COLORS: Record<ForecastCategory, string> = {
  pipeline:   "var(--op-info)",
  best_case:  "var(--op-chart-3)",
  commit:     "var(--op-warning)",
  closed_won: "var(--op-success)",
};

// ── Skeleton ──────────────────────────────────────────────────────────────────
function Skeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      <div className="grid-5">
        {[0,1,2,3,4].map(i => (
          <div key={i} className="op-section-card" style={{ padding: "var(--space-4)" }}>
            <div className="op-skeleton" style={{ height: "0.75rem", width: "5rem", marginBottom: "var(--space-2)" }} />
            <div className="op-skeleton" style={{ height: "1.75rem", width: "7rem" }} />
          </div>
        ))}
      </div>
      <div className="op-section-card" style={{ padding: "var(--space-4)", height: 240 }}>
        <div className="op-skeleton" style={{ height: "1rem", width: "10rem", marginBottom: "var(--space-3)" }} />
        <div className="op-skeleton" style={{ height: 180 }} />
      </div>
      <div className="op-section-card" style={{ height: 300 }}>
        <div className="op-skeleton" style={{ height: "100%" }} />
      </div>
    </div>
  );
}

// ── Trend Chart ───────────────────────────────────────────────────────────────
function TrendChart({ weeks }: { weeks: TrendWeek[] }) {
  if (!weeks || weeks.length === 0) {
    return (
      <div style={{ height: 180, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--op-muted)", fontSize: "var(--text-sm)" }}>
        No trend data available
      </div>
    );
  }

  const maxVal = Math.max(...weeks.map(w => Math.max(w.pipeline, w.commit)), 1);
  const chartH = 160;
  const chartW = Math.max(400, weeks.length * 60);
  const barW = 18;
  const gap = Math.floor((chartW - 40) / weeks.length);

  return (
    <div style={{ overflowX: "auto" }}>
      <div style={{ display: "flex", gap: "var(--space-4)", marginBottom: "var(--space-3)", fontSize: "var(--text-xs)" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--op-info)", display: "inline-block" }} />
          Pipeline
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--op-warning)", display: "inline-block" }} />
          Commit
        </span>
      </div>
      <svg width={chartW} height={chartH + 36} style={{ display: "block" }}>
        {[0, 0.5, 1].map(p => {
          const y = chartH - p * chartH;
          return (
            <g key={p}>
              <line x1={32} y1={y} x2={chartW} y2={y} stroke="var(--op-border)" strokeDasharray="3 3" />
              <text x={28} y={y + 4} textAnchor="end" fontSize={9} fill="var(--op-muted)">
                {fmt(maxVal * p)}
              </text>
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
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        background: "rgba(0,0,0,0.45)",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="op-section-card" style={{ width: "min(480px, 95vw)", padding: 0, background: "var(--op-surface)" }}>
        <div className="op-section-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="op-section-card__title">{t("leads.forecast", "Override Forecast Category")}</span>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={onClose}>{t("actions.close", "Close")}</button>
        </div>
        <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          <div>
            <div style={{ fontSize: "var(--text-sm)", fontWeight: 600, marginBottom: "var(--space-1)" }}>
              {opportunity.name}
            </div>
            <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
              {t("common.amount", "Amount")}: {fmt(opportunity.amount)} · {t("common.owner", "Rep")}: {opportunity.rep ?? "—"}
            </div>
          </div>

          <div>
            <div style={{ fontSize: "var(--text-sm)", fontWeight: 600, marginBottom: "var(--space-2)" }}>
              {t("leads.forecast", "Forecast Category")}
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
                Original: <strong>{CATEGORY_LABELS[opportunity.forecastCategory]}</strong> → Override: <strong style={{ color: CATEGORY_COLORS[category] }}>{CATEGORY_LABELS[category]}</strong>
              </div>
            )}
          </div>

          <div>
            <label style={{ fontSize: "var(--text-sm)", fontWeight: 600, display: "block", marginBottom: "var(--space-1)" }}>
              {t("common.notes", "Override Note")} <span style={{ fontWeight: 400, color: "var(--op-muted)" }}>({t("form.optional", "optional")})</span>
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
          <button
            className="op-btn op-btn--primary"
            disabled={isSaving}
            onClick={() => onSave(opportunity.id, category, note)}
          >
            {isSaving ? t("actions.saving", "Saving…") : t("actions.apply", "Apply Override")}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Rep Row (expandable) ──────────────────────────────────────────────────────
interface RepRowProps {
  row: RepForecastRow;
  onOverride: (opp: Opportunity) => void;
}

function RepRow({ row, onOverride }: RepRowProps) {
  const [expanded, setExpanded] = useState(false);
  const attainment = row.quota > 0 ? Math.round((row.closedWon / row.quota) * 100) : 0;
  const color = attainmentColor(attainment);

  return (
    <>
      <tr
        style={{ cursor: "pointer" }}
        onClick={() => setExpanded(e => !e)}
      >
        <td>
          <span style={{ marginRight: "var(--space-2)", fontSize: "var(--text-xs)", opacity: 0.5 }}>
            {expanded ? "▼" : "▶"}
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
            <div style={{ marginTop: 2, height: 4, borderRadius: 2, background: "var(--op-gray-100)", overflow: "hidden", width: "100%" }}>
              <div style={{ height: "100%", width: `${Math.min(attainment, 100)}%`, background: color, transition: "width 0.3s" }} />
            </div>
          )}
        </td>
      </tr>
      {expanded && row.opportunities.map(opp => {
        const effectiveCat = opp.forecastOverride ?? opp.forecastCategory;
        const isOverridden = !!opp.forecastOverride && opp.forecastOverride !== opp.forecastCategory;
        return (
          <tr key={opp.id} style={{ background: "var(--op-bg)" }}>
            <td style={{ paddingLeft: "var(--space-8)", fontSize: "var(--text-sm)" }}>
              <span style={{ color: "var(--op-muted)" }}>↳</span>{" "}
              {opp.name}
              {opp.closeDate && (
                <span style={{ marginLeft: "var(--space-2)", fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
                  · {new Date(opp.closeDate).toLocaleDateString("en-US", { month: "short", year: "2-digit" })}
                </span>
              )}
            </td>
            <td colSpan={5} style={{ textAlign: "right", fontSize: "var(--text-sm)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "var(--space-3)" }}>
                <span style={{ fontWeight: 600 }}>{fmt(opp.amount)}</span>
                <span style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "var(--space-1)",
                  background: CATEGORY_COLORS[effectiveCat] + "22",
                  color: CATEGORY_COLORS[effectiveCat],
                  border: `1px solid ${CATEGORY_COLORS[effectiveCat]}44`,
                }}>
                  {CATEGORY_LABELS[effectiveCat]}
                  {isOverridden && <Pencil size={11} />}
                </span>
                {isOverridden && opp.forecastOverrideNote && (
                  <span style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={opp.forecastOverrideNote}>
                    &quot;{opp.forecastOverrideNote}&quot;
                  </span>
                )}
              </div>
            </td>
            <td style={{ textAlign: "right" }}>
              <button
                className="op-btn op-btn--ghost op-btn--xs"
                onClick={e => { e.stopPropagation(); onOverride(opp); }}
                title="Override forecast category"
              >
                Override
              </button>
            </td>
          </tr>
        );
      })}
    </>
  );
}

// ── Totals Row ────────────────────────────────────────────────────────────────
function TotalsRow({ totals }: { totals: ForecastData["totals"] }) {
  const attainment = totals.quota > 0 ? Math.round((totals.closedWon / totals.quota) * 100) : 0;
  const color = attainmentColor(attainment);
  return (
    <tr style={{ fontWeight: 700, borderTop: "2px solid var(--op-border)", background: "var(--op-gray-100)" }}>
      <td>Team Total</td>
      <td style={{ textAlign: "right", color: CATEGORY_COLORS.pipeline }}>{fmt(totals.pipeline)}</td>
      <td style={{ textAlign: "right", color: CATEGORY_COLORS.best_case }}>{fmt(totals.bestCase)}</td>
      <td style={{ textAlign: "right", color: CATEGORY_COLORS.commit }}>{fmt(totals.commit)}</td>
      <td style={{ textAlign: "right", color: CATEGORY_COLORS.closed_won }}>{fmt(totals.closedWon)}</td>
      <td style={{ textAlign: "right" }}>{fmt(totals.quota)}</td>
      <td style={{ textAlign: "right", color }}>{totals.quota > 0 ? `${attainment}%` : "—"}</td>
    </tr>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function ForecastManager() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [window, setWindow] = useState<RollingWindow>("3m");
  const [overrideOpp, setOverrideOpp] = useState<Opportunity | null>(null);
  const [_expandedReps, _setExpandedReps] = useState<Set<string>>(new Set());

  const { data: rawData, isLoading, error } = useQuery<ForecastData>({
    queryKey: ["forecast-manager", window],
    queryFn: () =>
      customFetch<ForecastData>(`/api/leads/opportunities/forecast-manager?window=${window}`),
    staleTime: 60_000,
    placeholderData: {
      reps: [],
      totals: { pipeline: 0, bestCase: 0, commit: 0, closedWon: 0, quota: 0 },
      trendWeeks: [],
    },
  });

  const data = rawData as ForecastData | undefined;

  const overrideMutation = useMutation({
    mutationFn: ({ id, forecastCategory, overrideNote }: { id: string; forecastCategory: ForecastCategory; overrideNote: string }) =>
      customFetch<unknown>(`/api/leads/opportunities/${id}/forecast-override`, { method: "PATCH", body: JSON.stringify({ forecastCategory, overrideNote }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["forecast-manager"] });
      toast.success("Forecast override saved");
      setOverrideOpp(null);
    },
    onError: () => toast.error("Failed to save override"),
  });

  const reps: RepForecastRow[] = data?.reps ?? [];
  const totals = useMemo(
    () => data?.totals ?? { pipeline: 0, bestCase: 0, commit: 0, closedWon: 0, quota: 0 },
    [data?.totals]
  );
  const trendWeeks: TrendWeek[] = data?.trendWeeks ?? [];

  // KPI summary cards
  const kpis = useMemo(() => [
    { label: "Pipeline",   value: fmt(totals.pipeline),   color: CATEGORY_COLORS.pipeline },
    { label: "Best Case",  value: fmt(totals.bestCase),   color: CATEGORY_COLORS.best_case },
    { label: "Commit",     value: fmt(totals.commit),     color: CATEGORY_COLORS.commit },
    { label: "Closed Won", value: fmt(totals.closedWon),  color: CATEGORY_COLORS.closed_won },
    {
      label: "Quota Attainment",
      value: totals.quota > 0 ? `${Math.round((totals.closedWon / totals.quota) * 100)}%` : "—",
      color: attainmentColor(totals.quota > 0 ? Math.round((totals.closedWon / totals.quota) * 100) : 0),
    },
  ], [totals]);

  function handleOverrideSave(id: string, forecastCategory: ForecastCategory, overrideNote: string) {
    overrideMutation.mutate({ id, forecastCategory, overrideNote });
  }

  return (
    <div className="op-page">
      {/* Header */}
      <div style={{ marginBottom: "var(--space-5)", display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: "var(--space-3)" }}>
        <div>
          <h1 style={{ fontSize: "var(--text-2xl)", fontWeight: 700, margin: 0 }}>{t("leads.forecastManager", "Forecast Manager")}</h1>
          <p style={{ color: "var(--op-muted)", fontSize: "var(--text-sm)", marginTop: "var(--space-1)" }}>
            Manager override view — quota comparison per rep with rolling forecast
          </p>
        </div>

        {/* Rolling window toggle */}
        <div style={{ display: "flex", gap: "var(--space-1)", background: "var(--op-gray-100)", borderRadius: "var(--radius-lg)", padding: 3 }}>
          {(["3m", "6m"] as RollingWindow[]).map(w => (
            <button
              key={w}
              className={`op-btn op-btn--sm ${window === w ? "op-btn--primary" : "op-btn--ghost"}`}
              style={{ borderRadius: "var(--radius-md)" }}
              onClick={() => setWindow(w)}
            >
              {w === "3m" ? "3 Months" : "6 Months"}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <Skeleton />
      ) : error ? (
        <div className="op-alert op-alert--danger">Failed to load forecast data. Please try again.</div>
      ) : (
        <>
          {/* KPI Strip */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "var(--space-4)", marginBottom: "var(--space-6)" }}>
            {kpis.map(kpi => (
              <div key={kpi.label} className="op-section-card" style={{ padding: "var(--space-4)" }}>
                <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)", marginBottom: "var(--space-1)" }}>{kpi.label}</div>
                <div style={{ fontSize: "var(--text-2xl)", fontWeight: 700, color: kpi.color }}>{kpi.value}</div>
              </div>
            ))}
          </div>

          {/* Trend Chart */}
          <div className="op-section-card" style={{ padding: "var(--space-5)", marginBottom: "var(--space-4)" }}>
            <div style={{ fontWeight: 600, marginBottom: "var(--space-4)" }}>
              Week-over-Week Pipeline Trend
              <span style={{ marginLeft: "var(--space-2)", fontSize: "var(--text-xs)", fontWeight: 400, color: "var(--op-muted)" }}>
                Rolling {window === "3m" ? "3" : "6"} months
              </span>
            </div>
            <TrendChart weeks={trendWeeks} />
          </div>

          {/* Rep Forecast Table */}
          {reps.length === 0 ? (
            <div className="op-section-card">
              <div style={{ padding: "var(--space-16)", textAlign: "center" }}>
                <div style={{ marginBottom: "var(--space-4)" }}><BarChart3 size={48} /></div>
                <h3 className="op-empty-state__title">No forecast data</h3>
                <p className="op-empty-state__description" style={{ margin: "var(--space-2) auto", maxWidth: "28rem" }}>
                  No opportunities with close dates found in the selected {window === "3m" ? "3-month" : "6-month"} window.
                </p>
              </div>
            </div>
          ) : (
            <div className="op-section-card">
              <div className="op-section-card__header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span className="op-section-card__title">Rep Forecast vs. Quota</span>
                <span style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
                  Click a rep row to expand opportunities · Click &quot;Override&quot; to change forecast category
                </span>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table className="op-table">
                  <thead>
                    <tr>
                      <th>Rep</th>
                      <th style={{ textAlign: "right", color: CATEGORY_COLORS.pipeline }}>Pipeline</th>
                      <th style={{ textAlign: "right", color: CATEGORY_COLORS.best_case }}>Best Case</th>
                      <th style={{ textAlign: "right", color: CATEGORY_COLORS.commit }}>Commit</th>
                      <th style={{ textAlign: "right", color: CATEGORY_COLORS.closed_won }}>Closed Won</th>
                      <th style={{ textAlign: "right" }}>Quota</th>
                      <th style={{ textAlign: "right" }}>Attainment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reps.map(row => (
                      <RepRow
                        key={row.repId}
                        row={row}
                        onOverride={setOverrideOpp}
                      />
                    ))}
                    <TotalsRow totals={totals} />
                  </tbody>
                </table>
              </div>
            </div>
          )}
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


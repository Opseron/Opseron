import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useOpportunities, useUpdateOpportunity, useOpportunitiesForecast } from "../hooks";
import { format } from "date-fns";

/* ─── Stage config ───────────────────────────────────────────────────────── */
const STAGES = ["prospect","qualification","proposal","negotiation","closed_won","closed_lost"] as const;
type Stage = typeof STAGES[number];

const STAGE_CFG: Record<Stage, { label: string; color: string; bg: string; textColor: string }> = {
  prospect:      { label: "Prospect",      color: "var(--op-muted, var(--op-muted))",    bg: "var(--op-bg, #f4f5f7)",      textColor: "var(--op-secondary, var(--op-gray-600))" },
  qualification: { label: "Qualification", color: "var(--op-accent, var(--op-accent))",   bg: "var(--op-accent-lt, var(--op-badge-blue-bg))", textColor: "var(--op-accent-dk, var(--op-info))" },
  proposal:      { label: "Proposal",      color: "var(--op-warning, var(--op-warning))", bg: "var(--op-warning-bg)",                   textColor: "var(--op-warning)" },
  negotiation:   { label: "Negotiation",   color: "var(--op-chart-3)", bg: "var(--op-accent-lt)",                   textColor: "var(--op-badge-purple)" },
  closed_won:    { label: "Closed Won",    color: "var(--op-success, var(--op-chart-5))", bg: "var(--op-success-bg, var(--op-success-bg))", textColor: "var(--op-success)" },
  closed_lost:   { label: "Closed Lost",   color: "var(--op-danger, var(--op-danger))",  bg: "var(--op-danger-bg, var(--op-danger-bg))", textColor: "var(--op-badge-red)" },
};

/* ─── Forecast category config ───────────────────────────────────────────── */
const FORECAST_CATS = ["pipeline", "best_case", "commit", "closed_won", "closed_lost"] as const;
type ForecastCat = typeof FORECAST_CATS[number];

const FORECAST_CFG: Record<ForecastCat, { label: string; color: string; bg: string; textColor: string; description: string }> = {
  pipeline:    { label: "Pipeline",    color: "var(--op-accent, var(--op-accent))",   bg: "var(--op-accent-lt)", textColor: "var(--op-info)", description: "Early-stage opportunities" },
  best_case:   { label: "Best Case",   color: "var(--op-warning, var(--op-warning))", bg: "var(--op-warning-bg)", textColor: "var(--op-warning)", description: "Likely to close with effort" },
  commit:      { label: "Commit",      color: "var(--op-chart-3)",  bg: "var(--op-accent-lt)", textColor: "var(--op-badge-purple)", description: "High confidence to close" },
  closed_won:  { label: "Closed Won",  color: "var(--op-success, var(--op-chart-5))", bg: "var(--op-success-bg)", textColor: "var(--op-success)", description: "Won this period" },
  closed_lost: { label: "Closed Lost", color: "var(--op-danger, var(--op-danger))",  bg: "var(--op-danger-bg)", textColor: "var(--op-badge-red)", description: "Lost this period" },
};

/* ─── Icons ──────────────────────────────────────────────────────────────── */
const Icon = ({ name, size = 16, color = "currentColor" }: { name: string; size?: number; color?: string }) => {
  const paths: Record<string, React.ReactNode> = {
    opportunity: <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill={color}/>,
    add:         <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" fill={color}/>,
    list:        <path d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z" fill={color}/>,
    board:       <><rect x="3" y="3" width="7" height="9" rx="1" fill={color}/><rect x="14" y="3" width="7" height="5" rx="1" fill={color}/><rect x="14" y="12" width="7" height="9" rx="1" fill={color}/><rect x="3" y="16" width="7" height="5" rx="1" fill={color}/></>,
    forecast:    <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z" fill={color}/>,
    search:      <path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" fill={color}/>,
    dollar:      <path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z" fill={color}/>,
    chart:       <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z" fill={color}/>,
    trophy:      <path d="M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94.63 1.5 1.98 2.63 3.61 2.96V19H7v2h10v-2h-4v-3.1c1.63-.33 2.98-1.46 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z" fill={color}/>,
    calendar:    <path d="M20 3h-1V1h-2v2H7V1H5v2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 18H4V8h16v13z" fill={color}/>,
    close:       <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" fill={color}/>,
    drag:        <path d="M11 18c0 1.1-.9 2-2 2s-2-.9-2-2 .9-2 2-2 2 .9 2 2zm-2-8c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0-6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm6 4c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z" fill={color}/>,
    arrowUp:     <path d="M7 14l5-5 5 5z" fill={color}/>,
    arrowDown:   <path d="M7 10l5 5 5-5z" fill={color}/>,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      {paths[name] ?? <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill={color}/>}
    </svg>
  );
};

/* ─── Helpers ────────────────────────────────────────────────────────────── */
const fmt = (v: number) => v >= 1_000_000 ? `${(v/1_000_000).toFixed(1)}M` : v >= 1000 ? `${(v/1000).toFixed(0)}K` : `${v.toLocaleString()}`;

function StageBadge({ stage }: { stage: string }) {
  const cfg = STAGE_CFG[stage as Stage] ?? { label: stage, color: "var(--op-muted, var(--op-muted))", bg: "var(--op-bg, #f4f5f7)", textColor: "var(--op-muted, var(--op-muted))" };
  return (
    <span className="op-stage-badge" style={{ background: cfg.bg, color: cfg.textColor }}>
      <span className="op-stage-badge__dot" style={{ background: cfg.color }} />
      {cfg.label}
    </span>
  );
}

function MetricCard({ icon, label, value, sub, color }: { icon: string; label: string; value: string; sub?: string; color: string }) {
  return (
    <div className="op-metric-card">
      <div className="op-metric-card__icon" style={{ background: color + "18" }}>
        <Icon name={icon} size={20} color={color} />
      </div>
      <div className="op-metric-card__body">
        <div className="op-metric-card__label">{label}</div>
        <div className="op-metric-card__value">{value}</div>
        {sub && <div className="op-metric-card__sub">{sub}</div>}
      </div>
    </div>
  );
}

/* ─── Kanban card (sortable) ─────────────────────────────────────────────── */
type Opp = Record<string, unknown>;

function SortableKanbanCard({ opp, onClick }: { opp: Opp; onClick: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: String(opp.id) });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };
  return (
    <div ref={setNodeRef} style={style}>
      <KanbanCardInner opp={opp} onClick={onClick} dragHandleProps={{ ...attributes, ...listeners }} />
    </div>
  );
}

function KanbanCardInner({ opp, onClick, dragHandleProps }: { opp: Opp; onClick: () => void; dragHandleProps?: Record<string, unknown> }) {
  const { t } = useTranslation();
  const name = String(opp.name ?? opp.companyName ?? "—");
  const company = opp.companyName && opp.name ? String(opp.companyName) : null;
  const value = opp.estimatedValue ? Number(opp.estimatedValue) : null;
  const prob = opp.closeProbability != null ? Number(opp.closeProbability) : (opp.probability != null ? Number(opp.probability) : null);
  const closeDate = opp.closeDate ? new Date(String(opp.closeDate)) : null;
  const isOverdue = closeDate && closeDate < new Date() && !["closed_won","closed_lost"].includes(String(opp.stage));
  const cat = String(opp.forecastCategory ?? "pipeline") as ForecastCat;
  const catCfg = FORECAST_CFG[cat] ?? FORECAST_CFG.pipeline;

  return (
    <div className="op-kanban-card" onClick={onClick}>
      <div className="op-kanban-card__header">
        <div className="op-kanban-card__name">{name}</div>
        <span
          {...dragHandleProps}
          onClick={e => (e as React.MouseEvent).stopPropagation()}
          style={{ cursor: "grab", color: "var(--op-muted, var(--op-muted))", flexShrink: 0, padding: "0 2px", touchAction: "none" }}
        >
          <Icon name="drag" size={14} color="var(--op-muted, var(--op-muted))" />
        </span>
      </div>
      {company && <div className="op-kanban-card__company">{company}</div>}

      {/* Forecast category badge */}
      <div style={{ marginBottom: "0.5rem" }}>
        <span className="op-stage-badge" style={{ background: catCfg.bg, color: catCfg.textColor }}>
          <span className="op-stage-badge__dot" style={{ background: catCfg.color }} />
          {catCfg.label}
        </span>
      </div>

      <div className="op-kanban-card__value-row" style={{ marginBottom: prob != null ? "0.5rem" : 0 }}>
        <span className="op-kanban-card__value">
          {value != null ? fmt(value) : <span style={{ color: "var(--op-muted, var(--op-muted))" }}>—</span>}
        </span>
        {prob != null && <span className="op-kanban-card__prob">{prob}%</span>}
      </div>

      {prob != null && (
        <div className="op-kanban-card__progress" style={{ marginBottom: "0.5rem" }}>
          <div className="op-kanban-card__progress-fill" style={{
            width: `${prob}%`,
            background: prob >= 70 ? "var(--op-success, var(--op-chart-5))" : prob >= 40 ? "var(--op-warning, var(--op-warning))" : "var(--op-accent, var(--op-accent))"
          }} />
        </div>
      )}

      {closeDate && (
        <div className={`op-kanban-card__date${isOverdue ? " op-kanban-card__date--overdue" : ""}`}>
          <Icon name="calendar" size={11} color={isOverdue ? "var(--op-danger, var(--op-danger))" : "var(--op-muted, var(--op-muted))"} />
          {isOverdue ? `${t("common.overdue", "Overdue")} · ` : ""}{format(closeDate, "MMM d, yyyy")}
        </div>
      )}
    </div>
  );
}

/* ─── Kanban column ──────────────────────────────────────────────────────── */
function KanbanColumn({ stage, cards, onCardClick }: { stage: Stage; cards: Opp[]; onCardClick: (opp: Opp) => void }) {
  const { t } = useTranslation();
  const cfg = STAGE_CFG[stage];
  const val = cards.reduce((s, o) => s + Number(o.estimatedValue ?? 0), 0);
  const ids = cards.map(o => String(o.id));

  return (
    <div className="op-kanban-col">
      {/* Header */}
      <div className="op-kanban-col__header" style={{ borderBottom: `2px solid ${cfg.color}` }}>
        <div className="op-kanban-col__header-left">
          <span className="op-kanban-col__dot" style={{ background: cfg.color }} />
          <span className="op-kanban-col__title">{cfg.label}</span>
        </div>
        <span className="op-kanban-col__count">{cards.length}</span>
      </div>

      {/* Cards drop zone */}
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="op-kanban-col__drop-zone">
          {cards.length === 0
            ? <div className="op-kanban-col__empty">{t("leads.kanban.dropHere", "Drop here")}</div>
            : cards.map(opp => (
                <SortableKanbanCard key={String(opp.id)} opp={opp} onClick={() => onCardClick(opp)} />
              ))
          }
        </div>
      </SortableContext>

      {/* Footer */}
      {val > 0 && (
        <div className="op-kanban-col__header" style={{ color: cfg.textColor, background: cfg.bg }}>
          {fmt(val)}
        </div>
      )}
    </div>
  );
}

/* ─── Forecast view ──────────────────────────────────────────────────────── */
function ForecastView({ opps }: { opps: Opp[] }) {
  const { t } = useTranslation();
  const { data: forecastData } = useOpportunitiesForecast();
  const totals: { category: string; count: number; totalValue: number; weightedValue: number }[] =
    (forecastData as { totals?: { category: string; count: number; totalValue: number; weightedValue: number }[] } | undefined)?.totals ?? [];

  const [thirtyDaysAgo] = useState(() => new Date(Date.now() - 30 * 86400000));
  const prevOpps = opps.filter(o => o.createdAt && new Date(String(o.createdAt)) < thirtyDaysAgo);
  const prevByCategory = (cat: string) => prevOpps.filter(o => o.forecastCategory === cat);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div className="op-forecast-table-wrap">
        <div className="op-forecast-table__header">
          <Icon name="forecast" size={16} color="var(--op-accent, var(--op-accent))" />
          <span className="op-forecast-table__title">{t("leads.forecast_section.byCategory", "Forecast by Category")}</span>
          <span className="op-forecast-table__period">{t("leads.forecast_section.vsPrevious30Days", "vs. previous 30 days")}</span>
        </div>
        <table className="op-table">
          <thead>
            <tr>
              <th>{t("leads.forecast_section.table.category", "Category")}</th>
              <th style={{ textAlign: "right" }}>{t("leads.forecast_section.table.opportunities", "Opportunities")}</th>
              <th style={{ textAlign: "right" }}>{t("leads.forecast_section.table.totalValue", "Total Value")}</th>
              <th style={{ textAlign: "right" }}>{t("leads.forecast_section.table.weightedValue", "Weighted Value")}</th>
              <th style={{ textAlign: "right" }}>{t("leads.forecast_section.table.vsPrevPeriod", "vs. Prev Period")}</th>
            </tr>
          </thead>
          <tbody>
            {FORECAST_CATS.map((cat) => {
              const row = totals.find(t => t.category === cat);
              const cfg = FORECAST_CFG[cat];
              const prevCount = prevByCategory(cat).length;
              const prevVal = prevByCategory(cat).reduce((s, o) => s + Number(o.estimatedValue ?? 0), 0);
              const currentVal = row?.totalValue ?? 0;
              const delta = currentVal - prevVal;
              const deltaPositive = delta >= 0;

              return (
                <tr key={cat}>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <span style={{ width: "0.625rem", height: "0.625rem", borderRadius: "50%", background: cfg.color, flexShrink: 0 }} />
                      <div>
                        <div style={{ fontWeight: 600 }}>{cfg.label}</div>
                        <div style={{ fontSize: "0.6875rem", color: "var(--op-muted, var(--op-muted))" }}>{cfg.description}</div>
                      </div>
                    </div>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <span style={{ fontWeight: 600 }}>{row?.count ?? 0}</span>
                    {prevCount > 0 && <span style={{ fontSize: "0.6875rem", color: "var(--op-muted, var(--op-muted))", marginLeft: "0.25rem" }}>({prevCount} prev)</span>}
                  </td>
                  <td style={{ textAlign: "right", fontWeight: 700 }}>{fmt(currentVal)}</td>
                  <td style={{ textAlign: "right" }}>
                    <span className="op-stage-badge" style={{ background: cfg.bg, color: cfg.textColor }}>{fmt(row?.weightedValue ?? 0)}</span>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    {prevVal > 0 ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "0.2rem", fontSize: "0.75rem", fontWeight: 600, color: deltaPositive ? "var(--op-success, var(--op-chart-5))" : "var(--op-danger, var(--op-danger))" }}>
                        <Icon name={deltaPositive ? "arrowUp" : "arrowDown"} size={12} color={deltaPositive ? "var(--op-success, var(--op-chart-5))" : "var(--op-danger, var(--op-danger))"} />
                        {fmt(Math.abs(delta))}
                      </span>
                    ) : <span style={{ color: "var(--op-muted, var(--op-muted))", fontSize: "0.75rem" }}>—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{ background: "var(--op-bg, #f4f5f7)", borderTop: "2px solid var(--op-border, var(--op-gray-200))" }}>
              <td style={{ padding: "0.75rem 1rem", fontWeight: 700 }}>Total</td>
              <td style={{ padding: "0.75rem 1rem", textAlign: "right", fontWeight: 700 }}>{totals.reduce((s, t) => s + t.count, 0)}</td>
              <td style={{ padding: "0.75rem 1rem", textAlign: "right", fontWeight: 700 }}>{fmt(totals.reduce((s, t) => s + t.totalValue, 0))}</td>
              <td style={{ padding: "0.75rem 1rem", textAlign: "right", fontWeight: 700, color: "var(--op-accent, var(--op-accent))" }}>{fmt(totals.reduce((s, t) => s + t.weightedValue, 0))}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Category breakdown bars */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <span className="op-section-card__title">Pipeline Distribution</span>
        </div>
        <div className="op-section-card__body">
          {(() => {
            const grandTotal = totals.reduce((s, t) => s + t.totalValue, 0);
            return FORECAST_CATS.map(cat => {
              const row = totals.find(t => t.category === cat);
              const val = row?.totalValue ?? 0;
              const pct = grandTotal > 0 ? (val / grandTotal) * 100 : 0;
              const cfg = FORECAST_CFG[cat];
              return (
                <div key={cat} style={{ marginBottom: "0.625rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                    <span style={{ fontSize: "0.75rem", fontWeight: 600 }}>{cfg.label}</span>
                    <span style={{ fontSize: "0.75rem", color: "var(--op-muted, var(--op-muted))" }}>{fmt(val)} ({pct.toFixed(0)}%)</span>
                  </div>
                  <div className="op-progress-bar">
                    <div className="op-progress-bar__fill" style={{ width: `${pct}%`, background: cfg.color, transition: "width 0.4s" }} />
                  </div>
                </div>
              );
            });
          })()}
        </div>
      </div>
    </div>
  );
}

/* ─── Main page ──────────────────────────────────────────────────────────── */
type ViewMode = "kanban" | "list" | "forecast";

export default function OpportunitiesList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [view, setView] = useState<ViewMode>("kanban");
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<Stage | "">("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [localOpps, setLocalOpps] = useState<Opp[] | null>(null);

  const { data, isLoading } = useOpportunities();
  const updateOpportunity = useUpdateOpportunity();

  const serverOpps: Opp[] = React.useMemo(() => {
    const d = data as Opp[] | { items?: Opp[]; opportunities?: Opp[]; data?: Opp[] } | undefined;
    if (!d) return [];
    if (Array.isArray(d)) return d;
    if ((d as { items?: Opp[] }).items) return (d as { items?: Opp[] }).items!;
    return (d as { opportunities?: Opp[]; data?: Opp[] }).opportunities ?? (d as { opportunities?: Opp[]; data?: Opp[] }).data ?? [];
  }, [data]);
  const opps = localOpps ?? serverOpps;

  // Sync local state when server data changes (and no drag in progress)
  React.useEffect(() => {
    if (!activeId) setLocalOpps(null);
  }, [serverOpps, activeId]);  

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  /* ── Derived metrics ── */
  const pipeline = opps.filter(o => !["closed_won","closed_lost"].includes(String(o.stage)));
  const totalPipeline = pipeline.reduce((s, o) => s + Number(o.estimatedValue ?? 0), 0);
  const wonValue = opps.filter(o => o.stage === "closed_won").reduce((s, o) => s + Number(o.estimatedValue ?? 0), 0);
  const winRate = opps.filter(o => ["closed_won","closed_lost"].includes(String(o.stage))).length > 0
    ? Math.round(opps.filter(o => o.stage === "closed_won").length / opps.filter(o => ["closed_won","closed_lost"].includes(String(o.stage))).length * 100)
    : 0;

  const byStage = (s: string) => opps.filter(o => o.stage === s);

  /* ── Filtered list ── */
  const filtered = opps.filter(o => {
    if (stageFilter && o.stage !== stageFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return String(o.name ?? "").toLowerCase().includes(q) || String(o.companyName ?? "").toLowerCase().includes(q);
    }
    return true;
  });

  /* ── DnD handlers ── */
  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
    setLocalOpps(serverOpps); // snapshot for optimistic update
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveId(null);

    if (!over) return;

    // Determine target stage: over.id could be a card id or a column stage id
    const overId = String(over.id);
    const targetStage = (STAGES as readonly string[]).includes(overId)
      ? (overId as Stage)
      : (opps.find(o => String(o.id) === overId)?.stage as Stage | undefined);

    if (!targetStage) return;

    const draggedOpp = opps.find(o => String(o.id) === String(active.id));
    if (!draggedOpp || draggedOpp.stage === targetStage) return;

    // Optimistic update
    setLocalOpps(prev => (prev ?? serverOpps).map(o =>
      String(o.id) === String(active.id) ? { ...o, stage: targetStage } : o
    ));

    updateOpportunity.mutate(
      { id: String(draggedOpp.id), stage: targetStage },
      { onError: () => setLocalOpps(null) }
    );
  }

  const activeOpp = activeId ? opps.find(o => String(o.id) === activeId) : null;

  const VIEW_BTNS: { id: ViewMode; icon: string; label: string }[] = [
    { id: "kanban",   icon: "board",    label: t("leads.views.board", "Board") },
    { id: "list",     icon: "list",     label: t("leads.views.list", "List") },
    { id: "forecast", icon: "forecast", label: t("leads.views.forecast", "Forecast") },
  ];

  return (
    <div className="op-page" style={{ gap: "var(--space-5)" }}>

      {/* ── Page header ── */}
      <div className="op-page-header">
        <div className="op-page-icon-header">
          <div className="op-page-icon">
            <Icon name="opportunity" size={22} color="var(--op-white)" />
          </div>
          <div className="op-page-icon__info">
            <h1 className="op-page-icon__title">{t("leads.opportunitiesList", "Opportunities")}</h1>
            <p className="op-page-icon__subtitle">
              {opps.length} {opps.length === 1 ? "opportunity" : "opportunities"} · Pipeline {fmt(totalPipeline)}
            </p>
          </div>
        </div>
        <div className="op-header-actions">
          {/* View toggle */}
          <div className="op-view-toggle">
            {VIEW_BTNS.map(v => (
              <button key={v.id} type="button" onClick={() => setView(v.id)}
                className={`op-view-toggle__btn${view === v.id ? " is-active" : ""}`}>
                <Icon name={v.icon} size={14} color={view === v.id ? "var(--op-white)" : "var(--op-muted, var(--op-muted))"} />
                {v.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => navigate("/leads/opportunities/new")} className="op-btn op-btn--primary op-btn--sm">
            <Icon name="add" size={14} color="var(--op-white)" />
            {t("leads.newOpportunity", "New Opportunity")}
          </button>
        </div>
      </div>

      {/* ── Metric cards ── */}
      <div className="op-metric-cards">
        <MetricCard icon="chart"    label={t("leads.metrics.totalPipeline", "Total Pipeline")}  value={fmt(totalPipeline)} sub={t("leads.metrics.openCount", "{{count}} open", { count: pipeline.length })}       color="var(--op-accent, var(--op-accent))"    />
        <MetricCard icon="trophy"   label={t("leads.metrics.closedWon", "Closed Won")}      value={fmt(wonValue)}      sub={t("leads.metrics.dealsCount", "{{count}} deals", { count: opps.filter(o=>o.stage==="closed_won").length })} color="var(--op-success, var(--op-chart-5))" />
        <MetricCard icon="dollar"   label={t("leads.metrics.winRate", "Win Rate")}        value={`${winRate}%`}      sub={t("leads.metrics.ofClosedDeals", "of closed deals")}                  color="var(--op-chart-3)"   />
        <MetricCard icon="calendar" label={t("leads.metrics.closingSoon", "Closing Soon")}    value={String(opps.filter(o => { const d = o.closeDate ? new Date(String(o.closeDate)) : null; const now = new Date(); const in30 = new Date(now.getTime()+30*86400000); return d && d >= now && d <= in30 && !["closed_won","closed_lost"].includes(String(o.stage)); }).length)} sub={t("leads.metrics.within30Days", "within 30 days")} color="var(--op-warning, var(--op-warning))" />
      </div>

      {/* ── Filters (hidden on forecast view) ── */}
      {view !== "forecast" && (
        <div className="op-filter-bar">
          <div className="op-filter-bar__field">
            <span className="op-filter-bar__search-icon">
              <Icon name="search" size={14} color="var(--op-muted, var(--op-muted))" />
            </span>
            <input
              type="search"
              className="op-input"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t("leads.searchOpportunitiesPlaceholder", "Search opportunities…")}
              style={{ paddingLeft: "2rem" }}
            />
          </div>
          <div style={{ display: "flex", gap: "0.375rem", flexWrap: "wrap" }}>
            {STAGES.map(s => {
              const cfg = STAGE_CFG[s];
              const active = stageFilter === s;
              return (
                <button key={s} type="button" onClick={() => setStageFilter(active ? "" : s)}
                  className="op-btn op-btn--sm"
                  style={{
                    border: `1px solid ${active ? cfg.color : "var(--op-border, var(--op-gray-200))"}`,
                    background: active ? cfg.bg : "var(--op-surface, #fff)",
                    color: active ? cfg.textColor : "var(--op-muted, var(--op-muted))",
                    display: "flex", alignItems: "center", gap: "0.25rem",
                    height: "2rem", padding: "0 0.625rem",
                  }}>
                  <span style={{ width: "0.4375rem", height: "0.4375rem", borderRadius: "50%", background: cfg.color, flexShrink: 0 }} />
                  {cfg.label}
                  <span style={{ fontSize: "0.6875rem", opacity: 0.7 }}>({byStage(s).length})</span>
                </button>
              );
            })}
            {(search || stageFilter) && (
              <button type="button" onClick={() => { setSearch(""); setStageFilter(""); }}
                className="op-btn op-btn--ghost op-btn--sm">
                <Icon name="close" size={12} color="var(--op-muted, var(--op-muted))" />
                {t("actions.clear", "Clear")}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Loading ── */}
      {isLoading && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "16rem" }}>
          <div className="op-spinner op-spinner--md" />
        </div>
      )}

      {/* ── Kanban board with DnD ── */}
      {!isLoading && view === "kanban" && (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
          <div className="op-kanban-board" style={{ display: "grid", gridTemplateColumns: `repeat(${STAGES.length}, minmax(220px, 1fr))`, gap: "var(--space-3)" }}>
            {STAGES.map(stage => (
              <KanbanColumn
                key={stage}
                stage={stage}
                cards={byStage(stage)}
                onCardClick={opp => navigate(`/leads/opportunities/${String(opp.id)}`)}
              />
            ))}
          </div>
          <DragOverlay>
            {activeOpp ? (
              <div style={{ opacity: 0.9, transform: "rotate(2deg)" }}>
                <KanbanCardInner opp={activeOpp} onClick={() => {}} />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {/* ── List view ── */}
      {!isLoading && view === "list" && (
        filtered.length === 0
          ? <div className="op-section-card" style={{ padding: "var(--space-12)", textAlign: "center" }}>
              <div className="op-empty-state__icon" style={{ margin: "0 auto 1rem" }}>
                <Icon name="opportunity" size={24} color="var(--op-accent, var(--op-accent))" />
              </div>
              <div className="op-empty-state__title">
                {t("leads.noOpportunities.title", "No opportunities found")}
              </div>
              <div className="op-empty-state__description">
                {search || stageFilter
                  ? t("leads.noOpportunities.tryAdjustFilters", "Try adjusting your filters")
                  : t("leads.noOpportunities.createFirst", "Create your first opportunity to get started")}
              </div>
              {!search && !stageFilter && (
                <button type="button" onClick={() => navigate("/leads/opportunities/new")} className="op-btn op-btn--primary op-btn--sm" style={{ marginTop: "var(--space-5)" }}>
                  <Icon name="add" size={14} color="var(--op-white)" />
                  {t("leads.newOpportunity", "New Opportunity")}
                </button>
              )}
            </div>
          : <div className="op-table-container">
              <table className="op-table">
                <thead>
                  <tr>
                    <th>{t("leads.table.name", "Name")}</th>
                    <th>{t("leads.table.company", "Company")}</th>
                    <th>{t("leads.table.stage", "Stage")}</th>
                    <th>{t("leads.table.forecast", "Forecast")}</th>
                    <th style={{ textAlign: "right" }}>{t("leads.table.value", "Value")}</th>
                    <th>{t("leads.table.probability", "Probability")}</th>
                    <th>{t("leads.table.closeDate", "Close Date")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((opp) => {
                    const closeDate = opp.closeDate ? new Date(String(opp.closeDate)) : null;
                    const isOverdue = closeDate && closeDate < new Date() && !["closed_won","closed_lost"].includes(String(opp.stage));
                    const cat = String(opp.forecastCategory ?? "pipeline") as ForecastCat;
                    const catCfg = FORECAST_CFG[cat] ?? FORECAST_CFG.pipeline;
                    return (
                      <tr key={String(opp.id)} onClick={() => navigate(`/leads/opportunities/${String(opp.id)}`)}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
                            <div style={{ width: "1.75rem", height: "1.75rem", borderRadius: "var(--radius-md)", background: "var(--op-accent, var(--op-accent))", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                              <Icon name="opportunity" size={12} color="var(--op-white)" />
                            </div>
                            <span className="op-table-link">{String(opp.name ?? "—")}</span>
                          </div>
                        </td>
                        <td style={{ color: "var(--op-muted, var(--op-muted))" }}>{String(opp.companyName ?? "—")}</td>
                        <td><StageBadge stage={String(opp.stage)} /></td>
                        <td>
                          <span className="op-stage-badge" style={{ background: catCfg.bg, color: catCfg.textColor }}>
                            <span className="op-stage-badge__dot" style={{ background: catCfg.color }} />
                            {catCfg.label}
                          </span>
                        </td>
                        <td style={{ textAlign: "right", fontWeight: 700 }}>
                          {opp.estimatedValue ? fmt(Number(opp.estimatedValue)) : <span style={{ color: "var(--op-muted, var(--op-muted))" }}>—</span>}
                        </td>
                        <td>
                          {opp.closeProbability != null ? (
                            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                              <div className="op-progress-bar" style={{ flex: 1, minWidth: "3rem" }}>
                                <div className="op-progress-bar__fill" style={{
                                  width: `${opp.closeProbability}%`,
                                  background: Number(opp.closeProbability) >= 70 ? "var(--op-success, var(--op-chart-5))" : Number(opp.closeProbability) >= 40 ? "var(--op-warning, var(--op-warning))" : "var(--op-accent, var(--op-accent))"
                                }} />
                              </div>
                              <span style={{ fontSize: "0.75rem", color: "var(--op-muted, var(--op-muted))", flexShrink: 0 }}>{String(opp.closeProbability)}%</span>
                            </div>
                          ) : <span style={{ color: "var(--op-muted, var(--op-muted))" }}>—</span>}
                        </td>
                        <td style={{ fontSize: "0.75rem", color: isOverdue ? "var(--op-danger, var(--op-danger))" : "var(--op-muted, var(--op-muted))", fontWeight: isOverdue ? 600 : 400 }}>
                          {closeDate ? format(closeDate, "MMM d, yyyy") : "—"}
                          {isOverdue && <span style={{ marginLeft: "0.375rem", fontSize: "0.6875rem" }}>{t("common.overdue", "Overdue")}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
      )}

      {/* ── Forecast view ── */}
      {!isLoading && view === "forecast" && <ForecastView opps={opps} />}
    </div>
  );
}
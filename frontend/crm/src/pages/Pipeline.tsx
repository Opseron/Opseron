import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  DragOverEvent,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useDroppable } from "@dnd-kit/core";
import { toast } from "sonner";
import { format } from "date-fns";
import { customFetch } from "@workspace/api-client-react";
import SidePanel from "@shared/components/SidePanel";

/* ─── Stage config ───────────────────────────────────────────────────────── */
const STAGE_IDS = ["prospect", "qualification", "proposal", "negotiation", "closed_won", "closed_lost"] as const;

const STAGE_META: Record<string, { color: string; defaultProb: number }> = {
  prospect: { color: "var(--op-info)", defaultProb: 10 },
  qualification: { color: "var(--op-warning)", defaultProb: 25 },
  proposal: { color: "var(--op-chart-3)", defaultProb: 50 },
  negotiation: { color: "var(--op-chart-2)", defaultProb: 75 },
  closed_won: { color: "var(--op-success)", defaultProb: 100 },
  closed_lost: { color: "var(--op-danger)", defaultProb: 0 },
};

/* ─── Types ──────────────────────────────────────────────────────────────── */
interface Opportunity {
  id: string;
  name: string;
  companyName: string;
  stage: string;
  estimatedValue?: string | number | null;
  probability?: number | null;
  closeProbability?: number | null;
  closeDate?: string | null;
  forecastCategory?: string;
  ownerId?: string;
  currency?: string;
}

interface Filters {
  owner: string;
  forecastCategory: string;
  closeDateFrom: string;
  closeDateTo: string;
}

/* ─── Stage labels helper ────────────────────────────────────────────────── */
function getStages(t: (k: string, def: string) => string) {
  return STAGE_IDS.map(id => ({
    id,
    label:
      id === "prospect" ? t("crm.stage.prospect", "Prospect") :
      id === "qualification" ? t("crm.stage.qualification", "Qualification") :
      id === "proposal" ? t("crm.stage.proposal", "Proposal") :
      id === "negotiation" ? t("crm.stage.negotiation", "Negotiation") :
      id === "closed_won" ? t("crm.stage.closedWon", "Closed Won") :
      t("crm.stage.closedLost", "Closed Lost"),
    ...STAGE_META[id],
  }));
}

/* ─── Helpers ────────────────────────────────────────────────────────────── */
const fmt = (v: number, _currency = "USD") => {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(0)}K`;
  return v.toLocaleString();
};

/* ─── Skeleton ───────────────────────────────────────────────────────────── */
function SkeletonBar({ w = "100%", h = 12 }: { w?: string | number; h?: number }) {
  return (
    <div className="op-skeleton" style={{ width: w, height: h }} />
  );
}

/* ─── Pipeline Summary Bar ───────────────────────────────────────────────── */
function PipelineSummaryBar({ grouped, isLoading }: { grouped: Record<string, Opportunity[]>; isLoading: boolean }) {
  const { t } = useTranslation();
  const stages = getStages(t);
  const totalAll = stages.reduce((sum, s) =>
    sum + (grouped[s.id] ?? []).reduce((sv, o) => sv + Number(o.estimatedValue ?? 0), 0), 0);

  return (
    <div className="op-filter-bar" style={{ display: "flex", flexWrap: "wrap", gap: "1.5rem", alignItems: "flex-start", padding: "0.75rem 1rem", borderRadius: 12, background: "var(--op-surface)", border: "1px solid var(--op-border)" }}>
      {isLoading
        ? stages.map(s => (
            <div key={s.id} style={{ flex: "0 0 auto", minWidth: "10rem" }}>
              <SkeletonBar h={10} w="60%" />
              <div className="op-mt-xs"><SkeletonBar h={18} w="80%" /></div>
            </div>
          ))
        : stages.map(stage => {
            const opps = grouped[stage.id] ?? [];
            const stageValue = opps.reduce((s, o) => s + Number(o.estimatedValue ?? 0), 0);
            const pct = totalAll > 0 ? (stageValue / totalAll) * 100 : 0;
            return (
              <div key={stage.id} style={{ flex: "0 0 auto", minWidth: "10rem" }}>
                <div className="op-inline op-inline--align-center op-gap-xs op-mb-xs">
                  <span className="op-w-2 op-h-2 op-rounded-full op-flex-shrink-0" style={{ background: stage.color }} />
                  <span className="op-text-xs op-text-muted op-font-semibold op-whitespace-nowrap">{stage.label}</span>
                </div>
                <div className="op-text-sm op-font-bold op-text-text op-mb-xs">{stageValue > 0 ? fmt(stageValue) : "—"}</div>
                <div className="op-h-1 op-rounded-sm op-overflow-hidden" style={{ background: "var(--op-border)" }}>
                  <div style={{ height: "100%", width: `${pct}%`, background: stage.color, borderRadius: 2, transition: "width 0.4s" }} />
                </div>
                <div className="op-text-[0.65rem] op-text-muted op-mt-xs">
                  {opps.length} {opps.length === 1 ? t("crm.pipeline.deal", "deal") : t("crm.pipeline.deals", "deals")}
                </div>
              </div>
);
          })
      }
    </div>
  );
}

/* ─── Filter Bar ─────────────────────────────────────────────────────────── */
function FilterBar({
  filters,
  onChange,
  owners,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  owners: string[];
}) {
  const { t } = useTranslation();

  return (
    <div className="op-filter-bar op-flex op-flex-wrap op-gap-sm op-px-lg op-py-md op-rounded-lg op-bg-surface op-border">
      <select className="op-select" value={filters.owner} onChange={e => onChange({ ...filters, owner: e.target.value })}>
        <option value="">{t("crm.pipeline.allOwners", "All Owners")}</option>
        {owners.map(o => <option key={o} value={o}>{o}</option>)}
      </select>

      <select className="op-select" value={filters.forecastCategory} onChange={e => onChange({ ...filters, forecastCategory: e.target.value })}>
        <option value="">{t("crm.pipeline.allForecast", "All Forecast")}</option>
        <option value="pipeline">{t("crm.pipeline.pipeline", "Pipeline")}</option>
        <option value="best_case">{t("crm.pipeline.bestCase", "Best Case")}</option>
        <option value="commit">{t("crm.pipeline.commit", "Commit")}</option>
        <option value="closed_won">{t("crm.pipeline.closedWon", "Closed Won")}</option>
        <option value="closed_lost">{t("crm.pipeline.closedLost", "Closed Lost")}</option>
      </select>

      <input
        type="date"
        className="op-input"
        value={filters.closeDateFrom}
        onChange={e => onChange({ ...filters, closeDateFrom: e.target.value })}
        title={t("crm.pipeline.closeDateFrom", "Close date from")}
        aria-label={t("crm.pipeline.closeDateFrom", "Close date from")}
      />
      <input
        type="date"
        className="op-input"
        value={filters.closeDateTo}
        onChange={e => onChange({ ...filters, closeDateTo: e.target.value })}
        title={t("crm.pipeline.closeDateTo", "Close date to")}
        aria-label={t("crm.pipeline.closeDateTo", "Close date to")}
      />

      {(filters.owner || filters.forecastCategory || filters.closeDateFrom || filters.closeDateTo) && (
        <button
          className="op-btn op-btn--ghost op-btn--sm op-text-muted"
          onClick={() => onChange({ owner: "", forecastCategory: "", closeDateFrom: "", closeDateTo: "" })}
        >
          {t("crm.pipeline.clearFilters", "Clear filters")}
        </button>
      )}
    </div>
  );
}

/* ─── Probability Badge ──────────────────────────────────────────────────── */
function ProbBadge({ prob }: { prob?: number | null }) {
  if (prob == null) return null;
  const color = prob >= 70 ? "var(--op-success)" : prob >= 40 ? "var(--op-warning)" : "var(--op-danger)";
  const bg = prob >= 70 ? "var(--op-success-bg)" : prob >= 40 ? "var(--op-warning-bg)" : "var(--op-danger-bg)";
  return (
    <span className="op-badge op-badge--sm" style={{ background: bg, color, borderColor: color + "44" }}>
      {prob}%
    </span>
  );
}

/* ─── Opportunity Card ───────────────────────────────────────────────────── */
function OpportunityCard({ opp, isDragging: _isDragging }: { opp: Opportunity; isDragging?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { attributes, listeners, setNodeRef } = useSortable({ id: opp.id });

  const closeDate = opp.closeDate ? new Date(opp.closeDate) : null;
  const isOverdue = closeDate && closeDate < new Date() && !["closed_won", "closed_lost"].includes(opp.stage);
  const prob = opp.probability ?? opp.closeProbability ?? null;
  const value = opp.estimatedValue != null ? Number(opp.estimatedValue) : null;

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => navigate(`/leads/opportunities/${opp.id}`)}
      role="button"
      aria-label={`Opportunity: ${opp.name}`}
      className="op-card op-card--pad-sm op-stack op-gap-sm"
    >
      {/* Deal name */}
      <div className="op-font-semibold op-text-sm op-text-text op-truncate">{opp.name}</div>

      {/* Company */}
      <div className="op-text-xs op-text-muted">{opp.companyName}</div>

      {/* Value + probability */}
      <div className="op-inline op-inline--justify-between">
        <span className="op-text-sm op-font-bold op-text-text">{value != null ? fmt(value) : "—"}</span>
        <ProbBadge prob={prob} />
      </div>

      {/* Probability bar */}
      {prob != null && (
        <div className="op-rounded-sm" style={{ height: 3, background: "var(--op-border)", overflow: "hidden" }}>
          <div style={{
            height: "100%",
            width: `${prob}%`,
            background: prob >= 70 ? "var(--op-success)" : prob >= 40 ? "var(--op-warning)" : "var(--op-accent-dk)",
            borderRadius: 2,
            transition: "width 0.3s",
          }} />
        </div>
      )}

      {/* Close date */}
      {closeDate && (
        <div className="op-inline op-inline--align-center op-gap-xs op-text-xs" style={{ color: isOverdue ? "var(--op-danger)" : "var(--op-text-muted)" }}>
          <svg width={10} height={10} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M20 3h-1V1h-2v2H7V1H5v2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 18H4V8h16v13z"
              fill={isOverdue ? "var(--op-danger)" : "var(--op-text-muted)"} />
          </svg>
          {isOverdue ? t("crm.pipeline.overdue", "Overdue") + " · " : ""}{format(closeDate, "MMM d, yyyy")}
        </div>
      )}
    </div>
  );
}

/* ─── Kanban Column ──────────────────────────────────────────────────────── */
function KanbanColumn({
  stage,
  opps,
  isOver,
  isLoading,
  onAddOpportunity,
}: {
  stage: { id: string; label: string; color: string; defaultProb: number };
  opps: Opportunity[];
  isOver: boolean;
  isLoading: boolean;
  onAddOpportunity: (stageId: string) => void;
}) {
  const { t } = useTranslation();
  const { setNodeRef } = useDroppable({ id: stage.id });
  const stageValue = opps.reduce((s, o) => s + Number(o.estimatedValue ?? 0), 0);

return (
    <div
      ref={setNodeRef}
      className="op-card op-flex op-flex-col op-overflow-hidden"
      style={{
        flex: "0 0 260px",
        minWidth: 260,
        background: isOver ? "var(--op-surface-raised)" : "var(--op-surface)",
        border: `2px solid ${isOver ? stage.color : "var(--op-border)"}`,
        borderRadius: "var(--op-radius-lg)",
        transition: "border-color 0.15s, background 0.15s",
        maxHeight: "calc(100vh - 280px)",
      }}
    >
      {/* Column header */}
      <div className="op-section__header op-px-lg op-py-md op-border-b op-flex-shrink-0">
        <div className="op-inline op-inline--align-center op-gap-sm">
          <span className="op-w-2 op-h-2 op-rounded-full op-flex-shrink-0" style={{ background: stage.color }} />
          <span className="op-font-semibold op-text-sm op-text-text">{stage.label}</span>
          <span className="op-badge op-badge--sm op-bg-surface-raised op-text-muted">{opps.length}</span>
        </div>
        <div className="op-inline op-inline--align-center op-gap-xs">
          {stageValue > 0 && <span className="op-text-xs op-font-semibold op-text-muted">{fmt(stageValue)}</span>}
          {/* + button to add opportunity in this stage */}
          <button
            type="button"
            aria-label={t("crm.pipeline.addOpportunity", "Add opportunity")}
            title={t("crm.pipeline.addOpportunity", "Add opportunity")}
            onClick={() => onAddOpportunity(stage.id)}
            className="op-btn op-btn--icon op-rounded-full op-border op-bg-transparent op-text-muted op-transition-colors"
            style={{ width: 22, height: 22 }}
            onMouseEnter={e => { e.currentTarget.style.background = stage.color + "22"; e.currentTarget.style.color = stage.color; }}
            onMouseLeave={e => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "var(--op-text-muted)"; }}
          >
            +
          </button>
        </div>
      </div>

      {/* Cards */}
      <div className="op-p-md op-overflow-y-auto op-flex-1">
        {isLoading ? (
          Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="op-card op-card--pad-md op-mb-sm">
              <SkeletonBar h={14} w="80%" />
              <div className="op-mt-xs"><SkeletonBar h={10} w="60%" /></div>
              <div className="op-mt-xs"><SkeletonBar h={10} w="40%" /></div>
            </div>
          ))
        ) : (
          <SortableContext items={opps.map(o => o.id)} strategy={verticalListSortingStrategy}>
            {opps.map(opp => <OpportunityCard key={opp.id} opp={opp} />)}
          </SortableContext>
        )}
        {!isLoading && opps.length === 0 && (
          <div className="op-text-center op-text-xs op-text-muted op-py-xl op-border op-border-dashed op-rounded-md">
            {t("crm.pipeline.dropHere", "Drop here")}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Main Page ──────────────────────────────────────────────────────────── */
export default function Pipeline() {
  const { t } = useTranslation();
  const stages = useMemo(() => getStages(t), [t]);
  const qc = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>({
    owner: "", forecastCategory: "", closeDateFrom: "", closeDateTo: "",
  });
  // New opportunity SidePanel state — null = closed, string = pre-filled stage id
  const [newOppStage, setNewOppStage] = useState<string | null>(null);
  const [newOppForm, setNewOppForm] = useState({ name: "", estimatedValue: "", closeDate: "", owner: "" });

  const { data: grouped = {}, isLoading, error, refetch } = useQuery<Record<string, Opportunity[]>>({
    queryKey: ["opportunities-kanban"],
    queryFn: () => customFetch<Record<string, Opportunity[]>>("/api/leads/opportunities/kanban"),
    staleTime: 30_000,
    retry: 2,
  });

  const createOpportunity = useMutation({
    mutationFn: (data: { name: string; stage: string; estimatedValue?: string; closeDate?: string; owner?: string }) =>
      customFetch<Opportunity>("/api/leads/opportunities", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["opportunities-kanban"] });
      setNewOppStage(null);
      setNewOppForm({ name: "", estimatedValue: "", closeDate: "", owner: "" });
      toast.success(t("crm.opportunityCreated", "Opportunity created"));
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t("crm.opportunityCreateFailed", "Failed to create opportunity")),
  });

  const updateStage = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      customFetch<unknown>(`/api/leads/opportunities/${id}`, { method: "PATCH", body: JSON.stringify({ stage }) }),
    onMutate: async ({ id, stage }) => {
      await qc.cancelQueries({ queryKey: ["opportunities-kanban"] });
      const prev = qc.getQueryData<Record<string, Opportunity[]>>(["opportunities-kanban"]);
      qc.setQueryData<Record<string, Opportunity[]>>(["opportunities-kanban"], old => {
        if (!old) return old;
        const next = { ...old };
        let moved: Opportunity | undefined;
        for (const s of stages) {
          const arr = next[s.id] ?? [];
          const idx = arr.findIndex(o => o.id === id);
          if (idx !== -1) {
            moved = arr[idx];
            next[s.id] = arr.filter(o => o.id !== id);
            break;
          }
        }
        if (moved) {
          next[stage] = [...(next[stage] ?? []), { ...moved, stage }];
        }
        return next;
      });
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(["opportunities-kanban"], ctx.prev);
      toast.error(t("crm.pipeline.failedToMove", "Failed to move opportunity"));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["opportunities-kanban"] }),
  });

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const allOpps = useMemo(() => Object.values(grouped).flat(), [grouped]);
  const activeCard = activeId ? allOpps.find(o => o.id === activeId) : null;

  const owners = useMemo(() =>
    [...new Set(allOpps.map(o => o.ownerId).filter(Boolean) as string[])].sort(), [allOpps]);

  const filteredGrouped = useMemo(() => {
    const result: Record<string, Opportunity[]> = {};
    for (const stage of stages) {
      result[stage.id] = (grouped[stage.id] ?? []).filter(opp => {
        if (filters.owner && opp.ownerId !== filters.owner) return false;
        if (filters.forecastCategory && opp.forecastCategory !== filters.forecastCategory) return false;
        if (filters.closeDateFrom && opp.closeDate) {
          if (new Date(opp.closeDate) < new Date(filters.closeDateFrom)) return false;
        }
        if (filters.closeDateTo && opp.closeDate) {
          if (new Date(opp.closeDate) > new Date(filters.closeDateTo)) return false;
        }
        return true;
      });
    }
    return result;
  }, [grouped, filters, stages]);

  const filteredTotal = useMemo(() => Object.values(filteredGrouped).flat().length, [filteredGrouped]);

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function handleDragOver(event: DragOverEvent) {
    setOverId(event.over ? String(event.over.id) : null);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null);
    setOverId(null);
    const { active, over } = event;
    if (!over) return;

    const draggedId = String(active.id);
    const overedId = String(over.id);

    const currentStage = stages.find(s => (grouped[s.id] ?? []).some(o => o.id === draggedId));
    if (!currentStage) return;

    let targetStage = stages.find(s => s.id === overedId);
    if (!targetStage) {
      targetStage = stages.find(s => (grouped[s.id] ?? []).some(o => o.id === overedId));
    }

    if (!targetStage || targetStage.id === currentStage.id) return;
    updateStage.mutate({ id: draggedId, stage: targetStage.id });
  }

  function getOverStageId(): string | null {
    if (!overId) return null;
    if (stages.some(s => s.id === overId)) return overId;
    const stage = stages.find(s => (grouped[s.id] ?? []).some(o => o.id === overId));
    return stage?.id ?? null;
  }
  const overStageId = getOverStageId();

  return (
    <div className="op-page">
      {/* Header */}
      <div className="op-page-header__row">
        <div>
          <h1 className="op-page-header__title">{t("crm.pipeline", "Opportunity Pipeline")}</h1>
          <p className="op-page-header__sub">{t("crm.pipelineDesc", "Drag opportunities between stages to update their status")}</p>
        </div>
        <div className="op-page-header__actions">
          <span className="op-text-sm op-text-muted">
            {filteredTotal} {filteredTotal === 1 ? t("crm.pipeline.deal", "deal") : t("crm.pipeline.deals", "deals")}
          </span>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => setNewOppStage("prospect")}
          >
            {t("crm.pipeline.newOpportunity", "New Opportunity")}
          </button>
        </div>
      </div>

      {/* Summary bar */}
      <PipelineSummaryBar grouped={filteredGrouped} isLoading={isLoading} />

      {/* Filters */}
      <FilterBar filters={filters} onChange={setFilters} owners={owners} />

      {/* Kanban board */}
      {error ? (
        <div className="op-alert op-alert--danger op-rounded-lg op-p-xl op-text-center">
          <div className="op-font-semibold op-mb-xs">{t("crm.pipeline.failedToLoad", "Failed to load pipeline")}</div>
          <div className="op-text-sm op-text-muted op-mb-md">
            {error instanceof Error ? error.message : t("crm.pipeline.unableToFetch", "Unable to fetch opportunity data")}
          </div>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => refetch()}
          >
            {t("common.retry", "Retry")}
          </button>
        </div>
      ) : (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div className="op-flex" style={{ display: "flex", gap: "1rem", overflowX: "auto", paddingBottom: "1rem", alignItems: "flex-start", WebkitOverflowScrolling: "touch" }}>
          {stages.map(stage => (
            <KanbanColumn
              key={stage.id}
              stage={stage}
              opps={filteredGrouped[stage.id] ?? []}
              isOver={overStageId === stage.id}
              isLoading={isLoading}
              onAddOpportunity={(stageId) => setNewOppStage(stageId)}
            />
          ))}
        </div>

        <DragOverlay>
          {activeCard ? <OpportunityCard opp={activeCard} isDragging /> : null}
        </DragOverlay>
      </DndContext>
      )}

      {/* New Opportunity SidePanel */}
      <SidePanel
        open={newOppStage !== null}
        onClose={() => { setNewOppStage(null); setNewOppForm({ name: "", estimatedValue: "", closeDate: "", owner: "" }); }}
        width={480}
        title={t("crm.newOpportunity", "New Opportunity")}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newOppStage) return;
            createOpportunity.mutate({
              name: newOppForm.name,
              stage: newOppStage,
              estimatedValue: newOppForm.estimatedValue || undefined,
              closeDate: newOppForm.closeDate || undefined,
              owner: newOppForm.owner || undefined,
            });
          }}
          className="op-stack op-gap-md"
        >
          <div className="op-form-field">
            <label className="op-form-field__label" htmlFor="opp-name">{t("crm.opportunityName", "Opportunity Name")} *</label>
            <input
              id="opp-name"
              className="op-input"
              value={newOppForm.name}
              onChange={e => setNewOppForm(f => ({ ...f, name: e.target.value }))}
              required
              autoFocus
            />
          </div>

          <div className="op-form-field">
            <label className="op-form-field__label" htmlFor="opp-stage">{t("crm.stage", "Stage")}</label>
            <select
              id="opp-stage"
              className="op-select"
              value={newOppStage ?? "prospect"}
              onChange={e => setNewOppStage(e.target.value)}
            >
              {stages.map(s => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </div>

          <div className="op-form-field">
            <label className="op-form-field__label" htmlFor="opp-value">
              {t("crm.estimatedValue", "Estimated Value")}
            </label>
            <input
              id="opp-value"
              className="op-input"
              type="number"
              min="0"
              step="0.01"
              value={newOppForm.estimatedValue}
              onChange={e => setNewOppForm(f => ({ ...f, estimatedValue: e.target.value }))}
            />
          </div>

          <div className="op-form-field">
            <label className="op-form-field__label" htmlFor="opp-close">
              {t("crm.closeDate", "Close Date")}
            </label>
            <input
              id="opp-close"
              className="op-input"
              type="date"
              value={newOppForm.closeDate}
              onChange={e => setNewOppForm(f => ({ ...f, closeDate: e.target.value }))}
            />
          </div>

          <div className="op-form-field">
            <label className="op-form-field__label" htmlFor="opp-owner">
              {t("crm.owner", "Owner")}
            </label>
            <input
              id="opp-owner"
              className="op-input"
              value={newOppForm.owner}
              onChange={e => setNewOppForm(f => ({ ...f, owner: e.target.value }))}
              placeholder={t("crm.ownerPlaceholder", "User ID or name")}
            />
          </div>

          <div className="op-form-actions op-form-actions--right op-pt-sm">
            <button
              type="button"
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={() => { setNewOppStage(null); setNewOppForm({ name: "", estimatedValue: "", closeDate: "", owner: "" }); }}
            >
              {t("actions.cancel", "Cancel")}
            </button>
            <button
              type="submit"
              className="op-btn op-btn--primary op-btn--sm"
              disabled={createOpportunity.isPending || !newOppForm.name}
            >
              {createOpportunity.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
            </button>
          </div>
        </form>
      </SidePanel>
    </div>
  );
}


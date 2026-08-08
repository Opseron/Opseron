import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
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
  useDroppable,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { toast } from "sonner";
import { format } from "date-fns";
import { X, Star } from "lucide-react";
import { customFetch } from "@workspace/api-client-react";
import { LeadSidePanel } from "../components/LeadSidePanel";

/* ─── Stage config ───────────────────────────────────────────────────────── */
const STAGES = [
  { id: "new",         label: "New",          color: "var(--op-info)" },
  { id: "contacted",   label: "Contacted",    color: "var(--op-warning)" },
  { id: "qualified",   label: "Qualified",    color: "var(--op-success)" },
  { id: "proposal",    label: "Proposal",     color: "var(--op-chart-3)" },
  { id: "negotiation", label: "Negotiation",  color: "var(--op-chart-2)" },
  { id: "closed_won",  label: "Closed Won",   color: "var(--op-success)" },
  { id: "closed_lost", label: "Closed Lost",  color: "var(--op-danger)" },
];

/* ─── Types ──────────────────────────────────────────────────────────────── */
interface Lead {
  id: string;
  companyName: string;
  contactName: string;
  estimatedValue?: string | number | null;
  probability?: number | null;
  closeDate?: string | null;
  leadScore?: number;
  status: string;
  source?: string;
  owner?: string;
  territory?: string;
  product?: string;
}

/* ─── Helpers ────────────────────────────────────────────────────────────── */
const fmt = (v: number) =>
  v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(1)}M`
  : v >= 1000 ? `$${(v / 1000).toFixed(0)}K`
  : `$${v.toLocaleString()}`;

/* ─── Sub-components ─────────────────────────────────────────────────────── */
function LeadScoreBadge({ score }: { score?: number }) {
  if (score == null) return null;
  const color = score >= 70 ? "var(--op-success)" : score >= 40 ? "var(--op-warning)" : "var(--op-danger)";
  return (
    <span className="op-score-badge" style={{ background: color + "22", color, border: `1px solid ${color}44`, display: "inline-flex", alignItems: "center", gap: 4 }}>
      <Star size={12} fill="currentColor" /> {score}
    </span>
  );
}

function SkeletonBar({ w = "100%", h = 12 }: { w?: string | number; h?: number }) {
  return <div className="op-skeleton-bar" style={{ width: w, height: h }} />;
}

/* ─── Pipeline Summary Bar ───────────────────────────────────────────────── */
function PipelineSummaryBar({ grouped, isLoading }: { grouped: Record<string, Lead[]>; isLoading: boolean }) {
  const totalAll = STAGES.reduce((sum, s) => {
    return sum + (grouped[s.id] ?? []).reduce((sv, l) => sv + Number(l.estimatedValue ?? 0), 0);
  }, 0);

  return (
    <div className="op-pipeline-summary" style={{ marginBottom: "var(--op-space-4)" }}>
      {isLoading
        ? STAGES.map(s => (
            <div key={s.id} className="op-pipeline-summary__stage">
              <SkeletonBar h={10} w="60%" />
              <div style={{ marginTop: 4 }}><SkeletonBar h={18} w="80%" /></div>
            </div>
          ))
        : STAGES.map(stage => {
            const leads = grouped[stage.id] ?? [];
            const stageValue = leads.reduce((s, l) => s + Number(l.estimatedValue ?? 0), 0);
            const pct = totalAll > 0 ? (stageValue / totalAll) * 100 : 0;
            return (
              <div key={stage.id} className="op-pipeline-summary__stage">
                <div className="op-pipeline-summary__stage-header">
                  <span className="op-pipeline-summary__dot" style={{ background: stage.color }} />
                  <span className="op-pipeline-summary__stage-label">{stage.label}</span>
                </div>
                <div className="op-pipeline-summary__value">{stageValue > 0 ? fmt(stageValue) : "—"}</div>
                <div className="op-pipeline-summary__bar">
                  <div className="op-pipeline-summary__bar-fill" style={{ width: `${pct}%`, background: stage.color }} />
                </div>
                <div className="op-pipeline-summary__count">{leads.length} lead{leads.length !== 1 ? "s" : ""}</div>
              </div>
            );
          })
      }
    </div>
  );
}

/* ─── Filter Bar ─────────────────────────────────────────────────────────── */
interface Filters {
  owner: string;
  territory: string;
  product: string;
  closeDateFrom: string;
  closeDateTo: string;
}

function FilterBar({
  filters,
  onChange,
  owners,
  territories,
  products,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  owners: string[];
  territories: string[];
  products: string[];
}) {
  const hasFilters = Object.values(filters).some(v => v !== "");

  return (
    <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)" }}>
      <span className="op-filter-bar__label">Filter:</span>

      <select className="op-filter-bar__field" value={filters.owner} onChange={e => onChange({ ...filters, owner: e.target.value })}>
        <option value="">All Owners</option>
        {owners.map(o => <option key={o} value={o}>{o}</option>)}
      </select>

      <select className="op-filter-bar__field" value={filters.territory} onChange={e => onChange({ ...filters, territory: e.target.value })}>
        <option value="">All Territories</option>
        {territories.map(t => <option key={t} value={t}>{t}</option>)}
      </select>

      <select className="op-filter-bar__field" value={filters.product} onChange={e => onChange({ ...filters, product: e.target.value })}>
        <option value="">All Products</option>
        {products.map(p => <option key={p} value={p}>{p}</option>)}
      </select>

      <div className="op-filter-bar__range">
        <span className="op-filter-bar__range-label">Close:</span>
        <input type="date" className="op-filter-bar__field" value={filters.closeDateFrom} onChange={e => onChange({ ...filters, closeDateFrom: e.target.value })} />
        <span className="op-filter-bar__range-label">–</span>
        <input type="date" className="op-filter-bar__field" value={filters.closeDateTo} onChange={e => onChange({ ...filters, closeDateTo: e.target.value })} />
      </div>

      {hasFilters && (
        <button className="op-filter-bar__clear" onClick={() => onChange({ owner: "", territory: "", product: "", closeDateFrom: "", closeDateTo: "" })}>
          Clear
        </button>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--op-space-1)", width: "100%" }}>
        {filters.owner && (
          <span className="op-filter-bar__chip">
            Owner: {filters.owner}
            <button className="op-filter-bar__x" onClick={() => onChange({ ...filters, owner: "" })} aria-label="Remove owner filter">
              <X size={12} />
            </button>
          </span>
        )}
        {filters.territory && (
          <span className="op-filter-bar__chip">
            Territory: {filters.territory}
            <button className="op-filter-bar__x" onClick={() => onChange({ ...filters, territory: "" })} aria-label="Remove territory filter">
              <X size={12} />
            </button>
          </span>
        )}
        {filters.product && (
          <span className="op-filter-bar__chip">
            Product: {filters.product}
            <button className="op-filter-bar__x" onClick={() => onChange({ ...filters, product: "" })} aria-label="Remove product filter">
              <X size={12} />
            </button>
          </span>
        )}
        {filters.closeDateFrom && (
          <span className="op-filter-bar__chip">
            From: {filters.closeDateFrom}
            <button className="op-filter-bar__x" onClick={() => onChange({ ...filters, closeDateFrom: "" })} aria-label="Remove date-from filter">
              <X size={12} />
            </button>
          </span>
        )}
        {filters.closeDateTo && (
          <span className="op-filter-bar__chip">
            To: {filters.closeDateTo}
            <button className="op-filter-bar__x" onClick={() => onChange({ ...filters, closeDateTo: "" })} aria-label="Remove date-to filter">
              <X size={12} />
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

/* ─── Lead Card ──────────────────────────────────────────────────────────── */
function LeadCard({ lead, isDragging, onCardClick }: { lead: Lead; isDragging?: boolean; onCardClick: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: lead.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  const closeDate = lead.closeDate ? new Date(lead.closeDate) : null;
  const isOverdue = closeDate && closeDate < new Date() && !["closed_won", "closed_lost"].includes(lead.status);
  const prob = lead.probability != null ? Number(lead.probability) : null;

  return (
    <div
      ref={setNodeRef}
      className="op-kanban-card"
      style={{ ...style, cursor: "grab", userSelect: "none" }}
      {...attributes}
      {...listeners}
      onClick={() => onCardClick(lead.id)}
    >
      <div className="op-kanban-card__header">
        <span className="op-kanban-card__name">{lead.companyName}</span>
        <LeadScoreBadge score={lead.leadScore} />
      </div>

      <div className="op-kanban-card__company">{lead.contactName}</div>

      {(lead.estimatedValue != null || prob != null) && (
        <div className="op-kanban-card__value-row" style={{ marginBottom: "var(--op-space-1)" }}>
          <span className="op-kanban-card__value">{lead.estimatedValue != null ? fmt(Number(lead.estimatedValue)) : "—"}</span>
          {prob != null && <span className="op-kanban-card__prob">{prob}%</span>}
        </div>
      )}

      {prob != null && (
        <div className="op-kanban-card__progress">
          <div className="op-kanban-card__progress-fill" style={{
            width: `${prob}%`,
            background: prob >= 70 ? "var(--op-success)" : prob >= 40 ? "var(--op-warning)" : "var(--op-accent-dk)",
          }} />
        </div>
      )}

      {closeDate && (
        <div className={`op-kanban-card__date${isOverdue ? " op-kanban-card__date--overdue" : ""}`}>
          <svg width={10} height={10} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M20 3h-1V1h-2v2H7V1H5v2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 18H4V8h16v13z"
              fill="currentColor" />
          </svg>
          {isOverdue ? "Overdue · " : ""}{format(closeDate, "MMM d, yyyy")}
        </div>
      )}
    </div>
  );
}

/* ─── Kanban Column ──────────────────────────────────────────────────────── */
function KanbanColumn({
  stage,
  leads,
  activeId,
  isOver,
  onCardClick,
}: {
  stage: typeof STAGES[0];
  leads: Lead[];
  activeId: string | null;
  isOver?: boolean;
  onCardClick: (id: string) => void;
}) {
  const { setNodeRef } = useDroppable({ id: stage.id });
  const totalValue = leads.reduce((s, l) => s + Number(l.estimatedValue ?? 0), 0);

  return (
    <div
      ref={setNodeRef}
      className="op-kanban-col"
      style={{
        background: isOver ? "var(--op-accent-lt)" : "var(--op-surface)",
        borderRadius: "var(--op-radius-lg)",
        padding: "var(--op-space-3)",
        border: `1px solid ${isOver ? "var(--op-info)" : "var(--op-border)"}`,
        transition: "background 0.15s, border-color 0.15s",
      }}
    >
      <div className="op-kanban-col__header" style={{ border: "none", padding: 0, marginBottom: "var(--op-space-2)" }}>
        <div className="op-kanban-col__header-left">
          <div className="op-kanban-col__dot" style={{ width: 10, height: 10, background: stage.color }} />
          <span className="op-kanban-col__title">{stage.label}</span>
        </div>
        <span className="op-kanban-col__count" style={{ background: stage.color + "22", color: stage.color }}>{leads.length}</span>
      </div>

      {totalValue > 0 && (
        <div className="op-kanban-col__value" style={{ background: stage.color + "11", borderLeftColor: stage.color }}>
          {fmt(totalValue)}
        </div>
      )}

      <SortableContext items={leads.map(l => l.id)} strategy={verticalListSortingStrategy}>
        <div className="op-kanban-col__drop-zone">
          {leads.length === 0 ? (
            <div className="op-kanban-col__empty">Drop here</div>
          ) : (
            leads.map(lead => (
              <LeadCard key={lead.id} lead={lead} isDragging={activeId === lead.id} onCardClick={onCardClick} />
            ))
          )}
        </div>
      </SortableContext>
    </div>
  );
}

/* ─── Main Page ──────────────────────────────────────────────────────────── */
export default function LeadsPipeline() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>({
    owner: "", territory: "", product: "", closeDateFrom: "", closeDateTo: "",
  });

  const { data: grouped = {}, isLoading } = useQuery<Record<string, Lead[]>>({
    queryKey: ["leads-kanban"],
    queryFn: () => customFetch<Record<string, Lead[]>>("/api/leads/pipeline/kanban"),
    staleTime: 30_000,
  });

  const updateStage = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      customFetch<unknown>(`/api/leads/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onMutate: ({ id, status }) => {
      qc.cancelQueries({ queryKey: ["leads-kanban"] });
      const prev = qc.getQueryData<Record<string, Lead[]>>(["leads-kanban"]);
      qc.setQueryData<Record<string, Lead[]>>(["leads-kanban"], old => {
        if (!old) return old;
        const next = { ...old };
        let moved: Lead | undefined;
        for (const stage of STAGES) {
          const arr = next[stage.id] ?? [];
          const idx = arr.findIndex(l => l.id === id);
          if (idx !== -1) {
            moved = arr[idx];
            next[stage.id] = arr.filter(l => l.id !== id);
            break;
          }
        }
        if (moved) {
          next[status] = [...(next[status] ?? []), { ...moved, status }];
        }
        return next;
      });
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(["leads-kanban"], ctx.prev);
      toast.error("Failed to move lead");
    },
  });

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const allLeads = useMemo(() => Object.values(grouped).flat(), [grouped]);
  const activeCard = activeId ? allLeads.find(l => l.id === activeId) : null;

  // Derive filter options from data
  const owners = useMemo(() => [...new Set(allLeads.map(l => l.owner).filter(Boolean) as string[])].sort(), [allLeads]);
  const territories = useMemo(() => [...new Set(allLeads.map(l => l.territory).filter(Boolean) as string[])].sort(), [allLeads]);
  const products = useMemo(() => [...new Set(allLeads.map(l => l.product).filter(Boolean) as string[])].sort(), [allLeads]);

  // Apply filters
  const filteredGrouped = useMemo(() => {
    const result: Record<string, Lead[]> = {};
    for (const stage of STAGES) {
      result[stage.id] = (grouped[stage.id] ?? []).filter(lead => {
        if (filters.owner && lead.owner !== filters.owner) return false;
        if (filters.territory && lead.territory !== filters.territory) return false;
        if (filters.product && lead.product !== filters.product) return false;
        if (filters.closeDateFrom && lead.closeDate) {
          if (new Date(lead.closeDate) < new Date(filters.closeDateFrom)) return false;
        }
        if (filters.closeDateTo && lead.closeDate) {
          if (new Date(lead.closeDate) > new Date(filters.closeDateTo)) return false;
        }
        return true;
      });
    }
    return result;
  }, [grouped, filters]);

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

    const currentStage = STAGES.find(s => (grouped[s.id] ?? []).some(l => l.id === draggedId));
    if (!currentStage) return;

    let targetStage = STAGES.find(s => s.id === overedId);
    if (!targetStage) {
      targetStage = STAGES.find(s => (grouped[s.id] ?? []).some(l => l.id === overedId));
    }

    if (!targetStage || targetStage.id === currentStage.id) return;
    updateStage.mutate({ id: draggedId, status: targetStage.id });
  }

  function getOverStageId(): string | null {
    if (!overId) return null;
    if (STAGES.some(s => s.id === overId)) return overId;
    const stage = STAGES.find(s => (grouped[s.id] ?? []).some(l => l.id === overId));
    return stage?.id ?? null;
  }
  const overStageId = getOverStageId();

  return (
    <div className="op-page">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--op-space-4)" }}>
        <div>
          <h1 style={{ fontSize: "var(--op-text-2xl)", fontWeight: 700, margin: 0 }}>{t("leads.pipeline", "Pipeline")}</h1>
          <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)", marginTop: "var(--op-space-1)" }}>
            Drag leads between stages to update their status
          </p>
        </div>
        <span style={{ fontSize: "var(--op-text-sm)", color: "var(--op-muted)" }}>
          {filteredTotal} lead{filteredTotal !== 1 ? "s" : ""}
        </span>
      </div>

      <PipelineSummaryBar grouped={filteredGrouped} isLoading={isLoading} />

      <FilterBar filters={filters} onChange={setFilters} owners={owners} territories={territories} products={products} />

      {isLoading ? (
        <div style={{ display: "flex", gap: "var(--op-space-4)", overflowX: "auto", paddingBottom: "var(--op-space-4)" }}>
          {STAGES.map(s => (
            <div key={s.id} className="op-kanban-col" style={{ border: "1px solid var(--op-border)", borderRadius: "var(--op-radius-lg)", padding: "var(--op-space-3)" }}>
              <SkeletonBar h={14} w="60%" />
              <div style={{ marginTop: "var(--op-space-3)", display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
                {[1, 2, 3].map(i => <SkeletonBar key={i} h={72} />)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragOver={handleDragOver} onDragEnd={handleDragEnd}>
          <div style={{ display: "flex", gap: "var(--op-space-4)", overflowX: "auto", paddingBottom: "var(--op-space-4)" }}>
            {STAGES.map(stage => (
              <KanbanColumn key={stage.id} stage={stage} leads={filteredGrouped[stage.id] ?? []} activeId={activeId} isOver={overStageId === stage.id} onCardClick={setSelectedLeadId} />
            ))}
          </div>
          <DragOverlay>
            {activeCard ? (
              <div style={{ padding: "var(--op-space-3)", borderRadius: "var(--op-radius-md)", background: "var(--op-surface)", border: "1px solid var(--op-border)", boxShadow: "var(--op-shadow-lg)", opacity: 0.95 }}>
                <div style={{ fontWeight: 600, fontSize: "var(--op-text-sm)" }}>{activeCard.companyName}</div>
                <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>{activeCard.contactName}</div>
                {activeCard.estimatedValue != null && (
                  <div style={{ fontSize: "var(--op-text-xs)", fontWeight: 700, marginTop: "var(--op-space-1)" }}>{fmt(Number(activeCard.estimatedValue))}</div>
                )}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      <LeadSidePanel leadId={selectedLeadId} onClose={() => setSelectedLeadId(null)} />
    </div>
  );
}
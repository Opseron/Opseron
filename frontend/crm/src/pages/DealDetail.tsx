import React, { useState } from "react";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { customFetch } from "@workspace/api-client-react";
import { RecordDetailShell } from "@shared/components/RecordDetailShell";
import { Skeleton } from "@shared/ui-kit/primitives/Skeleton";

/* ─── Types ──────────────────────────────────────────────────────────────── */
interface Opportunity {
  id: string;
  name: string;
  companyName: string;
  stage: string;
  estimatedValue?: number | string | null;
  probability?: number | null;
  closeProbability?: number | null;
  closeDate?: string | null;
  forecastCategory?: string;
  ownerId?: string;
  currency?: string;
  description?: string;
  lostReason?: string;
  updatedAt?: string;
  createdAt?: string;
}

interface RiskFactor {
  name: string;
  impact: string;
}

interface RiskScore {
  score: number;
  factors: RiskFactor[];
}

interface NextAction {
  action: string;
  reason: string;
  dueDate?: string | null;
}

interface AiRecommendation {
  id: string;
  skillType: string;
  recommendation: string;
  reasoning?: string;
  confidence: string;
  actions: { label: string; actionType: string }[];
  generatedAt: string;
  isRead: boolean;
}

interface TimelineEvent {
  id: string;
  eventType: string;
  description: string;
  actorId?: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

/* ─── Constants ──────────────────────────────────────────────────────────── */
const STAGES = [
  { id: "prospect",      label: "Prospect",      color: "var(--op-info)" },
  { id: "qualification", label: "Qualification",  color: "var(--op-warning)" },
  { id: "proposal",      label: "Proposal",       color: "var(--op-chart-3)" },
  { id: "negotiation",   label: "Negotiation",    color: "var(--op-chart-2)" },
  { id: "closed_won",    label: "Closed Won",     color: "var(--op-success)" },
  { id: "closed_lost",   label: "Closed Lost",    color: "var(--op-danger)" },
];

const CONFIDENCE_COLORS: Record<string, string> = {
  high: "var(--op-success)", medium: "var(--op-warning)", low: "var(--op-danger)",
};

const SKILL_LABELS: Record<string, string> = {
  deal_risk: "Deal Risk",
  next_best_action: "Next Best Action",
  objection_handling: "Objection Handling",
  competitive_intel: "Competitive Intel",
};

/* ─── Helpers ────────────────────────────────────────────────────────────── */
const fmt = (v: number) => {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(0)}K`;
  return v.toLocaleString();
};

/* ─── Stage Progress Bar ─────────────────────────────────────────────────── */
function StageProgress({ currentStage }: { currentStage: string }) {
  const activeIdx = STAGES.findIndex(s => s.id === currentStage);
  const isLost = currentStage === "closed_lost";

  return (
    <div className="op-inline op-inline--align-center op-gap-xs op-mb-lg">
      {STAGES.filter(s => s.id !== "closed_lost").map((stage, idx) => {
        const isPast = !isLost && idx < activeIdx;
        const isActive = stage.id === currentStage;
        return (
          <React.Fragment key={stage.id}>
            <div className="op-flex-1 op-h-1 op-rounded-sm" style={{
              background: isActive ? stage.color : isPast ? "var(--op-success)" : "var(--op-border)",
              transition: "background 0.3s",
            }} />
            {idx < STAGES.length - 2 && (
              <div className="op-w-2 op-h-2 op-rounded-full op-flex-shrink-0" style={{
                background: isPast || isActive ? (isActive ? stage.color : "var(--op-success)") : "var(--op-border)",
              }} />
            )}
          </React.Fragment>
        );
      })}
      {isLost && (
        <span className="op-text-xs op-text-danger op-font-semibold op-ml-sm">Lost</span>
      )}
    </div>
  );
}

/* ─── Risk Score Panel ───────────────────────────────────────────────────── */
function RiskScorePanel({ opportunityId }: { opportunityId: string }) {
  const { data, isLoading } = useQuery<RiskScore>({
    queryKey: ["opp-risk", opportunityId],
    queryFn: () => customFetch<RiskScore>(`/api/leads/opportunities/${opportunityId}/risk-score`),
    staleTime: 60_000,
  });

  if (isLoading) {
    return (
      <div className="op-section-card op-section-card__body">
        <div className="op-skeleton" style={{ height: 14, width: "40%" }} />
        <div className="op-mt-sm"><div className="op-skeleton" style={{ height: 40 }} /></div>
      </div>
    );
  }

  if (!data) return null;

  const score = data.score;
  const color = score >= 70 ? "var(--op-danger)" : score >= 40 ? "var(--op-warning)" : "var(--op-success)";
  const label = score >= 70 ? "High Risk" : score >= 40 ? "Medium Risk" : "Low Risk";

  return (
    <div className="op-section-card op-section-card__body" style={{ borderColor: color + "33" }}>
      <div className="op-inline op-inline--justify-between op-inline--align-center op-mb-md">
        <span className="op-font-semibold op-text-sm">Deal risk score</span>
        <div className="op-inline op-inline--align-center op-gap-sm">
          <span className="op-text-2xl op-font-extrabold" style={{ color }}>{score}</span>
          <span className="op-badge op-badge--sm" style={{ background: color + "22", color, borderColor: color + "44" }}>
            {label}
          </span>
        </div>
      </div>
      <div className="op-rounded-sm op-mb-md" style={{ height: 6, background: "var(--op-border)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${score}%`, background: color, borderRadius: 3, transition: "width 0.4s" }} />
      </div>
      <div className="op-stack op-gap-sm">
        {data.factors.map((f, i) => {
          const isHigh = f.impact.startsWith("high");
          const isMed = f.impact.startsWith("medium");
          const fc = isHigh ? "var(--op-danger)" : isMed ? "var(--op-warning)" : "var(--op-success)";
          return (
            <div key={i} className="op-inline op-inline--align-start op-gap-sm op-text-xs">
              <span className="op-w-1 op-h-1 op-rounded-full op-flex-shrink-0 op-mt-xs" style={{ background: fc }} />
              <div>
                <span className="op-font-semibold op-text-text">{f.name}: </span>
                <span className="op-text-muted">{f.impact}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── Next Best Action Panel ─────────────────────────────────────────────── */
function NextActionPanel({ opportunityId }: { opportunityId: string }) {
  const { data, isLoading } = useQuery<NextAction>({
    queryKey: ["opp-next-action", opportunityId],
    queryFn: () => customFetch<NextAction>(`/api/leads/opportunities/${opportunityId}/next-action`),
    staleTime: 60_000,
  });

  if (isLoading) {
    return (
      <div className="op-section-card op-section-card__body">
        <Skeleton height={14} width="50%" />
        <div className="op-mt-xs"><Skeleton height={32} width="100%" /></div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="op-section-card op-section-card__body">
      <div className="op-font-semibold op-text-sm op-mb-sm">Next best action</div>
      <div className="op-font-bold op-text-base op-text-text op-mb-xs">{data.action}</div>
      <div className="op-text-xs op-text-muted" style={{ marginBottom: data.dueDate ? "var(--op-space-2)" : 0 }}>{data.reason}</div>
      {data.dueDate && (
        <div className="op-text-xs op-text-info op-font-semibold">Due: {format(new Date(data.dueDate), "MMM d, yyyy")}</div>
      )}
    </div>
  );
}

/* ─── AI Recommendations Panel ───────────────────────────────────────────── */
function AiPanel({ opportunityId }: { opportunityId: string }) {
  const qc = useQueryClient();
  const [activeSkill, setActiveSkill] = useState("deal_risk");
  const qk = ["crm-ai-recs", opportunityId];

  const { data: recs = [], isLoading } = useQuery<AiRecommendation[]>({
    queryKey: qk,
    queryFn: () => customFetch<AiRecommendation[]>(`/api/crm/ai-recommendations/${opportunityId}/ai-recommendations`),
  });

  const generate = useMutation({
    mutationFn: (skillType: string) =>
      customFetch<AiRecommendation>(`/api/crm/ai-recommendations/${opportunityId}/ai-recommend`, { method: "POST", body: JSON.stringify({ skillType }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
    onError: () => toast.error("Failed to generate recommendation"),
  });

  const markRead = useMutation({
    mutationFn: (recId: string) =>
      customFetch<AiRecommendation>(`/api/crm/ai-recommendations/${opportunityId}/ai-recommendations/${recId}/read`, { method: "PATCH" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
  });

  const activeRec = recs
    .filter(r => r.skillType === activeSkill)
    .sort((a, b) => new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime())[0];

  return (
    <div className="op-section-card op-section-card__body">
      <div className="op-inline op-inline--justify-between op-inline--align-center op-mb-md">
        <span className="op-font-semibold op-text-sm">AI insights</span>
        <button
          className="op-btn op-btn--ghost op-btn--xs op-text-text"
          onClick={() => generate.mutate(activeSkill)}
          disabled={generate.isPending}
        >
          {generate.isPending ? "…" : "Refresh"}
        </button>
      </div>
      <div className="op-inline op-gap-xs op-inline--wrap op-mb-md">
        {Object.entries(SKILL_LABELS).map(([skill, label]) => (
          <button
            key={skill}
            onClick={() => setActiveSkill(skill)}
            className={`op-btn op-btn--ghost op-btn--xs ${activeSkill === skill ? "op-btn--primary" : ""}`}
            style={{ padding: "2px 10px", fontSize: "var(--op-text-xs)" }}
          >
            {label}
          </button>
        ))}
      </div>
      {isLoading ? (
        <div className="op-rounded-md" style={{ height: 60, background: "var(--op-border)" }} />
      ) : !activeRec ? (
        <div className="op-section-card op-rounded-md op-text-center op-text-xs op-text-muted op-py-lg" style={{ border: "2px dashed var(--op-border)" }}>
          No {SKILL_LABELS[activeSkill]} yet.{" "}
          <button className="op-link" onClick={() => generate.mutate(activeSkill)}>Generate</button>
        </div>
      ) : (
        <div
          className="op-section-card op-rounded-md op-cursor-pointer"
          style={{
            background: (CONFIDENCE_COLORS[activeRec.confidence] ?? "var(--op-muted)") + "11",
            borderColor: (CONFIDENCE_COLORS[activeRec.confidence] ?? "var(--op-muted)") + "33",
          }}
          onClick={() => !activeRec.isRead && markRead.mutate(activeRec.id)}
        >
          <div className="op-inline op-inline--justify-between op-mb-xs">
            <span className="op-badge op-badge--xs op-text-capitalize" style={{
              background: CONFIDENCE_COLORS[activeRec.confidence] ?? "var(--op-muted)",
              color: "var(--op-white)",
            }}>
              {activeRec.confidence}
            </span>
            <span className="op-text-xs op-text-muted">{format(new Date(activeRec.generatedAt), "MMM d, HH:mm")}</span>
          </div>
          <div className="op-font-semibold op-text-sm op-mb-xs">{activeRec.recommendation}</div>
          {activeRec.reasoning && <div className="op-text-xs op-text-muted">{activeRec.reasoning}</div>}
        </div>
      )}
    </div>
  );
}

/* ─── Activity Timeline ──────────────────────────────────────────────────── */
function ActivityTimeline({ opportunityId }: { opportunityId: string }) {
  const { data, isLoading } = useQuery<{ events: TimelineEvent[] }>({
    queryKey: ["opp-timeline", opportunityId],
    queryFn: () => customFetch<{ events: TimelineEvent[] }>(`/api/collab/graph/timeline/opportunity/${opportunityId}`),
    staleTime: 30_000,
  });

  const events = data?.events ?? [];

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
        {[1, 2, 3].map(i => (
          <div key={i} style={{ height: 48, background: "var(--op-border)", borderRadius: "var(--op-radius-md)" }} />
        ))}
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "var(--op-space-6)", color: "var(--op-text-muted)", fontSize: "var(--op-text-xs)", border: "2px dashed var(--op-border)", borderRadius: "var(--op-radius-md)" }}>
        No activity recorded yet
      </div>
    );
  }

  return (
    <div style={{ position: "relative", paddingLeft: "var(--op-space-6)" }}>
      <div style={{ position: "absolute", left: 10, top: 0, bottom: 0, width: 2, background: "var(--op-border)" }} />
      {events.map(ev => (
        <div key={ev.id} style={{ position: "relative", marginBottom: "var(--op-space-3)" }}>
          <div style={{ position: "absolute", left: -18, top: 4, width: 10, height: 10, borderRadius: "50%", background: "var(--op-surface)", border: "2px solid var(--op-border)" }} />
          <div style={{ padding: "var(--op-space-2) var(--op-space-3)", background: "var(--op-surface)", border: "1px solid var(--op-border)", borderRadius: "var(--op-radius-md)" }}>
            <div style={{ fontWeight: 600, fontSize: "var(--op-text-xs)", color: "var(--op-text)", marginBottom: 2 }}>{ev.description}</div>
            <div style={{ fontSize: "0.65rem", color: "var(--op-text-muted)" }}>
              {format(new Date(ev.createdAt), "MMM d, yyyy · HH:mm")}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ─── Stage Change Modal ─────────────────────────────────────────────────── */
function StageModal({ current, onSelect, onClose }: { current: string; onSelect: (s: string) => void; onClose: () => void }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--op-overlay)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" }} onClick={onClose}>
      <div style={{ background: "var(--op-surface)", borderRadius: "var(--op-radius-xl)", padding: "var(--op-space-6)", minWidth: 280, boxShadow: "var(--op-shadow-xl)" }} onClick={e => e.stopPropagation()}>
        <div style={{ fontWeight: 700, fontSize: "var(--op-text-base)", marginBottom: "var(--op-space-4)" }}>Move to Stage</div>
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
          {STAGES.map(s => (
            <button
              key={s.id}
              onClick={() => onSelect(s.id)}
              style={{
                display: "flex", alignItems: "center", gap: "var(--op-space-2)",
                padding: "var(--op-space-2) var(--op-space-3)", borderRadius: "var(--op-radius-md)",
                border: `1px solid ${s.id === current ? s.color : "var(--op-border)"}`,
                background: s.id === current ? s.color + "11" : "transparent",
                cursor: "pointer", fontWeight: s.id === current ? 600 : 400,
                color: "var(--op-text)", fontSize: "var(--op-text-sm)",
              }}
            >
              <span style={{ width: 10, height: 10, borderRadius: "50%", background: s.color, flexShrink: 0 }} />
              {s.label}
              {s.id === current && <span style={{ marginLeft: "auto", fontSize: "var(--op-text-xs)", color: "var(--op-text-muted)" }}>current</span>}
            </button>
          ))}
        </div>
        <button onClick={onClose} style={{ marginTop: "var(--op-space-3)", width: "100%", padding: "var(--op-space-2)", borderRadius: "var(--op-radius-md)", border: "1px solid var(--op-border)", background: "transparent", cursor: "pointer", color: "var(--op-text-muted)", fontSize: "var(--op-text-sm)" }}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/* ─── Exported Tab Components ────────────────────────────────────────────── */

export function DealOverviewTab() {
  const { id } = useParams<{ id: string }>();
  const { data: opp } = useQuery<Opportunity>({
    queryKey: ["opportunity", id],
    queryFn: () => customFetch<Opportunity>(`/api/leads/opportunities/${id}`),
    enabled: !!id,
  });

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: "var(--op-space-4)" }}>
      <RiskScorePanel opportunityId={id!} />
      <NextActionPanel opportunityId={id!} />
      {opp?.description && (
        <div style={{ gridColumn: "1 / -1", padding: "var(--op-space-4)", background: "var(--op-surface)", border: "1px solid var(--op-border)", borderRadius: "var(--op-radius-lg)" }}>
          <div style={{ fontWeight: 600, fontSize: "var(--op-text-sm)", marginBottom: "var(--op-space-2)" }}>Description</div>
          <div style={{ fontSize: "var(--op-text-sm)", color: "var(--op-text-muted)", lineHeight: 1.6 }}>{opp.description}</div>
        </div>
      )}
    </div>
  );
}

export function DealAiTab() {
  const { id } = useParams<{ id: string }>();
  return <AiPanel opportunityId={id!} />;
}

export function DealTimelineTab() {
  const { id } = useParams<{ id: string }>();
  return (
    <div style={{ padding: "var(--op-space-4)", background: "var(--op-surface)", border: "1px solid var(--op-border)", borderRadius: "var(--op-radius-lg)" }}>
      <div style={{ fontWeight: 600, fontSize: "var(--op-text-sm)", marginBottom: "var(--op-space-3)" }}>Activity Timeline</div>
      <ActivityTimeline opportunityId={id!} />
    </div>
  );
}

/* ─── Shell Component ────────────────────────────────────────────────────── */
export default function DealDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [stageModal, setStageModal] = useState(false);

  const { data: opp, isLoading, error } = useQuery<Opportunity>({
    queryKey: ["opportunity", id],
    queryFn: () => customFetch<Opportunity>(`/api/leads/opportunities/${id}`),
    enabled: !!id,
    retry: 1,
  });

  const updateStage = useMutation({
    mutationFn: (stage: string) => customFetch<Opportunity>(`/api/leads/opportunities/${id}`, { method: "PATCH", body: JSON.stringify({ stage }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["opportunity", id] });
      qc.invalidateQueries({ queryKey: ["opportunities-kanban"] });
      toast.success("Stage updated");
      setStageModal(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to update stage"),
  });

  if (isLoading) {
    return (
      <div className="op-page">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[1, 2, 3].map(i => <div key={i} style={{ height: 40, background: "var(--op-border)", borderRadius: 6 }} />)}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="op-page">
        <div style={{ textAlign: "center", padding: "var(--op-space-8)", color: "var(--op-text-muted)" }}>
          <div style={{ color: "var(--op-danger)", fontWeight: 600, marginBottom: "0.5rem" }}>
            Deal not found
          </div>
          <div style={{ fontSize: "var(--op-text-sm)", marginBottom: "1rem" }}>
            {error instanceof Error ? error.message : "Unable to load deal details"}
          </div>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => window.location.href = "/crm/pipeline"}
          >
            Back to Pipeline
          </button>
        </div>
      </div>
    );
  }

  if (!opp) {
    return (
      <div className="op-page">
        <div style={{ textAlign: "center", padding: "var(--op-space-8)", color: "var(--op-text-muted)" }}>
          Opportunity not found.
        </div>
      </div>
    );
  }

  const stage = STAGES.find(s => s.id === opp.stage);
  const value = opp.estimatedValue != null ? Number(opp.estimatedValue) : null;
  const prob = opp.probability ?? opp.closeProbability ?? null;
  const closeDate = opp.closeDate ? new Date(opp.closeDate) : null;
  const isOverdue = closeDate && closeDate < new Date() && !["closed_won", "closed_lost"].includes(opp.stage);

  const tabs = [
    { id: "overview",  label: "Overview",    href: `/crm/opportunities/${id}/overview` },
    { id: "ai",        label: "AI Insights", href: `/crm/opportunities/${id}/ai` },
    { id: "timeline",  label: "Timeline",    href: `/crm/opportunities/${id}/timeline` },
  ];

  const stageStatusColor =
    opp.stage === "closed_won" ? "green" as const :
    opp.stage === "closed_lost" ? "red" as const :
    opp.stage === "negotiation" ? "yellow" as const :
    "blue" as const;

  const subtitle = [
    opp.companyName,
    prob != null ? `${prob}% probability` : null,
    closeDate ? (isOverdue ? `Overdue · ${format(closeDate, "MMM d, yyyy")}` : format(closeDate, "MMM d, yyyy")) : null,
  ].filter(Boolean).join(" · ");

  return (
    <>
      <RecordDetailShell
        breadcrumbs={[
          { label: "Pipeline", href: "/crm/pipeline" },
          { label: opp.name, href: `/crm/opportunities/${id}` },
        ]}
        title={value != null ? `${opp.name} · ${fmt(value)} ${opp.currency ?? "USD"}` : opp.name}
        subtitle={subtitle}
        status={{ label: stage?.label ?? opp.stage, color: stageStatusColor }}
        actions={[
          {
            label: "Open in Sales",
            onClick: () => navigate(`/leads/opportunities/${id}`),
            variant: "primary",
          },
          {
            label: `${stage?.label ?? opp.stage} ▾`,
            onClick: () => setStageModal(true),
            variant: "secondary",
          },
        ]}
        tabs={tabs}
      >
        <StageProgress currentStage={opp.stage} />
        <Outlet />
      </RecordDetailShell>

      {stageModal && (
        <StageModal
          current={opp.stage}
          onSelect={s => updateStage.mutate(s)}
          onClose={() => setStageModal(false)}
        />
      )}
    </>
  );
}


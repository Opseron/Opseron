import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { Target, Shield, AlertTriangle, Search } from "lucide-react";

interface AiRecommendation {
  id: string;
  opportunityId: string;
  skillType: "next_best_action" | "objection_handling" | "deal_risk" | "competitive_intel";
  recommendation: string;
  reasoning?: string;
  confidence: "high" | "medium" | "low";
  actions?: { label: string; actionType: string; payload?: Record<string, unknown> }[];
  isRead: boolean;
  generatedAt: string;
  expiresAt?: string;
}

interface Opportunity {
  id: string;
  name: string;
  companyName: string;
  stage: string;
  amount?: string;
}

function SkillLabel({ type }: { type: string }) {
  const { t } = useTranslation("crm");
  const labels: Record<string, string> = {
    next_best_action: t("widgets.aiRecommendations.skills.nextBestAction", "Next Best Action"),
    objection_handling: t("widgets.aiRecommendations.skills.objectionHandling", "Objection Handling"),
    deal_risk: t("widgets.aiRecommendations.skills.dealRisk", "Deal Risk"),
    competitive_intel: t("widgets.aiRecommendations.skills.competitiveIntel", "Competitive Intel"),
  };
  return <>{labels[type] ?? type}</>;
}

function SkillIcon({ type }: { type: string }) {
  const icons: Record<string, React.ReactNode> = {
    next_best_action: <Target size={14} />,
    objection_handling: <Shield size={14} />,
    deal_risk: <AlertTriangle size={14} />,
    competitive_intel: <Search size={14} />,
  };
  return <span>{icons[type] ?? ""}</span>;
}

const CONFIDENCE_BADGE: Record<string, string> = {
  high: "op-badge--success",
  medium: "op-badge--warning",
  low: "op-badge--neutral",
};

function ConfidenceBadge({ confidence }: { confidence: string }) {
  const { t } = useTranslation("widgets");
  return (
    <span className={`op-badge ${CONFIDENCE_BADGE[confidence] ?? "op-badge--neutral"}`} style={{ fontSize: 11 }}>
      {t(`gauge.${confidence.toLowerCase()}`, { defaultValue: confidence })} {t("aiRecommendations.confidence", "confidence")}
    </span>
  );
}

function RecommendationCard({
  rec,
  onMarkRead,
}: {
  rec: AiRecommendation;
  onMarkRead: (id: string) => void;
}) {
  const { t } = useTranslation("widgets");
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className="op-section-card"
      style={{
        padding: "var(--space-4) var(--space-5)",
        marginBottom: "var(--space-3)",
        border: rec.isRead ? "1px solid var(--op-border)" : "1px solid var(--op-accent-dk)",
        background: rec.isRead ? "var(--op-surface)" : "var(--op-accent-lt)",
        borderRadius: "var(--radius-md)",
        transition: "all 0.2s",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "var(--space-3)" }}>
        <div style={{ flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--space-1-5)" }}>
            <SkillIcon type={rec.skillType} />
            <SkillLabel type={rec.skillType} />
            <ConfidenceBadge confidence={rec.confidence} />
            {!rec.isRead && (
              <span className="op-badge" style={{ fontSize: "var(--text-xs)" }}>
                {t("widgets.aiRecommendations.new", "New")}
              </span>
            )}
          </div>
          <p style={{ margin: "0 0 var(--space-2)", fontSize: "var(--text-sm)", lineHeight: 1.5, color: "var(--op-text)" }}>
            {rec.recommendation}
          </p>
          {rec.reasoning && (
            <button
              className="op-btn op-btn--ghost op-btn--xs"
              onClick={() => setExpanded(!expanded)}
              style={{ padding: "var(--space-0-5) var(--space-2)", fontSize: "var(--text-xs)" }}
            >
              {expanded ? t("widgets.aiRecommendations.hideReasoning", "Hide reasoning ▲") : t("widgets.aiRecommendations.showReasoning", "Show reasoning ▼")}
            </button>
          )}
          {expanded && rec.reasoning && (
            <p style={{ margin: "var(--space-2) 0 0", fontSize: "var(--text-xs)", color: "var(--op-muted)", lineHeight: 1.5, padding: "var(--space-2) var(--space-3)", background: "var(--op-gray-50)", borderRadius: "var(--radius-sm)" }}>
              {rec.reasoning}
            </p>
          )}
          {rec.actions && rec.actions.length > 0 && (
            <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2-5)", flexWrap: "wrap" }}>
              {rec.actions.map((action, i) => (
                <button key={i} className="op-btn op-btn--primary op-btn--sm" style={{ fontSize: "var(--text-xs)" }}>
                  {action.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "var(--space-1-5)", minWidth: "6.25rem" }}>
          <span style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
            {new Date(rec.generatedAt).toLocaleDateString()}
          </span>
          {!rec.isRead && (
            <button
              className="op-btn op-btn--ghost op-btn--xs"
              onClick={() => onMarkRead(rec.id)}
              style={{ fontSize: "var(--text-xs)" }}
            >
              {t("widgets.aiRecommendations.markRead", "Mark read")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const skillOptions = (t: (key: string, defaultValue: string) => string) => [
  { value: "next_best_action", label: t("aiRecommendations.skills.nextBestAction", "Next Best Action") },
  { value: "objection_handling", label: t("aiRecommendations.skills.objectionHandling", "Objection Handling") },
  { value: "deal_risk", label: t("aiRecommendations.skills.dealRisk", "Deal Risk") },
  { value: "competitive_intel", label: t("aiRecommendations.skills.competitiveIntel", "Competitive Intel") },
];

function OpportunityRecommendations({ opportunity }: { opportunity: Opportunity }) {
  const qc = useQueryClient();
  const { t } = useTranslation("widgets");
  const [selectedSkill, setSelectedSkill] = useState<string>("next_best_action");
  const [isGenerating, setIsGenerating] = useState(false);

  const { data: recs, isLoading } = useQuery({
    queryKey: ["ai-recommendations", opportunity.id],
    queryFn: () =>
      customFetch<AiRecommendation[]>(`/api/crm/ai-recommendations/${opportunity.id}/ai-recommendations`),
  });

  const generateRec = useMutation({
    mutationFn: (skillType: string) =>
      customFetch(`/api/crm/ai-recommendations/${opportunity.id}/ai-recommend`, {
        method: "POST",
        body: JSON.stringify({ skillType }),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-recommendations", opportunity.id] });
      setIsGenerating(false);
      toast.success(t("widgets.aiRecommendations.generated", "AI recommendation generated"));
    },
    onError: (err) => {
      setIsGenerating(false);
      toast.error(err instanceof Error ? err.message : t("widgets.aiRecommendations.generateFailed", "Failed to generate recommendation"));
    },
  });

  const markRead = useMutation({
    mutationFn: (recId: string) =>
      customFetch(`/api/crm/ai-recommendations/${opportunity.id}/ai-recommendations/${recId}/read`, {
        method: "PATCH",
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-recommendations", opportunity.id] }),
  });

  const recommendations = Array.isArray(recs) ? recs as AiRecommendation[] : [];
  const unreadCount = recommendations.filter((r) => !r.isRead).length;

  return (
    <div
      className="op-section-card"
      style={{ padding: "var(--space-5) var(--space-6)", marginBottom: "var(--space-4)" }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "var(--space-4)", flexWrap: "wrap", gap: "var(--space-3)" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "var(--text-base)", fontWeight: 600 }}>{opportunity.name}</h3>
          <p style={{ margin: "var(--space-1) 0 0", fontSize: "var(--text-sm)", color: "var(--op-muted)" }}>
            {opportunity.companyName} · {opportunity.stage}
            {opportunity.amount && ` · $${Number(opportunity.amount).toLocaleString()}`}
          </p>
        </div>
        <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", flexWrap: "wrap" }}>
          {unreadCount > 0 && (
            <span className="op-badge">{t("widgets.aiRecommendations.unreadCount", "{{count}} new", { count: unreadCount })}</span>
          )}
          <select
            className="op-input"
            style={{ width: "11rem", fontSize: "var(--text-sm)", padding: "var(--space-1) var(--space-2)" }}
            value={selectedSkill}
            onChange={(e) => setSelectedSkill(e.target.value)}
          >
            {skillOptions(t).map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => {
              setIsGenerating(true);
              generateRec.mutate(selectedSkill);
            }}
            disabled={generateRec.isPending || isGenerating}
          >
            {generateRec.isPending ? t("widgets.aiRecommendations.generating", "Generating…") : t("widgets.aiRecommendations.generate", "Generate")}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "2rem auto" }} />
      ) : recommendations.length === 0 ? (
        <div
          style={{
            padding: "var(--space-6)",
            textAlign: "center",
            color: "var(--op-muted)",
            background: "var(--op-gray-50)",
            borderRadius: "var(--radius-md)",
            fontSize: "var(--text-sm)",
          }}
        >
          <div style={{ fontSize: "var(--text-3xl)", marginBottom: "var(--space-2)" }}></div>
          {t("aiRecommendations.noRecommendationsYet", "No AI recommendations yet. Click \"Generate\" to get insights for this deal.")}
        </div>
      ) : (
        recommendations.map((rec) => (
          <RecommendationCard
            key={rec.id}
            rec={rec}
            onMarkRead={(id) => markRead.mutate(id)}
          />
        ))
      )}
    </div>
  );
}

export default function AiRecommendations() {
  const { t: tCrm } = useTranslation("crm");
  const { t } = useTranslation("widgets");
  const navigate = useNavigate();
  const [search, setSearch] = useState("");

  const { data: oppsData, isLoading, isError, refetch } = useQuery({
    queryKey: ["opportunities-for-ai"],
    queryFn: () => customFetch<Opportunity[]>("/api/leads/opportunities"),
    staleTime: 60_000,
    retry: 2,
  });

  const opportunities = (Array.isArray(oppsData) ? oppsData : ((oppsData as { items?: Opportunity[] } | undefined)?.items ?? [])) as Opportunity[];
  const filtered = opportunities.filter(
    (o) =>
      !search ||
      (o.name ?? "").toLowerCase().includes(search.toLowerCase()) ||
      (o.companyName ?? "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{tCrm("aiRecommendations")}</h1>
          <p className="op-page-subtitle">
            {t("aiRecommendations.subtitle", "AI-powered recommendations for next best actions, objection handling, deal risk, and competitive insights")}
          </p>
        </div>
      </div>

      <div className="op-grid--4" style={{ gap: "var(--space-3)", marginBottom: "var(--space-6)" }}>
        {skillOptions(t).map((opt) => (
          <div
            key={opt.value}
            className="op-section-card"
            style={{
              padding: "var(--space-4)",
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: "var(--text-3xl)", marginBottom: "var(--space-1-5)" }}><SkillIcon type={opt.value} /></div>
            <div style={{ fontWeight: 600, fontSize: "var(--text-sm)" }}><SkillLabel type={opt.value} /></div>
          </div>
        ))}
      </div>

      <div style={{ marginBottom: 20 }}>
        <input
          className="op-input"
          placeholder={t("aiRecommendations.searchOpportunities", "Search opportunities…")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ maxWidth: 360 }}
        />
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : isError ? (
        <div
          style={{
            padding: "3rem",
            textAlign: "center",
            background: "var(--op-danger-soft)",
            borderRadius: 8,
            border: "1px solid var(--op-danger-ring)",
          }}
        >
          <div style={{ color: "var(--op-danger)", fontWeight: 600, marginBottom: "0.5rem", fontSize: "1.1rem" }}>
            {t("aiRecommendations.unableToLoad", "Unable to load opportunities")}
          </div>
          <div style={{ color: "var(--op-muted)", marginBottom: "1.5rem", fontSize: "0.875rem", maxWidth: 400, margin: "0 auto 1.5rem" }}>
            {t("aiRecommendations.requiresOpportunityData", "The AI Intelligence feature requires opportunity data. This could be due to:")}
            <ul style={{ textAlign: "left", marginLeft: "1.5rem", marginTop: "0.5rem", lineHeight: 1.6 }}>
              <li>{t("aiRecommendations.noDeals", "No deals/opportunities created yet")}</li>
              <li>{t("aiRecommendations.backendUnavailable", "Backend service temporarily unavailable")}</li>
              <li>{t("aiRecommendations.apiConfigIssues", "API configuration issues")}</li>
            </ul>
          </div>
          <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center" }}>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={() => refetch()}
            >
              {t("actions.retry", "Retry")}
            </button>
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              onClick={() => navigate("/crm/pipeline")}
            >
              {t("aiRecommendations.createOpportunity", "Create Opportunity")}
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div
          style={{
            padding: "3rem",
            textAlign: "center",
            color: "var(--op-muted)",
          }}
        >
          {search ? t("aiRecommendations.noMatchSearch", "No opportunities match your search.") : (
          <div>
            <div style={{ marginBottom: "1rem" }}>{t("aiRecommendations.noOpportunities", "No opportunities found. Create your first opportunity to get AI insights.")}</div>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={() => navigate("/crm/pipeline")}
            >
              {t("aiRecommendations.createOpportunity", "Create Opportunity")}
            </button>
          </div>
        )}
        </div>
      ) : (
        filtered.map((opp) => (
          <OpportunityRecommendations key={opp.id} opportunity={opp} />
        ))
      )}
    </div>
  );
}

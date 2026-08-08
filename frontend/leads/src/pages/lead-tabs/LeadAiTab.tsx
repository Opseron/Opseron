import React, { useEffect } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Sparkles, Check } from "lucide-react";
import { customFetch } from "@workspace/api-client-react";
import { AIActionButton } from "@shared/ui-kit/patterns/AIActionButton";
import { emitAIActionRegistration, emitAIActionUnregister } from "@shared/lib/aiBridge";
import type { AIActionDefinition } from "@shared/lib/aiBridge";

const LEAD_SUMMARIZE_ACTION: AIActionDefinition = {
  id: "lead-summarize",
  label: "AI Summary",
  description: "Summarize the lead's key information and next steps",
  category: "summarize",
};

interface QualificationResult {
  totalScore: number;
  grade: "A" | "B" | "C" | "D";
  isQualified: boolean;
  scoreBreakdown: Array<{
    category: string;
    score: number;
    maxScore: number;
    factors: Array<{ factor: string; points: number; reason: string }>;
  }>;
  recommendation: string;
  suggestedAction: string;
  reasoning: string;
}

const GRADE_CONFIG: Record<string, { color: string; bg: string; label: string }> = {
  A: { color: "var(--op-success)", bg: "var(--op-accent-lt)", label: "Hot Lead" },
  B: { color: "var(--op-info)", bg: "var(--op-accent-lt)", label: "Warm Lead" },
  C: { color: "var(--op-warning)", bg: "var(--op-warning-bg)", label: "Cold Lead" },
  D: { color: "var(--op-danger)", bg: "var(--op-danger-bg)", label: "Disqualified" },
};

const ACTION_LABELS: Record<string, string> = {
  qualify: "Ready for Sales",
  nurture: "Add to Nurture",
  disqualify: "Disqualify",
  escalate_to_sales: "Escalate to Sales",
};

function BreakdownCard({ breakdown }: { breakdown: QualificationResult["scoreBreakdown"][0] }) {
  const pct = (breakdown.score / breakdown.maxScore) * 100;
  const color = pct >= 70 ? "var(--op-success)" : pct >= 40 ? "var(--op-warning)" : "var(--op-danger)";
  return (
    <div style={{
      padding: "0.875rem",
      background: "var(--op-surface)",
      border: "1px solid var(--op-border)",
      borderRadius: "var(--radius-lg)",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
        <span style={{ fontWeight: 600, fontSize: "0.8125rem", textTransform: "capitalize" }}>
          {breakdown.category}
        </span>
        <span style={{ fontSize: "0.875rem", fontWeight: 700, color }}>
          {breakdown.score}/{breakdown.maxScore}
        </span>
      </div>
      <div style={{ height: 4, background: "var(--op-border)", borderRadius: 2, overflow: "hidden", marginBottom: "0.5rem" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 2 }} />
      </div>
      {breakdown.factors.map((f, i) => (
        <div key={i} style={{ fontSize: "0.7rem", color: "var(--op-muted)", marginTop: 4 }}>
          <span style={{ fontWeight: 600, color: "var(--op-text)" }}>+{f.points} </span>
          {f.factor}
          {f.reason && <span style={{ color: "var(--op-muted)" }}> — {f.reason}</span>}
        </div>
      ))}
    </div>
  );
}

export default function LeadAiTab() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  useEffect(() => {
    emitAIActionRegistration({ moduleId: "leads", actions: [LEAD_SUMMARIZE_ACTION] });
    return () => emitAIActionUnregister("leads");
  }, []);

  const qualifyMutation = useMutation({
    mutationFn: () => {
      // Backend budget for the AI call is 60s (+ one repair retry); abort only
      // as a last resort so we never kill the request mid-generation.
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(new DOMException("Request took too long", "TimeoutError")), 90000);
      return customFetch<{ success: boolean; result: QualificationResult }>(`/api/copilot/crm/qualify`, {
        method: "POST",
        signal: ctrl.signal,
        body: JSON.stringify({ leadId: id }),
      }).finally(() => clearTimeout(timer));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["lead-qualification", id] });
    },
  });

  const { data: qualification } = useQuery({
    queryKey: ["lead-qualification", id],
    queryFn: () => customFetch<{ success: boolean; result: QualificationResult }>(`/api/copilot/crm/qualify`, {
      method: "POST",
      body: JSON.stringify({ leadId: id }),
    }),
    enabled: false,
    staleTime: 5 * 60 * 1000,
  });

  const result = qualification?.result ?? qualifyMutation.data?.result;

  return (
    <div style={{ padding: "1rem 0", display: "flex", flexDirection: "column", gap: "1rem" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700 }}>AI Lead Qualification</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.75rem", color: "var(--op-muted)" }}>
            BANT-based AI analysis
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <AIActionButton
            actionId="lead-summarize"
            label="AI Summary"
            variant="secondary"
            size="sm"
            defaultInput="Summarize this lead's key information and next steps"
            context={{ leadId: id }}
            // Genuine error path: surface AI action failures to the console for debugging
            // eslint-disable-next-line no-console -- error reporting hook for AI failures
            onError={(err) => console.error("AI summary failed", err)}
          />
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => qualifyMutation.mutate()}
            disabled={qualifyMutation.isPending}
          >
            {qualifyMutation.isPending ? "Analyzing…" : "Run AI Qualification"}
          </button>
        </div>
      </div>

      {/* Error */}
      {qualifyMutation.isError && qualifyMutation.error && (
        <div style={{
          padding: "0.75rem 1rem",
          background: "var(--op-danger-bg)",
          border: "1px solid var(--op-danger)",
          borderRadius: "var(--radius-lg)",
          color: "var(--op-danger)",
          fontSize: "0.8125rem",
        }}>
          <strong>Qualification failed:</strong> {(qualifyMutation.error as { message?: string })?.message ?? "Unknown error"}
        </div>
      )}

      {/* Result */}
      {result ? (
        <>
          {/* Grade + Status */}
          <div style={{
            padding: "1rem 1.25rem",
            background: GRADE_CONFIG[result.grade]?.bg ?? "var(--op-bg)",
            border: "1px solid var(--op-border)",
            borderRadius: "var(--radius-lg)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
              <div style={{
                width: 48, height: 48, borderRadius: "50%",
                background: GRADE_CONFIG[result.grade]?.color ?? "var(--op-muted)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: "1.25rem", fontWeight: 800, color: "var(--op-white)",
              }}>
                {result.grade}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.9375rem", color: GRADE_CONFIG[result.grade]?.color }}>
                  Grade {result.grade} — {GRADE_CONFIG[result.grade]?.label}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>
                  Total Score: {result.totalScore}
                </div>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{
                fontSize: "0.7rem",
                fontWeight: 600,
                padding: "2px 10px",
                borderRadius: "var(--radius-full)",
                background: result.isQualified ? "var(--op-success-bg)" : "var(--op-danger-bg)",
                color: result.isQualified ? "var(--op-success)" : "var(--op-danger)",
                border: "1px solid var(--op-border)",
              }}>
                {result.isQualified
                  ? <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Check size={12} /> Qualified</span>
                  : "Not Qualified"}
              </div>
              {result.suggestedAction && (
                <div style={{ fontSize: "0.7rem", color: "var(--op-muted)", marginTop: 4 }}>
                  {ACTION_LABELS[result.suggestedAction] ?? result.suggestedAction}
                </div>
              )}
            </div>
          </div>

          {/* Score Breakdown */}
          {result.scoreBreakdown.length > 0 && (
            <div className="op-grid--2" style={{ gap: "0.75rem" }}>
              {result.scoreBreakdown.map((b, i) => (
                <BreakdownCard key={i} breakdown={b} />
              ))}
            </div>
          )}

          {/* Reasoning */}
          {result.reasoning && (
            <div style={{
              padding: "1rem",
              background: "var(--op-surface)",
              border: "1px solid var(--op-border)",
              borderRadius: "var(--radius-lg)",
            }}>
              <div style={{ fontWeight: 600, fontSize: "0.8125rem", marginBottom: "0.5rem" }}>AI Reasoning</div>
              <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)", lineHeight: 1.6 }}>
                {result.reasoning}
              </div>
            </div>
          )}

          {/* Recommendation */}
          {result.recommendation && (
            <div style={{
              padding: "1rem",
              background: "var(--op-accent-lt)",
              border: "1px solid var(--op-border)",
              borderRadius: "var(--radius-lg)",
            }}>
              <div style={{ fontWeight: 600, fontSize: "0.8125rem", color: "var(--op-info)", marginBottom: "0.375rem" }}>Recommendation</div>
              <div style={{ fontSize: "0.8125rem", color: "var(--op-text)" }}>{result.recommendation}</div>
            </div>
          )}
        </>
      ) : qualifyMutation.isPending ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ height: 80, background: "var(--op-border)", borderRadius: "var(--radius-lg)", opacity: 1 - i * 0.2 }} />
          ))}
        </div>
      ) : (
        <div style={{
          padding: "2.5rem",
          textAlign: "center",
          background: "var(--op-surface)",
          border: "2px dashed var(--op-border)",
          borderRadius: "var(--radius-lg)",
          color: "var(--op-muted)",
          fontSize: "0.875rem",
        }}>
          <Sparkles size={18} style={{ display: "block", margin: "0 auto 0.5rem", color: "var(--op-muted)" }} />
          No qualification yet. Click &quot;Run AI Qualification&quot; to analyze this lead.
        </div>
      )}
    </div>
  );
}

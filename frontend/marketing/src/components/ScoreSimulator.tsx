import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";

// ── Types ─────────────────────────────────────────────────────────────────────

interface SimulateResult {
  score: number;
  breakdown: Array<{
    ruleId: string;
    description: string;
    category: string;
    points: number;
    matched: boolean;
  }>;
}

interface LeadAttributes {
  companySize: string;
  industry: string;
  jobTitle: string;
  geography: string;
  emailOpens: string;
  emailClicks: string;
  pageVisits: string;
  formFills: string;
  demoRequests: string;
  unsubscribed: boolean;
  daysInactive: string;
}

const EMPTY_ATTRS: LeadAttributes = {
  companySize: "",
  industry: "",
  jobTitle: "",
  geography: "",
  emailOpens: "0",
  emailClicks: "0",
  pageVisits: "0",
  formFills: "0",
  demoRequests: "0",
  unsubscribed: false,
  daysInactive: "0",
};

// ── Category badge ────────────────────────────────────────────────────────────

const CATEGORY_BADGE: Record<string, string> = {
  demographic: "op-badge--info",
  behavioral:  "op-badge--success",
  negative:    "op-badge--danger",
  decay:       "op-badge--warning",
};

// ── Score ring ────────────────────────────────────────────────────────────────

function ScoreRing({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, score));
  const color =
    clamped >= 80 ? "var(--op-success-500, var(--op-badge-green))" :
    clamped >= 50 ? "var(--op-accent)" :
    clamped >= 25 ? "var(--op-warning, var(--op-warning))" :
    "var(--op-danger, var(--op-danger))";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 4,
        padding: "16px 0",
      }}
    >
      <div
        style={{
          width: 80,
          height: 80,
          borderRadius: "50%",
          border: `6px solid ${color}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--op-bg, #fff)",
        }}
      >
        <span style={{ fontSize: "1.5rem", fontWeight: 800, color }}>{score}</span>
      </div>
      <span style={{ fontSize: 12, color: "var(--op-muted)", fontWeight: 600 }}>Simulated Score</span>
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

interface ScoreSimulatorProps {
  modelId: string;
}

export default function ScoreSimulator({ modelId }: ScoreSimulatorProps) {
  const { t } = useTranslation();
  const [attrs, setAttrs] = useState<LeadAttributes>(EMPTY_ATTRS);
  const [result, setResult] = useState<SimulateResult | null>(null);

  const simulate = useMutation({
    mutationFn: () =>
      api
        .post(`/api/marketing/scoring-models/${modelId}/simulate`, {
          leadAttributes: {
            companySize: attrs.companySize || undefined,
            industry: attrs.industry || undefined,
            jobTitle: attrs.jobTitle || undefined,
            geography: attrs.geography || undefined,
            emailOpens: Number(attrs.emailOpens),
            emailClicks: Number(attrs.emailClicks),
            pageVisits: Number(attrs.pageVisits),
            formFills: Number(attrs.formFills),
            demoRequests: Number(attrs.demoRequests),
            unsubscribed: attrs.unsubscribed,
            daysInactive: Number(attrs.daysInactive),
          },
        })
        .then((r) => r.data as SimulateResult),
    onSuccess: (data) => {
      setResult(data);
    },
    onError: () => toast.error("Simulation failed. Please try again."),
  });

  function set(field: keyof LeadAttributes, value: string | boolean) {
    setAttrs((a) => ({ ...a, [field]: value }));
    setResult(null);
  }

  const firedRules = (result?.breakdown ?? []).filter((r) => r.matched);
  const missedRules = (result?.breakdown ?? []).filter((r) => !r.matched);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Demographic fields */}
      <div>
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: "var(--op-muted)",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            marginBottom: 8,
          }}
        >
          Demographic Attributes
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
            gap: 10,
          }}
        >
          <div className="op-form-group" style={{ margin: 0 }}>
            <label className="op-form-label" style={{ fontSize: 11 }}>Company Size</label>
            <input
              className="op-input"
              style={{ fontSize: 12 }}
              placeholder="e.g. 500"
              value={attrs.companySize}
              onChange={(e) => set("companySize", e.target.value)}
            />
          </div>
          <div className="op-form-group" style={{ margin: 0 }}>
            <label className="op-form-label" style={{ fontSize: 11 }}>Industry</label>
            <input
              className="op-input"
              style={{ fontSize: 12 }}
              placeholder="e.g. SaaS"
              value={attrs.industry}
              onChange={(e) => set("industry", e.target.value)}
            />
          </div>
          <div className="op-form-group" style={{ margin: 0 }}>
            <label className="op-form-label" style={{ fontSize: 11 }}>Job Title</label>
            <input
              className="op-input"
              style={{ fontSize: 12 }}
              placeholder="e.g. VP Sales"
              value={attrs.jobTitle}
              onChange={(e) => set("jobTitle", e.target.value)}
            />
          </div>
          <div className="op-form-group" style={{ margin: 0 }}>
            <label className="op-form-label" style={{ fontSize: 11 }}>Geography</label>
            <input
              className="op-input"
              style={{ fontSize: 12 }}
              placeholder="e.g. US"
              value={attrs.geography}
              onChange={(e) => set("geography", e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Behavioral fields */}
      <div>
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: "var(--op-muted)",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            marginBottom: 8,
          }}
        >
          Behavioral Signals
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))",
            gap: 10,
          }}
        >
          {(
            [
              { field: "emailOpens",    label: "Email Opens"    },
              { field: "emailClicks",   label: "Email Clicks"   },
              { field: "pageVisits",    label: "Page Visits"    },
              { field: "formFills",     label: "Form Fills"     },
              { field: "demoRequests",  label: "Demo Requests"  },
              { field: "daysInactive",  label: "Days Inactive"  },
            ] as { field: keyof LeadAttributes; label: string }[]
          ).map(({ field, label }) => (
            <div key={field} className="op-form-group" style={{ margin: 0 }}>
              <label className="op-form-label" style={{ fontSize: 11 }}>{label}</label>
              <input
                className="op-input"
                style={{ fontSize: 12 }}
                type="number"
                min="0"
                value={attrs[field] as string}
                onChange={(e) => set(field, e.target.value)}
              />
            </div>
          ))}
        </div>

        {/* Unsubscribed toggle */}
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginTop: 10,
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          <input
            type="checkbox"
            checked={attrs.unsubscribed}
            onChange={(e) => set("unsubscribed", e.target.checked)}
          />
          Unsubscribed
        </label>
      </div>

      {/* Simulate button */}
      <button
        className="op-btn op-btn--primary"
        onClick={() => simulate.mutate()}
        disabled={simulate.isPending}
        style={{ alignSelf: "flex-start" }}
      >
        {simulate.isPending ? t("actions.loading", "Simulating…") : "Simulate Score"}
      </button>

      {/* Results */}
      {result && (
        <div
          style={{
            borderTop: "1px solid var(--op-border)",
            paddingTop: 16,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <ScoreRing score={result.score} />

          {firedRules.length > 0 && (
            <div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: "var(--op-muted)",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  marginBottom: 8,
                }}
              >
                Rules Fired ({firedRules.length})
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {firedRules.map((r) => (
                  <div
                    key={r.ruleId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px 10px",
                      background: "var(--op-bg, var(--op-gray-50))",
                      borderRadius: 6,
                      fontSize: 12,
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                      <span className={`op-badge ${CATEGORY_BADGE[r.category] ?? "op-badge--neutral"}`} style={{ fontSize: 10 }}>
                        {r.category}
                      </span>
                      <span style={{ color: "var(--op-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {r.description}
                      </span>
                    </div>
                    <span
                      style={{
                        fontWeight: 700,
                        color: r.points >= 0 ? "var(--op-success-600, var(--op-badge-green))" : "var(--op-danger)",
                        flexShrink: 0,
                      }}
                    >
                      {r.points >= 0 ? "+" : ""}{r.points}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {missedRules.length > 0 && (
            <details>
              <summary
                style={{
                  fontSize: 12,
                  color: "var(--op-muted)",
                  cursor: "pointer",
                  userSelect: "none",
                }}
              >
                {missedRules.length} rules did not fire
              </summary>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8 }}>
                {missedRules.map((r) => (
                  <div
                    key={r.ruleId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "6px 10px",
                      opacity: 0.5,
                      fontSize: 12,
                    }}
                  >
                    <span className={`op-badge ${CATEGORY_BADGE[r.category] ?? "op-badge--neutral"}`} style={{ fontSize: 10 }}>
                      {r.category}
                    </span>
                    <span style={{ color: "var(--op-muted)" }}>{r.description}</span>
                    <span style={{ marginLeft: "auto", color: "var(--op-muted)" }}>
                      {r.points >= 0 ? "+" : ""}{r.points}
                    </span>
                  </div>
                ))}
              </div>
            </details>
          )}

          {firedRules.length === 0 && missedRules.length === 0 && (
            <p style={{ fontSize: 13, color: "var(--op-muted)", textAlign: "center" }}>
              No rules matched. Score is 0.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@shared/components/layout/PageHeader";
import ScoringRules from "./ScoringRules";
import ScoringModelBuilder from "./ScoringModelBuilder";
import LeadScoresList from "./LeadScoresList";

type Tab = "rules" | "models" | "scores";

/**
 * Unified Lead Scoring Workspace — consolidates Rules + Models + the live
 * scoreboard. Older sub-routes still navigate here via ?tab=.
 */
export default function ScoringWorkspace() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const initial = (params.get("tab") as Tab) || "rules";
  const [tab, setTab] = useState<Tab>(initial);

  function go(next: Tab) {
    setTab(next);
    const p = new URLSearchParams(params);
    p.set("tab", next);
    setParams(p, { replace: true });
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "rules",  label: t("marketing.scoring.rules",  "Rules") },
    { id: "models", label: t("marketing.scoring.models", "Models") },
    { id: "scores", label: t("marketing.scoring.scores", "Live Scores") },
  ];

  return (
    <div style={{ background: "var(--op-bg)", minHeight: "100%" }}>
      <PageHeader
        title={t("marketing.scoring.workspaceTitle", "Lead Scoring")}
        subtitle={t("marketing.scoring.workspaceSubtitle", "Tune rule-based and ML-driven lead scoring across one workspace.")}
      />
      <div style={{ borderBottom: "1px solid var(--op-border)", background: "var(--op-surface)" }}>
        <div style={{ display: "flex", gap: 4, padding: "0 16px" }}>
          {tabs.map((tb) => {
            const active = tab === tb.id;
            return (
              <button
                key={tb.id}
                onClick={() => go(tb.id)}
                style={{
                  padding: "12px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer",
                  background: "transparent", border: "none",
                  borderBottom: `2px solid ${active ? "var(--op-brand)" : "transparent"}`,
                  color: active ? "var(--op-brand)" : "var(--op-secondary)",
                }}>{tb.label}</button>
            );
          })}
        </div>
      </div>
      <div>
        {tab === "rules"  && <ScoringRules />}
        {tab === "models" && <ScoringModelBuilder />}
        {tab === "scores" && <LeadScoresList />}
      </div>
    </div>
  );
}

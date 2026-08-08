import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@shared/components/layout/PageHeader";
import EmailBuilder from "./EmailBuilder";
import EmailTemplateLibrary from "./EmailTemplateLibrary";
import DeliverabilityDashboard from "./DeliverabilityDashboard";

type Tab = "builder" | "library" | "deliverability";

/**
 * Unified Email Workspace — consolidates Builder + Template Library +
 * Deliverability dashboards into a single tabbed workspace. Existing routes
 * still work (?tab=) so deep links from older nav continue to resolve.
 */
export default function EmailWorkspace() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const initial = (params.get("tab") as Tab) || "builder";
  const [tab, setTab] = useState<Tab>(initial);

  function go(next: Tab) {
    setTab(next);
    const p = new URLSearchParams(params);
    p.set("tab", next);
    setParams(p, { replace: true });
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "builder",        label: t("marketing.email.builder", "Builder") },
    { id: "library",        label: t("marketing.email.library", "Templates") },
    { id: "deliverability", label: t("marketing.email.deliverability", "Deliverability") },
  ];

  return (
    <div className="op-flex-col" style={{ minHeight: "100%" }}>
      <PageHeader
        title={t("marketing.email.workspaceTitle", "Email Workspace")}
        subtitle={t("marketing.email.workspaceSubtitle", "Design, template, and monitor every outbound email in one place.")}
      />
      <div className="op-tabs" style={{ borderBottom: "1px solid var(--op-border)", background: "var(--op-surface)" }}>
        <div className="op-inline" style={{ gap: "var(--op-space-1)", padding: "0 var(--op-space-4)" }}>
          {tabs.map((tb) => {
            const active = tab === tb.id;
            return (
              <button
                key={tb.id}
                className={`op-tab ${active ? "op-tab--active" : ""}`}
                onClick={() => go(tb.id)}
                style={{
                  padding: "var(--op-space-3) var(--op-space-4)",
                  fontSize: "var(--op-text-sm)",
                  fontWeight: active ? 700 : 500,
                  cursor: "pointer",
                  background: "transparent",
                  border: "none",
                  borderBottom: `2px solid ${active ? "var(--op-accent)" : "transparent"}`,
                  color: active ? "var(--op-accent)" : "var(--op-secondary)",
                  transition: "all 140ms",
                }}>{tb.label}</button>
            );
          })}
        </div>
      </div>
      <div>
        {tab === "builder"        && <EmailBuilder />}
        {tab === "library"        && <EmailTemplateLibrary />}
        {tab === "deliverability" && <DeliverabilityDashboard />}
      </div>
    </div>
  );
}

import { useTranslation } from "react-i18next";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { RecordDetailShell } from "@shared/components";
import {
  useOpportunity,
  useUpdateOpportunity,
  useOpportunityStageHistory,
} from "../hooks";
import { StageProgressBar } from "../components/StageProgressBar";
import type { StageEntry } from "../components/StageProgressBar";

// ── Opportunity record shape ──────────────────────────────────────────────────
interface OppRecord {
  id?: string;
  stage?: string;
  name?: string;
  companyName?: string;
  accountName?: string;
  estimatedValue?: string | number | null;
  [key: string]: unknown;
}

/* ─── Stage config ───────────────────────────────────────────────────────── */
const PIPELINE_STAGES = ["prospect", "qualification", "proposal", "negotiation", "closed_won"];

const STAGE_LABELS: Record<string, string> = {
  prospect:      "Prospect",
  qualification: "Qualification",
  proposal:      "Proposal",
  negotiation:   "Negotiation",
  closed_won:    "Closed Won",
  closed_lost:   "Closed Lost",
};

type StageStatusColor = "gray" | "blue" | "yellow" | "green" | "red";

const STAGE_STATUS_COLOR: Record<string, StageStatusColor> = {
  prospect:      "gray",
  qualification: "blue",
  proposal:      "yellow",
  negotiation:   "blue",
  closed_won:    "green",
  closed_lost:   "red",
};

/* ─── Main Component ─────────────────────────────────────────────────────── */
export default function OpportunityDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const idSafe = id ?? "";

  const { data: rawOpp, isLoading } = useOpportunity(idSafe);
  const opp = rawOpp as OppRecord | undefined;
  const updateOpportunity = useUpdateOpportunity();
  const { data: stageHistoryRaw, isLoading: stageHistoryLoading } = useOpportunityStageHistory(idSafe);

  if (isLoading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "12rem" }}>
        <div className="op-spinner op-spinner--md" />
      </div>
    );
  }

  if (!opp) return <div className="op-alert op-alert--danger">{t("leads.opportunityNotFound", "Opportunity not found")}</div>;

  const stage = String(opp.stage ?? "prospect");
  const stageLabel = STAGE_LABELS[stage] ?? stage;
  const statusColor = STAGE_STATUS_COLOR[stage] ?? "gray";
  const oppName = String(opp.name ?? `Opportunity #${idSafe.slice(0, 8)}`);
  const companyName = String(opp.companyName ?? opp.accountName ?? "");
  const subtitle = [companyName, stageLabel].filter(Boolean).join(" · ");

  const stageHistory: StageEntry[] = Array.isArray(stageHistoryRaw)
    ? stageHistoryRaw.map((s: Record<string, unknown>) => ({
        stage: String(s.stage ?? ""),
        label: STAGE_LABELS[String(s.stage ?? "")] ?? String(s.stage ?? ""),
        enteredAt: (s.enteredAt ?? s.changedAt) as string | null,
      }))
    : [];

  return (
    <>
      {/* Stage progress bar above shell */}
      <div style={{ padding: "8px 24px 0", background: "var(--op-gray-100)" }}>
        <div className="op-section-card" style={{ padding: "var(--space-3) var(--space-4)", marginBottom: 0 }}>
          <div style={{ fontSize: "0.7rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)", marginBottom: "var(--space-2)" }}>
            {t("leads.stageProgress", "Stage Progress")}
          </div>
          {stageHistoryLoading ? (
            <div style={{ height: 40, background: "var(--op-gray-100)", borderRadius: 4 }} />
          ) : (
            <StageProgressBar
              stages={stageHistory}
              currentStage={stage}
              allStages={PIPELINE_STAGES}
            />
          )}
        </div>
      </div>

      <RecordDetailShell
        breadcrumbs={[
          { label: t("leads.title", "Leads"), href: "/leads/list" },
          { label: t("leads.opportunities", "Opportunities"), href: "/leads/opportunities" },
          { label: oppName, href: "" },
        ]}
        title={oppName}
        subtitle={subtitle || undefined}
        status={{ label: stageLabel, color: statusColor }}
        actions={[
          {
            label: t("common.edit", "Edit"),
            variant: "secondary",
            onClick: () => navigate(`/leads/opportunities/${idSafe}/overview?edit=1`),
          },
          ...(!["closed_won", "closed_lost"].includes(stage) ? [
            {
              label: t("leads.markWon", "Mark Won"),
              variant: "primary" as const,
              onClick: () => updateOpportunity.mutate({ id: idSafe, stage: "closed_won" }),
            },
            {
              label: t("leads.markLost", "Mark Lost"),
              variant: "danger" as const,
              onClick: () => updateOpportunity.mutate({ id: idSafe, stage: "closed_lost" }),
            },
            {
              label: t("leads.startPresales", "Start Presales Engagement"),
              variant: "secondary" as const,
              onClick: () => navigate(
                `/presales/engagements?opportunityId=${idSafe}&customerName=${encodeURIComponent(companyName)}&title=${encodeURIComponent(oppName)}&estimatedValue=${encodeURIComponent(String(opp.estimatedValue ?? ""))}`
              ),
            },
          ] : []),
        ]}
        tabs={[
          { id: "overview",    label: t("common.overview", "Overview"),    href: `/leads/opportunities/${idSafe}/overview` },
          { id: "activities",  label: t("common.activities", "Activities"),  href: `/leads/opportunities/${idSafe}/activities` },
          { id: "quotes",      label: t("leads.quotes", "Quotes"),      href: `/leads/opportunities/${idSafe}/quotes` },
          { id: "projects",    label: t("common.projects", "Projects"),    href: `/leads/opportunities/${idSafe}/projects` },
          { id: "contacts",    label: t("common.contacts", "Contacts"),    href: `/leads/opportunities/${idSafe}/contacts` },
          { id: "team",        label: t("common.team", "Team"),        href: `/leads/opportunities/${idSafe}/team` },
          { id: "files",       label: t("common.files", "Files"),       href: `/leads/opportunities/${idSafe}/files` },
        ]}
      >
        <Outlet />
      </RecordDetailShell>
    </>
  );
}

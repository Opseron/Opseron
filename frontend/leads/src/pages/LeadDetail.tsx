import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { RecordDetailShell } from "@shared/components/RecordDetailShell";
import { isUuid } from "@shared/lib/isUuid";
import { useLead, useDeleteLead, useArchiveLead, useRestoreLead, useEnrollLeadNurturing } from "../hooks";
import { LeadConversionDialog } from "../components/LeadConversionDialog";

// ── Lead record shape ─────────────────────────────────────────────────────────
interface LeadRecord {
  id?: string;
  status?: string;
  companyName?: string;
  company?: string;
  contactName?: string;
  jobTitle?: string;
  estimatedValue?: string | number | null;
  [key: string]: unknown;
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function LeadDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const idSafe = id ?? "";
  const idOk = !!id && isUuid(id);

  const { data: rawLead, isLoading, isError, error } = useLead(idSafe);
  const lead = rawLead as LeadRecord | undefined;
  const deleteLead = useDeleteLead();
  const archiveLead = useArchiveLead();
  const restoreLead = useRestoreLead();
  const enrollNurturing = useEnrollLeadNurturing();
  const [showConvertDialog, setShowConvertDialog] = useState(false);

  useEffect(() => {
    if (!lead) return;
    document.title = `${String(lead.companyName ?? lead.company ?? "Lead")} — ${t("leads.title", "Leads")} | Opseron`;
  }, [lead, t]);

  if (!idOk) {
    return (
      <div className="op-alert op-alert--warning" style={{ margin: "1rem" }}>
        {t("leads.invalidLink", "Invalid lead link.")}{" "}
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate("/leads/list")}>
          {t("leads.backToList", "Back to list")}
        </button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <RecordDetailShell
        breadcrumbs={[
          { label: t("leads.title", "Leads"), href: "/leads/list" },
          { label: t("common.loading", "Loading…"), href: "" },
        ]}
        title={t("common.loading", "Loading…")}
        tabs={[]}
      >
        <div className="op-skeleton-stack">
          {[...Array(6)].map((_, i) => <div key={i} className="op-skeleton-bar op-skeleton-bar--h4" />)}
        </div>
      </RecordDetailShell>
    );
  }

  if (isError) {
    return (
      <div className="op-alert op-alert--danger" style={{ margin: "1rem" }}>
        {t("leads.failedToLoad", "Failed to load lead.")} {(error as Error)?.message ?? t("common.unknownError", "Unknown error")}
      </div>
    );
  }

  if (!lead) return <div className="op-alert op-alert--danger" style={{ margin: "1rem" }}>{t("leads.notFound", "Lead not found")}</div>;

  const l = lead as Record<string, unknown>;
  const companyName = String(l.companyName ?? l.company ?? `Lead #${id?.slice(0, 8)}`);
  const contactName = String(l.contactName ?? "");
  const jobTitle = String(l.jobTitle ?? "");
  const status = String(l.status ?? "new");

  const STATUS_COLORS: Record<string, "blue" | "yellow" | "green" | "red" | "gray"> = {
    new: "blue",
    contacted: "yellow",
    qualified: "green",
    unqualified: "red",
    converted: "blue",
    draft: "gray",
    nurturing: "yellow",
    archived: "gray",
  };
  const statusColor = STATUS_COLORS[status] ?? "gray";

  const subtitle = [contactName, jobTitle].filter(Boolean).join(", ") || undefined;

  async function handleDelete() {
    if (!confirm(t("leads.confirmDelete", "Permanently delete this lead?"))) return;
    await deleteLead.mutateAsync(idSafe);
    navigate("/leads/list");
  }

  return (
    <>
      <RecordDetailShell
        breadcrumbs={[
          { label: t("leads.title", "Leads"), href: "/leads/list" },
          { label: companyName, href: "" },
        ]}
        title={companyName}
        subtitle={subtitle || undefined}
        status={{ label: status.charAt(0).toUpperCase() + status.slice(1), color: statusColor }}
        actions={[
          {
            label: t("common.edit", "Edit"),
            variant: "secondary",
            onClick: () => navigate(`/leads/list/${idSafe}/overview?edit=1`),
          },
          ...(status !== "converted" ? [{
            label: t("leads.convertToOpportunity", "Convert to Opportunity"),
            variant: "primary" as const,
            onClick: () => setShowConvertDialog(true),
          }] : []),
          ...(status === "archived" ? [{
            label: t("common.restore", "Restore"),
            variant: "secondary" as const,
            onClick: () => restoreLead.mutate(idSafe),
          }] : [
            ...(["new", "contacted", "qualified", "unqualified", "draft"].includes(status) ? [{
              label: t("leads.enrollNurturing", "Enroll in Nurturing"),
              variant: "secondary" as const,
              onClick: () => enrollNurturing.mutate(idSafe),
            }] : []),
            {
              label: t("common.archive", "Archive"),
              variant: "secondary" as const,
              onClick: () => archiveLead.mutate(idSafe),
            },
          ]),
          {
            label: t("common.delete", "Delete"),
            variant: "danger" as const,
            onClick: handleDelete,
          },
        ]}
        tabs={[
          { id: "overview", label: t("common.overview", "Overview"), href: `/leads/list/${idSafe}/overview` },
          { id: "activities", label: t("common.activities", "Activities"), href: `/leads/list/${idSafe}/activities` },
          { id: "ai", label: t("common.ai", "AI"), href: `/leads/list/${idSafe}/ai` },
          { id: "timeline", label: t("common.timeline", "Timeline"), href: `/leads/list/${idSafe}/timeline` },
          { id: "relationships", label: t("common.relationships", "Relationships"), href: `/leads/list/${idSafe}/relationships` },
          { id: "quotes", label: t("leads.quotes", "Quotes"), href: `/leads/list/${idSafe}/quotes` },
          { id: "contacts", label: t("common.contacts", "Contacts"), href: `/leads/list/${idSafe}/contacts` },
          { id: "files", label: t("common.files", "Files"), href: `/leads/list/${idSafe}/files` },
        ]}
      >
        <Outlet />
      </RecordDetailShell>

      {showConvertDialog && (
        <LeadConversionDialog
          leadId={idSafe}
          companyName={companyName}
          estimatedValue={l.estimatedValue as number | undefined}
          onClose={() => setShowConvertDialog(false)}
          onConverted={() => {
            setShowConvertDialog(false);
            navigate("/leads/opportunities");
          }}
        />
      )}
    </>
  );
}
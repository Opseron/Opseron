import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useTicket } from "../../hooks";
import { CrossModuleLink } from "@shared/components/CrossModuleLink";
import { RelationshipGraphPanel } from "@shared/ui-kit/patterns/RelationshipGraphPanel";

export default function TicketRelatedTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { data: ticket, isLoading } = useTicket(id ?? "");
  const navigate = useNavigate();

  if (isLoading) return <div className="op-spinner" style={{ margin: "2rem auto" }} />;
  if (!ticket) return null;

  const links: React.ReactNode[] = [];
  if (ticket.crmAccountId) links.push(<CrossModuleLink key="account" module="account" id={String(ticket.crmAccountId)} label={String(ticket.crmAccountName ?? ticket.crmAccountId)} />);
  if (ticket.projectId) links.push(<CrossModuleLink key="project" module="project" id={String(ticket.projectId)} label={String(ticket.projectName ?? ticket.projectId)} />);
  if (ticket.serviceOrderId) links.push(<CrossModuleLink key="service-order" module="service-order" id={String(ticket.serviceOrderId)} label={String(ticket.serviceOrderNumber ?? ticket.serviceOrderId)} />);

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("common.related", "Related Records")}</span>
      </div>
      <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        <RelationshipGraphPanel
          sourceType="ticket"
          sourceId={id ?? ""}
          title={t("tickets.dynamicRelationships", "Dynamic Relationships")}
          onNavigate={(targetType, targetId) => navigate(`/${targetType}/${targetId}`)}
          linkTargets={[
            { type: "ticket", label: "Ticket" },
            { type: "lead", label: "Lead" },
            { type: "account", label: "Account" },
            { type: "contact", label: "Contact" },
            { type: "project", label: "Project" },
            { type: "deal", label: "Deal" },
            { type: "task", label: "Task" },
          ]}
        />
        <div>
          <div style={{ fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.5rem", color: "var(--op-secondary)" }}>
            {t("tickets.storedReferences", "Stored References")}
          </div>
          {links.length === 0 ? (
            <div style={{ textAlign: "center", color: "var(--op-muted)", fontSize: 13, padding: "1rem" }}>
              {t("common.noRelatedRecords", "No related records")}
            </div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>{links}</div>
          )}
        </div>
      </div>
    </div>
  );
}

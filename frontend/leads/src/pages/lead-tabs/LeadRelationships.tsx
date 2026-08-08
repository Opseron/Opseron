import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { RelationshipGraphPanel } from "@shared/ui-kit/patterns/RelationshipGraphPanel";

export default function LeadRelationships() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">{t("leads.relationships", "Relationships")}</span>
      </div>
      <div className="op-section-card__body">
        <RelationshipGraphPanel
          sourceType="lead"
          sourceId={id ?? ""}
          title={t("leads.dynamicRelationships", "Dynamic Relationships")}
          onNavigate={(targetType, targetId) => navigate(`/${targetType}/${targetId}`)}
          linkTargets={[
            { type: "lead", label: "Lead" },
            { type: "deal", label: "Deal" },
            { type: "opportunity", label: "Opportunity" },
            { type: "account", label: "Account" },
            { type: "contact", label: "Contact" },
            { type: "ticket", label: "Ticket" },
            { type: "task", label: "Task" },
            { type: "activity", label: "Activity" },
          ]}
        />
      </div>
    </div>
  );
}

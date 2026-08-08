import React from "react";
import { useParams } from "react-router-dom";
import LeadActivityFeed from "../../components/LeadActivityFeed";

export default function LeadTimelineTab() {
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";
  if (!idSafe) return null;

  return (
    <div className="op-section">
      <h3 className="op-section__title">Lead Log</h3>
      <LeadActivityFeed leadId={idSafe} includeCollab />
    </div>
  );
}

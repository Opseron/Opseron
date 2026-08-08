import React from "react";
import { useParams } from "react-router-dom";
import {
  useOpportunityTeam,
  useAddOpportunityTeamMember,
  useRemoveOpportunityTeamMember,
} from "../../hooks";
import { DealTeamPanel } from "../../components/DealTeamPanel";
import type { DealTeamMember } from "../../components/DealTeamPanel";

export default function OpportunityTeam() {
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: teamRaw, isLoading } = useOpportunityTeam(idSafe);
  const addMember = useAddOpportunityTeamMember(idSafe);
  const removeMember = useRemoveOpportunityTeamMember(idSafe);

  const members: DealTeamMember[] = Array.isArray(teamRaw) ? teamRaw : [];

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <span className="op-section-card__title">Deal Team</span>
        <span style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>
          Manage team members and their roles
        </span>
      </div>
      <div className="op-section-card__body">
        <DealTeamPanel
          members={members}
          isLoading={isLoading}
          onAdd={(userId, role) => addMember.mutate({ userId, role })}
          onRemove={(userId) => removeMember.mutate(userId)}
          isAdding={addMember.isPending}
          isRemoving={removeMember.isPending}
        />
      </div>
    </div>
  );
}

import React from "react";
import { useParams } from "react-router-dom";
import { useProjects } from "@workspace/api-client-react";
import { CrossModuleLink } from "@shared/components/CrossModuleLink";

export default function OpportunityProjects() {
  const { id } = useParams<{ id: string }>();
  const idSafe = id ?? "";

  const { data: projectsRaw, isLoading } = useProjects(idSafe ? { opportunityId: idSafe } : undefined);

  const projects: Record<string, unknown>[] = Array.isArray(projectsRaw) ? projectsRaw : [];

  return (
    <div className="op-section-card" style={{ overflow: "hidden" }}>
      <div className="op-section-card__header">
        <span className="op-section-card__title">Linked Projects</span>
      </div>
      {isLoading ? (
        <div style={{ padding: "8px 0" }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", borderBottom: "1px solid var(--op-gray-100)" }}>
              <div className="op-skeleton" style={{ height: 12, width: "50%", borderRadius: 4 }} />
            </div>
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div style={{ padding: "28px 16px", textAlign: "center", color: "var(--op-gray-400)", fontSize: 13 }}>
          No projects linked to this opportunity
        </div>
      ) : (
        projects.map((p, i) => (
          <div key={String(p.id)} style={{
            display: "flex", alignItems: "center", gap: 12,
            padding: "10px 16px",
            borderBottom: i < projects.length - 1 ? "1px solid var(--op-gray-100)" : "none",
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <CrossModuleLink
                module="project"
                id={String(p.id ?? "")}
                label={String(p.name ?? p.title ?? p.id ?? "")}
                status={p.status ? String(p.status) : undefined}
              />
            </div>
          </div>
        ))
      )}
    </div>
  );
}

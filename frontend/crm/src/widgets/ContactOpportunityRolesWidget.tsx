import React from "react";

interface OpportunityRole {
  opportunityId: string;
  opportunityName: string;
  role: string;
}

const ROLE_LABELS: Record<string, string> = {
  decision_maker: "Decision Maker",
  influencer: "Influencer",
  champion: "Champion",
  blocker: "Blocker",
  economic_buyer: "Economic Buyer",
  technical_buyer: "Technical Buyer" };

function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

export function ContactOpportunityRolesWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const roles = data as OpportunityRole[] | null;

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>Failed to load opportunity roles</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>Opportunity Roles</div>
        {!isLoading && roles && (
          <span style={{
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            width: 22, height: 22, borderRadius: "50%",
            background: "var(--op-accent-lt)", color: "var(--op-accent)",
            fontSize: 11, fontWeight: 700 }}>
            {roles.length}
          </span>
        )}
      </div>

      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {[1, 2].map(i => (
            <div key={i} style={{ height: 28, background: "var(--op-bg)", borderRadius: 4 }} />
          ))}
        </div>
      ) : !roles || roles.length === 0 ? (
        <div style={{ color: "var(--op-muted)", fontSize: 12 }}>No opportunity roles found</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, overflow: "hidden" }}>
          {roles.slice(0, 4).map(r => (
            <div key={r.opportunityId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
                {r.opportunityName}
              </div>
              <span style={{
                display: "inline-flex", padding: "1px 7px", borderRadius: "9999px",
                background: "var(--op-accent-lt)", color: "var(--op-accent)",
                fontSize: 10, fontWeight: 600, flexShrink: 0 }}>
                {roleLabel(r.role)}
              </span>
            </div>
          ))}
          {roles.length > 4 && (
            <div style={{ fontSize: 11, color: "var(--op-muted)" }}>+{roles.length - 4} more</div>
          )}
        </div>
      )}
    </div>
  );
}

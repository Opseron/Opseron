import React from "react";

interface TeamMember {
  userId: string;
  name: string;
  role: string;
}

const ROLE_LABELS: Record<string, string> = {
  owner: "Account Owner",
  ae:    "Account Executive",
  csm:   "Customer Success",
  tam:   "Technical Account Mgr" };

const ROLE_COLORS: Record<string, string> = {
  owner: "var(--op-badge-blue)",
  ae:    "var(--op-success)",
  csm:   "var(--op-badge-purple)",
  tam:   "var(--op-badge-amber)" };

const AVATAR_COLORS = ["var(--op-accent)", "var(--op-success)", "var(--op-chart-3)", "var(--op-warning)", "var(--op-danger)"];

export function AccountTeamWidget({
  data,
  isLoading,
  error }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const members = (Array.isArray(data) ? data : []) as TeamMember[];

  if (error) {
    return (
      <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%" }}>
        <div style={{ color: "var(--op-danger)", fontSize: 12 }}>Failed to load account team</div>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 20px", background: "#fff", borderRadius: 12, border: "1px solid var(--op-border)", height: "100%", display: "flex", flexDirection: "column", gap: 8, overflowY: "auto" }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-text)" }}>Account Team</div>
      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {[1, 2].map(i => (
            <div key={i} style={{ height: 36, background: "var(--op-bg)", borderRadius: 6 }} />
          ))}
        </div>
      ) : members.length === 0 ? (
        <div style={{ color: "var(--op-muted)", fontSize: 12 }}>No team members assigned</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {members.map((m, i) => (
            <div key={m.userId} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{
                width: 28, height: 28, borderRadius: "50%",
                background: AVATAR_COLORS[i % AVATAR_COLORS.length],
                color: "#fff", display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: "0.7rem", fontWeight: 700, flexShrink: 0 }}>
                {(m.name ?? m.userId).charAt(0).toUpperCase()}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name ?? m.userId}</div>
                <div style={{ fontSize: 10, color: ROLE_COLORS[m.role] ?? "var(--op-muted)" }}>
                  {ROLE_LABELS[m.role] ?? m.role}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

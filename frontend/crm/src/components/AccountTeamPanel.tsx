import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { useUsers } from "@workspace/api-client-react";
import { Users } from "lucide-react";

export interface AccountTeamMember {
  userId: string;
  name: string;
  role: string;
}

interface UserListItem {
  userId?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
}

const TEAM_ROLES = ["owner", "ae", "csm", "tam"] as const;

const getRoleLabel = (t: (key: string) => string, role: string): string => {
  const key = `common.roles.${role}` as const;
  const translated = t(key);
  return translated !== key ? translated : role.replace(/_/g, " ");
};

const ROLE_COLORS: Record<string, { bg: string; color: string }> = {
  owner: { bg: "var(--op-accent-lt)", color: "var(--op-badge-blue)" },
  ae:    { bg: "var(--op-accent-lt)", color: "var(--op-success)" },
  csm:   { bg: "var(--op-accent-lt)", color: "var(--op-badge-purple)" },
  tam:   { bg: "var(--op-warning-bg)", color: "var(--op-badge-amber)" },
};

const AVATAR_COLORS = [
  "var(--op-accent)", "var(--op-success)", "var(--op-chart-3)", "var(--op-warning)", "var(--op-danger)", "var(--op-text)",
];

function RoleBadge({ role, t }: { role: string; t: (key: string) => string }) {
  const cfg = ROLE_COLORS[role] ?? { bg: "var(--op-bg)", color: "var(--op-secondary)" };
  return (
    <span style={{
      display: "inline-flex", alignItems: "center",
      padding: "2px 8px", borderRadius: "9999px",
      fontSize: "0.7rem", fontWeight: 600,
      background: cfg.bg, color: cfg.color,
    }}>
      {getRoleLabel(t, role)}
    </span>
  );
}

interface AccountTeamPanelProps {
  accountId: string;
}

export function AccountTeamPanel({ accountId }: AccountTeamPanelProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const tenantId = localStorage.getItem("tenantId") ?? undefined;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (tenantId) headers["x-tenant-id"] = tenantId;

  const queryKey = ["account-team", accountId];

  const { data: members = [], isLoading } = useQuery<AccountTeamMember[]>({
    queryKey,
    queryFn: async () => {
      const res = await fetch(`/api/crm/accounts/${accountId}/team`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  });

  const { data: usersData } = useUsers();

  const nameByUserId = React.useMemo(() => {
    const map = new Map<string, string>();
    const list = usersData as unknown as UserListItem[] | { items?: UserListItem[] } | undefined;
    const rows = Array.isArray(list) ? list : Array.isArray(list?.items) ? list!.items! : [];
    for (const u of rows) {
      if (!u.userId) continue;
      const full = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
      map.set(u.userId, full || u.email || u.userId);
    }
    return map;
  }, [usersData]);

  const displayName = (m: AccountTeamMember): string =>
    nameByUserId.get(m.userId) ?? (m.name || m.userId.slice(0, 8));

  const addMutation = useMutation({
    mutationFn: async ({ userId, name, role }: { userId: string; name: string; role: string }) => {
      const res = await fetch(`/api/crm/accounts/${accountId}/team`, {
        method: "POST",
        headers,
        body: JSON.stringify({ userId, name, role }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    onMutate: async ({ userId, name, role }) => {
      await qc.cancelQueries({ queryKey });
      const prev = qc.getQueryData<AccountTeamMember[]>(queryKey);
      qc.setQueryData<AccountTeamMember[]>(queryKey, old => [
        ...(old ?? []),
        { userId, name, role },
      ]);
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      qc.setQueryData(queryKey, ctx?.prev);
      toast.error(t("crm.accountTeam.toastAddFailed", "Failed to add team member"));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey });
      toast.success(t("crm.accountTeam.toastAdded", "Team member added"));
    },
  });

  const removeMutation = useMutation({
    mutationFn: async (userId: string) => {
      const res = await fetch(`/api/crm/accounts/${accountId}/team/${userId}`, {
        method: "DELETE",
        headers,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    },
    onMutate: async (userId) => {
      await qc.cancelQueries({ queryKey });
      const prev = qc.getQueryData<AccountTeamMember[]>(queryKey);
      qc.setQueryData<AccountTeamMember[]>(queryKey, old =>
        (old ?? []).filter(m => m.userId !== userId),
      );
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      qc.setQueryData(queryKey, ctx?.prev);
      toast.error(t("crm.accountTeam.toastRemoveFailed", "Failed to remove team member"));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey });
      toast.success(t("crm.accountTeam.toastRemoved", "Team member removed"));
    },
  });

  const [showForm, setShowForm] = useState(false);
  const [newUserId, setNewUserId] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<string>(TEAM_ROLES[0]);

  function handleAdd() {
    if (!newUserId.trim()) return;
    const resolvedName = nameByUserId.get(newUserId.trim()) ?? newName.trim() ?? newUserId.trim().slice(0, 8);
    addMutation.mutate({ userId: newUserId.trim(), name: resolvedName, role: newRole });
    setNewUserId("");
    setNewName("");
    setNewRole(TEAM_ROLES[0]);
    setShowForm(false);
  }

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {[1, 2].map(i => (
          <div key={i} style={{ height: 44, background: "var(--op-neutral-100, var(--op-gray-100))", borderRadius: 6 }} />
        ))}
      </div>
    );
  }

  return (
    <div>
      {members.length === 0 && !showForm ? (
        <div style={{
          textAlign: "center", padding: "var(--space-6, 24px)",
          color: "var(--op-text-muted, var(--op-muted))", fontSize: "0.875rem",
        }}>
          <div style={{ marginBottom: 4 }}><Users size={28} /></div>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>{t("crm.accountTeam.noMembers", "No team members")}</div>
          <div style={{ fontSize: "0.75rem", marginBottom: 12 }}>{t("crm.accountTeam.assignRoles", "Assign owners, AEs, CSMs and TAMs")}</div>
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(true)}>
            {t("common.addMember", "Add Member")}
          </button>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {members.map((m, i) => {
              const avatarColor = AVATAR_COLORS[i % AVATAR_COLORS.length];
              return (
                <div key={m.userId} style={{
                  display: "flex", alignItems: "center", gap: 12,
                  padding: "8px 12px", borderRadius: 6,
                  border: "1px solid var(--op-border, var(--op-gray-200))",
                  background: "var(--op-surface, #fff)",
                }}>
                  <div style={{
                    width: 32, height: 32, borderRadius: "50%",
                    background: avatarColor, color: "#fff",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: "0.75rem", fontWeight: 700, flexShrink: 0,
                  }}>
                    {displayName(m).charAt(0).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontWeight: 600, fontSize: "0.875rem",
                      overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                    }}>
                      {displayName(m)}
                    </div>
                  </div>
                  <RoleBadge role={m.role} t={t} />
                  <button
                    className="op-btn op-btn--ghost op-btn--sm"
                    style={{ padding: "2px 6px", color: "var(--op-danger-600, var(--op-badge-red))", flexShrink: 0 }}
                    onClick={() => removeMutation.mutate(m.userId)}
                    disabled={removeMutation.isPending}
                    title={t("actions.remove", "Remove")}
                  >
                    {t("actions.remove", "Remove")}
                  </button>
                </div>
              );
            })}
          </div>
          {!showForm && (
            <div style={{ marginTop: 8 }}>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(true)}>
                + {t("common.addMember", "Add Member")}
              </button>
            </div>
          )}
        </>
      )}

      {showForm && (
        <div style={{
          marginTop: members.length > 0 ? 12 : 0,
          padding: 12,
          background: "var(--op-surface-raised, var(--op-gray-50))",
          borderRadius: 6,
          border: "1px solid var(--op-border, var(--op-gray-200))",
          display: "flex", flexDirection: "column", gap: 8,
        }}>
          <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div className="op-form-group" style={{ margin: 0 }}>
              <label className="op-form-label" style={{ fontSize: "0.7rem" }}>{t("common.userName", "Name")}</label>
              <input
                className="op-input"
                style={{ fontSize: "0.8rem", padding: "4px 8px" }}
                placeholder={t("common.fullName", "Full name")}
                value={newName}
                onChange={e => setNewName(e.target.value)}
              />
            </div>
            <div className="op-form-group" style={{ margin: 0 }}>
              <label className="op-form-label" style={{ fontSize: "0.7rem" }}>{t("common.userId", "User ID")}</label>
              <input
                className="op-input"
                style={{ fontSize: "0.8rem", padding: "4px 8px" }}
                placeholder={t("common.uuid", "UUID")}
                value={newUserId}
                onChange={e => setNewUserId(e.target.value)}
              />
            </div>
          </div>
          <div className="op-form-group" style={{ margin: 0 }}>
            <label className="op-form-label" style={{ fontSize: "0.7rem" }}>{t("common.role", "Role")}</label>
            <select
              className="op-input"
              style={{ fontSize: "0.8rem", padding: "4px 8px" }}
              value={newRole}
              onChange={e => setNewRole(e.target.value)}
            >
              {TEAM_ROLES.map(r => (
                <option key={r} value={r}>{getRoleLabel(t, r)}</option>
              ))}
            </select>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => setShowForm(false)}>{t("actions.cancel", "Cancel")}</button>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={handleAdd}
              disabled={!newUserId.trim() || addMutation.isPending}
            >
              {addMutation.isPending ? t("common.adding", "Adding…") : t("actions.add", "Add")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

